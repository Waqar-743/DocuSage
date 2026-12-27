import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import App from './App';
import * as api from './lib/api';
import { useChatStore } from './stores/useChatStore';
import { useDocumentStore } from './stores/useDocumentStore';
import { useProviderStore } from './stores/useProviderStore';
import { useUiStore } from './stores/useUiStore';
import { isNewerVersion, releaseFrom } from './stores/useUpdateStore';
import type { ChatPlan } from './types';

const events = vi.hoisted(() => new Map<string, (event: { payload: unknown }) => void>());

vi.mock('@tauri-apps/plugin-dialog', () => ({ open: vi.fn() }));
vi.mock('@tauri-apps/api/event', () => ({
  listen: vi.fn(async (name: string, callback: (event: { payload: unknown }) => void) => {
    events.set(name, callback);
    return () => {
      events.delete(name);
    };
  }),
}));

vi.mock('./lib/api', async (original) => {
  const real = await original<typeof api>();
  return {
    ...real,
    isTauri: () => true,
    listDownloadedModels: vi.fn(async () => [
      { filename: 'test.gguf', path: '/tmp/test.gguf', sizeBytes: 100 },
    ]),
    listAiProviderConfigs: vi.fn(async () => ({
      activeProviderId: 'local',
      secureStorageAvailable: true,
      askBeforeOnline: false,
      providers: [
        {
          id: 'local',
          name: 'Built-in Local (GGUF)',
          provider: 'local' as const,
          enabled: true,
          baseUrl: null,
          model: null,
          organization: null,
          project: null,
          timeoutSecs: 60,
          temperature: 0.3,
          apiKeySet: false,
          options: {},
        },
      ],
    })),
    getLocalRuntimeStatus: vi.fn(async () => ({
      installed: true,
      binaryPath: 'built-in (isolated llama.cpp worker)',
      running: true,
      port: null,
      baseUrl: null,
      loadedModel: 'test.gguf',
      loadedModelPath: '/tmp/test.gguf',
      embeddingRunning: false,
      embeddingPort: null,
      embeddingModel: null,
      detectedBackend: 'isolated-cpu',
      platformSummary: 'linux-x86_64 (cpu)',
      version: 'llama.cpp (isolated worker)',
    })),
    getAssistantStatus: vi.fn(async () => ({
      isVisible: true,
      isPinned: false,
      autostartEnabled: false,
      settings: { ...real.ASSISTANT_SETTINGS_DEFAULTS, windowMode: 'dashboard' as const },
      platform: {
        platform: 'linux',
        startupHidden: '',
        taskbarHidden: '',
        altTabHidden: '',
        focusNotes: '',
      },
    })),
    listIndexedDocuments: vi.fn(async () => []),
    listPartialDownloads: vi.fn(async () => []),
    getAllowedExtensions: vi.fn(async () => [...real.DEFAULT_ALLOWED_EXTENSIONS]),
    getRagConfig: vi.fn(async () => ({
      ...real.RAG_CONFIG_DEFAULTS,
      embedding: { ...real.RAG_CONFIG_DEFAULTS.embedding },
    })),
    getConnectedModel: vi.fn(async () => 'test.gguf'),
    getModelsDir: vi.fn(async () => '/tmp/models'),
    chatSend: vi.fn(),
    prepareChat: vi.fn(),
    agreeChatService: vi.fn(async () => {}),
    saveAiProviderConfig: vi.fn(),
    setAskBeforeOnline: vi.fn(async () => {}),
    confirmChat: vi.fn(),
    checkForUpdates: vi.fn(async () => 'You are using the latest release (3.0.0).'),
    openExternalUrl: vi.fn(async () => {}),
    stopChat: vi.fn(async () => {}),
    hideAssistantWindow: vi.fn(async () => {}),
    setAssistantFocusGuard: vi.fn(async () => {}),
    deleteDocument: vi.fn(async () => {}),
    saveRagConfig: vi.fn(async () => {}),
  };
});

