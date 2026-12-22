import React, { useEffect } from 'react';
import { ExternalLink, X } from 'lucide-react';
import { explainError } from '../../lib/explain';
import { useUpdateStore } from '../../stores/useUpdateStore';
import { useTheme } from './ui';

/** Small, non-blocking card that says a newer version can be downloaded. */
export const UpdateNotifier: React.FC = () => {
  const theme = useTheme();
  const init = useUpdateStore((s) => s.init);
  const popupOpen = useUpdateStore((s) => s.popupOpen);
  const info = useUpdateStore((s) => s.info);
  const error = useUpdateStore((s) => s.error);
  const currentVersion = useUpdateStore((s) => s.currentVersion);
  const openDownloadPage = useUpdateStore((s) => s.openDownloadPage);
  const dismissPopup = useUpdateStore((s) => s.dismissPopup);
  const skipThisVersion = useUpdateStore((s) => s.skipThisVersion);

  useEffect(() => {
    init();
  }, [init]);

  if (!popupOpen || !info) return null;

  return (
    <section
      aria-label="Update available"
      className={`ds-pop-in fixed top-14 right-4 z-[45] w-[min(320px,calc(100vw-2rem))] rounded-xl border shadow-xl overflow-hidden ${theme.surfaceElevated} ${theme.border}`}
    >
      <div className="flex items-start gap-3 px-4 pt-3.5 pb-3">
        <div className="flex-1 min-w-0">
          <h2 className="text-[13.5px] font-semibold">DocuSage {info.version} is out</h2>
          <p className={`mt-0.5 text-xs leading-relaxed ${theme.textMuted}`}>
            You have {currentVersion}. Download the installer from the release page and run it. Your chats, files and
            models are kept.
          </p>
          {error && <p className="mt-1.5 text-xs text-rose-500">{explainError(error).detail}</p>}
        </div>
        <button
          type="button"
          onClick={dismissPopup}
          aria-label="Close update notice"
          className={`p-1 rounded-md ${theme.hoverBg} ${theme.textMuted}`}
        >
          <X className="w-4 h-4" />
        </button>
      </div>
      <div className={`flex items-center justify-end gap-2 px-4 py-2.5 border-t ${theme.border}`}>
        <button type="button" onClick={skipThisVersion} className={`h-8 px-3 rounded-md text-[13px] ${theme.hoverBg} ${theme.textMuted}`}>
          Skip this version
        </button>
        <button
          type="button"
          onClick={() => void openDownloadPage()}
          className={`inline-flex items-center gap-1.5 h-8 px-3 rounded-md text-[13px] ${theme.accent}`}
        >
          Open download page
          <ExternalLink className="w-3.5 h-3.5" />
        </button>
      </div>
    </section>
  );
};
