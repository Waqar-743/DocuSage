import React from 'react';
import { ExternalLink } from 'lucide-react';
import docusageLogo from '../../assets/docusage-logo.png';
import { explainError } from '../../lib/explain';
import { useUpdateStore } from '../../stores/useUpdateStore';
import { useTheme } from '../common/ui';

function formatChecked(ts: number | null): string {
  if (!ts) return 'Not checked yet';
  const mins = Math.round((Date.now() - ts) / 60000);
  if (mins < 1) return 'Checked just now';
  if (mins < 60) return `Checked ${mins} min ago`;
  return `Checked at ${new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
}

export const AboutTab: React.FC = () => {
  const theme = useTheme();
  const currentVersion = useUpdateStore((s) => s.currentVersion);
  const status = useUpdateStore((s) => s.status);
  const info = useUpdateStore((s) => s.info);
  const lastCheckedAt = useUpdateStore((s) => s.lastCheckedAt);
  const error = useUpdateStore((s) => s.error);
  const checkForUpdates = useUpdateStore((s) => s.checkForUpdates);
  const openDownloadPage = useUpdateStore((s) => s.openDownloadPage);

  const headline =
    status === 'checking'
      ? 'Checking for updates'
      : status === 'available' && info
        ? `Version ${info.version} is out`
        : status === 'error'
          ? 'Couldn’t check for updates'
          : status === 'upToDate'
            ? 'You have the latest version'
            : 'Updates';

  return (
    <div className="max-w-2xl space-y-5">
      <div className="flex items-center gap-3.5">
        <img src={docusageLogo} alt="" className="w-11 h-11 rounded-xl object-contain" />
        <div>
          <p className="text-[15px] font-semibold">DocuSage</p>
          <p className={`text-[13px] ${theme.textMuted}`}>Version {currentVersion}</p>
        </div>
      </div>

      <div className={`rounded-lg border px-4 py-3 ${theme.border} ${theme.surfaceBg}`}>
        <div className="flex items-center justify-between gap-4" role="status">
          <div className="min-w-0">
            <p className="text-[13px] font-medium">{headline}</p>
            <p className={`text-xs mt-0.5 ${theme.textMuted}`}>
              {error ? explainError(error).detail : formatChecked(lastCheckedAt)}
            </p>
          </div>
          <button
            type="button"
            disabled={status === 'checking'}
            onClick={() => void checkForUpdates()}
            className={`h-8 px-3 rounded-md border text-[13px] shrink-0 disabled:opacity-50 ${theme.border} ${theme.hoverBg}`}
          >
            Check now
          </button>
        </div>
        <p className={`mt-3 text-xs leading-relaxed ${theme.textMuted}`}>
          DocuSage asks GitHub for the newest version every few hours, unless offline-only mode is on. You download and
          run the installer yourself. Your chats, files and models are kept.
        </p>
        <button
          type="button"
          onClick={() => void openDownloadPage()}
          className={`mt-2 inline-flex items-center gap-1.5 text-[13px] font-medium hover:underline ${theme.accentText}`}
        >
          Downloads and release notes
          <ExternalLink className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
