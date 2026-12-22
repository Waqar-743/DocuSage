import React, { useEffect, useRef, useState } from 'react';
import { THEMES } from '../../lib/themes';
import { useUiStore } from '../../stores/useUiStore';

export function useTheme() {
  return useUiStore((s) => THEMES[s.theme]);
}

/** Square icon button with an optional text label that hides on narrow layouts. */
export const IconButton: React.FC<
  React.ButtonHTMLAttributes<HTMLButtonElement> & { active?: boolean; label?: string; showLabel?: boolean }
> = ({ active, label, showLabel = false, className = '', children, ...rest }) => {
  const theme = useTheme();
  return (
    <button
      type="button"
      title={rest.title ?? label}
      aria-label={rest['aria-label'] ?? label}
      {...rest}
      className={`inline-flex items-center justify-center gap-1.5 h-8 min-w-8 px-2 rounded-md text-[13px] transition-colors disabled:opacity-45 ${
        active ? `${theme.subtleBg} ${theme.text}` : `${theme.textMuted} ${theme.hoverBg}`
      } ${className}`}
    >
      {children}
      {showLabel && label && <span>{label}</span>}
    </button>
  );
};

/**
 * Destructive action that asks once more in place: the first click turns the
 * button into "Delete", a second click within three seconds performs it.
 */
export const ConfirmButton: React.FC<{
  label: string;
  confirmLabel?: string;
  onConfirm: () => void;
  className?: string;
  children: React.ReactNode;
}> = ({ label, confirmLabel = 'Delete', onConfirm, className = '', children }) => {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), 3000);
    return () => clearTimeout(t);
  }, [armed]);

  return (
    <button
      type="button"
      aria-label={armed ? `${confirmLabel}: ${label}` : label}
      title={armed ? 'Click again to confirm' : label}
      onClick={(e) => {
        e.stopPropagation();
        if (armed) {
          setArmed(false);
          onConfirm();
        } else {
          setArmed(true);
        }
      }}
      onBlur={() => setArmed(false)}
      className={
        armed
          ? 'h-7 px-2 rounded-md bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold shrink-0'
          : className
      }
    >
      {armed ? confirmLabel : children}
    </button>
  );
};

export const Switch: React.FC<{
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  description?: React.ReactNode;
  disabled?: boolean;
}> = ({ checked, onChange, label, description, disabled }) => {
  const theme = useTheme();
  return (
    <label className={`flex items-start justify-between gap-4 py-3 ${disabled ? 'opacity-55' : 'cursor-pointer'}`}>
      <span className="min-w-0">
        <span className="block text-[13px] font-medium">{label}</span>
        {description && <span className={`block text-xs mt-0.5 leading-relaxed ${theme.textMuted}`}>{description}</span>}
      </span>
      <span className="relative shrink-0 mt-0.5">
        <input
          type="checkbox"
          role="switch"
          checked={checked}
          disabled={disabled}
          onChange={(e) => onChange(e.target.checked)}
          className="peer sr-only"
        />
        <span
          aria-hidden="true"
          className={`block w-9 h-5 rounded-full transition-colors peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 ${
            checked ? theme.accentBg : theme.progressTrack
          }`}
        />
        <span
          aria-hidden="true"
          className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform ${
            checked ? 'translate-x-4' : ''
          }`}
        />
      </span>
    </label>
  );
};

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Modal shell: dims the app, keeps keyboard focus inside, and returns focus to
 * whatever opened it. Escape is handled globally in App so layered dialogs
 * close one at a time.
 */
export const Dialog: React.FC<{
  label: string;
  onClose: () => void;
  className?: string;
  position?: 'center' | 'top';
  children: React.ReactNode;
}> = ({ label, onClose, className = '', position = 'center', children }) => {
  const theme = useTheme();
  const panelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const panel = panelRef.current;
    if (panel && !panel.contains(document.activeElement)) {
      const first = panel.querySelector<HTMLElement>('[autofocus], [data-autofocus]') ?? panel.querySelector<HTMLElement>(FOCUSABLE);
      (first ?? panel).focus();
    }
    return () => {
      if (opener && document.contains(opener)) opener.focus();
    };
  }, []);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== 'Tab' || !panelRef.current) return;
    const items = Array.from(panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
      (el) => el.offsetParent !== null || el === document.activeElement,
    );
    if (items.length === 0) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  return (
    <div
      className={`ds-fade-in fixed inset-0 z-50 bg-black/50 flex justify-center p-3 sm:p-6 ${
        position === 'top' ? 'items-start pt-[12vh]' : 'items-center'
      }`}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        tabIndex={-1}
        onKeyDown={onKeyDown}
        className={`ds-pop-in w-full rounded-xl border shadow-2xl overflow-hidden outline-none ${theme.surfaceElevated} ${theme.border} ${theme.text} ${className}`}
      >
        {children}
      </div>
    </div>
  );
};
