import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '../lib/api';
import { highlightCodeLine, parseMarkdownBlocks } from '../lib/markdown';
import { loadOrMigrateState, V1_STORAGE_KEY, V2_STORAGE_KEY } from '../lib/migration';
import { useDocumentStore } from './useDocumentStore';
import { useChatStore } from './useChatStore';

vi.mock('../lib/api', async (original) => {
  const real = await original<typeof api>();
  return {
    ...real,
    isTauri: () => false,
    chatSend: vi.fn(async (req: api.ChatSendRequest) => ({
      reply: `Reply from ${req.modelOverride || req.providerId}`,
      stopped: false,
      telemetry: {
        requestId: req.requestId,
        mode: req.attachedPaths.length > 0 ? ('hybridRag' as const) : ('none' as const),
        estimatedTokens: 120,
        totalChars: 480,
        documentCount: req.attachedPaths.length,
        citations: [],
      },
    })),
  };
});

async function previewProvider(id:string) {
  await api.saveAiProviderConfig({id, name:id, provider:'openAi', enabled:true, model:'fixture',
    baseUrl:'https://preview.invalid/v1', organization:null, project:null, timeoutSecs:30,
    temperature:0, options:{}, deleteApiKey:false});
}

describe('DocuSage v2 Stores & Utilities', () => {
  beforeEach(() => {
    localStorage.clear();
    useChatStore.getState().resetFromStorage();
  });

  it('migrates v1 chats and document conversations cleanly to v2', () => {
    localStorage.setItem(
      V1_STORAGE_KEY,
      JSON.stringify({
        theme: 'ocean',
        mode: 'general',
        generalChats: [
          {
            id: 'legacy-1',
            name: 'Legacy Chat',
            messages: [{ id: 'm1', sender: 'user', text: 'Hello v1' }],
          },
        ],
        selectedGeneralChatId: 'legacy-1',
        documents: [
          {
            id: 'doc-1',
            name: 'spec.pdf',
            path: '/docs/spec.pdf',
            messages: [{ id: 'dm1', sender: 'bot', text: 'Found clause 4.2' }],
          },
        ],
      }),
    );

    const state = loadOrMigrateState();
    expect(state.version).toBe(2);
    expect(state.theme).toBe('ocean');
    expect(state.chats).toHaveLength(2);
    expect(state.chats[0].name).toBe('Legacy Chat');
    expect(state.chats[1].attachedDocPaths).toEqual(['/docs/spec.pdf']);
    expect(localStorage.getItem(V2_STORAGE_KEY)).toBeTruthy();
  });

  it('supports folders, conversation branching, and full-text chat search', async () => {
    const store = useChatStore.getState();
    const folder = store.createFolder('Research');
    const chat = store.createChat({ name: 'Quantum Paper', folderId: folder.id });
    store.attachDocToChat(chat.id, '/tmp/quantum.pdf');

    await useChatStore.getState().sendMessage('Explain entanglement');
    const branch = useChatStore.getState().getActiveBranch();
    expect(branch.messages).toHaveLength(2);

    // Branch from the user message
    useChatStore.getState().branchFromMessage(chat.id, branch.messages[0].id);
    const updatedChat = useChatStore.getState().getActiveChat();
    expect(updatedChat.branches).toHaveLength(2);
    expect(useChatStore.getState().getActiveBranch().messages).toHaveLength(1);

    // Full-text search across saved chats
    const hits = useChatStore.getState().searchAllChats('entanglement');
    expect(hits.length).toBeGreaterThanOrEqual(1);
    expect(hits[0].chatId).toBe(chat.id);
  });

  it('runs Model Compare across multiple models concurrently', async () => {
    await previewProvider('gemini');
    const sending = useChatStore.getState().runCompare('Compare offline vs online', [
      { id: 't1', providerId: 'local', providerName: 'Local GGUF', model: 'llama-3.2-1b' },
      { id: 't2', providerId: 'gemini', providerName: 'Google Gemini', model: 'gemini-2.5-flash' },
    ]);

    await vi.waitFor(() => expect(useChatStore.getState().pendingPlans).toHaveLength(1));
    const plan = useChatStore.getState().pendingPlans[0];
    expect(plan.model).toBe('gemini-2.5-flash');
    await useChatStore.getState().confirmPlan(plan.planId);
    await sending;
    await expect(api.confirmChat(plan.planId)).rejects.toThrow();
    const results = useChatStore.getState().compareResults;
    expect(results).toHaveLength(2);
    expect(results[0].text).toContain('llama-3.2-1b');
    expect(results[1].text).toContain('gemini-2.5-flash');
    expect(results.every((r) => !r.isStreaming && r.durationMs !== null)).toBe(true);
  });

  it('exports and imports JSON backups losslessly', () => {
    const chat = useChatStore.getState().createChat({ name: 'Backup Test' });
    const json = useChatStore.getState().exportBackupJson();
    useChatStore.getState().deleteChat(chat.id);
    expect(useChatStore.getState().chats.some((c) => c.name === 'Backup Test')).toBe(false);

    const ok = useChatStore.getState().importBackupJson(json);
    expect(ok).toBe(true);
    expect(useChatStore.getState().chats.some((c) => c.name === 'Backup Test')).toBe(true);
  });

  it('parses markdown code fences, lists, and syntax highlights keywords', () => {
    const blocks = parseMarkdownBlocks('# Title\n\n- item 1\n- item 2\n\n```rust\nfn main() { let x = 42; }\n```');
    expect(blocks.map((b) => b.type)).toEqual(['heading', 'ul', 'code']);
    const tokens = highlightCodeLine('const x = "hello"; // note');
    expect(tokens.some((t) => t.kind === 'keyword' && t.text === 'const')).toBe(true);
    expect(tokens.some((t) => t.kind === 'string' && t.text === '"hello"')).toBe(true);
    expect(tokens.some((t) => t.kind === 'comment')).toBe(true);
  });
});

