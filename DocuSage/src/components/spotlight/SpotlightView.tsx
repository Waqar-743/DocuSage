import React from 'react';
import { Command, FileUp, Maximize2, Pin, PinOff, Plus, Settings, Trash2, X } from 'lucide-react';
import * as api from '../../lib/api';
import docusageLogo from '../../assets/docusage-logo.png';
import { useAttachFiles } from '../../hooks/useAttachFiles';
import { useChatStore } from '../../stores/useChatStore';
import { useUiStore } from '../../stores/useUiStore';
import { ChatComposer } from '../chat/ChatComposer';
import { MessageList } from '../chat/MessageList';
import { BranchSelector } from '../common/BranchSelector';
import { LocalSetupBanner } from '../common/LocalSetupBanner';
import { ModelSelector } from '../common/ModelSelector';
import { ConfirmButton, IconButton, useTheme } from '../common/ui';

/** The small always-at-hand window opened with Alt+Space. */
export const SpotlightView: React.FC<{
  focusSignal: number;
  onFocusComposer?: () => void;
}> = ({ focusSignal, onFocusComposer }) => {
  const theme = useTheme();
  const isPinned = useUiStore((s) => s.isPinned);
  const setPinned = useUiStore((s) => s.setPinned);
  const toggleWindowMode = useUiStore((s) => s.toggleWindowMode);
  const openSettings = useUiStore((s) => s.openSettings);
  const setCommandPaletteOpen = useUiStore((s) => s.setCommandPaletteOpen);
  const isDraggingFiles = useUiStore((s) => s.isDraggingFiles);

  const activeChat = useChatStore((s) => s.getActiveChat());
  const activeBranch = useChatStore((s) => s.getActiveBranch(activeChat));
  const createChat = useChatStore((s) => s.createChat);
  const deleteChat = useChatStore((s) => s.deleteChat);
  const branchFromMessage = useChatStore((s) => s.branchFromMessage);
  const sendMessage = useChatStore((s) => s.sendMessage);
  const attachFiles = useAttachFiles();

  const icon = 'w-[15px] h-[15px]';
  return (
    <div className={`relative h-full w-full flex flex-col overflow-hidden rounded-xl border shadow-2xl ${theme.appBg} ${theme.border}`}>
      <header
        onMouseDown={api.handleWindowDragMouseDown}
        className={`h-11 shrink-0 flex items-center justify-between gap-2 px-2 border-b select-none ${theme.border}`}
      >
        <div className="flex items-center gap-1.5 min-w-0 flex-1">
          <img src={docusageLogo} alt="" className="w-5 h-5 rounded object-contain shrink-0 ml-1" />
          <ModelSelector compact />
        </div>

        <div className="flex items-center shrink-0">
          <IconButton onClick={() => createChat()} label="New Chat" title="New chat (Ctrl+N)">
            <Plus className={icon} />
          </IconButton>
          {activeBranch.messages.length > 0 && (
            <ConfirmButton
              label="Delete conversation"
              onConfirm={() => deleteChat(activeChat.id)}
              className={`inline-flex items-center justify-center h-8 min-w-8 rounded-md hover:text-rose-500 ${theme.hoverBg} ${theme.textMuted}`}
            >
              <Trash2 className={icon} />
            </ConfirmButton>
          )}
          <IconButton onClick={() => setCommandPaletteOpen(true)} label="Command Palette" title="Commands (Ctrl+K)">
            <Command className={icon} />
          </IconButton>
          <IconButton
            onClick={() => void setPinned(!isPinned)}
            active={isPinned}
            aria-pressed={isPinned}
            label={isPinned ? 'Unpin Spotlight' : 'Pin Spotlight'}
            title={isPinned ? 'Pinned: stays open when you click elsewhere' : 'Keep open when you click elsewhere'}
          >
            {isPinned ? <Pin className={icon} /> : <PinOff className={icon} />}
          </IconButton>
          <IconButton onClick={() => void toggleWindowMode()} label="Expand to Dashboard" title="Open the full window">
            <Maximize2 className={icon} />
          </IconButton>
          <IconButton onClick={() => openSettings()} label="Settings">
            <Settings className={icon} />
          </IconButton>
          <IconButton onClick={() => void api.hideAssistantWindow()} label="Hide Spotlight" title="Hide (Esc)">
            <X className={icon} />
          </IconButton>
        </div>
      </header>

      <LocalSetupBanner compact onFocusComposer={onFocusComposer} />
      <BranchSelector />

      <MessageList
        messages={activeBranch.messages}
        attachedCount={activeChat.attachedDocPaths.length}
        compact
        onBranch={(msgId) => branchFromMessage(activeChat.id, msgId)}
        onQuickPrompt={(text) => void sendMessage(text)}
        onAttachDocument={() => void attachFiles()}
      />

      <ChatComposer compact focusSignal={focusSignal} />

      {isDraggingFiles && (
        <div
          className={`ds-fade-in absolute inset-2 z-40 rounded-lg border-2 border-dashed flex flex-col items-center justify-center gap-1.5 pointer-events-none ${theme.surfaceElevated} ${theme.accentBorder}`}
        >
          <FileUp className={`w-7 h-7 ${theme.accentText}`} />
          <div className="text-sm font-semibold">Drop to add to this chat</div>
          <div className={`text-xs ${theme.textMuted}`}>Read and indexed on this computer</div>
        </div>
      )}
    </div>
  );
};
