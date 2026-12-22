import { create } from 'zustand';
import * as api from '../lib/api';
import { useChatStore } from "./useChatStore";
import type { IndexAction, IndexProgress, DocumentComparison, Evidence, SourceSet, NetworkMode, ContextTelemetry, IndexedDocument } from '../types';
import { useUiStore } from './useUiStore';

const setsKey = 'docusage:sets:v3';
function readSets(): SourceSet[] {
  try {
    const raw = JSON.parse(localStorage.getItem(setsKey) ?? '[]');
    return raw.filter((s: SourceSet) => typeof s?.name === 'string' && typeof s.id === 'string' &&
      Array.isArray(s.documentIds) && s.documentIds.every(id => typeof id === 'string'));
  } catch { return []; }
}
let activeSearch: string | undefined;
let readerGeneration = 0;
let compareGeneration = 0;
let activeComparison:string|undefined;
type DocumentState = {
  removalImpact: (path:string) => {chatIds:string[]; setIds:string[]; revisionIds:string[]; retainedSpans:number};
  indexJobs: Record<string,IndexProgress>;
  controlIndexJob: (path:string, action:IndexAction) => Promise<void>;
  compareDocuments: (leftId:string, rightId:string, question:string) => Promise<void>;
  cancelComparison: () => void;
  comparison: DocumentComparison | null;
  comparing: boolean;
  comparisonError: string | null;
  searchPassages: (scope: string[], query: string) => Promise<void>;
  cancelSearch: () => void;
  results: Evidence[];
  searching: boolean;
  searchError: string | null;
  openEvidence: (id: string) => Promise<void>;
  selectedEvidence: Evidence | null;
  reading: boolean;
  readerError: string | null;
  sourceSets: SourceSet[];
  saveSourceSet: (name: string, documentIds: string[]) => void;
  deleteSourceSet: (id: string) => void;
  networkMode: NetworkMode;
  setNetworkMode: (mode: NetworkMode) => Promise<void>;
  documents: IndexedDocument[];
  allowedExtensions: string[];
  ingestingPaths: Record<string, boolean>;
  latestTelemetry: ContextTelemetry | null;
  telemetryHistory: ContextTelemetry[];

  hydrateDocuments: () => Promise<void>;
  refreshDocuments: () => Promise<void>;
  ingestFile: (filePath: string) => Promise<IndexedDocument | null>;
  removeDocument: (filePath: string, options?:{purgeEvidence?:boolean}) => Promise<void>;
  recordTelemetry: (telemetry: ContextTelemetry) => void;
};

