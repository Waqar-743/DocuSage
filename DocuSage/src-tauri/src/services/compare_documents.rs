use super::{index_jobs::Evidence, vector_store::VectorStore};
use serde::Serialize;
use std::collections::BTreeSet;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PassagePair {
    left_id: Option<String>,
    right_id: Option<String>,
}

// Align excerpts for reading only. Heading overlap has extra weight. Keep
// unmatched rows separate, including ties with no distinguishing terms.
fn terms(text: &str) -> BTreeSet<String> {
    text.split(|c: char| !c.is_alphanumeric())
        .filter(|s| s.len() >= 3 && s.chars().any(char::is_alphabetic))
        .map(str::to_lowercase)
        .filter(|s| {
            !matches!(
                s.as_str(),
                "the" | "and" | "for" | "with" | "that" | "this" | "from" | "shall"
            )
        })
        .collect()
}
fn align(left: &[Evidence], right: &[Evidence]) -> Vec<PassagePair> {
    let keys = |e: &Evidence| {
        (
            terms(&e.text),
            terms(e.text.lines().next().unwrap_or_default()),
        )
    };
    let a = left.iter().map(keys).collect::<Vec<_>>();
    let b = right.iter().map(keys).collect::<Vec<_>>();
    let mut scores = Vec::new();
    for (i, (words, heading)) in a.iter().enumerate() {
        for (j, (other, title)) in b.iter().enumerate() {
            let common = words.intersection(other).count();
            if common == 0 {
                continue;
            }
            let score = 1000 * common / words.union(other).count().max(1)
                + 500 * heading.intersection(title).count() / heading.union(title).count().max(1);
            scores.push((score, i, j));
        }
    }
    scores.sort_by(|a, b| b.0.cmp(&a.0));
    let mut paired = vec![None; left.len()];
    let mut used = vec![false; right.len()];
    for &(score, i, j) in &scores {
        if paired[i].is_some()
            || used[j]
            || scores
                .iter()
                .any(|&(s, x, y)| s == score && ((i == x && j != y) || (j == y && i != x)))
        {
            continue;
        }
        paired[i] = Some(right[j].id.clone());
        used[j] = true;
    }
    let mut rows = left
        .iter()
        .zip(paired)
        .map(|(e, right_id)| PassagePair {
            left_id: Some(e.id.clone()),
            right_id,
        })
        .collect::<Vec<_>>();
    rows.extend(
        right
            .iter()
            .zip(used)
            .filter(|(_, used)| !*used)
            .map(|(e, _)| PassagePair {
                left_id: None,
                right_id: Some(e.id.clone()),
            }),
    );
    rows
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DocumentComparison {
    pub rows: Vec<PassagePair>,
    pub left_document_id: String,
    pub right_document_id: String,
    pub left_partial_pages: Vec<u32>,
    pub right_partial_pages: Vec<u32>,
    pub question: String,
    pub left: Vec<Evidence>,
    pub right: Vec<Evidence>,
    pub left_revision: String,
    pub right_revision: String,
    pub left_name: String,
    pub right_name: String,
}

pub fn compare(
    store: &VectorStore,
    left: String,
    right: String,
    question: String,
) -> Result<DocumentComparison, String> {
    if left == right || question.trim().is_empty() {
        return Err("Choose two different documents and a question".into());
    }
    let scope = [left, right];
    let pair = store.resolve(&scope, false)?;
    let search = |i: usize| {
        store
            .passages(&pair[i..=i], &question, 5, 4000, false)
            .map(|rows| rows.into_iter().map(|r| r.evidence).collect::<Vec<_>>())
    };
    let left = search(0)?;
    let right = search(1)?;
    let current = store.resolve(&scope, false)?;
    if current
        .iter()
        .zip(&pair)
        .any(|(now, then)| now.id != then.id || now.revision_id != then.revision_id)
    {
        return Err("SourceUnavailable: revision changed".into());
    }
    Ok(DocumentComparison {
        rows: align(&left, &right),
        left_document_id: pair[0].id.clone(),
        right_document_id: pair[1].id.clone(),
        left_partial_pages: pair[0].partial_pages.clone(),
        right_partial_pages: pair[1].partial_pages.clone(),
        left,
        right,
        question,
        left_revision: pair[0].revision_id.clone().ok_or("SourceUnavailable")?,
        right_revision: pair[1].revision_id.clone().ok_or("SourceUnavailable")?,
        left_name: pair[0].name.clone(),
        right_name: pair[1].name.clone(),
    })
}

#[test]
fn synthetic_pairs_keep_sides_across_reopen() {
    use super::index_jobs::Publication;
    let dir = std::env::temp_dir().join(uuid::Uuid::new_v4().to_string());
    std::fs::create_dir_all(&dir).unwrap();
    let db = VectorStore::new(dir.join("workspace-v3.db"));
    let publish = |side: &str, text: String| {
        let file = dir.join(side);
        std::fs::write(&file, text).unwrap();
        let path = file.to_str().unwrap();
        db.publish(
            path,
            "terms.txt",
            &Publication::extract(path, &Default::default()).unwrap(),
        )
        .unwrap()
    };
    for i in 0..50 {
        let a = publish("a.txt", format!("Cancellation within {i} days."));
        let b = publish(
            "b.txt",
            if i % 5 == 0 {
                "Warranty only".into()
            } else {
                format!("Cancellation within {} hours.", i + 1)
            },
        );
        let result = compare(&db, a.clone(), b.clone(), "cancellation".into()).unwrap();
        let reopened = VectorStore::new(db.db_path().to_owned());
        assert_eq!(
            result.rows[0].left_id.as_deref(),
            Some(result.left[0].id.as_str())
        );
        assert_eq!(
            result.rows[0].right_id.as_ref(),
            result.right.first().map(|e| &e.id)
        );
        assert_eq!(
            reopened.evidence(&result.left[0].id).unwrap().document_id,
            a
        );
        if i % 5 == 0 {
            assert!(result.right.is_empty())
        } else {
            assert_eq!(
                reopened.evidence(&result.right[0].id).unwrap().document_id,
                b
            )
        }
    }
    std::fs::remove_dir_all(dir).unwrap();
}

#[test]
fn aligns_reordered_headings_without_guessing_ties() {
    let hit = |id: &str, text: &str| Evidence {
        id: id.into(),
        text: text.into(),
        page: None,
        line_range: None,
        start_byte: 0,
        end_byte: text.len(),
        method: "keyword".into(),
        revision_id: "r".into(),
        block_id: id.into(),
        document_id: "d".into(),
        document_name: "terms".into(),
    };
    let left = [
        hit("a", "Refund policy\n30 days"),
        hit("b", "Booking policy\n24 hours"),
    ];
    let right = [
        hit("c", "Booking policy\n2 days"),
        hit("d", "Refund policy\n3 weeks"),
    ];
    let rows = align(&left, &right);
    assert_eq!(rows[0].right_id.as_deref(), Some("d"));
    assert_eq!(rows[1].right_id.as_deref(), Some("c"));
    let tied = align(&left, &[hit("x", "policy")]);
    assert!(tied
        .iter()
        .all(|p| p.left_id.is_none() || p.right_id.is_none()));
}
