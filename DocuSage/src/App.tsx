import { lazy, Suspense, useEffect, useState } from 'react';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import * as api from './lib/api';
import { THEMES } from './lib/themes';
import { indexAndAttach } from './hooks/useAttachFiles';
import { ReviewDialog } from './components/chat/ReviewDialog';
import { FilesDialog } from './components/files/FilesDialog';
import { PassageReader } from './components/files/PassageReader';
import { RemoveFileDialog } from './components/files/RemoveFileDialog';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { ToastStack } from './components/common/ToastStack';
import { UpdateNotifier } from './components/common/UpdateNotifier';
import { DashboardView } from './components/dashboard/DashboardView';
import { SettingsModal } from './components/settings/SettingsModal';
import { SpotlightView } from './components/spotlight/SpotlightView';
import { useChatStore } from './stores/useChatStore';
import { useDocumentStore } from './stores/useDocumentStore';
import { useProviderStore } from './stores/useProviderStore';
import { useUiStore } from './stores/useUiStore';
import { useUpdateStore } from './stores/useUpdateStore';
import type {
  AssistantWindowMode,
  ContextTelemetry,
  DownloadProgress,
} from './types';
import './App.css';

// Opened on demand: kept out of the startup bundle and prefetched once idle.
const loadPalette = () => import('./components/common/CommandPalette');
const loadCompare = () => import('./components/common/ModelCompare');
const loadShortcuts = () => import('./components/common/ShortcutsModal');
const CommandPalette = lazy(() => loadPalette().then((m) => ({ default: m.CommandPalette })));
const ModelCompare = lazy(() => loadCompare().then((m) => ({ default: m.ModelCompare })));
const ShortcutsModal = lazy(() => loadShortcuts().then((m) => ({ default: m.ShortcutsModal })));

