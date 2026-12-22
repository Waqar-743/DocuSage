import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import * as api from '../../lib/api';
import { explainError, passageLocation } from '../../lib/explain';
import { useChatStore } from '../../stores/useChatStore';
import { useUiStore } from '../../stores/useUiStore';
import type { Evidence, ReadingWindow } from '../../types';
import { LoadingDots } from '../common/LoadingDots';
import { Dialog, useTheme } from '../common/ui';

type View =
  | { state: 'loading' }
  | { state: 'ready'; data: ReadingWindow }
  | { state: 'kept'; passage: Evidence }
  | { state: 'error'; error: string };

const Reader: React.FC<{ id: string }> = ({ id }) => {
  const theme = useTheme();
  const close = useUiStore((s) => s.setReaderId);
  const [snapshot, setSnapshot] = useState(false);
  const [view, setView] = useState<View>({ state: 'loading' });

  useEffect(() => {
    let live = true;
    setView({ state: 'loading' });
    api.readEvidenceContext(id, snapshot).then(
      (data) => live && setView({ state: 'ready', data }),
      (err) => {
        if (!live) return;
        // A quote kept with the chat outlives the file it came from.
        const kept = snapshot ? useChatStore.getState().retainedEvidence(id) : null;
        setView(kept ? { state: 'kept', passage: kept } : { state: 'error', error: String(err) });
      },
    );
    return () => {
      live = false;
    };
  }, [id, snapshot]);

  const focus = view.state === 'ready' ? view.data.focus : view.state === 'kept' ? view.passage : null;
  const around = (label: string, e: Evidence | null) =>
    e && (
      <section>
        <h3 className={`mb-1 text-xs ${theme.textMuted}`}>
          {label}
          {passageLocation(e) && `, ${passageLocation(e).toLowerCase()}`}
        </h3>
        <p className={`ds-passage text-[13.5px] whitespace-pre-wrap ${theme.textMuted}`}>{e.text}</p>
      </section>
    );

  return (
    <Dialog label="Passage" onClose={() => close(null)} className="max-w-2xl max-h-[86vh] flex flex-col">
      <div className={`flex items-center justify-between gap-3 pl-5 pr-3 py-3 border-b ${theme.border}`}>
        <div className="min-w-0">
          <h2 className="text-[14px] font-semibold truncate">{focus?.documentName ?? 'Passage'}</h2>
          {focus && passageLocation(focus) && (
            <p className={`text-xs ${theme.textMuted}`}>{passageLocation(focus)}</p>
          )}
        </div>
        <button
          type="button"
          onClick={() => close(null)}
          aria-label="Close passage"
          className={`p-1.5 rounded-md ${theme.textMuted} ${theme.hoverBg}`}
        >
          <X className="w-4 h-4" />
        </button>
      </div>
      <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
        {view.state === 'loading' && <LoadingDots className={theme.accentText} label="Opening the passage" />}
        {view.state === 'error' && (
          <div className="space-y-2">
            <p className="text-[13px] font-medium">
              {snapshot ? 'No saved copy of this passage is left' : 'The file has changed, moved or been removed'}
            </p>
            <p className={`text-[13px] leading-relaxed ${theme.textMuted}`}>
              {snapshot
                ? explainError(view.error).detail
                : 'You can still try the copy DocuSage saved when it read the file.'}
            </p>
            {!snapshot && (
              <button
                type="button"
                onClick={() => setSnapshot(true)}
                className={`h-8 px-3 rounded-md border text-[13px] ${theme.border} ${theme.hoverBg}`}
              >
                Open the saved copy
              </button>
            )}
          </div>
        )}
        {(view.state === 'kept' || (view.state === 'ready' && view.data.snapshot)) && (
          <p className={`text-xs leading-relaxed ${theme.textMuted}`}>
            Saved copy
            {view.state === 'ready' && ` from ${new Date(view.data.updatedAt * 1000).toLocaleString()}`}. The file on
            disk may be different now.
          </p>
        )}
        {view.state === 'ready' && around('Before', view.data.before)}
        {focus && (
          <blockquote className={`ds-passage border-l-2 pl-3.5 pr-2 py-2 text-[14.5px] whitespace-pre-wrap ${theme.marker}`}>
            {focus.text}
          </blockquote>
        )}
        {view.state === 'ready' && around('After', view.data.after)}
      </div>
    </Dialog>
  );
};

/** Opens one passage with the text around it, read from the current file. */
export const PassageReader: React.FC = () => {
  const id = useUiStore((s) => s.readerId);
  return id ? <Reader key={id} id={id} /> : null;
};
