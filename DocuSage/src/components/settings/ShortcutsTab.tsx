import React, { useEffect, useState } from 'react';
import { useUiStore } from '../../stores/useUiStore';
import type { AssistantSettings } from '../../types';
import { Switch, useTheme } from '../common/ui';

/** Window and startup behaviour. Switches apply at once; the hotkey is saved explicitly. */
export const ShortcutsTab: React.FC = () => {
  const theme = useTheme();
  const settings = useUiStore((s) => s.assistantSettings);
  const autostartEnabled = useUiStore((s) => s.autostartEnabled);
  const saveAssistantSettings = useUiStore((s) => s.saveAssistantSettings);
  const setAutostart = useUiStore((s) => s.setAutostart);

  const [shortcut, setShortcut] = useState(settings.globalShortcut);
  useEffect(() => setShortcut(settings.globalShortcut), [settings.globalShortcut]);

  const apply = (patch: Partial<AssistantSettings>) => void saveAssistantSettings({ ...settings, ...patch });
  const shortcutChanged = shortcut.trim() !== settings.globalShortcut && shortcut.trim().length > 0;
  const card = `rounded-lg border px-4 ${theme.border} ${theme.surfaceBg}`;

  return (
    <div className="max-w-2xl space-y-5">
      <form
        className={`${card} py-3`}
        onSubmit={(e) => {
          e.preventDefault();
          if (shortcutChanged) apply({ globalShortcut: shortcut.trim() });
        }}
      >
        <label htmlFor="ds-hotkey" className="block text-[13px] font-medium">
          Spotlight hotkey
        </label>
        <p className={`text-xs mt-0.5 mb-2 ${theme.textMuted}`}>
          Press it anywhere in Windows to open DocuSage next to your cursor. For example Alt+Space, Ctrl+Space or Ctrl+Shift+K.
        </p>
        <div className="flex gap-2">
          <input
            id="ds-hotkey"
            value={shortcut}
            onChange={(e) => setShortcut(e.target.value)}
            placeholder="Alt+Space"
            className={`flex-1 min-w-0 h-8 rounded-md border px-2.5 text-[13px] font-mono ${theme.inputBg} ${theme.border}`}
          />
          <button type="submit" disabled={!shortcutChanged} className={`h-8 px-3.5 rounded-md text-[13px] font-medium disabled:opacity-45 ${theme.accent}`}>
            Save hotkey
          </button>
        </div>
      </form>

      <div className={`${card} ds-divide`}>
        <Switch
          checked={autostartEnabled}
          onChange={(on) => void setAutostart(on)}
          label="Start with Windows"
          description="Opens quietly in the tray when you sign in, so the hotkey works straight away."
        />
        <Switch
          checked={settings.autoHideOnBlur}
          onChange={(on) => apply({ autoHideOnBlur: on })}
          label="Hide Spotlight when you click elsewhere"
          description="Not while it is pinned, a file picker is open, or Settings is open."
        />
        <Switch
          checked={settings.hideOnClose}
          onChange={(on) => apply({ hideOnClose: on })}
          label="Keep running in the tray when closed"
          description="Closing the window hides it instead of quitting. Quit from the tray icon."
        />
      </div>
    </div>
  );
};
