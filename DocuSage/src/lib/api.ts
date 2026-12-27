import { invoke } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import type {
  IndexAction, IndexProgress, DocumentComparison, Evidence, ChatPlan, NetworkMode, AiProviderConfig,
  AiProviderConfigInput,
  AssistantSettings,
  AssistantStatus,
  AssistantWindowMode,
  ChatHistoryMessage,
  ContextTelemetry,
  DownloadedModel,
  IndexedDocument,
  IngestResult,
  LocalModelTestResult,
  LocalRuntimeStatus,
  PartialDownload,
  ProviderList,
  ProviderTestResult,
  RagConfig,
} from '../types';

export type {
  AiProviderConfig,
  AiProviderConfigInput,
  AiProviderKind,
  AssistantSettings,
  AssistantStatus,
  AssistantWindowMode,
  ChatHistoryMessage,
  ContextTelemetry,
  DownloadedModel,
  IndexedDocument,
  IngestResult,
  LocalModelTestResult,
  LocalRuntimeStatus,
  PartialDownload,
  ProviderList,
  ProviderTestResult,
  ProviderVerificationStatus,
  RagConfig,
} from '../types';

export const RAG_CONFIG_DEFAULTS: RagConfig = {
  chunkSize: 500,
  chunkOverlap: 80,
  topK: 8,
  showContext: false,
  fullContextThreshold: 12000,
  tokenBudget: 4000,
  forceRagAlways: false,
  embedding: {
    backend: 'none',
    model: '',
    baseUrl: null,
    providerId: null,
  },
};

export const ASSISTANT_SETTINGS_DEFAULTS: AssistantSettings = {
  launchHidden: false,
  hideOnClose: true,
  hideFromTaskbar: true,
  autoHideOnBlur: true,
  keepModelLoaded: true,
  globalShortcut: 'Alt+Space',
  windowMode: 'spotlight',
  lastMonitorName: null,
  firstOpenDone: false,
  spotlightWidth: 440,
  spotlightHeight: 560,
  dashboardBounds: null,
};

export const DEFAULT_ALLOWED_EXTENSIONS = [
  'pdf', 'txt', 'md', 'rst', 'html', 'htm', 'py', 'js', 'ts', 'tsx', 'jsx',
  'rs', 'java', 'cpp', 'c', 'h', 'hpp', 'go', 'rb', 'php', 'swift', 'kt', 'cs',
  'json', 'yaml', 'yml', 'toml', 'xml', 'csv', 'sh', 'ps1', 'sql', 'log', 'conf', 'ini', 'env',
];

export type ChatSendRequest = {
  prompt: string;
  history: ChatHistoryMessage[];
  requestId: string;
  attachedPaths: string[];
  providerId?: string | null;
  modelOverride?: string | null;
};

export type ChatSendResponse = {
  reply: string;
  stopped: boolean;
  telemetry: ContextTelemetry;
};

