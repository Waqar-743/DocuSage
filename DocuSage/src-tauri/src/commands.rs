//! Thin Tauri command handlers delegating to modular backend services.

use std::path::PathBuf;

use futures_util::StreamExt;
use serde::{Deserialize, Serialize};
use tauri::{Emitter, Manager};

use crate::providers::{api_key_for, resolve_provider, AiProviderKind};
use crate::services::ai_client::{stream_chat_completion, ChatMessage};
use crate::services::context_engine::{prepare_context, resolve_vector_db_path, ContextTelemetry};
use crate::services::document_pipeline::{canonical_source, ALLOWED_EXTENSIONS};
use crate::services::index_jobs::{Evidence, Publication};
use crate::services::local_runtime::{
    read_persisted_local_state, write_persisted_local_state, LocalRuntimeStatus,
};
use crate::services::metrics::Timer;
use crate::services::vector_store::{IndexedDocument, VectorStore};
use crate::state::{AppState, RagConfig};

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct DownloadProgressPayload {
    filename: String,
    downloaded: u64,
    total: u64,
    percent: f32,
    speed_bps: u64,
    eta_secs: Option<u64>,
    stage: String,
    done: bool,
    error: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DownloadedModel {
    pub filename: String,
    pub path: String,
    pub size_bytes: u64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PartialDownload {
    pub filename: String,
    pub path: String,
    pub downloaded_bytes: u64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LocalModelTestResult {
    pub ok: bool,
    pub message: String,
    pub reply: Option<String>,
    pub duration_ms: Option<u64>,
    pub model: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct IngestResult {
    pub id: String,
    pub revision_id: String,
    pub partial_pages: Vec<u32>,
    pub file_name: String,
    pub chunk_count: usize,
    pub char_count: usize,
    pub source_path: String,
    pub has_embeddings: bool,
    pub embedding_model: Option<String>,
}

#[derive(Deserialize, Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct ChatSendRequest {
    pub prompt: String,
    pub history: Vec<ChatMessage>,
    pub request_id: String,
    #[serde(default)]
    pub attached_paths: Vec<String>,
    pub provider_id: Option<String>,
    pub model_override: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatSendResponse {
    pub reply: String,
    pub stopped: bool,
    pub telemetry: ContextTelemetry,
}

fn vector_store_for(app: &tauri::AppHandle) -> Result<VectorStore, String> {
    let path = resolve_vector_db_path(app.path().app_data_dir().ok())?;
    Ok(VectorStore::new(path))
}

use crate::providers::{chat_policy, AiProviderConfig, ChatPolicy, ServiceAddress};
use crate::services::ai_client::{chat_payload, effective_model, Payload};
use crate::services::context_engine::PreparedContext;
use crate::state::RequestHandle;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatPlan {
    service: ServiceAddress,
    #[serde(flatten)]
    policy: ChatPolicy,
    plan_id: String,
    request_id: String,
    destination: String,
    model: String,
    prompt: String,
    history: Vec<ChatMessage>,
    system_prompt: String,
    expires_at: u64,
    telemetry: ContextTelemetry,
}
pub struct Pending {
    service: ServiceAddress,
    generation: u64,
    req: ChatSendRequest,
    fingerprint: Vec<u8>,
    until: std::time::Instant,
}

struct Confirmation {
    plan: Pending,
    approve_full: bool,
    reviewed: bool,
}

fn render(
    provider: &AiProviderConfig,
    req: &ChatSendRequest,
    context: &PreparedContext,
) -> Result<(Payload, Vec<u8>), String> {
    use sha2::{Digest, Sha256};
    let payload = chat_payload(
        provider,
        req.model_override.as_deref(),
        &context.system_prompt,
        &req.history,
        &req.prompt,
        !req.attached_paths.is_empty(),
    )?;
    let mut digest = Sha256::new();
    digest.update(
        serde_json::to_vec(&(provider, req, &context.telemetry, &payload.url))
            .map_err(|e| e.to_string())?,
    );
    digest.update(&payload.body);
    Ok((payload, digest.finalize().to_vec()))
}

fn take_plan<'a>(state: &'a AppState, id: &str) -> Result<(Pending, RequestHandle<'a>), String> {
    // Keep the plan lock until Stop can find the active request.
    let mut plans = state.plans.lock().unwrap();
    let plan = plans.remove(id).ok_or("Request expired or already used")?;
    let handle = state.register_request(&plan.req.request_id)?;
    Ok((plan, handle))
}

#[tauri::command]
pub fn agree_chat_service(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
    plan_id: String,
) -> Result<(), String> {
    state.online()?;
    let service = {
        let plans = state.plans.lock().unwrap();
        let plan = plans.get(&plan_id).ok_or("Request cancelled or expired")?;
        if plan.until <= std::time::Instant::now()
            || plan.generation != state.generation.load(std::sync::atomic::Ordering::SeqCst)
        {
            return Err("Request changed or expired".into());
        }
        plan.service.clone()
    };
    crate::providers::agree_to_service(&app, service)
}

fn approved_payload(
    state: &AppState,
    provider: &AiProviderConfig,
    req: &ChatSendRequest,
    prepared: &PreparedContext,
    approval: Option<Confirmation>,
    policy: ChatPolicy,
) -> Result<Payload, String> {
    state.online()?;
    let Confirmation {
        plan,
        approve_full,
        reviewed,
    } = approval.ok_or("Prepared request required")?;
    if policy.needs_agreement || plan.service != ServiceAddress::for_provider(provider)? {
        return Err("Agree to this service address before sending.".into());
    }
    if policy.review_required && !reviewed {
        return Err("Review this message before sending.".into());
    }
    let (payload, digest) = render(provider, req, prepared)?;
    if plan.generation != state.generation.load(std::sync::atomic::Ordering::SeqCst)
        || plan.until <= std::time::Instant::now()
        || plan.fingerprint != digest
        || (!approve_full
            && (prepared.telemetry.mode == crate::services::context_engine::ContextMode::Full
                || prepared.telemetry.scope.iter().any(|d| d.full_text)))
    {
        return Err("The request changed or expired. Try sending again.".into());
    }
    Ok(payload)
}

async fn context(
    app: &tauri::AppHandle,
    state: &AppState,
    req: &ChatSendRequest,
    local: bool,
    cancel: tokio_util::sync::CancellationToken,
) -> Result<PreparedContext, String> {
    let mut config = state.rag_config.read().unwrap().clone().lexical();
    config.validate()?;
    if !req.attached_paths.is_empty() {
        let window = if local {
            state.local_runtime.context_length().unwrap_or(2048)
        } else {
            8192
        };
        config.token_budget = crate::services::context_budget::passage_limit(
            window,
            &req.prompt,
            config.token_budget,
        )?;
    }
    let store = vector_store_for(app)?.cancellable(cancel);
    prepare_context(
        &req.request_id,
        &req.prompt,
        &req.attached_paths,
        &config,
        &state.doc_cache,
        &store,
        None,
        None,
    )
    .await
    .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn prepare_chat(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
    mut req: ChatSendRequest,
) -> Result<ChatPlan, String> {
    state.online()?;
    let handle = state.register_request(&req.request_id)?;
    let generation = state.generation.load(std::sync::atomic::Ordering::SeqCst);
    let provider = resolve_provider(&app, req.provider_id.as_deref())?;
    if provider.provider == AiProviderKind::Local {
        return Err("Local calls use chat_send".into());
    }
    let model = effective_model(&provider, req.model_override.as_deref())?;
    let prepared = context(&app, &state, &req, false, handle.token.clone()).await?;
    crate::services::context_budget::remote_history(
        &mut req.history,
        &prepared.system_prompt,
        &req.prompt,
    )?;
    let (payload, fingerprint) = render(&provider, &req, &prepared)?;
    let destination = payload.url;
    let service = ServiceAddress::for_provider(&provider)?;
    let policy = chat_policy(&app, &service);
    let plan_id = uuid::Uuid::new_v4().to_string();
    let mut plans = state.plans.lock().unwrap();
    plans.retain(|_, p| p.until > std::time::Instant::now() && p.req.request_id != req.request_id);
    state.online()?;
    if generation != state.generation.load(std::sync::atomic::Ordering::SeqCst) {
        return Err("Settings changed. Try sending again.".into());
    }
    if handle.token.is_cancelled() || plans.len() >= 16 {
        return Err("Cancelled or too many pending requests".into());
    }
    plans.insert(
        plan_id.clone(),
        Pending {
            service: service.clone(),
            generation,
            fingerprint,
            req: req.clone(),
            until: std::time::Instant::now() + std::time::Duration::from_secs(60),
        },
    );
    Ok(ChatPlan {
        service,
        policy,
        plan_id,
        request_id: req.request_id,
        destination,
        model,
        prompt: req.prompt,
        history: req.history,
        system_prompt: prepared.system_prompt,
        telemetry: prepared.telemetry,
        expires_at: std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap_or_default()
            .as_millis() as u64
            + 60000,
    })
}

#[tauri::command]
pub async fn confirm_chat(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
    plan_id: String,
    approve_full: bool,
    reviewed: bool,
) -> Result<ChatSendResponse, String> {
    let (plan, handle) = take_plan(&state, &plan_id)?;
    execute(
        app,
        state.clone(),
        plan.req.clone(),
        handle,
        Some(Confirmation {
            plan,
            approve_full,
            reviewed,
        }),
    )
    .await
}

#[tauri::command]
pub async fn chat_send(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
    req: ChatSendRequest,
) -> Result<ChatSendResponse, String> {
    let handle = state.register_request(&req.request_id)?;
    execute(app, state.clone(), req, handle, None).await
}

async fn execute(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
    req: ChatSendRequest,
    handle: RequestHandle<'_>,
    approval: Option<Confirmation>,
) -> Result<ChatSendResponse, String> {
    let mut events =
        crate::services::ai_client::ChatEvents::new(&app, &req.request_id, handle.token.clone());
    let provider = resolve_provider(&app, req.provider_id.as_deref())?;
    let is_local = provider.provider == AiProviderKind::Local;
    if is_local == approval.is_some() {
        return Err("Provider changed or prepared request required".into());
    }
    let mut prepared = tokio::select! {result=context(&app,&state,&req,is_local,handle.token.clone())=>result?,_=handle.token.cancelled()=>return Err("Cancelled".into())};
    if handle.token.is_cancelled() {
        return Err("Cancelled".into());
    }
    if is_local {
        let _ = app.emit("chat-context", &prepared.telemetry);
    }
    if is_local && !state.local_runtime.is_chat_loaded().await {
        let _timer = Timer::start("workerLoad");
        // Zero-config auto-start: automatically load a downloaded GGUF model in-process.
        let load = tokio::select! {
            result=load_model(app.clone(),state.clone(),None)=>result,
            _=handle.token.cancelled()=>{
                let mut persisted=read_persisted_local_state(&app);
                persisted.loading_in_progress=None;
                write_persisted_local_state(&app,&persisted);
                return Err("Cancelled".into())
            }
        };
        if let Err(err) = load {
            if state.has_active_downloads() && err.contains("No downloaded GGUF models") {
                return Err(
                    "Your local model is still downloading. Wait for the download on the main banner to finish, or switch to a cloud model."
                        .to_string(),
                );
            }
            return Err(err);
        }
        if !req.attached_paths.is_empty() {
            let actual = context(&app, &state, &req, true, handle.token.clone()).await?;
            if actual.telemetry.scope != prepared.telemetry.scope {
                return Err("SourceUnavailable: sources changed while loading the model".into());
            }
            prepared = actual;
            let _ = app.emit("chat-context", &prepared.telemetry);
        }
    }

    let grounded = !req.attached_paths.is_empty();
    let (mut reply, stopped) = if is_local {
        loop {
            let outcome = state
                .local_runtime
                .stream_chat(
                    &mut events,
                    &prepared.system_prompt,
                    &req.history,
                    &req.prompt,
                    provider.temperature,
                    grounded,
                    handle.token.clone(),
                )
                .await;
            match outcome {
                Err(ref e)
                    if e.starts_with("BudgetExceeded:")
                        && !handle.token.is_cancelled()
                        && prepared.shrink() =>
                {
                    let _ = app.emit("chat-context", &prepared.telemetry);
                }
                other => break other?,
            }
        }
    } else {
        let service = ServiceAddress::for_provider(&provider)?;
        let policy = chat_policy(&app, &service);
        let generation = state.generation.load(std::sync::atomic::Ordering::SeqCst);
        let payload = approved_payload(&state, &provider, &req, &prepared, approval, policy)?;
        let _ = app.emit("chat-context", &prepared.telemetry);
        let api_key = api_key_for(&provider)?;
        state.online()?;
        if handle.token.is_cancelled()
            || generation != state.generation.load(std::sync::atomic::Ordering::SeqCst)
        {
            return Err("Request cancelled or changed".into());
        }
        stream_chat_completion(
            &mut events,
            &state.http,
            &provider,
            &api_key,
            payload,
            handle.token.clone(),
        )
        .await?
    };

    let stopped = stopped || handle.token.is_cancelled();
    events.finish(stopped);
    if reply.is_empty() {
        reply = if stopped {
            "Generation stopped.".to_string()
        } else {
            "No response generated.".to_string()
        };
    }

    if !stopped {
        crate::services::citations::mark(&reply, &mut prepared.telemetry);
    }
    Ok(ChatSendResponse {
        reply,
        stopped,
        telemetry: prepared.telemetry,
    })
}

// Backwards-compatible aliases for legacy callers/scripts.
#[tauri::command]
pub async fn chat_general(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
    prompt: String,
    history: Vec<ChatMessage>,
    request_id: String,
) -> Result<String, String> {
    let res = chat_send(
        app,
        state,
        ChatSendRequest {
            prompt,
            history,
            request_id,
            attached_paths: Vec::new(),
            provider_id: Some("local".into()),
            model_override: None,
        },
    )
    .await?;
    Ok(res.reply)
}

#[tauri::command]
pub async fn chat_rag(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
    prompt: String,
    history: Vec<ChatMessage>,
    request_id: String,
    source_path: String,
) -> Result<String, String> {
    let res = chat_send(
        app,
        state,
        ChatSendRequest {
            prompt,
            history,
            request_id,
            attached_paths: vec![source_path],
            provider_id: Some("local".into()),
            model_override: None,
        },
    )
    .await?;
    Ok(res.reply)
}

#[tauri::command]
pub async fn chat_cloud(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
    prompt: String,
    history: Vec<ChatMessage>,
    request_id: String,
) -> Result<String, String> {
    let res = chat_send(
        app,
        state,
        ChatSendRequest {
            prompt,
            history,
            request_id,
            attached_paths: Vec::new(),
            provider_id: None,
            model_override: None,
        },
    )
    .await?;
    Ok(res.reply)
}

#[tauri::command]
pub async fn chat_cloud_rag(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
    prompt: String,
    history: Vec<ChatMessage>,
    request_id: String,
    source_path: String,
) -> Result<String, String> {
    let res = chat_send(
        app,
        state,
        ChatSendRequest {
            prompt,
            history,
            request_id,
            attached_paths: vec![source_path],
            provider_id: None,
            model_override: None,
        },
    )
    .await?;
    Ok(res.reply)
}

#[tauri::command]
pub fn stop_chat(state: tauri::State<'_, AppState>, request_id: String) -> Result<(), String> {
    stop_request(&state, &request_id)
}

fn stop_request(state: &AppState, request_id: &str) -> Result<(), String> {
    let mut plans = state.plans.lock().unwrap();
    plans.retain(|_, p| !request_id.is_empty() && p.req.request_id != request_id);
    state.cancel_request(request_id)?;
    Ok(())
}

#[tauri::command]
pub fn get_allowed_extensions() -> Vec<String> {
    ALLOWED_EXTENSIONS
        .iter()
        .map(|s| (*s).to_string())
        .collect()
}

#[tauri::command]
pub fn control_index_job(
    state: tauri::State<'_, AppState>,
    file_path: String,
    action: String,
) -> Result<(), String> {
    let key = state
        .picks
        .lock()
        .unwrap()
        .get(&file_path)
        .cloned()
        .unwrap_or(file_path);
    state.jobs.update(&key, &action)
}

/// One extractor at a time, with independently cancellable publications.
#[tauri::command]
pub async fn ingest_document(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
    file_path: String,
) -> Result<IngestResult, String> {
    let pick = state.picks.lock().unwrap().get(&file_path).cloned();
    let key = pick.clone().unwrap_or_else(|| file_path.clone());
    let ticket = state.jobs.begin(key.clone())?;
    let control = ticket.control.clone();
    let publication = state.publication.clone();
    let _writer = tokio::select! {
        guard = state.imports.lock() => guard,
        _ = control.cancellation.cancelled() => return Err("Cancelled".into()),
    };
    let store = vector_store_for(&app)?;
    let picked = pick.is_some();
    let picks = state.picks.clone();
    let cfg = state.rag_config.read().unwrap().clone();
    let result = tokio::task::spawn_blocking(move || {
        control.checkpoint()?;
        let docs = store.list_documents()?;
        if !picked
            && !docs
                .iter()
                .any(|d| d.path == file_path && d.revision_id.is_some())
        {
            return Err(
                "SourceUnavailable: choose this file again in the native picker".to_string(),
            );
        }
        let source_path = canonical_source(&file_path);
        if source_path != key {
            return Err("Choose the redirected file again".into());
        }
        let file_name = std::path::Path::new(&source_path)
            .file_name()
            .ok_or("Missing filename")?
            .to_string_lossy()
            .into_owned();
        if let Some(doc) = docs
            .iter()
            .find(|d| d.path == source_path && d.revision_id.is_some())
        {
            let hash = crate::services::index_jobs::digest_with(
                &source_path,
                Some(&control.cancellation),
            )?;
            let revision = format!("v3-{}-{}-{hash}", cfg.chunk_size, cfg.chunk_overlap);
            if doc.revision_id.as_ref() == Some(&revision) {
                control.checkpoint()?;
                let _publication = publication.lock().unwrap();
                control.ensure_active()?;
                if canonical_source(&file_path) != source_path
                    || !store.has_document(&source_path)?
                {
                    return Err("Choose the file again".into());
                }
                return Ok(IngestResult {
                    id: doc.id.clone(),
                    revision_id: revision,
                    partial_pages: doc.partial_pages.clone(),
                    file_name,
                    chunk_count: doc.chunk_count,
                    char_count: doc.char_count,
                    source_path,
                    has_embeddings: false,
                    embedding_model: None,
                });
            }
        }
        let data = Publication::extract_with(&source_path, &cfg, |page, total| {
            control.checkpoint()?;
            let stage = if total == 1 && page == 0 {
                "publishing"
            } else {
                "extracting"
            };
            let _ = app.emit(
                "index-progress",
                serde_json::json!({"filePath":file_path,"page":page,"total":total,"stage":stage}),
            );
            Ok(())
        })?;
        if crate::services::index_jobs::digest_with(&source_path, Some(&control.cancellation))?
            != data.digest
        {
            return Err("File changed during import. Retry.".into());
        }
        control.checkpoint()?;
        let _publication = publication.lock().unwrap();
        control.ensure_active()?;
        let authorized = if picked {
            picks.lock().unwrap().get(&file_path) == Some(&source_path)
        } else {
            store.has_document(&source_path)?
        };
        if !authorized || canonical_source(&file_path) != source_path {
            return Err("Choose the file again".into());
        }
        let id = store.publish(&source_path, &file_name, &data)?;
        Ok(IngestResult {
            id,
            revision_id: data.revision,
            partial_pages: data.partial,
            file_name,
            chunk_count: data.chunks.len(),
            char_count: data.chars,
            source_path,
            has_embeddings: false,
            embedding_model: None,
        })
    })
    .await
    .map_err(|e| e.to_string())??;
    state.invalidate_plans();
    Ok(result)
}

#[tauri::command]
pub async fn search_passages(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
    scope: Vec<String>,
    query: String,
    limit: usize,
    request_id: String,
) -> Result<Vec<Evidence>, String> {
    let request = state.register_request(&request_id)?;
    let store = vector_store_for(&app)?.cancellable(request.token.clone());
    static READS: tokio::sync::Semaphore = tokio::sync::Semaphore::const_new(3);
    let permit = tokio::select! {
        permit=READS.acquire()=>permit.map_err(|e|e.to_string())?,
        _=request.token.cancelled()=>return Err("Cancelled".into()),
    };
    let task = tokio::task::spawn_blocking(move || {
        let _permit = permit;
        let docs = store.resolve(&scope, false)?;
        store
            .passages(&docs, &query, limit, usize::MAX, false)
            .map(|rows| rows.into_iter().map(|row| row.evidence).collect())
    });
    tokio::select! {result=task=>result.map_err(|e|e.to_string())?,_=request.token.cancelled()=>Err("Cancelled".into())}
}
#[tauri::command]
pub async fn read_evidence_context(
    app: tauri::AppHandle,
    id: String,
    snapshot: bool,
) -> Result<crate::services::workspace::ReadingWindow, String> {
    let store = vector_store_for(&app)?;
    tokio::task::spawn_blocking(move || store.reading_window(&id, snapshot))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn read_evidence(app: tauri::AppHandle, id: String) -> Result<Evidence, String> {
    let store = vector_store_for(&app)?;
    tokio::task::spawn_blocking(move || store.evidence(&id))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn delete_document(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
    file_path: String,
) -> Result<(), String> {
    let canonical = state
        .picks
        .lock()
        .unwrap()
        .get(&file_path)
        .cloned()
        .unwrap_or(file_path);
    let _ = state.jobs.update(&canonical, "cancel");
    state.invalidate_plans();
    let publication = state.publication.clone();
    let picks = state.picks.clone();
    state.doc_cache.invalidate(std::path::Path::new(&canonical));
    let store = vector_store_for(&app)?;
    tokio::task::spawn_blocking(move || {
        let _publication = publication.lock().unwrap();
        store.delete_document(&canonical)?;
        picks.lock().unwrap().retain(|_, v| v != &canonical);
        Ok(())
    })
    .await
    .map_err(|e| format!("Delete document task failed: {e}"))?
}

#[tauri::command]
pub async fn list_indexed_documents(app: tauri::AppHandle) -> Result<Vec<IndexedDocument>, String> {
    let store = vector_store_for(&app)?;
    tokio::task::spawn_blocking(move || store.list_documents())
        .await
        .map_err(|e| format!("List documents task failed: {e}"))?
}

// ─────────────────────────────────────────────────────────────────────────────
// On-demand Local Runtime (`llama-server`) & GGUF Model Management
// ─────────────────────────────────────────────────────────────────────────────

#[tauri::command]
pub async fn get_local_runtime_status(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
) -> Result<LocalRuntimeStatus, String> {
    Ok(state.local_runtime.status(&app).await)
}

#[tauri::command]
pub async fn install_local_runtime(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
    preferred_backend: Option<String>,
) -> Result<LocalRuntimeStatus, String> {
    state
        .local_runtime
        .install_runtime(&app, preferred_backend)
        .await
}

#[tauri::command]
pub async fn load_model(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
    path: Option<String>,
) -> Result<String, String> {
    let mut gguf_files: Vec<PathBuf> = Vec::new();
    let mut dirs_to_scan: Vec<PathBuf> = Vec::new();

    if let Some(ref p) = path {
        let new_path = PathBuf::from(p);
        if new_path.is_file() {
            return connect_model(app, state, new_path.to_string_lossy().into_owned()).await;
        }
        *state
            .model_path
            .write()
            .map_err(|e| format!("model_path lock: {e}"))? = new_path.clone();
        dirs_to_scan.push(new_path);
    } else {
        // Automatically check managed app_data_dir/models first, then configured path & Documents.
        if let Ok(app_models) = app.path().app_data_dir().map(|d| d.join("models")) {
            dirs_to_scan.push(app_models);
        }
        let current = state
            .model_path
            .read()
            .map_err(|e| format!("model_path lock: {e}"))?
            .clone();
        if !dirs_to_scan.contains(&current) {
            dirs_to_scan.push(current);
        }
        if let Some(docs) = dirs::document_dir().map(|d| d.join("DocuSage").join("models")) {
            if !dirs_to_scan.contains(&docs) {
                dirs_to_scan.push(docs);
            }
        }
    }

    let mut seen = std::collections::HashSet::new();
    for dir in &dirs_to_scan {
        if !dir.is_dir() {
            continue;
        }
        if let Ok(entries) = std::fs::read_dir(dir) {
            for entry in entries.flatten() {
                let p = entry.path();
                if p.extension()
                    .and_then(|x| x.to_str())
                    .is_some_and(|x| x.eq_ignore_ascii_case("gguf"))
                {
                    let name = p
                        .file_name()
                        .map(|n| n.to_string_lossy().into_owned())
                        .unwrap_or_default();
                    if seen.insert(name) {
                        gguf_files.push(p);
                    }
                }
            }
        }
    }
    gguf_files.sort();

    let connected = state
        .connected_model_file
        .read()
        .map_err(|e| e.to_string())?
        .clone();
    let target = connected
        .and_then(|name| {
            gguf_files
                .iter()
                .find(|p| p.file_name().and_then(|n| n.to_str()) == Some(name.as_str()))
                .cloned()
        })
        .or_else(|| {
            // Prefer a chat model over an embedding model when auto-selecting.
            gguf_files
                .iter()
                .find(|p| {
                    let lower = p
                        .file_name()
                        .map(|n| n.to_string_lossy().to_ascii_lowercase())
                        .unwrap_or_default();
                    !lower.contains("embed") && !lower.contains("bge-")
                })
                .cloned()
        })
        .or_else(|| gguf_files.into_iter().next())
        .ok_or_else(|| {
            "No downloaded GGUF models found yet. Download a model in Settings -> Local AI & GGUF."
                .to_string()
        })?;

    connect_model(app, state, target.to_string_lossy().into_owned()).await
}

#[tauri::command]
pub async fn connect_model(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
    file_path: String,
) -> Result<String, String> {
    let path = PathBuf::from(&file_path);
    if !path.is_file() {
        return Err(format!("Model file not found: {}", path.display()));
    }
    let status = state
        .local_runtime
        .start_chat_model(&app, &path, None)
        .await?;

    if let Some(parent) = path.parent() {
        if let Ok(mut mp) = state.model_path.write() {
            *mp = parent.to_path_buf();
        }
    }
    let filename = status
        .loaded_model
        .clone()
        .unwrap_or_else(|| path.file_name().unwrap().to_string_lossy().into_owned());
    if let Ok(mut cf) = state.connected_model_file.write() {
        *cf = Some(filename.clone());
    }
    Ok(format!("Connected to: {filename}"))
}

#[tauri::command]
pub async fn connect_embedding_model(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
    file_path: String,
) -> Result<LocalRuntimeStatus, String> {
    let path = PathBuf::from(&file_path);
    state.local_runtime.start_embedding_model(&app, &path).await
}

#[tauri::command]
pub async fn disconnect_model(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
) -> Result<(), String> {
    state.local_runtime.stop_chat().await;
    if let Ok(mut cf) = state.connected_model_file.write() {
        *cf = None;
    }
    let mut persisted = read_persisted_local_state(&app);
    persisted.last_connected_model = None;
    persisted.last_connected_path = None;
    persisted.loading_in_progress = None;
    write_persisted_local_state(&app, &persisted);
    Ok(())
}

#[tauri::command]
pub async fn restart_ai_engine(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
) -> Result<String, String> {
    state.cancel_all_requests();
    state.local_runtime.stop_chat().await;
    let res = load_model(app, state.clone(), None).await;
    if res.is_err() {
        if let Ok(mut cf) = state.connected_model_file.write() {
            *cf = None;
        }
    }
    res
}

#[cfg(test)]
fn sha256_from_header(value: &str) -> Option<String> {
    let trimmed = value.trim().trim_start_matches("W/").trim_matches('"');
    if trimmed.len() == 64 && trimmed.bytes().all(|b| b.is_ascii_hexdigit()) {
        Some(trimmed.to_ascii_lowercase())
    } else {
        None
    }
}

const CATALOG: &[(&str, &str)] = &[
    (
        "Qwen3.5-0.8B-Q6_K.gguf",
        "8408c5c222111cec253682b49eece2a02ed641ded68490001ec4ee160e71098e",
    ),
    (
        "LFM2.5-1.2B-Instruct-Q5_K_M.gguf",
        "fa03f3ac4da941a53a0cd4450aacf6a80804c6a1ff885d2fdcbe9406c03215c4",
    ),
    (
        "Qwen3.5-2B-Q4_K_M.gguf",
        "aaf42c8b7c3cab2bf3d69c355048d4a0ee9973d48f16c731c0520ee914699223",
    ),
    (
        "LFM2.5-2.6B-Q4_K_M.gguf",
        "02a8b7e17487d326e46d68ce0ba24211e1b80a14c4cd0597fa73c1cd697f52ed",
    ),
    (
        "Qwen3.5-4B-Q4_K_M.gguf",
        "00fe7986ff5f6b463e62455821146049db6f9313603938a70800d1fb69ef11a4",
    ),
    (
        "gemma-4-E2B_q4_0-it.gguf",
        "fa401b55b07ee70a54c6dae3903c783a6e65064312529ea57175cb5f8dec6634",
    ),
    (
        "gemma-4-E4B_q4_0-it.gguf",
        "676c35070db6dbe52f93e9c864ee0fba4eddea94b9c875d9cb10daff453fbaee",
    ),
    (
        "LFM2.5-1.2B-Thinking-Q5_K_M.gguf",
        "babe5939c947665fd57d02357661329990e9b9f7b8b3015d1c40e8621602467d",
    ),
    (
        "LFM2.5-1.2B-Nova-Function-Calling.Q5_K_M.gguf",
        "027bf0a0b22267843e5b2142e890a3f8367244b9a9a0a0f3f0f8c096c06c14cd",
    ),
    (
        "LFM2.5-1.2B-JP-202606-Q5_K_M.gguf",
        "8f7b42aafe57c51e1f6453b6488a801e9fe255558f4a91ac3f823c105b00decf",
    ),
    (
        "Qwen3.5-2B-Artemis-Q5_K_M.gguf",
        "00643c030243fd097ea7e3b3877f06c740562b4ed066964b2cd6d13c23c9820d",
    ),
    (
        "Qwen3.5-2B.Q4_K_M.gguf",
        "35cb3a5a72ef06911a391dfb9924ab7b009c2e69718f2a92974b0c61e468974d",
    ),
    (
        "Qwen3.5-4B-3D-Coder-Q4_K_M.gguf",
        "32c37c83d3ca055d30aefa679f1a1670d3e2eb889ee7cc805792d53f219cfae8",
    ),
    (
        "Qwen3.5-4B.Q4_K_M.gguf",
        "e1a4a9886699fecb153747ae97aeb413a7e6bd69da80037aa66cef9a3c656d85",
    ),
    (
        "security-gemma-4-e2b-it.Q4_K_M.gguf",
        "9046894db49c38390088d151dd73397ce1a948480862b3fb8fcbb1b9e977ee5e",
    ),
];

fn owned_file(root: &std::path::Path, path: &std::path::Path) -> Result<(), String> {
    if !root.symlink_metadata().map_err(|e| e.to_string())?.is_dir() {
        return Err("Managed directory must not be a link".into());
    }
    let root = root.canonicalize().map_err(|e| e.to_string())?;
    let metadata = path.symlink_metadata().map_err(|e| e.to_string())?;
    if !metadata.is_file()
        || path.canonicalize().map_err(|e| e.to_string())?.parent() != Some(&root)
        || path
            .file_name()
            .is_none_or(|s| s.to_string_lossy().contains(':'))
    {
        return Err("External models are read-only".into());
    }
    Ok(())
}

fn content_range_start(value: &str) -> Option<u64> {
    let range = value.trim().strip_prefix("bytes ")?;
    let (start, _) = range.split_once('-')?;
    start.trim().parse().ok()
}

fn content_range_total(value: &str) -> Option<u64> {
    let (_, total_str) = value.trim().rsplit_once('/')?;
    total_str.trim().parse().ok()
}

async fn compute_file_sha256(path: PathBuf) -> Result<String, String> {
    tokio::task::spawn_blocking(move || {
        use sha2::{Digest, Sha256};
        use std::io::Read;
        let mut file =
            std::fs::File::open(&path).map_err(|e| format!("Cannot read downloaded file: {e}"))?;
        let mut hasher = Sha256::new();
        let mut buf = vec![0u8; 1024 * 1024];
        loop {
            let n = file
                .read(&mut buf)
                .map_err(|e| format!("Cannot read downloaded file: {e}"))?;
            if n == 0 {
                break;
            }
            hasher.update(&buf[..n]);
        }
        Ok(hex::encode(hasher.finalize()))
    })
    .await
    .map_err(|e| format!("SHA-256 verification task failed: {e}"))?
}

#[tauri::command]
pub fn cancel_download(
    state: tauri::State<'_, AppState>,
    filename: String,
) -> Result<bool, String> {
    state.cancel_download(&filename)
}

#[tauri::command]
pub async fn download_model(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
    url: String,
    filename: String,
    expected_sha256: Option<String>,
) -> Result<String, String> {
    if filename.is_empty()
        || filename.contains(['/', '\\'])
        || !filename.to_lowercase().ends_with(".gguf")
    {
        return Err("Use a plain .gguf filename without directory components.".into());
    }
    let parsed_url = reqwest::Url::parse(&url).map_err(|_| "Invalid download URL")?;
    state.online()?;
    if parsed_url.scheme() != "https" {
        return Err("HTTPS required".into());
    }
    let expected_hash = CATALOG
        .iter()
        .find(|(name, _)| *name == filename)
        .map(|(_, hash)| hash.to_string())
        .ok_or("No reviewed checksum. Import a verified local file instead.")?;
    if expected_sha256
        .as_deref()
        .is_some_and(|h| !h.eq_ignore_ascii_case(&expected_hash))
    {
        return Err("Catalog checksum mismatch".into());
    }
    let dl_handle = state.register_download(&filename)?;
    let cancel_token = dl_handle.token.clone();

    let models_dir = app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join("models");
    tokio::fs::create_dir_all(&models_dir)
        .await
        .map_err(|e| e.to_string())?;
    if !models_dir
        .symlink_metadata()
        .map_err(|e| e.to_string())?
        .is_dir()
    {
        return Err("Invalid managed directory".into());
    }
    let dest = models_dir.join(&filename);
    if dest.symlink_metadata().is_ok() {
        owned_file(&models_dir, &dest)?;
        if compute_file_sha256(dest.clone()).await? != expected_hash {
            return Err("Existing model checksum mismatch".into());
        }
        if let Ok(mut f) = tokio::fs::File::open(&dest).await {
            use tokio::io::AsyncReadExt;
            let mut header = [0u8; 4];
            if f.read_exact(&mut header).await.is_ok() && &header == b"GGUF" {
                if let Ok(mut mp) = state.model_path.write() {
                    *mp = models_dir.clone();
                }
                let size = tokio::fs::metadata(&dest)
                    .await
                    .map(|m| m.len())
                    .unwrap_or(0);
                let _ = app.emit(
                    "download-progress",
                    DownloadProgressPayload {
                        filename: filename.clone(),
                        downloaded: size,
                        total: size,
                        percent: 100.0,
                        speed_bps: 0,
                        eta_secs: Some(0),
                        stage: "finished".into(),
                        done: true,
                        error: None,
                    },
                );
                return Ok(dest.to_string_lossy().into_owned());
            }
        }
        return Err("Unable to verify existing file".into());
    }

    let partial = models_dir.join(format!("{filename}.part"));
    if partial.symlink_metadata().is_ok() {
        owned_file(&models_dir, &partial)?;
    }
    let mut existing_bytes = tokio::fs::metadata(&partial)
        .await
        .map(|m| m.len())
        .unwrap_or(0);

    let result = async {
        use tokio::io::{AsyncReadExt, AsyncWriteExt};

        let mut req = reqwest::Client::builder().https_only(true).build().map_err(|e|e.to_string())?.get(parsed_url);
        if existing_bytes > 0 {
            req = req.header("Range", format!("bytes={existing_bytes}-"));
        }
        state.online()?;
        let response=tokio::select!{
            biased;
            _=cancel_token.cancelled()=>return Err("Cancelled".into()),
            response=req.send()=>response.map_err(|e|format!("Download request failed: {}",e.without_url()))?
        };

        let status = response.status().as_u16();
        let expected_hash = Some(expected_hash);
        let already_complete = status == 416 && existing_bytes > 0;
        if !already_complete && !response.status().is_success() {
            return Err(format!("Download returned HTTP {}", response.status()));
        }

        let is_resumed = status == 206;
        if is_resumed {
            let range_start = response
                .headers()
                .get(reqwest::header::CONTENT_RANGE)
                .and_then(|v| v.to_str().ok())
                .and_then(content_range_start);
            if range_start != Some(existing_bytes) {
                let _ = tokio::fs::remove_file(&partial).await;
                return Err("Server resumed download at an unexpected offset. Please retry.".into());
            }
        }

        let total = if already_complete {
            existing_bytes
        } else if is_resumed {
            response
                .headers()
                .get(reqwest::header::CONTENT_RANGE)
                .and_then(|v| v.to_str().ok())
                .and_then(content_range_total)
                .unwrap_or_else(|| existing_bytes.saturating_add(response.content_length().unwrap_or(0)))
        } else {
            existing_bytes = 0;
            response.content_length().unwrap_or(0)
        };

        let mut downloaded = existing_bytes;
        let _ = app.emit(
            "download-progress",
            DownloadProgressPayload {
                filename: filename.clone(),
                downloaded,
                total,
                percent: if total > 0 {
                    (downloaded as f32 / total as f32) * 100.0
                } else {
                    0.0
                },
                speed_bps: 0,
                eta_secs: None,
                stage: "downloading".into(),
                done: false,
                error: None,
            },
        );

        if !already_complete {
            let mut file = if is_resumed && existing_bytes > 0 {
                tokio::fs::OpenOptions::new()
                    .append(true)
                    .open(&partial)
                    .await
                    .map_err(|e| format!("Cannot open partial download: {e}"))?
            } else {
                tokio::fs::File::create(&partial)
                    .await
                    .map_err(|e| format!("Cannot create download file: {e}"))?
            };

            let mut stream = response.bytes_stream();
            let mut last_event = std::time::Instant::now();
            let mut bytes_at_last_event = downloaded;
            let mut speed_bps: f64 = 0.0;

            loop {
                let next_chunk = tokio::select! {
                    _ = cancel_token.cancelled() => {
                        let _ = file.flush().await;
                        drop(file);
                        let _ = app.emit(
                            "download-progress",
                            DownloadProgressPayload {
                                filename: filename.clone(),
                                downloaded,
                                total,
                                percent: if total > 0 { (downloaded as f32 / total as f32) * 100.0 } else { 0.0 },
                                speed_bps: 0,
                                eta_secs: None,
                                stage: "cancelled".into(),
                                done: true,
                                error: Some("Download paused. Click Download again to resume.".into()),
                            },
                        );
                        return Err("Download cancelled.".into());
                    }
                    chunk = stream.next() => chunk,
                };

                let Some(chunk_res) = next_chunk else {
                    break;
                };
                let chunk = chunk_res
                    .map_err(|e| format!("Download interrupted (resume supported): {}", e.without_url()))?;
                file.write_all(&chunk).await.map_err(|e| e.to_string())?;
                downloaded = downloaded.saturating_add(chunk.len() as u64);

                let elapsed = last_event.elapsed();
                if elapsed >= std::time::Duration::from_millis(200) {
                    let instant =
                        (downloaded.saturating_sub(bytes_at_last_event)) as f64 / elapsed.as_secs_f64();
                    speed_bps = if speed_bps == 0.0 {
                        instant
                    } else {
                        speed_bps * 0.7 + instant * 0.3
                    };
                    let speed_u64 = speed_bps as u64;
                    let eta_secs = if total > downloaded && speed_u64 > 0 {
                        Some((total - downloaded) / speed_u64)
                    } else {
                        None
                    };
                    let _ = app.emit(
                        "download-progress",
                        DownloadProgressPayload {
                            filename: filename.clone(),
                            downloaded,
                            total,
                            percent: if total > 0 {
                                (downloaded as f32 / total as f32) * 100.0
                            } else {
                                0.0
                            },
                            speed_bps: speed_u64,
                            eta_secs,
                            stage: "downloading".into(),
                            done: false,
                            error: None,
                        },
                    );
                    last_event = std::time::Instant::now();
                    bytes_at_last_event = downloaded;
                }
            }

            if downloaded < 4 || (total > 0 && downloaded + (total / 100).max(1024) < total) {
                return Err("Model download is incomplete. Click Download again to resume.".into());
            }
            file.flush().await.map_err(|e| e.to_string())?;
            file.sync_all().await.map_err(|e| e.to_string())?;
            drop(file);
        }

        let _ = app.emit(
            "download-progress",
            DownloadProgressPayload {
                filename: filename.clone(),
                downloaded,
                total: total.max(downloaded),
                percent: 100.0,
                speed_bps: 0,
                eta_secs: Some(0),
                stage: "verifying".into(),
                done: false,
                error: None,
            },
        );

        let mut header = [0u8; 4];
        tokio::fs::File::open(&partial)
            .await
            .map_err(|e| e.to_string())?
            .read_exact(&mut header)
            .await
            .map_err(|e| e.to_string())?;
        if &header != b"GGUF" {
            let _ = tokio::fs::remove_file(&partial).await;
            return Err("Downloaded file is not a valid GGUF model (possibly an error page).".into());
        }

        if let Some(expected) = expected_hash {
            let actual = compute_file_sha256(partial.clone()).await?;
            if actual != expected {
                let _ = tokio::fs::remove_file(&partial).await;
                return Err("Downloaded file failed SHA-256 checksum verification. Please download again.".into());
            }
        }

        if cancel_token.is_cancelled(){return Err("Cancelled".into())}
        tokio::fs::rename(&partial, &dest)
            .await
            .map_err(|e| e.to_string())?;
        if let Ok(mut mp) = state.model_path.write() {
            *mp = models_dir.clone();
        }
        let _ = app.emit(
            "download-progress",
            DownloadProgressPayload {
                filename: filename.clone(),
                downloaded,
                total: total.max(downloaded),
                percent: 100.0,
                speed_bps: 0,
                eta_secs: Some(0),
                stage: "finished".into(),
                done: true,
                error: None,
            },
        );
        Ok(dest.to_string_lossy().into_owned())
    }
    .await;

    if let Err(ref error) = result {
        if !cancel_token.is_cancelled() {
            let saved_bytes = tokio::fs::metadata(&partial)
                .await
                .map(|m| m.len())
                .unwrap_or(0);
            let _ = app.emit(
                "download-progress",
                DownloadProgressPayload {
                    filename,
                    downloaded: saved_bytes,
                    total: 0,
                    percent: 0.0,
                    speed_bps: 0,
                    eta_secs: None,
                    stage: "error".into(),
                    done: true,
                    error: Some(error.clone()),
                },
            );
        }
    }
    result
}

#[tauri::command]
pub fn list_partial_downloads(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
) -> Result<Vec<PartialDownload>, String> {
    let state_dir = state
        .model_path
        .read()
        .map_err(|e| format!("Lock error: {e}"))?
        .clone();
    let app_dir = app.path().app_data_dir().ok().map(|p| p.join("models"));
    let docs_dir = dirs::document_dir().map(|p| p.join("DocuSage").join("models"));

    let mut dirs_to_scan = Vec::new();
    for dir in [app_dir, Some(state_dir), docs_dir].into_iter().flatten() {
        if !dirs_to_scan.contains(&dir) {
            dirs_to_scan.push(dir);
        }
    }

    let mut partials = Vec::new();
    let mut seen = std::collections::HashSet::new();

    for dir in &dirs_to_scan {
        if !dir.is_dir() {
            continue;
        }
        if let Ok(entries) = std::fs::read_dir(dir) {
            for entry in entries.flatten() {
                let path = entry.path();
                let raw_name = path
                    .file_name()
                    .map(|n| n.to_string_lossy().into_owned())
                    .unwrap_or_default();
                let Some(filename) = raw_name.strip_suffix(".part") else {
                    continue;
                };
                if !filename.to_ascii_lowercase().ends_with(".gguf") {
                    continue;
                }
                let downloaded_bytes = entry.metadata().map(|m| m.len()).unwrap_or(0);
                if downloaded_bytes == 0 {
                    continue;
                }
                if seen.insert(filename.to_string()) {
                    partials.push(PartialDownload {
                        filename: filename.to_string(),
                        path: path.to_string_lossy().into_owned(),
                        downloaded_bytes,
                    });
                }
            }
        }
    }

    partials.sort_by(|a, b| a.filename.cmp(&b.filename));
    Ok(partials)
}

#[tauri::command]
pub fn delete_partial_download(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
    filename: String,
) -> Result<(), String> {
    if filename.is_empty()
        || filename.contains(['/', '\\'])
        || !filename.to_lowercase().ends_with(".gguf")
    {
        return Err("Use a plain .gguf filename without directory components.".into());
    }
    let _ = state.cancel_download(&filename);

    let root = app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join("models");
    let candidate = root.join(format!("{filename}.part"));
    owned_file(&root, &candidate)?;
    std::fs::remove_file(candidate).map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn list_downloaded_models(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
) -> Result<Vec<DownloadedModel>, String> {
    let state_dir = state
        .model_path
        .read()
        .map_err(|e| format!("Lock error: {e}"))?
        .clone();
    let app_dir = app.path().app_data_dir().ok().map(|p| p.join("models"));
    let docs_dir = dirs::document_dir().map(|p| p.join("DocuSage").join("models"));

    let mut dirs_to_scan = vec![state_dir];
    for extra in [app_dir, docs_dir].into_iter().flatten() {
        if !dirs_to_scan.contains(&extra) {
            dirs_to_scan.push(extra);
        }
    }

    let mut models = Vec::new();
    let mut seen = std::collections::HashSet::new();

    for dir in &dirs_to_scan {
        if !dir.is_dir() {
            continue;
        }
        if let Ok(entries) = std::fs::read_dir(dir) {
            for entry in entries.flatten() {
                let path = entry.path();
                if !path
                    .extension()
                    .and_then(|e| e.to_str())
                    .is_some_and(|e| e.eq_ignore_ascii_case("gguf"))
                {
                    continue;
                }
                let filename = path
                    .file_name()
                    .map(|n| n.to_string_lossy().into_owned())
                    .unwrap_or_default();
                if seen.insert(filename.clone()) {
                    let size_bytes = entry.metadata().map(|m| m.len()).unwrap_or(0);
                    models.push(DownloadedModel {
                        filename,
                        path: path.to_string_lossy().into_owned(),
                        size_bytes,
                    });
                }
            }
        }
    }

    models.sort_by(|a, b| a.filename.cmp(&b.filename));
    Ok(models)
}

#[tauri::command]
pub fn delete_model(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
    file_path: String,
) -> Result<(), String> {
    let path = PathBuf::from(&file_path);
    if !path.is_file()
        || !path
            .extension()
            .is_some_and(|ext| ext.eq_ignore_ascii_case("gguf"))
    {
        return Err("Only a GGUF model file can be deleted.".into());
    }
    let filename = path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("")
        .to_string();

    let is_loaded_in_memory = state.local_runtime.is_busy()
        || state.local_runtime.loaded_model_name().as_deref() == Some(filename.as_str());
    if is_loaded_in_memory {
        return Err("Cannot delete the currently loaded model. Click Unload first.".to_string());
    }
    owned_file(
        &app.path()
            .app_data_dir()
            .map_err(|e| e.to_string())?
            .join("models"),
        &path,
    )?;
    std::fs::remove_file(&path).map_err(|e| format!("Failed to delete: {e}"))?;
    if let Ok(mut cf) = state.connected_model_file.write() {
        if cf.as_deref() == Some(filename.as_str()) {
            *cf = None;
        }
    }
    let mut persisted = read_persisted_local_state(&app);
    if persisted.last_connected_model.as_deref() == Some(filename.as_str()) {
        persisted.last_connected_model = None;
        persisted.last_connected_path = None;
        write_persisted_local_state(&app, &persisted);
    }
    Ok(())
}

#[tauri::command]
pub fn get_models_dir(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
) -> Result<String, String> {
    if let Ok(app_models) = app.path().app_data_dir().map(|d| d.join("models")) {
        if app_models.is_dir() && crate::path_has_gguf(&app_models) {
            return Ok(app_models.to_string_lossy().into_owned());
        }
    }
    let configured = state
        .model_path
        .read()
        .map_err(|e| format!("Lock error: {e}"))?
        .clone();
    if configured.is_dir() && crate::path_has_gguf(&configured) {
        return Ok(configured.to_string_lossy().into_owned());
    }
    if let Ok(app_models) = app.path().app_data_dir().map(|d| d.join("models")) {
        return Ok(app_models.to_string_lossy().into_owned());
    }
    Ok(configured.to_string_lossy().into_owned())
}

/// One-click live test for the built-in local GGUF model.
/// Automatically loads a downloaded chat model if none is active yet — no manual path setup required.
#[tauri::command]
pub async fn test_local_model(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
) -> Result<LocalModelTestResult, String> {
    let status = state.local_runtime.status(&app).await;
    if !status.running {
        if let Err(err) = load_model(app.clone(), state.clone(), None).await {
            return Ok(LocalModelTestResult {
                ok: false,
                message: err,
                reply: None,
                duration_ms: None,
                model: None,
            });
        }
    }

    match state.local_runtime.quick_test_chat().await {
        Ok((model, reply, duration_ms)) => Ok(LocalModelTestResult {
            ok: true,
            message: format!(
                "{} responded in {:.2}s.",
                model,
                duration_ms as f64 / 1000.0
            ),
            reply: Some(reply),
            duration_ms: Some(duration_ms),
            model: Some(model),
        }),
        Err(err) => Ok(LocalModelTestResult {
            ok: false,
            message: err,
            reply: None,
            duration_ms: None,
            model: status.loaded_model,
        }),
    }
}

#[tauri::command]
pub fn get_connected_model(state: tauri::State<'_, AppState>) -> Result<Option<String>, String> {
    Ok(state
        .connected_model_file
        .read()
        .map_err(|e| format!("Lock error: {e}"))?
        .clone())
}

#[tauri::command]
pub fn legacy_embedding_mode(
    app: tauri::AppHandle,
) -> Result<Option<crate::services::embedding::EmbeddingBackendKind>, String> {
    use crate::services::embedding::EmbeddingBackendKind;
    let dir = app.path().app_config_dir().map_err(|e| e.to_string())?;
    for name in ["rag-config.pre-lexical.json", "rag-config.json"] {
        match std::fs::read(dir.join(name)) {
            Ok(raw) => {
                let cfg: RagConfig = serde_json::from_slice(&raw).map_err(|e| e.to_string())?;
                let kind = cfg.embedding.backend;
                return Ok((kind != EmbeddingBackendKind::None).then_some(kind));
            }
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => continue,
            Err(e) => return Err(e.to_string()),
        }
    }
    Ok(None)
}

#[tauri::command]
pub fn get_rag_config(state: tauri::State<'_, AppState>) -> Result<RagConfig, String> {
    Ok(state
        .rag_config
        .read()
        .map_err(|e| format!("Lock error: {e}"))?
        .clone())
}

#[tauri::command]
pub fn save_rag_config(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
    config: RagConfig,
) -> Result<(), String> {
    config.validate()?;
    let config = config.lexical();
    let path = app
        .path()
        .app_config_dir()
        .map_err(|e| e.to_string())?
        .join("rag-config.json");
    std::fs::create_dir_all(path.parent().ok_or("Invalid config directory")?)
        .map_err(|e| e.to_string())?;
    let legacy = path.with_file_name("rag-config.pre-lexical.json");
    if path.exists() && !legacy.exists() {
        std::fs::copy(&path, legacy).map_err(|e| e.to_string())?;
    }
    std::fs::write(
        path,
        serde_json::to_vec_pretty(&config).map_err(|e| e.to_string())?,
    )
    .map_err(|e| e.to_string())?;
    *state
        .rag_config
        .write()
        .map_err(|e| format!("Lock error: {e}"))? = config;
    state.invalidate_plans();
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn owned_files_never_authorize_siblings() {
        let root = std::env::temp_dir().join(uuid::Uuid::new_v4().to_string());
        let managed = root.join("models");
        std::fs::create_dir_all(&managed).unwrap();
        for name in ["model.gguf", "model.gguf.part"] {
            std::fs::write(managed.join(name), "GGUF").unwrap();
            std::fs::write(root.join(name), "GGUF").unwrap();
            assert!(owned_file(&managed, &managed.join(name)).is_ok());
            assert!(owned_file(&managed, &root.join(name)).is_err());
        }
        std::fs::remove_dir_all(root).unwrap();
    }
    #[test]
    fn concurrent_request_registration_and_cancellation_work() {
        let state = AppState::new(PathBuf::new());
        let h1 = state.register_request("req-1").unwrap();
        let h2 = state.register_request("req-2").unwrap();
        // Duplicate ID is rejected, distinct IDs (Model Compare) run in parallel.
        assert!(state.register_request("req-1").is_err());

        assert!(state.cancel_request("req-1").unwrap());
        assert!(h1.token.is_cancelled());
        assert!(!h2.token.is_cancelled());

        drop(h1);
        drop(h2);
        assert!(state.register_request("req-1").is_ok());
    }

    #[test]
    fn rag_config_rejects_invalid_ranges() {
        let mut cfg = RagConfig::default();
        cfg.top_k = 0;
        assert!(cfg.validate().is_err());
        cfg.top_k = 8;
        cfg.chunk_overlap = cfg.chunk_size;
        assert!(cfg.validate().is_err());
        cfg.chunk_overlap = 50;
        cfg.token_budget = 100;
        assert!(cfg.validate().is_err());
    }

    #[test]
    fn download_helpers_parse_sha256_and_content_range() {
        let hash = "a".repeat(64);
        assert_eq!(
            sha256_from_header(&format!("\"{hash}\"")),
            Some(hash.clone())
        );
        assert_eq!(sha256_from_header(&format!("W/\"{hash}\"")), Some(hash));
        assert_eq!(sha256_from_header("\"abc123\""), None);

        assert_eq!(content_range_start("bytes 1024-4095/4096"), Some(1024));
        assert_eq!(content_range_start("bytes 0-0/1"), Some(0));
        assert_eq!(content_range_start("bytes */1000"), None);
        assert_eq!(content_range_total("bytes 1024-4095/4096"), Some(4096));
        assert_eq!(content_range_total("bytes 0-0/*"), None);
    }

    #[test]
    fn download_registration_and_cancellation_work() {
        let state = AppState::new(PathBuf::new());
        let handle = state.register_download("model.gguf").unwrap();
        assert!(state.register_download("model.gguf").is_err());
        assert!(state.cancel_download("model.gguf").unwrap());
        assert!(handle.token.is_cancelled());
        drop(handle);
        assert!(state.register_download("model.gguf").is_ok());
    }
}

#[tauri::command]
pub fn get_network_mode(state: tauri::State<'_, AppState>) -> String {
    if state.online().is_ok() {
        "localContent"
    } else {
        "strictOffline"
    }
    .into()
}
#[tauri::command]
pub fn set_network_mode(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
    mode: String,
) -> Result<(), String> {
    let dir = app.path().app_config_dir().map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let path = dir.join("strict-offline");
    let strict = match mode.as_str() {
        "strictOffline" => {
            std::fs::write(path, b"offline").map_err(|e| e.to_string())?;
            true
        }
        "localContent" => {
            if path.try_exists().map_err(|e| e.to_string())? {
                std::fs::remove_file(path).map_err(|e| e.to_string())?;
            }
            false
        }
        _ => return Err("Unknown network mode".into()),
    };
    state
        .offline
        .store(strict, std::sync::atomic::Ordering::SeqCst);
    if strict {
        state.invalidate_plans();
        state.cancel_request("")?;
        for token in state.active_downloads.lock().unwrap().values() {
            token.cancel();
        }
    }
    Ok(())
}
#[tauri::command]
pub fn open_external(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
    url: String,
) -> Result<(), String> {
    use tauri_plugin_opener::OpenerExt;
    state.online()?;
    let parsed = reqwest::Url::parse(&url).map_err(|_| "Invalid URL")?;
    if parsed.scheme() != "https" || !parsed.username().is_empty() || parsed.password().is_some() {
        return Err("HTTPS required".into());
    }
    app.opener()
        .open_url(url, None::<&str>)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn compare_documents(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
    request_id: Option<String>,
    left_id: String,
    right_id: String,
    question: String,
) -> Result<crate::services::compare_documents::DocumentComparison, String> {
    let id = request_id.unwrap_or_else(|| uuid::Uuid::new_v4().to_string());
    let request = state.register_request(&id)?;
    let db = vector_store_for(&app)?.cancellable(request.token.clone());
    tokio::task::spawn_blocking(move || {
        crate::services::compare_documents::compare(&db, left_id, right_id, question)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn workspace_health(
    app: tauri::AppHandle,
    rebuild: bool,
) -> Result<crate::services::chat_workspace::WorkspaceHealth, String> {
    let store = vector_store_for(&app)?;
    tokio::task::spawn_blocking(move || store.health(rebuild))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn history_page(
    app: tauri::AppHandle,
    chat_id: String,
    branch_id: String,
    before: Option<usize>,
) -> Result<Vec<crate::services::chat_workspace::SearchRow>, String> {
    let store = vector_store_for(&app)?;
    tokio::task::spawn_blocking(move || store.history_page(&chat_id, &branch_id, before))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn checkpoint_chats(
    app: tauri::AppHandle,
    patch: crate::services::chat_workspace::Checkpoint,
) -> Result<(), String> {
    let store = vector_store_for(&app)?;
    tokio::task::spawn_blocking(move || store.checkpoint(patch))
        .await
        .map_err(|e| e.to_string())?
}
#[tauri::command]
pub async fn recover_chats(app: tauri::AppHandle) -> Result<Option<serde_json::Value>, String> {
    let store = vector_store_for(&app)?;
    tokio::task::spawn_blocking(move || store.snapshot())
        .await
        .map_err(|e| e.to_string())?
}
#[tauri::command]
pub async fn search_history(
    app: tauri::AppHandle,
    query: String,
    offset: usize,
) -> Result<Vec<crate::services::chat_workspace::SearchRow>, String> {
    let store = vector_store_for(&app)?;
    tokio::task::spawn_blocking(move || store.search_history(&query, offset))
        .await
        .map_err(|e| e.to_string())?
}

#[test]
fn remote_dispatch_requires_the_reviewed_bytes_once() {
    use crate::services::context_engine::ContextMode;
    use std::sync::atomic::Ordering;
    use std::time::{Duration, Instant};
    let state = AppState::new(std::env::temp_dir().join(uuid::Uuid::new_v4().to_string()));
    let mut provider = AiProviderConfig {
        id: "fake".into(),
        name: "fake".into(),
        provider: AiProviderKind::OpenAi,
        enabled: true,
        base_url: Some("https://first.example/v1".into()),
        model: Some("fake".into()),
        organization: None,
        project: None,
        timeout_secs: 10,
        temperature: 0.2,
        api_key_set: true,
        options: serde_json::json!({}),
    };
    let req = ChatSendRequest {
        request_id: "test".into(),
        provider_id: Some("fake".into()),
        attached_paths: vec!["fixture".into()],
        model_override: None,
        history: vec![ChatMessage {
            sender: "user".into(),
            text: "history-marker".into(),
        }],
        prompt: "question-marker".into(),
    };
    let mut context = PreparedContext {
        telemetry: ContextTelemetry {
            request_id: "test".into(),
            scope: vec![],
            invalid_aliases: vec![],
            routing_reason: String::new(),
            mode: ContextMode::Full,
            estimated_tokens: 10,
            total_chars: 22,
            document_count: 1,
            citations: vec![],
        },
        system_prompt: "chunk-marker".into(),
    };
    let (expected, fingerprint) = render(&provider, &req, &context).unwrap();
    let service = ServiceAddress::for_provider(&provider).unwrap();
    let pending = || Pending {
        service: service.clone(),
        req: req.clone(),
        fingerprint: fingerprint.clone(),
        generation: 0,
        until: Instant::now() + Duration::from_secs(60),
    };
    let agreed = ChatPolicy {
        needs_agreement: false,
        review_required: false,
    };
    let missing = ChatPolicy {
        needs_agreement: true,
        ..agreed
    };
    let review = ChatPolicy {
        review_required: true,
        ..agreed
    };
    let confirm = |policy, reviewed| {
        let approval = Confirmation {
            plan: pending(),
            approve_full: true,
            reviewed,
        };
        approved_payload(&state, &provider, &req, &context, Some(approval), policy)
    };
    assert!(confirm(missing, false).is_err());
    assert!(confirm(missing, true).is_err());
    assert!(confirm(review, false).is_err());
    assert!(confirm(review, true).is_ok());
    state
        .plans
        .lock()
        .unwrap()
        .insert("stopped".into(), pending());
    stop_request(&state, &req.request_id).unwrap();
    assert!(take_plan(&state, "stopped").is_err());
    state
        .plans
        .lock()
        .unwrap()
        .insert("starting".into(), pending());
    let (_, handle) = take_plan(&state, "starting").unwrap();
    stop_request(&state, &req.request_id).unwrap();
    assert!(handle.token.is_cancelled());
    drop(handle);

    let mut attempts = Vec::new();
    let mut fake = |p: &AiProviderConfig,
                    c: &PreparedContext,
                    approval: Option<(Pending, bool)>|
     -> Result<(), String> {
        let approval = approval.map(|(plan, approve_full)| Confirmation {
            plan,
            approve_full,
            reviewed: false,
        });
        let payload = approved_payload(&state, p, &req, c, approval, agreed)?;
        attempts.push((payload.url, payload.body, "sentinel-key"));
        Ok(())
    };
    assert!(fake(&provider, &context, None).is_err());
    assert!(fake(&provider, &context, Some((pending(), false))).is_err());
    let expired = Pending {
        until: Instant::now(),
        ..pending()
    };
    assert!(fake(&provider, &context, Some((expired, true))).is_err());
    state.offline.store(true, Ordering::SeqCst);
    assert!(fake(&provider, &context, Some((pending(), true))).is_err());
    state.offline.store(false, Ordering::SeqCst);
    context.system_prompt.push('!');
    assert!(fake(&provider, &context, Some((pending(), true))).is_err());
    context.system_prompt.pop();
    provider.base_url = Some("https://second.example/v1".into());
    assert!(fake(&provider, &context, Some((pending(), true))).is_err());
    provider.base_url = Some("https://first.example/v1".into());
    state.plans.lock().unwrap().insert("once".into(), pending());
    fake(
        &provider,
        &context,
        Some((take_plan(&state, "once").unwrap().0, true)),
    )
    .unwrap();
    assert!(take_plan(&state, "once").is_err());
    state.invalidate_plans();
    assert!(fake(&provider, &context, Some((pending(), true))).is_err());
    assert_eq!(
        attempts,
        vec![(expected.url, expected.body, "sentinel-key")]
    );
    let body = String::from_utf8_lossy(&attempts[0].1);
    assert!(
        body.contains("chunk-marker")
            && body.contains("question-marker")
            && body.contains("history-marker")
    );
    assert!(!body.contains("sentinel-key"));
}
