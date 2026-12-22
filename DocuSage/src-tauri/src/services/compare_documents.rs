use super::{index_jobs::Evidence, vector_store::VectorStore};
use serde::Serialize;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DocumentComparison {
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
        .any(|(now, then)| now.revision_id != then.revision_id)
    {
        return Err("SourceUnavailable: revision changed".into());
    }
    Ok(DocumentComparison {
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
