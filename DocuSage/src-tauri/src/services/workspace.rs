use super::index_jobs::{digest_with, Evidence};
use super::vector_store::{IndexedDocument, MatchSource, VectorStore};
use rusqlite::{Connection, OpenFlags};
use std::path::Path;

#[cfg(windows)]
fn ensure_space(dir: &Path, required: u64) -> Result<(), String> {
    use std::os::windows::ffi::OsStrExt;
    use windows_sys::Win32::Storage::FileSystem::GetDiskFreeSpaceExW;
    let path: Vec<u16> = dir.as_os_str().encode_wide().chain(Some(0)).collect();
    let mut free = 0;
    // The NUL-terminated directory buffer and the output live through this call.
    if unsafe {
        GetDiskFreeSpaceExW(
            path.as_ptr(),
            &mut free,
            std::ptr::null_mut(),
            std::ptr::null_mut(),
        )
    } == 0
    {
        return Err(std::io::Error::last_os_error().to_string());
    }
    if free < required {
        return Err(
            "Insufficient free space to copy the old library. Free space and retry.".into(),
        );
    }
    Ok(())
}

fn scalar(db: &Connection, query: &str) -> Result<u64, String> {
    db.query_row(query, [], |row| row.get(0))
        .map_err(|e| e.to_string())
}

