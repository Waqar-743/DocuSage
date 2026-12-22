import React from 'react';
import { X } from 'lucide-react';
import { useUiStore } from '../../stores/useUiStore';
import { Dialog, useTheme } from './ui';

const SHORTCUTS: { keys: string[]; desc: string }[] = [
  { keys: ['Alt', 'Space'], desc: 'Show or hide the Spotlight window (change it in Settings)' },
  { keys: ['Ctrl', 'K'], desc: 'Commands: switch model, find a chat, run an action' },
  { keys: ['Ctrl', 'N'], desc: 'New chat' },
  { keys: ['Ctrl', 'Shift', 'F'], desc: 'Find in files' },
  { keys: ['Ctrl', 'Shift', 'V'], desc: 'Paste the clipboard as a quote' },
  { keys: ['Shift', 'Enter'], desc: 'New line in a message' },
  { keys: ['Shift', '+'], desc: 'Make the window more solid' },
  { keys: ['Shift', '-'], desc: 'Make the window more see-through' },
  { keys: ['Ctrl', '/'], desc: 'This list' },
  { keys: ['Esc'], desc: 'Close a dialog, or hide Spotlight' },
];

export const ShortcutsModal: React.FC = () => {
  const theme = useTheme();
  const open = useUiStore((s) => s.shortcutsOpen);
  const setOpen = useUiStore((s) => s.setShortcutsOpen);
  if (!open) return null;

  return (
    <Dialog label="Keyboard Shortcuts" onClose={() => setOpen(false)} className="max-w-md">
      <div className={`flex items-center justify-between pl-5 pr-3 h-12 border-b ${theme.border}`}>
        <h2 className="text-[14px] font-semibold">Keyboard shortcuts</h2>
        <button type="button" onClick={() => setOpen(false)} aria-label="Close shortcuts" className={`p-1.5 rounded-md ${theme.textMuted} ${theme.hoverBg}`}>
          <X className="w-4 h-4" />
        </button>
      </div>
      <dl className="px-5 py-3">
        {SHORTCUTS.map((s) => (
          <div key={s.desc} className={`flex items-center justify-between gap-4 py-2 text-[13px] border-b last:border-0 ${theme.border}`}>
            <dt>{s.desc}</dt>
            <dd className="flex gap-1 shrink-0">
              {s.keys.map((k) => (
                <kbd key={k} className="ds-kbd">
                  {k}
                </kbd>
              ))}
            </dd>
          </div>
        ))}
      </dl>
      <p className={`px-5 pb-4 text-xs ${theme.textMuted}`}>
        While typing, hold Ctrl as well for the transparency keys.
      </p>
    </Dialog>
  );
};
