import React from 'react';
import { FileSearch } from 'lucide-react';
import type { ContextCitation, ContextMode, ContextTelemetry, MatchSource } from '../../types';
import { useTheme } from '../common/ui';

/** How the answer used the attached files, in words a reader understands. */
export const MODE_LABEL: Record<ContextMode, string> = {
  none: '',
  full: 'Read the whole file',
  hybridRag: 'Searched by keyword and meaning',
  fts5Offline: 'Searched by keyword',
  truncated: 'Read only the start of the file',
};

export const MATCH_LABEL: Record<MatchSource, string> = {
  keyword: 'Keyword match',
  vector: 'Similar meaning',
  hybrid: 'Keyword and meaning',
};

export function groupByDocument(citations: ContextCitation[]): { name: string; path: string; indexes: number[] }[] {
  const groups = new Map<string, { name: string; path: string; indexes: number[] }>();
  citations.forEach((c, i) => {
    const g = groups.get(c.sourcePath) ?? { name: c.documentName, path: c.sourcePath, indexes: [] };
    g.indexes.push(i);
    groups.set(c.sourcePath, g);
  });
  return [...groups.values()];
}

/** Quiet line under an answer's model name saying how the files were used. */
export const ContextBadge: React.FC<{ telemetry?: ContextTelemetry | null; compact?: boolean; onClick?: () => void }> = ({
  telemetry,
  onClick,
}) => {
  const theme = useTheme();
  if (!telemetry || telemetry.mode === 'none') return null;
  const label = MODE_LABEL[telemetry.mode];
  const content = (
    <>
      <FileSearch className="w-3.5 h-3.5 shrink-0" />
      <span>{label}</span>
    </>
  );
  const cls = `inline-flex items-center gap-1 text-xs ${telemetry.mode === 'truncated' ? 'text-amber-500' : theme.textMuted}`;
  if (!onClick) return <span className={cls}>{content}</span>;
  return (
    <button type="button" onClick={onClick} className={`${cls} rounded hover:underline`} title="Show the passages used">
      {content}
    </button>
  );
};
