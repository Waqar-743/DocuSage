import { create } from 'zustand';
import * as api from '../lib/api';
import { clampAppOpacity, loadOrMigrateState, persistV2State } from '../lib/migration';
import type {
  AiProviderKind,
  AppearanceTheme,
  AssistantSettings,
  AssistantStatus,
  AssistantWindowMode,
  SettingsTab,
  SidebarTab,
  ToastAction,
  ToastItem,
} from '../types';

export type PushToastOptions = {
  dedupeKey?: string;
  action?: ToastAction;
  durationMs?: number;
};

type UiState = {
  theme: AppearanceTheme;
  appOpacity: number;
  windowMode: AssistantWindowMode;
  isPinned: boolean;
  autostartEnabled: boolean;
  assistantSettings: AssistantSettings;
  platform: AssistantStatus['platform'];
  sidebarWidth: number;
  sidebarCollapsed: boolean;
  sidebarTab: SidebarTab;
  settingsOpen: boolean;
  settingsTab: SettingsTab;
  highlightedProviderKind: AiProviderKind | null;
  selectedLocalModelId: string | null;
  commandPaletteOpen: boolean;
  shortcutsOpen: boolean;
  compareOpen: boolean;
  ragDebugOpen: boolean;
  /** Answer whose sources are shown in the Sources panel (null: the latest answer in the chat). */
  sourcesRequestId: string | null;
  /** Passage to scroll to and highlight in the Sources panel. */
  sourcesFocusIndex: number | null;
  isDraggingFiles: boolean;
  /** Search window: find passages in files, or compare two files. */
  filesView: 'find' | 'compare' | null;
  /** Passage open in the reader. */
  readerId: string | null;
  /** File waiting for the user to confirm its removal. */
  removeFilePath: string | null;
  toasts: ToastItem[];

  hydrateAssistant: () => Promise<void>;
  setTheme: (theme: AppearanceTheme) => void;
  setAppOpacity: (opacity: number) => void;
  adjustAppOpacity: (delta: number) => number;
  setWindowMode: (mode: AssistantWindowMode, syncBackend?: boolean) => Promise<void>;
  toggleWindowMode: () => Promise<void>;
  setPinned: (pinned: boolean) => Promise<void>;
  setAutostart: (enabled: boolean) => Promise<void>;
  saveAssistantSettings: (settings: AssistantSettings) => Promise<void>;
  setSidebarWidth: (width: number) => void;
  toggleSidebarCollapsed: () => void;
  setSidebarTab: (tab: SidebarTab) => void;
  openSettings: (tab?: SettingsTab, providerKind?: AiProviderKind | null) => void;
  openLocalModelDetails: (modelId: string) => void;
  setSelectedLocalModelId: (modelId: string | null) => void;
  closeSettings: () => void;
  setSettingsTab: (tab: SettingsTab) => void;
  setCommandPaletteOpen: (open: boolean) => void;
  setShortcutsOpen: (open: boolean) => void;
  setCompareOpen: (open: boolean) => void;
  setRagDebugOpen: (open: boolean) => void;
  openSources: (requestId: string | null, index?: number | null) => void;
  setDraggingFiles: (dragging: boolean) => void;
  setFilesView: (view: 'find' | 'compare' | null) => void;
  setReaderId: (id: string | null) => void;
  setRemoveFilePath: (path: string | null) => void;
  pushToast: (kind: ToastItem['kind'], message: string, opts?: PushToastOptions) => void;
  dismissToast: (id: string) => void;
};

const initial = loadOrMigrateState();
const toastTimers = new Map<string, ReturnType<typeof setTimeout>>();

function persistUiPatch(
  patch: Partial<{ theme: AppearanceTheme; appOpacity: number; sidebarWidth: number; sidebarCollapsed: boolean }>,
) {
  const cur = loadOrMigrateState();
  persistV2State({ ...cur, ...patch });
}

