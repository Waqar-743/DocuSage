//! Test-only pack evaluation. No production IPC, activation or downloader.
//! A reviewed standalone PDFium renderer must accept input, page, dpi and PNG output.
use std::{
    path::{Path, PathBuf},
    time::Duration,
};
use tokio::process::Command;
use tokio_util::sync::CancellationToken;

fn reviewed(name: &str) -> Result<PathBuf, String> {
    use sha2::{Digest, Sha256};
    let path = PathBuf::from(std::env::var_os(name).ok_or_else(|| format!("Missing {name}"))?);
    if !path.is_absolute() || !path.is_file() {
        return Err(format!("Expected an absolute file for {name}"));
    }
    let pin = std::env::var(format!("{name}_SHA256"))
        .map_err(|_| format!("Missing reviewed digest for {name}"))?;
    let mut hash = Sha256::new();
    std::io::copy(
        &mut std::fs::File::open(&path).map_err(|e| e.to_string())?,
        &mut hash,
    )
    .map_err(|e| e.to_string())?;
    if !hex::encode(hash.finalize()).eq_ignore_ascii_case(&pin) {
        return Err(format!("Checksum mismatch for {name}"));
    }
    Ok(path)
}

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
    if stop.is_cancelled() {
        return Err("Cancelled".into());
    }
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
fn parse(
    page: u32,
    tsv: &str,
    width: u32,
    height: u32,
    rotation: u16,
) -> Result<Vec<Word>, String> {
    if page == 0 || !matches!(rotation, 0 | 90 | 180 | 270) || tsv.len() > 8 * 1024 * 1024 {
        return Err("Invalid OCR page".into());
    }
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
        let [x, y, w, h] = bbox;
        if c[1] != "1"
            || w == 0
            || h == 0
            || x > width
            || y > height
            || w > width - x
            || h > height - y
        {
            return Err("OCR box outside the rendered page".into());
        }
        // Undo the clockwise rotation applied to the source during rendering.
        let bbox = match rotation {
            90 => [y, width - x - w, h, w],
            180 => [width - x - w, height - y - h, w, h],
            270 => [height - y - h, x, h, w],
            _ => bbox,
        };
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
    let sample = "header\n5\t1\t1\t1\t1\t1\t10\t20\t90\t30\t94\t103.45";
    let words = parse(4, sample, 150, 200, 0).unwrap();
    assert_eq!(words[0].bbox, [10, 20, 90, 30]);
    assert_eq!(words[0].page, 4);
    assert_eq!(words[0].text, "103.45");
    assert!(parse(1, "header\n5", 150, 200, 0).is_err());
    assert!(parse(1, sample, 99, 200, 0).is_err());
    assert_eq!(
        parse(4, sample, 150, 200, 90).unwrap()[0].bbox,
        [20, 50, 30, 90]
    );
    assert_eq!(
        parse(4, sample, 150, 200, 180).unwrap()[0].bbox,
        [50, 150, 90, 30]
    );
    assert_eq!(
        parse(4, sample, 150, 200, 270).unwrap()[0].bbox,
        [150, 10, 30, 90]
    );
    assert!(parse(4, sample, 150, 200, 15).is_err());
}

#[tokio::test]
async fn cancelled_page_never_launches_and_scratch_is_removed() {
    let path = std::env::temp_dir().join(uuid::Uuid::new_v4().to_string());
    std::fs::create_dir(&path).unwrap();
    let scratch = Scratch(path.clone());
    let token = CancellationToken::new();
    token.cancel();
    assert_eq!(
        run(Command::new("missing-helper"), &path, &token)
            .await
            .unwrap_err(),
        "Cancelled"
    );
    drop(scratch);
    assert!(!path.exists());
}

#[derive(serde::Deserialize)]
struct GoldPage {
    page: u32,
    phrase: String,
    transcript: String,
    #[serde(default)]
    rotation: u16,
    #[serde(default)]
    degraded: bool,
}

fn edit_distance(reference: &str, actual: &str) -> Result<usize, String> {
    let a: Vec<_> = reference.chars().collect();
    let b: Vec<_> = actual.chars().collect();
    if a.len().saturating_mul(b.len()) > 25_000_000 {
        return Err("Transcript exceeds evaluation budget".into());
    }
    let mut row: Vec<usize> = (0..=b.len()).collect();
    for (i, x) in a.iter().enumerate() {
        let mut prev = row[0];
        row[0] = i + 1;
        for (j, y) in b.iter().enumerate() {
            let next = (prev + usize::from(x != y)).min(1 + row[j].min(row[j + 1]));
            prev = row[j + 1];
            row[j + 1] = next;
        }
    }
    Ok(row[b.len()])
}

#[test]
fn transcript_scoring_counts_characters_and_limits_work() {
    assert_eq!(edit_distance("café", "cafe").unwrap(), 1);
    assert_eq!(edit_distance("30 days", "3 day").unwrap(), 2);
    assert_eq!(edit_distance("", "45").unwrap(), 2);
    assert!(edit_distance(&"a".repeat(6000), &"b".repeat(6000)).is_err());
}

