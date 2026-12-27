import { create } from 'zustand';
import * as api from '../lib/api';
import { createEmptyChat, loadOrMigrateState, mirror, parseBackup, persistV2State, recoveredState } from '../lib/migration';
import type {
  DocumentComparison, ChatPlan, ChatBranch,
  ChatFolder,
  ChatMessageItem,
  ChatSession,
  CompareColumnResult,
  CompareTarget,
  ContextTelemetry,
} from '../types';
import { useDocumentStore } from './useDocumentStore';
import { useProviderStore } from './useProviderStore';
import { useUiStore } from './useUiStore';

type ActiveStreamMeta = {
  chatId: string;
  branchId: string;
  messageId: string;
  kind: 'chat' | 'compare';
  targetId?: string;
};

export type SearchMatch = {
  chatId: string;
  chatName: string;
  branchId: string;
  snippet: string;
  updatedAt: number;
};

type ChatState = {
  checkpointWorkspace: () => Promise<void>;
  searchWorkspace: (query:string,offset?:number) => Promise<api.HistoryHit[]>;
  recoveryBackup: () => Promise<string | null>;
  pendingPlans: ChatPlan[];
  saveComparison: (comparison: DocumentComparison) => void;
  confirmPlan: (id: string) => Promise<void>;
  cancelPlan: (id: string) => Promise<void>;
  excludeHistory: (id: string) => Promise<void>;
  detachEverywhere: (path: string) => void;
  chats: ChatSession[];
  folders: ChatFolder[];
  activeChatId: string;
  drafts: Record<string, string>;
  searchQuery: string;
  activeStreams: Record<string, ActiveStreamMeta>;
  comparePrompt: string;
  compareTargets: CompareTarget[];
  compareResults: CompareColumnResult[];

  getActiveChat: () => ChatSession;
  getActiveBranch: (chat?: ChatSession) => ChatBranch;
  setActiveChat: (chatId: string) => void;
  createChat: (opts?: { name?: string; folderId?: string | null; attachedDocPaths?: string[] }) => ChatSession;
  renameChat: (chatId: string, name: string) => void;
  deleteChat: (chatId: string) => void;
  moveChatToFolder: (chatId: string, folderId: string | null) => void;

  // Folders
  createFolder: (name: string) => ChatFolder;
  renameFolder: (folderId: string, name: string) => void;
  toggleFolderCollapsed: (folderId: string) => void;
  deleteFolder: (folderId: string) => void;

  // Branching
  branchFromMessage: (chatId: string, messageId: string) => void;
  switchBranch: (chatId: string, branchId: string) => void;
  deleteBranch: (chatId: string, branchId: string) => void;

  // Per-chat attached documents (Smart Context)
  attachDocToChat: (chatId: string, path: string) => void;
  detachDocFromChat: (chatId: string, path: string) => void;

  // Drafts & Search
  setDraft: (chatId: string, value: string) => void;
  appendQuoteToActiveDraft: (quotedText: string) => void;
  setSearchQuery: (q: string) => void;
  searchAllChats: (q: string) => SearchMatch[];

  // Messaging & Streaming
  sendMessage: (prompt: string, opts?: { providerId?: string; modelOverride?: string }) => Promise<void>;
  handleStreamToken: (requestId: string, token: string, done: boolean, sequence?:number) => void;
  handleStreamContext: (telemetry: ContextTelemetry) => void;
  stopActiveChatStream: () => Promise<void>;
  isChatStreaming: (chatId: string) => boolean;

  // Model Compare (2–4 models side by side)
  setComparePrompt: (prompt: string) => void;
  setCompareTargets: (targets: CompareTarget[]) => void;
  runCompare: (prompt: string, targets: CompareTarget[]) => Promise<void>;
  stopCompare: () => Promise<void>;

  // Export / Import Backup
  exportBackupJson: (options?: { paths?: boolean; excerpts?: boolean }) => string;
  purgeEvidence: (documentId:string) => void;
  retainedEvidence: (id:string) => import('../types').Evidence|null;
  importBackupJson: (raw: string) => boolean;
  exportChatMarkdown: (chatId: string) => string;
  resetFromStorage: () => void;
};

let draftPersistTimer: ReturnType<typeof setTimeout> | null = null;

function cancelScheduledPersist() {
  if (draftPersistTimer) {
    clearTimeout(draftPersistTimer);
    draftPersistTimer = null;
  }
}

