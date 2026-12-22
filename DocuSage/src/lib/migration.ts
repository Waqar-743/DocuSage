import type { AppearanceTheme, ChatBranch, ChatFolder, ChatMessageItem, ChatSession } from '../types';
import { checkpointChats } from './api';
import { isValidTheme } from './themes';

export const V1_STORAGE_KEY = 'docusage:app-state:v1';
export const V2_STORAGE_KEY = 'docusage:app-state:v2';

export type PersistedV2State = {
  version: 2;
  theme: AppearanceTheme;
  appOpacity?: number;
  chats: ChatSession[];
  folders: ChatFolder[];
  activeChatId: string;
  drafts: Record<string, string>;
  sidebarWidth: number;
  sidebarCollapsed: boolean;
};

export function clampAppOpacity(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 1;
  return Math.round(Math.min(1, Math.max(0.35, value)) * 100) / 100;
}

type LegacyMessage = {
  id: string;
  text: string;
  sender: 'user' | 'bot';
  isStreaming?: boolean;
  isError?: boolean;
};

type LegacyAppState = {
  theme?: AppearanceTheme;
  mode?: 'general' | 'rag';
  generalChats?: { id: string; name: string; messages: LegacyMessage[] }[];
  selectedGeneralChatId?: string;
  selectedDocId?: string | null;
  documents?: { id: string; name: string; path: string; status?: string; messages?: LegacyMessage[] }[];
  drafts?: Record<string, string>;
  sidebarCollapsed?: boolean;
};

function sanitizeMessages(messages: LegacyMessage[] | ChatMessageItem[] | undefined): ChatMessageItem[] {
  if (!Array.isArray(messages)) return [];
  const now = Date.now();
  return messages.map((m) => {
    const wasInterrupted = Boolean(m.isStreaming);
    const text =
      wasInterrupted && (!m.text || m.text.trim() === '')
        ? 'Response interrupted when the app closed. Send your question again.'
        : m.text ?? '';
    return {
      id: m.id || `msg-${Math.random().toString(36).slice(2, 10)}`,
      sender: m.sender === 'user' ? 'user' : 'bot',
      text,
      createdAt: 'createdAt' in m && typeof m.createdAt === 'number' ? m.createdAt : now,
      isStreaming: false,
      interrupted: wasInterrupted || ("interrupted" in m && Boolean(m.interrupted)),
      isError: Boolean(m.isError) || (wasInterrupted && !m.text?.trim()),
      providerLabel: 'providerLabel' in m ? m.providerLabel : undefined,
      modelLabel: 'modelLabel' in m ? m.modelLabel : undefined,
      comparison: 'comparison' in m ? m.comparison : undefined,
      telemetry: 'telemetry' in m ? m.telemetry : undefined,
    };
  });
}

// Copied branch prefixes legitimately share IDs. Only siblings within the same
// collection must be unique, and references must resolve within the same chat.
function uniqueIds(items: {id:string}[]) {
  if (!Array.isArray(items) || items.some(x => typeof x?.id !== 'string' || !x.id.trim()) ||
      new Set(items.map(x=>x.id)).size !== items.length) throw Error('Invalid or duplicate ID');
}

export function validateSnapshot(state:PersistedV2State, imported=false) {
  const timestamp = (n:number) => Number.isSafeInteger(n) && n >= 0;
  if (state.version !== 2 || !state.chats?.length || !state.drafts || Array.isArray(state.drafts) ||
      typeof state.drafts !== 'object' || Object.values(state.drafts).some(d=>typeof d!=='string'))
    throw Error('Invalid workspace');
  uniqueIds(state.chats);
  uniqueIds(state.folders);
  if (!state.chats.some(c=>c.id===state.activeChatId) ||
      state.folders.some(f=>typeof f.name!=='string' || !timestamp(f.createdAt))) throw Error('Invalid workspace references');
  for (const c of state.chats) {
    uniqueIds(c.branches);
    if (typeof c.name!=='string' || !timestamp(c.createdAt) || !timestamp(c.updatedAt) ||
        (c.folderId!=null && !state.folders.some(f=>f.id===c.folderId)) ||
        !c.branches.some(b=>b.id===c.activeBranchId) ||
        !Array.isArray(c.attachedDocPaths) || c.attachedDocPaths.some(p=>typeof p!=='string' || !p.trim()))
      throw Error('Invalid chat');
    const branches=new Map(c.branches.map(b=>[b.id,b]));
    for (const b of c.branches) {
      uniqueIds(b.messages);
      if (typeof b.name!=='string' || !timestamp(b.createdAt) ||
          b.messages.some(m=>typeof m.text!=='string' || !['bot','user'].includes(m.sender) ||
            !timestamp(m.createdAt) || [m.providerLabel,m.modelLabel].some(v=>v!=null && typeof v!=='string')))
        throw Error('Invalid branch');
      // Earlier desktop versions allowed deleting a parent without unlinking its children.
      if (!imported && b.parentBranchId && !branches.has(b.parentBranchId)) {
        b.parentBranchId=null;
        b.forkedFromMessageId=null;
      }
      const seen = new Set([b.id]);
      let ancestor = b.parentBranchId;
      while (ancestor !== null) {
        const parent = branches.get(ancestor);
        if (!parent || seen.has(ancestor)) throw Error('Invalid branch hierarchy');
        seen.add(ancestor);
        ancestor = parent.parentBranchId;
      }
      if (b.forkedFromMessageId && (!b.parentBranchId ||
          !branches.get(b.parentBranchId)?.messages.some(m=>m.id===b.forkedFromMessageId)))
        throw Error('Invalid branch origin');
    }
  }
}