struct Pack {
    helper: PathBuf,
    tesseract: PathBuf,
    eng: PathBuf,
}
impl Pack {
    fn load() -> Result<Self, String> {
        let helper = reviewed("DOCUSAGE_TEST_PDFIUM")?;
        let tesseract = reviewed("DOCUSAGE_TEST_TESSERACT")?;
        let eng = reviewed("DOCUSAGE_TEST_ENG")?;
        if eng.file_name() != Some(std::ffi::OsStr::new("eng.traineddata")) {
            return Err("Expected eng.traineddata".into());
        }
        Ok(Self {
            helper,
            tesseract,
            eng,
        })
    }

    async fn read_page(
        &self,
        source: &Path,
        page: u32,
        dpi: u32,
        rotation: u16,
        stop: &CancellationToken,
    ) -> Result<String, String> {
        if page == 0 || !matches!(dpi, 200 | 300) || !source.is_absolute() {
            return Err("Invalid scan request".into());
        }
        let path = std::env::temp_dir().join(format!("docusage-ocr-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir(&path).map_err(|e| e.to_string())?;
        let scratch = Scratch(path);
        let mut renderer = Command::new(&self.helper);
        renderer
            .arg(source)
            .args([&page.to_string(), &dpi.to_string(), "page.png", "16000000"]);
        run(renderer, &scratch.0, stop).await?;
        let mut header = [0; 24];
        use std::io::Read;
        std::fs::File::open(scratch.0.join("page.png"))
            .and_then(|mut f| f.read_exact(&mut header))
            .map_err(|e| e.to_string())?;
        if &header[..8] != b"\x89PNG\r\n\x1a\n" || &header[12..16] != b"IHDR" {
            return Err("Invalid rendered PNG".into());
        }
        let width = u32::from_be_bytes(header[16..20].try_into().unwrap());
        let height = u32::from_be_bytes(header[20..24].try_into().unwrap());
        check_page(page, dpi, width, height)?;
        let mut ocr = Command::new(&self.tesseract);
        ocr.env(
            "TESSDATA_PREFIX",
            self.eng.parent().ok_or("Missing language directory")?,
        );
        ocr.args(["page.png", "out", "-l", "eng", "tsv"]);
        run(ocr, &scratch.0, stop).await?;
        if std::fs::metadata(scratch.0.join("out.tsv"))
            .map_err(|e| e.to_string())?
            .len()
            > 8 * 1024 * 1024
        {
            return Err("OCR output too large".into());
        }
        let words = parse(
            page,
            &std::fs::read_to_string(scratch.0.join("out.tsv")).map_err(|e| e.to_string())?,
            width,
            height,
            rotation,
        )?;
        Ok(words
            .iter()
            .map(|word| word.text.as_str())
            .collect::<Vec<_>>()
            .join(" "))
    }
}

#[tokio::test]
#[ignore = "requires reviewed PDFium helper, Tesseract, English language pack and scan fixture"]
async fn english_scan() -> Result<(), String> {
    let source = reviewed("DOCUSAGE_TEST_SCAN")?;
    let gold = reviewed("DOCUSAGE_TEST_SCAN_LABELS")?;
    let labels: Vec<GoldPage> =
        serde_json::from_slice(&std::fs::read(gold).map_err(|e| e.to_string())?)
            .map_err(|e| e.to_string())?;
    let mut seen = std::collections::HashSet::new();
    if labels.iter().filter(|p| !p.degraded).count() != 30
        || labels.iter().any(|p| {
            p.page == 0
                || !seen.insert(p.page)
                || p.phrase.trim().is_empty()
                || !p.transcript.contains(&p.phrase)
                || !matches!(p.rotation, 0 | 90 | 180 | 270)
        })
    {
        return Err("Invalid page references".into());
    }
    let pack = Pack::load()?;
    let stop = CancellationToken::new();
    let mut passed = true;
    for dpi in [200, 300] {
        for degraded in [false, true] {
            let mut times = vec![];
            let (mut hits, mut failed, mut errors, mut chars) = (0, 0, 0, 0);
            for label in labels.iter().filter(|p| p.degraded == degraded) {
                let start = std::time::Instant::now();
                let result = pack
                    .read_page(&source, label.page, dpi, label.rotation, &stop)
                    .await;
                times.push(start.elapsed().as_millis());
                let body = result.unwrap_or_else(|_| {
                    failed += 1;
                    String::new()
                });
                hits += usize::from(body.contains(&label.phrase));
                chars += label.transcript.chars().count();
                errors += edit_distance(&label.transcript, &body)?;
            }
            if times.is_empty() {
                continue;
            }
            times.sort_unstable();
            let median = times[(times.len() - 1) / 2];
            println!("dpi={dpi} degraded={degraded} pages={} hits={hits} failed={failed} median_ms={median} CER={:.5}",times.len(), errors as f64/chars as f64);
            if !degraded {
                passed &= hits >= 27 && median <= 5000;
            }
        }
    }
    if !passed {
        return Err("OCR phrase or time gate failed".into());
    }
    Ok(())
}
