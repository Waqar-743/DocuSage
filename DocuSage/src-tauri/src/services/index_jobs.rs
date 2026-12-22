use super::document_pipeline::{estimate_tokens, strip_html_to_text, validate_document_path};
use super::vector_store::ChunkInput;
use crate::state::RagConfig;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Evidence {
    pub id: String,
    pub document_id: String,
    pub revision_id: String,
    pub block_id: String,
    pub document_name: String,
    pub page: Option<u32>,
    pub line_range: Option<[usize; 2]>,
    pub start_byte: usize,
    pub end_byte: usize,
    pub text: String,
    pub method: String,
}

pub struct Span {
    pub page: Option<u32>,
    pub first: usize,
    pub last: usize,
    pub start: usize,
}

pub struct Publication {
    pub revision: String,
    pub digest: String,
    pub partial: Vec<u32>,
    pub spans: Vec<Span>,
    pub chunks: Vec<ChunkInput>,
    pub chars: usize,
}

pub fn digest(path: &str) -> Result<String, String> {
    let (path, _, _) = validate_document_path(path)?;
    let mut input = std::fs::File::open(path).map_err(|e| e.to_string())?;
    let mut hasher = Sha256::new();
    use std::io::Read;
    let mut buf = [0u8; 65536];
    loop {
        let n = input.read(&mut buf).map_err(|e| e.to_string())?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
    }
    Ok(hex::encode(hasher.finalize()))
}

impl Publication {
    pub fn extract(path: &str, cfg: &RagConfig) -> Result<Self, String> {
        cfg.validate()?;
        let (file, _, _) = validate_document_path(path)?;
        let bytes = std::fs::read(&file).map_err(|e| e.to_string())?;
        let digest = hex::encode(Sha256::digest(&bytes));
        let revision = format!("v3-{}-{}-{digest}", cfg.chunk_size, cfg.chunk_overlap);
        let mut result = Self {
            revision,
            digest,
            partial: vec![],
            spans: vec![],
            chunks: vec![],
            chars: 0,
        };
        match file
            .extension()
            .unwrap_or_default()
            .to_string_lossy()
            .to_ascii_lowercase()
            .as_str()
        {
            "pdf" => {
                let doc = pdf_extract::Document::load_mem(&bytes).map_err(|e| e.to_string())?;
                if doc.is_encrypted() {
                    return Err("Encrypted PDF. Import an unlocked copy.".into());
                }
                for number in doc.get_pages().keys().copied() {
                    let mut text = String::new();
                    let status = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
                        pdf_extract::output_doc_page(
                            &doc,
                            &mut pdf_extract::PlainTextOutput::new(&mut text),
                            number,
                        )
                    }));
                    if !matches!(status, Ok(Ok(()))) {
                        result.partial.push(number);
                        continue;
                    }
                    if text
                        .chars()
                        .filter(|c| c.is_alphanumeric())
                        .take(16)
                        .count()
                        < 16
                    {
                        result.partial.push(number);
                    }
                    result.add(&text, Some(number), cfg);
                }
            }
            "html" | "htm" => result.add(
                &strip_html_to_text(&String::from_utf8_lossy(&bytes)),
                None,
                cfg,
            ),
            _ => result.add(
                std::str::from_utf8(&bytes).map_err(|_| "Convert this file to UTF-8 first")?,
                None,
                cfg,
            ),
        }
        if result.chunks.is_empty() {
            return Err(
                "No readable text. Import a searchable copy after running OCR locally.".into(),
            );
        }
        Ok(result)
    }

    // Byte offsets are relative to the extracted page, or to the UTF-8 text for non-PDF sources.
    fn add(&mut self, text: &str, page: Option<u32>, cfg: &RagConfig) {
        self.chars += text.chars().count();
        let mut start = 0;
        let mut line = 1;
        while start < text.len() {
            let mut end = text[start..]
                .char_indices()
                .nth(cfg.chunk_size * 4)
                .map_or(text.len(), |(i, _)| start + i);
            if end < text.len() {
                if let Some(i) = text[start..end]
                    .rfind(char::is_whitespace)
                    .filter(|i| *i > (end - start) / 2)
                {
                    end = start + i;
                }
            }
            let part = &text[start..end];
            if !part.trim().is_empty() {
                self.spans.push(Span {
                    page,
                    first: line,
                    last: line + part.lines().count().saturating_sub(1),
                    start,
                });
                self.chunks.push(ChunkInput {
                    content: part.into(),
                    token_count: estimate_tokens(part),
                    chunk_index: self.chunks.len(),
                    embedding: None,
                });
            }
            if end == text.len() {
                break;
            }
            let overlap = (cfg.chunk_overlap * 4).min(part.chars().count() / 2);
            let next = if overlap == 0 {
                end
            } else {
                start + part.char_indices().rev().nth(overlap - 1).unwrap().0
            };
            line += text[start..next].matches('\n').count();
            start = next;
        }
    }
}
