import React, { useEffect, useMemo, useRef } from 'react';
import { BookOpenText, FileText, X } from 'lucide-react';
import { useChatStore } from '../../stores/useChatStore';
import { useUiStore } from '../../stores/useUiStore';
import type { ContextTelemetry } from '../../types';
import { useTheme } from '../common/ui';
import { MATCH_LABEL, MODE_LABEL } from './ContextBadge';

/** The answer the panel should explain: the one the user picked, or the latest in this chat. */
function useSelectedTelemetry(): ContextTelemetry | null {
  const requestId = useUiStore((s) => s.sourcesRequestId);
  const messages = useChatStore((s) => s.getActiveBranch(s.getActiveChat()).messages);
  return useMemo(() => {
    const withSources = messages.filter((m) => m.telemetry && m.telemetry.mode !== 'none');
    if (requestId) {
      const hit = withSources.find((m) => m.telemetry?.requestId === requestId);
      if (hit?.telemetry) return hit.telemetry;
    }
    return withSources[withSources.length - 1]?.telemetry ?? null;
  }, [messages, requestId]);
}

/**
 * Right-hand reading pane listing the passages from the user's files that were
 * given to the model, so every answer can be checked against the source text.
 */
export const SourcesPanel: React.FC<{ overlay?: boolean }> = ({ overlay = false }) => {
  const theme = useTheme();
  const open = useUiStore((s) => s.ragDebugOpen);
  const setOpen = useUiStore((s) => s.setRagDebugOpen);
  const focusIndex = useUiStore((s) => s.sourcesFocusIndex);
  const telemetry = useSelectedTelemetry();
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open || focusIndex === null) return;
    const el = listRef.current?.querySelector<HTMLElement>(`[data-passage="${focusIndex}"]`);
    el?.scrollIntoView({ block: 'start', behavior: 'smooth' });
    el?.focus({ preventScroll: true });
  }, [open, focusIndex, telemetry?.requestId]);

  if (!open) return null;

  const wholeFile = telemetry?.mode === 'full' || telemetry?.mode === 'truncated';

  return (
    <aside
      aria-label="Sources"
      className={`flex flex-col overflow-hidden border-l ${theme.sidebarBg} ${theme.border} ${
        overlay ? 'ds-slide-in-right absolute inset-y-0 right-0 z-30 w-[min(380px,92vw)] shadow-2xl' : 'w-[360px] shrink-0'
      }`}
    >
      <div className={`h-12 shrink-0 px-4 flex items-center justify-between border-b ${theme.border}`}>
        <h2 className="text-[13px] font-semibold flex items-center gap-2">
          <BookOpenText className={`w-4 h-4 ${theme.accentText}`} />
          Sources
        </h2>
        <button
          type="button"
          onClick={() => setOpen(false)}
          aria-label="Close sources"
          className={`p-1.5 rounded-md ${theme.hoverBg} ${theme.textMuted}`}
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div ref={listRef} className="flex-1 overflow-y-auto px-4 py-4">
        {!telemetry ? (
          <div className={`text-[13px] leading-relaxed ${theme.textMuted}`}>
            <p>When you ask about attached files, the passages DocuSage gave the model appear here, so you can check each answer against your own text.</p>
          </div>
        ) : (
          <>
            <p className={`text-xs leading-relaxed mb-4 ${theme.textMuted}`}>
              {MODE_LABEL[telemetry.mode]}.{' '}
              {wholeFile
                ? 'The text below was given to the model with your question.'
                : `${telemetry.citations.length} passage${telemetry.citations.length === 1 ? ' was' : 's were'} given to the model with your question.`}
            </p>

            {telemetry.citations.length === 0 ? (
              <p className={`text-[13px] ${theme.textMuted}`}>No passages matched this question.</p>
            ) : (
              <ol className="space-y-5">
                {telemetry.citations.map((c, i) => (
                  <li
                    key={`${c.sourcePath}-${c.chunkIndex}-${i}`}
                    data-passage={i}
                    tabIndex={-1}
                    className={`scroll-mt-4 rounded-md outline-none ${focusIndex === i ? 'ds-pop-in' : ''}`}
                  >
                    <div className="flex items-baseline justify-between gap-2 mb-1.5">
                      <span className="inline-flex items-center gap-1.5 min-w-0 text-[12.5px] font-medium" title={c.sourcePath}>
                        <FileText className={`w-3.5 h-3.5 shrink-0 self-center ${theme.accentText}`} />
                        <span className="truncate">{c.documentName}</span>
                      </span>
                      <span className={`text-[11.5px] shrink-0 ${theme.textMuted}`}>
                        {wholeFile ? 'Whole file' : `Section ${c.chunkIndex + 1}`}
                      </span>
                    </div>
                    <blockquote
                      className={`ds-passage border-l-2 pl-3 pr-1 py-1.5 text-[13.5px] whitespace-pre-wrap ${theme.marker} ${
                        focusIndex === i ? 'ring-1 ring-current/30 rounded-r-md' : ''
                      }`}
                    >
                      {c.snippet}
                    </blockquote>
                    {!wholeFile && <div className={`mt-1 text-[11.5px] ${theme.textMuted}`}>{MATCH_LABEL[c.matchSource]}</div>}
                  </li>
                ))}
              </ol>
            )}

            <details className={`mt-6 pt-3 border-t text-xs ${theme.border} ${theme.textMuted}`}>
              <summary className="cursor-pointer select-none font-medium">Technical details</summary>
              <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
                <dt>Search mode</dt>
                <dd className="font-mono">{telemetry.mode}</dd>
                <dt>Estimated tokens</dt>
                <dd>{telemetry.estimatedTokens.toLocaleString()}</dd>
                <dt>Characters sent</dt>
                <dd>{telemetry.totalChars.toLocaleString()}</dd>
                <dt>Files</dt>
                <dd>{telemetry.documentCount}</dd>
                {!wholeFile &&
                  telemetry.citations.map((c, i) => (
                    <React.Fragment key={i}>
                      <dt>Passage {i + 1} score</dt>
                      <dd className="font-mono">{c.score.toFixed(4)}</dd>
                    </React.Fragment>
                  ))}
              </dl>
            </details>
          </>
        )}
      </div>
    </aside>
  );
};
