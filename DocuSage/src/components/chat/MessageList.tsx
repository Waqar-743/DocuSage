import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowDown, Cloud, Cpu, FileSearch, FileUp, ListChecks, Lightbulb, ScrollText, Sparkles, TriangleAlert } from 'lucide-react';
import docusageLogo from '../../assets/docusage-logo.png';
import { isMajorCloudKind } from '../../lib/catalog';
import { THEMES } from '../../lib/themes';
import { useProviderStore } from '../../stores/useProviderStore';
import { useUiStore } from '../../stores/useUiStore';
import type { ChatMessageItem } from '../../types';
import { MessageBubble } from './MessageBubble';

type Props = {
  messages: ChatMessageItem[];
  attachedCount: number;
  compact?: boolean;
  onBranch?: (messageId: string) => void;
  onQuickPrompt?: (text: string) => void;
  onAttachDocument?: () => void;
};

const QUICK_PROMPTS_GENERAL = [
  { text: 'Summarize key ideas from my clipboard', icon: ScrollText },
  { text: 'Draft a clear project checklist from my notes', icon: ListChecks },
  { text: 'Explain this topic in simple, practical steps', icon: Lightbulb },
];

const QUICK_PROMPTS_DOCS = [
  { text: 'Summarize the attached document in 5 bullet points with citations', icon: ScrollText },
  { text: 'Extract key dates, metrics, and action items', icon: FileSearch },
  { text: 'What are the main risks or caveats mentioned?', icon: TriangleAlert },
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
  const theme = useUiStore((s) => THEMES[s.theme]);
  const openSettings = useUiStore((s) => s.openSettings);
  const runtimeStatus = useProviderStore((s) => s.runtimeStatus);
  const connectedModel = useProviderStore((s) => s.connectedModel);
  const providers = useProviderStore((s) => s.providers);
  const activeProviderId = useProviderStore((s) => s.activeProviderId);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const stickRef = useRef(true);
  const [showJump, setShowJump] = useState(false);

  // Stable callback so memoized bubbles don't re-render on every parent render.
  const onBranchRef = useRef(onBranch);
  onBranchRef.current = onBranch;
  const stableBranch = useCallback((id: string) => onBranchRef.current?.(id), []);

  const activeProvider = providers.find((p) => p.id === activeProviderId);
  const hasReadyLocal = Boolean(runtimeStatus.running && (connectedModel || runtimeStatus.loadedModel));
  const hasReadyCloud = Boolean(
    activeProvider &&
      activeProvider.provider !== 'local' &&
      activeProvider.enabled &&
      (activeProvider.apiKeySet || !isMajorCloudKind(activeProvider.provider)),
  );
  const hasCloudKey = providers.some((p) => p.provider !== 'local' && p.apiKeySet);
  const hasReadyModel = hasReadyLocal || hasReadyCloud || hasCloudKey;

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
    const prompts = attachedCount > 0 ? QUICK_PROMPTS_DOCS : QUICK_PROMPTS_GENERAL;
    return (
      <div className="flex-1 overflow-y-auto flex flex-col">
      <div className={`m-auto w-full flex flex-col items-center text-center ${compact ? 'px-4 py-5' : 'px-5 py-8'}`}>
        <div className="relative mb-4">
          <div className={`absolute inset-0 blur-2xl opacity-30 rounded-full ${theme.accentBg}`} />
          <img
            src={docusageLogo}
            alt="DocuSage"
            className={`relative ${compact ? 'w-11 h-11' : 'w-14 h-14'} rounded-2xl object-contain`}
          />
        </div>
        <h2 className={`${compact ? 'text-[17px]' : 'text-[22px]'} font-semibold tracking-tight`}>
          {attachedCount > 0
            ? `${attachedCount} document${attachedCount === 1 ? '' : 's'} ready for Q&A`
            : 'Ask anything — offline or online'}
        </h2>
        <p className={`${compact ? 'text-xs' : 'text-[13.5px]'} mt-1.5 max-w-md leading-relaxed ${theme.textMuted}`}>
          {attachedCount > 0
            ? 'Ask a question below to search your attached files privately with exact citations.'
            : 'Drop any PDF, Markdown, or code file here, or choose an offline or cloud model to start.'}
        </p>

        {/* Model setup cards only until a model is ready */}
        {!compact && !hasReadyModel && (
          <div className="mt-6 grid grid-cols-1 sm:grid-cols-3 gap-2.5 w-full max-w-2xl">
            {[
              {
                icon: Cpu,
                title: 'Offline models',
                body: 'Free 1-click models from 229 MB. Private, no internet.',
                onClick: () => openSettings('localRuntime'),
                highlight: true,
              },
              {
                icon: Cloud,
                title: 'Cloud AI keys',
                body: 'Connect Gemini, ChatGPT or Claude in seconds.',
                onClick: () => openSettings('providers'),
              },
              {
                icon: FileUp,
                title: 'Add document',
                body: 'PDFs, notes or code. Stays on your computer.',
                onClick: () => onAttachDocument?.(),
              },
            ].map((c) => (
              <button
                key={c.title}
                type="button"
                onClick={c.onClick}
                className={`text-left p-3.5 rounded-xl border transition-all hover:-translate-y-px hover:shadow-md ${theme.surfaceBg} ${
                  c.highlight ? theme.accentBorder : theme.border
                } ${theme.accentHoverBorder}`}
              >
                <div className={`w-8 h-8 rounded-lg flex items-center justify-center mb-2.5 border ${theme.accentSoft}`}>
                  <c.icon className="w-4 h-4" />
                </div>
                <div className="font-semibold text-[13px]">{c.title}</div>
                <p className={`text-xs mt-1 leading-snug ${theme.textMuted}`}>{c.body}</p>
              </button>
            ))}
          </div>
        )}

        <div className={`${compact ? 'mt-4' : 'mt-6'} grid gap-2 w-full ${compact ? 'max-w-sm' : 'max-w-2xl sm:grid-cols-3'}`}>
          {prompts.map(({ text, icon: Icon }) => (
            <button
              key={text}
              type="button"
              onClick={() => onQuickPrompt?.(text)}
              className={`group text-left rounded-xl border transition-all ${compact ? 'flex items-center gap-2.5 px-3 py-2.5 text-xs' : 'p-3.5 text-[13px] hover:-translate-y-px hover:shadow-md'} ${theme.surfaceBg} ${theme.border} ${theme.accentHoverBorder}`}
            >
              <Icon className={`w-4 h-4 shrink-0 ${theme.accentText} ${compact ? '' : 'mb-2'}`} />
              <span className="leading-snug">{text}</span>
            </button>
          ))}
        </div>

        {!compact && (
          <div className={`mt-6 inline-flex items-center gap-1.5 text-[11.5px] ${theme.textMuted}`}>
            <Sparkles className="w-3.5 h-3.5" />
            <span>
              36 file formats · <span className="ds-kbd">Ctrl K</span> commands ·{' '}
              <span className="ds-kbd">Shift ±</span> transparency
            </span>
          </div>
        )}
      </div>
      </div>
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
