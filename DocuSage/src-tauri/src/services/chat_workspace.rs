//! Opt-in shadow store. The WebView snapshot remains authoritative until recovery qualification.
use super::vector_store::{sanitize_fts_query, VectorStore};
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use serde_json::Value;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Checkpoint {
    pub metadata: Value,
    pub chats: Vec<Value>,
    pub ordered_ids: Vec<String>,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchRow {
    pub chat_id: String,
    pub branch_id: String,
    pub position: usize,
    pub text: String,
}

fn schema(db: &Connection) -> rusqlite::Result<()> {
    db.execute_batch("CREATE TABLE IF NOT EXISTS chat_state(id INTEGER PRIMARY KEY,metadata TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS chats(id TEXT PRIMARY KEY,position INTEGER NOT NULL,record TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS messages(id INTEGER PRIMARY KEY,
            chat_id TEXT REFERENCES chats(id) ON DELETE CASCADE,branch_id TEXT NOT NULL,position INTEGER NOT NULL,
            text TEXT NOT NULL, UNIQUE(chat_id,branch_id,position));
        CREATE VIRTUAL TABLE IF NOT EXISTS messages_fts USING fts5(text,content='messages',content_rowid='id');
        CREATE TRIGGER IF NOT EXISTS message_insert AFTER INSERT ON messages BEGIN
            INSERT INTO messages_fts(rowid,text) VALUES(new.id,new.text);
        END;
        CREATE TRIGGER IF NOT EXISTS message_delete AFTER DELETE ON messages BEGIN
            INSERT INTO messages_fts(messages_fts,rowid,text) VALUES('delete',old.id,old.text);
        END;")
}

fn sql(e: rusqlite::Error) -> String {
    format!("Workspace: {e}")
}
impl VectorStore {
    pub fn checkpoint(&self, patch: Checkpoint) -> Result<(), String> {
        let mut db = self.open()?;
        schema(&db).map_err(sql)?;
        let tx = db.transaction().map_err(sql)?;
        if patch.ordered_ids.is_empty()
            || !patch
                .ordered_ids
                .iter()
                .any(|id| Some(id.as_str()) == patch.metadata["activeChatId"].as_str())
        {
            return Err("Invalid active chat".into());
        }
        tx.execute_batch("CREATE TEMP TABLE keep(id TEXT PRIMARY KEY,position INTEGER);")
            .map_err(sql)?;
        for (i, id) in patch.ordered_ids.iter().enumerate() {
            tx.execute("INSERT INTO keep VALUES(?1,?2)", params![id, i])
                .map_err(sql)?;
        }
        tx.execute(
            "DELETE FROM chats WHERE id NOT IN (SELECT id FROM keep)",
            [],
        )
        .map_err(sql)?;
        for chat in patch.chats {
            let id = chat["id"].as_str().ok_or("Invalid chat")?;
            if !patch.ordered_ids.iter().any(|k| k == id) {
                return Err("Unexpected chat".into());
            }
            tx.execute("DELETE FROM chats WHERE id=?1", [id])
                .map_err(sql)?;
            tx.execute(
                "INSERT INTO chats VALUES(?1,0,?2)",
                params![id, chat.to_string()],
            )
            .map_err(sql)?;
            let mut insert = tx
                .prepare(
                    "INSERT INTO messages(chat_id,branch_id,position,text) VALUES(?1,?2,?3,?4)",
                )
                .map_err(sql)?;
            let mut branches = std::collections::HashSet::new();
            for branch in chat["branches"].as_array().ok_or("Missing branches")? {
                let branch_id = branch["id"].as_str().ok_or("Invalid branch")?;
                if !branches.insert(branch_id) {
                    return Err("Duplicate branch".into());
                }
                for (i, message) in branch["messages"]
                    .as_array()
                    .ok_or("Missing messages")?
                    .iter()
                    .enumerate()
                {
                    insert
                        .execute(params![
                            id,
                            branch_id,
                            i,
                            message["text"].as_str().ok_or("Missing text")?
                        ])
                        .map_err(sql)?;
                }
            }
            if !branches.contains(
                chat["activeBranchId"]
                    .as_str()
                    .ok_or("Missing active branch")?,
            ) {
                return Err("Invalid active branch".into());
            }
        }
        tx.execute("UPDATE chats SET position=k.position FROM keep k WHERE chats.id=k.id AND chats.position<>k.position",[]).map_err(sql)?;
        if tx
            .query_row("SELECT count(*) FROM chats", [], |row| {
                row.get::<_, usize>(0)
            })
            .map_err(sql)?
            != patch.ordered_ids.len()
        {
            return Err("Incomplete snapshot".into());
        }
        tx.execute(
            "INSERT OR REPLACE INTO chat_state VALUES(1,?1)",
            [patch.metadata.to_string()],
        )
        .map_err(sql)?;
        tx.commit().map_err(sql)
    }

    pub fn snapshot(&self) -> Result<Option<Value>, String> {
        let mut db = self.open()?;
        schema(&db).map_err(sql)?;
        let tx = db.transaction().map_err(sql)?;
        let Some(raw) = tx
            .query_row("SELECT metadata FROM chat_state WHERE id=1", [], |r| {
                r.get::<_, String>(0)
            })
            .optional()
            .map_err(sql)?
        else {
            return Ok(None);
        };
        let mut state: Value = serde_json::from_str(&raw).map_err(|e| e.to_string())?;
        let mut stmt = tx
            .prepare("SELECT record FROM chats ORDER BY position")
            .map_err(sql)?;
        let mut chats = Vec::new();
        for row in stmt.query_map([], |r| r.get::<_, String>(0)).map_err(sql)? {
            chats.push(serde_json::from_str(&row.map_err(sql)?).map_err(|e| e.to_string())?);
        }
        state["chats"] = Value::Array(chats);
        Ok(Some(state))
    }

    pub fn search_history(&self, query: &str, offset: usize) -> Result<Vec<SearchRow>, String> {
        let Some(expr) = sanitize_fts_query(query) else {
            return Ok(vec![]);
        };
        let db = self.open()?;
        schema(&db).map_err(sql)?;
        let mut stmt=db.prepare("SELECT chat_id,branch_id,position,m.text FROM messages_fts JOIN messages m ON m.id=messages_fts.rowid WHERE messages_fts MATCH ?1 ORDER BY bm25(messages_fts),m.id LIMIT 50 OFFSET ?2").map_err(sql)?;
        let rows = stmt
            .query_map(params![expr, offset], |r| {
                Ok(SearchRow {
                    chat_id: r.get(0)?,
                    branch_id: r.get(1)?,
                    position: r.get(2)?,
                    text: r.get(3)?,
                })
            })
            .map_err(sql)?;
        rows.collect::<rusqlite::Result<_>>().map_err(sql)
    }
}

#[test]
fn draft_patch_and_rollback_preserve_branch_membership() {
    use serde_json::json;
    let root = std::env::temp_dir().join(uuid::Uuid::new_v4().to_string());
    let db = VectorStore::new(root.join("workspace-v3.db"));
    let patch = |chats, draft: &str| Checkpoint {
        chats,
        ordered_ids: vec!["a".into()],
        metadata: json!({"activeChatId":"a","drafts":{"a":draft}}),
    };
    let msg = json!({"id":"shared","text":"needle"});
    let chat = json!({"id":"a","activeBranchId":"main","branches":[{"id":"main","messages":[msg]},{"id":"copy","messages":[msg]}]});
    db.checkpoint(patch(vec![chat.clone()], "first")).unwrap();
    db.checkpoint(patch(vec![], "second")).unwrap();
    assert!(db
        .checkpoint(patch(vec![json!({"id":"a"})], "lost"))
        .is_err());
    let state = db.snapshot().unwrap().unwrap();
    assert_eq!(state["chats"][0], chat);
    assert_eq!(state["drafts"]["a"], "second");
    assert_eq!(db.search_history("needle", 0).unwrap().len(), 2);
    std::fs::remove_dir_all(root).unwrap();
}
