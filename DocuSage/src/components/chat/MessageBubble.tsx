import React, { useState } from 'react';
import { AlertCircle, Check, Copy, GitBranch } from 'lucide-react';
import docusageLogo from '../../assets/docusage-logo.png';
import { THEMES } from '../../lib/themes';
import { useUiStore } from '../../stores/useUiStore';
import type { ChatMessageItem } from '../../types';
import { ContextBadge } from './ContextBadge';
import { Markdown } from './Markdown';
import { SourceCitations } from './SourceCitations';
import { LoadingDots } from '../common/LoadingDots';

type Props = {
  message: ChatMessageItem;
  compact?: boolean;
  onBranch?: (messageId: string) => void;
};

/**
 * Memoized: while a reply streams only the streaming message changes
 * identity, so every other bubble skips re-rendering (and re-parsing markdown).
 */
export const MessageBubble: React.FC<Props> = React.memo(({ message, compact = false, onBranch }) => {
  const theme = useUiStore((s) => THEMES[s.theme]);
  const setRagDebugOpen = useUiStore((s) => s.setRagDebugOpen);
  const [copied, setCopied] = useState(false);

  const isUser = message.sender === 'user';

  const copyMessage = async () => {
    try {
      await navigator.clipboard.writeText(message.text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Ignore
    }
  };

  const actions = !message.isStreaming && message.text && (
    <div
      className={`flex items-center gap-0.5 mt-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity ${
        isUser ? 'justify-end' : ''
      }`}
    >
      <button
        type="button"
        onClick={copyMessage}
        className={`inline-flex items-center gap-1 px-1.5 py-1 rounded-md text-[11px] ${theme.hoverBg} ${theme.textMuted}`}
        title="Copy message"
        aria-label="Copy message"
      >
        {copied ? <Check className={`w-3.5 h-3.5 ${theme.accentText}`} /> : <Copy className="w-3.5 h-3.5" />}
        {!compact && <span>{copied ? 'Copied' : 'Copy'}</span>}
      </button>
      {onBranch && (
        <button
          type="button"
          onClick={() => onBranch(message.id)}
          className={`inline-flex items-center gap-1 px-1.5 py-1 rounded-md text-[11px] ${theme.hoverBg} ${theme.textMuted}`}
          title="Branch conversation from here"
          aria-label="Branch from message"
        >
          <GitBranch className="w-3.5 h-3.5" />
          {!compact && <span>Branch</span>}
        </button>
      )}
    </div>
  );

  if (isUser) {
    return (
      <div className="ds-message group flex flex-col items-end">
        <div
          className={`rounded-2xl rounded-br-md px-4 py-2.5 ${compact ? 'max-w-[90%]' : 'max-w-[80%]'} ${theme.userBubble}`}
        >
          <p className="text-[14px] leading-relaxed whitespace-pre-wrap break-words">{message.text}</p>
        </div>
        {actions}
      </div>
    );
  }

  return (
    <div className={`ds-message group flex ${compact ? 'gap-2' : 'gap-3'}`}>
      <img
        src={docusageLogo}
        alt=""
        aria-hidden="true"
        className={`${compact ? 'w-5 h-5 mt-0.5' : 'w-7 h-7'} rounded-lg object-contain shrink-0`}
      />
      <div className="flex-1 min-w-0">
        {(message.providerLabel || message.telemetry) && (
          <div className={`flex flex-wrap items-center gap-1.5 ${compact ? 'mb-0.5' : 'mb-1 min-h-7'}`}>
            {message.providerLabel && (
              <span className={`text-[11.5px] font-medium ${theme.textMuted}`}>
                {message.providerLabel}
                {message.modelLabel ? ` · ${message.modelLabel}` : ''}
              </span>
            )}
            <ContextBadge telemetry={message.telemetry} compact={compact} onClick={() => setRagDebugOpen(true)} />
          </div>
        )}

        {message.isError ? (
          <div className={`flex items-start gap-2 text-[13px] rounded-xl px-3.5 py-2.5 ${theme.dangerSoft}`}>
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span className="whitespace-pre-wrap">{message.text}</span>
          </div>
        ) : message.isStreaming && !message.text ? (
          <div className="flex items-center gap-2 py-1.5 text-xs">
            <LoadingDots className={theme.accentText} label="Model is thinking" />
            <span className={theme.textMuted}>Thinking</span>
          </div>
        ) : (
          <Markdown content={message.text} />
        )}

        {message.telemetry && message.telemetry.citations.length > 0 && (
          <SourceCitations citations={message.telemetry.citations} />
        )}
        {actions}
      </div>
    </div>
  );
});
MessageBubble.displayName = 'MessageBubble';
