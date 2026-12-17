import React, { useEffect } from 'react';
import { ArrowDownToLine, ExternalLink, Loader2, RefreshCw, Sparkles, X } from 'lucide-react';
import { THEMES } from '../../lib/themes';
import { useUiStore } from '../../stores/useUiStore';
import { useUpdateStore } from '../../stores/useUpdateStore';

/** Turns release-note markdown into a few short readable lines. */
export function summarizeNotes(notes: string, max = 4): string[] {
  return notes
    .split('\n')
    .map((l) => l.replace(/^#+\s*/, '').replace(/^[-*]\s+/, '').replace(/\*\*/g, '').trim())
    .filter((l) => l.length > 0 && !/^v?\d+\.\d+/.test(l))
    .slice(0, max);
}

/**
 * Small, non-blocking card that announces a new release and installs it
 * in place (download → verify signature → install → restart).
 */
export const UpdateNotifier: React.FC = () => {
  const theme = useUiStore((s) => THEMES[s.theme]);
  const init = useUpdateStore((s) => s.init);
  const popupOpen = useUpdateStore((s) => s.popupOpen);
  const status = useUpdateStore((s) => s.status);
  const info = useUpdateStore((s) => s.info);
  const progress = useUpdateStore((s) => s.progress);
  const error = useUpdateStore((s) => s.error);
  const currentVersion = useUpdateStore((s) => s.currentVersion);
  const installUpdate = useUpdateStore((s) => s.installUpdate);
  const restartNow = useUpdateStore((s) => s.restartNow);
  const dismissPopup = useUpdateStore((s) => s.dismissPopup);
  const skipThisVersion = useUpdateStore((s) => s.skipThisVersion);

  useEffect(() => {
    init();
  }, [init]);

  if (!popupOpen || !info) return null;

  const busy = status === 'downloading' || status === 'installing';
  const highlights = summarizeNotes(info.notes);

  return (
    <div
      role="dialog"
      aria-label="Update available"
      className={`ds-pop-in fixed top-14 right-4 z-[58] w-[min(340px,calc(100vw-2rem))] rounded-2xl border shadow-2xl overflow-hidden ${theme.surfaceElevated} ${theme.border}`}
    >
      <div className="p-4">
        <div className="flex items-start gap-3">
          <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${theme.accentSoft} border`}>
            <Sparkles className="w-4.5 h-4.5" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="text-[13.5px] font-semibold leading-tight">
              {status === 'ready' ? 'Update installed' : 'A new version is ready'}
            </div>
            <div className={`text-xs mt-0.5 ${theme.textMuted}`}>
              DocuSage {info.version}
              <span className="opacity-70"> · you have {currentVersion}</span>
            </div>
          </div>
          {!busy && (
            <button
              type="button"
              onClick={dismissPopup}
              aria-label="Close update notice"
              className={`p-1 -m-1 rounded-lg ${theme.hoverBg} ${theme.textMuted}`}
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {highlights.length > 0 && status !== 'ready' && (
          <ul className={`mt-3 space-y-1 text-xs leading-relaxed ${theme.textMuted}`}>
            {highlights.map((h) => (
              <li key={h} className="flex gap-2">
                <span className={`mt-[7px] w-1 h-1 rounded-full shrink-0 ${theme.accentBg}`} />
                <span className="line-clamp-2">{h}</span>
              </li>
            ))}
          </ul>
        )}

        {status === 'ready' && (
          <p className={`mt-3 text-xs leading-relaxed ${theme.textMuted}`}>
            Restart DocuSage to start using {info.version}. Your chats, documents and models are kept.
          </p>
        )}

        {busy && (
          <div className="mt-3.5">
            <div className={`h-1.5 rounded-full overflow-hidden ${theme.progressTrack}`}>
              <div
                className={`h-full rounded-full transition-[width] duration-200 ${theme.accentBg} ${progress === null ? 'animate-pulse w-1/2' : ''}`}
                style={progress === null ? undefined : { width: `${progress}%` }}
              />
            </div>
            <div className={`mt-1.5 text-[11px] ${theme.textMuted}`}>
              {status === 'installing' ? 'Installing…' : `Downloading${progress !== null ? ` · ${progress}%` : '…'}`}
            </div>
          </div>
        )}

        {status === 'error' && error && (
          <p className="mt-3 text-[11.5px] text-rose-400 line-clamp-3">Update failed: {error}</p>
        )}
      </div>

      <div className={`px-4 py-3 border-t flex items-center justify-between gap-2 ${theme.border} ${theme.subtleBg}`}>
        {status === 'ready' ? (
          <>
            <button
              type="button"
              onClick={dismissPopup}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-medium ${theme.hoverBg} ${theme.textMuted}`}
            >
              Later
            </button>
            <button
              type="button"
              onClick={() => void restartNow()}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs ${theme.accent}`}
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Restart now
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={skipThisVersion}
              disabled={busy}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-medium disabled:opacity-40 ${theme.hoverBg} ${theme.textMuted}`}
            >
              Skip this version
            </button>
            <button
              type="button"
              onClick={() => void installUpdate()}
              disabled={busy}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs disabled:opacity-60 ${theme.accent}`}
            >
              {busy ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : info.canInstall ? (
                <ArrowDownToLine className="w-3.5 h-3.5" />
              ) : (
                <ExternalLink className="w-3.5 h-3.5" />
              )}
              {busy ? 'Updating…' : info.canInstall ? 'Update now' : 'Download update'}
            </button>
          </>
        )}
      </div>
    </div>
  );
};