export function isTauri(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

/**
 * Start native window drag on primary single-click only — deliberately ignores
 * double-clicks so double-clicking a header never maximizes or toggles fullscreen.
 */
export function handleWindowDragMouseDown(e: {
  button: number;
  detail: number;
  target: EventTarget | null;
}): void {
  if (!isTauri() || e.button !== 0 || e.detail > 1) return;
  const el = e.target as HTMLElement | null;
  if (el?.closest('button, input, select, textarea, a, [role="button"], [role="listbox"], [role="option"], [data-no-drag]')) {
    return;
  }
  void getCurrentWindow().startDragging().catch(() => {});
}

function mockDelay(ms = 400): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

// ── Unified Smart Chat ──────────────────────────────────────────────────────

export async function chatSend(req: ChatSendRequest): Promise<ChatSendResponse> {
  if (!isTauri()) {
    if (req.providerId && req.providerId !== 'local') throw Error('Prepared request required');
    const {telemetry} = previewContext(req);
    await previewWait(req.requestId, 500);
    return previewResponse(telemetry, 'local');
  }
  return invoke<ChatSendResponse>('chat_send', { req });
}

export async function stopChat(requestId: string): Promise<void> {
  if (!isTauri()) {
    previewRequests.get(requestId)?.();
    for (const [id, review] of mockReviews) if (review.req.requestId === requestId) mockReviews.delete(id);
    return;
  }
  await invoke<void>('stop_chat', { requestId });
}

// ── Multi-Format Document Pipeline & SQLite Hybrid Store ────────────────────

export async function getAllowedExtensions(): Promise<string[]> {
  if (!isTauri()) return [...DEFAULT_ALLOWED_EXTENSIONS];
  return invoke<string[]>('get_allowed_extensions');
}

const previewJobs = new Map<string, {paused:boolean, cancelled:boolean}>();

export async function controlIndexJob(filePath:string, action:IndexAction): Promise<void> {
  if (isTauri()) return invoke('control_index_job', {filePath, action});
  const job = previewJobs.get(filePath);
  if (!job) throw Error('Job finished');
  if (action === 'cancel') job.cancelled = true;
  else job.paused = action === 'pause';
}

export async function ingestDocument(filePath: string, onProgress?: (event:IndexProgress) => void): Promise<IngestResult> {
  if (isTauri()) {
    const unsubscribe = onProgress && await (await import('@tauri-apps/api/event')).listen<IndexProgress>('index-progress', ({payload}) => {
      if (payload.filePath === filePath) onProgress(payload);
    });
    try { return await invoke<IngestResult>('ingest_document', {filePath}); }
    finally { unsubscribe?.(); }
  }
  if (previewJobs.has(filePath)) throw Error('Already indexing this document');
  const job = {paused:false, cancelled:false};
  previewJobs.set(filePath, job);
  try {
    const total = /\.pdf$/i.test(filePath) ? 3 : 1;
    for (let page=1;page<=total;page++) {
      onProgress?.({filePath,stage:'extracting',page,total});
      do { await mockDelay(450/total); } while (job.paused && !job.cancelled);
      if (job.cancelled) throw Error('Cancelled');
    }
    onProgress?.({filePath,stage:'publishing',page:0,total:1});
    const fileName = filePath.split(/[\\/]/).pop() ?? filePath;
    const id = previewDocs.get(filePath)?.id ?? crypto.randomUUID();
    const revisionId = crypto.randomUUID();
    mockReviews.clear();
    const text = fileName + ' — Cancellation requires ' + (previewDocs.size % 2 ? '60' : '30') + ' days of notice. The service fee is due in January.';
    const partialPages = /scan/i.test(fileName) ? [2] : [];
    previewDocs.set(filePath, {id, revisionId, name:fileName, path:filePath, chunkCount:1,
      charCount:text.length, partialPages, updatedAt:Math.floor(Date.now()/1000), embeddingModel:null, hasEmbeddings:false});
    previewHits.set(id, {id:revisionId, documentId:id, revisionId, documentName:fileName,
      blockId:revisionId, text, startByte:0, endByte:new TextEncoder().encode(text).length, method:'keyword',
      ...(/\.pdf$/i.test(fileName) ? {page:1} : {lineRange:[1,1] as [number,number]})});
    return {
      fileName, id, revisionId, partialPages,
      chunkCount: 1,
      charCount: text.length,
      sourcePath: filePath,
      hasEmbeddings: false,
      embeddingModel: null,
    };
  } finally { previewJobs.delete(filePath); }
}

export async function deleteDocument(filePath: string): Promise<void> {
  if (!isTauri()) {
    const active = previewJobs.get(filePath);
    if (active) active.cancelled=true;
    previewHits.delete(previewDocs.get(filePath)?.id ?? '');
    previewDocs.delete(filePath);
    mockReviews.clear();
    return;
  }
  await invoke<void>('delete_document', { filePath });
}

export async function listIndexedDocuments(): Promise<IndexedDocument[]> {
  if (!isTauri()) return [...previewDocs.values()];
  return invoke<IndexedDocument[]>('list_indexed_documents');
}

// ── Built-in Isolated Local Engine (`llama.cpp`) & GGUF Models ──────────────

export async function getLocalRuntimeStatus(): Promise<LocalRuntimeStatus> {
  if (!isTauri()) {
    return {
      installed: true,
      binaryPath: 'built-in (llama.cpp)',
      running: true,
      port: null,
      baseUrl: null,
      loadedModel: 'Qwen3.5-2B-Q4_K_M.gguf',
      loadedModelPath: '/mock/models/Qwen3.5-2B-Q4_K_M.gguf',
      embeddingRunning: false,
      embeddingPort: null,
      embeddingModel: null,
      detectedBackend: 'built-in',
      platformSummary: 'browser-preview (16 GB RAM · 4 threads)',
      version: 'llama.cpp (built-in)',
      totalMemoryBytes: 16 * 1024 * 1024 * 1024,
      recommendedThreads: 4,
      contextLength: 8192,
    };
  }
  return invoke<LocalRuntimeStatus>('get_local_runtime_status');
}

export async function downloadModel(
  url: string,
  filename: string,
  expectedSha256?: string,
): Promise<string> {
  if (!isTauri()) {
    if (mockMode === 'strictOffline') throw Error('Strict offline');
    if (!expectedSha256) throw Error('No reviewed checksum');
    await mockDelay(700);
    return `/mock/models/${filename}`;
  }
  return invoke<string>('download_model', {
    url,
    filename,
    expectedSha256: expectedSha256 ?? null,
  });
}

export async function cancelDownload(filename: string): Promise<boolean> {
  if (!isTauri()) return true;
  return invoke<boolean>('cancel_download', { filename });
}

export async function listPartialDownloads(): Promise<PartialDownload[]> {
  if (!isTauri()) return [];
  return invoke<PartialDownload[]>('list_partial_downloads');
}

export async function deletePartialDownload(filename: string): Promise<void> {
  if (!isTauri()) return;
  await invoke<void>('delete_partial_download', { filename });
}

export async function listDownloadedModels(): Promise<DownloadedModel[]> {
  if (!isTauri()) {
    return [
      {
        filename: 'Llama-3.2-1B-Instruct-Q4_K_M.gguf',
        path: '/mock/models/Llama-3.2-1B-Instruct-Q4_K_M.gguf',
        sizeBytes: 734003200,
      },
    ];
  }
  return invoke<DownloadedModel[]>('list_downloaded_models');
}

export async function connectModel(filePath: string): Promise<string> {
  if (!isTauri()) {
    await mockDelay(400);
    return `Connected to: ${filePath.split(/[\\/]/).pop()}`;
  }
  return invoke<string>('connect_model', { filePath });
}

export async function connectEmbeddingModel(filePath: string): Promise<LocalRuntimeStatus> {
  if (!isTauri()) {
    await mockDelay(400);
    const status = await getLocalRuntimeStatus();
    return { ...status, embeddingRunning: true, embeddingModel: filePath.split(/[\\/]/).pop() ?? filePath };
  }
  return invoke<LocalRuntimeStatus>('connect_embedding_model', { filePath });
}

export async function disconnectModel(): Promise<void> {
  if (!isTauri()) return;
  await invoke<void>('disconnect_model');
}

export async function restartAiEngine(): Promise<string> {
  if (!isTauri()) return 'AI engine restarted (preview)';
  return invoke<string>('restart_ai_engine');
}

export async function deleteModel(filePath: string): Promise<void> {
  if (!isTauri()) return;
  await invoke<void>('delete_model', { filePath });
}

export async function getModelsDir(): Promise<string> {
  if (!isTauri()) return '/mock/models';
  return invoke<string>('get_models_dir');
}

export async function getConnectedModel(): Promise<string | null> {
  if (!isTauri()) return 'Llama-3.2-1B-Instruct-Q4_K_M.gguf';
  return invoke<string | null>('get_connected_model');
}

export async function testLocalModel(): Promise<LocalModelTestResult> {
  if (!isTauri()) {
    await mockDelay(350);
    return {
      ok: true,
      message: 'Local model responded in 0.35s.',
      reply: 'Local model is ready!',
      durationMs: 350,
      model: 'Llama-3.2-1B-Instruct-Q4_K_M.gguf',
    };
  }
  return invoke<LocalModelTestResult>('test_local_model');
}

// ── RAG & Context Config ────────────────────────────────────────────────────

export async function localMetrics(): Promise<Record<string,{count:number; medianUs:number; p95Us:number}>> {
  return isTauri() ? invoke('local_metrics') : {};
}

export async function legacyEmbeddingMode(): Promise<RagConfig['embedding']['backend'] | null> {
  return isTauri() ? invoke('legacy_embedding_mode') : null;
}

export async function getRagConfig(): Promise<RagConfig> {
  if (!isTauri()) return { ...RAG_CONFIG_DEFAULTS, embedding: { ...RAG_CONFIG_DEFAULTS.embedding } };
  return invoke<RagConfig>('get_rag_config');
}

export async function saveRagConfig(config: RagConfig): Promise<void> {
  if (!isTauri()) { mockReviews.clear(); return; }
  await invoke<void>('save_rag_config', { config });
}

// ── Spotlight / Dashboard Window Lifecycle & Clipboard ──────────────────────

export async function getAssistantStatus(): Promise<AssistantStatus> {
  if (!isTauri()) {
    return {
      isVisible: true,
      isPinned: false,
      autostartEnabled: false,
      settings: { ...ASSISTANT_SETTINGS_DEFAULTS, windowMode: 'dashboard' },
      platform: {
        platform: 'browser',
        startupHidden: 'Desktop-only',
        taskbarHidden: 'Desktop-only',
        altTabHidden: 'Desktop-only',
        focusNotes: 'Desktop-only',
      },
    };
  }
  return invoke<AssistantStatus>('get_assistant_status');
}

export async function saveAssistantSettings(settings: AssistantSettings): Promise<AssistantSettings> {
  if (!isTauri()) return settings;
  return invoke<AssistantSettings>('save_assistant_settings', { settings });
}

export async function setAssistantPinned(pinned: boolean): Promise<boolean> {
  if (!isTauri()) return pinned;
  return invoke<boolean>('set_assistant_pinned', { pinned });
}

export async function setAssistantFocusGuard(guard: {
  dialogOpen?: boolean;
  settingsOpen?: boolean;
  busy?: boolean;
}): Promise<void> {
  if (!isTauri()) return;
  await invoke<void>('set_assistant_focus_guard', {
    dialogOpen: guard.dialogOpen ?? null,
    settingsOpen: guard.settingsOpen ?? null,
    busy: guard.busy ?? null,
  });
}

export async function setAutostartEnabled(enabled: boolean): Promise<boolean> {
  if (!isTauri()) return enabled;
  return invoke<boolean>('set_autostart_enabled', { enabled });
}

export async function readClipboardText(): Promise<string> {
  if (!isTauri()) {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.readText) {
      return navigator.clipboard.readText();
    }
    return '';
  }
  return invoke<string>('read_clipboard_text');
}

