import React, { useState } from 'react';
import { ChevronDown, ChevronRight, FileText } from 'lucide-react';
import { useUiStore } from '../../stores/useUiStore';
import type { ContextTelemetry } from '../../types';
import { useTheme } from '../common/ui';
import { groupByDocument, MATCH_LABEL } from './ContextBadge';

/**
 * Files an answer drew on. In the dashboard each file opens the Sources panel;
 * in the compact Spotlight window the passages unfold in place.
 */
export const SourceCitations: React.FC<{ telemetry: ContextTelemetry; compact?: boolean }> = ({
  telemetry,
  compact = false,
}) => {
  const theme = useTheme();
  const openSources = useUiStore((s) => s.openSources);
  const [open, setOpen] = useState(false);
  const citations = telemetry.citations;
  if (citations.length === 0) return null;

  const wholeFile = telemetry.mode === 'full' || telemetry.mode === 'truncated';
  const groups = groupByDocument(citations);
  const countLabel = (n: number) => (wholeFile ? 'whole file' : `${n} passage${n === 1 ? '' : 's'}`);

  if (compact) {
    return (
      <div className="mt-2">
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
          className={`inline-flex items-center gap-1 text-xs font-medium ${theme.textMuted} hover:underline`}
        >
          {open ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
          Sources: {groups.map((g) => g.name).join(', ')}
        </button>
        {open && (
          <div className="mt-2 space-y-2">
            {citations.map((c, i) => (
              <figure key={`${c.sourcePath}-${c.chunkIndex}-${i}`} className="text-xs">
                <figcaption className={`mb-1 ${theme.textMuted}`}>
                  {c.documentName}
                  {!wholeFile && <> · {MATCH_LABEL[c.matchSource]}</>}
                </figcaption>
                <blockquote className={`ds-passage border-l-2 pl-2.5 py-1 text-[12.5px] line-clamp-6 ${theme.marker}`}>
                  {c.snippet}
                </blockquote>
              </figure>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="mt-3 flex flex-wrap items-center gap-1.5">
      <span className={`text-xs mr-0.5 ${theme.textMuted}`}>Sources</span>
      {groups.map((g) => (
        <button
          key={g.path}
          type="button"
          title={g.path}
          onClick={() => openSources(telemetry.requestId, g.indexes[0])}
          className={`inline-flex items-center gap-1.5 max-w-[260px] h-7 px-2 rounded-md border text-xs transition-colors ${theme.border} ${theme.hoverBg}`}
        >
          <FileText className={`w-3.5 h-3.5 shrink-0 ${theme.accentText}`} />
          <span className="truncate font-medium">{g.name}</span>
          <span className={`shrink-0 ${theme.textMuted}`}>{countLabel(g.indexes.length)}</span>
        </button>
      ))}
    </div>
  );
};