export const useDocumentStore = create<DocumentState>((set, get) => ({
  comparison:null, comparing:false, comparisonError:null,
  cancelComparison: () => {
    ++compareGeneration;
    if (activeComparison) void api.stopChat(activeComparison).catch(()=>{});
    activeComparison=undefined;
    set({comparing:false});
  },
  compareDocuments: async (leftId,rightId,question) => {
    get().cancelComparison();
    const generation = ++compareGeneration;
    const requestId=activeComparison=crypto.randomUUID();
    set({comparison:null, comparing:true, comparisonError:null});
    try {
      const comparison = await api.compareDocuments(leftId,rightId,question,requestId);
      if (generation === compareGeneration) set({comparison});
    } catch (err) {
      if (generation === compareGeneration) set({comparisonError:String(err)});
    } finally {
      if (generation === compareGeneration) {activeComparison=undefined; set({comparing:false});}
    }
  },
  results: [], searching: false, searchError: null, selectedEvidence: null, reading:false, readerError:null,
  sourceSets: readSets(),
  saveSourceSet: (name, ids) => {
    const documentIds = [...new Set(ids)].filter(id => get().documents.some(d => d.id === id));
    if (!name.trim() || !documentIds.length) throw Error('Choose a name and at least one file');
    const sourceSets = [...get().sourceSets, {id:crypto.randomUUID(), name:name.trim(), documentIds}];
    localStorage.setItem(setsKey, JSON.stringify(sourceSets));
    set({sourceSets});
  },
  deleteSourceSet: id => {
    const sourceSets = get().sourceSets.filter(s => s.id !== id);
    localStorage.setItem(setsKey, JSON.stringify(sourceSets));
    set({sourceSets});
  },
  cancelSearch: () => {
    if (activeSearch) void api.stopChat(activeSearch).catch(() => {});
    activeSearch = undefined;
    set({ searching:false });
  },
  searchPassages: async (scope, query) => {
    get().cancelSearch();
    const requestId = activeSearch = crypto.randomUUID();
    set({searching:true, results:[], searchError:null});
    try {
      const results = await api.searchPassages(scope, query, 10, requestId);
      if (requestId === activeSearch) set({results});
    } catch (err) {
      if (requestId === activeSearch) set({searchError:String(err)});
    } finally {
      if (requestId === activeSearch) { activeSearch = undefined; set({searching:false}); }
    }
  },
  openEvidence: async id => {
    const generation = ++readerGeneration;
    set({selectedEvidence:null, readerError:null, reading:true});
    try {
      const selectedEvidence = await api.readEvidence(id);
      if (generation === readerGeneration) set({selectedEvidence});
    } catch (err) {
      if (generation === readerGeneration) set({readerError:String(err)});
    } finally {
      if (generation === readerGeneration) set({reading:false});
    }
  },
  networkMode: 'localContent',
  setNetworkMode: async mode => {
    await api.setNetworkMode(mode);
    set({networkMode: mode});
    if (mode === 'strictOffline') for (const plan of useChatStore.getState().pendingPlans) await useChatStore.getState().cancelPlan(plan.planId);
  },
  documents: [],
  allowedExtensions: [...api.DEFAULT_ALLOWED_EXTENSIONS],
  ingestingPaths: {},
  latestTelemetry: null,
  telemetryHistory: [],

  hydrateDocuments: async () => {
    try {
      const [docs, exts, networkMode] = await Promise.all([
        api.listIndexedDocuments(),
        api.getAllowedExtensions(), api.getNetworkMode(),
      ]);
      set({
        networkMode, documents: Array.isArray(docs) ? docs : [],
        allowedExtensions: Array.isArray(exts) && exts.length > 0 ? exts : [...api.DEFAULT_ALLOWED_EXTENSIONS],
      });
      const key = 'docusage:lexical-notice:v3';
      if (!localStorage.getItem(key) && await api.legacyEmbeddingMode()) {
        useUiStore.getState().pushToast('info', 'Keyword search ready. Earlier embedding settings are disabled. Import and search stay local.');
        localStorage.setItem(key, 'shown');
      }
    } catch {
      // Safe fallback
    }
  },

  refreshDocuments: async () => {
    try {
      const docs = await api.listIndexedDocuments();
      set({ documents: Array.isArray(docs) ? docs : [] });
    } catch {
      // Ignore refresh failure
    }
  },

  indexJobs: {},
  controlIndexJob: async (path,action) => {
    await api.controlIndexJob(path,action);
    const job = get().indexJobs[path];
    if (job && get().ingestingPaths[path] && action !== 'cancel') {
      set(s=>({indexJobs:{...s.indexJobs,[path]:{...job, stage:action === 'pause' ? 'paused' : 'extracting'}}}));
    }
  },
  ingestFile: async (filePath) => {
    if (get().ingestingPaths[filePath]) return null;
    const report = (progress:IndexProgress) => set(s=>({indexJobs:{...s.indexJobs,[filePath]:progress}}));
    report({filePath,stage:'queued',page:0,total:0});
    set((s) => ({ ingestingPaths: { ...s.ingestingPaths, [filePath]: true } }));
    try {
      const res = await api.ingestDocument(filePath, progress=>{
        if (get().indexJobs[filePath]?.stage !== 'paused') report(progress);
      });
      report({...get().indexJobs[filePath],stage:res.partialPages?.length ? 'partial' : 'ready'});
      get().cancelSearch();
      ++readerGeneration;
      get().cancelComparison();
      set({comparison:null, comparing:false, comparisonError:null, results:[], searchError:null,
        selectedEvidence:null, reading:false, readerError:null});
      const doc: IndexedDocument = {
        id: res.id ?? res.sourcePath, revisionId:res.revisionId, partialPages:res.partialPages,
        path: res.sourcePath,
        name: res.fileName,
        chunkCount: res.chunkCount,
        charCount: res.charCount,
        embeddingModel: res.embeddingModel,
        hasEmbeddings: res.hasEmbeddings,
        updatedAt: Math.floor(Date.now() / 1000),
      };
      set((s) => {
        const nextIngesting = { ...s.ingestingPaths };
        delete nextIngesting[filePath];
        const filtered = s.documents.filter((d) => d.path !== doc.path);
        return {
          ingestingPaths: nextIngesting,
          documents: [doc, ...filtered],
        };
      });
      useUiStore.getState().pushToast(
        'success',
        res.partialPages?.length
          ? `${res.fileName} is ready, but some pages have little or no text.`
          : `${res.fileName} is ready.`,
      );
      return doc;
    } catch (err) {
      set((s) => {
        const nextIngesting = { ...s.ingestingPaths };
        delete nextIngesting[filePath];
        return { ingestingPaths: nextIngesting };
      });
      const cancelled = /Cancelled/.test(String(err));
      report({...get().indexJobs[filePath],stage:cancelled ? 'cancelled' : 'failed',error:String(err)});
      if (!cancelled) useUiStore.getState().pushToast('error', `Couldn’t read ${filePath.split(/[\\/]/).pop()}: ${String(err).replace(/^Error:\s*/, '')}`);
      return null;
    }
  },

  removalImpact: path => {
    const doc = get().documents.find(d=>d.path===path);
    if (!doc) throw Error('SourceUnavailable');
    const revisions = new Set(doc.revisionId ? [doc.revisionId] : []);
    const spans = new Set<string>();
    const chatIds = useChatStore.getState().chats.filter(c=>{
      let affected = c.attachedDocPaths.includes(path);
      for (const b of c.branches) for (const m of b.messages) {
        const hits = m.comparison ? [...m.comparison.left,...m.comparison.right] : [];
        if (m.comparison?.leftDocumentId===doc.id || m.comparison?.rightDocumentId===doc.id ||
            m.telemetry?.scope?.some(d=>d.documentId===doc.id)) affected=true;
        for (const ref of m.telemetry?.citations ?? []) {
          if (ref.sourcePath===path) affected=true;
          if (ref.cited && ref.evidence) hits.push(ref.evidence);
        }
        for (const hit of hits) if (hit.documentId===doc.id) {
          affected=true;
          revisions.add(hit.revisionId);
          spans.add(hit.id);
        }
      }
      return affected;
    }).map(c=>c.id);
    return {chatIds,setIds:get().sourceSets.filter(s=>s.documentIds.includes(doc.id)).map(s=>s.id),
      revisionIds:[...revisions],retainedSpans:spans.size};
  },
  removeDocument: async (filePath,options) => {
    try {
      await api.deleteDocument(filePath);
      const removed = get().documents.find(d => d.path === filePath)?.id;
      useChatStore.getState().detachEverywhere(filePath);
      if (removed && options?.purgeEvidence) useChatStore.getState().purgeEvidence(removed);
      const sourceSets = get().sourceSets.map(s => ({...s, documentIds:s.documentIds.filter(id => id !== removed)})).filter(s => s.documentIds.length);
      get().cancelSearch();
      ++readerGeneration;
      get().cancelComparison();
      set({comparison:null, comparing:false, comparisonError:null, readerError:null, searchError:null});
      set((s) => ({ documents: s.documents.filter(d => d.path !== filePath), sourceSets,
        reading:false, selectedEvidence:null, results:[], latestTelemetry:null, telemetryHistory:[] }));
      try { localStorage.setItem(setsKey, JSON.stringify(sourceSets)); }
      catch { window.dispatchEvent(new Event('docusage-storage-error')); }
      useUiStore.getState().pushToast('info', 'File removed from DocuSage.');
    } catch (err) {
      useUiStore.getState().pushToast('error', `Couldn’t remove the file: ${String(err)}`);
    }
  },

  recordTelemetry: (telemetry) => {
    set((s) => ({
      latestTelemetry: telemetry,
      telemetryHistory: [telemetry, ...s.telemetryHistory.filter((t) => t.requestId !== telemetry.requestId)].slice(0, 20),
    }));
  },
}));
