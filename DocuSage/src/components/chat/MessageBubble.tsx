import React, { useCallback, useState } from 'react';
import { AlertCircle, Check, Copy, GitBranch } from 'lucide-react';
import { explainError, passageLocation } from '../../lib/explain';
import { useUiStore } from '../../stores/useUiStore';
import type { ChatMessageItem } from '../../types';
import { ComparisonTable } from '../files/ComparisonTable';
import { LoadingDots } from '../common/LoadingDots';
import { useTheme } from '../common/ui';
import { ContextBadge } from './ContextBadge';
import { Markdown, type CiteLookup } from './Markdown';
import { SourceCitations } from './SourceCitations';

type Props = {
  message: ChatMessageItem;
  compact?: boolean;
  onBranch?: (messageId: string) => void;
  onRetry?: (messageId: string) => void;
};

/**
 * Memoized: while a reply streams only the streaming message changes
 * identity, so every other message skips re-rendering (and re-parsing markdown).
 */
export const MessageBubble: React.FC<Props> = React.memo(({ message, compact = false, onBranch, onRetry }) => {
  const theme = useTheme();
  const openSources = useUiStore((s) => s.openSources);
  const setReaderId = useUiStore((s) => s.setReaderId);
  const [copied, setCopied] = useState(false);

  // Only references the backend confirmed as quoted become links.
  const sources = message.telemetry;
  const cite = useCallback<CiteLookup>(
    (alias) => {
      const index = sources?.citations.findIndex((c) => c.alias === alias && c.cited) ?? -1;
      const hit = sources?.citations[index];
      if (!sources || !hit) return null;
      const where = hit.evidence ? passageLocation(hit.evidence) : '';
      return {
        label: where ? `${hit.documentName}, ${where.toLowerCase()}` : hit.documentName,
        open: () => (compact && hit.evidence ? setReaderId(hit.evidence.id) : openSources(sources.requestId, index)),
      };
    },
    [compact, openSources, setReaderId, sources],
  );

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
  if (message.comparison) {
    return (
      <div className="ds-message min-w-0">
        <p className={`mb-2 text-xs font-medium ${theme.textMuted}`}>File comparison</p>
        <ComparisonTable data={message.comparison} compact={compact} />
      </div>
    );
  }

  const problem = message.isError ? explainError(message.text) : null;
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

      {problem ? (
        <div
          className={`flex items-start gap-2 text-[13px] rounded-lg px-3.5 py-2.5 ${
            problem.kind === 'cancelled' ? `border ${theme.border}` : theme.dangerSoft
          }`}
        >
          {problem.kind === 'problem' && <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />}
          <div className="min-w-0">
            <p className="font-medium">{problem.title}</p>
            <p className="mt-0.5 leading-relaxed whitespace-pre-wrap break-words">{problem.detail}</p>
            {onRetry && (
              <button type="button" onClick={() => onRetry(message.id)} className="mt-1.5 font-medium underline underline-offset-2">
                Edit and ask again
              </button>
            )}
          </div>
        </div>
      ) : message.isStreaming && !message.text ? (
        <div className="flex items-center gap-2 py-1.5 text-xs">
          <LoadingDots className={theme.accentText} label="Writing the answer" />
          <span className={theme.textMuted}>{telemetry && telemetry.mode !== 'none' ? 'Reading your files' : 'Thinking'}</span>
        </div>
      ) : (
        <Markdown content={message.text} cite={cite} />
      )}

      {message.interrupted && !message.isError && (
        <p className={`mt-2 text-xs ${theme.textMuted}`}>Stopped early. This answer is incomplete.</p>
      )}
      {telemetry && telemetry.citations.length > 0 && !message.isError && !message.isStreaming && (
        <SourceCitations telemetry={telemetry} compact={compact} />
      )}
      {actions}
    </div>
  );
});
MessageBubble.displayName = 'MessageBubble';