describe('evidence and consent', () => {
  it('isolates sets and detaches from every chat after deletion', async () => {
    const documents = useDocumentStore.getState();
    const doc = await documents.ingestFile('/synthetic/scan.pdf');
    expect(doc?.partialPages).toEqual([2]);
    const id = doc!.id;
    documents.saveSourceSet('Terms',[id]);
    await documents.searchPassages([id], 'fee');
    const hit = useDocumentStore.getState().results[0];
    expect((await api.readEvidence(hit.id)).documentId).toBe(id);
    await documents.searchPassages([id],'unmatched');
    expect(useDocumentStore.getState().results).toEqual([]);
    for (let n=0;n<2;n++) useChatStore.getState().createChat({attachedDocPaths:[doc!.path]});
    const impact = documents.removalImpact(doc!.path);
    expect(impact.chatIds).toHaveLength(2);
    expect(impact.setIds).toHaveLength(1);
    expect(impact.revisionIds).toEqual([doc!.revisionId]);
    await documents.removeDocument(doc!.path);
    expect(useDocumentStore.getState().sourceSets).toHaveLength(0);
    await expect(api.readEvidence(hit.id)).rejects.toThrow();
    useChatStore.getState().resetFromStorage();
    expect(useChatStore.getState().chats.some(c => c.attachedDocPaths.includes(doc!.path))).toBe(false);
  });

  it('denies full text without explicit approval and blocks strict offline', async () => {
    await previewProvider('remote');
    const req = {requestId:'mock', providerId:'remote', history:[], prompt:'test', attachedPaths:['a.txt']};
    await expect(api.prepareChat(req)).rejects.toThrow('SourceUnavailable');
    await api.ingestDocument('a.txt');
    const plan = await api.prepareChat(req);
    expect(plan.systemPrompt).toContain(plan.telemetry.citations[0].evidence!.text);
    expect(plan.destination).toBe('https://preview.invalid/v1/chat/completions');
    await expect(api.confirmChat(plan.planId)).rejects.toThrow();
    const stale = await api.prepareChat(req);
    await api.deleteDocument('a.txt');
    await expect(api.confirmChat(stale.planId, true)).rejects.toThrow();
    await api.setNetworkMode('strictOffline');
    await expect(api.prepareChat(req)).rejects.toThrow();
    await api.setNetworkMode('localContent');
  });

  it('quarantines restored attachments and preserves corrupt data', () => {
    useChatStore.getState().createChat({attachedDocPaths:['/untrusted.txt']});
    const backup = useChatStore.getState().exportBackupJson({paths:true});
    expect(useChatStore.getState().importBackupJson(backup)).toBe(true);
    expect(useChatStore.getState().getActiveChat().attachedDocPaths).toEqual([]);
    localStorage.setItem(V2_STORAGE_KEY,'{bad');
    loadOrMigrateState();
    expect(localStorage.getItem('docusage:unreadable-state')).toBe('{bad');
    localStorage.clear();
  });
});

