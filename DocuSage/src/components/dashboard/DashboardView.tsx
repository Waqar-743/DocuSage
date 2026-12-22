import React, { useEffect, useRef, useState } from 'react';
import { BookOpenText, Columns2, Command, FileUp, Minimize2, PanelLeftOpen, Plus, Settings, X } from 'lucide-react';
import * as api from '../../lib/api';
import { useAttachFiles } from '../../hooks/useAttachFiles';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import { useChatStore } from '../../stores/useChatStore';
import { useUiStore } from '../../stores/useUiStore';
import { ChatComposer } from '../chat/ChatComposer';
import { MessageList } from '../chat/MessageList';
import { SourcesPanel } from '../chat/SourcesPanel';
import { BranchSelector } from '../common/BranchSelector';
import { LocalSetupBanner } from '../common/LocalSetupBanner';
import { ModelSelector } from '../common/ModelSelector';
import { IconButton, useTheme } from '../common/ui';
import { Sidebar } from './Sidebar';

export const DashboardView: React.FC<{
  focusSignal: number;
  onFocusComposer?: () => void;
}> = ({ focusSignal, onFocusComposer }) => {
  const theme = useTheme();
  const sidebarWidth = useUiStore((s) => s.sidebarWidth);
  const setSidebarWidth = useUiStore((s) => s.setSidebarWidth);
  const sidebarCollapsed = useUiStore((s) => s.sidebarCollapsed);
  const toggleSidebarCollapsed = useUiStore((s) => s.toggleSidebarCollapsed);
  const toggleWindowMode = useUiStore((s) => s.toggleWindowMode);
  const openSettings = useUiStore((s) => s.openSettings);
  const setCommandPaletteOpen = useUiStore((s) => s.setCommandPaletteOpen);
  const setCompareOpen = useUiStore((s) => s.setCompareOpen);
  const sourcesOpen = useUiStore((s) => s.ragDebugOpen);
  const setSourcesOpen = useUiStore((s) => s.setRagDebugOpen);
  const isDraggingFiles = useUiStore((s) => s.isDraggingFiles);

  const activeChat = useChatStore((s) => s.getActiveChat());
  const activeBranch = useChatStore((s) => s.getActiveBranch(activeChat));
  const createChat = useChatStore((s) => s.createChat);
  const branchFromMessage = useChatStore((s) => s.branchFromMessage);
  const sendMessage = useChatStore((s) => s.sendMessage);
  const attachFiles = useAttachFiles();

  // Small windows: the sidebar and the sources pane become slide-over panels
  // instead of squeezing the conversation into a sliver.
  const narrow = useMediaQuery('(max-width: 760px)');
  const crowded = useMediaQuery('(max-width: 1080px)');
  const [drawerOpen, setDrawerOpen] = useState(false);
  useEffect(() => {
    if (!narrow) setDrawerOpen(false);
  }, [narrow]);

  const sidebarVisible = narrow ? drawerOpen : !sidebarCollapsed;
  const toggleSidebar = () => (narrow ? setDrawerOpen((v) => !v) : toggleSidebarCollapsed());
  const resizingRef = useRef(false);

  const startResize = (e: React.MouseEvent) => {
    e.preventDefault();
    resizingRef.current = true;
    document.body.style.cursor = 'col-resize';
    const onMove = (ev: MouseEvent) => {
      if (resizingRef.current) setSidebarWidth(ev.clientX);
    };
    const onUp = () => {
      resizingRef.current = false;
      document.body.style.cursor = '';
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const sourcesOverlay = crowded && (sidebarVisible || narrow);

  return (
    <div className={`relative h-full w-full flex overflow-hidden ${theme.appBg}`}>
      {sidebarVisible && (
        <>
          {narrow && (
            <div className="ds-fade-in absolute inset-0 z-20 bg-black/40" onClick={() => setDrawerOpen(false)} aria-hidden="true" />
          )}
          <Sidebar
            width={narrow ? 'min(300px, calc(100vw - 48px))' : sidebarWidth}
            overlay={narrow}
            onCollapse={toggleSidebar}
            onNavigate={() => narrow && setDrawerOpen(false)}
            onFocusComposer={onFocusComposer}
          />
          {!narrow && (
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize sidebar"
              onMouseDown={startResize}
              className={`group w-px shrink-0 relative cursor-col-resize border-r ${theme.border}`}
              title="Drag to resize"
            >
              <span className="absolute inset-y-0 -left-1 -right-1 group-hover:bg-current/10" />
            </div>
          )}
        </>
      )}

      <div className="relative flex-1 flex flex-col min-w-0 overflow-hidden">
        <header
          onMouseDown={api.handleWindowDragMouseDown}
          className={`h-12 shrink-0 flex items-center justify-between gap-2 px-2 sm:px-3 border-b select-none ${theme.border}`}
        >
          <div className="flex items-center gap-1 min-w-0">
            {!sidebarVisible && (
              <>
                <IconButton onClick={toggleSidebar} label="Expand sidebar" title="Show sidebar">
                  <PanelLeftOpen className="w-4 h-4" />
                </IconButton>
                <IconButton
                  onClick={() => {
                    createChat();
                    onFocusComposer?.();
                  }}
                  label="New chat (header)"
                  title="New chat (Ctrl+N)"
                >
                  <Plus className="w-4 h-4" />
                </IconButton>
              </>
            )}
            <ModelSelector compact={narrow} />
          </div>

          <div className="flex items-center gap-0.5 shrink-0">
            <IconButton
              onClick={() => setSourcesOpen(!sourcesOpen)}
              active={sourcesOpen}
              aria-pressed={sourcesOpen}
              label="Sources"
              title="Show the passages each answer used"
              showLabel={!narrow}
            >
              <BookOpenText className="w-4 h-4" />
            </IconButton>
            <IconButton onClick={() => setCompareOpen(true)} label="Compare Models" title="Ask two models the same question">
              <Columns2 className="w-4 h-4" />
            </IconButton>
            <IconButton onClick={() => setCommandPaletteOpen(true)} label="Command Palette" title="Commands (Ctrl+K)" className="hidden sm:inline-flex">
              <Command className="w-4 h-4" />
            </IconButton>
            {!sidebarVisible && (
              <IconButton onClick={() => openSettings()} label="Settings">
                <Settings className="w-4 h-4" />
              </IconButton>
            )}
            <span className={`w-px h-5 mx-1 border-l ${theme.border}`} />
            <IconButton onClick={() => void toggleWindowMode()} label="Switch to Spotlight" title="Switch to the small Spotlight window">
              <Minimize2 className="w-4 h-4" />
            </IconButton>
            <IconButton
              onClick={() => void api.hideAssistantWindow()}
              label="Hide Window"
              title="Hide to the tray (Alt+Space brings it back)"
              className="hover:!bg-rose-600 hover:!text-white"
            >
              <X className="w-4 h-4" />
            </IconButton>
          </div>
        </header>

        <LocalSetupBanner onFocusComposer={onFocusComposer} />

        <div className="relative flex-1 flex min-h-0 overflow-hidden">
          <main className="flex-1 flex flex-col min-w-0 overflow-hidden">
            <BranchSelector />
            <MessageList
              messages={activeBranch.messages}
              attachedCount={activeChat.attachedDocPaths.length}
              onBranch={(msgId) => branchFromMessage(activeChat.id, msgId)}
              onQuickPrompt={(text) => void sendMessage(text)}
              onAttachDocument={() => void attachFiles()}
            />
            <ChatComposer focusSignal={focusSignal} />
          </main>
          <SourcesPanel overlay={sourcesOverlay} />
        </div>
      </div>

      {isDraggingFiles && (
        <div
          className={`ds-fade-in absolute inset-3 z-40 rounded-xl border-2 border-dashed flex flex-col items-center justify-center gap-2 pointer-events-none backdrop-blur-sm ${theme.surfaceElevated} ${theme.accentBorder}`}
          style={{ opacity: 0.96 }}
        >
          <FileUp className={`w-9 h-9 ${theme.accentText}`} />
          <div className="text-[15px] font-semibold">Drop to add to this chat</div>
          <div className={`text-xs ${theme.textMuted}`}>Files are read and indexed on this computer</div>
        </div>
      )}
    </div>
  );
};
