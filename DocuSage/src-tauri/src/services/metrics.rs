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
