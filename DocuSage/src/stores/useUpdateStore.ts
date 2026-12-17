import { create } from 'zustand';
import * as api from '../lib/api';

/**
 * In-app updates.
 *
 * Primary path: the signed Tauri updater (`latest.json` on the GitHub release).
 * The new installer is downloaded, its signature verified, installed in place
 * and the app relaunched — no uninstall / reinstall needed.
 *
 * Fallback path: if the signed manifest can't be reached (offline mirror,
 * a release published without it), we still compare against the latest
 * GitHub release and offer a one-click download of the installer.
 */

export const RELEASES_URL = 'https://github.com/Waqar-743/DocuSage/releases/latest';
const RELEASES_API = 'https://api.github.com/repos/Waqar-743/DocuSage/releases/latest';
const SKIPPED_KEY = 'docusage.update.skipped';
const LAST_CHECK_KEY = 'docusage.update.lastCheck';
const CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;

export type UpdateStatus =
  | 'idle'
  | 'checking'
  | 'upToDate'
  | 'available'
  | 'downloading'
  | 'installing'
  | 'ready'
  | 'error';

type UpdateInfo = {
  version: string;
  notes: string;
  date: string | null;
  /** true when the signed in-app install is possible, false → open download page */
  canInstall: boolean;
  downloadUrl: string;
};

type UpdateState = {
  currentVersion: string;
  status: UpdateStatus;
  info: UpdateInfo | null;
  progress: number | null;
  error: string | null;
  popupOpen: boolean;
  lastCheckedAt: number | null;

  init: () => void;
  checkForUpdates: (opts?: { silent?: boolean }) => Promise<void>;
  installUpdate: () => Promise<void>;
  restartNow: () => Promise<void>;
  dismissPopup: () => void;
  skipThisVersion: () => void;
  openPopup: () => void;
};

// Held outside the store: the plugin's Update object is a resource handle.
let pendingUpdate: import('@tauri-apps/plugin-updater').Update | null = null;
let timer: ReturnType<typeof setInterval> | null = null;

function normalize(v: string): number[] {
  return v
    .replace(/^v/i, '')
    .split(/[.-]/)
    .slice(0, 3)
    .map((n) => Number.parseInt(n, 10) || 0);
}

export function isNewerVersion(candidate: string, current: string): boolean {
  const a = normalize(candidate);
  const b = normalize(current);
  for (let i = 0; i < 3; i++) {
    if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) > (b[i] ?? 0);
  }
  return false;
}

function readSkipped(): string | null {
  try {
    return localStorage.getItem(SKIPPED_KEY);
  } catch {
    return null;
  }
}

async function resolveCurrentVersion(): Promise<string> {
  if (api.isTauri()) {
    try {
      const { getVersion } = await import('@tauri-apps/api/app');
      return await getVersion();
    } catch {
      // fall through
    }
  }
  return __APP_VERSION__;
}

/** Browser preview only: `?desktop-preview&update-preview` simulates a release. */
function previewUpdate(current: string): UpdateInfo | null {
  if (api.isTauri() || typeof location === 'undefined') return null;
  if (!new URLSearchParams(location.search).has('update-preview')) return null;
  const [maj, min, patch] = normalize(current);
  return {
    version: `${maj}.${min}.${patch + 1}`,
    notes:
      '- Faster streaming replies and smoother scrolling\n- Refreshed workspace design with Inter typography\n- One-click in-app updates',
    date: new Date().toISOString(),
    canInstall: true,
    downloadUrl: RELEASES_URL,
  };
}

async function checkGithubFallback(current: string): Promise<UpdateInfo | null> {
  const res = await fetch(RELEASES_API, { headers: { Accept: 'application/vnd.github+json' } });
  if (!res.ok) throw new Error(`GitHub responded ${res.status}`);
  const body = (await res.json()) as {
    tag_name?: string;
    body?: string;
    published_at?: string;
    html_url?: string;
    assets?: { name: string; browser_download_url: string }[];
  };
  const tag = body.tag_name ?? '';
  if (!tag || !isNewerVersion(tag, current)) return null;
  const installer =
    body.assets?.find((a) => a.name.endsWith('-setup.exe')) ??
    body.assets?.find((a) => a.name.endsWith('.msi'));
  return {
    version: tag.replace(/^v/i, ''),
    notes: body.body ?? '',
    date: body.published_at ?? null,
    canInstall: false,
    downloadUrl: installer?.browser_download_url ?? body.html_url ?? RELEASES_URL,
  };
}

