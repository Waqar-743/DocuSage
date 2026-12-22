//! Synthetic local harness. Results are diagnostic only, never telemetry.
use super::vector_store::{ChunkInput, VectorStore};
use std::time::Instant;
use uuid::Uuid;

#[test]
#[ignore = "opt-in synthetic standard and stress workloads"]
fn scoped_latency() {
    let root = std::env::temp_dir().join(Uuid::new_v4().to_string());
    let db = VectorStore::new(root.join("vectors.db"));
    let mut sources = Vec::new();
    for n in 0..1000 {
        let path = format!("synthetic-{n}");
        let rows = (0..100)
            .map(|i| ChunkInput {
                content: format!("service reference number {n} item {i} cancellation fee"),
                token_count: 12,
                embedding: None,
                chunk_index: i,
            })
            .collect::<Vec<_>>();
        db.upsert_document(&path, &path, 5000, None, &rows).unwrap();
        sources.push(path);
        if n != 99 && n != 999 {
            continue;
        }
        for size in [5, n + 1] {
            let mut times = Vec::new();
            for run in 0..105 {
                let start = Instant::now();
                let hits = db
                    .hybrid_search(
                        "cancellation fee",
                        None,
                        None,
                        Some(&sources[..size]),
                        5,
                        4000,
                    )
                    .unwrap();
                if run >= 5 {
                    times.push(start.elapsed().as_micros())
                }
                assert!(!hits.chunks.is_empty());
                assert!(hits
                    .chunks
                    .iter()
                    .all(|h| sources[..size].contains(&h.source_path)));
            }
            times.sort_unstable();
            println!(
                "chunks={} eligible={} runs=100 median_us={} p95_us={} max_us={}",
                (n + 1) * 100,
                size * 100,
                times[49],
                times[94],
                times[99]
            );
        }
    }
    std::fs::remove_dir_all(root).unwrap();
}

use super::index_jobs::Publication;

// ISO 32000 text fixture with explicit page objects. No network, source
// documents, embedded proprietary fonts or external PDF utilities required.
fn pdf(pages: usize, blank: Option<usize>) -> String {
    let kids = (0..pages)
        .map(|i| format!("{} 0 R", 4 + i * 2))
        .collect::<Vec<_>>()
        .join(" ");
    let mut objects = vec![
        "<< /Type /Catalog /Pages 2 0 R >>".into(),
        format!("<< /Type /Pages /Count {pages} /Kids [{kids}] >>"),
        "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>".into(),
    ];
    for i in 0..pages {
        objects.push(format!("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents {} 0 R >>",5+i*2));
        let mut stream = "BT /F1 11 Tf 40 740 Td 16 TL\n".to_string();
        if Some(i + 1) != blank {
            for n in 0..35 {
                stream.push_str(&format!(
                    "(Clause {} section {n} cancellation notice requires thirty days.) Tj T*\n",
                    i + 1
                ));
            }
        }
        stream.push_str("ET\n");
        objects.push(format!(
            "<< /Length {} >>\nstream\n{stream}endstream",
            stream.len()
        ));
    }
    let mut result = "%PDF-1.4\n".to_string();
    let mut offsets = String::new();
    for (n, obj) in objects.iter().enumerate() {
        offsets.push_str(&format!("{:010} 00000 n \n", result.len()));
        result.push_str(&format!("{} 0 obj\n{obj}\nendobj\n", n + 1));
    }
    let count = objects.len() + 1;
    result.push_str(&format!("xref\n0 {count}\n0000000000 65535 f \n{offsets}trailer\n<< /Size {count} /Root 1 0 R >>\nstartxref\n{}\n%%EOF\n",result.len()));
    result
}

#[test]
fn mixed_pdf_preserves_blank_middle_and_cancellation() {
    let root = std::env::temp_dir().join(Uuid::new_v4().to_string());
    std::fs::create_dir(&root).unwrap();
    let file = root.join("mixed.pdf");
    let path = file.to_str().unwrap();
    std::fs::write(path, pdf(3, Some(2))).unwrap();
    let data = Publication::extract(path, &Default::default()).unwrap();
    assert_eq!(data.partial, [2]);
    assert_eq!(data.spans.first().unwrap().page, Some(1));
    assert_eq!(data.spans.last().unwrap().page, Some(3));
    let cancelled = Publication::extract_with(path, &Default::default(), |page, _| {
        if page == 2 {
            Err("Cancelled".into())
        } else {
            Ok(())
        }
    });
    assert_eq!(cancelled.err().as_deref(), Some("Cancelled"));
    std::fs::write(path, pdf(1, Some(1))).unwrap();
    assert!(Publication::extract(path, &Default::default()).is_err());
    std::fs::write(path, "invalid pdf").unwrap();
    assert!(Publication::extract(path, &Default::default()).is_err());
    std::fs::remove_dir_all(root).unwrap();
}

#[test]
#[ignore = "opt-in local import benchmark"]
fn lexical_ready() {
    use sha2::{Digest, Sha256};
    let mut note = "Cancellation notice is thirty days.\n".repeat(32000);
    note.truncate(1024 * 1024);
    for (name, body) in [("fixture.txt", note), ("fixture.pdf", pdf(50, None))] {
        let mut times = Vec::new();
        let mut sizes = Vec::new();
        for _ in 0..30 {
            let root = std::env::temp_dir().join(Uuid::new_v4().to_string());
            std::fs::create_dir(&root).unwrap();
            let file = root.join(name);
            let path = file.to_str().unwrap();
            std::fs::write(path, &body).unwrap();
            let store = VectorStore::new(root.join("workspace-v3.db"));
            let start = Instant::now();
            let data = Publication::extract(path, &Default::default()).unwrap();
            assert!(data.partial.is_empty());
            assert_eq!(super::index_jobs::digest(path).unwrap(), data.digest);
            let id = store.publish(path, name, &data).unwrap();
            let docs = store.resolve(&[id], false).unwrap();
            assert!(!store
                .passages(&docs, "cancellation", 5, 4000, false)
                .unwrap()
                .is_empty());
            times.push(start.elapsed().as_micros());
            sizes.push(std::fs::metadata(store.db_path()).unwrap().len());
            std::fs::remove_dir_all(root).unwrap();
        }
        times.sort_unstable();
        println!(
            "{name} sha256={} runs=30 median_us={} p95_us={} max_us={} max_db_bytes={}",
            hex::encode(Sha256::digest(body.as_bytes())),
            times[14],
            times[28],
            times[29],
            sizes.iter().max().unwrap()
        );
    }
}
