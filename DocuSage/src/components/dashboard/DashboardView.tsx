import React, { useEffect, useRef, useState } from 'react';
import { open } from '@tauri-apps/plugin-dialog';
import {
  ChevronDown,
  ChevronRight,
  Columns2,
  Command,
  Database,
  FileText,
  FileUp,
  Folder,
  FolderPlus,
  Keyboard,
  MessageSquare,
  Minimize2,
  PanelLeftClose,
  PanelLeftOpen,
  Paperclip,
  Plus,
  Search,
  Settings,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import * as api from '../../lib/api';
import docusageLogo from '../../assets/docusage-logo.png';
import { THEMES } from '../../lib/themes';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import { useChatStore } from '../../stores/useChatStore';
import { useDocumentStore } from '../../stores/useDocumentStore';
import { useUiStore } from '../../stores/useUiStore';
import { useUpdateStore } from '../../stores/useUpdateStore';
import { ChatComposer } from '../chat/ChatComposer';
import { ContextBadge } from '../chat/ContextBadge';
import { MessageList } from '../chat/MessageList';
import { BranchSelector } from '../common/BranchSelector';
import { LocalSetupBanner } from '../common/LocalSetupBanner';
import { ModelSelector } from '../common/ModelSelector';
import { RagDebugPanel } from '../common/RagDebugPanel';

function relativeTime(ts: number): string {
  const diff = Date.now() - ts;
  const min = Math.round(diff / 60000);
  if (min < 1) return 'now';
  if (min < 60) return `${min}m`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h}h`;
  const d = Math.round(h / 24);
  if (d < 7) return `${d}d`;
  return new Date(ts).toLocaleDateString([], { month: 'short', day: 'numeric' });
}

const IconButton: React.FC<
  React.ButtonHTMLAttributes<HTMLButtonElement> & { active?: boolean; activeClass?: string; hoverClass: string }
> = ({ active, activeClass, hoverClass, className = '', children, ...rest }) => (
  <button
    type="button"
    {...rest}
    className={`inline-flex items-center justify-center gap-1.5 h-8 min-w-8 px-2 rounded-lg text-xs font-medium transition-colors ${
      active ? activeClass : hoverClass
    } ${className}`}
  >
    {children}
  </button>
);

export const DashboardView: React.FC<{
  focusSignal: number;
  onFocusComposer?: () => void;
}> = ({ focusSignal, onFocusComposer }) => {
  const theme = useUiStore((s) => THEMES[s.theme]);
  const sidebarWidth = useUiStore((s) => s.sidebarWidth);
  const setSidebarWidth = useUiStore((s) => s.setSidebarWidth);
  const sidebarCollapsed = useUiStore((s) => s.sidebarCollapsed);
  const toggleSidebarCollapsed = useUiStore((s) => s.toggleSidebarCollapsed);
  const sidebarTab = useUiStore((s) => s.sidebarTab);
  const setSidebarTab = useUiStore((s) => s.setSidebarTab);
  const toggleWindowMode = useUiStore((s) => s.toggleWindowMode);
  const openSettings = useUiStore((s) => s.openSettings);
  const setCommandPaletteOpen = useUiStore((s) => s.setCommandPaletteOpen);
  const setShortcutsOpen = useUiStore((s) => s.setShortcutsOpen);
  const setCompareOpen = useUiStore((s) => s.setCompareOpen);
  const ragDebugOpen = useUiStore((s) => s.ragDebugOpen);
  const setRagDebugOpen = useUiStore((s) => s.setRagDebugOpen);
  const isDraggingFiles = useUiStore((s) => s.isDraggingFiles);
  const pushToast = useUiStore((s) => s.pushToast);

  const updateAvailable = useUpdateStore((s) => s.status === 'available' || s.status === 'ready');
  const openUpdatePopup = useUpdateStore((s) => s.openPopup);
  const updateVersion = useUpdateStore((s) => s.info?.version);

  const chats = useChatStore((s) => s.chats);
  const folders = useChatStore((s) => s.folders);
  const activeChat = useChatStore((s) => s.getActiveChat());
  const activeBranch = useChatStore((s) => s.getActiveBranch(activeChat));
  const setActiveChat = useChatStore((s) => s.setActiveChat);
  const createChat = useChatStore((s) => s.createChat);
  const deleteChat = useChatStore((s) => s.deleteChat);
  const createFolder = useChatStore((s) => s.createFolder);
  const toggleFolderCollapsed = useChatStore((s) => s.toggleFolderCollapsed);
  const deleteFolder = useChatStore((s) => s.deleteFolder);
  const moveChatToFolder = useChatStore((s) => s.moveChatToFolder);
  const attachDocToChat = useChatStore((s) => s.attachDocToChat);
  const detachDocFromChat = useChatStore((s) => s.detachDocFromChat);
  const branchFromMessage = useChatStore((s) => s.branchFromMessage);
  const sendMessage = useChatStore((s) => s.sendMessage);
  const searchQuery = useChatStore((s) => s.searchQuery);
  const setSearchQuery = useChatStore((s) => s.setSearchQuery);
  const searchAllChats = useChatStore((s) => s.searchAllChats);

  const documents = useDocumentStore((s) => s.documents);
  const allowedExtensions = useDocumentStore((s) => s.allowedExtensions);
  const ingestFile = useDocumentStore((s) => s.ingestFile);
  const removeDocument = useDocumentStore((s) => s.removeDocument);
  const latestTelemetry = useDocumentStore((s) => s.latestTelemetry);

  // Small windows: the sidebar becomes a slide-over drawer instead of
  // squeezing the conversation into a sliver.
  const narrow = useMediaQuery('(max-width: 760px)');
  const [drawerOpen, setDrawerOpen] = useState(false);
  useEffect(() => {
    if (!narrow) setDrawerOpen(false);
  }, [narrow]);

  const sidebarVisible = narrow ? drawerOpen : !sidebarCollapsed;
  const toggleSidebar = () => (narrow ? setDrawerOpen((v) => !v) : toggleSidebarCollapsed());
  const closeDrawerIfNarrow = () => {
    if (narrow) setDrawerOpen(false);
  };

  const [creatingFolder, setCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const resizingRef = useRef(false);

  const searchMatches = searchQuery.trim() ? searchAllChats(searchQuery) : [];
  const unfiledChats = chats.filter((c) => !c.folderId);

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

  const handleIngestDocument = async () => {
    await api.setAssistantFocusGuard({ dialogOpen: true });
    try {
      const selected = await open({
        multiple: true,
        filters: [{ name: 'Supported Documents & Code', extensions: allowedExtensions }],
      });
      if (!selected) return;
      const paths = Array.isArray(selected) ? selected : [selected];
      for (const p of paths) {
        const doc = await ingestFile(p);
        if (doc) attachDocToChat(activeChat.id, doc.path);
      }
    } catch (err) {
      pushToast('error', String(err));
    } finally {
      await api.setAssistantFocusGuard({ dialogOpen: false });
    }
  };

  const handleCreateFolder = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFolderName.trim()) return;
    createFolder(newFolderName.trim());
    setNewFolderName('');
    setCreatingFolder(false);
  };

  const iconHover = `${theme.hoverBg} ${theme.textMuted} hover:opacity-100`;

  const renderChatRow = (chat: (typeof chats)[number]) => {
    const selected = chat.id === activeChat.id;
    return (
      <div
        key={chat.id}
        className={`group relative flex items-center gap-1 rounded-lg text-[13px] transition-colors ${
          selected ? `${theme.subtleBg} font-medium` : theme.hoverBg
        }`}
      >
        {selected && <span className={`absolute left-0 top-2 bottom-2 w-[3px] rounded-full ${theme.accentBg}`} />}
        <button
          type="button"
          aria-label={chat.name}
          onClick={() => {
            setActiveChat(chat.id);
            closeDrawerIfNarrow();
          }}
          className="flex-1 min-w-0 text-left flex items-center gap-2.5 pl-3 pr-1 py-2"
        >
          <MessageSquare className={`w-3.5 h-3.5 shrink-0 ${selected ? theme.accentText : 'opacity-50'}`} />
          <span className="truncate">{chat.name}</span>
          {chat.attachedDocPaths.length > 0 && (
            <span
              className={`inline-flex items-center gap-0.5 text-[10px] px-1.5 py-px rounded-full shrink-0 ${theme.badgeBg}`}
              title={`${chat.attachedDocPaths.length} attached document(s)`}
            >
              <Paperclip className="w-2.5 h-2.5" />
              {chat.attachedDocPaths.length}
            </span>
          )}
        </button>

        <span className={`text-[10.5px] pr-2 shrink-0 group-hover:hidden group-focus-within:hidden ${theme.textMuted}`}>
          {relativeTime(chat.updatedAt)}
        </span>
        <div className="hidden group-hover:flex group-focus-within:flex items-center gap-0.5 pr-1 shrink-0">
          {folders.length > 0 && (
            <label className={`relative p-1 rounded-md ${iconHover}`} title="Move to folder">
              <Folder className="w-3.5 h-3.5" />
              <select
                aria-label={`Move ${chat.name} to folder`}
                value={chat.folderId ?? ''}
                onChange={(e) => moveChatToFolder(chat.id, e.target.value || null)}
                className="absolute inset-0 opacity-0 cursor-pointer"
              >
                <option value="" className={theme.selectOption}>No folder</option>
                {folders.map((f) => (
                  <option key={f.id} value={f.id} className={theme.selectOption}>
                    {f.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              deleteChat(chat.id);
            }}
            aria-label={`Delete chat ${chat.name}`}
            title="Delete conversation"
            className={`p-1 rounded-md hover:text-rose-400 ${iconHover}`}
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    );
  };

  const sidebar = (
    <aside
      style={{ width: narrow ? Math.min(300, window.innerWidth - 48) : sidebarWidth }}
      className={`shrink-0 flex flex-col overflow-hidden ${theme.sidebarBg} ${
        narrow ? `ds-slide-in-left absolute inset-y-0 left-0 z-30 border-r shadow-2xl ${theme.border}` : ''
      }`}
    >
      {/* Brand */}
      <div onMouseDown={api.handleWindowDragMouseDown} className="h-14 px-4 flex items-center gap-2.5 select-none shrink-0">
        <img src={docusageLogo} alt="DocuSage logo" className="w-7 h-7 rounded-lg object-contain shrink-0" />
        <span className="font-semibold text-[15px] tracking-tight truncate flex-1">DocuSage</span>
        <button
          type="button"
          onClick={toggleSidebar}
          aria-label="Collapse sidebar"
          title="Hide sidebar"
          className={`p-1.5 rounded-lg ${iconHover}`}
        >
          <PanelLeftClose className="w-4 h-4" />
        </button>
      </div>

      {/* Primary actions */}
      <div className="px-3 pb-3 space-y-2 shrink-0">
        <button
          type="button"
          onClick={() => {
            setSidebarTab('chats');
            createChat();
            closeDrawerIfNarrow();
            onFocusComposer?.();
          }}
          aria-label="New Chat"
          title="New Chat (Ctrl+N)"
          className={`w-full h-9 inline-flex items-center gap-2 px-3 rounded-lg text-[13px] transition-colors shadow-sm ${theme.accent}`}
        >
          <Plus className="w-4 h-4" />
          <span className="flex-1 text-left">New chat</span>
          <span className="ds-kbd !opacity-70 !border-current/25">Ctrl N</span>
        </button>

        <div className={`flex items-center gap-2 h-9 px-3 rounded-lg border text-[13px] ${theme.inputBg} ${theme.border}`}>
          <Search className="w-3.5 h-3.5 opacity-50 shrink-0" />
          <input
            aria-label="Search chats"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              if (e.target.value) setSidebarTab('chats');
            }}
            placeholder="Search conversations"
            className="flex-1 bg-transparent outline-none min-w-0"
          />
          {searchQuery && (
            <button type="button" onClick={() => setSearchQuery('')} aria-label="Clear search">
              <X className="w-3.5 h-3.5 opacity-60" />
            </button>
          )}
        </div>

        {/* Segmented control: Chats | Docs */}
        <div className={`grid grid-cols-2 p-0.5 rounded-lg ${theme.subtleBg}`} role="group" aria-label="Sidebar view">
          {(['chats', 'docs'] as const).map((id) => {
            const activeSeg = sidebarTab === id;
            return (
              <button
                key={id}
                type="button"
                aria-pressed={activeSeg}
                onClick={() => setSidebarTab(id)}
                className={`h-7 rounded-md text-xs font-medium transition-all ${
                  activeSeg ? `${theme.surfaceElevated} shadow-sm` : `${theme.textMuted} hover:opacity-100`
                }`}
              >
                {id === 'chats' ? `Chats · ${chats.length}` : `Docs · ${documents.length}`}
              </button>
            );
          })}
        </div>
      </div>

      {sidebarTab === 'chats' ? (
        <div className="flex-1 flex flex-col overflow-hidden">
          <div className="flex items-center justify-between px-4 pb-1.5">
            <span className="ds-eyebrow">{searchQuery.trim() ? 'Results' : 'Recent'}</span>
            <button
              type="button"
              onClick={() => setCreatingFolder((v) => !v)}
              aria-label="New Folder"
              title="Create a folder to organize chats"
              className={`p-1 rounded-md ${iconHover}`}
            >
              <FolderPlus className="w-3.5 h-3.5" />
            </button>
          </div>

          {creatingFolder && (
            <form onSubmit={handleCreateFolder} className="px-3 pb-2 flex gap-1.5">
              <input
                autoFocus
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                onKeyDown={(e) => e.key === 'Escape' && setCreatingFolder(false)}
                placeholder="Folder name"
                className={`flex-1 h-8 rounded-lg border px-2.5 text-xs outline-none ${theme.inputBg} ${theme.border}`}
              />
              <button type="submit" className={`h-8 px-3 rounded-lg text-xs ${theme.accent}`}>
                Add
              </button>
            </form>
          )}

          <div className="flex-1 overflow-y-auto px-2 pb-3 space-y-0.5">
            {searchQuery.trim() ? (
              searchMatches.length === 0 ? (
                <p className={`text-center text-xs py-8 ${theme.textMuted}`}>No messages match “{searchQuery}”.</p>
              ) : (
                searchMatches.map((hit) => (
                  <button
                    key={`${hit.chatId}-${hit.branchId}`}
                    type="button"
                    onClick={() => {
                      setActiveChat(hit.chatId);
                      setSearchQuery('');
                      closeDrawerIfNarrow();
                    }}
                    className={`w-full text-left px-3 py-2 rounded-lg text-xs ${theme.hoverBg}`}
                  >
                    <div className="font-medium truncate text-[13px]">{hit.chatName}</div>
                    <div className={`text-[11.5px] mt-0.5 line-clamp-2 ${theme.textMuted}`}>{hit.snippet}</div>
                  </button>
                ))
              )
            ) : (
              <>
                {folders.map((folder) => {
                  const folderChats = chats.filter((c) => c.folderId === folder.id);
                  return (
                    <div key={folder.id} className="pb-1">
                      <div className="group flex items-center justify-between pl-2 pr-1 py-1">
                        <button
                          type="button"
                          onClick={() => toggleFolderCollapsed(folder.id)}
                          className={`flex items-center gap-1.5 truncate text-xs font-medium ${theme.textMuted}`}
                        >
                          {folder.collapsed ? <ChevronRight className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                          <Folder className={`w-3.5 h-3.5 ${theme.accentText}`} />
                          <span className="truncate">{folder.name}</span>
                          <span className="opacity-60">{folderChats.length}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteFolder(folder.id)}
                          aria-label={`Delete folder ${folder.name}`}
                          className="opacity-0 group-hover:opacity-100 p-1 rounded-md hover:text-rose-400"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                      {!folder.collapsed && <div className="pl-3 space-y-0.5">{folderChats.map(renderChatRow)}</div>}
                    </div>
                  );
                })}
                {unfiledChats.map(renderChatRow)}
              </>
            )}
          </div>
        </div>
      ) : (
        <div className="flex-1 flex flex-col overflow-hidden">
          <div className="px-3 pb-2">
            <button
              type="button"
              onClick={() => void handleIngestDocument()}
              className={`w-full h-20 rounded-xl border border-dashed flex flex-col items-center justify-center gap-1 text-xs transition-colors ${theme.border} ${theme.hoverBg} ${theme.accentHoverBorder}`}
            >
              <FileUp className={`w-4.5 h-4.5 ${theme.accentText}`} />
              <span className="font-medium">Add documents</span>
              <span className={`text-[10.5px] ${theme.textMuted}`}>or drop files anywhere</span>
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-2 pb-3 space-y-0.5">
            {documents.length === 0 ? (
              <p className={`text-center text-xs py-6 px-4 leading-relaxed ${theme.textMuted}`}>
                PDFs, Markdown, code and config files are indexed locally. Nothing leaves your computer.
              </p>
            ) : (
              documents.map((doc) => {
                const attached = activeChat.attachedDocPaths.includes(doc.path);
                return (
                  <div
                    key={doc.path}
                    className={`group flex items-center gap-2.5 px-2.5 py-2 rounded-lg transition-colors ${
                      attached ? theme.subtleBg : theme.hoverBg
                    }`}
                  >
                    <div
                      className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 border ${
                        attached ? theme.accentSoft : `${theme.border} ${theme.surfaceBg}`
                      }`}
                    >
                      <FileText className={`w-4 h-4 ${attached ? '' : theme.accentText}`} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="text-[13px] font-medium truncate" title={doc.path}>
                        {doc.name}
                      </div>
                      <div className={`text-[10.5px] ${theme.textMuted}`}>
                        {doc.chunkCount} chunks · {doc.hasEmbeddings ? 'Hybrid search' : 'Keyword search'}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        attached ? detachDocFromChat(activeChat.id, doc.path) : attachDocToChat(activeChat.id, doc.path)
                      }
                      aria-label={attached ? `Detach ${doc.name} from chat` : `Attach ${doc.name} to chat`}
                      title={attached ? 'Attached to this chat (click to detach)' : 'Attach to this chat'}
                      className={`h-7 px-2 rounded-md text-[11px] font-medium border shrink-0 transition-colors ${
                        attached ? theme.accentSoft : `${theme.border} ${theme.hoverBg}`
                      }`}
                    >
                      {attached ? 'Attached' : 'Attach'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        detachDocFromChat(activeChat.id, doc.path);
                        void removeDocument(doc.path);
                      }}
                      aria-label={`Delete document ${doc.name}`}
                      className={`p-1 rounded-md hover:text-rose-400 opacity-0 group-hover:opacity-100 focus:opacity-100 ${theme.textMuted}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* Footer */}
      <div className={`p-2 border-t space-y-1 shrink-0 ${theme.border}`}>
        {updateAvailable && (
          <button
            type="button"
            onClick={openUpdatePopup}
            className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] border ${theme.accentSoft}`}
          >
            <Sparkles className="w-4 h-4" />
            <span className="flex-1 text-left font-medium">Update to {updateVersion}</span>
          </button>
        )}
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => {
              openSettings();
              closeDrawerIfNarrow();
            }}
            aria-label="Settings"
            className={`flex-1 flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] ${theme.hoverBg}`}
          >
            <Settings className="w-4 h-4 opacity-70" />
            <span>Settings</span>
          </button>
          <button
            type="button"
            onClick={() => setShortcutsOpen(true)}
            aria-label="Keyboard shortcuts"
            title="Keyboard shortcuts (Ctrl+/)"
            className={`p-2 rounded-lg ${iconHover}`}
          >
            <Keyboard className="w-4 h-4" />
          </button>
        </div>
      </div>
    </aside>
  );

  return (
    <div className={`relative h-full w-full flex overflow-hidden ${theme.appBg}`}>
      {sidebarVisible && (
        <>
          {narrow && (
            <div
              className="ds-fade-in absolute inset-0 z-20 bg-black/40"
              onClick={() => setDrawerOpen(false)}
              aria-hidden="true"
            />
          )}
          {sidebar}
          {!narrow && (
            <div
              onMouseDown={startResize}
              className={`group w-px shrink-0 relative cursor-col-resize ${theme.border} border-r`}
              title="Drag to resize sidebar"
            >
              <span className="absolute inset-y-0 -left-1 -right-1 group-hover:bg-current/10" />
            </div>
          )}
        </>
      )}

      {/* Main workspace */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <header
          onMouseDown={api.handleWindowDragMouseDown}
          className={`h-14 shrink-0 flex items-center justify-between gap-2 px-3 sm:px-4 border-b select-none ${theme.border}`}
        >
          <div className="flex items-center gap-2 min-w-0">
            {!sidebarVisible && (
              <>
                <IconButton
                  onClick={toggleSidebar}
                  aria-label="Expand sidebar"
                  title="Show sidebar"
                  hoverClass={iconHover}
                >
                  <PanelLeftOpen className="w-4 h-4" />
                </IconButton>
                <IconButton
                  onClick={() => {
                    createChat();
                    onFocusComposer?.();
                  }}
                  aria-label="New chat (header)"
                  title="New Chat (Ctrl+N)"
                  hoverClass={iconHover}
                >
                  <Plus className="w-4 h-4" />
                </IconButton>
              </>
            )}
            <ModelSelector compact={narrow} />
            <ContextBadge telemetry={latestTelemetry} onClick={() => setRagDebugOpen(!ragDebugOpen)} />
          </div>

          <div className="flex items-center gap-0.5 shrink-0">
            <IconButton
              onClick={() => setCompareOpen(true)}
              aria-label="Compare Models"
              title="Compare models side by side"
              hoverClass={iconHover}
            >
              <Columns2 className="w-4 h-4" />
              <span className="hidden lg:inline">Compare</span>
            </IconButton>
            <IconButton
              onClick={() => setRagDebugOpen(!ragDebugOpen)}
              aria-label="Toggle RAG Inspector"
              title="Context inspector: see what your documents sent to the model"
              active={ragDebugOpen}
              activeClass={`${theme.subtleBg} ${theme.accentText}`}
              hoverClass={iconHover}
            >
              <Database className="w-4 h-4" />
            </IconButton>
            <IconButton
              onClick={() => setCommandPaletteOpen(true)}
              aria-label="Command Palette"
              title="Command palette (Ctrl+K)"
              hoverClass={iconHover}
              className="hidden sm:inline-flex"
            >
              <Command className="w-4 h-4" />
            </IconButton>
            {!sidebarVisible && (
              <IconButton
                onClick={() => openSettings()}
                aria-label="Settings"
                title="Settings"
                hoverClass={iconHover}
              >
                <Settings className="w-4 h-4" />
              </IconButton>
            )}
            <span className={`w-px h-5 mx-1 ${theme.border} border-l`} />
            <IconButton
              onClick={() => void toggleWindowMode()}
              aria-label="Switch to Spotlight"
              title="Switch to compact Spotlight mode"
              hoverClass={iconHover}
            >
              <Minimize2 className="w-4 h-4" />
            </IconButton>
            <IconButton
              onClick={() => void api.hideAssistantWindow()}
              aria-label="Hide Window"
              title="Hide to tray"
              hoverClass={`${iconHover} hover:!bg-rose-500/80 hover:!text-white`}
            >
              <X className="w-4 h-4" />
            </IconButton>
          </div>
        </header>

        <LocalSetupBanner onFocusComposer={onFocusComposer} />

        <div className="flex-1 flex min-h-0 overflow-hidden">
          <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
            <BranchSelector />
            <MessageList
              messages={activeBranch.messages}
              attachedCount={activeChat.attachedDocPaths.length}
              onBranch={(msgId) => branchFromMessage(activeChat.id, msgId)}
              onQuickPrompt={(text) => void sendMessage(text)}
              onAttachDocument={() => void handleIngestDocument()}
            />
            <ChatComposer focusSignal={focusSignal} />
          </div>
          <RagDebugPanel />
        </div>
      </div>

      {isDraggingFiles && (
        <div className="ds-fade-in absolute inset-3 z-40 rounded-2xl bg-emerald-950/85 backdrop-blur-sm border-2 border-dashed border-emerald-400 flex flex-col items-center justify-center gap-2 text-emerald-100 pointer-events-none">
          <FileUp className="w-10 h-10 text-emerald-400" />
          <div className="text-base font-semibold">Drop to index and attach</div>
          <div className="text-xs opacity-80">Up to 50 MB · 36 document, code and config formats</div>
        </div>
      )}
    </div>
  );
};
