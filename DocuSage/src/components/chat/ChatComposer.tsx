import React, { useEffect, useLayoutEffect, useRef } from 'react';
import { ArrowUp, ClipboardPaste, Cloud, FileText, Laptop, Loader2, Paperclip, X } from 'lucide-react';
import * as api from '../../lib/api';
import { useAnswerRoute } from '../../hooks/useAnswerRoute';
import { useAttachFiles } from '../../hooks/useAttachFiles';
import { useChatStore } from '../../stores/useChatStore';
import { useDocumentStore } from '../../stores/useDocumentStore';
import { useUiStore } from '../../stores/useUiStore';
import { useTheme } from '../common/ui';
import { StopButton } from './StopButton';

type Props = {
  compact?: boolean;
  focusSignal?: number;
};

export const ChatComposer: React.FC<Props> = ({ compact = false, focusSignal = 0 }) => {
  const theme = useTheme();
  const route = useAnswerRoute();
  const handleAttachFile = useAttachFiles();
  const pushToast = useUiStore((s) => s.pushToast);

  const activeChat = useChatStore((s) => s.getActiveChat());
  const draft = useChatStore((s) => s.drafts[activeChat.id] ?? '');
  const setDraft = useChatStore((s) => s.setDraft);
  const sendMessage = useChatStore((s) => s.sendMessage);
  const stopActiveChatStream = useChatStore((s) => s.stopActiveChatStream);
  const isStreaming = useChatStore((s) => s.isChatStreaming(activeChat.id));
  const detachDocFromChat = useChatStore((s) => s.detachDocFromChat);
  const appendQuoteToActiveDraft = useChatStore((s) => s.appendQuoteToActiveDraft);

  const ingestingCount = useDocumentStore((s) => Object.keys(s.ingestingPaths).length);

  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, [focusSignal, activeChat.id]);

  const handleSend = () => {
    if (!draft.trim() || isStreaming) return;
    void sendMessage(draft);
  };

  const handleClipboardQuote = async () => {
    try {
      const text = await api.readClipboardText();
      if (!text.trim()) {
        pushToast('info', 'The clipboard has no text to quote.');
        return;
      }
      appendQuoteToActiveDraft(text);
      inputRef.current?.focus();
    } catch (err) {
      pushToast('error', `Couldn't read the clipboard: ${String(err)}`);
    }
  };

  // Grow with content up to a comfortable maximum, then scroll.
  useLayoutEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, compact ? 120 : 220)}px`;
  }, [draft, compact]);

  const canSend = draft.trim().length > 0;
  const attachedCount = activeChat.attachedDocPaths.length;
  const routeText = route.blocked
    ? 'Offline-only mode is on. Choose an offline model to ask questions.'
    : route.onDevice
      ? 'Runs on this computer. Nothing is sent online.'
      : attachedCount > 0
        ? `Uses ${route.destination}. You check the question and file text before they are sent.`
        : `Uses ${route.destination}. You check the question before it is sent.`;
  const RouteIcon = route.onDevice || route.blocked ? Laptop : Cloud;

  return (
    <div className={compact ? 'px-2.5 pb-2.5 pt-1' : 'px-4 sm:px-6 pb-4 pt-2'}>
      <div className={compact ? '' : 'mx-auto w-full max-w-3xl'}>
        <div
          className={`ds-focus-within rounded-xl border shadow-sm ${theme.border} ${theme.inputBg} ${
            compact ? 'p-1.5' : 'p-2'
          }`}
        >
          {/* Files this chat answers from */}
          {activeChat.attachedDocPaths.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 px-1 pt-0.5 pb-1.5">
              {activeChat.attachedDocPaths.map((docPath) => {
                const name = docPath.split(/[\\/]/).pop() ?? docPath;
                return (
                  <span
                    key={docPath}
                    className={`inline-flex items-center gap-1.5 max-w-[220px] pl-2 pr-0.5 h-7 rounded-md text-xs border ${theme.border} ${theme.subtleBg}`}
                    title={docPath}
                  >
                    <FileText className={`w-3.5 h-3.5 shrink-0 ${theme.accentText}`} />
                    <span className="truncate font-medium">{name}</span>
                    <button
                      type="button"
                      onClick={() => detachDocFromChat(activeChat.id, docPath)}
                      aria-label={`Detach ${name}`}
                      className={`p-1 rounded ${theme.textMuted} ${theme.hoverBg}`}
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                );
              })}
            </div>
          )}

          <textarea
            ref={inputRef}
            aria-label="Message"
            rows={1}
            value={draft}
            onChange={(e) => setDraft(activeChat.id, e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                handleSend();
              }
            }}
            placeholder={
              attachedCount > 0 ? `Ask about ${attachedCount === 1 ? 'the attached file' : 'the attached files'}` : 'Ask anything, or attach files first'
            }
            className={`composer-input block w-full resize-none bg-transparent border-0 outline-none focus:outline-none focus:ring-0 leading-relaxed px-2 ${
              compact ? 'text-[13.5px] py-1 min-h-[30px]' : 'text-[14.5px] py-1.5 min-h-[44px]'
            }`}
          />

          <div className="flex items-center justify-between gap-2 pt-1">
            <div className="flex items-center gap-0.5">
              <button
                type="button"
                onClick={handleAttachFile}
                disabled={ingestingCount > 0}
                aria-label="Attach files"
                title="Add files to this chat"
                className={`inline-flex items-center gap-1.5 h-8 px-2 rounded-md text-[13px] transition-colors disabled:opacity-60 ${theme.hoverBg} ${theme.textMuted}`}
              >
                {ingestingCount > 0 ? <Loader2 className="w-4 h-4 animate-spin" /> : <Paperclip className="w-4 h-4" />}
                {!compact && <span>{ingestingCount > 0 ? 'Reading files' : 'Attach'}</span>}
              </button>
              <button
                type="button"
                onClick={handleClipboardQuote}
                aria-label="Quote clipboard"
                title="Paste the clipboard as a quote (Ctrl+Shift+V)"
                className={`inline-flex items-center gap-1.5 h-8 px-2 rounded-md text-[13px] transition-colors ${theme.hoverBg} ${theme.textMuted}`}
              >
                <ClipboardPaste className="w-4 h-4" />
                {!compact && <span>Quote</span>}
              </button>
            </div>

            <div className="flex items-center gap-2.5">
              {!compact && (
                <span className={`hidden md:inline text-xs ${theme.textMuted}`}>
                  <span className="ds-kbd">Shift Enter</span> new line
                </span>
              )}
              {isStreaming ? (
                <StopButton onStop={() => void stopActiveChatStream()} />
              ) : (
                <button
                  type="button"
                  onClick={handleSend}
                  disabled={!canSend}
                  aria-label="Send message"
                  title="Send (Enter)"
                  className={`inline-flex items-center justify-center w-8 h-8 rounded-lg transition-colors disabled:opacity-35 disabled:cursor-not-allowed ${theme.accent}`}
                >
                  <ArrowUp className="w-4 h-4" strokeWidth={2.5} />
                </button>
              )}
            </div>
          </div>
        </div>
        <p
          className={`flex items-center gap-1.5 mt-1.5 px-1 text-[11.5px] ${compact ? 'truncate' : ''} ${
            route.onDevice && !route.blocked ? theme.textMuted : theme.isDark ? 'text-amber-400' : 'text-amber-700'
          }`}
          title={routeText}
        >
          <RouteIcon className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">{routeText}</span>
        </p>
      </div>
    </div>
  );
};
