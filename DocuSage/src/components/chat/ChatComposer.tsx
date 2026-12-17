import React, { useEffect, useLayoutEffect, useRef } from 'react';
import { open } from '@tauri-apps/plugin-dialog';
import { ArrowUp, ClipboardPaste, FileText, Loader2, Paperclip, X } from 'lucide-react';
import * as api from '../../lib/api';
import { THEMES } from '../../lib/themes';
import { useChatStore } from '../../stores/useChatStore';
import { useDocumentStore } from '../../stores/useDocumentStore';
import { useUiStore } from '../../stores/useUiStore';
import { StopButton } from './StopButton';

type Props = {
  compact?: boolean;
  focusSignal?: number;
};

export const ChatComposer: React.FC<Props> = ({ compact = false, focusSignal = 0 }) => {
  const theme = useUiStore((s) => THEMES[s.theme]);
  const pushToast = useUiStore((s) => s.pushToast);

  const activeChat = useChatStore((s) => s.getActiveChat());
  const draft = useChatStore((s) => s.drafts[activeChat.id] ?? '');
  const setDraft = useChatStore((s) => s.setDraft);
  const sendMessage = useChatStore((s) => s.sendMessage);
  const stopActiveChatStream = useChatStore((s) => s.stopActiveChatStream);
  const isStreaming = useChatStore((s) => s.isChatStreaming(activeChat.id));
  const attachDocToChat = useChatStore((s) => s.attachDocToChat);
  const detachDocFromChat = useChatStore((s) => s.detachDocFromChat);
  const appendQuoteToActiveDraft = useChatStore((s) => s.appendQuoteToActiveDraft);

  const allowedExtensions = useDocumentStore((s) => s.allowedExtensions);
  const ingestFile = useDocumentStore((s) => s.ingestFile);
  const ingestingCount = useDocumentStore((s) => Object.keys(s.ingestingPaths).length);

  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, [focusSignal, activeChat.id]);

  const handleSend = () => {
    if (!draft.trim() || isStreaming) return;
    void sendMessage(draft);
  };

  const handleAttachFile = async () => {
    await api.setAssistantFocusGuard({ dialogOpen: true });
    try {
      const selected = await open({
        multiple: true,
        filters: [
          {
            name: 'Supported Documents & Code',
            extensions: allowedExtensions,
          },
        ],
      });
      if (!selected) return;
      const paths = Array.isArray(selected) ? selected : [selected];
      for (const p of paths) {
        const doc = await ingestFile(p);
        if (doc) {
          attachDocToChat(activeChat.id, doc.path);
        }
      }
    } catch (err) {
      pushToast('error', `File picker failed: ${String(err)}`);
    } finally {
      await api.setAssistantFocusGuard({ dialogOpen: false });
    }
  };

  const handleClipboardQuote = async () => {
    try {
      const text = await api.readClipboardText();
      if (!text.trim()) {
        pushToast('info', 'Clipboard is empty.');
        return;
      }
      appendQuoteToActiveDraft(text);
      inputRef.current?.focus();
    } catch (err) {
      pushToast('error', `Clipboard read failed: ${String(err)}`);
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

  return (
    <div className={compact ? 'px-2.5 pb-2.5 pt-1' : 'px-4 sm:px-6 pb-4 pt-2'}>
      <div className={compact ? '' : 'mx-auto w-full max-w-3xl'}>
        <div
          className={`rounded-2xl border shadow-sm transition-shadow focus-within:shadow-md ${theme.border} ${theme.inputBg} ${
            compact ? 'p-1.5' : 'p-2'
          }`}
        >
          {/* Attached documents (Smart Context turns on whenever one is attached) */}
          {activeChat.attachedDocPaths.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 px-1 pt-0.5 pb-1.5">
              {activeChat.attachedDocPaths.map((docPath) => {
                const name = docPath.split(/[\\/]/).pop() ?? docPath;
                return (
                  <span
                    key={docPath}
                    className={`inline-flex items-center gap-1.5 max-w-[220px] pl-2 pr-1 py-1 rounded-lg text-[11.5px] border ${theme.accentSoft}`}
                    title={docPath}
                  >
                    <FileText className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate font-medium">{name}</span>
                    <button
                      type="button"
                      onClick={() => detachDocFromChat(activeChat.id, docPath)}
                      aria-label={`Detach ${name}`}
                      className={`p-0.5 rounded ${theme.hoverBg}`}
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
              activeChat.attachedDocPaths.length > 0 ? 'Ask about your attached documents…' : 'Message DocuSage…'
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
                aria-label="Attach document"
                title="Attach & index a document (PDF, MD, TXT, code, config…)"
                className={`inline-flex items-center gap-1.5 h-8 px-2 rounded-lg text-xs font-medium transition-colors disabled:opacity-60 ${theme.hoverBg} ${theme.textMuted}`}
              >
                {ingestingCount > 0 ? <Loader2 className="w-4 h-4 animate-spin" /> : <Paperclip className="w-4 h-4" />}
                {!compact && <span>{ingestingCount > 0 ? 'Indexing…' : 'Attach'}</span>}
              </button>
              <button
                type="button"
                onClick={handleClipboardQuote}
                aria-label="Quote clipboard"
                title="Quote clipboard (Ctrl+Shift+V)"
                className={`inline-flex items-center gap-1.5 h-8 px-2 rounded-lg text-xs font-medium transition-colors ${theme.hoverBg} ${theme.textMuted}`}
              >
                <ClipboardPaste className="w-4 h-4" />
                {!compact && <span>Quote</span>}
              </button>
            </div>

            <div className="flex items-center gap-2.5">
              {!compact && (
                <span className={`hidden md:inline text-[11px] ${theme.textMuted} opacity-80`}>
                  <span className="ds-kbd">Enter</span> send · <span className="ds-kbd">Shift Enter</span> new line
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
                  className={`inline-flex items-center justify-center w-8 h-8 rounded-full transition-all disabled:opacity-35 disabled:cursor-not-allowed ${theme.accent}`}
                >
                  <ArrowUp className="w-4 h-4" strokeWidth={2.5} />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