export function parseBackup(raw:string):PersistedV2State {
  const state:PersistedV2State=JSON.parse(raw);
  validateSnapshot(state,true);
  if (!isValidTheme(state.theme) || !Number.isFinite(state.sidebarWidth) ||
      typeof state.sidebarCollapsed!=='boolean') throw Error('Invalid preferences');
  // Only allow the fields needed to reconstruct a conversation. An external
  // backup cannot establish file authority or supply trusted evidence links.
  return {
    version:2, theme:state.theme, appOpacity:clampAppOpacity(state.appOpacity),
    sidebarWidth:Math.min(420,Math.max(220,state.sidebarWidth)), sidebarCollapsed:state.sidebarCollapsed,
    folders:state.folders.map(({id,name,createdAt,collapsed})=>({id,name,createdAt,collapsed:!!collapsed})),
    activeChatId:state.activeChatId, drafts:state.drafts,
    chats:state.chats.map(({id,name,createdAt,updatedAt,folderId,activeBranchId,branches})=>({
      id,name,createdAt,updatedAt,folderId,activeBranchId,attachedDocPaths:[],
      branches:branches.map(({id,name,createdAt,parentBranchId,forkedFromMessageId,messages})=>({
        id,name,createdAt,parentBranchId,forkedFromMessageId,
        messages:sanitizeMessages(messages).map(({telemetry:_,comparison:__,...message})=>message),
      })),
    })),
  };
}