export default function App() {
  const themeKey = useUiStore((s) => s.theme);
  const theme = THEMES[themeKey];
  const appOpacity = useUiStore((s) => s.appOpacity);
  const adjustAppOpacity = useUiStore((s) => s.adjustAppOpacity);
  const windowMode = useUiStore((s) => s.windowMode);
  const setWindowMode = useUiStore((s) => s.setWindowMode);
  const hydrateAssistant = useUiStore((s) => s.hydrateAssistant);
  const openSettings = useUiStore((s) => s.openSettings);
  const closeSettings = useUiStore((s) => s.closeSettings);
  const setCommandPaletteOpen = useUiStore((s) => s.setCommandPaletteOpen);
  const setShortcutsOpen = useUiStore((s) => s.setShortcutsOpen);
  const setCompareOpen = useUiStore((s) => s.setCompareOpen);
  const setDraggingFiles = useUiStore((s) => s.setDraggingFiles);
  const pushToast = useUiStore((s) => s.pushToast);

  const hydrateProviders = useProviderStore((s) => s.hydrateProviders);
  const updateDownloadProgress = useProviderStore((s) => s.updateDownloadProgress);
  const restartLocalEngine = useProviderStore((s) => s.restartLocalEngine);

  const hydrateDocuments = useDocumentStore((s) => s.hydrateDocuments);

  const handleStreamToken = useChatStore((s) => s.handleStreamToken);
  const handleStreamContext = useChatStore((s) => s.handleStreamContext);
  const createChat = useChatStore((s) => s.createChat);
  const appendQuoteToActiveDraft = useChatStore((s) => s.appendQuoteToActiveDraft);

  const commandPaletteOpen = useUiStore((s) => s.commandPaletteOpen);
  const shortcutsOpen = useUiStore((s) => s.shortcutsOpen);
  const compareOpen = useUiStore((s) => s.compareOpen);

  const [focusSignal, setFocusSignal] = useState(0);

  // Warm the lazy dialogs after first paint so opening them feels instant.
  useEffect(() => {
    const warm = () => void Promise.all([loadPalette(), loadCompare(), loadShortcuts()]).catch(() => {});
    const w = window as Window & { requestIdleCallback?: (cb: () => void) => number };
    if (w.requestIdleCallback) w.requestIdleCallback(warm);
    else setTimeout(warm, 1500);
  }, []);

  // Sync active theme attribute & OS color-scheme for scrollbars/native controls
  useEffect(() => {
    document.documentElement.dataset.theme = themeKey;
    document.documentElement.style.colorScheme = theme.isDark ? 'dark' : 'light';
    document.documentElement.style.setProperty('--ds-accent', theme.swatch[2]);
  }, [themeKey, theme.isDark, theme.swatch]);

  // Initial backend hydration
  useEffect(() => {
    void Promise.all([hydrateAssistant(), hydrateProviders(), hydrateDocuments()]);
  }, [hydrateAssistant, hydrateDocuments, hydrateProviders]);

  // Native Tauri IPC event listeners (streaming, context telemetry, downloads, drag-drop, tray)
  useEffect(() => {
    if (!api.isTauri()) return;
    let disposed = false;
    const unlisteners: UnlistenFn[] = [];

    const bind = async () => {
      const pairs: Promise<UnlistenFn>[] = [
        listen<{ requestId: string; token: string; done: boolean; sequence?: number }>('chat-token', (e) => {
          handleStreamToken(e.payload.requestId, e.payload.token, e.payload.done, e.payload.sequence);
        }),
        listen<ContextTelemetry>('chat-context', (e) => {
          handleStreamContext(e.payload);
        }),
        listen<DownloadProgress>('download-progress', (e) => {
          updateDownloadProgress(e.payload);
        }),
        listen<AssistantWindowMode>('assistant-window-mode', (e) => {
          void setWindowMode(e.payload, false);
        }),
        listen('assistant-focus-prompt', () => {
          setFocusSignal((n) => n + 1);
        }),
        listen('assistant-open-settings', () => {
          openSettings();
        }),
        listen('assistant-check-updates', () => {
          openSettings('about');
          void useUpdateStore.getState().checkForUpdates();
        }),
        listen('assistant-restart-ai-engine', () => {
          void restartLocalEngine();
        }),
        listen<{ message: string }>('assistant-shortcut-error', (e) => {
          pushToast('error', e.payload.message);
        }),
        listen('tauri://drag-enter', () => setDraggingFiles(true)),
        listen('tauri://drag-leave', () => setDraggingFiles(false)),
        listen<{ paths?: string[] }>('tauri://drag-drop', async (e) => {
          setDraggingFiles(false);
          const paths = e.payload?.paths ?? [];
          if (paths.length === 0) return;
          await indexAndAttach(paths, useChatStore.getState().getActiveChat().id);
        }),
      ];

      const resolved = await Promise.all(pairs);
      if (disposed) {
        resolved.forEach((fn) => fn());
      } else {
        unlisteners.push(...resolved);
      }
    };

    void bind();
    return () => {
      disposed = true;
      unlisteners.forEach((fn) => fn());
    };
  }, [
    handleStreamContext,
    handleStreamToken,
    openSettings,
    pushToast,
    restartLocalEngine,
    setDraggingFiles,
    setWindowMode,
    updateDownloadProgress,
  ]);

  // Saving failed: say so once, instead of losing work silently.
  useEffect(() => {
    const warn = () =>
      pushToast('error', 'Your latest changes could not be saved. Export a backup before closing DocuSage.', {
        dedupeKey: 'storage-error',
        durationMs: 15000,
        action: { label: 'Open Backup', onClick: () => openSettings('backup') },
      });
    window.addEventListener('docusage-storage-error', warn);
    return () => window.removeEventListener('docusage-storage-error', warn);
  }, [openSettings, pushToast]);

  // Global keyboard workflows (Ctrl+K, Ctrl+/, Ctrl+Shift+V, Ctrl+N, Shift++/Shift+-, Escape)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      const target = e.target as HTMLElement | null;
      const isEditable = Boolean(
        target &&
          (target.tagName === 'INPUT' ||
            target.tagName === 'TEXTAREA' ||
            target.tagName === 'SELECT' ||
            target.isContentEditable),
      );

      if (e.shiftKey && (!isEditable || mod)) {
        const isIncreaseOpacity =
          e.key === '+' || e.code === 'Equal' || e.code === 'NumpadAdd';
        const isDecreaseOpacity =
          e.key === '-' || e.key === '_' || e.code === 'Minus' || e.code === 'NumpadSubtract';

        if (isIncreaseOpacity || isDecreaseOpacity) {
          e.preventDefault();
          const next = adjustAppOpacity(isIncreaseOpacity ? 0.1 : -0.1);
          const pct = Math.round(next * 100);
          pushToast('info', `Window opacity ${pct}%`, {
            dedupeKey: 'app-opacity',
            durationMs: 1800,
          });
          return;
        }
      }

      if (mod && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandPaletteOpen(!useUiStore.getState().commandPaletteOpen);
        return;
      }

      if (mod && e.shiftKey && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        const ui = useUiStore.getState();
        ui.setFilesView(ui.filesView ? null : 'find');
        return;
      }

      if (mod && e.key === '/') {
        e.preventDefault();
        setShortcutsOpen(!useUiStore.getState().shortcutsOpen);
        return;
      }

      if (mod && e.shiftKey && e.key.toLowerCase() === 'v') {
        e.preventDefault();
        void api
          .readClipboardText()
          .then((text) => {
            if (text.trim()) {
              appendQuoteToActiveDraft(text);
              setFocusSignal((n) => n + 1);
            } else {
              pushToast('info', 'The clipboard has no text to paste.');
            }
          })
          .catch((err) => pushToast('error', String(err)));
        return;
      }

      if (mod && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        createChat();
        setFocusSignal((n) => n + 1);
        return;
      }

      if (e.key === 'Escape') {
        const ui = useUiStore.getState();
        // Topmost first, so layered dialogs close one at a time.
        const plan = useChatStore.getState().pendingPlans[0];
        if (plan) {
          void useChatStore.getState().cancelPlan(plan.planId);
          return;
        }
        if (ui.readerId) {
          ui.setReaderId(null);
          return;
        }
        if (ui.removeFilePath) {
          ui.setRemoveFilePath(null);
          return;
        }
        if (ui.filesView) {
          ui.setFilesView(null);
          return;
        }
        if (ui.commandPaletteOpen) {
          setCommandPaletteOpen(false);
          return;
        }
        if (ui.shortcutsOpen) {
          setShortcutsOpen(false);
          return;
        }
        if (ui.compareOpen) {
          setCompareOpen(false);
          return;
        }
        if (ui.settingsOpen) {
          closeSettings();
          return;
        }
        if (ui.windowMode === 'spotlight' && api.isTauri()) {
          void api.hideAssistantWindow();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    adjustAppOpacity,
    appendQuoteToActiveDraft,
    closeSettings,
    createChat,
    pushToast,
    setCommandPaletteOpen,
    setCompareOpen,
    setShortcutsOpen,
  ]);

  const triggerFocusComposer = () => setFocusSignal((n) => n + 1);

  return (
    <ErrorBoundary>
      <div
        data-desktop-app
        style={{ opacity: appOpacity }}
        className={`h-screen w-screen overflow-hidden bg-transparent transition-opacity duration-150 ${theme.text}`}
      >
        {windowMode === 'spotlight' ? (
          <SpotlightView focusSignal={focusSignal} onFocusComposer={triggerFocusComposer} />
        ) : (
          <DashboardView focusSignal={focusSignal} onFocusComposer={triggerFocusComposer} />
        )}

        <Suspense fallback={null}>
          {commandPaletteOpen && <CommandPalette />}
          {compareOpen && <ModelCompare />}
          {shortcutsOpen && <ShortcutsModal />}
        </Suspense>
        <SettingsModal />
        <FilesDialog />
        <RemoveFileDialog />
        <PassageReader />
        <ReviewDialog />
        <UpdateNotifier />
        <ToastStack />
      </div>
    </ErrorBoundary>
  );
}