export async function hideAssistantWindow(): Promise<void> {
  if (!isTauri()) return;
  await invoke<void>('hide_assistant_window');
}

export async function setAssistantWindowMode(windowMode: AssistantWindowMode): Promise<AssistantWindowMode> {
  if (!isTauri()) return windowMode;
  return invoke<AssistantWindowMode>('set_assistant_window_mode', { windowMode });
}

export async function checkForUpdates(): Promise<string> {
  if (!isTauri() && mockMode === 'strictOffline') throw Error('Strict offline');
  if (!isTauri()) return 'Updates are checked against GitHub Releases on desktop.';
  return invoke<string>('check_for_updates');
}

// ── Providers & Dynamic Model Listing ───────────────────────────────────────

export async function listAiProviderConfigs(): Promise<ProviderList> {
  if (!isTauri()) {
    return {
      activeProviderId: mockProvider,
      askBeforeOnline: mockAskBeforeOnline,
      secureStorageAvailable: true,
      providers: [
        {
          id: 'local',
          name: 'Built-in Local (GGUF)',
          provider: 'local',
          enabled: true,
          baseUrl: null,
          model: 'Llama-3.2-1B-Instruct-Q4_K_M.gguf',
          organization: null,
          project: null,
          timeoutSecs: 60,
          temperature: 0.3,
          apiKeySet: false,
          options: {},
        },
        ...mockProviders.values(),
      ],
    };
  }
  return invoke<ProviderList>('list_ai_provider_configs');
}

