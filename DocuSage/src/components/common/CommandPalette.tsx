import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpenText,
  Columns2,
  Cpu,
  FileUp,
  KeyRound,
  Keyboard,
  Laptop,
  Maximize2,
  MessageSquare,
  Minimize2,
  Palette,
  Plus,
  Search,
  SearchCheck,
  Sparkles,
} from 'lucide-react';
import { APPEARANCE_OPTIONS } from '../../lib/themes';
import { useAttachFiles } from '../../hooks/useAttachFiles';
import { useChatStore } from '../../stores/useChatStore';
import { useProviderStore } from '../../stores/useProviderStore';
import { useUiStore } from '../../stores/useUiStore';
import { Dialog, useTheme } from './ui';

type PaletteAction = {
  id: string;
  group: string;
  label: string;
  hint?: string;
  icon: React.ComponentType<{ className?: string }>;
  run: () => void;
};

const GROUP_ORDER = ['Actions', 'Chats', 'Models', 'Settings', 'Themes'];

export const CommandPalette: React.FC = () => {
  const theme = useTheme();
  const open = useUiStore((s) => s.commandPaletteOpen);
  const setOpen = useUiStore((s) => s.setCommandPaletteOpen);
  const setTheme = useUiStore((s) => s.setTheme);
  const windowMode = useUiStore((s) => s.windowMode);
  const toggleWindowMode = useUiStore((s) => s.toggleWindowMode);
  const openSettings = useUiStore((s) => s.openSettings);
  const setCompareOpen = useUiStore((s) => s.setCompareOpen);
  const setSourcesOpen = useUiStore((s) => s.setRagDebugOpen);
  const setShortcutsOpen = useUiStore((s) => s.setShortcutsOpen);
  const setFilesView = useUiStore((s) => s.setFilesView);

  const chats = useChatStore((s) => s.chats);
  const createChat = useChatStore((s) => s.createChat);
  const setActiveChat = useChatStore((s) => s.setActiveChat);
  const providers = useProviderStore((s) => s.providers);
  const setActiveProvider = useProviderStore((s) => s.setActiveProvider);
  const attachFiles = useAttachFiles();

  const [query, setQuery] = useState('');
  const [selectedIdx, setSelectedIdx] = useState(0);
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setSelectedIdx(0);
    }
  }, [open]);

  const actions = useMemo<PaletteAction[]>(() => {
    const list: PaletteAction[] = [
      { id: 'new-chat', group: 'Actions', label: 'New chat', hint: 'Ctrl+N', icon: Plus, run: () => createChat() },
      { id: 'attach', group: 'Actions', label: 'Add files to this chat', icon: FileUp, run: () => void attachFiles() },
      { id: 'sources', group: 'Actions', label: 'Show sources', icon: BookOpenText, run: () => setSourcesOpen(true) },
      { id: 'find', group: 'Actions', label: 'Find in files', hint: 'Ctrl+Shift+F', icon: SearchCheck, run: () => setFilesView('find') },
      { id: 'compare-files', group: 'Actions', label: 'Compare two files', icon: Columns2, run: () => setFilesView('compare') },
      { id: 'compare', group: 'Actions', label: 'Compare models on one question', icon: Columns2, run: () => setCompareOpen(true) },
      {
        id: 'toggle-mode',
        group: 'Actions',
        label: windowMode === 'spotlight' ? 'Open the full window' : 'Switch to the small Spotlight window',
        icon: windowMode === 'spotlight' ? Maximize2 : Minimize2,
        run: () => void toggleWindowMode(),
      },
      { id: 'offline-local', group: 'Models', label: 'Use the offline model on this computer', icon: Laptop, run: () => void setActiveProvider('local') },
      { id: 'settings-local', group: 'Settings', label: 'Offline models', icon: Cpu, run: () => openSettings('localRuntime') },
      { id: 'settings-providers', group: 'Settings', label: 'Online services and API keys', icon: KeyRound, run: () => openSettings('providers') },
      { id: 'shortcuts', group: 'Settings', label: 'Keyboard shortcuts', hint: 'Ctrl+/', icon: Keyboard, run: () => setShortcutsOpen(true) },
    ];

    for (const p of providers.filter((x) => x.enabled && x.id !== 'local')) {
      list.push({
        id: `provider-${p.id}`,
        group: 'Models',
        label: `Use ${p.name}`,
        hint: p.model ?? undefined,
        icon: Sparkles,
        run: () => void setActiveProvider(p.id),
      });
    }
    for (const opt of APPEARANCE_OPTIONS) {
      list.push({ id: `theme-${opt.key}`, group: 'Themes', label: `${opt.label} theme`, icon: Palette, run: () => setTheme(opt.key) });
    }
    for (const c of chats.slice(0, 12)) {
      list.push({
        id: `chat-${c.id}`,
        group: 'Chats',
        label: c.name,
        hint: c.attachedDocPaths.length > 0 ? `${c.attachedDocPaths.length} file${c.attachedDocPaths.length === 1 ? '' : 's'}` : undefined,
        icon: MessageSquare,
        run: () => setActiveChat(c.id),
      });
    }

    const q = query.trim().toLowerCase();
    const filtered = q
      ? list.filter((a) => a.label.toLowerCase().includes(q) || a.group.toLowerCase().includes(q) || (a.hint?.toLowerCase().includes(q) ?? false))
      : list;
    return filtered.sort((a, b) => GROUP_ORDER.indexOf(a.group) - GROUP_ORDER.indexOf(b.group));
  }, [attachFiles, chats, createChat, openSettings, providers, query, setActiveChat, setActiveProvider, setCompareOpen, setFilesView, setShortcutsOpen, setSourcesOpen, setTheme, toggleWindowMode, windowMode]);

  useEffect(() => {
    listRef.current?.querySelector(`[data-idx="${selectedIdx}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [selectedIdx]);

  if (!open) return null;

  const execute = (action: PaletteAction | undefined) => {
    if (!action) return;
    setOpen(false);
    action.run();
  };

  return (
    <Dialog label="Command Palette" onClose={() => setOpen(false)} position="top" className="max-w-lg">
      <div className={`flex items-center gap-2.5 px-4 h-12 border-b ${theme.border}`}>
        <Search className={`w-4 h-4 shrink-0 ${theme.textMuted}`} />
        <input
          autoFocus
          role="combobox"
          aria-expanded="true"
          aria-controls="ds-palette-list"
          aria-activedescendant={actions[selectedIdx] ? `ds-cmd-${actions[selectedIdx].id}` : undefined}
          aria-label="Search commands"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setSelectedIdx(0);
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setSelectedIdx((i) => Math.min(i + 1, Math.max(0, actions.length - 1)));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setSelectedIdx((i) => Math.max(0, i - 1));
            } else if (e.key === 'Enter') {
              e.preventDefault();
              execute(actions[selectedIdx]);
            }
          }}
          placeholder="Search commands, chats, models and themes"
          className="ds-bare-input flex-1 bg-transparent text-[14px]"
        />
        <kbd className="ds-kbd">Esc</kbd>
      </div>

      <div ref={listRef} id="ds-palette-list" role="listbox" aria-label="Commands" className="max-h-[min(360px,55vh)] overflow-y-auto p-1.5">
        {actions.length === 0 ? (
          <div className={`py-8 text-center text-[13px] ${theme.textMuted}`}>Nothing matches “{query}”.</div>
        ) : (
          actions.map((item, idx) => {
            const Icon = item.icon;
            const newGroup = idx === 0 || actions[idx - 1].group !== item.group;
            return (
              <React.Fragment key={item.id}>
                {newGroup && <div className={`px-2.5 pt-2.5 pb-1 text-xs font-medium ${theme.textMuted}`}>{item.group}</div>}
                <div
                  id={`ds-cmd-${item.id}`}
                  role="option"
                  aria-selected={idx === selectedIdx}
                  data-idx={idx}
                  onClick={() => execute(item)}
                  onMouseMove={() => idx !== selectedIdx && setSelectedIdx(idx)}
                  className={`flex items-center justify-between gap-3 px-2.5 h-9 rounded-md text-[13px] cursor-pointer ${
                    idx === selectedIdx ? theme.subtleBg : ''
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon className={`w-4 h-4 shrink-0 ${idx === selectedIdx ? theme.accentText : theme.textMuted}`} />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.hint && <span className={`text-xs shrink-0 truncate max-w-[40%] ${theme.textMuted}`}>{item.hint}</span>}
                </div>
              </React.Fragment>
            );
          })
        )}
      </div>
    </Dialog>
  );
};
