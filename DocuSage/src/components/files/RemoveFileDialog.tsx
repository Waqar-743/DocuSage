import React, { useState } from 'react';
import { useDocumentStore } from '../../stores/useDocumentStore';
import { useUiStore } from '../../stores/useUiStore';
import { Dialog, Switch, useTheme } from '../common/ui';

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

const Body: React.FC<{ path: string; name: string }> = ({ path, name }) => {
  const theme = useTheme();
  const close = useUiStore((s) => s.setRemoveFilePath);
  const removalImpact = useDocumentStore((s) => s.removalImpact);
  const removeDocument = useDocumentStore((s) => s.removeDocument);
  const [impact] = useState(() => removalImpact(path));
  const [purgeEvidence, setPurge] = useState(false);
  const [busy, setBusy] = useState(false);

  const remove = async () => {
    setBusy(true);
    await removeDocument(path, { purgeEvidence });
    close(null);
  };

  return (
    <Dialog label={`Remove ${name}`} onClose={() => close(null)} className="max-w-md">
      <div className="px-5 pt-4 pb-4 space-y-3">
        <h2 className="text-[15px] font-semibold break-words">Remove {name}?</h2>
        <p className={`text-[13px] leading-relaxed ${theme.textMuted}`}>
          DocuSage forgets the text it read from this file. The original on your disk is not touched.
          {impact.chatIds.length > 0 && ` ${plural(impact.chatIds.length, 'chat')} used it.`}
          {impact.setIds.length > 0 && ` It is in ${plural(impact.setIds.length, 'saved selection')}.`}
        </p>
        {impact.retainedSpans > 0 && (
          <div className={`rounded-lg border px-3.5 ${theme.border} ${theme.surfaceBg}`}>
            <Switch
              checked={purgeEvidence}
              onChange={setPurge}
              label={`Also delete ${plural(impact.retainedSpans, 'saved quote')}`}
              description="Quotes kept as sources and in saved comparisons. Answers that repeat the text, and backups you exported, stay as they are."
            />
          </div>
        )}
      </div>
      <div className={`flex justify-end gap-2 px-5 py-3 border-t ${theme.border}`}>
        <button
          type="button"
          onClick={() => close(null)}
          className={`h-8 px-3 rounded-md border text-[13px] ${theme.border} ${theme.hoverBg}`}
        >
          Keep file
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void remove()}
          className="h-8 px-4 rounded-md bg-rose-600 hover:bg-rose-700 text-white text-[13px] font-medium disabled:opacity-60"
        >
          Remove file
        </button>
      </div>
    </Dialog>
  );
};

/** Says what removing a file affects, and asks whether saved quotes go too. */
export const RemoveFileDialog: React.FC = () => {
  const path = useUiStore((s) => s.removeFilePath);
  const doc = useDocumentStore((s) => s.documents.find((d) => d.path === path));
  return path && doc ? <Body key={path} path={path} name={doc.name} /> : null;
};