export const useUiStore = create<UiState>((set, get) => ({
  theme: initial.theme,
  appOpacity: clampAppOpacity(initial.appOpacity),
  windowMode: api.isTauri() ? 'spotlight' : 'dashboard',
  isPinned: false,
  autostartEnabled: false,
  assistantSettings: { ...api.ASSISTANT_SETTINGS_DEFAULTS },
  platform: {
    platform: 'desktop',
    startupHidden: '',
    taskbarHidden: '',
    altTabHidden: '',
    focusNotes: '',
  },
  sidebarWidth: initial.sidebarWidth,
  sidebarCollapsed: initial.sidebarCollapsed,
  sidebarTab: 'chats',
  settingsOpen: false,
  settingsTab: 'providers',
  highlightedProviderKind: null,
  selectedLocalModelId: null,
  commandPaletteOpen: false,
  shortcutsOpen: false,
  compareOpen: false,
  ragDebugOpen: false,
  sourcesRequestId: null,
  sourcesFocusIndex: null,
  isDraggingFiles: false,
  filesView: null,
  readerId: null,
  removeFilePath: null,
  toasts: [],

  hydrateAssistant: async () => {
    try {
      const status = await api.getAssistantStatus();
      set({
        windowMode: status.settings.windowMode,
        isPinned: status.isPinned,
        autostartEnabled: status.autostartEnabled,
        assistantSettings: status.settings,
        platform: status.platform,
      });
    } catch {
      // Ignore in browser/test environments where assistant status is mocked minimally.
    }
  },

  setTheme: (theme) => {
    set({ theme });
    persistUiPatch({ theme });
  },

  setAppOpacity: (opacity) => {
    const clamped = clampAppOpacity(opacity);
    set({ appOpacity: clamped });
    persistUiPatch({ appOpacity: clamped });
  },

  adjustAppOpacity: (delta) => {
    const next = clampAppOpacity(get().appOpacity + delta);
    set({ appOpacity: next });
    persistUiPatch({ appOpacity: next });
    return next;
  },

  setWindowMode: async (mode, syncBackend = true) => {
    set((s) => ({ windowMode: mode, assistantSettings: { ...s.assistantSettings, windowMode: mode } }));
    if (syncBackend) {
      try {
        await api.setAssistantWindowMode(mode);
      } catch (err) {
        get().pushToast('error', `Cannot switch window mode: ${String(err)}`);
      }
    }
  },

  toggleWindowMode: async () => {
    const next: AssistantWindowMode = get().windowMode === 'spotlight' ? 'dashboard' : 'spotlight';
    await get().setWindowMode(next, true);
  },

  setPinned: async (pinned) => {
    set({ isPinned: pinned });
    try {
      const result = await api.setAssistantPinned(pinned);
      set({ isPinned: result });
    } catch (err) {
      get().pushToast('error', `Failed to update pin state: ${String(err)}`);
    }
  },

  setAutostart: async (enabled) => {
    try {
      const actual = await api.setAutostartEnabled(enabled);
      set({ autostartEnabled: actual });
      get().pushToast('success', actual ? 'DocuSage will start when you sign in.' : 'DocuSage will no longer start when you sign in.');
    } catch (err) {
      get().pushToast('error', `Couldn't change the start-up setting: ${String(err)}`);
    }
  },

  saveAssistantSettings: async (settings) => {
    try {
      // The window mode belongs to the live window, never to a settings draft.
      const saved = await api.saveAssistantSettings({ ...settings, windowMode: get().windowMode });
      set({ assistantSettings: saved });
      get().pushToast('success', 'Settings saved.', { dedupeKey: 'assistant-settings-saved' });
    } catch (err) {
      get().pushToast('error', `Couldn't save settings: ${String(err)}`);
    }
  },

  setSidebarWidth: (width) => {
    const clamped = Math.min(420, Math.max(220, width));
    set({ sidebarWidth: clamped });
    persistUiPatch({ sidebarWidth: clamped });
  },

  toggleSidebarCollapsed: () => {
    const next = !get().sidebarCollapsed;
    set({ sidebarCollapsed: next });
    persistUiPatch({ sidebarCollapsed: next });
  },

  setSidebarTab: (sidebarTab) => set({ sidebarTab }),

  openSettings: (tab, providerKind = null) => {
    set((s) => ({
      settingsOpen: true,
      settingsTab: tab ?? s.settingsTab,
      highlightedProviderKind: providerKind,
    }));
    void api.setAssistantFocusGuard({ settingsOpen: true });
  },

  openLocalModelDetails: (modelId) => {
    set({
      settingsOpen: true,
      settingsTab: 'localRuntime',
      highlightedProviderKind: null,
      selectedLocalModelId: modelId,
    });
    void api.setAssistantFocusGuard({ settingsOpen: true });
  },

  setSelectedLocalModelId: (selectedLocalModelId) => set({ selectedLocalModelId }),

  closeSettings: () => {
    set({ settingsOpen: false, highlightedProviderKind: null });
    void api.setAssistantFocusGuard({ settingsOpen: false });
  },

  setSettingsTab: (settingsTab) => set({ settingsTab }),
  setCommandPaletteOpen: (commandPaletteOpen) => set({ commandPaletteOpen }),
  setShortcutsOpen: (shortcutsOpen) => set({ shortcutsOpen }),
  setCompareOpen: (compareOpen) => set({ compareOpen }),
  setRagDebugOpen: (ragDebugOpen) =>
    set(ragDebugOpen ? { ragDebugOpen } : { ragDebugOpen, sourcesRequestId: null, sourcesFocusIndex: null }),
  openSources: (sourcesRequestId, index = null) =>
    set({ ragDebugOpen: true, sourcesRequestId, sourcesFocusIndex: index }),
  setDraggingFiles: (isDraggingFiles) => set({ isDraggingFiles }),
  setFilesView: (filesView) => set({ filesView }),
  setReaderId: (readerId) => set({ readerId }),
  setRemoveFilePath: (removeFilePath) => set({ removeFilePath }),

  pushToast: (kind, message, opts) => {
    const dedupeKey = opts?.dedupeKey ?? `${kind}:${message.trim()}`;
    const duration = opts?.durationMs ?? (opts?.action ? 7000 : 4200);
    const existing = get().toasts.find((t) => (t.dedupeKey ?? `${t.kind}:${t.message.trim()}`) === dedupeKey);

    if (existing) {
      const oldTimer = toastTimers.get(existing.id);
      if (oldTimer) clearTimeout(oldTimer);
      set((s) => ({
        toasts: s.toasts.map((t) =>
          t.id === existing.id
            ? { ...t, kind, message, action: opts?.action ?? t.action }
            : t,
        ),
      }));
      const timer = setTimeout(() => {
        toastTimers.delete(existing.id);
        set((s) => ({ toasts: s.toasts.filter((t) => t.id !== existing.id) }));
      }, duration);
      toastTimers.set(existing.id, timer);
      return;
    }

    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    set((s) => ({
      toasts: [...s.toasts.slice(-3), { id, kind, message, dedupeKey, action: opts?.action }],
    }));
    const timer = setTimeout(() => {
      toastTimers.delete(id);
      set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
    }, duration);
    toastTimers.set(id, timer);
  },

  dismissToast: (id) => {
    const timer = toastTimers.get(id);
    if (timer) {
      clearTimeout(timer);
      toastTimers.delete(id);
    }
    set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
  },
}));
