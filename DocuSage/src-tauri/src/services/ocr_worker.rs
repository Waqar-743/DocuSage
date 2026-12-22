//! Test-only pack evaluation. No production IPC, activation or downloader.
//! A reviewed standalone PDFium renderer must accept input, page, dpi and PNG output.
use std::{
    path::{Path, PathBuf},
    time::Duration,
};
use tokio::process::Command;
use tokio_util::sync::CancellationToken;

struct Scratch(PathBuf);
impl Drop for Scratch {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

fn check_page(page: u32, dpi: u32, width: u32, height: u32) -> Result<(), String> {
    if page == 0
        || !matches!(dpi, 200 | 300)
        || width == 0
        || height == 0
        || u64::from(width) * u64::from(height) > 16_000_000
    {
        return Err("Invalid page or pixel budget exceeded".into());
    }
    Ok(())
}

async fn run(mut command: Command, dir: &Path, stop: &CancellationToken) -> Result<(), String> {
    use std::process::Stdio;
    let mut child = command
        .current_dir(dir)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .kill_on_drop(true)
        .spawn()
        .map_err(|e| e.to_string())?;
    tokio::select! {
        _=stop.cancelled()=>{let _=child.kill().await;Err("Cancelled".into())},
        _=tokio::time::sleep(Duration::from_secs(30))=>{let _=child.kill().await;Err("Page timeout".into())},
        result=child.wait()=>if result.map_err(|e|e.to_string())?.success(){Ok(())}else{Err("Page failed".into())}
    }
}

#[derive(Debug)]
struct Word {
    page: u32,
    bbox: [u32; 4],
    text: String,
}
fn parse(page: u32, tsv: &str) -> Result<Vec<Word>, String> {
    let mut words = Vec::new();
    for line in tsv.lines().skip(1) {
        let c = line.splitn(12, '\t').collect::<Vec<_>>();
        if c.len() != 12 {
            return Err("Malformed OCR output".into());
        }
        if c[0] != "5" || c[11].trim().is_empty() {
            continue;
        }
        let mut bbox = [0; 4];
        for (v, s) in bbox.iter_mut().zip(&c[6..10]) {
            *v = s.parse().map_err(|_| "Malformed bounding box")?
        }
        words.push(Word {
            page,
            bbox,
            text: c[11].to_owned(),
        })
    }
    Ok(words)
}

#[test]
fn page_bounds_and_digit_provenance() {
    assert!(check_page(0, 200, 100, 100).is_err());
    assert!(check_page(1, 300, u32::MAX, u32::MAX).is_err());
    let words = parse(4, "header\n5\t1\t1\t1\t1\t1\t10\t20\t90\t30\t94\t103.45").unwrap();
    assert_eq!(words[0].bbox, [10, 20, 90, 30]);
    assert_eq!(words[0].page, 4);
    assert_eq!(words[0].text, "103.45");
    assert!(parse(1, "header\n5").is_err());
}

#[tokio::test]
#[ignore = "requires reviewed PDFium helper, Tesseract, English language pack and scan fixture"]
async fn english_scan() -> Result<(), String> {
    let get = |name| std::env::var(name).map_err(|_| format!("Missing {name}"));
    let source = get("DOCUSAGE_TEST_SCAN")?;
    let expected = get("DOCUSAGE_TEST_PHRASE")?;
    let stop = CancellationToken::new();
    for dpi in [200, 300] {
        let scratch = Scratch(std::env::temp_dir().join(uuid::Uuid::new_v4().to_string()));
        std::fs::create_dir(&scratch.0).map_err(|e| e.to_string())?;
        let mut renderer = Command::new(get("DOCUSAGE_TEST_PDFIUM")?);
        renderer.args([&source, "1", &dpi.to_string(), "page.png", "16000000"]);
        run(renderer, &scratch.0, &stop).await?;
        let mut header = [0; 24];
        use std::io::Read;
        std::fs::File::open(scratch.0.join("page.png"))
            .and_then(|mut f| f.read_exact(&mut header))
            .map_err(|e| e.to_string())?;
        check_page(
            1,
            dpi,
            u32::from_be_bytes(header[16..20].try_into().unwrap()),
            u32::from_be_bytes(header[20..24].try_into().unwrap()),
        )?;
        let mut ocr = Command::new(get("DOCUSAGE_TEST_TESSERACT")?);
        ocr.args(["page.png", "out", "-l", "eng", "tsv"]);
        run(ocr, &scratch.0, &stop).await?;
        let words = parse(
            1,
            &std::fs::read_to_string(scratch.0.join("out.tsv")).map_err(|e| e.to_string())?,
        )?;
        assert!(words
            .iter()
            .map(|word| word.text.as_str())
            .collect::<Vec<_>>()
            .join(" ")
            .contains(&expected));
    }
    Ok(())
}
