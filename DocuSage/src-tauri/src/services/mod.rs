pub mod ai_client;
pub mod context_engine;
pub mod device;
pub mod document_pipeline;
pub mod embedding;
pub mod local_engine;
pub mod local_log;
pub mod local_runtime;
pub mod local_stream;
pub mod local_template;
pub mod local_worker;
pub mod sse;
pub mod vector_store;
pub mod index_jobs;
pub mod workspace;
pub mod citations;
pub mod context_budget;
pub mod metrics;
#[cfg(test)]
mod retrieval_eval;
pub mod compare_documents;
#[cfg(test)]
mod ocr_worker;
pub mod chat_workspace;