beforeEach(() => {
  vi.clearAllMocks();
  events.clear();
  localStorage.clear();
  localStorage.setItem(
    'docusage:app-state:v1',
    JSON.stringify({
      mode: 'general',
      theme: 'dark',
      generalChats: [{ id: 'first', name: 'First chat', messages: [] }],
      selectedGeneralChatId: 'first',
      documents: [],
      drafts: {},
      scrollPositions: {},
    }),
  );
  useChatStore.getState().resetFromStorage();
  useDocumentStore.setState({ documents: [], ingestingPaths: {}, latestTelemetry: null, telemetryHistory: [] });
  useProviderStore.setState({
    providers: [],
    activeProviderId: 'local',
    connectedModel: 'test.gguf',
    partialDownloads: [],
    modelDownloads: {},
    verificationByProvider: {},
    modelsByProvider: {},
    isConnectingModel: false,
    isConnectingEmbedding: false,
    isTestingLocalModel: false,
    localTestResult: null,
    localSetup: {
      stage: 'idle',
      modelName: '',
      filename: '',
      kind: 'chat',
      percent: 0,
      message: '',
      error: null,
    },
  });
  useUiStore.setState({
    theme: 'dark',
    appOpacity: 1,
    windowMode: 'dashboard',
    settingsOpen: false,
    settingsTab: 'providers',
    highlightedProviderKind: null,
    selectedLocalModelId: null,
    commandPaletteOpen: false,
    shortcutsOpen: false,
    compareOpen: false,
    ragDebugOpen: false,
    filesView: null,
    readerId: null,
    removeFilePath: null,
    sidebarTab: 'chats',
    toasts: [],
  });
});

async function ready() {
  render(<App />);
  await waitFor(() => expect(screen.getByRole('textbox', { name: 'Message' })).toBeTruthy());
}

test('streamed reply stays isolated to its originating chat when switching sessions', async () => {
  let finish!: (res: api.ChatSendResponse) => void;
  vi.mocked(api.chatSend).mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );

  await ready();
  fireEvent.change(screen.getByRole('textbox', { name: 'Message' }), {
    target: { value: 'Explain my notes' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Send message' }));
  await waitFor(() => expect(api.chatSend).toHaveBeenCalledTimes(1));

  const requestId = vi.mocked(api.chatSend).mock.calls[0][0].requestId;
  fireEvent.click(screen.getByRole('button', { name: 'New Chat' }));

  await act(async () => {
    events.get('chat-token')?.({ payload: { requestId, token: 'Partial', done: false } });
    finish({
      reply: 'A complete answer',
      stopped: false,
      telemetry: { requestId, mode: 'none', estimatedTokens: 0, totalChars: 0, documentCount: 0, citations: [] },
    });
  });

  expect(screen.queryByText('A complete answer')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'First chat' }));
  expect(screen.getByText('A complete answer')).toBeTruthy();
});

test('rapid sends create only one backend request', async () => {
  vi.mocked(api.chatSend).mockImplementation(() => new Promise(() => {}));
  await ready();
  const message = screen.getByRole('textbox', { name: 'Message' });
  fireEvent.change(message, { target: { value: 'One question' } });
  fireEvent.keyDown(message, { key: 'Enter' });
  fireEvent.keyDown(message, { key: 'Enter' });
  await waitFor(() => expect(api.chatSend).toHaveBeenCalledTimes(1));
});

