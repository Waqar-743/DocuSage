use super::index_jobs::{digest, Evidence};
use super::vector_store::{IndexedDocument, MatchSource, VectorStore};
use rusqlite::{Connection, OpenFlags};
use std::path::Path;

// The original store remains available for rollback. Never write schema changes to it.
pub fn initialize(target: &Path) -> Result<(), String> {
    static MIGRATION: std::sync::Mutex<()> = std::sync::Mutex::new(());
    if target.file_name().and_then(|n| n.to_str()) != Some("workspace-v3.db") || target.exists() {
        return Ok(());
    }
    let _lock = MIGRATION.lock().map_err(|e| e.to_string())?;
    let legacy = target.with_file_name("vectors.db");
    if target.exists() || !legacy.try_exists().map_err(|e| e.to_string())? {
        return Ok(());
    }
    let source = Connection::open_with_flags(&legacy, OpenFlags::SQLITE_OPEN_READ_ONLY)
        .map_err(|e| e.to_string())?;
    let staging = target.with_extension(format!("{}.tmp", uuid::Uuid::new_v4()));
    let result = (|| {
        source
            .execute(
                "VACUUM INTO ?1",
                [staging.to_str().ok_or("Invalid database path")?],
            )
            .map_err(|e| e.to_string())?;
        let copy = Connection::open(&staging).map_err(|e| e.to_string())?;
        let check: String = copy
            .query_row("PRAGMA integrity_check", [], |r| r.get(0))
            .map_err(|e| e.to_string())?;
        if check != "ok"
            || copy
                .query_row("SELECT count(*) FROM pragma_foreign_key_check", [], |r| {
                    r.get::<_, i64>(0)
                })
                .map_err(|e| e.to_string())?
                != 0
        {
            return Err("Workspace integrity check failed".into());
        }
        for sql in [
            "SELECT count(*) FROM documents",
            "SELECT count(*) FROM chunks",
        ] {
            let count = |db: &Connection| {
                db.query_row(sql, [], |r| r.get::<_, i64>(0))
                    .map_err(|e| e.to_string())
            };
            if count(&copy)? != count(&source)? {
                return Err("Source changed during migration".into());
            }
        }
        copy.execute_batch("INSERT INTO chunks_fts(chunks_fts,rank) VALUES('integrity-check',1); PRAGMA user_version=3;").map_err(|e|e.to_string())?;
        drop(copy);
        std::fs::rename(&staging, target).map_err(|e| e.to_string())
    })();
    if result.is_err() {
        let _ = std::fs::remove_file(staging);
    }
    result
}

pub struct Hit {
    pub evidence: Evidence,
    pub path: String,
    pub index: usize,
    pub score: f32,
    pub source: MatchSource,
}

impl VectorStore {
    pub fn resolve(&self, scope: &[String], paths: bool) -> Result<Vec<IndexedDocument>, String> {
        if scope.is_empty() {
            return Err("SourceUnavailable: select documents".into());
        }
        let docs = self
            .list_documents()
            .map_err(|e| format!("IndexError: {e}"))?;
        scope
            .iter()
            .map(|key| {
                let doc = docs
                    .iter()
                    .find(|d| if paths { &d.path == key } else { &d.id == key })
                    .ok_or_else(|| format!("SourceUnavailable: reimport {key}"))?;
                let stale = || format!("SourceUnavailable: refresh {}", doc.name);
                let revision = doc.revision_id.as_deref().ok_or_else(stale)?;
                if !revision.ends_with(&digest(&doc.path).map_err(|_| stale())?) {
                    return Err(stale());
                }
                Ok(doc.clone())
            })
            .collect()
    }

    pub fn evidence(&self, id: &str) -> Result<Evidence, String> {
        let doc = self
            .resolve(
                &[id.split(':').next().unwrap_or_default().to_string()],
                false,
            )?
            .remove(0);
        read(&self.open()?, &doc, id)
    }

