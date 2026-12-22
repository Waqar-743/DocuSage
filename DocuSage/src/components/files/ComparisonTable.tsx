import React, { useState } from 'react';
import { comparisonMarkdown } from '../../lib/api';
import { pageList, passageLocation } from '../../lib/explain';
import { useUiStore } from '../../stores/useUiStore';
import type { DocumentComparison, Evidence } from '../../types';
import { useTheme } from '../common/ui';

/** Matching passages from two files, side by side. It lists text; it does not judge it. */
export const ComparisonTable: React.FC<{
  data: DocumentComparison;
  compact?: boolean;
  children?: React.ReactNode;
}> = ({ data, compact = false, children }) => {
  const theme = useTheme();
  const setReaderId = useUiStore((s) => s.setReaderId);
  const pushToast = useUiStore((s) => s.pushToast);
  const [quotes, setQuotes] = useState(false);

  const rows = data.rows?.length
    ? data.rows
    : Array.from({ length: Math.max(1, data.left.length, data.right.length) }, (_, i) => ({
        leftId: data.left[i]?.id ?? null,
        rightId: data.right[i]?.id ?? null,
      }));

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(comparisonMarkdown(data, quotes));
      pushToast('success', 'Table copied.');
    } catch (err) {
      pushToast('error', `Couldn’t copy the table: ${String(err)}`);
    }
  };

  const cell = (hits: Evidence[], id: string | null, name: string) => {
    const hit = hits.find((e) => e.id === id);
    return (
      <div className="min-w-0">
        {compact && <p className={`mb-1 text-xs font-medium ${theme.textMuted}`}>{name}</p>}
        {hit ? (
          <button
            type="button"
            onClick={() => setReaderId(hit.id)}
            title="Open this passage in the file"
            className={`block w-full text-left border-l-2 pl-3 pr-2 py-1.5 ${theme.marker}`}
          >
            <span className="ds-passage block text-[13.5px] whitespace-pre-wrap">{hit.text}</span>
            {passageLocation(hit) && (
              <span className={`mt-1 block text-xs ${theme.textMuted}`}>{passageLocation(hit)}</span>
            )}
          </button>
        ) : (
          <p className={`text-[13px] py-1.5 ${theme.textMuted}`}>
            {hits.length ? 'No matching passage on this side' : 'Not found in the searched passages'}
          </p>
        )}
      </div>
    );
  };

  const left = data.leftName ?? 'First file';
  const right = data.rightName ?? 'Second file';
  const partial: { name: string; pages: number[] }[] = [
    { name: left, pages: data.leftPartialPages ?? [] },
    { name: right, pages: data.rightPartialPages ?? [] },
  ].filter((p) => p.pages.length > 0);

  return (
    <div className="space-y-3">
      <p className="text-[13.5px] font-medium">{data.question}</p>
      {partial.map(({ name, pages }) => (
        <p key={name} className={`text-xs leading-relaxed ${theme.textMuted}`}>
          Little or no text could be read on {pageList(pages)} of {name}, so something may be missing.
        </p>
      ))}
      <div className={`rounded-lg border ds-divide ${theme.border}`}>
        {!compact && (
          <div className={`grid grid-cols-2 gap-4 px-3.5 py-2 text-[13px] font-semibold ${theme.subtleBg}`}>
            <span className="truncate" title={left}>
              {left}
            </span>
            <span className="truncate" title={right}>
              {right}
            </span>
          </div>
        )}
        {rows.map((row, i) => (
          <div key={i} className={`grid gap-4 px-3.5 py-3 ${compact ? '' : 'grid-cols-2'}`}>
            {cell(data.left, row.leftId, left)}
            {cell(data.right, row.rightId, right)}
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[13px]">
        {children}
        <button
          type="button"
          onClick={() => void copy()}
          className={`h-8 px-3 rounded-md border ${theme.border} ${theme.hoverBg}`}
        >
          Copy as table
        </button>
        <label className="inline-flex items-center gap-2 cursor-pointer">
          <input type="checkbox" checked={quotes} onChange={(e) => setQuotes(e.target.checked)} />
          Include the quoted text
        </label>
      </div>
      <p className={`text-xs leading-relaxed ${theme.textMuted}`}>
        Passages are paired by shared words and headings. Read both sides before relying on a difference.
      </p>
    </div>
  );
};
