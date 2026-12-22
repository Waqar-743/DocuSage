import React, { useRef, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import * as api from '../../lib/api';
import { explainError } from '../../lib/explain';
import { recoveredState } from '../../lib/migration';
import { useChatStore } from '../../stores/useChatStore';
import { useUiStore } from '../../stores/useUiStore';
import { Switch, useTheme } from '../common/ui';

function triggerDownload(filename: string, content: string, mime: string) {
  const url = URL.createObjectURL(new Blob([content], { type: mime }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

const today = () => new Date().toISOString().slice(0, 10);

export const BackupTab: React.FC = () => {
  const theme = useTheme();
  const chats = useChatStore((s) => s.chats);
  const activeChat = useChatStore((s) => s.getActiveChat());
  const exportBackupJson = useChatStore((s) => s.exportBackupJson);
  const importBackupJson = useChatStore((s) => s.importBackupJson);
  const exportChatMarkdown = useChatStore((s) => s.exportChatMarkdown);
  const checkpointWorkspace = useChatStore((s) => s.checkpointWorkspace);
  const recoveryBackup = useChatStore((s) => s.recoveryBackup);
  const pushToast = useUiStore((s) => s.pushToast);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [paths, setPaths] = useState(false);
  const [excerpts, setExcerpts] = useState(false);
  const [incoming, setIncoming] = useState<{ name: string; raw: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [health, setHealth] = useState<string | null>(null);
  const [unreadable] = useState(recoveredState);

  const pickImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    file.text().then(
      (raw) => setIncoming({ name: file.name, raw }),
      (err) => pushToast('error', `Couldn’t open ${file.name}: ${String(err)}`),
    );
  };

  const work = async (task: () => Promise<string>) => {
    setBusy(true);
    setHealth(null);
    try {
      setHealth(await task());
    } catch (err) {
      setHealth(`${explainError(err).detail} Export a backup, then try again.`);
    } finally {
      setBusy(false);
    }
  };
  const checkIndex = (rebuild: boolean) =>
    work(async () => {
      const h = await api.workspaceHealth(rebuild);
      return `${rebuild ? 'Rebuilt. ' : ''}The index is healthy: ${h.documents} file${h.documents === 1 ? '' : 's'}${
        h.legacyDocuments ? `, ${h.legacyDocuments} to add again` : ''
      }.`;
    });

  const card = `rounded-lg border px-4 py-3.5 ${theme.border} ${theme.surfaceBg}`;
  const button = `h-8 px-3 rounded-md border text-[13px] disabled:opacity-50 ${theme.border} ${theme.hoverBg}`;
  const note = `mt-0.5 text-xs leading-relaxed ${theme.textMuted}`;

  return (
    <div className="max-w-2xl space-y-5">
      {unreadable && (
        <div className={`border-l-2 px-4 py-3 ${theme.marker}`}>
          <p className="text-[13px] font-medium">Some earlier chats could not be read</p>
          <p className="mt-0.5 text-xs leading-relaxed">DocuSage kept the original data. Save a copy before doing anything else.</p>
          <button type="button" className={`mt-2 ${button}`} onClick={() => triggerDownload(`docusage-unreadable-${today()}.json`, unreadable, 'application/json')}>
            Save the original data
          </button>
        </div>
      )}

      <div className={card}>
        <p className="text-[13px] font-medium">Back up everything</p>
        <p className={note}>
          Saves {chats.length} chat{chats.length === 1 ? '' : 's'}, folders and drafts to one file. The file is not encrypted, and messages can quote
          your documents, so store it somewhere private.
        </p>
        <div className={`my-1 ds-divide ${theme.border}`}>
          <Switch checked={excerpts} onChange={setExcerpts} label="Include sources" description="The passages shown with each answer, and saved comparisons." />
          <Switch checked={paths} onChange={setPaths} label="Include file locations" description="Where attached files are on this computer." />
        </div>
        <button
          type="button"
          onClick={() => triggerDownload(`docusage-backup-${today()}.json`, exportBackupJson({ paths, excerpts }), 'application/json')}
          className={`h-8 px-4 rounded-md text-[13px] font-medium ${theme.accent}`}
        >
          Save backup
        </button>
      </div>

      <div className={card}>
        <p className="text-[13px] font-medium">Restore a backup</p>
        {incoming ? (
          <>
            <p className={note}>
              Restoring {incoming.name} replaces all {chats.length} chat{chats.length === 1 ? '' : 's'} you have now. Files are not part of a backup, so attach
              them again afterwards.
            </p>
            <div className="mt-2.5 flex gap-2">
              <button
                type="button"
                className="h-8 px-4 rounded-md bg-rose-600 hover:bg-rose-700 text-white text-[13px] font-medium"
                onClick={() => {
                  if (!importBackupJson(incoming.raw)) pushToast('error', 'Nothing was changed. The backup could not be restored, or an answer is still being written.');
                  setIncoming(null);
                }}
              >
                Replace my chats
              </button>
              <button type="button" className={button} onClick={() => setIncoming(null)}>
                Keep my chats
              </button>
            </div>
          </>
        ) : (
          <>
            <p className={note}>Replaces the chats you have now with the ones in the file.</p>
            <button type="button" className={`mt-2.5 ${button}`} onClick={() => fileInputRef.current?.click()}>
              Choose a backup
            </button>
          </>
        )}
        <input ref={fileInputRef} type="file" accept=".json" onChange={pickImport} className="hidden" aria-label="Backup file" />
      </div>

      <div className={card}>
        <p className="text-[13px] font-medium">Save this chat as a document</p>
        <p className={note}>{activeChat.name}, as a Markdown file.</p>
        <button
          type="button"
          className={`mt-2.5 ${button}`}
          onClick={() =>
            triggerDownload(
              `${activeChat.name.replace(/[^a-z0-9-_]+/gi, '_').slice(0, 40) || 'chat'}.md`,
              exportChatMarkdown(activeChat.id),
              'text/markdown',
            )
          }
        >
          Save as Markdown
        </button>
      </div>

      <details className="group">
        <summary className={`inline-flex items-center gap-1 cursor-pointer select-none text-[13px] font-medium ${theme.textMuted}`}>
          <ChevronRight className="w-4 h-4 transition-transform group-open:rotate-90" />
          Repair and recovery
        </summary>
        <div className="mt-2 space-y-3">
          <div className={card}>
            <p className="text-[13px] font-medium">Search index</p>
            <p className={note}>If search stops finding things, check the index first. Rebuilding can take a while and does not change your files.</p>
            <div className="mt-2.5 flex gap-2">
              <button type="button" disabled={busy} className={button} onClick={() => void checkIndex(false)}>
                Check index
              </button>
              <button type="button" disabled={busy} className={button} onClick={() => void checkIndex(true)}>
                Rebuild index
              </button>
            </div>
          </div>
          <div className={card}>
            <p className="text-[13px] font-medium">Second copy of your chats (experimental)</p>
            <p className={note}>
              Keeps another copy in the local database, updated as you chat. It is not encrypted, and once on it stays on.
            </p>
            <div className="mt-2.5 flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy}
                className={button}
                onClick={() =>
                  void work(async () => {
                    await checkpointWorkspace();
                    return 'The second copy is on and up to date.';
                  })
                }
              >
                Turn on
              </button>
              <button
                type="button"
                disabled={busy}
                className={button}
                onClick={() =>
                  void work(async () => {
                    const raw = await recoveryBackup();
                    if (!raw) return 'There is no second copy yet.';
                    triggerDownload(`docusage-second-copy-${today()}.json`, raw, 'application/json');
                    return 'Second copy saved.';
                  })
                }
              >
                Save the second copy
              </button>
            </div>
          </div>
        </div>
      </details>
      {(busy || health) && (
        <p role="status" className="text-[13px]">
          {busy ? 'Working' : health}
        </p>
      )}
    </div>
  );
};