test('online settings explain the address before saving and let users opt into review', async () => {
  await ready();
  fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
  fireEvent.click(screen.getByRole('button', { name: 'Online services' }));
  const toggle = screen.getByRole('switch', { name: /Ask me before every online message/ }) as HTMLInputElement;
  expect(toggle.checked).toBe(false);
  fireEvent.click(toggle);
  await waitFor(() => expect(toggle.checked).toBe(true));
  expect(api.setAskBeforeOnline).toHaveBeenCalledWith(true);
  const notice = screen.getByText('https://api.openai.com/v1').parentElement!;
  expect(notice.textContent).toContain('earlier messages');
  expect(notice.textContent).toContain('whole file');
  fireEvent.click(screen.getByRole('button', { name: 'Add Custom Provider' }));
  fireEvent.change(screen.getByLabelText('Base URL'), { target: { value: 'https://custom.example/v2' } });
  expect(screen.getByText('https://custom.example/v2').parentElement?.textContent).toContain('attached files');
  vi.mocked(api.saveAiProviderConfig).mockResolvedValueOnce({
    ...useProviderStore.getState().providers[0], id: 'custom', provider: 'ollamaLocal', baseUrl: 'https://custom.example/v2',
  });
  // The test DOM checks range steps with floating-point remainder, so 0.3 fails a 0.05 step.
  fireEvent.change(screen.getByRole('slider', { name: /Temperature/ }), { target: { value: '0' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save Provider' }));
  await waitFor(() => expect(api.saveAiProviderConfig).toHaveBeenCalledWith(expect.objectContaining({
    baseUrl: 'https://custom.example/v2', agreeToAddress: 'https://custom.example/v2', enabled: true,
  })));
});

test('Escape closes settings without hiding the assistant', async () => {
  await ready();
  fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
  expect(screen.getByRole('dialog', { name: 'Settings' })).toBeTruthy();
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(screen.queryByRole('dialog', { name: 'Settings' })).toBeNull();
  expect(api.hideAssistantWindow).not.toHaveBeenCalled();
});

test('document search reset surfaces storage failure instead of claiming success', async () => {
  vi.mocked(api.saveRagConfig).mockRejectedValueOnce('Disk full');
  await ready();
  fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
  fireEvent.click(screen.getByRole('button', { name: 'Document search' }));
  fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
  expect(await screen.findByText('Failed to reset RAG settings: Disk full')).toBeTruthy();
  expect(screen.queryByText('Back to the recommended settings.')).toBeNull();
});

test('deleting an indexed document removes it from backend and UI', async () => {
  vi.mocked(api.listIndexedDocuments).mockResolvedValueOnce([
    {
      id: '/tmp/guide.pdf',
      path: '/tmp/guide.pdf',
      name: 'guide.pdf',
      chunkCount: 3,
      charCount: 1400,
      embeddingModel: null,
      hasEmbeddings: false,
      updatedAt: 1,
    },
  ]);
  await ready();
  fireEvent.click(screen.getByRole('tab', { name: /Docs/ }));
  const remove = await screen.findByRole('button', { name: 'Delete document guide.pdf' });
  fireEvent.click(remove);
  // First click only asks for confirmation.
  expect(api.deleteDocument).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Remove file' }));
  await waitFor(() => expect(api.deleteDocument).toHaveBeenCalledWith('/tmp/guide.pdf'));
  expect(screen.queryByText('guide.pdf')).toBeNull();
});

test('deleting a chat asks for confirmation first', async () => {
  await ready();
  fireEvent.click(screen.getByRole('button', { name: 'Delete chat First chat' }));
  expect(screen.getByRole('button', { name: 'First chat' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Delete: Delete chat First chat' }));
  await waitFor(() => expect(screen.queryByRole('button', { name: 'First chat' })).toBeNull());
});

test('removing a document detaches it from every chat that used it', async () => {
  vi.mocked(api.listIndexedDocuments).mockResolvedValueOnce([
    { id: '/tmp/a.md', path: '/tmp/a.md', name: 'a.md', chunkCount: 1, charCount: 10, embeddingModel: null, hasEmbeddings: false, updatedAt: 1 },
  ]);
  await ready();
  const firstId = useChatStore.getState().activeChatId;
  useChatStore.getState().attachDocToChat(firstId, '/tmp/a.md');
  act(() => {
    useChatStore.getState().createChat();
  });
  const secondId = useChatStore.getState().activeChatId;
  useChatStore.getState().attachDocToChat(secondId, '/tmp/a.md');

  fireEvent.click(screen.getByRole('tab', { name: /Docs/ }));
  fireEvent.click(await screen.findByRole('button', { name: 'Delete document a.md' }));
  fireEvent.click(screen.getByRole('button', { name: 'Remove file' }));
  await waitFor(() => expect(api.deleteDocument).toHaveBeenCalledWith('/tmp/a.md'));
  await waitFor(() =>
    expect(useChatStore.getState().chats.every((c) => !c.attachedDocPaths.includes('/tmp/a.md'))).toBe(true),
  );
});

function plan(requestId: string): ChatPlan {
  return {
    service: { id: 'remote', provider: 'openAi', baseUrl: 'https://api.example.com/v1' },
    needsAgreement: false,
    reviewRequired: true,
    planId: 'plan-1',
    requestId,
    destination: 'https://api.example.com/v1/chat/completions',
    model: 'big-model',
    prompt: 'Is this private?',
    systemPrompt: 'Use only these passages: the secret passage',
    history: [],
    expiresAt: Date.now() + 60_000,
    telemetry: { requestId, mode: 'full', estimatedTokens: 1, totalChars: 1, documentCount: 1, citations: [] },
  };
}

test('an agreed online service shows its host and sends without a dialog', async () => {
  vi.mocked(api.prepareChat).mockImplementation(async req => ({ ...plan(req.requestId), reviewRequired: false }));
  vi.mocked(api.confirmChat).mockResolvedValue({ reply: 'Direct answer', stopped: false, telemetry: plan('x').telemetry });
  await ready();
  act(() => useProviderStore.setState({
    activeProviderId: 'remote',
    providers: [{ ...useProviderStore.getState().providers[0], id: 'remote', name: 'Service',
      provider: 'ollamaLocal', baseUrl: 'https://api.example.com:8443/v1' }],
  }));
  expect(screen.getByText(/Online .*api.example.com:8443/)).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Is this private?' } });
  fireEvent.click(screen.getByRole('button', { name: 'Send message' }));
  expect(await screen.findByText('Direct answer')).toBeTruthy();
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(api.agreeChatService).not.toHaveBeenCalled();
  expect(api.confirmChat).toHaveBeenCalledExactlyOnceWith('plan-1', true, false);
});

test('a service from an earlier version needs one short notice before sending', async () => {
  vi.mocked(api.prepareChat).mockImplementation(async req => ({
    ...plan(req.requestId), reviewRequired: false, needsAgreement: true,
  }));
  vi.mocked(api.confirmChat).mockResolvedValue({ reply: 'First answer', stopped: false, telemetry: plan('x').telemetry });
  await ready();
  act(() => void useChatStore.getState().sendMessage('First', { providerId: 'remote' }));
  const dialog = await screen.findByRole('dialog', { name: 'Allow this service' });
  expect(dialog.textContent).toContain('https://api.example.com/v1');
  expect(dialog.textContent).toContain('whole file');
  expect(dialog.textContent).not.toContain('secret passage');
  expect(api.confirmChat).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Allow and send' }));
  expect(await screen.findByText('First answer')).toBeTruthy();
  expect(api.agreeChatService).toHaveBeenCalledExactlyOnceWith('plan-1');
  expect(api.confirmChat).toHaveBeenCalledExactlyOnceWith('plan-1', true, false);
});

test('with review enabled an online request is shown in full and only sent after approval', async () => {
  vi.mocked(api.prepareChat).mockImplementation(async (req) => plan(req.requestId));
  vi.mocked(api.confirmChat).mockResolvedValue({ reply: 'Approved answer', stopped: false, telemetry: plan('x').telemetry });
  await ready();
  act(() => void useChatStore.getState().sendMessage('Is this private?', { providerId: 'remote' }));

  const dialog = await screen.findByRole('dialog', { name: 'Review before sending' });
  expect(dialog.textContent).toContain('api.example.com');
  act(() => useUiStore.getState().pushToast('info', 'Covering notice'));
  expect(screen.queryByText('Covering notice')).toBeNull();
  expect(dialog.textContent).toContain('the secret passage');
  expect(dialog.textContent).toContain('whole text of at least one file');
  expect(document.activeElement?.tagName).toBe('H2');
  expect(api.confirmChat).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole('button', { name: 'Send' }));
  expect(await screen.findByText('Approved answer')).toBeTruthy();
  expect(api.confirmChat).toHaveBeenCalledWith('plan-1', true, true);
});

test('Escape in the review sends nothing and offers the question again', async () => {
  vi.mocked(api.prepareChat).mockImplementation(async (req) => plan(req.requestId));
  await ready();
  act(() => void useChatStore.getState().sendMessage('Is this private?', { providerId: 'remote' }));
  await screen.findByRole('dialog', { name: 'Review before sending' });
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(await screen.findByText('Not sent')).toBeTruthy();
  expect(screen.queryByRole('dialog', { name: 'Review before sending' })).toBeNull();
  expect(api.confirmChat).not.toHaveBeenCalled();
  expect(api.hideAssistantWindow).not.toHaveBeenCalled();
});

test('update messages only announce a release that is newer', () => {
  expect(releaseFrom('You are using the latest release (3.0.0).')).toBeNull();
  expect(releaseFrom('Latest GitHub release: v3.1.0. Installed: 3.0.0. Download updates from GitHub Releases.')).toBe('3.1.0');
  expect(isNewerVersion('3.1.0', '3.0.9')).toBe(true);
  expect(isNewerVersion('2.9.0', '3.0.0')).toBe(false);
});