function syncPersist(state: Pick<ChatState, 'chats' | 'folders' | 'activeChatId' | 'drafts'>) {
  // A full write supersedes any pending draft write.
  cancelScheduledPersist();
  const cur = loadOrMigrateState();
  return persistV2State({
    ...cur,
    chats: state.chats,
    folders: state.folders,
    activeChatId: state.activeChatId,
    drafts: state.drafts,
  });
}

/**
 * Typing in the composer used to re-serialize the entire chat history to
 * localStorage on every keystroke. Drafts are now saved shortly after the
 * user pauses (and flushed when the window is hidden/closed).
 */
function schedulePersist(read: () => ChatState) {
  cancelScheduledPersist();
  draftPersistTimer = setTimeout(() => {
    draftPersistTimer = null;
    syncPersist(read());
  }, 400);
}

/**
 * Streaming tokens arrive one IPC event at a time (often 30–100/s). Applying
 * each as its own state update re-rendered the chat for every token; we now
 * coalesce them and apply at most once per animation frame.
 */
const pendingTokens = new Map<string, string>();
let tokenFlushHandle: number | null = null;

const scheduleFrame: (cb: () => void) => number =
  typeof requestAnimationFrame === 'function'
    ? (cb) => requestAnimationFrame(cb)
    : (cb) => setTimeout(cb, 16) as unknown as number;

type Decision = 'send' | 'cancel' | 'exclude';
const reviews = new Map<string, (decision: Decision) => void>();
const stopped = new Set<string>();
const lastSequence = new Map<string,number>();
const awaitingPaint = new Set<string>();

function markFirstPaint(id:string) {
  if (!awaitingPaint.delete(id)) return;
  scheduleFrame(() => scheduleFrame(() => {
    const start = 'docusage:submit:' + id;
    const end = 'docusage:paint:' + id;
    performance.mark(end);
    if (performance.getEntriesByName(start).length) {
      performance.measure('docusage:submit-to-paint', start, end);
      if (performance.getEntriesByName('docusage:submit-to-paint').length > 256)
        performance.clearMeasures('docusage:submit-to-paint');
    }
    performance.clearMarks(start);
    performance.clearMarks(end);
  }));
}

async function stopRequest(id: string) {
  const plan = useChatStore.getState().pendingPlans.find(p => p.requestId === id);
  if (plan) reviews.get(plan.planId)?.('cancel');
  stopped.add(id);
  await api.stopChat(id).catch(() => {});
}

function cancelReviews(chatId?: string) {
  const {activeStreams} = useChatStore.getState();
  for (const [id, meta] of Object.entries(activeStreams)) {
    if ((!chatId || meta.chatId === chatId) && reviewing.has(id)) void stopRequest(id);
  }
}

function waitForDecision(plan: ChatPlan): Promise<Decision> {
  return new Promise(resolve => {
    const timer = setTimeout(() => reviews.get(plan.planId)?.('cancel'), Math.max(0, plan.expiresAt - Date.now()));
    reviews.set(plan.planId, choice => {
      clearTimeout(timer);
      reviews.delete(plan.planId);
      useChatStore.setState(s => ({pendingPlans: s.pendingPlans.filter(p => p.planId !== plan.planId)}));
      resolve(choice);
    });
    useChatStore.setState(s => ({pendingPlans: [...s.pendingPlans, plan]}));
  });
}

const reviewing = new Set<string>();
async function dispatch(req: api.ChatSendRequest): Promise<api.ChatSendResponse> {
  const id = req.requestId;
  const accept = (response:api.ChatSendResponse) => {
    if (stopped.has(id)) throw Error('Generation stopped.');
    return response;
  };
  try {
    if (req.providerId === 'local') return accept(await api.chatSend(req));
    reviewing.add(id);
    while (true) {
      const plan = await api.prepareChat(req);
      if (stopped.has(id)) {
        await api.stopChat(id);
        throw Error('Review cancelled');
      }
      let decision: Decision = 'send';
      if (plan.needsAgreement) decision = await waitForDecision(plan);
      if (decision === 'send' && !stopped.has(id) && plan.reviewRequired) {
        decision = await waitForDecision({ ...plan, needsAgreement: false });
      }
      if (decision === 'send' && !stopped.has(id)) {
        reviewing.delete(id);
        const full = plan.telemetry.mode === 'full' || !!plan.telemetry.scope?.some(d=>d.fullText);
        return accept(await api.confirmChat(plan.planId, full, plan.reviewRequired));
      }
      await api.stopChat(id);
      if (decision !== 'exclude' || stopped.has(id)) throw Error('Review cancelled or expired');
      req = {...req, history: []};
    }
  } finally {
    reviewing.delete(id);
    stopped.delete(id);
    lastSequence.delete(id);
    pendingTokens.delete(id);
  }
}

