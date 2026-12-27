export type AppearanceTheme = 'dark' | 'light' | 'cream' | 'navy' | 'glass' | 'paper' | 'rose' | 'ocean';
export type AssistantWindowMode = 'spotlight' | 'dashboard';
export type SidebarTab = 'chats' | 'docs';
export type SettingsTab = 'providers' | 'localRuntime' | 'ragContext' | 'appearance' | 'shortcuts' | 'backup' | 'about';

export type ProviderVerificationStatus =
  | 'notConfigured'
  | 'unverified'
  | 'verifying'
  | 'verified'
  | 'invalidApiKey'
  | 'connectionError';

export type AiProviderKind =
  | 'local'
  | 'openAi'
  | 'anthropic'
  | 'googleGemini'
  | 'openRouter'
  | 'ollamaLocal'
  | 'ollamaRemote'
  | 'lmStudio'
  | 'lmStudioRemote'
  | 'customOpenAiCompatible';

export type AiProviderConfig = {
  id: string;
  name: string;
  provider: AiProviderKind;
  enabled: boolean;
  baseUrl: string | null;
  model: string | null;
  organization: string | null;
  project: string | null;
  timeoutSecs: number;
  temperature: number;
  apiKeySet: boolean;
  options: Record<string, unknown>;
};

export type AiProviderConfigInput = Omit<AiProviderConfig, 'id' | 'apiKeySet'> & {
  id?: string;
  apiKey?: string;
  deleteApiKey: boolean;
  agreeToAddress?: string;
};

export type ProviderModelInfo = {
  id: string;
  label: string;
};

export type ProviderList = {
  askBeforeOnline: boolean;
  activeProviderId: string;
  providers: AiProviderConfig[];
  secureStorageAvailable: boolean;
};

export type ProviderTestResult = {
  ok: boolean;
  status?: ProviderVerificationStatus;
  message: string;
  models: ProviderModelInfo[];
};

export type LocalModelTestResult = {
  ok: boolean;
  message: string;
  reply?: string | null;
  durationMs?: number | null;
  model?: string | null;
};

export type LocalSetupStage =
  | 'idle'
  | 'downloading'
  | 'paused'
  | 'loadingModel'
  | 'ready'
  | 'error';

export type LocalSetupState = {
  stage: LocalSetupStage;
  modelName: string;
  filename: string;
  kind: 'chat' | 'embedding';
  percent: number;
  downloaded?: number;
  total?: number;
  speedBps?: number;
  etaSecs?: number | null;
  downloadStage?: string;
  message: string;
  error: string | null;
};

export type ContextMode = 'none' | 'full' | 'hybridRag' | 'fts5Offline' | 'truncated';
export type MatchSource = 'hybrid' | 'vector' | 'keyword';

export type ContextCitation = {
  alias?: string;
  evidence?: Evidence;
  cited?: boolean;
  documentName: string;
  sourcePath: string;
  chunkIndex: number;
  score: number;
  snippet: string;
  matchSource: MatchSource;
};

export type ContextTelemetry = {
  routingReason?: string;
  invalidAliases?: string[];
  scope?: {documentId:string; revisionId:string; partialPages:number[]; chunkCount:number; fullText:boolean}[];
  requestId: string;
  mode: ContextMode;
  estimatedTokens: number;
  totalChars: number;
  documentCount: number;
  citations: ContextCitation[];
};

export type EmbeddingBackendKind =
  | 'auto'
  | 'none'
  | 'localLlama'
  | 'ollama'
  | 'gemini'
  | 'openAiCompatible';

export type EmbeddingConfig = {
  backend: EmbeddingBackendKind;
  model: string;
  baseUrl: string | null;
  providerId: string | null;
};

export type RagConfig = {
  chunkSize: number;
  chunkOverlap: number;
  topK: number;
  showContext: boolean;
  fullContextThreshold: number;
  tokenBudget: number;
  forceRagAlways: boolean;
  embedding: EmbeddingConfig;
};

export type WindowBounds = {
  x: number;
  y: number;
  width: number;
  height: number;
  maximized: boolean;
};

export type AssistantSettings = {
  launchHidden: boolean;
  hideOnClose: boolean;
  hideFromTaskbar: boolean;
  autoHideOnBlur: boolean;
  keepModelLoaded: boolean;
  globalShortcut: string;
  windowMode: AssistantWindowMode;
  lastMonitorName: string | null;
  firstOpenDone: boolean;
  spotlightWidth: number;
  spotlightHeight: number;
  dashboardBounds: WindowBounds | null;
};

export type AssistantStatus = {
  isVisible: boolean;
  isPinned: boolean;
  autostartEnabled: boolean;
  settings: AssistantSettings;
  platform: {
    platform: string;
    startupHidden: string;
    taskbarHidden: string;
    altTabHidden: string;
    focusNotes: string;
  };
};

