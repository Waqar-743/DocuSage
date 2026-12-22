import { useCallback } from 'react';
import { open } from '@tauri-apps/plugin-dialog';
import * as api from '../lib/api';
import { useChatStore } from '../stores/useChatStore';
import { useDocumentStore } from '../stores/useDocumentStore';
import { useUiStore } from '../stores/useUiStore';

/** Indexes files and attaches each one to a chat as soon as it is ready. */
export async function indexAndAttach(paths: string[], chatId: string): Promise<void> {
  const { ingestFile } = useDocumentStore.getState();
  for (const p of paths) {
    const doc = await ingestFile(p);
    if (doc) useChatStore.getState().attachDocToChat(chatId, doc.path);
  }
}

/** Opens the native file picker, then indexes and attaches the chosen files to the active chat. */
export function useAttachFiles(): () => Promise<void> {
  return useCallback(async () => {
    const chatId = useChatStore.getState().getActiveChat().id;
    const extensions = useDocumentStore.getState().allowedExtensions;
    await api.setAssistantFocusGuard({ dialogOpen: true });
    try {
      const selected = await open({
        multiple: true,
        filters: [{ name: 'Documents, notes and code', extensions }],
      });
      if (!selected) return;
      await indexAndAttach(Array.isArray(selected) ? selected : [selected], chatId);
    } catch (err) {
      useUiStore.getState().pushToast('error', `Couldn't open the file picker: ${String(err)}`);
    } finally {
      await api.setAssistantFocusGuard({ dialogOpen: false });
    }
  }, []);
}
