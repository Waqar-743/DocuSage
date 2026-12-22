import React, { useState } from 'react';
import { AlertCircle, Check, Copy, GitBranch } from 'lucide-react';
import { useUiStore } from '../../stores/useUiStore';
import type { ChatMessageItem } from '../../types';
import { LoadingDots } from '../common/LoadingDots';
import { useTheme } from '../common/ui';
import { ContextBadge } from './ContextBadge';
import { Markdown } from './Markdown';
import { SourceCitations } from './SourceCitations';

type Props = {
  message: ChatMessageItem;
  compact?: boolean;
  onBranch?: (messageId: string) => void;
};

/**
 * Memoized: while a reply streams only the streaming message changes
 * identity, so every other message skips re-rendering (and re-parsing markdown).
 */
export const MessageBubble: React.FC<Props> = React.memo(({ message, compact = false, onBranch }) => {
  const theme = useTheme();
  const openSources = useUiStore((s) => s.openSources);
  const [copied, setCopied] = useState(false);

  const isUser = message.sender === 'user';

  const copyMessage = async () => {
    try {
      await navigator.clipboard.writeText(message.text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard can be unavailable; nothing to undo.
    }
  };

  const actionCls = `inline-flex items-center gap-1 h-7 px-1.5 rounded-md text-xs ${theme.hoverBg} ${theme.textMuted}`;
  const actions = !message.isStreaming && message.text && (
    <div
      className={`flex items-center gap-0.5 mt-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity ${
        isUser ? 'justify-end' : '-ml-1.5'
      }`}
    >
      <button type="button" onClick={copyMessage} className={actionCls} title="Copy message" aria-label="Copy message">
        {copied ? <Check className={`w-3.5 h-3.5 ${theme.accentText}`} /> : <Copy className="w-3.5 h-3.5" />}
        {!compact && <span>{copied ? 'Copied' : 'Copy'}</span>}
      </button>
      {onBranch && (
        <button
          type="button"
          onClick={() => onBranch(message.id)}
          className={actionCls}
          title="Start a separate branch of this conversation from here"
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
        <div className={`rounded-2xl px-4 py-2.5 ${compact ? 'max-w-[90%]' : 'max-w-[80%]'} ${theme.userBubble}`}>
          <p className="text-[14px] leading-relaxed whitespace-pre-wrap break-words">{message.text}</p>
        </div>
        {actions}
      </div>
    );
  }

  const telemetry = message.telemetry;
  return (
    <div className="ds-message group min-w-0">
      {(message.providerLabel || (telemetry && telemetry.mode !== 'none')) && (
        <div className={`flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs ${compact ? 'mb-1' : 'mb-1.5'} ${theme.textMuted}`}>
          {message.providerLabel && (
            <span className="font-medium">{message.modelLabel || message.providerLabel}</span>
          )}
          <ContextBadge
            telemetry={telemetry}
            onClick={!compact && telemetry ? () => openSources(telemetry.requestId) : undefined}
          />
        </div>
      )}

      {message.isError ? (
        <div className={`flex items-start gap-2 text-[13px] rounded-lg px-3.5 py-2.5 ${theme.dangerSoft}`}>
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span className="whitespace-pre-wrap">{message.text}</span>
        </div>
      ) : message.isStreaming && !message.text ? (
        <div className="flex items-center gap-2 py-1.5 text-xs">
          <LoadingDots className={theme.accentText} label="Writing the answer" />
          <span className={theme.textMuted}>{telemetry && telemetry.mode !== 'none' ? 'Reading your files' : 'Thinking'}</span>
        </div>
      ) : (
        <Markdown content={message.text} />
      )}

      {telemetry && telemetry.citations.length > 0 && !message.isError && (
        <SourceCitations telemetry={telemetry} compact={compact} />
      )}
      {actions}
    </div>
  );
});
MessageBubble.displayName = 'MessageBubble';
