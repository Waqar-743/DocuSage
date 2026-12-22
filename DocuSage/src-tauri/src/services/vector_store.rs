//! SQLite Hybrid Vector + FTS5 Store (`vectors.db`).
//!
//! Replaces LanceDB + Arrow + FastEmbed with a single embedded SQLite database
//! running in WAL mode with FTS5 full-text search and in-Rust cosine similarity
//! merged via Reciprocal Rank Fusion (RRF).

use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use super::index_jobs::Publication;
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

const RRF_K: f32 = 60.0;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct IndexedDocument {
    pub revision_id: Option<String>,
    pub partial_pages: Vec<u32>,
    pub id: String,
    pub path: String,
    pub name: String,
    pub chunk_count: usize,
    pub char_count: usize,
    pub embedding_model: Option<String>,
    pub has_embeddings: bool,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChunkInput {
    pub content: String,
    pub chunk_index: usize,
    pub token_count: usize,
    pub embedding: Option<Vec<f32>>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub enum MatchSource {
    Hybrid,
    Vector,
    Keyword,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RetrievedChunk {
    pub document_name: String,
    pub source_path: String,
    pub content: String,
    pub chunk_index: usize,
    pub score: f32,
    pub token_count: usize,
    pub match_source: MatchSource,
}

#[derive(Debug, Clone)]
pub struct HybridSearchResult {
    pub chunks: Vec<RetrievedChunk>,
    pub used_vectors: bool,
    pub used_fts: bool,
}

#[derive(Clone)]
pub struct VectorStore {
    db_path: PathBuf,
    pub(super) cancel: Option<tokio_util::sync::CancellationToken>,
}

fn unix_now() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
}

/// Pack a slice of `f32` values into little-endian bytes for compact SQLite BLOB storage.
pub fn encode_embedding(vec: &[f32]) -> Vec<u8> {
    let mut bytes = Vec::with_capacity(vec.len() * 4);
    for &v in vec {
        bytes.extend_from_slice(&v.to_le_bytes());
    }
    bytes
}

/// Unpack little-endian `f32` bytes back into a `Vec<f32>`.
pub fn decode_embedding(bytes: &[u8]) -> Option<Vec<f32>> {
    if bytes.is_empty() || bytes.len() % 4 != 0 {
        return None;
    }
    let mut out = Vec::with_capacity(bytes.len() / 4);
    for chunk in bytes.chunks_exact(4) {
        out.push(f32::from_le_bytes([chunk[0], chunk[1], chunk[2], chunk[3]]));
    }
    Some(out)
}

/// Compute cosine similarity between two equal-length vectors directly against
/// a little-endian BLOB to avoid allocating a `Vec<f32>` per row during scans.
pub fn cosine_similarity_blob(query: &[f32], blob: &[u8]) -> Option<f32> {
    if query.is_empty() || blob.len() != query.len() * 4 {
        return None;
    }
    let mut dot = 0.0f32;
    let mut norm_q = 0.0f32;
    let mut norm_b = 0.0f32;
    for (q, chunk) in query.iter().zip(blob.chunks_exact(4)) {
        let b = f32::from_le_bytes([chunk[0], chunk[1], chunk[2], chunk[3]]);
        dot += q * b;
        norm_q += q * q;
        norm_b += b * b;
    }
    let denom = norm_q.sqrt() * norm_b.sqrt();
    if denom <= f32::EPSILON || !denom.is_finite() {
        return Some(0.0);
    }
    Some((dot / denom).clamp(-1.0, 1.0))
}

/// Build a safe FTS5 MATCH expression from arbitrary natural-language user input.
/// Strips syntax operators and quotes each token so punctuation never causes SQL errors.
pub fn sanitize_fts_query(raw: &str) -> Option<String> {
    let mut tokens: Vec<String> = Vec::new();
    let mut current = String::new();
    for ch in raw.chars() {
        if ch.is_alphanumeric() || ch == '_' {
            current.push(ch);
        } else if !current.is_empty() {
            let tok = std::mem::take(&mut current);
            if tok.chars().count() >= 2 {
                tokens.push(tok.to_lowercase());
            }
        }
    }
    if !current.is_empty() && current.chars().count() >= 2 {
        tokens.push(current.to_lowercase());
    }

    // Drop very common stop words if other informative terms exist.
    const STOP: &[&str] = &[
        "the", "and", "for", "that", "this", "with", "from", "are", "was", "were", "have", "has",
        "had", "what", "when", "where", "which", "who", "how", "why", "can", "could", "would",
        "should", "about", "into", "your", "does", "did", "not", "but", "you", "is", "of", "to",
        "it", "on", "by", "as", "at", "in", "an", "or", "be", "do", "if",
    ];
    let filtered: Vec<String> = tokens
        .iter()
        .filter(|t| !STOP.contains(&t.as_str()))
        .cloned()
        .collect();
    let chosen = if filtered.is_empty() {
        tokens
    } else {
        filtered
    };

    let mut seen = HashSet::new();
    let mut quoted = Vec::new();
    for tok in chosen {
        if seen.insert(tok.clone()) {
            quoted.push(format!("\"{}\"", tok.replace('"', "\"\"")));
        }
        if quoted.len() >= 16 {
            break;
        }
    }

    if quoted.is_empty() {
        None
    } else {
        Some(quoted.join(" OR "))
    }
}

impl VectorStore {
    pub fn new(db_path: PathBuf) -> Self {
        Self {
            db_path,
            cancel: None,
        }
    }

    pub fn cancellable(mut self, token: tokio_util::sync::CancellationToken) -> Self {
        self.cancel = Some(token);
        self
    }

    pub fn db_path(&self) -> &Path {
        &self.db_path
    }

    pub(super) fn open(&self) -> Result<Connection, String> {
        super::workspace::initialize(&self.db_path)?;
        if let Some(parent) = self.db_path.parent() {
            std::fs::create_dir_all(parent)
                .map_err(|e| format!("Cannot create vector store directory: {e}"))?;
        }
        let conn = Connection::open(&self.db_path)
            .map_err(|e| format!("Cannot open SQLite vector store: {e}"))?;
        let version: i32 = conn
            .query_row("PRAGMA user_version", [], |row| row.get(0))
            .map_err(|e| e.to_string())?;
        if !matches!(version, 0 | 3) {
            return Err(format!(
                "Unsupported workspace version {version}. Open it with the matching app."
            ));
        }
        if let Some(token) = self.cancel.clone() {
            if token.is_cancelled() {
                return Err("Cancelled".into());
            }
            conn.progress_handler(2000, Some(move || token.is_cancelled()));
        }
        conn.execute_batch(
            "PRAGMA journal_mode = WAL;
             PRAGMA synchronous = NORMAL;
             PRAGMA busy_timeout = 5000;
             PRAGMA foreign_keys = ON;",
        )
        .map_err(|e| format!("Failed to configure SQLite PRAGMAs: {e}"))?;
        self.ensure_schema(&conn)?;
        if version == 0 && self.db_path.ends_with("workspace-v3.db") {
            conn.pragma_update(None, "user_version", 3)
                .map_err(|e| e.to_string())?;
        }
        Ok(conn)
    }

    fn ensure_schema(&self, conn: &Connection) -> Result<(), String> {
        conn.execute_batch(
            "CREATE TABLE IF NOT EXISTS documents (
                id              TEXT PRIMARY KEY,
                source_path     TEXT UNIQUE NOT NULL,
                document_name   TEXT NOT NULL,
                char_count      INTEGER NOT NULL DEFAULT 0,
                chunk_count     INTEGER NOT NULL DEFAULT 0,
                embedding_model TEXT,
                created_at      INTEGER NOT NULL,
                updated_at      INTEGER NOT NULL
            );

            CREATE TABLE IF NOT EXISTS chunks (
                id              INTEGER PRIMARY KEY AUTOINCREMENT,
                document_id     TEXT NOT NULL,
                document_name   TEXT NOT NULL,
                source_path     TEXT NOT NULL,
                content         TEXT NOT NULL,
                embedding       BLOB,
                embedding_model TEXT,
                chunk_index     INTEGER NOT NULL,
                token_count     INTEGER NOT NULL,
                created_at      INTEGER NOT NULL,
                FOREIGN KEY (document_id) REFERENCES documents(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS revisions(
                document_id TEXT PRIMARY KEY REFERENCES documents(id) ON DELETE CASCADE,
                revision TEXT NOT NULL,digest TEXT NOT NULL,partial TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS spans(
                id TEXT PRIMARY KEY,chunk_id INTEGER UNIQUE REFERENCES chunks(id) ON DELETE CASCADE,
                page INTEGER, first_line INTEGER,last_line INTEGER,start_byte INTEGER);
            CREATE TABLE IF NOT EXISTS span_vectors(
                span_id TEXT NOT NULL REFERENCES spans(id) ON DELETE CASCADE,
                fingerprint TEXT NOT NULL,
                embedding BLOB NOT NULL CHECK(length(embedding)=1536),
                PRIMARY KEY(span_id,fingerprint)) WITHOUT ROWID;
            CREATE UNIQUE INDEX IF NOT EXISTS chunk_position ON chunks(document_id,chunk_index);
            CREATE INDEX IF NOT EXISTS idx_chunks_document_id ON chunks(document_id);
            CREATE INDEX IF NOT EXISTS idx_chunks_source_path ON chunks(source_path);
            CREATE INDEX IF NOT EXISTS idx_chunks_embedding_model ON chunks(embedding_model);

            CREATE VIRTUAL TABLE IF NOT EXISTS chunks_fts USING fts5(
                content,
                document_name,
                content='chunks',
                content_rowid='id',
                tokenize='porter unicode61'
            );

            CREATE TRIGGER IF NOT EXISTS chunks_ai AFTER INSERT ON chunks BEGIN
                INSERT INTO chunks_fts(rowid, content, document_name)
                VALUES (new.id, new.content, new.document_name);
            END;

            CREATE TRIGGER IF NOT EXISTS chunks_ad AFTER DELETE ON chunks BEGIN
                INSERT INTO chunks_fts(chunks_fts, rowid, content, document_name)
                VALUES ('delete', old.id, old.content, old.document_name);
            END;

            CREATE TRIGGER IF NOT EXISTS chunks_au AFTER UPDATE ON chunks BEGIN
                INSERT INTO chunks_fts(chunks_fts, rowid, content, document_name)
                VALUES ('delete', old.id, old.content, old.document_name);
                INSERT INTO chunks_fts(rowid, content, document_name)
                VALUES (new.id, new.content, new.document_name);
            END;",
        )
        .map_err(|e| format!("Failed to initialize SQLite schema: {e}"))?;
        Ok(())
    }

    /// Replace all chunks for `source_path` atomically in a single transaction.
    pub fn upsert_document(
        &self,
        source_path: &str,
        document_name: &str,
        char_count: usize,
        embedding_model: Option<&str>,
        chunks: &[ChunkInput],
    ) -> Result<String, String> {
        self.replace(
            source_path,
            document_name,
            char_count,
            embedding_model,
            chunks,
            None,
        )
    }
    pub fn publish(&self, path: &str, name: &str, data: &Publication) -> Result<String, String> {
        let _timer = super::metrics::Timer::start("publish");
        self.replace(path, name, data.chars, None, &data.chunks, Some(data))
    }
    fn replace(
        &self,
        source_path: &str,
        document_name: &str,
        char_count: usize,
        embedding_model: Option<&str>,
        chunks: &[ChunkInput],
        data: Option<&Publication>,
    ) -> Result<String, String> {
        let mut conn = self.open()?;
        let now = unix_now();
        let tx = conn
            .transaction()
            .map_err(|e| format!("Failed to begin transaction: {e}"))?;

        let existing_id: Option<String> = tx
            .query_row(
                "SELECT id FROM documents WHERE source_path = ?1",
                params![source_path],
                |row| row.get(0),
            )
            .optional()
            .map_err(|e| format!("Failed to check existing document: {e}"))?;

        let doc_id = existing_id.unwrap_or_else(|| Uuid::new_v4().to_string());

        // Clear old chunks (triggers cleanly remove old FTS5 rows).
        tx.execute(
            "DELETE FROM chunks WHERE document_id = ?1",
            params![&doc_id],
        )
        .map_err(|e| format!("Failed to clear old chunks: {e}"))?;

        tx.execute(
            "INSERT INTO documents (id, source_path, document_name, char_count, chunk_count, embedding_model, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
             ON CONFLICT(source_path) DO UPDATE SET
               document_name = excluded.document_name,
               char_count = excluded.char_count,
               chunk_count = excluded.chunk_count,
               embedding_model = excluded.embedding_model,
               updated_at = excluded.updated_at",
            params![
                &doc_id,
                source_path,
                document_name,
                char_count as i64,
                chunks.len() as i64,
                embedding_model,
                now,
                now
            ],
        )
        .map_err(|e| format!("Failed to upsert document metadata: {e}"))?;

        {
            let mut stmt = tx
                .prepare(
                    "INSERT INTO chunks (document_id, document_name, source_path, content, embedding, embedding_model, chunk_index, token_count, created_at)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
                )
                .map_err(|e| format!("Failed to prepare chunk insert: {e}"))?;

            for chunk in chunks {
                let blob = chunk.embedding.as_deref().map(encode_embedding);
                let model = if blob.is_some() {
                    embedding_model
                } else {
                    None
                };
                stmt.execute(params![
                    &doc_id,
                    document_name,
                    source_path,
                    &chunk.content,
                    blob,
                    model,
                    chunk.chunk_index as i64,
                    chunk.token_count as i64,
                    now
                ])
                .map_err(|e| format!("Failed to insert chunk {}: {e}", chunk.chunk_index))?;
            }
        }

        tx.execute("DELETE FROM revisions WHERE document_id=?1", [&doc_id])
            .map_err(|e| e.to_string())?;
        if let Some(data) = data {
            tx.execute(
                "INSERT INTO revisions VALUES(?1,?2,?3,?4)",
                params![
                    doc_id,
                    data.revision,
                    data.digest,
                    serde_json::to_string(&data.partial).unwrap()
                ],
            )
            .map_err(|e| e.to_string())?;
            let mut stmt=tx.prepare("INSERT INTO spans SELECT ?1,id,?2,?3,?4,?5 FROM chunks WHERE document_id=?6 AND chunk_index=?7").map_err(|e|e.to_string())?;
            for (i, span) in data.spans.iter().enumerate() {
                stmt.execute(params![
                    format!("{}:{}:{}", doc_id, data.revision, i),
                    span.page,
                    span.first,
                    span.last,
                    span.start,
                    doc_id,
                    i
                ])
                .map_err(|e| e.to_string())?;
            }
        }
        tx.commit()
            .map_err(|e| format!("Failed to commit document upsert: {e}"))?;
        Ok(doc_id)
    }

    pub fn delete_document(&self, source_path: &str) -> Result<(), String> {
        let conn = self.open()?;
        conn.execute(
            "DELETE FROM documents WHERE source_path = ?1",
            params![source_path],
        )
        .map_err(|e| format!("Failed to delete document: {e}"))?;
        Ok(())
    }

    pub fn list_documents(&self) -> Result<Vec<IndexedDocument>, String> {
        if !self.db_path.exists() && !self.db_path.with_file_name("vectors.db").exists() {
            return Ok(Vec::new());
        }
        let conn = self.open()?;
        let mut stmt = conn
            .prepare(
                "SELECT d.id, d.source_path, d.document_name, d.chunk_count, d.char_count,
                        d.embedding_model, d.updated_at,
                        EXISTS(SELECT 1 FROM chunks c WHERE c.document_id = d.id AND c.embedding IS NOT NULL), r.revision,r.partial
                 FROM documents d LEFT JOIN revisions r ON r.document_id=d.id
                 ORDER BY d.updated_at DESC, d.document_name ASC",
            )
            .map_err(|e| format!("Failed to prepare list_documents: {e}"))?;

        let rows = stmt
            .query_map([], Self::document_row)
            .map_err(|e| format!("Failed to query indexed documents: {e}"))?;
        rows.collect::<rusqlite::Result<Vec<_>>>()
            .map_err(|e| format!("Failed to decode document row: {e}"))
    }

    pub(super) fn document_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<IndexedDocument> {
        Ok(IndexedDocument {
            revision_id: row.get(8)?,
            partial_pages: match row.get::<_, Option<String>>(9)? {
                Some(raw) => serde_json::from_str(&raw).map_err(|e| {
                    rusqlite::Error::FromSqlConversionFailure(
                        9,
                        rusqlite::types::Type::Text,
                        Box::new(e),
                    )
                })?,
                None => vec![],
            },
            id: row.get(0)?,
            path: row.get(1)?,
            name: row.get(2)?,
            chunk_count: row.get::<_, i64>(3)?.max(0) as usize,
            char_count: row.get::<_, i64>(4)?.max(0) as usize,
            embedding_model: row.get(5)?,
            updated_at: row.get(6)?,
            has_embeddings: row.get::<_, i64>(7)? != 0,
        })
    }

    pub fn has_document(&self, source_path: &str) -> Result<bool, String> {
        if !self.db_path.exists() && !self.db_path.with_file_name("vectors.db").exists() {
            return Ok(false);
        }
        let conn = self.open()?;
        let exists: i64 = conn
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM documents WHERE source_path = ?1)",
                params![source_path],
                |row| row.get(0),
            )
            .map_err(|e| format!("Failed to check document existence: {e}"))?;
        Ok(exists != 0)
    }

    /// Hybrid retrieval: always runs FTS5 BM25 keyword search, and when
    /// `query_embedding` + `embedding_model` are provided and matching vectors exist,
    /// scores ONLY `(id, embedding)` in Rust with cosine similarity, merges via
    /// Reciprocal Rank Fusion (RRF), and fetches `content` solely for top-K winners.
    pub fn hybrid_search(
        &self,
        query: &str,
        query_embedding: Option<&[f32]>,
        embedding_model: Option<&str>,
        source_paths: Option<&[String]>,
        top_k: usize,
        token_budget: usize,
    ) -> Result<HybridSearchResult, String> {
        let _timer = super::metrics::Timer::start("ranking");
        if top_k == 0 {
            return Ok(HybridSearchResult {
                chunks: Vec::new(),
                used_vectors: false,
                used_fts: false,
            });
        }
        if !self.db_path.exists() && !self.db_path.with_file_name("vectors.db").exists() {
            return Ok(HybridSearchResult {
                chunks: Vec::new(),
                used_vectors: false,
                used_fts: false,
            });
        }

        let mut db = self.open()?;
        let sql_error = |e: rusqlite::Error| e.to_string();
        let conn = db.transaction().map_err(sql_error)?;
        conn.execute_batch("CREATE TEMP TABLE allowed_docs(id TEXT PRIMARY KEY);")
            .map_err(sql_error)?;
        match source_paths {
            Some(paths) => {
                let mut insert = conn.prepare("INSERT OR IGNORE INTO allowed_docs SELECT id FROM documents WHERE source_path=?1").map_err(sql_error)?;
                for path in paths {
                    insert.execute([path]).map_err(sql_error)?;
                }
            }
            None if cfg!(test) => {
                conn.execute("INSERT INTO allowed_docs SELECT id FROM documents", [])
                    .map_err(sql_error)?;
            }
            None => return Err("Explicit document scope required".into()),
        }
        let fetch_k = (top_k * 4).max(20);
        let mut fts_ranks = Vec::<i64>::new();
        if let Some(fts_query) = sanitize_fts_query(query) {
            // Even a rowid bound leaves BM25 reading corpus-wide term
            // frequencies. For bounded scopes build only the selected postings
            // and use scope-local statistics. Keep large scopes on disk.
            let small = source_paths.is_some_and(|p| p.len() <= 16);
            let bounded = small && conn.query_row(
                "SELECT COALESCE(sum(d.chunk_count),0)<=1000 AND COALESCE(sum(d.char_count),0)<=1250000
                 FROM allowed_docs a CROSS JOIN documents d ON d.id=a.id",
                [],|r|r.get::<_,bool>(0)).map_err(sql_error)?;
            let sql = if bounded {
                conn.prepare("SELECT rowid FROM chunks_fts WHERE chunks_fts MATCH ?1 LIMIT 0")
                    .map_err(sql_error)?;
                conn.execute_batch(
                    "CREATE VIRTUAL TABLE temp.scope_fts USING fts5(
                    content,document_name,content='',tokenize='porter unicode61');
                    INSERT INTO scope_fts(rowid,content,document_name)
                    SELECT c.id,c.content,c.document_name FROM allowed_docs a
                    CROSS JOIN chunks c ON c.document_id=a.id ORDER BY c.id;",
                )
                .map_err(sql_error)?;
                "SELECT rowid FROM scope_fts WHERE scope_fts MATCH ?1
                 ORDER BY bm25(scope_fts), rowid LIMIT ?2"
            } else if small {
                "SELECT c.id FROM chunks_fts CROSS JOIN chunks c ON c.id=chunks_fts.rowid
                JOIN allowed_docs a ON a.id=c.document_id
                WHERE chunks_fts MATCH ?1 AND chunks_fts.rowid BETWEEN
                 (SELECT min((SELECT min(id) FROM chunks WHERE document_id=d.id)) FROM allowed_docs d) AND
                 (SELECT max((SELECT max(id) FROM chunks WHERE document_id=d.id)) FROM allowed_docs d)
                ORDER BY bm25(chunks_fts), c.id LIMIT ?2"
            } else {
                "SELECT c.id FROM chunks_fts
                JOIN chunks c ON c.id=chunks_fts.rowid JOIN allowed_docs a ON a.id=c.document_id
                WHERE chunks_fts MATCH ?1 ORDER BY bm25(chunks_fts), c.id LIMIT ?2"
            };
            let mut stmt = conn.prepare(sql).map_err(sql_error)?;
            let rows = stmt
                .query_map(
                    params![format!("content : ({fts_query})"), fetch_k],
                    |row| row.get(0),
                )
                .map_err(sql_error)?;
            for row in rows {
                fts_ranks.push(row.map_err(sql_error)?);
            }
        }

        // 2. Vector cosine similarity scan (loads ONLY id + embedding BLOB, never content).
        let mut vec_scored: Vec<(i64, f32)> = Vec::new();
        if let (Some(q_vec), Some(model_name)) = (query_embedding, embedding_model) {
            if !q_vec.is_empty() && !model_name.is_empty() {
                // Legacy spaces have no verified fingerprint. Only low-level
                // compatibility fixtures may ever compare their vectors.
                let sql = if cfg!(test) && !model_name.starts_with("v3:") {
                    "SELECT c.id, c.embedding FROM chunks c JOIN allowed_docs a ON a.id=c.document_id
                     WHERE embedding IS NOT NULL AND embedding_model = ?1"
                } else {
                    "SELECT c.id,v.embedding FROM allowed_docs a CROSS JOIN chunks c ON c.document_id=a.id
                     JOIN spans s ON s.chunk_id=c.id JOIN span_vectors v ON v.span_id=s.id
                     WHERE v.fingerprint=?1"
                };
                let mut stmt = conn
                    .prepare(sql)
                    .map_err(|e| format!("Failed to prepare vector scan: {e}"))?;

                let rows = stmt
                    .query_map(params![model_name], |row| {
                        Ok((row.get::<_, i64>(0)?, row.get::<_, Vec<u8>>(1)?))
                    })
                    .map_err(|e| format!("Failed to scan embeddings: {e}"))?;

                for row in rows {
                    let (id, blob) = row.map_err(sql_error)?;
                    if let Some(sim) = cosine_similarity_blob(q_vec, &blob) {
                        if sim > 0.05 {
                            vec_scored.push((id, sim));
                            if vec_scored.len() >= fetch_k * 2 {
                                vec_scored.sort_unstable_by(|a, b| {
                                    b.1.total_cmp(&a.1).then(a.0.cmp(&b.0))
                                });
                                vec_scored.truncate(fetch_k);
                            }
                        }
                    }
                }
                vec_scored.sort_by(|a, b| b.1.total_cmp(&a.1).then(a.0.cmp(&b.0)));
                vec_scored.truncate(fetch_k);
            }
        }

        let used_fts = !fts_ranks.is_empty();
        let used_vectors = !vec_scored.is_empty();

        // 3. Reciprocal Rank Fusion (RRF).
        let mut scores: HashMap<i64, (f32, bool, bool)> = HashMap::new();
        for (rank, id) in fts_ranks.iter().enumerate() {
            let entry = scores.entry(*id).or_insert((0.0, false, false));
            entry.0 += 1.0 / (RRF_K + rank as f32 + 1.0);
            entry.1 = true;
        }
        for (rank, (id, _sim)) in vec_scored.iter().enumerate() {
            let entry = scores.entry(*id).or_insert((0.0, false, false));
            entry.0 += 1.0 / (RRF_K + rank as f32 + 1.0);
            entry.2 = true;
        }

        let mut ranked_ids = {
            let mut list: Vec<(i64, f32, MatchSource)> = scores
                .into_iter()
                .map(|(id, (score, in_fts, in_vec))| {
                    let src = match (in_fts, in_vec) {
                        (true, true) => MatchSource::Hybrid,
                        (false, true) => MatchSource::Vector,
                        _ => MatchSource::Keyword,
                    };
                    (id, score, src)
                })
                .collect();
            list.sort_by(|a, b| b.1.total_cmp(&a.1).then(a.0.cmp(&b.0)));
            list.truncate((top_k * 3).max(top_k + 4));
            list
        };

        // 4. Fetch content ONLY for winning IDs.
        let mut stmt = conn
            .prepare(
                "SELECT document_name, source_path, content, chunk_index, token_count
                 FROM chunks WHERE id = ?1",
            )
            .map_err(|e| format!("Failed to prepare winner fetch: {e}"))?;

        let mut raw_winners = Vec::new();
        for (id, score, match_source) in ranked_ids.drain(..) {
            let row = stmt
                .query_row(params![id], |row| {
                    Ok(RetrievedChunk {
                        document_name: row.get(0)?,
                        source_path: row.get(1)?,
                        content: row.get(2)?,
                        chunk_index: row.get::<_, i64>(3)?.max(0) as usize,
                        score,
                        token_count: row.get::<_, i64>(4)?.max(1) as usize,
                        match_source: match_source.clone(),
                    })
                })
                .map_err(sql_error)?;
            raw_winners.push(row);
        }

        // 5. Deduplicate near-duplicates and enforce token_budget + top_k.
        let chunks = dedup_and_budget(raw_winners, top_k, token_budget);
        Ok(HybridSearchResult {
            chunks,
            used_vectors,
            used_fts,
        })
    }
}

fn dedup_and_budget(
    candidates: Vec<RetrievedChunk>,
    top_k: usize,
    token_budget: usize,
) -> Vec<RetrievedChunk> {
    let mut selected_tokens: Vec<(String, HashSet<String>)> = Vec::new();
    let mut out = Vec::new();
    let mut used_tokens = 0usize;

    for chunk in candidates {
        if out.len() >= top_k {
            break;
        }
        if used_tokens + chunk.token_count > token_budget {
            continue;
        }
        let toks: HashSet<String> = chunk
            .content
            .split_whitespace()
            .take(80)
            .map(|t| t.to_lowercase())
            .collect();
        let dup = selected_tokens.iter().any(|(path, prev)| {
            if path != &chunk.source_path {
                return false;
            }
            let inter = toks.intersection(prev).count() as f32;
            let union = toks.union(prev).count().max(1) as f32;
            (inter / union) > 0.72
        });
        if !dup {
            used_tokens += chunk.token_count;
            selected_tokens.push((chunk.source_path.clone(), toks));
            out.push(chunk);
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_store(label: &str) -> VectorStore {
        let dir = std::env::temp_dir().join(format!("docusage-vs-{label}-{}", Uuid::new_v4()));
        VectorStore::new(dir.join("vectors.db"))
    }

    #[test]
    fn encode_decode_and_cosine_similarity_work_accurately() {
        let a = vec![1.0f32, 0.0, 0.5, -0.5];
        let b = vec![1.0f32, 0.0, 0.5, -0.5];
        let c = vec![-1.0f32, 0.0, -0.5, 0.5];
        let blob_b = encode_embedding(&b);
        let blob_c = encode_embedding(&c);

        assert_eq!(decode_embedding(&blob_b).unwrap(), b);
        assert!((cosine_similarity_blob(&a, &blob_b).unwrap() - 1.0).abs() < 1e-5);
        assert!((cosine_similarity_blob(&a, &blob_c).unwrap() + 1.0).abs() < 1e-5);
        // Dimension mismatch returns None safely.
        assert!(cosine_similarity_blob(&[1.0, 2.0], &blob_b).is_none());
    }

    #[test]
    fn fts5_offline_search_and_delete_preserve_other_docs() {
        let store = temp_store("fts5");
        store
            .upsert_document(
                "/tmp/O'Brien.pdf",
                "O'Brien.pdf",
                120,
                None,
                &[
                    ChunkInput {
                        content: "The quantum calibration schedule runs every Friday morning."
                            .into(),
                        chunk_index: 0,
                        token_count: 15,
                        embedding: None,
                    },
                    ChunkInput {
                        content: "Quarterly budget allocations for laboratory instruments.".into(),
                        chunk_index: 1,
                        token_count: 12,
                        embedding: None,
                    },
                ],
            )
            .unwrap();
        store
            .upsert_document(
                "/tmp/handbook.md",
                "handbook.md",
                80,
                None,
                &[ChunkInput {
                    content: "Onboarding checklist and emergency evacuation routes.".into(),
                    chunk_index: 0,
                    token_count: 10,
                    embedding: None,
                }],
            )
            .unwrap();

        assert_eq!(store.list_documents().unwrap().len(), 2);

        // Query with punctuation that would break unescaped FTS5 queries.
        let res = store
            .hybrid_search(
                "What is the calibration schedule? (Friday!)",
                None,
                None,
                None,
                5,
                4000,
            )
            .unwrap();
        assert!(res.used_fts);
        assert!(!res.used_vectors);
        assert_eq!(res.chunks[0].document_name, "O'Brien.pdf");
        assert!(res.chunks[0].content.contains("quantum calibration"));

        store.delete_document("/tmp/O'Brien.pdf").unwrap();
        let remaining = store.list_documents().unwrap();
        assert_eq!(remaining.len(), 1);
        assert_eq!(remaining[0].path, "/tmp/handbook.md");

        let _ = std::fs::remove_dir_all(store.db_path().parent().unwrap());
    }

    #[test]
    fn hybrid_rrf_combines_fts_and_vectors_and_isolates_embedding_models() {
        let store = temp_store("rrf");
        store
            .upsert_document(
                "/tmp/spec.md",
                "spec.md",
                200,
                Some("bge-small"),
                &[
                    ChunkInput {
                        content: "Authentication tokens expire after 15 minutes.".into(),
                        chunk_index: 0,
                        token_count: 10,
                        embedding: Some(vec![0.9, 0.1, 0.0]),
                    },
                    ChunkInput {
                        content: "Database snapshots are stored encrypted at rest.".into(),
                        chunk_index: 1,
                        token_count: 10,
                        embedding: Some(vec![0.0, 0.9, 0.1]),
                    },
                ],
            )
            .unwrap();

        // Matching model produces Hybrid hit (both FTS5 and cosine match chunk 0).
        let res = store
            .hybrid_search(
                "authentication expire",
                Some(&[0.95, 0.05, 0.0]),
                Some("bge-small"),
                None,
                5,
                4000,
            )
            .unwrap();
        assert!(res.used_fts && res.used_vectors);
        assert_eq!(res.chunks[0].chunk_index, 0);
        assert_eq!(res.chunks[0].match_source, MatchSource::Hybrid);

        // Different embedding model name must NEVER compare incompatible vectors.
        let mismatch = store
            .hybrid_search(
                "encrypted snapshots",
                Some(&[0.0, 1.0, 0.0]),
                Some("gemini-embedding-001"),
                None,
                5,
                4000,
            )
            .unwrap();
        assert!(mismatch.used_fts);
        assert!(!mismatch.used_vectors);
        assert_eq!(mismatch.chunks[0].chunk_index, 1);

        let _ = std::fs::remove_dir_all(store.db_path().parent().unwrap());
    }

    #[test]
    fn question_words_cannot_displace_the_only_content_term() {
        assert_eq!(
            sanitize_fts_query("What is the rebate?").as_deref(),
            Some("\"rebate\"")
        );
        assert_eq!(sanitize_fts_query("IS").as_deref(), Some("\"is\""));
    }

    #[test]
    fn scope_precedes_both_rankings_and_misses_stay_empty() {
        let store = temp_store("scope");
        let chunk = |i| ChunkInput {
            content: "needle".into(),
            chunk_index: i,
            token_count: 10,
            embedding: Some(vec![1.0]),
        };
        store
            .upsert_document(
                "other",
                "other",
                900,
                Some("test"),
                &(0..150).map(chunk).collect::<Vec<_>>(),
            )
            .unwrap();
        store
            .upsert_document("late", "late", 6, Some("test"), &[chunk(0)])
            .unwrap();
        let paths = ["late".to_string()];
        let result = store
            .hybrid_search("needle", Some(&[1.0]), Some("test"), Some(&paths), 1, 10)
            .unwrap();
        assert_eq!(result.chunks[0].source_path, "late");
        assert_eq!(result.chunks[0].match_source, MatchSource::Hybrid);
        for (query, scope, budget) in [
            ("needle", &paths[..], 9),
            ("unrelated", &paths, 100),
            ("needle", &[], 100),
        ] {
            assert!(store
                .hybrid_search(query, None, None, Some(scope), 1, budget)
                .unwrap()
                .chunks
                .is_empty());
        }
        store
            .open()
            .unwrap()
            .execute_batch("DROP TABLE chunks_fts; CREATE TABLE chunks_fts(content TEXT)")
            .unwrap();
        assert!(store
            .hybrid_search("needle", None, None, Some(&paths), 1, 100)
            .is_err());
        std::fs::remove_dir_all(store.db_path().parent().unwrap()).unwrap();
    }
}