export function createEmptyChat(name = 'New Chat', folderId: string | null = null, attachedDocPaths: string[] = []): ChatSession {
  const now = Date.now();
  const chatId = `chat-${now}-${Math.random().toString(36).slice(2, 7)}`;
  const mainBranch: ChatBranch = {
    id: `branch-${now}`,
    name: 'Main',
    parentBranchId: null,
    forkedFromMessageId: null,
    messages: [],
    createdAt: now,
  };
  return {
    id: chatId,
    name,
    folderId,
    attachedDocPaths,
    branches: [mainBranch],
    activeBranchId: mainBranch.id,
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * Load v2 state from localStorage, seamlessly migrating legacy v1 chats and
 * document conversations so existing users never lose history on upgrade.
 */
export function loadOrMigrateState(): PersistedV2State {
  const fallbackChat = createEmptyChat('Welcome Chat');
  const defaults: PersistedV2State = {
    version: 2,
    theme: 'dark',
    appOpacity: 1,
    chats: [fallbackChat],
    folders: [],
    activeChatId: fallbackChat.id,
    drafts: {},
    sidebarWidth: 272,
    sidebarCollapsed: false,
  };

  try {
    const rawV2 = localStorage.getItem(V2_STORAGE_KEY);
    if (rawV2 !== null) {
      const parsed = JSON.parse(rawV2) as PersistedV2State;
      validateSnapshot(parsed);
      const chats = parsed.chats.map(c => ({
        ...c, folderId:c.folderId ?? null,
        branches:c.branches.map(b=>({...b,messages:sanitizeMessages(b.messages)})),
      }));
      const activeChatId = parsed.activeChatId;

      return {
        version: 2,
        theme: isValidTheme(parsed.theme) ? parsed.theme : 'dark',
        appOpacity: clampAppOpacity(parsed.appOpacity),
        chats,
        folders: Array.isArray(parsed.folders) ? parsed.folders : [],
        activeChatId,
        drafts: parsed.drafts && typeof parsed.drafts === 'object' ? parsed.drafts : {},
        sidebarWidth: typeof parsed.sidebarWidth === 'number' ? Math.min(420, Math.max(220, parsed.sidebarWidth)) : 272,
        sidebarCollapsed: Boolean(parsed.sidebarCollapsed),
      };
    }

    // Backwards-compatible migration from v1 storage
    const rawV1 = localStorage.getItem(V1_STORAGE_KEY);
    if (rawV1 !== null) {
      const v1 = JSON.parse(rawV1) as LegacyAppState;
      if (!Array.isArray(v1.generalChats) && !Array.isArray(v1.documents)) throw Error('Invalid legacy data');
      const migratedChats: ChatSession[] = [];
      const now = Date.now();

      if (Array.isArray(v1.generalChats)) {
        for (const gc of v1.generalChats) {
          const branchId = `branch-${gc.id}`;
          migratedChats.push({
            id: gc.id,
            name: gc.name || 'Chat',
            folderId: null,
            attachedDocPaths: [],
            branches: [
              {
                id: branchId,
                name: 'Main',
                parentBranchId: null,
                forkedFromMessageId: null,
                messages: sanitizeMessages(gc.messages),
                createdAt: now,
              },
            ],
            activeBranchId: branchId,
            createdAt: now,
            updatedAt: now,
          });
        }
      }

      if (Array.isArray(v1.documents)) {
        for (const doc of v1.documents) {
          const msgs = sanitizeMessages(doc.messages);
          if (msgs.length > 0 || v1.selectedDocId === doc.id) {
            const branchId = `branch-doc-${doc.id}`;
            migratedChats.push({
              id: `doc-chat-${doc.id}`,
              name: doc.name || 'Document Chat',
              folderId: null,
              attachedDocPaths: doc.path ? [doc.path] : [],
              branches: [
                {
                  id: branchId,
                  name: 'Main',
                  parentBranchId: null,
                  forkedFromMessageId: null,
                  messages: msgs,
                  createdAt: now,
                },
              ],
              activeBranchId: branchId,
              createdAt: now,
              updatedAt: now,
            });
          }
        }
      }

      const chats = migratedChats.length > 0 ? migratedChats : [fallbackChat];
      let activeChatId = chats[0].id;
      if (v1.mode === 'rag' && v1.selectedDocId) {
        const docChat = chats.find((c) => c.id === `doc-chat-${v1.selectedDocId}`);
        if (docChat) activeChatId = docChat.id;
      } else if (v1.selectedGeneralChatId && chats.some((c) => c.id === v1.selectedGeneralChatId)) {
        activeChatId = v1.selectedGeneralChatId;
      }

      const migrated: PersistedV2State = {
        version: 2,
        theme: v1.theme ?? 'dark',
        chats,
        folders: [],
        activeChatId,
        drafts: v1.drafts ?? {},
        sidebarWidth: 272,
        sidebarCollapsed: Boolean(v1.sidebarCollapsed),
      };
      validateSnapshot(migrated);
      localStorage.setItem(V2_STORAGE_KEY, JSON.stringify(migrated));
      return migrated;
    }
  } catch {
    // Preserve the only copy even when a preference update follows startup.
    try {
      const raw = localStorage.getItem(V2_STORAGE_KEY) ?? localStorage.getItem(V1_STORAGE_KEY);
      if (raw !== null && localStorage.getItem(recoveryKey) === null) localStorage.setItem(recoveryKey,raw);
      if (raw !== null && localStorage.getItem(recoveryKey) !== raw) blocked = true;
    } catch { blocked = true; }
  }

  return defaults;
}

const recoveryKey = 'docusage:unreadable-state';
let blocked = false;
export function recoveredState(): string | null { return localStorage.getItem(recoveryKey); }

export function persistV2State(state: PersistedV2State): boolean {
  try {
    if (blocked) throw Error('Export unreadable data before replacing it');
    const snapshot = JSON.stringify(state, (_key, value) => {
      if (value?.alias && value?.evidence && !value.cited) {
        return {...value, snippet: '', evidence: undefined};
      }
      return value;
    });
    localStorage.setItem(V2_STORAGE_KEY, snapshot);
    if (localStorage.getItem('docusage:experimental-checkpoints') === 'true' && recoveredState() === null) {
      void mirror(JSON.parse(snapshot));
    }
    return true;
  } catch {
    window.dispatchEvent(new Event('docusage-storage-error'));
    return false;
  }
}

// Serialize writes and advance the diff base only after SQLite commits.
let writes = Promise.resolve();
let committed = new Map<string,string>();
export function mirror(state:PersistedV2State):Promise<void> {
  const next = writes.then(async () => {
    validateSnapshot(state);
    const {chats,...metadata} = state;
    const records = new Map(chats.map(c => [c.id, JSON.stringify(c)]));
    const changed = chats.filter(c => committed.get(c.id) !== records.get(c.id));
    await checkpointChats({metadata,chats:changed,orderedIds:[...records.keys()]});
    committed = records;
  });
  writes = next.catch(() => { committed.clear(); window.dispatchEvent(new Event('docusage-storage-error')); });
  return next;
}
