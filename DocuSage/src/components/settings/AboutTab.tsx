import React from 'react';
import { CheckCircle2, ExternalLink, Loader2, RefreshCw, Sparkles } from 'lucide-react';
import docusageLogo from '../../assets/docusage-logo.png';
import * as api from '../../lib/api';
import { THEMES } from '../../lib/themes';
import { useUiStore } from '../../stores/useUiStore';
import { RELEASES_URL, useUpdateStore } from '../../stores/useUpdateStore';

function formatChecked(ts: number | null): string {
  if (!ts) return 'Not checked yet';
  const mins = Math.round((Date.now() - ts) / 60000);
  if (mins < 1) return 'Checked just now';
  if (mins < 60) return `Checked ${mins} min ago`;
  return `Checked at ${new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
}

export const AboutTab: React.FC = () => {
  const theme = useUiStore((s) => THEMES[s.theme]);
  const currentVersion = useUpdateStore((s) => s.currentVersion);
  const status = useUpdateStore((s) => s.status);
  const info = useUpdateStore((s) => s.info);
  const lastCheckedAt = useUpdateStore((s) => s.lastCheckedAt);
  const error = useUpdateStore((s) => s.error);
  const checkForUpdates = useUpdateStore((s) => s.checkForUpdates);
  const openPopup = useUpdateStore((s) => s.openPopup);

  const checking = status === 'checking';

  return (
    <div className="space-y-5 max-w-2xl">
      <div className={`rounded-2xl border p-5 flex items-center gap-4 ${theme.surfaceBg} ${theme.border}`}>
        <img src={docusageLogo} alt="" className="w-14 h-14 rounded-2xl object-contain" />
        <div className="min-w-0">
          <div className="text-lg font-semibold tracking-tight">DocuSage</div>
          <div className={`text-xs mt-0.5 ${theme.textMuted}`}>
            Version {currentVersion} · Private AI document chat
          </div>
        </div>
      </div>

      <section className={`rounded-2xl border p-5 space-y-4 ${theme.surfaceBg} ${theme.border}`}>
        <div className="flex items-start justify-between gap-4">
          <div>
            <h3 className="text-sm font-semibold">Software updates</h3>
            <p className={`text-xs mt-1 leading-relaxed ${theme.textMuted}`}>
              DocuSage checks for new releases in the background and installs them in place, with no
              uninstalling. Your chats, documents and downloaded models are kept.
            </p>
          </div>
        </div>

        <div className={`rounded-xl border px-4 py-3 flex items-center gap-3 ${theme.subtleBg} ${theme.border}`}>
          {checking ? (
            <Loader2 className={`w-4 h-4 animate-spin ${theme.accentText}`} />
          ) : status === 'available' || status === 'ready' ? (
            <Sparkles className={`w-4 h-4 ${theme.accentText}`} />
          ) : (
            <CheckCircle2 className={`w-4 h-4 ${theme.accentText}`} />
          )}
          <div className="flex-1 min-w-0">
            <div className="text-[13px] font-medium">
              {checking
                ? 'Checking for updates…'
                : status === 'available' && info
                  ? `Version ${info.version} is available`
                  : status === 'ready' && info
                    ? `Version ${info.version} installed, restart to finish`
                    : status === 'error'
                      ? 'Couldn’t reach the update server'
                      : 'You’re on the latest version'}
            </div>
            <div className={`text-[11px] mt-0.5 ${theme.textMuted}`}>
              {status === 'error' && error ? error : formatChecked(lastCheckedAt)}
            </div>
          </div>
          {status === 'available' || status === 'ready' ? (
            <button
              type="button"
              onClick={openPopup}
              className={`px-3 py-1.5 rounded-lg text-xs ${theme.accent}`}
            >
              {status === 'ready' ? 'Restart' : 'Update'}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void checkForUpdates()}
              disabled={checking}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium disabled:opacity-50 ${theme.border} ${theme.hoverBg}`}
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Check now
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={() => void api.openExternalUrl(RELEASES_URL)}
          className={`inline-flex items-center gap-1.5 text-xs font-medium ${theme.accentText} hover:underline`}
        >
          Release notes on GitHub
          <ExternalLink className="w-3 h-3" />
        </button>
      </section>
    </div>
  );
};
