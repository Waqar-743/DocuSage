import type { AiProviderConfig } from '../types';
import { isMajorCloudKind } from '../lib/catalog';
import { useDocumentStore } from '../stores/useDocumentStore';
import { useProviderStore } from '../stores/useProviderStore';

const LOOPBACK = /^(https?:\/\/)?(localhost|127\.\d+\.\d+\.\d+|\[::1\])(:\d+)?(\/|$)/i;

export type AnswerRoute = {
  /** True when the question and any document text stay on this computer. */
  onDevice: boolean;
  /** Where the answer is produced, for sentences like "Sends … to {destination}". */
  destination: string;
  /** A model is selected and usable without further setup. */
  ready: boolean;
  /** Offline-only mode is on and the selected service is not the built-in model. */
  blocked: boolean;
};

export function serviceRoute(service: AiProviderConfig) {
  if (service.provider === 'local') return { onDevice: true, destination: 'this computer' };
  try {
    const url = new URL(service.baseUrl ?? '');
    return { onDevice: LOOPBACK.test(url.href), destination: url.host };
  } catch {
    // The backend rejects missing or invalid service addresses.
    return { onDevice: false, destination: service.name };
  }
}

/** Describes where the next message will be answered, so the UI can say it plainly. */
export function useAnswerRoute(): AnswerRoute {
  const providers = useProviderStore((s) => s.providers);
  const activeProviderId = useProviderStore((s) => s.activeProviderId);
  const runtimeStatus = useProviderStore((s) => s.runtimeStatus);
  const connectedModel = useProviderStore((s) => s.connectedModel);
  const downloadedModels = useProviderStore((s) => s.downloadedModels);

  const offlineOnly = useDocumentStore((s) => s.networkMode === 'strictOffline');
  const active = providers.find((p) => p.id === activeProviderId);
  if (!active || active.provider === 'local') {
    const hasChatModel = downloadedModels.some((m) => !/embed|bge-/i.test(m.filename));
    return {
      onDevice: true,
      destination: 'this computer',
      blocked: false,
      ready: Boolean((runtimeStatus.running && (connectedModel || runtimeStatus.loadedModel)) || hasChatModel),
    };
  }

  return {
    ...serviceRoute(active),
    blocked: offlineOnly,
    ready: Boolean(!offlineOnly && active.enabled && (active.apiKeySet || !isMajorCloudKind(active.provider))),
  };
}