const boot = loadOrMigrateState();

export const useChatStore = create<ChatState>((set, get) => ({
  checkpointWorkspace: async () => {
    if (recoveredState() !== null || !syncPersist(get())) throw Error('Export unreadable data before checkpointing');
    const state=loadOrMigrateState();
    await mirror(state);
    const copy=await api.recoverChats();
    if (!copy || JSON.stringify(copy.chats.map(c=>c.id)) !== JSON.stringify(state.chats.map(c=>c.id)) ||
        copy.activeChatId !== state.activeChatId) throw Error('Incomplete checkpoint');
    localStorage.setItem('docusage:experimental-checkpoints','true');
    // Capture edits made while the first SQLite write was pending.
    await mirror(loadOrMigrateState());
  },
  searchWorkspace: (query,offset) => api.searchHistory(query,offset),
  recoveryBackup: async () => {
    const backup = await api.recoverChats();
    return backup ? JSON.stringify(backup) : null;
  },
  pendingPlans: [],
  saveComparison: comparison => {
    const current = get().getActiveChat();
    const message:ChatMessageItem = {id:crypto.randomUUID(),sender:'bot',createdAt:Date.now(),comparison,
      text:api.comparisonMarkdown(comparison)};
    set(s => ({chats:s.chats.map(c => c.id !== current.id ? c : {...c, updatedAt:Date.now(),
      branches:c.branches.map(b => b.id !== c.activeBranchId ? b : {...b,messages:[...b.messages,message]})})}));
    syncPersist(get());
  },
  confirmPlan: async id => {
    const plan = get().pendingPlans.find(p => p.planId === id);
    if (!plan) return;
    if (!plan.needsAgreement) {
      reviews.get(id)?.('send');
      return;
    }
    try {
      await api.agreeChatService(id);
      // Compare may be waiting on several models at the same service.
      for (const other of get().pendingPlans) {
        if (other.needsAgreement && other.service.id === plan.service.id &&
            other.service.provider === plan.service.provider && other.service.baseUrl === plan.service.baseUrl) {
          reviews.get(other.planId)?.('send');
        }
      }
    } catch (error) {
      reviews.get(id)?.('cancel');
      useUiStore.getState().pushToast('error', String(error));
    }
  },
  cancelPlan: async id => { reviews.get(id)?.('cancel'); },
  excludeHistory: async id => { reviews.get(id)?.('exclude'); },
  detachEverywhere: path => {
    const affected = new Set(get().chats.filter(c=>c.attachedDocPaths.includes(path)).map(c=>c.id));
    for (const [id,stream] of Object.entries(get().activeStreams)) {
      if (affected.has(stream.chatId)) void stopRequest(id);
    }
    set(s=>({chats:s.chats.map(c=>affected.has(c.id) ?
      {...c,attachedDocPaths:c.attachedDocPaths.filter(p=>p!==path),updatedAt:Date.now()} : c)}));
    syncPersist(get());
  },
  chats: boot.chats,
  folders: boot.folders,
  activeChatId: boot.activeChatId,
  drafts: boot.drafts,
  searchQuery: '',
  activeStreams: {},
  comparePrompt: '',
  compareTargets: [],
  compareResults: [],

  resetFromStorage: () => {
    cancelScheduledPersist();
    pendingTokens.clear();
    const fresh = loadOrMigrateState();
    set({
      chats: fresh.chats,
      folders: fresh.folders,
      activeChatId: fresh.activeChatId,
      drafts: fresh.drafts,
      activeStreams: {},
      compareResults: [],
    });
  },

  getActiveChat: () => {
    const { chats, activeChatId } = get();
    return chats.find((c) => c.id === activeChatId) ?? chats[0];
  },

  getActiveBranch: (chatArg) => {
    const chat = chatArg ?? get().getActiveChat();
    return chat.branches.find((b) => b.id === chat.activeBranchId) ?? chat.branches[0];
  },

  setActiveChat: (chatId) => {
    if (!get().chats.some((c) => c.id === chatId)) return;
    set({ activeChatId: chatId });
    syncPersist(get());
  },

  createChat: (opts) => {
    const next = createEmptyChat(
      opts?.name ?? 'New Chat',
      opts?.folderId ?? null,
      opts?.attachedDocPaths ?? [],
    );
    set((s) => ({
      chats: [next, ...s.chats],
      activeChatId: next.id,
    }));
    syncPersist(get());
    return next;
  },

  renameChat: (chatId, name) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    set((s) => ({
      chats: s.chats.map((c) => (c.id === chatId ? { ...c, name: trimmed, updatedAt: Date.now() } : c)),
    }));
    syncPersist(get());
  },

  deleteChat: (chatId) => {
    const runningEntries = Object.entries(get().activeStreams).filter(
      ([, meta]) => meta.kind === 'chat' && meta.chatId === chatId,
    );
    for (const [reqId] of runningEntries) {
      void stopRequest(reqId);
    }
    set((s) => {
      const remaining = s.chats.filter((c) => c.id !== chatId);
      const chats = remaining.length > 0 ? remaining : [createEmptyChat('New Chat')];
      const activeChatId = s.activeChatId === chatId ? chats[0].id : s.activeChatId;
      const drafts = { ...s.drafts };
      delete drafts[chatId];
      const activeStreams = { ...s.activeStreams };
      for (const [reqId] of runningEntries) {
        delete activeStreams[reqId];
      }
      return { chats, activeChatId, drafts, activeStreams };
    });
    syncPersist(get());
    useUiStore.getState().pushToast('info', 'Conversation deleted.', { dedupeKey: 'chat-deleted' });
  },

  moveChatToFolder: (chatId, folderId) => {
    set((s) => ({
      chats: s.chats.map((c) => (c.id === chatId ? { ...c, folderId } : c)),
    }));
    syncPersist(get());
  },

  createFolder: (name) => {
    const folder: ChatFolder = {
      id: `folder-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: name.trim() || 'Untitled Folder',
      collapsed: false,
      createdAt: Date.now(),
    };
    set((s) => ({ folders: [...s.folders, folder] }));
    syncPersist(get());
    return folder;
  },

  renameFolder: (folderId, name) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    set((s) => ({
      folders: s.folders.map((f) => (f.id === folderId ? { ...f, name: trimmed } : f)),
    }));
    syncPersist(get());
  },

  toggleFolderCollapsed: (folderId) => {
    set((s) => ({
      folders: s.folders.map((f) => (f.id === folderId ? { ...f, collapsed: !f.collapsed } : f)),
    }));
    syncPersist(get());
  },

  deleteFolder: (folderId) => {
    set((s) => ({
      folders: s.folders.filter((f) => f.id !== folderId),
      chats: s.chats.map((c) => (c.folderId === folderId ? { ...c, folderId: null } : c)),
    }));
    syncPersist(get());
  },

  branchFromMessage: (chatId, messageId) => {
    set((s) => ({
      chats: s.chats.map((c) => {
        if (c.id !== chatId) return c;
        const currentBranch = c.branches.find((b) => b.id === c.activeBranchId) ?? c.branches[0];
        const idx = currentBranch.messages.findIndex((m) => m.id === messageId);
        if (idx === -1) return c;
        const prefix = currentBranch.messages.slice(0, idx + 1).map((m) => ({ ...m }));
        const newBranch: ChatBranch = {
          id: `branch-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          name: `Branch ${c.branches.length + 1}`,
          parentBranchId: currentBranch.id,
          forkedFromMessageId: messageId,
          messages: prefix,
          createdAt: Date.now(),
        };
        return {
          ...c,
          branches: [...c.branches, newBranch],
          activeBranchId: newBranch.id,
          updatedAt: Date.now(),
        };
      }),
    }));
    syncPersist(get());
    useUiStore.getState().pushToast('info', 'Created new conversation branch.');
  },

  switchBranch: (chatId, branchId) => {
    set((s) => ({
      chats: s.chats.map((c) =>
        c.id === chatId && c.branches.some((b) => b.id === branchId)
          ? { ...c, activeBranchId: branchId }
          : c,
      ),
    }));
    syncPersist(get());
  },

  deleteBranch: (chatId, branchId) => {
    set((s) => ({
      chats: s.chats.map((c) => {
        if (c.id !== chatId || c.branches.length <= 1) return c;
        const branches = c.branches.filter((b) => b.id !== branchId).map(b=>b.parentBranchId===branchId ?
          {...b,parentBranchId:null,forkedFromMessageId:null} : b);
        const activeBranchId = c.activeBranchId === branchId ? branches[0].id : c.activeBranchId;
        return { ...c, branches, activeBranchId };
      }),
    }));
    syncPersist(get());
  },

  attachDocToChat: (chatId, path) => {
    cancelReviews(chatId);
    set((s) => ({
      chats: s.chats.map((c) =>
        c.id === chatId && !c.attachedDocPaths.includes(path)
          ? { ...c, attachedDocPaths: [...c.attachedDocPaths, path], updatedAt: Date.now() }
          : c,
      ),
    }));
    syncPersist(get());
  },

  detachDocFromChat: (chatId, path) => {
    cancelReviews(chatId);
    set((s) => ({
      chats: s.chats.map((c) =>
        c.id === chatId
          ? { ...c, attachedDocPaths: c.attachedDocPaths.filter((p) => p !== path), updatedAt: Date.now() }
          : c,
      ),
    }));
    syncPersist(get());
  },

  setDraft: (chatId, value) => {
    cancelReviews(chatId);
    set((s) => ({ drafts: { ...s.drafts, [chatId]: value } }));
    schedulePersist(get);
  },

  appendQuoteToActiveDraft: (quotedText) => {
    const clean = quotedText.trim();
    if (!clean) return;
    const chat = get().getActiveChat();
    const quoted = clean
      .split('\n')
      .map((line) => `> ${line}`)
      .join('\n');
    const existing = get().drafts[chat.id] ?? '';
    const next = existing.trim() ? `${existing}\n\n${quoted}\n\n` : `${quoted}\n\n`;
    get().setDraft(chat.id, next);
  },

  setSearchQuery: (searchQuery) => set({ searchQuery }),

  searchAllChats: (rawQuery) => {
    const q = rawQuery.trim().toLowerCase();
    if (!q) return [];
    const results: SearchMatch[] = [];
    for (const chat of get().chats) {
      if (chat.name.toLowerCase().includes(q)) {
        results.push({
          chatId: chat.id,
          chatName: chat.name,
          branchId: chat.activeBranchId,
          snippet: `Chat title matches "${rawQuery}"`,
          updatedAt: chat.updatedAt,
        });
        continue;
      }
      for (const branch of chat.branches) {
        const hit = branch.messages.find((m) => m.text.toLowerCase().includes(q));
        if (hit) {
          const idx = hit.text.toLowerCase().indexOf(q);
          const start = Math.max(0, idx - 40);
          const snippet = (start > 0 ? '…' : '') + hit.text.slice(start, start + 120);
          results.push({
            chatId: chat.id,
            chatName: chat.name,
            branchId: branch.id,
            snippet,
            updatedAt: chat.updatedAt,
          });
          break;
        }
      }
    }
    return results.sort((a, b) => b.updatedAt - a.updatedAt);
  },

  isChatStreaming: (chatId) =>
    Object.values(get().activeStreams).some((m) => m.kind === 'chat' && m.chatId === chatId),

  sendMessage: async (rawPrompt, opts) => {
    const prompt = rawPrompt.trim();
    if (!prompt) return;

    const chat = get().getActiveChat();
    const branch = get().getActiveBranch(chat);
    // Prevent duplicate concurrent sends in the same chat.
    if (get().isChatStreaming(chat.id)) return;

    const providerState = useProviderStore.getState();
    const targetProviderId = opts?.providerId ?? providerState.activeProviderId;
    const provider = providerState.providers.find((p) => p.id === targetProviderId);
    const isLocalProvider = !provider || provider.provider === 'local';

    if (
      isLocalProvider &&
      providerState.localSetup.stage === 'downloading' &&
      !providerState.runtimeStatus.running &&
      providerState.downloadedModels.length === 0
    ) {
      const pct = Math.min(100, Math.max(0, providerState.localSetup.percent)).toFixed(0);
      useUiStore.getState().pushToast(
        'info',
        `${providerState.localSetup.modelName || 'Local model'} is still downloading (${pct}%). Wait for it to finish, or switch to a cloud model.`,
        { dedupeKey: 'local-still-downloading' },
      );
      return;
    }

    if (
      providerState.localSetup.stage === 'ready' ||
      providerState.localSetup.stage === 'paused' ||
      providerState.localSetup.stage === 'error'
    ) {
      providerState.dismissLocalSetup();
    }

    const providerLabel = provider?.name ?? (targetProviderId === 'local' ? 'Local' : targetProviderId);
    const modelLabel =
      opts?.modelOverride ??
      (provider?.provider === 'local' ? providerState.connectedModel ?? 'GGUF' : provider?.model ?? undefined);

    const requestId = `req-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    if (localStorage.getItem('docusage:local-metrics') === 'true') {
      performance.mark('docusage:submit:' + requestId);
      awaitingPaint.add(requestId);
    }
    const userMsg: ChatMessageItem = {
      id: `user-${Date.now()}`,
      sender: 'user',
      text: prompt,
      createdAt: Date.now(),
    };
    const botMsgId = `bot-${Date.now() + 1}`;
    const botMsg: ChatMessageItem = {
      id: botMsgId,
      sender: 'bot',
      text: '',
      createdAt: Date.now(),
      isStreaming: true,
      requestId,
      providerLabel,
      modelLabel,
    };

    const history:api.ChatHistoryMessage[] = [];
    for (let i=branch.messages.length-1; i>0 && history.length<16; i--) {
      const pair=branch.messages.slice(i-1,i+1);
      if (pair[0].sender!=='user' || pair[1].sender!=='bot' ||
          pair.some(m=>m.isError || m.interrupted || m.comparison || m.isStreaming || !m.text.trim())) continue;
      history.unshift(...pair.map(({sender,text})=>({sender,text})));
      i--;
    }

    const shouldAutoTitle =
      branch.messages.length === 0 && (chat.name === 'New Chat' || chat.name === 'Welcome Chat');
    const nextTitle = shouldAutoTitle ? prompt.slice(0, 42) + (prompt.length > 42 ? '…' : '') : chat.name;

    set((s) => ({
      chats: s.chats.map((c) =>
        c.id === chat.id
          ? {
              ...c,
              name: nextTitle,
              updatedAt: Date.now(),
              branches: c.branches.map((b) =>
                b.id === branch.id ? { ...b, messages: [...b.messages, userMsg, botMsg] } : b,
              ),
            }
          : c,
      ),
      drafts: { ...s.drafts, [chat.id]: '' },
      activeStreams: {
        ...s.activeStreams,
        [requestId]: { chatId: chat.id, branchId: branch.id, messageId: botMsgId, kind: 'chat' },
      },
    }));
    syncPersist(get());

    try {
      const response = await dispatch({
        prompt,
        history,
        requestId,
        attachedPaths: chat.attachedDocPaths,
        providerId: targetProviderId,
        modelOverride: opts?.modelOverride ?? null,
      });

      useDocumentStore.getState().recordTelemetry(response.telemetry);
      if (response.reply.trim() && !response.stopped) markFirstPaint(requestId);
      set((s) => {
        const nextStreams = { ...s.activeStreams };
        delete nextStreams[requestId];
        return {
          activeStreams: nextStreams,
          chats: s.chats.map((c) =>
            c.id === chat.id
              ? {
                  ...c,
                  updatedAt: Date.now(),
                  branches: c.branches.map((b) =>
                    b.id === branch.id
                      ? {
                          ...b,
                          messages: b.messages.map((m) =>
                            m.id === botMsgId
                              ? {
                                  ...m,
                                  text: response.reply || m.text, interrupted: response.stopped,
                                  isStreaming: false,
                                  telemetry: response.telemetry,
                                }
                              : m,
                          ),
                        }
                      : b,
                  ),
                }
              : c,
          ),
        };
      });
      syncPersist(get());
    } catch (err) {
      const message = String(err);
      set((s) => {
        const nextStreams = { ...s.activeStreams };
        delete nextStreams[requestId];
        return {
          activeStreams: nextStreams,
          chats: s.chats.map((c) =>
            c.id === chat.id
              ? {
                  ...c,
                  branches: c.branches.map((b) =>
                    b.id === branch.id
                      ? {
                          ...b,
                          messages: b.messages.map((m) =>
                            m.id === botMsgId
                              ? { ...m, text: message, isStreaming: false, isError: true, interrupted:true, telemetry:undefined }
                              : m,
                          ),
                        }
                      : b,
                  ),
                }
              : c,
          ),
        };
      });
      syncPersist(get());
    } finally {
      if (awaitingPaint.delete(requestId)) performance.clearMarks('docusage:submit:' + requestId);
    }
  },

  handleStreamToken: (requestId, token, done, sequence) => {
    if (!get().activeStreams[requestId] || stopped.has(requestId)) return;
    const last = lastSequence.get(requestId) ?? 0;
    if (last===Infinity || (sequence!==undefined && sequence<=last)) return;
    lastSequence.set(requestId,done ? Infinity : sequence ?? last+1);
    pendingTokens.set(requestId, (pendingTokens.get(requestId) ?? '') + token);

    const flush = () => {
      tokenFlushHandle = null;
      const batch = Array.from(pendingTokens.entries());
      pendingTokens.clear();
      for (const [reqId, chunk] of batch) applyStreamChunk(reqId, chunk);
    };

    if (done) {
      flush();
    } else if (tokenFlushHandle === null) {
      tokenFlushHandle = scheduleFrame(flush);
    }
  },
  handleStreamContext: (telemetry) => {
    const meta = get().activeStreams[telemetry.requestId];
    if (!meta || stopped.has(telemetry.requestId)) return;
    useDocumentStore.getState().recordTelemetry(telemetry);
    if (!meta || meta.kind !== 'chat') return;
    set((s) => ({
      chats: s.chats.map((c) =>
        c.id === meta.chatId
          ? {
              ...c,
              branches: c.branches.map((b) =>
                b.id === meta.branchId
                  ? {
                      ...b,
                      messages: b.messages.map((m) =>
                        m.id === meta.messageId ? { ...m, telemetry } : m,
                      ),
                    }
                  : b,
              ),
            }
          : c,
      ),
    }));
  },

  stopActiveChatStream: async () => {
    const activeChat = get().getActiveChat();
    const entries = Object.entries(get().activeStreams).filter(
      ([, meta]) => meta.kind === 'chat' && meta.chatId === activeChat.id,
    );
    for (const [reqId] of entries) {
      await stopRequest(reqId);
    }
  },

  setComparePrompt: (comparePrompt) => set({ comparePrompt }),
  setCompareTargets: (compareTargets) => set({ compareTargets }),

  runCompare: async (rawPrompt, targets) => {
    const prompt = rawPrompt.trim();
    if (!prompt || targets.length < 2 || Object.values(get().activeStreams).some(m => m.kind === 'compare')) return;
    if (targets.filter(t => t.providerId === 'local').length > 1) {
      useUiStore.getState().pushToast('error', 'Choose only one built-in model.');
      return;
    }

    const chat = get().getActiveChat();
    const attachedPaths = chat.attachedDocPaths;
    const startedAt = Date.now();

    const cols: CompareColumnResult[] = targets.slice(0, 4).map((t) => ({
      targetId: t.id,
      requestId: `cmp-${startedAt}-${t.id}`,
      providerName: t.providerName,
      model: t.model,
      text: '',
      isStreaming: true,
      isError: false,
      durationMs: null,
    }));

    const nextStreams = { ...get().activeStreams };
    for (const col of cols) {
      nextStreams[col.requestId] = {
        chatId: chat.id,
        branchId: chat.activeBranchId,
        messageId: col.requestId,
        kind: 'compare',
        targetId: col.targetId,
      };
    }

    set({ comparePrompt: prompt, compareResults: cols, activeStreams: nextStreams });

    await Promise.all(
      cols.map(async (col, idx) => {
        const target = targets[idx];
        const t0 = performance.now();
        try {
          const res = await dispatch({
            prompt,
            history: [],
            requestId: col.requestId,
            attachedPaths,
            providerId: target.providerId,
            modelOverride: target.model || null,
          });
          const durationMs = Math.round(performance.now() - t0);
          set((s) => {
            const streams = { ...s.activeStreams };
            delete streams[col.requestId];
            return {
              activeStreams: streams,
              compareResults: s.compareResults.map((r) =>
                r.requestId === col.requestId
                  ? { ...r, text: res.reply || r.text, isError: res.stopped, isStreaming: false, durationMs, telemetry: res.telemetry }
                  : r,
              ),
            };
          });
        } catch (err) {
          const durationMs = Math.round(performance.now() - t0);
          set((s) => {
            const streams = { ...s.activeStreams };
            delete streams[col.requestId];
            return {
              activeStreams: streams,
              compareResults: s.compareResults.map((r) =>
                r.requestId === col.requestId
                  ? { ...r, text: String(err), isStreaming: false, isError: true, durationMs }
                  : r,
              ),
            };
          });
        }
      }),
    );
  },

  stopCompare: async () => {
    const entries = Object.entries(get().activeStreams).filter(([, m]) => m.kind === 'compare');
    // Mark every column stopped before any pending prepare call can resume.
    await Promise.all(entries.map(([reqId]) => stopRequest(reqId)));
  },

  retainedEvidence: id => {
    for (const message of get().getActiveBranch().messages) {
      const cited=message.telemetry?.citations.find(c=>c.cited && c.evidence?.id===id)?.evidence;
      if (cited) return structuredClone(cited);
      const pair=message.comparison;
      const saved=pair && [...pair.left,...pair.right].find(e=>e.id===id);
      if (saved) return structuredClone(saved);
    }
    return null;
  },
  purgeEvidence: documentId => {
    const path = useDocumentStore.getState().documents.find(d=>d.id===documentId)?.path;
    set(s => ({chats:s.chats.map(c => ({...c, branches:c.branches.map(b => ({...b,
      messages:b.messages.map(m => {
        const next = {...m};
        if (m.telemetry) next.telemetry = {...m.telemetry, scope:m.telemetry.scope?.filter(d=>d.documentId!==documentId),
          citations:m.telemetry.citations.filter(hit =>
          hit.evidence?.documentId !== documentId && (!path || hit.sourcePath !== path))};
        if (m.comparison && (m.comparison.leftDocumentId===documentId || m.comparison.rightDocumentId===documentId ||
            [...m.comparison.left,...m.comparison.right].some(hit=>hit.documentId===documentId))) {
          delete next.comparison;
          next.text = 'Comparison evidence purged.';
        }
        return next;
      })
    }))}))}));
    useDocumentStore.setState({latestTelemetry:null,telemetryHistory:[],comparison:null,selectedEvidence:null,results:[]});
    syncPersist(get());
  },
  exportBackupJson: (options = {}) => {
    const { chats, folders, activeChatId, drafts } = get();
    const { theme, appOpacity, sidebarWidth, sidebarCollapsed } = useUiStore.getState();
    return JSON.stringify(
      { version: 2, contents: 'Plaintext conversations, drafts, folders and interface settings. Message text may contain private quotes.', exportedAt: new Date().toISOString(), theme, appOpacity, chats, folders, activeChatId, drafts, sidebarWidth, sidebarCollapsed },
      (key, value) => {
        if (!options.paths && key === 'attachedDocPaths') return [];
        if (!options.paths && key === 'sourcePath') return '';
        if (!options.excerpts && ['telemetry','comparison'].includes(key)) return undefined;
        return value;
      },
      2,
    );
  },

  importBackupJson: (raw) => {
    try {
      if (Object.keys(get().activeStreams).length) return false;
      const parsed = parseBackup(raw);
      if (!persistV2State(parsed)) return false;
      cancelScheduledPersist();
      const {chats,folders,activeChatId,drafts,theme,appOpacity,sidebarWidth,sidebarCollapsed} = parsed;
      set({chats,folders,activeChatId,drafts});
      useUiStore.setState({theme,appOpacity,sidebarWidth,sidebarCollapsed});
      useUiStore.getState().pushToast('success', `Imported ${parsed.chats.length} chat(s) from backup.`);
      return true;
    } catch {
      useUiStore.getState().pushToast('error', 'Invalid backup JSON file.');
      return false;
    }
  },

  exportChatMarkdown: (chatId) => {
    const chat = get().chats.find((c) => c.id === chatId);
    if (!chat) return '';
    const branch = get().getActiveBranch(chat);
    const lines = [`# ${chat.name}`, ''];
    if (chat.attachedDocPaths.length > 0) {
      lines.push(`**Attached Documents**: ${chat.attachedDocPaths.map((p) => p.split(/[\\/]/).pop()).join(', ')}`, '');
    }
    for (const msg of branch.messages) {
      lines.push(msg.sender === 'user' ? '## User' : `## DocuSage${msg.modelLabel ? ` (${msg.modelLabel})` : ''}`);
      lines.push('', msg.text, '');
    }
    return lines.join('\n');
  },
}));