fn sample(db: &Connection) -> Result<Vec<(i64, String, String)>, String> {
    use sha2::{Digest, Sha256};
    let mut stmt = db
        .prepare("SELECT id,document_id,content FROM chunks ORDER BY id LIMIT 32")
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |r| {
            let content: String = r.get(2)?;
            Ok((
                r.get(0)?,
                r.get(1)?,
                hex::encode(Sha256::digest(content.as_bytes())),
            ))
        })
        .map_err(|e| e.to_string())?;
    rows.collect::<rusqlite::Result<_>>()
        .map_err(|e| e.to_string())
}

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
    let version = scalar(&source, "PRAGMA data_version")?;
    if scalar(&source, "PRAGMA user_version")? > 3 {
        return Err("Unsupported source database version".into());
    }
    // Only this fixed, private staging name is eligible for crash cleanup.
    let staging = target.with_extension("db.migrating");
    for suffix in ["", "-journal", "-wal", "-shm"] {
        let mut name = staging.as_os_str().to_owned();
        name.push(suffix);
        match std::fs::remove_file(&name) {
            Ok(()) => (),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => (),
            Err(e) => return Err(e.to_string()),
        }
    }
    #[cfg(windows)]
    ensure_space(
        target.parent().ok_or("Missing workspace directory")?,
        scalar(&source, "PRAGMA page_count")?
            .saturating_mul(scalar(&source, "PRAGMA page_size")?)
            .saturating_add(1024 * 1024),
    )?;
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
        if sample(&source)? != sample(&copy)? || scalar(&source, "PRAGMA data_version")? != version
        {
            return Err("Source changed during migration. Close older instances and retry.".into());
        }
        copy.execute_batch("PRAGMA journal_mode=DELETE;
            BEGIN IMMEDIATE;
            INSERT INTO chunks_fts(chunks_fts,rank) VALUES('integrity-check',1);
            CREATE TABLE migration_journal(version INTEGER PRIMARY KEY, documents INTEGER, chunks INTEGER);
            INSERT INTO migration_journal SELECT 3,(SELECT count(*) FROM documents),(SELECT count(*) FROM chunks);
            PRAGMA user_version=3; COMMIT;").map_err(|e|e.to_string())?;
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

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ReadingWindow {
    pub focus: Evidence,
    pub before: Option<Evidence>,
    pub after: Option<Evidence>,
    pub snapshot: bool,
    pub updated_at: i64,
}

impl VectorStore {
    pub fn resolve(&self, scope: &[String], paths: bool) -> Result<Vec<IndexedDocument>, String> {
        if scope.is_empty() {
            return Err("SourceUnavailable: select documents".into());
        }
        let column = if paths { "d.source_path" } else { "d.id" };
        let db = self.open().map_err(|e| format!("IndexError: {e}"))?;
        let mut stmt = db
            .prepare(&format!(
                "SELECT d.id,d.source_path,d.document_name,d.chunk_count,
            d.char_count,d.embedding_model,d.updated_at,0,r.revision,r.partial FROM documents d
            LEFT JOIN revisions r ON r.document_id=d.id WHERE {column}=?1"
            ))
            .map_err(|e| format!("IndexError: {e}"))?;
        let mut seen = std::collections::HashSet::new();
        scope
            .iter()
            .filter(|k| seen.insert(*k))
            .map(|key| {
                let doc = stmt
                    .query_row([key], Self::document_row)
                    .map_err(|e| match e {
                        rusqlite::Error::QueryReturnedNoRows => {
                            format!("SourceUnavailable: reimport {key}")
                        }
                        _ => format!("IndexError: {e}"),
                    })?;
                let stale = || format!("SourceUnavailable: refresh {}", doc.name);
                let revision = doc.revision_id.as_deref().ok_or_else(stale)?;
                let hash = digest_with(&doc.path, self.cancel.as_ref()).map_err(|e| {
                    if e == "Cancelled" {
                        e
                    } else {
                        stale()
                    }
                })?;
                if !revision.ends_with(&hash) {
                    return Err(stale());
                }
                Ok(doc)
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

    // Snapshot mode is an explicit reader-only operation. It never grants
    // access to an original file and never enters a send or search scope.
    pub fn reading_window(&self, id: &str, snapshot: bool) -> Result<ReadingWindow, String> {
        let doc_id = id.split(':').next().ok_or("SourceUnavailable")?;
        let doc = if snapshot {
            self.open()?
                .query_row(
                    "SELECT d.id,d.source_path,d.document_name,d.chunk_count,
                d.char_count,d.embedding_model,d.updated_at,0,r.revision,r.partial
                FROM documents d JOIN revisions r ON r.document_id=d.id WHERE d.id=?1",
                    [doc_id],
                    Self::document_row,
                )
                .map_err(|e| match e {
                    rusqlite::Error::QueryReturnedNoRows => {
                        "SourceUnavailable: snapshot removed".into()
                    }
                    _ => format!("IndexError: {e}"),
                })?
        } else {
            self.resolve(&[doc_id.to_string()], false)?.remove(0)
        };
        let mut db = self.open()?;
        let tx = db.transaction().map_err(|e| e.to_string())?;
        let focus = read(&tx, &doc, id)?;
        let position = id
            .rsplit(':')
            .next()
            .and_then(|s| s.parse::<usize>().ok())
            .ok_or("Invalid span ID")?;
        let adjacent = |n: usize| read(&tx, &doc, &format!("{}:{}:{n}", doc.id, focus.revision_id));
        let before = position.checked_sub(1).map(adjacent).transpose()?;
        let after = position
            .checked_add(1)
            .filter(|n| *n < doc.chunk_count)
            .map(adjacent)
            .transpose()?;
        Ok(ReadingWindow {
            focus,
            before,
            after,
            snapshot,
            updated_at: doc.updated_at,
        })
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
    fn failed_copy_retries_without_overwriting_legacy_or_newer_versions() {
        let dir = std::env::temp_dir().join(uuid::Uuid::new_v4().to_string());
        std::fs::create_dir_all(&dir).unwrap();
        let legacy = dir.join("vectors.db");
        let target = dir.join("workspace-v3.db");
        std::fs::write(&legacy, b"corrupt").unwrap();
        assert!(initialize(&target).is_err());
        assert!(!target.exists());
        assert_eq!(std::fs::read(&legacy).unwrap(), b"corrupt");
        std::fs::remove_file(&legacy).unwrap();
        let old = VectorStore::new(legacy);
        let handle = old.open().unwrap();
        old.upsert_document("doc", "doc", 0, None, &[]).unwrap();
        let staging = target.with_extension("db.migrating");
        std::fs::write(&staging, "interrupted").unwrap();
        let db = VectorStore::new(target.clone());
        assert_eq!(db.list_documents().unwrap().len(), 1);
        assert!(!staging.exists());
        assert_eq!(scalar(&handle, "PRAGMA user_version").unwrap(), 0);
        assert_eq!(
            scalar(
                &db.open().unwrap(),
                "SELECT documents FROM migration_journal"
            )
            .unwrap(),
            1
        );
        let token = tokio_util::sync::CancellationToken::new();
        token.cancel();
        assert!(db.clone().cancellable(token).open().is_err());
        db.open()
            .unwrap()
            .pragma_update(None, "user_version", 4)
            .unwrap();
        assert!(db.open().is_err());
        assert_eq!(
            scalar(&Connection::open(target).unwrap(), "PRAGMA user_version").unwrap(),
            4
        );
        drop(handle);
        std::fs::remove_dir_all(dir).unwrap();
    }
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
        assert!(workspace.reading_window(&hit.id, false).is_err());
        assert_eq!(
            workspace.reading_window(&hit.id, true).unwrap().focus.text,
            text
        );
        let body = "Clause 😀 and terms\n".repeat(400);
        std::fs::write(path, &body).unwrap();
        let data = Publication::extract(path, &Default::default()).unwrap();
        workspace.publish(path, "test", &data).unwrap();
        assert!(workspace.reading_window(&hit.id, true).is_err());
        let middle = format!("{}:{}:1", id, data.revision);
        let window = workspace.reading_window(&middle, false).unwrap();
        assert!(window.before.unwrap().start_byte < window.focus.start_byte);
        assert!(window.after.unwrap().start_byte > window.focus.start_byte);
        assert_eq!(
            window.focus.text,
            body[window.focus.start_byte..window.focus.end_byte]
        );
        workspace.delete_document(path).unwrap();
        assert!(workspace.reading_window(&middle, true).is_err());
        assert!(workspace.list_documents().unwrap().is_empty());
        assert_eq!(old.list_documents().unwrap().len(), 1);
        assert!(file.exists());
        std::fs::remove_dir_all(dir).unwrap();
    }
}
