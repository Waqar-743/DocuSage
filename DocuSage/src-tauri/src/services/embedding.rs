//! Legacy settings only. Indexing and retrieval have no network transport.
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum EmbeddingBackendKind {
    Auto,
    None,
    LocalLlama,
    Ollama,
    Gemini,
    OpenAiCompatible,
}

impl Default for EmbeddingBackendKind {
    fn default() -> Self {
        Self::None
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[serde(default)]
pub struct EmbeddingConfig {
    pub backend: EmbeddingBackendKind,
    pub model: String,
    pub base_url: Option<String>,
    pub provider_id: Option<String>,
}

impl Default for EmbeddingConfig {
    fn default() -> Self {
        Self {
            backend: EmbeddingBackendKind::None,
            model: String::new(),
            base_url: None,
            provider_id: None,
        }
    }
}

#[test]
fn legacy_profiles_cannot_enable_embedding_dispatch() {
    use crate::state::RagConfig;
    for backend in [
        "auto",
        "none",
        "localLlama",
        "ollama",
        "gemini",
        "openAiCompatible",
    ] {
        let cfg: RagConfig = serde_json::from_value(serde_json::json!({
            "embedding":{"backend":backend,"providerId":"sentinel","baseUrl":"https://example.invalid"}
        })).unwrap();
        let effective = cfg.lexical().embedding;
        assert_eq!(effective.backend, EmbeddingBackendKind::None);
        assert!(effective.provider_id.is_none() && effective.base_url.is_none());
    }
}

#[test]
fn fresh_defaults_and_legacy_profiles_are_lexical() {
    let defaults = crate::state::RagConfig::default();
    assert_eq!(defaults.embedding.backend, EmbeddingBackendKind::None);
    let legacy: crate::state::RagConfig =
        serde_json::from_str(r#"{"topK":4,"embedding":{"backend":"gemini","model":"secret"}}"#)
            .unwrap();
    let effective = legacy.clone().lexical();
    assert_eq!(effective.top_k, 4);
    assert_eq!(legacy.embedding.model, "secret");
    assert_eq!(effective.embedding.model, "");
}
