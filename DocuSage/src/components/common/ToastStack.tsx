import React from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { useChatStore } from '../../stores/useChatStore';
import { useUiStore } from '../../stores/useUiStore';
import { useTheme } from './ui';

export const ToastStack: React.FC = () => {
  const theme = useTheme();
  const toasts = useUiStore((s) => s.toasts);
  const dismiss = useUiStore((s) => s.dismissToast);

  // Never cover what is about to be sent, or where to.
  const reviewing = useChatStore((s) => s.pendingPlans.length > 0);

  if (toasts.length === 0 || reviewing) return null;

  return (
    <div className="fixed top-14 left-1/2 -translate-x-1/2 z-[60] flex flex-col gap-2 w-[min(360px,calc(100vw-2rem))] pointer-events-none">
      {toasts.map((t) => {
        const Icon = t.kind === 'error' ? AlertCircle : t.kind === 'success' ? CheckCircle2 : Info;
        const tone =
          t.kind === 'error' ? 'text-rose-500' : t.kind === 'success' ? theme.accentText : theme.textMuted;
        return (
          <div
            key={t.id}
            role={t.kind === 'error' ? 'alert' : 'status'}
            className={`ds-pop-in pointer-events-auto flex items-start gap-2.5 pl-3 pr-2 py-2.5 rounded-lg border shadow-lg text-[13px] ${theme.surfaceElevated} ${theme.text} ${
              t.kind === 'error' ? 'border-rose-500/50' : theme.border
            }`}
          >
            <Icon className={`w-4 h-4 shrink-0 mt-0.5 ${tone}`} />
            <div className="flex-1 min-w-0">
              <span className="block leading-snug">{t.message}</span>
              {t.action && (
                <button
                  type="button"
                  onClick={() => {
                    t.action?.onClick();
                    dismiss(t.id);
                  }}
                  className={`mt-1.5 text-[13px] font-medium hover:underline ${theme.accentText}`}
                >
                  {t.action.label}
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => dismiss(t.id)}
              aria-label="Dismiss notification"
              className={`p-0.5 rounded shrink-0 ${theme.textMuted} ${theme.hoverBg}`}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
