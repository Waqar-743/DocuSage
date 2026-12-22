# Desktop v3 interface

All new entries below are **proposed** until marked implemented. Keep existing exports. Types live in src/types/index.ts, async calls in src/lib/api.ts. Store methods are on useDocumentStore (documents) or useChatStore (chat). Show pending state until resolution, handle rejected promises, preserve drafts, and never fall back to general chat on a source error. Browser calls simulate data only.

## Privacy and deletion (implemented)

- NetworkMode = 'localContent' | 'strictOffline'. API getNetworkMode(), setNetworkMode(mode). Documents networkMode, setNetworkMode(mode). Disable updater, external links, downloads, discovery, loopback and remote profiles in strict mode. Only bundled local inference runs. Show “Keyword search ready”, explain old embedding profiles disabled. No embedding selector. Update checks via api.checkForUpdates() only, manual downloads. Listen to assistant-check-updates. Direct updater and opener plugin permissions are removed. Use api.openExternalUrl for HTTPS links. Downloads require a pinned catalog checksum. Show model deletion errors for external files.
- Keep chat.sendMessage and runCompare. Render chat.pendingPlans: ChatPlan[] globally including Spotlight. ChatPlan = {planId:string, requestId:string, destination:string, model:string, prompt:string, history:ChatHistoryMessage[], systemPrompt:string, expiresAt:number (epoch ms), telemetry:ContextTelemetry}. Display ALL strings verbatim including systemPrompt and old history. Direct API confirmChat(planId, approveFull=false) rejects whole text by default. Calling the store confirmPlan represents explicit approval of the displayed plan. Confirm full text explicitly if mode full. For each plan call chat.confirmPlan(planId), chat.cancelPlan(planId), or chat.excludeHistory(planId) (new preview). API prepareChat(req), confirmChat(planId), stopChat(requestId). Disable expired approvals. Stop while waiting or streaming. Existing chat-context and token events. Show errors NoEvidence, SourceUnavailable, BudgetExceeded, IndexError and retry or refresh. Never present failed/stopped answers as complete.
- documents.removeDocument(path) owns cross-chat detach after success. Do not separately detach. Confirm library removal vs single-chat detach. Original stays on disk. Imported paths require new pick. Backups are plaintext.

## Search and reader (implemented)

- IndexedDocument adds optional revisionId:string, partialPages:number[]. Evidence = {id:string,documentId:string,revisionId:string,blockId:string,documentName:string,page?:number,lineRange?:[number,number],startByte:number,endByte:number,text:string,method:'keyword'|'ocr'}. Display text as received. Never slice UTF-8 by JS offsets.
- API searchPassages(scope:string[] document IDs, query:string, limit:number, requestId:string): Promise<Evidence[]>, readEvidence(id:string): Promise<Evidence>. Documents searchPassages(scope,query), cancelSearch(), results:Evidence[], searching:boolean, searchError:string|null, openEvidence(id), selectedEvidence:Evidence|null. Empty results mean no evidence. Use reading and readerError for reader loading and unavailable states. Page and lineRange can be null. A missing or null revisionId means a legacy record requiring a new native pick. Search requires explicit nonempty selection. Attach result documents via existing chat actions before asking. Keyboard search and reader in both views.
- Documents sourceSets:SourceSet[] ({id:string,name:string,documentIds:string[]}), saveSourceSet(name,documentIds), deleteSourceSet(id). Use ingestFile(path) for refresh and retry, ingestingPaths for busy. Show partialPages and offer reimport of externally OCRed copy. Recovery and detailed job controls pending.

## Grounding and comparisons (implemented for side-by-side search)

- ContextCitation adds optional alias:string (E1), evidence:Evidence, cited:boolean. Only link exact supplied and cited aliases. A false cited value includes missing and ambiguous quotes. Unsupported passages are transient and their text is omitted from persisted messages. Separate supplied excerpts, legacy snippets and provisional text. No verification badge. ChatMessageItem adds optional interrupted:boolean. Score display only in Advanced. Mark first editable paint in App.
- Documents compareDocuments(leftId,rightId,question), comparison:DocumentComparison|null, comparing:boolean, comparisonError:string|null. API compareDocuments(leftId,rightId,question). DocumentComparison = {question:string,left:Evidence[],right:Evidence[]}. Optional leftName/rightName and leftRevision/rightRevision identify even empty sides. Render independent columns with reader links. Empty side means “not found in searched passages”. Chat saveComparison(comparison), ChatMessageItem.comparison?, API comparisonMarkdown(comparison,includeQuotes=false). No generated verdict until graded. Keep model compare separate.
- Semantic and OCR packs unavailable until gates pass. No download or activation controls. No dependency changes planned.

## Backup and retention (implemented)

chat.exportBackupJson({paths:false, excerpts:false}) omits attachment paths and citation data by default. Warn that messages can contain quotations. chat.purgeEvidence(documentId) clears retained references for that ID. On docusage-storage-error warn that local changes are unsaved. migration.recoveredState() returns a preserved unreadable snapshot or null. Offer export before recovery. Imported paths and evidence are quarantined.

## Optional packs (disabled)

Only test harnesses exist for English BGE and PDFium/Tesseract. Show partialPages as possible low coverage, never infer missing clauses. Explain that the user can run local OCR separately and import a searchable copy. No downloads or activation controls.

## SQLite checkpoints (experimental, implemented, default off)

In Advanced offer chat.checkpointWorkspace() only after warning that this creates another plaintext copy. This enables asynchronous incremental checkpoints. Existing WebView storage stays authoritative. chat.searchWorkspace(query,offset=0) returns 50 HistoryHit rows with chatId, branchId, position and text. chat.recoveryBackup() returns JSON or null for explicit export. API checkpointChats(patch), searchHistory(query,offset), recoverChats(). While pending disable retries, display errors including docusage-storage-error and show empty for null or no hits. Do not import automatically.