export type LocalRuntimeStatus = {
  installed: boolean;
  binaryPath: string | null;
  running: boolean;
  port: number | null;
  baseUrl: string | null;
  loadedModel: string | null;
  loadedModelPath: string | null;
  embeddingRunning: boolean;
  embeddingPort: number | null;
  embeddingModel: string | null;
  detectedBackend: string;
  platformSummary: string;
  version: string | null;
  totalMemoryBytes?: number | null;
  availableMemoryBytes?: number | null;
  recommendedThreads?: number;
  contextLength?: number | null;
  loading?: boolean;
  generating?: boolean;
  lastInterruptedModel?: string | null;
  engineMode?: string;
  logPath?: string | null;
  lastError?: string | null;
};

export type DownloadProgress = {
  filename: string;
  downloaded: number;
  total: number;
  percent: number;
  speedBps?: number;
  etaSecs?: number | null;
  stage?: 'downloading' | 'verifying' | 'finished' | 'cancelled' | 'error' | string;
  done: boolean;
  error?: string | null;
};

export type DownloadedModel = {
  filename: string;
  path: string;
  sizeBytes: number;
};

export type PartialDownload = {
  filename: string;
  path: string;
  downloadedBytes: number;
};

export type IndexedDocument = {
  revisionId?: string | null;
  partialPages?: number[];
  id: string;
  path: string;
  name: string;
  chunkCount: number;
  charCount: number;
  embeddingModel: string | null;
  hasEmbeddings: boolean;
  updatedAt: number;
};

export type IngestResult = {
  id?: string;
  revisionId?: string;
  partialPages?: number[];
  fileName: string;
  chunkCount: number;
  charCount: number;
  sourcePath: string;
  hasEmbeddings: boolean;
  embeddingModel: string | null;
};

export type ChatHistoryMessage = {
  sender: 'user' | 'bot';
  text: string;
};

export type ChatMessageItem = {
  comparison?: DocumentComparison;
  id: string;
  sender: 'user' | 'bot';
  text: string;
  createdAt: number;
  interrupted?: boolean;
  isStreaming?: boolean;
  isError?: boolean;
  requestId?: string;
  providerLabel?: string;
  modelLabel?: string;
  telemetry?: ContextTelemetry;
};

export type ChatBranch = {
  id: string;
  name: string;
  parentBranchId: string | null;
  forkedFromMessageId: string | null;
  messages: ChatMessageItem[];
  createdAt: number;
};

export type ChatFolder = {
  id: string;
  name: string;
  collapsed?: boolean;
  createdAt: number;
};

export type ChatSession = {
  id: string;
  name: string;
  folderId: string | null;
  attachedDocPaths: string[];
  branches: ChatBranch[];
  activeBranchId: string;
  createdAt: number;
  updatedAt: number;
};

export type CompareTarget = {
  id: string;
  providerId: string;
  providerName: string;
  model: string;
};

export type CompareColumnResult = {
  targetId: string;
  requestId: string;
  providerName: string;
  model: string;
  text: string;
  isStreaming: boolean;
  isError: boolean;
  durationMs: number | null;
  telemetry?: ContextTelemetry;
};

export type ToastAction = {
  label: string;
  onClick: () => void;
};

export type ToastItem = {
  id: string;
  kind: 'info' | 'success' | 'error';
  message: string;
  dedupeKey?: string;
  action?: ToastAction;
};

export type NetworkMode = 'localContent' | 'strictOffline';
export type ChatPlan = {
  service: { id: string; provider: AiProviderKind; baseUrl: string };
  needsAgreement: boolean;
  reviewRequired: boolean;
  planId: string;
  requestId: string;
  destination: string;
  model: string;
  prompt: string;
  history: ChatHistoryMessage[];
  systemPrompt: string;
  expiresAt: number;
  telemetry: ContextTelemetry;
};

export type Evidence = {
  id: string;
  documentId: string;
  revisionId: string;
  blockId: string;
  documentName: string;
  page?: number | null;
  lineRange?: [number, number] | null;
  startByte: number;
  endByte: number;
  text: string;
  method: 'keyword' | 'ocr';
};
export type SourceSet = {id: string; name: string; documentIds: string[]};
export type ReadingWindow = {
  focus:Evidence;
  before:Evidence|null;
  after:Evidence|null;
  snapshot:boolean;
  updatedAt:number;
};

export type DocumentComparison = {
  rows?: {leftId:string|null; rightId:string|null}[];
  leftDocumentId?:string;
  rightDocumentId?:string;
  leftPartialPages?:number[];
  rightPartialPages?:number[];
  question: string;
  left: Evidence[];
  right: Evidence[];
  leftRevision?: string;
  rightRevision?: string;
  leftName?: string;
  rightName?: string;
};

export type IndexAction = 'pause' | 'resume' | 'cancel';
export type IndexProgress = {
  filePath: string;
  stage: 'queued' | 'extracting' | 'publishing' | 'paused' | 'cancelled' | 'failed' | 'ready' | 'partial';
  page: number;
  total: number;
  error?: string;
};