function applyStreamChunk(requestId: string, token: string) {
  const { getState: get, setState: set } = useChatStore;
  const meta = get().activeStreams[requestId];
  if (!meta || stopped.has(requestId)) return;

  if (token.trim()) markFirstPaint(requestId);
  if (meta.kind === 'compare') {
    set((s) => ({
      compareResults: s.compareResults.map((col) =>
        col.requestId === requestId
          ? { ...col, text: col.text + token }
          : col,
      ),
    }));
    return;
  }

  set((s) => ({
    chats: s.chats.map((c) =>
      c.id === meta.chatId
        ? {
            ...c,
            branches: c.branches.map((b) =>
              b.id === meta.branchId
                ? {
                    ...b,
                    messages: b.messages.map((m) =>
                      m.id === meta.messageId
                        ? { ...m, text: m.text + token }
                        : m,
                    ),
                  }
                : b,
            ),
          }
        : c,
    ),
  }));
}

// Never lose a draft that was typed just before the window closed or hid.
if (typeof window !== 'undefined') {
  const flushDraft = () => {
    if (draftPersistTimer) syncPersist(useChatStore.getState());
  };
  window.addEventListener('pagehide', flushDraft);
  window.addEventListener('beforeunload', flushDraft);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushDraft();
  });
}