export async function saveAiProviderConfig(input: AiProviderConfigInput): Promise<AiProviderConfig> {
  if (!isTauri()) {
    const {apiKey, deleteApiKey, agreeToAddress, ...profile} = input;
    const saved = {
      ...profile,
      id: input.id ?? `provider-${Date.now()}`,
      apiKeySet: !deleteApiKey && Boolean(apiKey || (input.id && mockProviders.get(input.id)?.apiKeySet)),
      baseUrl: input.baseUrl ?? null,
      model: input.model ?? null,
      organization: input.organization ?? null,
      project: input.project ?? null,
    };
    if (saved.provider !== 'local') {
      const service = previewService(saved);
      if (agreeToAddress !== undefined) {
        if (!saved.enabled || new URL(agreeToAddress).href.replace(/\/+$/, '') !== service.baseUrl)
          throw Error('Check the service address in Settings.');
        mockAgreements.set(saved.id, service);
      } else if (!previewAgreed(service)) {
        mockAgreements.delete(saved.id);
      }
    }
    mockProviders.set(saved.id, saved);
    mockReviews.clear();
    return saved;
  }
  return invoke<AiProviderConfig>('save_ai_provider_config', { input });
}

export async function deleteAiProviderConfig(providerId: string): Promise<void> {
  if (!isTauri()) {
    mockProviders.delete(providerId);
    mockAgreements.delete(providerId);
    if (mockProvider === providerId) mockProvider = 'local';
    mockReviews.clear();
    return;
  }
  await invoke<void>('delete_ai_provider_config', { providerId });
}