export const useUpdateStore = create<UpdateState>((set, get) => ({
  currentVersion: __APP_VERSION__,
  status: 'idle',
  info: null,
  progress: null,
  error: null,
  popupOpen: false,
  lastCheckedAt: null,

  init: () => {
    if (timer) return;
    void resolveCurrentVersion().then((v) => set({ currentVersion: v }));
    // Let the app finish booting (model load, hydration) before touching the network.
    setTimeout(() => void get().checkForUpdates({ silent: true }), 4000);
    timer = setInterval(() => void get().checkForUpdates({ silent: true }), CHECK_INTERVAL_MS);
  },

  checkForUpdates: async ({ silent = false } = {}) => {
    const { status } = get();
    if (status === 'checking' || status === 'downloading' || status === 'installing') return;
    set({ status: 'checking', error: null });

    const current = await resolveCurrentVersion();
    const now = Date.now();
    try {
      localStorage.setItem(LAST_CHECK_KEY, String(now));
    } catch {
      // ignore
    }

    let info: UpdateInfo | null = previewUpdate(current);

    if (!info && api.isTauri()) {
      try {
        const { check } = await import('@tauri-apps/plugin-updater');
        const update = await check({ timeout: 15000 });
        if (update) {
          pendingUpdate = update;
          info = {
            version: update.version,
            notes: update.body ?? '',
            date: update.date ?? null,
            canInstall: true,
            downloadUrl: RELEASES_URL,
          };
        }
      } catch {
        // Signed manifest unavailable — try the public release feed below.
        try {
          info = await checkGithubFallback(current);
        } catch (err) {
          set({ status: silent ? 'idle' : 'error', error: String(err), lastCheckedAt: now, currentVersion: current });
          return;
        }
      }
    }

    if (!info) {
      set({ status: 'upToDate', info: null, lastCheckedAt: now, currentVersion: current });
      return;
    }

    const skipped = readSkipped();
    set({
      status: 'available',
      info,
      lastCheckedAt: now,
      currentVersion: current,
      // A manual check always shows the dialog; a background one respects "skip".
      popupOpen: !silent || skipped !== info.version,
    });
  },

  installUpdate: async () => {
    const { info } = get();
    if (!info) return;

    if (!info.canInstall) {
      await api.openExternalUrl(info.downloadUrl);
      set({ popupOpen: false });
      return;
    }

    // Browser preview: simulate progress so the flow can be reviewed.
    if (!api.isTauri()) {
      set({ status: 'downloading', progress: 0 });
      for (let p = 0; p <= 100; p += 20) {
        await new Promise((r) => setTimeout(r, 120));
        set({ progress: p });
      }
      set({ status: 'ready', progress: 100 });
      return;
    }

    if (!pendingUpdate) return;
    let total = 0;
    let received = 0;
    set({ status: 'downloading', progress: 0, error: null });
    try {
      await pendingUpdate.downloadAndInstall((event) => {
        if (event.event === 'Started') {
          total = event.data.contentLength ?? 0;
        } else if (event.event === 'Progress') {
          received += event.data.chunkLength;
          set({ progress: total > 0 ? Math.min(99, Math.round((received / total) * 100)) : null });
        } else if (event.event === 'Finished') {
          set({ status: 'installing', progress: 100 });
        }
      });
      set({ status: 'ready', progress: 100 });
    } catch (err) {
      set({ status: 'error', error: String(err), progress: null });
    }
  },

  restartNow: async () => {
    if (!api.isTauri()) {
      set({ popupOpen: false, status: 'upToDate', info: null });
      return;
    }
    const { relaunch } = await import('@tauri-apps/plugin-process');
    await relaunch();
  },

  dismissPopup: () => set({ popupOpen: false }),

  skipThisVersion: () => {
    const v = get().info?.version;
    if (v) {
      try {
        localStorage.setItem(SKIPPED_KEY, v);
      } catch {
        // ignore
      }
    }
    set({ popupOpen: false });
  },

  openPopup: () => set({ popupOpen: true }),
}));
