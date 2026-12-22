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

// Deliberately test-only until there is a reviewed file, reference set and a passing scorecard.
#[cfg(test)]
mod experiment {
    use llama_cpp_2::{
        context::params::{LlamaContextParams, LlamaPoolingType},
        llama_backend::LlamaBackend,
        llama_batch::LlamaBatch,
        model::{params::LlamaModelParams, LlamaModel},
    };
    use sha2::{Digest, Sha256};
    const PREFIX: &str = "Represent this sentence for searching relevant passages: ";

    fn normalize(input: &[f32]) -> Result<Vec<f32>, String> {
        let norm = input.iter().map(|v| v * v).sum::<f32>().sqrt();
        if input.len() != 384 || !norm.is_finite() || norm <= f32::EPSILON {
            return Err("Invalid encoder output".into());
        }
        Ok(input.iter().map(|v| v / norm).collect())
    }

    #[test]
    fn reject_unusable_vectors() {
        for bad in [
            vec![0.; 384],
            vec![f32::NAN; 384],
            vec![f32::INFINITY; 384],
            vec![1.; 383],
        ] {
            assert!(normalize(&bad).is_err())
        }
        let out = normalize(&[1.; 384]).unwrap();
        assert!((out.iter().map(|x| x * x).sum::<f32>() - 1.).abs() < 0.0001);
    }

    #[test]
    #[ignore = "requires a separately reviewed BGE-small-en-v1.5 GGUF and reference outputs"]
    fn encoder_parity() -> Result<(), String> {
        let path = std::env::var("DOCUSAGE_TEST_ENCODER").map_err(|_| "Missing pack")?;
        let pin =
            std::env::var("DOCUSAGE_TEST_ENCODER_SHA256").map_err(|_| "Missing reviewed digest")?;
        let hash = hex::encode(Sha256::digest(
            std::fs::read(&path).map_err(|e| e.to_string())?,
        ));
        if hash != pin {
            return Err("Encoder checksum mismatch".into());
        }
        let reference =
            std::env::var("DOCUSAGE_TEST_REFERENCE").map_err(|_| "Missing reference")?;
        let examples: Vec<(String, bool, Vec<f32>)> =
            serde_json::from_slice(&std::fs::read(reference).map_err(|e| e.to_string())?)
                .map_err(|e| e.to_string())?;
        if !examples.iter().any(|r| r.1) || !examples.iter().any(|r| !r.1) {
            return Err("Require query and document references".into());
        }
        let backend = LlamaBackend::init().map_err(|e| e.to_string())?;
        let model = LlamaModel::load_from_file(
            &backend,
            &path,
            &LlamaModelParams::default().with_n_gpu_layers(0),
        )
        .map_err(|e| e.to_string())?;
        for (text, query, gold) in examples {
            let text = if query {
                format!("{PREFIX}{text}")
            } else {
                text
            };
            let tokens = model.vocab().tokenize(text.as_bytes(), true, false);
            if tokens.is_empty() || tokens.len() > 512 {
                return Err("Invalid input length".into());
            }
            let mut batch = LlamaBatch::new(512, 1);
            batch
                .add_sequence(&tokens, 0, true)
                .map_err(|e| e.to_string())?;
            let params = LlamaContextParams::default()
                .with_n_ctx(std::num::NonZeroU32::new(512))
                .with_n_batch(512)
                .with_embeddings(true)
                .with_pooling_type(LlamaPoolingType::Cls);
            let mut ctx = model
                .new_context(&backend, params)
                .map_err(|e| e.to_string())?;
            ctx.encode(&mut batch).map_err(|e| e.to_string())?;
            let vector = normalize(ctx.embeddings_seq_ith(0).map_err(|e| e.to_string())?)?;
            let similarity = vector
                .iter()
                .zip(normalize(&gold)?)
                .map(|(a, b)| a * b)
                .sum::<f32>();
            if similarity < 0.999 {
                return Err("Reference parity failed".into());
            }
        }
        Ok(())
    }
}