it('pins both comparison sides, exports optional quotes and rejects stale reader links', async () => {
  const left = await api.ingestDocument('/left/terms.txt');
  const right = await api.ingestDocument('/right/terms.txt');
  const result = await api.compareDocuments(left.id!,right.id!,'cancellation');
  expect(result.left[0].documentId).toBe(left.id);
  expect(result.right[0].documentId).toBe(right.id);
  expect(result.rows?.[0]).toEqual({leftId:result.left[0].id,rightId:result.right[0].id});
  expect(()=>api.comparisonMarkdown({...result,rows:[{leftId:result.right[0].id,rightId:null}]})).toThrow('pinned');
  const pending=useDocumentStore.getState().compareDocuments(left.id!,right.id!,'fee');
  useDocumentStore.getState().cancelComparison();
  await pending;
  expect(useDocumentStore.getState().comparison).toBeNull();
  const empty = await api.compareDocuments(left.id!,right.id!,'unmatched');
  expect(api.comparisonMarkdown(empty)).toContain('Not found in searched passages');
  expect(api.comparisonMarkdown(empty)).toContain(left.revisionId!);
  expect(api.comparisonMarkdown({...result,question:'![test](x) | <a>'})).not.toContain('![test]');
  expect(api.comparisonMarkdown(result)).not.toContain('/left');
  expect(api.comparisonMarkdown(result)).not.toContain('days of notice');
  expect(api.comparisonMarkdown(result,true)).toContain('days of notice');
  useChatStore.getState().saveComparison(result);
  expect((await api.readEvidenceContext(result.left[0].id,true)).snapshot).toBe(true);
  useChatStore.getState().resetFromStorage();
  expect(useChatStore.getState().getActiveBranch().messages.slice(-1)[0].comparison).toEqual(result);
  await api.ingestDocument('/left/terms.txt');
  await expect(api.readEvidence(result.left[0].id)).rejects.toThrow();
  await expect(api.readEvidenceContext(result.left[0].id,true)).rejects.toThrow();
  expect(useChatStore.getState().retainedEvidence(result.left[0].id)).toEqual(result.left[0]);
  useChatStore.getState().purgeEvidence(left.id!);
  expect(useChatStore.getState().retainedEvidence(result.left[0].id)).toBeNull();
  useChatStore.getState().resetFromStorage();
  expect(useChatStore.getState().getActiveBranch().messages.slice(-1)[0]?.comparison).toBeUndefined();
});

it('checks branch membership and pages checkpoints without accepting malformed backups', async () => {
  localStorage.clear();
  const chat = useChatStore.getState;
  chat().resetFromStorage();
  const current=chat().getActiveChat();
  const branch=current.activeBranchId;
  const snapshot=JSON.parse(chat().exportBackupJson());
  snapshot.chats[0].branches[0].messages=Array.from({length:64},(_,i)=>({
    id:'m'+i, sender:'bot', text:'item '+i, createdAt:i, isStreaming:i===63,
  }));
  expect(chat().importBackupJson(JSON.stringify(snapshot))).toBe(true);
  expect(chat().getActiveBranch().messages[63].interrupted).toBe(true);
  snapshot.chats[0].branches[0].parentBranchId=branch;
  expect(chat().importBackupJson(JSON.stringify(snapshot))).toBe(false);
  expect(chat().getActiveBranch().messages).toHaveLength(64);
  await chat().checkpointWorkspace();
  const page=await api.historyPage(current.id,branch);
  expect(page[0].position).toBe(14);
  expect(await api.historyPage(current.id,branch,14)).toHaveLength(14);
  expect((await api.workspaceHealth(true)).messages).toBe(64);
  localStorage.clear();
  chat().resetFromStorage();
});