    pub fn passages(
        &self,
        docs: &[IndexedDocument],
        query: &str,
        limit: usize,
        budget: usize,
        full: bool,
    ) -> Result<Vec<Hit>, String> {
        let paths = docs.iter().map(|d| d.path.clone()).collect::<Vec<_>>();
        let rows = if full {
            docs.iter()
                .flat_map(|d| {
                    (0..d.chunk_count).map(|i| (d.path.clone(), i, 1.0, MatchSource::Keyword))
                })
                .collect::<Vec<_>>()
        } else {
            let result = self
                .hybrid_search(query, None, None, Some(&paths), limit.clamp(1, 50), budget)
                .map_err(|e| format!("IndexError: {e}"))?;
            if result.chunks.is_empty() && result.used_fts {
                return Err("BudgetExceeded".into());
            }
            result
                .chunks
                .into_iter()
                .map(|c| (c.source_path, c.chunk_index, c.score, c.match_source))
                .collect()
        };
        let db = self.open()?;
        rows.into_iter()
            .map(|(path, index, score, source)| {
                let doc = docs
                    .iter()
                    .find(|d| d.path == path)
                    .ok_or("SourceUnavailable")?;
                let id = format!(
                    "{}:{}:{}",
                    doc.id,
                    doc.revision_id.as_ref().ok_or("SourceUnavailable")?,
                    index
                );
                Ok(Hit {
                    evidence: read(&db, doc, &id)?,
                    path,
                    index,
                    score,
                    source,
                })
            })
            .collect()
    }
}

fn read(db: &Connection, doc: &IndexedDocument, id: &str) -> Result<Evidence, String> {
    db.query_row("SELECT c.content,s.page,s.first_line,s.last_line,s.start_byte,r.revision
        FROM spans s JOIN chunks c ON c.id=s.chunk_id JOIN revisions r ON r.document_id=c.document_id
        WHERE s.id=?1 AND c.document_id=?2 AND r.revision=?3",rusqlite::params![id,doc.id,doc.revision_id],|row|{
        let text:String=row.get(0)?;
        let page:Option<u32>=row.get(1)?;
        let start_byte:usize=row.get(4)?;
        Ok(Evidence{id:id.into(),block_id:id.into(),document_id:doc.id.clone(),document_name:doc.name.clone(),revision_id:row.get(5)?,
            line_range:if page.is_some(){None}else{Some([row.get(2)?,row.get(3)?])},page,start_byte,end_byte:start_byte+text.len(),text,method:"keyword".into()})
    }).map_err(|e|match e{rusqlite::Error::QueryReturnedNoRows=>"SourceUnavailable: revision changed".into(),_=>format!("IndexError: {e}")})
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::services::index_jobs::Publication;
    #[test]
    fn snapshot_reentry_exact_unicode_and_stale_revisions() {
        let dir = std::env::temp_dir().join(uuid::Uuid::new_v4().to_string());
        std::fs::create_dir_all(&dir).unwrap();
        let file = dir.join("café.md");
        let path = file.to_str().unwrap();
        let text = "🧾\nFee 123";
        std::fs::write(path, text).unwrap();
        let old = VectorStore::new(dir.join("vectors.db"));
        let data = Publication::extract(path, &Default::default()).unwrap();
        let id = old
            .upsert_document(path, "test", 10, None, &data.chunks)
            .unwrap();
        let workspace = VectorStore::new(dir.join("workspace-v3.db"));
        let scope = [id.clone()];
        assert!(workspace.resolve(&scope, false).is_err());
        assert_eq!(workspace.publish(path, "test", &data).unwrap(), id);
        let docs = workspace.resolve(&scope, false).unwrap();
        let hit = workspace
            .passages(&docs, "fee", 5, 800, false)
            .unwrap()
            .remove(0)
            .evidence;
        assert_eq!(hit.end_byte, text.len());
        assert_eq!(workspace.evidence(&hit.id).unwrap().text, text);
        std::fs::write(path, text.replace("123", "456")).unwrap();
        assert!(workspace.evidence(&hit.id).is_err());
        workspace.delete_document(path).unwrap();
        assert!(workspace.list_documents().unwrap().is_empty());
        assert_eq!(old.list_documents().unwrap().len(), 1);
        assert!(file.exists());
        std::fs::remove_dir_all(dir).unwrap();
    }
}