export async function setActiveAiProvider(providerId: string): Promise<string> {
  if (!isTauri()) {
    mockReviews.clear();
    mockProvider = providerId;
    return providerId;
  }
  return invoke<string>('set_active_ai_provider', { providerId });
}

export async function testAiProviderConnection(providerId: string): Promise<ProviderTestResult> {
  if (!isTauri()) {
    if (mockMode === 'strictOffline' && providerId !== 'local') throw Error('Strict offline');
    await mockDelay(350);
    return {
      ok: true,
      status: 'verified',
      message: 'Verified (preview)',
      models: [
        { id: 'gpt-6.2-sol', label: 'GPT-6.2 Sol' },
        { id: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen' },
        { id: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5' },
      ],
    };
  }
  return invoke<ProviderTestResult>('test_ai_provider_connection', { providerId });
}

// ── External links ──────────────────────────────────────────────────────────

/** Open an http(s) URL in the user's default browser (or a new tab in preview). */
export async function openExternalUrl(url: string): Promise<void> {
  if (!isTauri() && mockMode === "strictOffline") throw Error("Strict offline");
  const parsed = new URL(url);
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password) throw Error('HTTPS required');
  if (isTauri()) {
    await invoke('open_external', { url });
    return;
  }
  // Preview must never navigate to a real destination.
}

const mockProviders = new Map<string,AiProviderConfig>();
let mockProvider = 'local';
let mockMode: NetworkMode = 'localContent';
let mockAskBeforeOnline = false;
const mockAgreements = new Map<string, ChatPlan['service']>();

function previewService(provider: AiProviderConfig): ChatPlan['service'] {
  const url = new URL(provider.baseUrl || 'https://preview.invalid/v1');
  return { id: provider.id, provider: provider.provider, baseUrl: url.href.replace(/\/+$/, '') };
}

function previewAgreed(service: ChatPlan['service']) {
  const saved = mockAgreements.get(service.id);
  return saved?.provider === service.provider && saved.baseUrl === service.baseUrl;
}

export async function setAskBeforeOnline(enabled: boolean): Promise<void> {
  if (isTauri()) return invoke('set_ask_before_online', { enabled });
  mockAskBeforeOnline = enabled;
  mockReviews.clear();
}

export async function agreeChatService(planId: string): Promise<void> {
  if (isTauri()) return invoke('agree_chat_service', { planId });
  const pending = mockReviews.get(planId);
  if (mockMode === 'strictOffline' || !pending || pending.plan.expiresAt <= Date.now())
    throw Error('Request cancelled or expired');
  const { service } = pending.plan;
  mockAgreements.set(service.id, service);
}

const mockReviews = new Map<string, { plan: ChatPlan; req: ChatSendRequest }>();
const previewRequests = new Map<string, () => void>();
async function previewWait(id: string, ms: number) {
  if (previewRequests.has(id)) throw Error('Duplicate request');
  try {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(resolve, ms);
      previewRequests.set(id, () => { clearTimeout(timer); reject(Error('Cancelled')); });
    });
  } finally { previewRequests.delete(id); }
}
function previewContext(req: ChatSendRequest): Pick<ChatPlan,'telemetry'|'systemPrompt'> {
  const citations = req.attachedPaths.map((sourcePath, i) => {
    const doc = previewDocs.get(sourcePath);
    const evidence = doc && previewHits.get(doc.id);
    if (!evidence) throw Error('SourceUnavailable: import the document again');
    return {sourcePath, documentName:evidence.documentName, evidence:structuredClone(evidence),
      alias:'E'+(i+1), cited:false, score:1, matchSource:'keyword' as const, chunkIndex:0, snippet:evidence.text};
  });
  const partial = req.attachedPaths.some(path => previewDocs.get(path)?.partialPages?.length);
  const terms = req.prompt.toLowerCase().match(/[a-z0-9]{2,}/g) ?? [];
  const supplied = partial ? citations.filter(c => terms.some(t => c.evidence.text.toLowerCase().includes(t))) : citations;
  if (citations.length && !supplied.length) throw Error('NoEvidence: try broader keywords');
  const systemPrompt = supplied.length ? 'Simulated untrusted passages\n' +
    supplied.map(c => '[' + c.alias + '] ' + JSON.stringify({document:c.documentName,passage:c.evidence.text})).join('\n') :
    'You are a helpful assistant.';
  return {systemPrompt, telemetry:{requestId:req.requestId, citations:supplied, documentCount:citations.length,
    invalidAliases:[], routingReason:partial ? 'Partial page coverage' : citations.length ? 'Complete extracted text' : 'General chat',
    scope:citations.map(c=>({documentId:c.evidence.documentId,revisionId:c.evidence.revisionId,chunkCount:1,
      partialPages:previewDocs.get(c.sourcePath)?.partialPages ?? [],fullText:supplied.includes(c)})),
    mode:partial ? 'fts5Offline' : citations.length ? 'full' : 'none',
    estimatedTokens:Math.ceil(systemPrompt.length/4), totalChars:supplied.reduce((n,c)=>n+c.evidence.text.length,0)}};
}
function previewResponse(telemetry:ContextTelemetry, model:string):ChatSendResponse {
  const first = telemetry.citations[0];
  if (first) first.cited = true;
  return {reply:'Simulated reply from ' + model + (first ? ' [' + first.alias + ']' : ''), stopped:false, telemetry};
}
export async function getNetworkMode(): Promise<NetworkMode> {
  return isTauri() ? invoke('get_network_mode') : mockMode;
}
export async function setNetworkMode(mode: NetworkMode): Promise<void> {
  if (isTauri()) return invoke('set_network_mode', { mode });
  mockMode = mode;
  if (mode === 'strictOffline') {
    mockReviews.clear();
    for (const cancel of previewRequests.values()) cancel();
  }
}
export async function prepareChat(req: ChatSendRequest): Promise<ChatPlan> {
  if (isTauri()) return invoke('prepare_chat', { req });
  if (mockMode === 'strictOffline') throw Error('Strict offline');
  const provider = mockProviders.get(req.providerId ?? mockProvider);
  if (!provider?.enabled || provider.provider === 'local') throw Error('Unknown or disabled provider');
  const model = req.modelOverride || provider.model;
  if (!model) throw Error('Choose a model');
  const url = new URL(provider.baseUrl || 'https://preview.invalid/v1');
  if (url.username || url.password || url.search || url.hash ||
      (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost','127.0.0.1','[::1]'].includes(url.hostname)))) {
    throw Error('Invalid provider URL');
  }
  const suffix = provider.provider === 'anthropic' ? '/messages' :
    provider.provider === 'googleGemini' ? '/models/' + encodeURIComponent(model) + ':streamGenerateContent?alt=sse' :
    provider.provider.startsWith('ollama') ? '/api/chat' : '/chat/completions';
  const service = previewService(provider);
  const plan: ChatPlan = {
    service, needsAgreement: !previewAgreed(service), reviewRequired: mockAskBeforeOnline,
    planId: crypto.randomUUID(), requestId: req.requestId, destination: service.baseUrl + suffix,
    model, prompt: req.prompt, history: structuredClone(req.history), expiresAt: Date.now() + 60000,
    ...previewContext(req),
  };
  for (const [key, review] of mockReviews) {
    if (review.req.requestId === req.requestId || review.plan.expiresAt <= Date.now()) mockReviews.delete(key);
  }
  if (mockReviews.size >= 16) throw Error('Too many pending reviews');
  mockReviews.set(plan.planId, structuredClone({ plan, req }));
  return plan;
}
export async function confirmChat(planId: string, approveFull = false, reviewed = false): Promise<ChatSendResponse> {
  if (isTauri()) return invoke('confirm_chat', { planId, approveFull, reviewed });
  const pending = mockReviews.get(planId);
  mockReviews.delete(planId);
  if (mockMode === 'strictOffline') throw Error('Strict offline');
  if (pending && !previewAgreed(pending.plan.service)) throw Error('Service agreement required');
  if (!pending || pending.plan.expiresAt <= Date.now() || (mockAskBeforeOnline && !reviewed) ||
      (!approveFull && (pending.plan.telemetry.mode === 'full' || pending.plan.telemetry.scope?.some(d=>d.fullText))))
    throw Error('Review required');
  await previewWait(pending.req.requestId, 100);
  return previewResponse(pending.plan.telemetry, pending.plan.model);
}

const previewDocs = new Map<string, IndexedDocument>();
const previewHits = new Map<string, Evidence>();
export async function searchPassages(scope: string[], query: string, limit: number, requestId: string): Promise<Evidence[]> {
  if (!scope.length) throw Error('Select at least one document');
  if (isTauri()) return invoke('search_passages', {scope, query, limit, requestId});
  await previewWait(requestId, 100);
  const terms = query.toLowerCase().match(/[a-z0-9]{2,}/g) ?? [];
  return scope.map(id => {
    const hit = previewHits.get(id);
    if (!hit) throw Error('SourceUnavailable');
    return hit;
  }).filter(hit => terms.some(t => hit.text.toLowerCase().includes(t))).slice(0, limit);
}
export async function readEvidence(id: string): Promise<Evidence> {
  if (isTauri()) return invoke('read_evidence', {id});
  const hit = Array.from(previewHits.values()).find(h => h.id === id);
  if (!hit) throw Error('SourceUnavailable');
  return structuredClone(hit);
}

export async function readEvidenceContext(id:string,snapshot=false):Promise<import('../types').ReadingWindow> {
  if (isTauri()) return invoke('read_evidence_context',{id,snapshot});
  const focus=await readEvidence(id);
  const doc=[...previewDocs.values()].find(d=>d.id===focus.documentId && d.revisionId===focus.revisionId);
  if (!doc) throw Error('SourceUnavailable');
  return {focus,before:null,after:null,snapshot,updatedAt:doc.updatedAt};
}

export async function compareDocuments(leftId:string, rightId:string, question:string, requestId:string=crypto.randomUUID()): Promise<DocumentComparison> {
  if (leftId === rightId || !question.trim()) throw Error('Choose two different documents and a question');
  if (isTauri()) return invoke('compare_documents', {leftId,rightId,question,requestId});
  const a = previewHits.get(leftId);
  const b = previewHits.get(rightId);
  if (!a || !b) throw Error('SourceUnavailable');
  await previewWait(requestId,100);
  if (previewHits.get(leftId) !== a || previewHits.get(rightId) !== b) throw Error('SourceUnavailable: revision changed');
  const terms = question.toLowerCase().match(/[a-z0-9]{2,}/g) ?? [];
  const hits = (hit:Evidence) => terms.some(t=>hit.text.toLowerCase().includes(t)) ? [structuredClone(hit)] : [];
  const left=hits(a), right=hits(b);
  const partial = (id:string) => [...previewDocs.values()].find(d=>d.id===id)?.partialPages ?? [];
  return {left,right,question,leftDocumentId:leftId,rightDocumentId:rightId,
    leftPartialPages:partial(leftId),rightPartialPages:partial(rightId),
    rows:left.length || right.length ? [{leftId:left[0]?.id ?? null,rightId:right[0]?.id ?? null}] : [],
    leftRevision:a.revisionId, rightRevision:b.revisionId,leftName:a.documentName,rightName:b.documentName};
}

export function comparisonMarkdown(data:DocumentComparison, includeQuotes=false): string {
  const escape = (s:string) => s.replace(/[&<>|\[\]\\`*_!]/g,c=>'&#'+c.charCodeAt(0)+';').replace(/[\r\n]+/g,' ');
  const rows = data.rows?.length ? data.rows : Array.from({length:Math.max(1,data.left.length,data.right.length)},(_,i)=>({
    leftId:data.left[i]?.id ?? null,rightId:data.right[i]?.id ?? null,
  }));
  function cell(side:'left'|'right', id:string|null) {
    const hits = data[side];
    if (!id) return hits.length ? 'No paired passage' : 'Not found in searched passages';
    const hit = hits.find(h=>h.id===id);
    const revision = side==='left' ? data.leftRevision : data.rightRevision;
    const documentId = side==='left' ? data.leftDocumentId : data.rightDocumentId;
    if (!hit || (revision && hit.revisionId!==revision) || (documentId && hit.documentId!==documentId))
      throw Error('Comparison source does not match the pinned revision');
    const location = hit.page ? 'page '+hit.page : 'lines '+(hit.lineRange?.join('-') ?? 'unknown');
    return escape(hit.documentName)+' ('+location+', '+escape(hit.revisionId)+')'+(includeQuotes ? ' “'+escape(hit.text)+'”' : '');
  }
  const heading = (name:string, revision?:string, partial?:number[]) => escape(name) +
    (revision ? ' ('+escape(revision)+')' : '') + (partial?.length ? ' · Check pages '+partial.join(', ') : '');
  return ['### '+escape(data.question),'','| '+heading(data.leftName ?? 'Left',data.leftRevision,data.leftPartialPages)+
    ' | '+heading(data.rightName ?? 'Right',data.rightRevision,data.rightPartialPages)+' |','| --- | --- |',
    ...rows.map(row=>'| '+cell('left',row.leftId)+' | '+cell('right',row.rightId)+' |')].join('\n');
}

import type { PersistedV2State } from './migration';
export type WorkspacePatch = {
  metadata: Omit<PersistedV2State, 'chats'>;
  chats: PersistedV2State['chats'];
  orderedIds: string[];
};
export type HistoryHit = {chatId:string; branchId:string; position:number; text:string};
let mockCheckpoint: PersistedV2State | null = null;
export type WorkspaceHealth = {
  documents:number; legacyDocuments:number; chats:number; messages:number; legacyStorePresent:boolean;
};
export async function workspaceHealth(rebuild=false):Promise<WorkspaceHealth> {
  if (isTauri()) return invoke('workspace_health',{rebuild});
  const chats = mockCheckpoint?.chats ?? [];
  return {documents:previewDocs.size, legacyDocuments:0, chats:chats.length, legacyStorePresent:false,
    messages:chats.reduce((n,c)=>n+c.branches.reduce((sum,b)=>sum+b.messages.length,0),0)};
}
export async function historyPage(chatId:string,branchId:string,before?:number):Promise<HistoryHit[]> {
  if (before !== undefined && (!Number.isSafeInteger(before) || before < 0)) throw Error('Invalid cursor');
  if (isTauri()) return invoke('history_page',{chatId,branchId,before:before ?? null});
  const messages = mockCheckpoint?.chats.find(c=>c.id===chatId)?.branches.find(b=>b.id===branchId)?.messages ?? [];
  const end = Math.min(before ?? messages.length, messages.length);
  const start = Math.max(0,end-50);
  return messages.slice(start,end).map((m,i)=>({chatId,branchId,position:start+i,text:m.text}));
}
export async function checkpointChats(patch:WorkspacePatch):Promise<void> {
  const ids = new Set(patch.orderedIds);
  if (!ids.has(patch.metadata.activeChatId) || ids.size !== patch.orderedIds.length ||
      new Set(patch.chats.map(c=>c.id)).size !== patch.chats.length ||
      patch.chats.some(c=>!ids.has(c.id) || !c.branches.some(b=>b.id===c.activeBranchId) ||
        new Set(c.branches.map(b=>b.id)).size !== c.branches.length ||
        c.branches.some(b=>new Set(b.messages.map(m=>m.id)).size !== b.messages.length))) throw Error('Invalid checkpoint');
  if (isTauri()) return invoke('checkpoint_chats',{patch});
  const records = new Map([...(mockCheckpoint?.chats ?? []), ...patch.chats].map(c => [c.id,c]));
  const chats = patch.orderedIds.map(id => {
    const chat = records.get(id);
    if (!chat) throw Error('Incomplete snapshot');
    return chat;
  });
  mockCheckpoint = structuredClone({...patch.metadata,chats});
}
export async function recoverChats():Promise<PersistedV2State|null> {
  return isTauri() ? invoke('recover_chats') : structuredClone(mockCheckpoint);
}
export async function searchHistory(query:string,offset=0):Promise<HistoryHit[]> {
  if (!query.trim()) return [];
  if (isTauri()) return invoke('search_history',{query,offset});
  return (mockCheckpoint?.chats ?? []).flatMap(c => c.branches.flatMap(b => b.messages.flatMap((m,position) =>
    m.text.toLowerCase().includes(query.toLowerCase()) ? [{chatId:c.id,branchId:b.id,position,text:m.text}] : []
  ))).slice(offset,offset+50);
}
