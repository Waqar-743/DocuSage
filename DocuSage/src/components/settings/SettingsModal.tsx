import React, { useEffect, useRef } from 'react';
import { Cloud, Cpu, Database, Download, Info, Keyboard, Palette, X } from 'lucide-react';
import { THEMES } from '../../lib/themes';
import { useUiStore } from '../../stores/useUiStore';
import { useUpdateStore } from '../../stores/useUpdateStore';
import type { SettingsTab } from '../../types';
import { AboutTab } from './AboutTab';
import { AppearanceTab } from './AppearanceTab';
import { BackupTab } from './BackupTab';
import { LocalRuntimeTab } from './LocalRuntimeTab';
import { ProvidersTab } from './ProvidersTab';
import { RagContextTab } from './RagContextTab';
import { ShortcutsTab } from './ShortcutsTab';

type TabDef = { id: SettingsTab; label: string; description: string; icon: React.ReactNode };

const GROUPS: { title: string; tabs: TabDef[] }[] = [
  {
    title: 'AI models',
    tabs: [
      {
        id: 'localRuntime',
        label: 'Offline models',
        description: 'Download and run private models on this computer, with no internet needed.',
        icon: <Cpu className="w-4 h-4" />,
      },
      {
        id: 'providers',
        label: 'Providers',
        description: 'Connect cloud AI with your own API keys, stored in the OS keyring.',
        icon: <Cloud className="w-4 h-4" />,
      },
      {
        id: 'ragContext',
        label: 'RAG & Context',
        description: 'Tune how documents are chunked, searched and sent to the model.',
        icon: <Database className="w-4 h-4" />,
      },
    ],
  },
  {
    title: 'App',
    tabs: [
      {
        id: 'appearance',
        label: 'Appearance',
        description: 'Themes, colors and window transparency.',
        icon: <Palette className="w-4 h-4" />,
      },
      {
        id: 'shortcuts',
        label: 'Shortcuts & Tray',
        description: 'Global hotkey, launch at login and tray behavior.',
        icon: <Keyboard className="w-4 h-4" />,
      },
      {
        id: 'backup',
        label: 'Export & Backup',
        description: 'Export chats as Markdown or back up everything to a file.',
        icon: <Download className="w-4 h-4" />,
      },
      {
        id: 'about',
        label: 'About & Updates',
        description: 'Version info and one-click updates.',
        icon: <Info className="w-4 h-4" />,
      },
    ],
  },
];

const ALL_TABS = GROUPS.flatMap((g) => g.tabs);

export const SettingsModal: React.FC = () => {
  const open = useUiStore((s) => s.settingsOpen);
  const close = useUiStore((s) => s.closeSettings);
  const tab = useUiStore((s) => s.settingsTab);
  const setTab = useUiStore((s) => s.setSettingsTab);
  const theme = useUiStore((s) => THEMES[s.theme]);
  const updateAvailable = useUpdateStore((s) => s.status === 'available' || s.status === 'ready');
  const contentRef = useRef<HTMLDivElement | null>(null);

  // Each tab starts at the top instead of inheriting the previous scroll offset.
  useEffect(() => {
    contentRef.current?.scrollTo({ top: 0 });
  }, [tab]);

  if (!open) return null;

  const active = ALL_TABS.find((t) => t.id === tab) ?? ALL_TABS[0];

  return (
    <div
      className="ds-fade-in fixed inset-0 z-50 bg-black/55 backdrop-blur-[3px] flex items-center justify-center p-3 sm:p-6"
      onClick={close}
      role="dialog"
      aria-label="Settings"
    >
      <div
        className={`ds-pop-in w-full max-w-5xl h-[86vh] max-h-[760px] rounded-2xl border shadow-2xl flex flex-col sm:flex-row overflow-hidden ${theme.surfaceElevated} ${theme.border} ${theme.text}`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Left navigation */}
        <nav
          aria-label="Settings sections"
          className={`sm:w-60 shrink-0 border-b sm:border-b-0 sm:border-r p-2 sm:p-3 flex sm:flex-col gap-1 overflow-x-auto sm:overflow-y-auto ${theme.sidebarBg} ${theme.border}`}
        >
          <div className="hidden sm:block px-2.5 pt-1 pb-3">
            <div className="text-[15px] font-semibold tracking-tight">Settings</div>
          </div>
          {GROUPS.map((group) => (
            <div key={group.title} className="contents sm:block sm:mb-3">
              <div className="hidden sm:block ds-eyebrow px-2.5 pb-1.5">{group.title}</div>
              <div className="contents sm:flex sm:flex-col sm:gap-0.5">
                {group.tabs.map((item) => {
                  const isActive = tab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setTab(item.id)}
                      aria-current={isActive ? 'page' : undefined}
                      className={`relative flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[13px] shrink-0 transition-colors ${
                        isActive ? `${theme.subtleBg} font-semibold` : `${theme.textMuted} ${theme.hoverBg}`
                      }`}
                    >
                      {isActive && (
                        <span className={`hidden sm:block absolute left-0 top-2 bottom-2 w-[3px] rounded-full ${theme.accentBg}`} />
                      )}
                      <span className={isActive ? theme.accentText : ''}>{item.icon}</span>
                      <span>{item.label}</span>
                      {item.id === 'about' && updateAvailable && (
                        <span className={`ml-auto w-2 h-2 rounded-full ${theme.accentBg}`} aria-label="Update available" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        {/* Tab content */}
        <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
          <div className={`flex items-start justify-between gap-4 px-6 pt-5 pb-4 border-b ${theme.border}`}>
            <div className="min-w-0">
              <h2 className="text-lg font-semibold tracking-tight">{active.label}</h2>
              <p className={`text-xs mt-0.5 ${theme.textMuted}`}>{active.description}</p>
            </div>
            <button
              type="button"
              onClick={close}
              aria-label="Close Settings"
              title="Close (Esc)"
              className={`p-1.5 rounded-lg transition-colors ${theme.hoverBg}`}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div ref={contentRef} className="flex-1 overflow-y-auto px-6 py-5">
            {tab === 'providers' && <ProvidersTab />}
            {tab === 'localRuntime' && <LocalRuntimeTab />}
            {tab === 'ragContext' && <RagContextTab />}
            {tab === 'appearance' && <AppearanceTab />}
            {tab === 'shortcuts' && <ShortcutsTab />}
            {tab === 'backup' && <BackupTab />}
            {tab === 'about' && <AboutTab />}
          </div>
        </div>
      </div>
    </div>
  );
};
