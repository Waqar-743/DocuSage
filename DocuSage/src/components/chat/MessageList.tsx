import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowDown, FileText, FileUp, KeyRound, Download } from 'lucide-react';
import { useAnswerRoute } from '../../hooks/useAnswerRoute';
import { useChatStore } from '../../stores/useChatStore';
import { useDocumentStore } from '../../stores/useDocumentStore';
import { useUiStore } from '../../stores/useUiStore';
import type { ChatMessageItem } from '../../types';
import { useTheme } from '../common/ui';
import { MessageBubble } from './MessageBubble';

type Props = {
  messages: ChatMessageItem[];
  attachedCount: number;
  compact?: boolean;
  onBranch?: (messageId: string) => void;
  onQuickPrompt?: (text: string) => void;
  onAttachDocument?: () => void;
};

const DOC_PROMPTS = [
  'Summarize the attached files in five bullet points, quoting the source for each',
  'List every date, deadline and number mentioned',
  'What risks, caveats or open questions do these files mention?',
];

/** Pixels from the bottom within which we keep following new tokens. */
const STICK_THRESHOLD = 96;

export const MessageList: React.FC<Props> = ({
  messages,
  attachedCount,
  compact = false,
  onBranch,
  onQuickPrompt,
  onAttachDocument,
}) => {
  const theme = useTheme();
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const stickRef = useRef(true);
  const [showJump, setShowJump] = useState(false);

  // Stable callback so memoized bubbles don't re-render on every parent render.
  const onBranchRef = useRef(onBranch);
  onBranchRef.current = onBranch;
  const stableBranch = useCallback((id: string) => onBranchRef.current?.(id), []);

  const retry = useCallback((botId: string) => {
    const chat = useChatStore.getState();
    const list = chat.getActiveBranch().messages;
    const at = list.findIndex((m) => m.id === botId);
    const question = list.slice(0, at).reverse().find((m) => m.sender === 'user');
    if (question) chat.setDraft(chat.activeChatId, question.text);
    document.querySelector<HTMLTextAreaElement>('textarea[aria-label="Message"]')?.focus();
  }, []);

  const lastText = messages[messages.length - 1]?.text;
  const firstId = messages[0]?.id;

  // Switching conversations always starts at the latest message.
  useLayoutEffect(() => {
    stickRef.current = true;
  }, [firstId]);

  // Follow streaming output only while the reader is at the bottom: scrolling
  // up to re-read never gets yanked back down. Instant scroll per frame is far
  // cheaper than a smooth-scroll animation restarted on every token.
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el || !stickRef.current) return;
    el.scrollTop = el.scrollHeight;
  }, [messages.length, lastText]);

  useEffect(() => {
    // A new message from the user always brings the view down.
    if (messages[messages.length - 1]?.sender === 'user') stickRef.current = true;
  }, [messages]);

  const onScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < STICK_THRESHOLD;
    stickRef.current = atBottom;
    if (atBottom === showJump) setShowJump(!atBottom);
  };

  const jumpToLatest = () => {
    const el = scrollRef.current;
    if (!el) return;
    stickRef.current = true;
    setShowJump(false);
    el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  };

  if (messages.length === 0) {
    return (
      <EmptyState compact={compact} attachedCount={attachedCount} onQuickPrompt={onQuickPrompt} onAttachDocument={onAttachDocument} />
    );
  }

  return (
    <div className="relative flex-1 min-h-0 flex flex-col">
      <div ref={scrollRef} onScroll={onScroll} className="flex-1 overflow-y-auto">
        <div className={`mx-auto w-full ${compact ? 'px-3 py-3 space-y-4' : 'max-w-3xl px-6 py-6 space-y-6'}`}>
          {messages.map((msg) => (
            <MessageBubble
              key={msg.id}
              message={msg}
              compact={compact}
              onBranch={onBranch ? stableBranch : undefined}
              onRetry={retry}
            />
          ))}
        </div>
      </div>
      {showJump && (
        <button
          type="button"
          onClick={jumpToLatest}
          aria-label="Jump to latest message"
          className={`ds-pop-in absolute bottom-3 left-1/2 -translate-x-1/2 inline-flex items-center gap-1.5 h-8 px-3 rounded-full border shadow-lg text-xs font-medium ${theme.surfaceElevated} ${theme.border}`}
        >
          <ArrowDown className="w-3.5 h-3.5" />
          Latest
        </button>
      )}
    </div>
  );
};

/**
 * First screen of a chat. It always offers the next useful step: set up a
 * model, add files, pick files from the library, or ask about attached files.
 */
