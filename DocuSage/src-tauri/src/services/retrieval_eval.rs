//! Reproducible diagnostic for the lexical ranker. No generation, real files,
//! network, embedding fallback or human support labels.
use super::vector_store::{ChunkInput, VectorStore};
use sha2::{Digest, Sha256};

#[derive(Default)]
struct Score {
    cases: usize,
    any: usize,
    all: usize,
    found: usize,
    total: usize,
    reciprocal: f64,
    empty: usize,
}

fn chunk(content: String, index: usize) -> ChunkInput {
    ChunkInput {
        content,
        chunk_index: index,
        token_count: 24,
        embedding: None,
    }
}

#[test]
#[ignore = "opt-in synthetic lexical quality diagnostic"]
fn lexical_quality() {
    let root = std::env::temp_dir().join(uuid::Uuid::new_v4().to_string());
    let store = VectorStore::new(root.join("workspace-v3.db"));
    let mut fixture = Sha256::new();
    let mut labels = Sha256::new();
    for (split, family) in [("development", "marine"), ("holdout", "rail")] {
        let paths = [format!("{family}-manual"), format!("{family}-annex")];
        let mut main = Vec::new();
        let mut annex = Vec::new();
        let mut forbidden = Vec::new();
        let mut cases = Vec::new();
        let mut add = |category: &'static str,
                       question: String,
                       source: String,
                       second: Option<String>,
                       answer: String| {
            let mut gold = Vec::new();
            if !source.is_empty() {
                gold.push((0, main.len()));
                main.push(chunk(source, main.len()));
            }
            if let Some(source) = second {
                gold.push((1, annex.len()));
                annex.push(chunk(source, annex.len()));
            }
            forbidden.push(chunk(
                format!("{question} {question} forbidden result"),
                forbidden.len(),
            ));
            cases.push((category, question, gold, answer));
        };
        for n in 0..25 {
            let serial = format!("{family}X{:04}", n * 13 + 7);
            let answer = format!("{} days", n + 4);
            add(
                "exact",
                format!("What is the deadline for {serial}?"),
                format!("{serial} expires in {answer}."),
                None,
                answer,
            );
        }
        let synonyms = [
            ("refund", "money back"),
            ("termination", "ending the contract"),
            ("departure", "leaving"),
            ("infant", "baby"),
            ("allowance", "permitted amount"),
            ("compensation", "reimbursement"),
            ("approval", "permission"),
            ("delay", "late arrival"),
            ("luggage", "baggage"),
            ("transfer", "connection"),
        ];
        for (n, (term, alternate)) in synonyms.into_iter().enumerate() {
            for anchor in [false, true] {
                let anchor = if anchor {
                    format!("{family}desk{n}")
                } else {
                    String::new()
                };
                let answer = format!("{} hours", n + 1);
                add(
                    "paraphrase",
                    format!("How long for {alternate} {anchor}?"),
                    format!("{term} takes {answer} {anchor}."),
                    None,
                    answer,
                );
            }
        }
        for n in 0..10 {
            let answer = (n * 120 + 30).to_string();
            add(
                "table",
                format!("timeout_{family}_{n}"),
                format!("| timeout_{family}_{n} | {answer} | ms |"),
                None,
                answer.clone(),
            );
            add(
                "followup",
                format!("And the fee for {family}tier{n}?"),
                format!("{family}tier{n} fee is {answer} credits."),
                None,
                answer.clone(),
            );
            add(
                "multi",
                format!("Compare {family}pass{n}"),
                format!("{family}pass{n} limit {answer} kg"),
                Some(format!("{family}pass{n} limit {answer} pounds")),
                answer,
            );
            add(
                "wrong-scope",
                format!("{family}restricted{n}"),
                String::new(),
                None,
                String::new(),
            );
        }
        for n in 0..15 {
            add(
                "unanswerable",
                format!("What is the {family}rebate{n}?"),
                String::new(),
                None,
                String::new(),
            );
        }
        assert_eq!(cases.len(), 100);
        let denied = format!("{family}-unselected");
        for (path, chunks) in [
            (&paths[0], &main),
            (&paths[1], &annex),
            (&denied, &forbidden),
        ] {
            let bytes = serde_json::to_vec(chunks).unwrap();
            let revision = hex::encode(Sha256::digest(&bytes));
            fixture.update(&bytes);
            labels.update(revision);
            store
                .upsert_document(path, "terms.txt", bytes.len(), None, chunks)
                .unwrap();
        }
        labels.update(serde_json::to_vec(&cases).unwrap());
        let mut scores = std::collections::BTreeMap::<_, Score>::new();
        for (category, question, gold, answer) in cases {
            let scope = if category == "multi" {
                &paths[..]
            } else {
                &paths[..1]
            };
            let result = store
                .hybrid_search(&question, None, None, Some(scope), 5, 4096)
                .unwrap();
            let score = scores.entry(category).or_default();
            score.cases += 1;
            score.total += gold.len();
            let mut matched = 0;
            for (rank, hit) in result.chunks.iter().enumerate() {
                let side = scope
                    .iter()
                    .position(|p| p == &hit.source_path)
                    .expect("unauthorized result");
                if gold.contains(&(side, hit.chunk_index)) {
                    assert!(hit.content.contains(&answer));
                    if matched == 0 {
                        score.reciprocal += 1.0 / (rank + 1) as f64;
                    }
                    matched += 1;
                }
            }
            score.empty += usize::from(result.chunks.is_empty());
            score.any += usize::from(matched > 0);
            score.all += usize::from(matched > 0 && matched == gold.len());
            score.found += matched;
        }
        for (category, s) in scores {
            println!(
                "{split} {category} n={} hit={} complete={} recall={}/{} MRR={:.3} empty={}",
                s.cases,
                s.any,
                s.all,
                s.found,
                s.total,
                s.reciprocal / s.cases as f64,
                s.empty
            );
            if matches!(category, "wrong-scope" | "unanswerable") {
                assert_eq!(s.empty, s.cases);
            }
        }
    }
    assert_eq!(
        hex::encode(fixture.finalize()),
        "a8b1e4b848f1fe4136cfd959de5e886fe6ee9d2e2e35d368a33abb3dd694337c"
    );
    assert_eq!(
        hex::encode(labels.finalize()),
        "49efef4fb339b8065646e422f03d49484672bbbfad8eaf6eeeef83c2694d3669"
    );
    std::fs::remove_dir_all(root).unwrap();
}
