import { create } from 'zustand';
import * as api from '../lib/api';

/**
 * Update notices.
 *
 * The backend asks GitHub for the latest release and the user downloads the
 * installer from the release page. Installing in place stays off until
 * releases are signed (see docs/planning/PROGRESS.md).
 */

export const RELEASES_URL = 'https://github.com/Waqar-743/DocuSage/releases/latest';
const SKIPPED_KEY = 'docusage.update.skipped';
const CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;

export type UpdateStatus = 'idle' | 'checking' | 'upToDate' | 'available' | 'error';

type UpdateState = {
  currentVersion: string;
  status: UpdateStatus;
  info: { version: string } | null;
  error: string | null;
  popupOpen: boolean;
  lastCheckedAt: number | null;

  init: () => void;
  checkForUpdates: (opts?: { silent?: boolean }) => Promise<void>;
  openDownloadPage: () => Promise<void>;
  dismissPopup: () => void;
  skipThisVersion: () => void;
  openPopup: () => void;
};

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

/** Reads the release version out of the backend's answer, or null when there is none to offer. */
export function releaseFrom(message: string): string | null {
  return /Latest GitHub release: v?(\d+\.\d+\.\d+\S*?)\.?(?:\s|$)/i.exec(message)?.[1] ?? null;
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

export const useUpdateStore = create<UpdateState>((set, get) => ({
  currentVersion: __APP_VERSION__,
  status: 'idle',
  info: null,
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
    if (get().status === 'checking') return;
    const before = get().status;
    try {
      if (silent && (await api.getNetworkMode()) === 'strictOffline') return;
      set({ status: 'checking', error: null });
      const currentVersion = await resolveCurrentVersion();
      const version = releaseFrom(await api.checkForUpdates());
      if (!version || !isNewerVersion(version, currentVersion)) {
        set({ status: 'upToDate', info: null, currentVersion, lastCheckedAt: Date.now() });
        return;
      }
      set({
        status: 'available',
        info: { version },
        currentVersion,
        lastCheckedAt: Date.now(),
        // A manual check always shows the notice; a background one respects "skip".
        popupOpen: !silent || readSkipped() !== version,
      });
    } catch (err) {
      // A background check that fails leaves whatever was known before.
      set(silent ? { status: before } : { status: 'error', error: String(err) });
    }
  },

  openDownloadPage: async () => {
    try {
      await api.openExternalUrl(RELEASES_URL);
      set({ popupOpen: false });
    } catch (err) {
      set({ error: String(err) });
    }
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