it('rejects external bypass, replaces reviews and cancels on detach', async () => {
  await previewProvider('remote');
  await api.ingestDocument('/a');
  const original = await vi.importActual<typeof api>('../lib/api');
  await expect(original.chatSend({requestId:'bypass',providerId:'r',prompt:'p',attachedPaths:[],history:[]})).rejects.toThrow();
  const chat = useChatStore.getState().createChat({attachedDocPaths:['/a']});
  const sending = useChatStore.getState().sendMessage('p',{providerId:'remote'});
  await vi.waitFor(() => expect(useChatStore.getState().pendingPlans.length).toBe(1));
  const plan = useChatStore.getState().pendingPlans[0];
  await useChatStore.getState().excludeHistory(plan.planId);
  await vi.waitFor(() => expect(useChatStore.getState().pendingPlans[0]?.history).toEqual([]));
  await expect(api.confirmChat(plan.planId,true)).rejects.toThrow();
  useChatStore.getState().detachDocFromChat(chat.id,'/a');
  await sending;
  expect(useChatStore.getState().pendingPlans).toEqual([]);
  expect(useChatStore.getState().getActiveBranch().messages[1].isError).toBe(true);
});

it('stops preview search and rejects credentials, unknown providers and non-HTTPS links', async () => {
  const search = api.searchPassages(['missing'], 'fee', 5, 'cancel');
  await api.stopChat('cancel');
  await expect(search).rejects.toThrow('Cancelled');
  await expect(api.openExternalUrl('http://example.invalid')).rejects.toThrow();
  await expect(api.openExternalUrl('https://secret@example.invalid')).rejects.toThrow();
  await expect(api.prepareChat({requestId:'x',providerId:'unknown',prompt:'p',history:[],attachedPaths:[]})).rejects.toThrow();
  expect(await api.localMetrics()).toEqual({});
});

it('rejects a full source hidden inside retrieval and keeps streamed text provisional', async () => {
  await previewProvider('preview-review');
  const doc=await api.ingestDocument('/preview/scan.pdf');
  const plan=await api.prepareChat({requestId:'full-scan',providerId:'preview-review',attachedPaths:[doc.sourcePath],prompt:'fee',history:[]});
  expect(plan.telemetry.mode).toBe('fts5Offline');
  expect(plan.telemetry.scope?.[0].fullText).toBe(true);
  await expect(api.confirmChat(plan.planId)).rejects.toThrow('Review required');
  const chat=useChatStore.getState;
  const created=chat().createChat();
  const sending=chat().sendMessage('Test',{providerId:'local'});
  const request=Object.keys(chat().activeStreams).find(id=>chat().activeStreams[id].chatId===created.id)!;
  chat().handleStreamToken(request,'first',false,1);
  chat().handleStreamToken(request,'duplicate',false,1);
  chat().handleStreamToken(request,'',true,2);
  chat().handleStreamToken(request,'late',false,3);
  expect(chat().getActiveBranch().messages[1]).toMatchObject({isStreaming:true,text:'first'});
  await sending;
  expect(chat().getActiveBranch().messages[1].isStreaming).toBe(false);
});

it('cancels a paused refresh without replacing the original and allows retry', async () => {
  vi.useFakeTimers();
  try {
    const path='/test/scan.pdf';
    const store=useDocumentStore.getState;
    const first=store().ingestFile(path);
    await vi.advanceTimersByTimeAsync(600);
    const original=await first;
    expect(store().indexJobs[path].stage).toBe('partial');
    const refresh=store().ingestFile(path);
    await store().controlIndexJob(path,'pause');
    await vi.advanceTimersByTimeAsync(600);
    expect(store().indexJobs[path].stage).toBe('paused');
    await store().controlIndexJob(path,'cancel');
    await vi.advanceTimersByTimeAsync(600);
    expect(await refresh).toBeNull();
    expect(store().indexJobs[path].stage).toBe('cancelled');
    expect((await api.listIndexedDocuments()).find(d=>d.path===path)?.revisionId).toBe(original?.revisionId);
    const retry=store().ingestFile(path);
    await vi.advanceTimersByTimeAsync(600);
    expect((await retry)?.revisionId).not.toBe(original?.revisionId);
    await store().removeDocument(path);
  } finally { vi.useRealTimers(); }
});
