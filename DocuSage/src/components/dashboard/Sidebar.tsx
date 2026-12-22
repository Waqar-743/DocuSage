import React, { useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Columns2,
  FileText,
  FileUp,
  Folder,
  FolderPlus,
  Keyboard,
  PanelLeftClose,
  Pencil,
  Plus,
  Search,
  Settings,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import * as api from '../../lib/api';
import docusageLogo from '../../assets/docusage-logo.png';
import { useAttachFiles } from '../../hooks/useAttachFiles';
import { useChatStore } from '../../stores/useChatStore';
import { useDocumentStore } from '../../stores/useDocumentStore';
import { useUiStore } from '../../stores/useUiStore';
import { useUpdateStore } from '../../stores/useUpdateStore';
import type { ChatSession } from '../../types';
import { pageList } from '../../lib/explain';
import { ConfirmButton, useTheme } from '../common/ui';
import { IndexJobRow, isOpenJob } from './IndexJobRow';

function relativeTime(ts: number): string {
  const min = Math.round((Date.now() - ts) / 60000);
  if (min < 1) return 'now';
  if (min < 60) return `${min}m`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h}h`;
  const d = Math.round(h / 24);
  if (d < 7) return `${d}d`;
  return new Date(ts).toLocaleDateString([], { month: 'short', day: 'numeric' });
}

/** Text that turns into an input on rename; Enter saves, Escape or blur with no change cancels. */
const InlineRename: React.FC<{ value: string; onSave: (v: string) => void; onDone: () => void; label: string }> = ({
  value,
  onSave,
  onDone,
  label,
}) => {
  const theme = useTheme();
  const [draft, setDraft] = useState(value);
  const commit = () => {
    const v = draft.trim();
    if (v && v !== value) onSave(v);
    onDone();
  };
  return (
    <input
      autoFocus
      aria-label={label}
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onFocus={(e) => e.currentTarget.select()}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') commit();
        if (e.key === 'Escape') {
          e.stopPropagation();
          onDone();
        }
      }}
      className={`ds-bare-input flex-1 min-w-0 h-7 px-2 rounded-md border text-[13px] ${theme.inputBg} ${theme.accentBorder}`}
    />
  );
};

type Props = {
  width: number | string;
  overlay: boolean;
  onCollapse: () => void;
  onNavigate: () => void;
  onFocusComposer?: () => void;
};

export const Sidebar: React.FC<Props> = ({ width, overlay, onCollapse, onNavigate, onFocusComposer }) => {
  const theme = useTheme();
  const sidebarTab = useUiStore((s) => s.sidebarTab);
  const setSidebarTab = useUiStore((s) => s.setSidebarTab);
  const openSettings = useUiStore((s) => s.openSettings);
  const setShortcutsOpen = useUiStore((s) => s.setShortcutsOpen);

  const updateAvailable = useUpdateStore((s) => s.status === 'available');
  const openUpdatePopup = useUpdateStore((s) => s.openPopup);
  const updateVersion = useUpdateStore((s) => s.info?.version);

  const chats = useChatStore((s) => s.chats);
  const folders = useChatStore((s) => s.folders);
  const activeChatId = useChatStore((s) => s.activeChatId);
  const activeAttached = useChatStore((s) => s.getActiveChat().attachedDocPaths);
  const setActiveChat = useChatStore((s) => s.setActiveChat);
  const createChat = useChatStore((s) => s.createChat);
  const deleteChat = useChatStore((s) => s.deleteChat);
  const renameChat = useChatStore((s) => s.renameChat);
  const createFolder = useChatStore((s) => s.createFolder);
  const renameFolder = useChatStore((s) => s.renameFolder);
  const toggleFolderCollapsed = useChatStore((s) => s.toggleFolderCollapsed);
  const deleteFolder = useChatStore((s) => s.deleteFolder);
  const moveChatToFolder = useChatStore((s) => s.moveChatToFolder);
  const attachDocToChat = useChatStore((s) => s.attachDocToChat);
  const detachDocFromChat = useChatStore((s) => s.detachDocFromChat);
  const searchQuery = useChatStore((s) => s.searchQuery);
  const setSearchQuery = useChatStore((s) => s.setSearchQuery);
  const searchAllChats = useChatStore((s) => s.searchAllChats);

  const documents = useDocumentStore((s) => s.documents);
  const indexJobs = useDocumentStore((s) => s.indexJobs);
  const setRemoveFilePath = useUiStore((s) => s.setRemoveFilePath);
  const setFilesView = useUiStore((s) => s.setFilesView);
  const attachFiles = useAttachFiles();

  const [renaming, setRenaming] = useState<string | null>(null);
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');

  const searching = searchQuery.trim().length > 0;
  const searchMatches = searching ? searchAllChats(searchQuery) : [];
  const unfiledChats = chats.filter((c) => !c.folderId);
  const rowAction = `p-1 rounded-md ${theme.textMuted} ${theme.hoverBg}`;

  const renderChatRow = (chat: ChatSession) => {
    const selected = chat.id === activeChatId;
    if (renaming === chat.id) {
      return (
        <div key={chat.id} className="flex items-center px-1 py-0.5">
          <InlineRename
            label="Chat name"
            value={chat.name}
            onSave={(v) => renameChat(chat.id, v)}
            onDone={() => setRenaming(null)}
          />
        </div>
      );
    }
    return (
      <div
        key={chat.id}
        className={`group relative flex items-center gap-1 rounded-md text-[13px] transition-colors ${
          selected ? `${theme.subtleBg} font-medium` : theme.hoverBg
        }`}
      >
        <button
          type="button"
          aria-label={chat.name}
          aria-current={selected ? 'page' : undefined}
          onClick={() => {
            setActiveChat(chat.id);
            onNavigate();
          }}
          onDoubleClick={() => setRenaming(chat.id)}
          className="flex-1 min-w-0 text-left flex items-center gap-2 pl-2.5 pr-1 py-[7px]"
        >
          <span className="truncate">{chat.name}</span>
          {chat.attachedDocPaths.length > 0 && (
            <span
              className={`inline-flex items-center gap-0.5 text-[11px] shrink-0 ${theme.textMuted}`}
              title={`${chat.attachedDocPaths.length} file${chat.attachedDocPaths.length === 1 ? '' : 's'} attached`}
            >
              <FileText className="w-3 h-3" />
              {chat.attachedDocPaths.length}
            </span>
          )}
        </button>

        <span className={`text-[11px] pr-2 shrink-0 group-hover:hidden group-focus-within:hidden ${theme.textMuted}`}>
          {relativeTime(chat.updatedAt)}
        </span>
        <div className="hidden group-hover:flex group-focus-within:flex items-center gap-0.5 pr-1 shrink-0">
          <button type="button" onClick={() => setRenaming(chat.id)} aria-label={`Rename chat ${chat.name}`} title="Rename" className={rowAction}>
            <Pencil className="w-3.5 h-3.5" />
          </button>
          {folders.length > 0 && (
            <label className={`relative ${rowAction}`} title="Move to folder">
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
          <ConfirmButton label={`Delete chat ${chat.name}`} onConfirm={() => deleteChat(chat.id)} className={`${rowAction} hover:text-rose-500`}>
            <Trash2 className="w-3.5 h-3.5" />
          </ConfirmButton>
        </div>
      </div>
    );
  };

  const sectionLabel = `text-xs font-medium ${theme.textMuted}`;

  return (
    <aside
      aria-label="Chats and files"
      style={{ width }}
      className={`shrink-0 flex flex-col overflow-hidden ${theme.sidebarBg} ${
        overlay ? `ds-slide-in-left absolute inset-y-0 left-0 z-30 border-r shadow-2xl ${theme.border}` : ''
      }`}
    >
      <div onMouseDown={api.handleWindowDragMouseDown} className="h-12 pl-4 pr-2 flex items-center gap-2 select-none shrink-0">
        <img src={docusageLogo} alt="" className="w-6 h-6 rounded-md object-contain shrink-0" />
        <span className="font-semibold text-[14px] tracking-tight truncate flex-1">DocuSage</span>
        <button type="button" onClick={onCollapse} aria-label="Collapse sidebar" title="Hide sidebar" className={`p-1.5 rounded-md ${theme.textMuted} ${theme.hoverBg}`}>
          <PanelLeftClose className="w-4 h-4" />
        </button>
      </div>

      <div className="px-2.5 pb-2 space-y-1.5 shrink-0">
        <button
          type="button"
          onClick={() => {
            setSidebarTab('chats');
            createChat();
            onNavigate();
            onFocusComposer?.();
          }}
          aria-label="New Chat"
          title="New chat (Ctrl+N)"
          className={`w-full h-8 inline-flex items-center gap-2 px-2.5 rounded-md border text-[13px] font-medium transition-colors ${theme.border} ${theme.surfaceElevated} ${theme.hoverBg}`}
        >
          <Plus className={`w-4 h-4 ${theme.accentText}`} />
          <span className="flex-1 text-left">New chat</span>
          <span className="ds-kbd">Ctrl N</span>
        </button>

        <div className={`ds-focus-within flex items-center gap-2 h-8 px-2.5 rounded-md border text-[13px] ${theme.inputBg} ${theme.border}`}>
          <Search className={`w-3.5 h-3.5 shrink-0 ${theme.textMuted}`} />
          <input
            aria-label="Search chats"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              if (e.target.value) setSidebarTab('chats');
            }}
            placeholder="Search chats"
            className="ds-bare-input flex-1 bg-transparent min-w-0"
          />
          {searchQuery && (
            <button type="button" onClick={() => setSearchQuery('')} aria-label="Clear search" className={theme.textMuted}>
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className={`grid grid-cols-2 p-0.5 rounded-md ${theme.subtleBg}`} role="tablist" aria-label="Sidebar view">
          {(['chats', 'docs'] as const).map((id) => {
            const on = sidebarTab === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={on}
                onClick={() => setSidebarTab(id)}
                className={`h-7 rounded-[5px] text-xs font-medium transition-colors ${
                  on ? `${theme.surfaceElevated} shadow-sm` : theme.textMuted
                }`}
              >
                {id === 'chats' ? `Chats ${chats.length}` : `Docs ${documents.length}`}
              </button>
            );
          })}
        </div>
      </div>

      {sidebarTab === 'chats' ? (
        <div className="flex-1 flex flex-col overflow-hidden">
          <div className="flex items-center justify-between pl-4 pr-2 pt-1 pb-1">
            <span className={sectionLabel}>{searching ? 'Matching messages' : 'Recent'}</span>
            {!searching && (
              <button
                type="button"
                onClick={() => setCreatingFolder((v) => !v)}
                aria-label="New Folder"
                title="New folder"
                className={rowAction}
              >
                <FolderPlus className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {creatingFolder && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!newFolderName.trim()) return;
                createFolder(newFolderName.trim());
                setNewFolderName('');
                setCreatingFolder(false);
              }}
              className="px-2.5 pb-2 flex gap-1.5"
            >
              <input
                autoFocus
                aria-label="Folder name"
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    e.stopPropagation();
                    setCreatingFolder(false);
                  }
                }}
                placeholder="Folder name"
                className={`ds-bare-input flex-1 min-w-0 h-8 rounded-md border px-2.5 text-[13px] ${theme.inputBg} ${theme.border}`}
              />
              <button type="submit" aria-label="Create folder" className={`h-8 w-8 inline-flex items-center justify-center rounded-md ${theme.accent}`}>
                <Check className="w-4 h-4" />
              </button>
            </form>
          )}

          <nav aria-label="Chats" className="flex-1 overflow-y-auto px-2 pb-3 space-y-px">
            {searching ? (
              searchMatches.length === 0 ? (
                <p className={`text-center text-xs py-8 px-4 ${theme.textMuted}`}>No messages contain “{searchQuery}”.</p>
              ) : (
                searchMatches.map((hit) => (
                  <button
                    key={`${hit.chatId}-${hit.branchId}`}
                    type="button"
                    onClick={() => {
                      setActiveChat(hit.chatId);
                      setSearchQuery('');
                      onNavigate();
                    }}
                    className={`w-full text-left px-2.5 py-2 rounded-md ${theme.hoverBg}`}
                  >
                    <div className="font-medium truncate text-[13px]">{hit.chatName}</div>
                    <div className={`text-xs mt-0.5 line-clamp-2 ${theme.textMuted}`}>{hit.snippet}</div>
                  </button>
                ))
              )
            ) : (
              <>
                {folders.map((folder) => {
                  const folderChats = chats.filter((c) => c.folderId === folder.id);
                  if (renaming === folder.id) {
                    return (
                      <div key={folder.id} className="flex px-1 py-0.5">
                        <InlineRename label="Folder name" value={folder.name} onSave={(v) => renameFolder(folder.id, v)} onDone={() => setRenaming(null)} />
                      </div>
                    );
                  }
                  return (
                    <div key={folder.id} className="pb-1">
                      <div className={`group flex items-center rounded-md ${theme.hoverBg}`}>
                        <button
                          type="button"
                          aria-expanded={!folder.collapsed}
                          onClick={() => toggleFolderCollapsed(folder.id)}
                          onDoubleClick={() => setRenaming(folder.id)}
                          className="flex-1 min-w-0 flex items-center gap-1.5 pl-1.5 pr-1 py-[7px] text-[13px]"
                        >
                          {folder.collapsed ? (
                            <ChevronRight className={`w-3.5 h-3.5 shrink-0 ${theme.textMuted}`} />
                          ) : (
                            <ChevronDown className={`w-3.5 h-3.5 shrink-0 ${theme.textMuted}`} />
                          )}
                          <Folder className={`w-3.5 h-3.5 shrink-0 ${theme.textMuted}`} />
                          <span className="truncate font-medium">{folder.name}</span>
                          <span className={`text-[11px] ${theme.textMuted}`}>{folderChats.length}</span>
                        </button>
                        <div className="hidden group-hover:flex group-focus-within:flex items-center gap-0.5 pr-1">
                          <button type="button" onClick={() => setRenaming(folder.id)} aria-label={`Rename folder ${folder.name}`} title="Rename" className={rowAction}>
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <ConfirmButton
                            label={`Delete folder ${folder.name}`}
                            onConfirm={() => deleteFolder(folder.id)}
                            className={`${rowAction} hover:text-rose-500`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </ConfirmButton>
                        </div>
                      </div>
                      {!folder.collapsed && (
                        <div className="pl-3 space-y-px">
                          {folderChats.length === 0 ? (
                            <p className={`pl-2.5 py-1 text-xs ${theme.textMuted}`}>Empty. Move a chat here from its folder menu.</p>
                          ) : (
                            folderChats.map(renderChatRow)
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
                {unfiledChats.map(renderChatRow)}
              </>
            )}
          </nav>
        </div>
      ) : (
        <div className="flex-1 flex flex-col overflow-hidden">
          <div className="px-2.5 pb-2">
            <button
              type="button"
              onClick={() => void attachFiles()}
              className={`w-full h-9 rounded-md border border-dashed inline-flex items-center justify-center gap-2 text-[13px] font-medium transition-colors ${theme.border} ${theme.hoverBg} ${theme.accentHoverBorder}`}
            >
              <FileUp className={`w-4 h-4 ${theme.accentText}`} />
              Add files
            </button>
          </div>
          <div className="px-2.5 pb-2 grid grid-cols-2 gap-1.5">
            <button type="button" onClick={() => setFilesView('find')} title="Find in files (Ctrl+Shift+F)" className={`h-8 inline-flex items-center justify-center gap-1.5 rounded-md border text-[13px] ${theme.border} ${theme.hoverBg}`}>
              <Search className="w-3.5 h-3.5" />
              Find
            </button>
            <button type="button" onClick={() => setFilesView('compare')} title="Compare two files" className={`h-8 inline-flex items-center justify-center gap-1.5 rounded-md border text-[13px] ${theme.border} ${theme.hoverBg}`}>
              <Columns2 className="w-3.5 h-3.5" />
              Compare
            </button>
          </div>
          {Object.values(indexJobs).filter(isOpenJob).map((job) => (
            <IndexJobRow key={job.filePath} job={job} />
          ))}
          <div className="flex items-center justify-between pl-4 pr-3 pb-1">
            <span className={sectionLabel}>In your library</span>
            {documents.length > 0 && <span className={`text-[11px] ${theme.textMuted}`}>Tick to use in this chat</span>}
          </div>

          <div className="flex-1 overflow-y-auto px-2 pb-3 space-y-px">
            {documents.length === 0 ? (
              <p className={`text-xs py-4 px-3 leading-relaxed ${theme.textMuted}`}>
                Add PDFs, notes, spreadsheets saved as CSV, or code. They are read and indexed on this computer, and you can drop files anywhere in the window.
              </p>
            ) : (
              documents.map((doc) => {
                const attached = activeAttached.includes(doc.path);
                return (
                  <div key={doc.path} className={`group flex items-center gap-2 pl-2 pr-1 py-1.5 rounded-md ${theme.hoverBg}`}>
                    <label className="flex-1 min-w-0 flex items-center gap-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={attached}
                        onChange={() => (attached ? detachDocFromChat(activeChatId, doc.path) : attachDocToChat(activeChatId, doc.path))}
                        aria-label={attached ? `Detach ${doc.name} from chat` : `Attach ${doc.name} to chat`}
                        className="w-3.5 h-3.5 shrink-0"
                      />
                      <span className="min-w-0">
                        <span className="block text-[13px] truncate" title={doc.path}>
                          {doc.name}
                        </span>
                        <span className={`block text-[11.5px] ${theme.textMuted}`}>
                          {doc.chunkCount} section{doc.chunkCount === 1 ? '' : 's'}
                          {attached && <span className={theme.accentText}> · in this chat</span>}
                        </span>
                        {Boolean(doc.partialPages?.length) && (
                          <span className={`block text-[11.5px] ${theme.textMuted}`}>Little or no text on {pageList(doc.partialPages!)}</span>
                        )}
                      </span>
                    </label>
                    {!doc.revisionId && (
                      <button type="button" onClick={() => void attachFiles()} title="Read by an older version. Choose the file again to use it." className={`shrink-0 text-xs font-medium hover:underline ${theme.accentText}`}>
                        Add again
                      </button>
                    )}
                    <span className="opacity-0 group-hover:opacity-100 focus-within:opacity-100">
                      <button
                        type="button"
                        aria-label={`Delete document ${doc.name}`}
                        title="Remove from DocuSage"
                        onClick={() => setRemoveFilePath(doc.path)}
                        className={`${rowAction} hover:text-rose-500`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </span>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      <div className={`p-2 border-t space-y-1 shrink-0 ${theme.border}`}>
        {updateAvailable && (
          <button
            type="button"
            onClick={openUpdatePopup}
            className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md text-[13px] border ${theme.accentSoft}`}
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
              onNavigate();
            }}
            aria-label="Settings"
            className={`flex-1 flex items-center gap-2 px-2.5 py-1.5 rounded-md text-[13px] ${theme.hoverBg}`}
          >
            <Settings className={`w-4 h-4 ${theme.textMuted}`} />
            Settings
          </button>
          <button
            type="button"
            onClick={() => setShortcutsOpen(true)}
            aria-label="Keyboard shortcuts"
            title="Keyboard shortcuts (Ctrl+/)"
            className={`p-2 rounded-md ${theme.textMuted} ${theme.hoverBg}`}
          >
            <Keyboard className="w-4 h-4" />
          </button>
        </div>
      </div>
    </aside>
  );
};
