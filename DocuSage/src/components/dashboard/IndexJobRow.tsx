import React from 'react';
import { Pause, Play, RotateCcw, X } from 'lucide-react';
import { explainError } from '../../lib/explain';
import { useDocumentStore } from '../../stores/useDocumentStore';
import { useUiStore } from '../../stores/useUiStore';
import type { IndexAction, IndexProgress } from '../../types';
import { useTheme } from '../common/ui';

/** Jobs worth a row: still running, or failed and waiting for a decision. */
export const isOpenJob = (job: IndexProgress) =>
  ['queued', 'extracting', 'paused', 'publishing', 'failed'].includes(job.stage);

function describe(job: IndexProgress): string {
  switch (job.stage) {
    case 'queued':
      return 'Waiting';
    case 'extracting':
      return job.total > 1 ? `Reading page ${job.page} of ${job.total}` : 'Reading';
    case 'paused':
      return 'Paused';
    case 'publishing':
      return 'Finishing';
    default:
      return job.error ? explainError(job.error).title : 'Couldn’t read this file';
  }
}

/** One file being read, with pause and cancel; or a failed one, with retry. */
export const IndexJobRow: React.FC<{ job: IndexProgress }> = ({ job }) => {
  const theme = useTheme();
  const controlIndexJob = useDocumentStore((s) => s.controlIndexJob);
  const ingestFile = useDocumentStore((s) => s.ingestFile);
  const pushToast = useUiStore((s) => s.pushToast);
  const name = job.filePath.split(/[\\/]/).pop() ?? job.filePath;
  const failed = job.stage === 'failed';

  const control = (action: IndexAction) =>
    controlIndexJob(job.filePath, action).catch((err) => pushToast('error', explainError(err).detail));
  const dismiss = () =>
    useDocumentStore.setState((s) => {
      const indexJobs = { ...s.indexJobs };
      delete indexJobs[job.filePath];
      return { indexJobs };
    });
  const button = `p-1 rounded-md ${theme.textMuted} ${theme.hoverBg}`;

  return (
    <div className="px-4 pb-2" role="status">
      <div className="flex items-center gap-1">
        <span className="flex-1 min-w-0">
          <span className="block truncate text-[13px]" title={job.filePath}>
            {name}
          </span>
          <span className={`block text-[11.5px] ${failed ? 'text-rose-500' : theme.textMuted}`} title={job.error}>
            {describe(job)}
          </span>
        </span>
        {job.stage === 'paused' && (
          <button type="button" className={button} aria-label={`Resume ${name}`} title="Resume" onClick={() => void control('resume')}>
            <Play className="w-3.5 h-3.5" />
          </button>
        )}
        {(job.stage === 'queued' || job.stage === 'extracting') && (
          <button type="button" className={button} aria-label={`Pause ${name}`} title="Pause" onClick={() => void control('pause')}>
            <Pause className="w-3.5 h-3.5" />
          </button>
        )}
        {failed && (
          <button type="button" className={button} aria-label={`Retry ${name}`} title="Try again" onClick={() => void ingestFile(job.filePath)}>
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        )}
        {job.stage !== 'publishing' && (
          <button
            type="button"
            className={button}
            aria-label={failed ? `Dismiss ${name}` : `Cancel ${name}`}
            title={failed ? 'Dismiss' : 'Cancel'}
            onClick={() => (failed ? dismiss() : void control('cancel'))}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
      {!failed && (
        <div className={`mt-1 h-1 rounded-full overflow-hidden ${theme.progressTrack}`}>
          <div
            className={`h-full rounded-full transition-[width] ${theme.accentBg}`}
            style={{ width: job.stage === 'publishing' ? '100%' : `${job.total ? Math.round((job.page / job.total) * 90) : 5}%` }}
          />
        </div>
      )}
    </div>
  );
};