const EmptyState: React.FC<{
  compact: boolean;
  attachedCount: number;
  onQuickPrompt?: (text: string) => void;
  onAttachDocument?: () => void;
}> = ({ compact, attachedCount, onQuickPrompt, onAttachDocument }) => {
  const theme = useTheme();
  const openSettings = useUiStore((s) => s.openSettings);
  const route = useAnswerRoute();
  const documents = useDocumentStore((s) => s.documents);
  const chatId = useChatStore((s) => s.activeChatId);
  const attachDocToChat = useChatStore((s) => s.attachDocToChat);

  const card = `rounded-lg border ${theme.border} ${theme.surfaceBg}`;
  const row = `w-full text-left flex items-center gap-3 px-3.5 py-2.5 text-[13px] transition-colors ${theme.hoverBg}`;

  let title: string;
  let body: React.ReactNode;
  if (attachedCount > 0) {
    title = `Ask about ${attachedCount === 1 ? 'your file' : `your ${attachedCount} files`}`;
    body = (
      <ul className={`${card} ds-divide`}>
        {DOC_PROMPTS.map((text) => (
          <li key={text} className={theme.border}>
            <button type="button" onClick={() => onQuickPrompt?.(text)} className={row}>
              <span className="flex-1">{text}</span>
            </button>
          </li>
        ))}
      </ul>
    );
  } else if (documents.length > 0) {
    title = 'Which files should this chat use?';
    body = (
      <>
        <ul className={`${card} ds-divide`}>
          {documents.slice(0, compact ? 3 : 5).map((doc) => (
            <li key={doc.path} className={theme.border}>
              <button type="button" onClick={() => attachDocToChat(chatId, doc.path)} className={row} title={doc.path}>
                <FileText className={`w-4 h-4 shrink-0 ${theme.accentText}`} />
                <span className="flex-1 truncate">{doc.name}</span>
                <span className={`text-xs shrink-0 ${theme.accentText}`}>Use in this chat</span>
              </button>
            </li>
          ))}
        </ul>
        <button type="button" onClick={onAttachDocument} className={`mt-2 text-[13px] hover:underline ${theme.textMuted}`}>
          Or add other files
        </button>
      </>
    );
  } else {
    title = 'Ask questions about your own files';
    body = (
      <button
        type="button"
        onClick={onAttachDocument}
        className={`w-full flex flex-col items-center gap-1.5 rounded-lg border border-dashed ${compact ? 'py-5' : 'py-8'} transition-colors ${theme.border} ${theme.hoverBg} ${theme.accentHoverBorder}`}
      >
        <FileUp className={`w-5 h-5 ${theme.accentText}`} />
        <span className="text-[13.5px] font-medium">Choose files</span>
        <span className={`text-xs ${theme.textMuted}`}>or drop them anywhere in this window. PDF, Markdown, text, code</span>
      </button>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto flex flex-col">
      <div className={`m-auto w-full ${compact ? 'max-w-sm px-4 py-5' : 'max-w-lg px-6 py-10'}`}>
        <h2 className={`${compact ? 'text-[16px]' : 'text-[20px]'} font-semibold tracking-tight`}>{title}</h2>
        <p className={`mt-1.5 mb-5 text-[13px] leading-relaxed ${theme.textMuted}`}>
          {attachedCount > 0
            ? 'Answers quote the passages they come from, so you can check them.'
            : 'DocuSage reads your files on this computer and answers with the passages it used. You can also just ask a question.'}
        </p>
        {body}

        {!route.ready && !route.blocked && (
          <div className={`mt-5 ${card} px-3.5 py-3`}>
            <p className="text-[13px] font-medium">No AI model is set up yet</p>
            <p className={`mt-0.5 text-xs leading-relaxed ${theme.textMuted}`}>
              Download a free model that runs offline, or connect a service with your own API key.
            </p>
            <div className="mt-2.5 flex flex-wrap gap-2">
              <button type="button" onClick={() => openSettings('localRuntime')} className={`inline-flex items-center gap-1.5 h-8 px-3 rounded-md text-[13px] font-medium ${theme.accent}`}>
                <Download className="w-3.5 h-3.5" />
                Get an offline model
              </button>
              <button type="button" onClick={() => openSettings('providers')} className={`inline-flex items-center gap-1.5 h-8 px-3 rounded-md border text-[13px] ${theme.border} ${theme.hoverBg}`}>
                <KeyRound className="w-3.5 h-3.5" />
                Use an API key
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
