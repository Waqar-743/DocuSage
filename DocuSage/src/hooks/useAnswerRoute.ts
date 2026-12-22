import { isMajorCloudKind } from '../lib/catalog';
import { useProviderStore } from '../stores/useProviderStore';

const LOOPBACK = /^(https?:\/\/)?(localhost|127\.\d+\.\d+\.\d+|\[::1\])(:\d+)?(\/|$)/i;

export type AnswerRoute = {
  /** True when the question and any document text stay on this computer. */
  onDevice: boolean;
  /** Where the answer is produced, for sentences like "Sends … to {destination}". */
  destination: string;
  /** A model is selected and usable without further setup. */
  ready: boolean;
};

/** Describes where the next message will be answered, so the UI can say it plainly. */
export function useAnswerRoute(): AnswerRoute {
  const providers = useProviderStore((s) => s.providers);
  const activeProviderId = useProviderStore((s) => s.activeProviderId);
  const runtimeStatus = useProviderStore((s) => s.runtimeStatus);
  const connectedModel = useProviderStore((s) => s.connectedModel);
  const downloadedModels = useProviderStore((s) => s.downloadedModels);

  const active = providers.find((p) => p.id === activeProviderId);
  if (!active || active.provider === 'local') {
    const hasChatModel = downloadedModels.some((m) => !/embed|bge-/i.test(m.filename));
    return {
      onDevice: true,
      destination: 'this computer',
      ready: Boolean((runtimeStatus.running && (connectedModel || runtimeStatus.loadedModel)) || hasChatModel),
    };
  }

  const loopback =
    active.provider === 'ollamaLocal' || active.provider === 'lmStudio' || LOOPBACK.test(active.baseUrl ?? '');
  return {
    onDevice: loopback,
    destination: loopback ? 'this computer' : active.name,
    ready: Boolean(active.enabled && (active.apiKeySet || !isMajorCloudKind(active.provider))),
  };
}
