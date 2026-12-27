# DocuSage next release plan

Decision proposal for [v2.0.8 at 4574028](https://github.com/Waqar-743/DocuSage/tree/4574028a1990ef9c8ca2c04026a4b754f4660ec8). The [research audit](RESEARCH.md) contains the trace, issue history, upstream source reviews, licensing and experiment. Here `R/` means `src-tauri/src/` and `S/` means `src-tauri/src/services/`. Other paths are relative to the nested app. All new module names and budgets below are proposals.

## Product decision

**Make DocuSage the fastest way to find, understand and verify a passage in your own files on a Windows laptop.** Optimize the common task of checking a fact, exception or difference between two documents. A person working offline should be able to press Alt+Space, select a set of files, type a question and see relevant lines while the model is still loading. Clicking a citation should open the source at that exact revision. If a file could not be read, say which one. If a claim cannot be substantiated, show what was searched.

Be best at three things.

1. **Time to evidence.** Search works before any model is installed. Import becomes searchable before optional enrichment finishes.
2. **Verifiable answers.** A claim leads to the page or lines that support it. Missing evidence, disagreement and unreadable pages have distinct states.
3. **Predictable privacy and resource use.** Import stays local. A remote send identifies its destination and content. Stop works throughout. CPU-only users retain a complete path.

**Fund phases 1–3 first.** They deliver a coherent major release without another model download. Phase 4 earns its place on retrieval tests. Phase 5 is the standout workflow. Phase 6 is a separate investment for scan-heavy users. Each phase can ship independently once its listed prerequisites are met. S means one narrow change, M a coordinated feature, L a subsystem or migration. Sizes describe engineering scope, with no calendar assumption.

## Feature decisions

P0 blocks a trustworthy release. P1 defines the next major product. P2 requires evidence or explicit demand. Excluded work has no allocation this cycle.

| Decision | Priority | Scope and reason |
|---|---|---|
| Add | P0 | Backend-enforced local indexing, service permission, optional outbound review and strict offline mode. Auto embeddings and whole-file prompts can exceed the stated boundary (`R/commands.rs:375–396`, `S/embedding.rs:140–209`, `S/context_engine.rs:166–199`). |
| Improve | P0 | Filter before ranking, return explicit no-evidence and failure outcomes, honor cancellation, enforce safe downloads and restricted deletion. These protect the current user before adding features. |
| Keep | P0 | SQLite FTS5, atomic replacement, the supervised GGUF worker, CPU fallback, OS keyring, stream IDs and frame batching. They solve real deployment and crash problems (`S/vector_store.rs:179–255,257–337`, `S/local_worker.rs:682–734`, `R/providers.rs:169–198`, `src/stores/useChatStore.ts:571–587`). |
| Remove | P0 | Implicit remote embeddings, dead llama-server option, silent prefix and general-chat fallback for attached questions, debug excerpts in saved answer text and unsupported privacy claims. Avoid presenting guessed sources as evidence. |
| Improve | P0 | One updater path and explicit signed versus manual delivery. Preserve installer checks and test upgrades. Avoid promising automatic installation without the [required artifacts](https://v2.tauri.app/plugin/updater/). |
| Add | P1 | Model-free passage search in Spotlight and Dashboard, saved source sets, visible indexing state, revision-aware reading pane and inline citations. These shorten the fact-checking loop. |
| Improve | P1 | Durable chat storage, search, backup validation, missing-file recovery, token budgeting and first-token speed. Keep old branches and drafts usable as libraries grow. |
| Keep | P1 | Optional cloud generation, explicit loopback providers, shortcuts, tray, themes, branches and Markdown export. Keep general chat visibly separate from document answers. |
| Remove | P1 | Duplicate update commands, preset claims of “latest” without discovery, raw RRF scores in normal cards, redundant local compare targets and unrelated onboarding clutter. Put model diagnostics and existing compare behind Advanced. Keep saved configurations. |
| Add | P1 | Optional offline semantic retrieval if it beats lexical retrieval on paraphrases, then a two-document comparison with quotes on both sides. It solves a harder task than presenting several model opinions. |
| Add | P2 | Opt-in page OCR and language packs for machine-printed scans. Avoid a permanent startup or installer penalty for text-only users. |
| Defer | P2 | DOCX, multilingual encoding, background folder watchers, GPU builds, reranking and approximate indexing. Require format demand or measured bottlenecks first. Manual refresh and exact search keep failure modes manageable. |
| Do not build | Excluded | Always-on screen or clipboard capture, automatic web research, tool-running agents, accounts and cloud sync. They alter the trust boundary. Also exclude graph databases, separate vector servers, fine-tuning, audio studios and a workflow canvas. None fixes an untrustworthy passage or slow CPU prefill. |

## Target architecture

Keep the single Tauri app and native child process. Move policy, document identity, budgeting and job ownership to Rust. Use React and Zustand for views, transient drafts and stream rendering. Today the WebView sends paths and history, ingest awaits embeddings and chat prepares full strings before deciding the route (`src/stores/useChatStore.ts:465–504`, `R/commands.rs:136–171,363–432`, `S/context_engine.rs:139–237`).

```mermaid
flowchart TD
  UI[Dashboard or Spotlight] -->|typed IPC and cancel| API[Thin Tauri commands]
  API --> P[Scope and network policy]
  P -->|local import grant| J[Bounded job queue]
  J --> X[Text and page extraction]
  J -. optional .-> O[Isolated OCR helper]
  X --> W[Single writer and revision checks]
  O --> W
  W --> D[(SQLite workspace and FTS5)]
  J -. optional batches .-> E[Local encoder worker]
  E --> W
  P -->|allowed document revisions| Q[Search and context planner]
  D -->|scoped reads| Q
  Q -. one query vector .-> E
  E -. query result .-> Q
  Q -->|passages first| UI
  Q --> B[Token budget and evidence map]
  B --> L[Supervised GGUF worker]
  B -->|approved payload only| G[Network gateway]
  P -->|destination grants| G
  G --> C[Configured provider]
  L --> V[Stream and citation validator]
  C --> V
  V -->|final answer and evidence IDs| W
  V -->|request events| UI
```

### Contracts and invariants

* **File authority.** Rust grants a source ID after a native pick or drop. A chat refers to document and revision IDs. A source set is a named list of documents, resolved and frozen at send. Recheck grants on each read. No supplied paths from restored chats can silently authorize access.
* **Durability.** A workspace database owns `documents`, `revisions`, `blocks`, `chunks`, `chunks_fts`, `vectors`, `jobs`, `sets`, `set_members`, `chats`, `branches`, `messages`, `drafts`, `attachments` and `citations`. Keep a single writer and small bounded read pool on blocking threads. Readers see a complete published revision. Never hold a transaction over a model, file parse or network wait. Foreign keys and maintenance triggers enforce cleanup. Keep API keys in the OS keyring.
* **Jobs.** Key work by document, content digest, parser/chunker version and optional embedding fingerprint. States are queued → extracting → lexical ready → enriching → ready, with partial, cancelled, failed and stale outcomes. Deduplicate identical work, checkpoint between batches, cancel obsolete generations and compare revision IDs at commit. One heavy background task by default on 8 GB. Foreground search and generation take precedence.
* **Search.** Require an explicit scope of general chat or nonempty authorized revisions. Scope precedes both ranking and LIMIT. Return `Evidence{id, revisionId, blockId, page?, lineRange?, startByte, endByte, text, method}`. IDs in answers are request-local aliases mapped to immutable spans. The frontend receives the exact excerpt, never guesses UTF-8 offsets with JavaScript string indexes. Distinguish retrieved, sent, cited and unavailable.
* **Send.** A short-lived, single-use plan binds provider ID, normalized origin, model, prompt, history, evidence revisions and serialized payload digest. Rust constructs and holds it. Reapproval is required after a change. No cloud fallback. Only gateway clients may initiate content requests. Apply strict offline policy separately to updater, discovery, downloads and external opens. The Tauri updater needs its own guarded entry point.
* **Streaming.** Events carry request ID, monotonically increasing sequence, phase, and optional evidence or delta. Exactly one terminal outcome per request. Stop signals queue, search, HTTP and worker. Ignore late events, persist incomplete status and never include interrupted text automatically as authoritative history. Render passages immediately. Mark generated text provisional until validation finishes.

## Existing users and rollback

1. **Phase 1 compatibility.** Load old `rag-config.json` with serde defaults and apply a policy overlay before any work. Preserve original settings for review. Old `auto` becomes lexical-only until a local encoder is installed. `localLlama` gets an explanatory migration notice. Prior remote embedding choices are disabled, never silently remapped to another key. Existing vectors stay on disk but unverified spaces remain unused. Keep chat providers and ask once about each existing service address on its first send. Preserve `ai-providers.json`, `assistant-settings.json`, `local-model-state.json`, managed and legacy GGUF paths, partial downloads, shortcuts, theme, opacity and update preferences (`R/lib.rs:146–183`, `R/providers.rs:161–176`, `R/assistant.rs:135–158`, `S/local_runtime.rs:23,138–153`, `src/stores/useUpdateStore.ts:82,164,269`).
2. **Phase 2 side-by-side migration.** Quiesce writes. Check free space and integrity. Keep `vectors.db` untouched and use a consistent SQLite read snapshot including committed WAL data. Build `workspace-v3.db` with schema version and migration journal. Read the original WebView `docusage:app-state:v2` or v1 through the original app origin (`src/lib/migration.ts:4–16,93–154,213–246`). Capture raw data before any fallback rewrite. Import in bounded batches with idempotent source keys. Validate schemas, counts, branch links, active IDs, drafts, timestamps, labels, folders, UI settings and interrupted streams. Detect duplicate message IDs copied across branches and preserve branch order with an explicit membership key.
3. Match trusted existing attachments to indexed canonical paths and stable IDs. Missing, ambiguous or imported paths require relinking. Preserve old chunks as labeled legacy snapshots with no fabricated pages. Reparse readable files locally with progress, compare counts and publish atomically. Notify on changed bytes. Leave old citations labeled legacy, with original snippets if present. Never redirect an old citation into a different revision. Retain cited spans only as needed, with explicit purge controls.
4. Verify foreign keys, counts, FTS integrity and sampled content digests. Mark complete and switch a single active-store pointer only on success. Crash, corruption or disk-full leaves the previous store readable and offers retry or export. Keep the prior snapshot through a successful relaunch and user-controlled cleanup. Rollback after new writes requires exporting newer work first. Explain plaintext backup risk and offer removal of legacy copies. Test power loss before and after each switch, re-entry, downgrade and deletion without resurrection.
5. Differentiate detach, remove from library and erase related history. Show affected chats, saved sets, revisions and retained quotes before confirmation. Cancel pending jobs, revoke access and invalidate plans before deletion. Keep original user files untouched. Do not promise secure erasure of external backups or provider copies.

## Scorecard and measurement protocol

**Every baseline in this table is to be measured in Phase 1.** These are proposed release targets, not predictions. For unavailable features record “absent” and benchmark the first prototype against the nearest current route. Record failures, outliers and sampled distributions, with no telemetry service.

* Reference A is Windows 11 x64, four physical cores, 8 GB RAM, SSD, AC power, CPU-only. B is six or more cores, 16 GB and SSD, also CPU-only. Record exact CPU, power plan, free memory, Windows/WebView builds, SSD, app commit, release flags, model file digest and context. Start with the [release workflow's Qwen 2.5 1.5B Instruct Q4_K_M](https://github.com/Waqar-743/DocuSage/blob/4574028/.github/workflows/build-release.yml#L95-L103) ([Apache-2.0 model license](https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF/blob/main/LICENSE)) for comparability, with a fixed template, greedy decoding and 2,048 context where supported. Pin a reviewed digest locally. Record any lower negotiated context separately.
* Use deterministic, redistributable fixtures. Small is one 6k-character note. Standard is 100 documents totaling 10k chunks, scoped to five documents totaling 500 chunks. Stress is 100k chunks, tested with those same five and then full-library scope. Include a 1 MiB UTF-8 file, a 50-page text PDF, mixed scans, duplicate names, revisions and a 10k-message workspace. Record fixture and gold-label hashes. Run 30 fresh processes with OS cache state documented, plus five post-reboot observations reported separately. For warm paths use five warmups then 100 runs in randomized paired order. Report median and nearest-rank p95 by machine, mode and scope, never blend network and CPU runs.
* Build a 200-question set with expected revision, spans, accepted answers and forbidden sources. Include 50 exact/identifier, 40 paraphrase, 20 table/code, 20 follow-up, 20 multi-file, 30 unanswerable and 20 stale, wrong-scope or instruction-bearing cases. Use half for tuning and a stratified locked half for acceptance, split by document family. Report counts and misses per category. Two reviewers independently grade support and reconcile disagreements. Score multi-source completeness separately. Keep direct passage search and generated answers separate.

| Metric and proposed gate on A and B unless stated | How to measure | Phase |
|---|---|---|
| Zero unapproved outbound requests, zero unauthorized spans | Count attempted requests in fake transports and verify packaged offline runs with a network monitor including startup, update timer, import, ask, compare, export and restart. Check every returned ID against frozen scope. | 1 onward |
| No silent loss or duplicate state in migration and crash suite | Compare pre/post IDs, memberships, text hashes, drafts and settings. Repeat after forced interruption and rollback. | 2 |
| Fresh visible launch p95 ≤2.5 s, tray summon p95 ≤200 ms, idle ≤300 MiB | Launch or shortcut to first editable focused input and next painted frame. Sum private working set of app, associated WebView and workers after 60 s with no model. Report cold boot separately. | 3 |
| Lexical ready p95 ≤2 s for 1 MiB text, ≤8 s for 50-page text PDF | Drop to first successful known-term query in published revision, 30 clean imports per fixture without model. Also record peak private bytes and index size. | 2 |
| Warm keyword query p95 ≤100 ms backend, ≤250 ms to painted hits on standard scope | Type to first visible passage, including debounce and IPC. Capture SQL plan, BLOB bytes and eligible rows. With same scope in stress corpus aim ≤2× standard latency. | 2 |
| Warm local first text p95 ≤5 s on A, ≤3 s on B. Median decode ≥5 and ≥8 tokens/s respectively | Send to first nonempty painted model token for a fixed 384-token rendered grounded input and 128-token output test. Separately record cold load, prefill, first event, first paint, decode excluding prefill and completion. Report natural early stops separately. | 3 |
| Stop acknowledged p95 ≤150 ms, cooperative compute stops p95 ≤1 s, stalled child reaped ≤5 s | Timestamp user action, UI acknowledgement, last accepted event and actual release of work slot during query, load, prefill and decode. Check next request succeeds. | 3 |
| Peak private bytes ≤3 GiB on A for reference chat and one import, no crash over 100 cycles | Sample process tree every 100 ms, also record working set, hard faults and free RAM. Run load, chat, stop, switch, unload and import cycles. Include mmap footprint in working-set report. | 3–4 |
| Top-five evidence hit ≥90% overall on answerable cases and ≥95% exact, zero fabricated links | Fraction with at least one gold span in first five results. Also report fraction with all required spans, MRR and true recall over all gold spans. Never count whole-document injection as a retrieval hit. | 3–4 |
| ≥95% of cited factual claims supported, ≥90% of factual claims cited, ≥85% correct answers, ≥90% correct abstentions | Grade atomic claims against linked text, count missing or invalid links as failures of coverage, score abstentions on answerable questions as incorrect. Require all rendered links to resolve to the supplied revision or show unavailable. | 3 onward |
| Hybrid p95 ≤500 ms to final top five and ≥10 percentage point paraphrase hit gain over scoped FTS | Paired warm runs including query encoding. Require no lost exact-identifier cases. Report cold encoder cost, missing vectors and confidence intervals. Reassess with more labels if inconclusive. | 4 |
| ≥90% paired comparison rows supported on both sides, zero invented “absent” findings | Grade 50 labeled clause pairs including contradictions, renamed headings and one-sided mentions. Report row coverage separately, target ≥80%. | 5 |
| ≥90% searchable gold phrases on clean printed scans, ≤5 s median per page and ≤512 MiB extra private bytes | Fixed 30-page set at 200 and 300 dpi. Count correct page matches, report character error rate and failed pages. Split degraded scans out. | 6 |

A failed quality gate limits the feature label or rollout. Ship extractive results for models that fail grounding. Keep optional packs off by default if their gain is uncertain. Revisit speed budgets after baseline with a recorded reason. Never relax scope, consent or data-integrity gates for latency.

## Phase 1 · Make import private and search trustworthy · L

**Goal.** A safe maintenance release on the current storage format, with repeatable baselines. **Dependencies.** Current main and existing CI. No new model or database dependency. Work in the sequence below, keeping the safety changes independently releasable if signing or hardware work takes longer.

### 1A. Characterize before changing behavior

* Add `S/metrics.rs` and a test-only fixture runner under `src-tauri/src/services/`, registered in `S/mod.rs`. Use monotonic timers for validation, read/cache, parse, chunk, commit, embedding, ranking, prompt render, worker load, prefill and first token. Frontend `performance.mark` in `src/App.tsx` and `src/stores/useChatStore.ts` measures focus, submit and first painted nonempty content. Correlate durations by ephemeral request ID, never subtract clocks from different processes. Export only opt-in local aggregates without text, paths, keys, URLs or filenames. Establish the reference runs above on the unchanged algorithm. Archive raw measurements outside user workspaces.
* Extend `S/vector_store.rs:641–781` and `S/context_engine.rs:346–396` with the [162-row displacement fixture](RESEARCH.md#reproduced-in-isolation), a blanked attachment, missing file, duplicate names, over-budget first chunk, no-match, invalid FTS schema and same-path edit. Add synthetic provider transports with distinct sentinel keys and chunk strings, and assert on attempted calls before sockets open. Capture current failures first. Never run the legacy cloud path against real documents.

### 1B. Close unintended network paths

* Introduce `S/policy.rs` with `NetworkMode = LocalContent | StrictOffline` plus explicit remote send grants. In LocalContent, all indexing is lexical on this release. Allow user-initiated remote generation only for agreed services and addresses, and clearly separate update checks and model downloads. StrictOffline permits bundled inference and local files only. Block network clients, including loopback, automatic checks, discovery and downloads before dispatch. Gate plugin permissions and UI as well as Rust. Use the existing OS keyring after policy approval only.
* Change `R/state.rs:37–48`, `S/embedding.rs:50–58`, `src/lib/api.ts:43–57` and `src/components/settings/RagContextTab.tsx:141–183` together. Keep deserialization of old enum variants. Apply the overlay on load, reset, save and request execution. In `R/commands.rs:375–417` remove provider resolution, key reads and embedding calls from import. Write lexical chunks immediately. At `R/commands.rs:136–168` skip query embedding. Re-enable only validated local spaces in Phase 4. Show “Keyword search ready” and a one-time explanation to existing vector users.
* Split `chat_send` into prepare and execute with an in-memory, expiring plan. Preserve the normal IPC wrapper for local calls. Add `prepare_chat` and `confirm_chat` in `R/lib.rs:186–233`, `src/types/index.ts` and `src/lib/api.ts`. Reject direct remote execution through `chat_send` and legacy aliases. Fail closed on unknown or disabled provider IDs. Offer optional review of destination, model, question, history and exact text per destination including full context. Flag whole files in review. Allow excluding history and regenerate the plan. Expire on edit, provider switch, detach, cancellation, revision change or 60 seconds. Recheck before send. Reject redirects for credential-bearing requests and non-loopback plain HTTP. Bind saved keys to approved profile origins, requiring reconfirmation on endpoint change.
* Update `src/stores/useChatStore.ts:465–504,627–673`, composer, Spotlight and ModelCompare. Every remote target needs a separate plan. Block duplicate local targets. Remove the debug appendix from reply text (`R/commands.rs:212–214`), retaining a separate inspector. Treat old history as potentially containing excerpts. Validate imported JSON, quarantine attached paths and require re-linking. Update `../README.md:98–101`, `README.md:29`, `index.html:145–150,189–190` and marketing copy (`src/marketing/data.ts:309–318`, `src/marketing/PrivacyVault.tsx:103–106`) in the same release.

### 1C. Correct retrieval and deletion

* Refactor `S/context_engine.rs:114–319` to return a typed result. Only an explicitly empty attachment request may choose general chat. Reject blank, unreadable or unindexed attachments with names and recovery actions. For legacy indexes without fingerprints require a one-time local refresh before trusting large-file chunks. Add a small versioned side table keyed by document ID with digest and extraction settings, updated in the same transaction as replacement. Validate changed bytes independently of the path cache. Do not silently re-index a revoked attachment. Move synchronous DB work off the async executor.
* In `S/vector_store.rs:406–507` distinguish unrestricted internal tests from required nonempty attachment scope. Resolve canonical paths to authorized IDs on one connection. Populate a connection-local temporary table `allowed_docs(id TEXT PRIMARY KEY)` using bound values, clear it on reuse, and join it inside both candidate queries. Use deterministic ordering, propagate SQL and row errors and keep winner lookup in the same read snapshot. The lexical query should have this shape.

```sql
SELECT c.id, bm25(chunks_fts) AS distance
FROM chunks_fts
JOIN chunks AS c ON c.id = chunks_fts.rowid
JOIN allowed_docs AS a ON a.id = c.document_id
WHERE chunks_fts MATCH ?1
ORDER BY distance, c.id
LIMIT ?2
```

* Remove the leading-chunk substitution (`S/vector_store.rs:526–549`) and automatic prefix/general fallback (`S/context_engine.rs:275–319`). Enforce budget on the first chunk too. Return `NoEvidence` with a suggestion to broaden the search, `SourceUnavailable`, `BudgetExceeded` or `IndexError` without generating a factual answer. Keep small, readable Full mode visibly labeled. Offer explicit overview only when the whole source fits. Defer local model load until evidence exists. Move debug scores behind Advanced.
* In `src/components/dashboard/DashboardView.tsx:482–489` wait for backend success before detaching across all chats. Add a single store action, invalidate cached text, revoke pending plans and prevent concurrent imports from resurrecting removed rows. On failure leave attachments intact and show retry. Removing a library entry never removes the user's original.

### 1D. Harden distribution and verify

* Review the three security changes linked in the [history table](RESEARCH.md#project-history-and-remaining-debt) independently of the conflicted redesign. Restrict deletion to owned files resolved by ID under trusted roots, including partial downloads. Keep external models read-only. Require HTTPS throughout model downloads, verify catalog hashes before activation, quarantine incomplete or unverified assets. Limit capabilities and apply a packaged CSP compatible with IPC, local styles, fonts and images. Test production builds.
* Route tray, About and Shortcuts through one update policy (`R/assistant.rs:668,945–969`, `src/stores/useUpdateStore.ts:145–190`). Distinguish absent manifest from failed verification. No downgrade to automatic unsigned installation. In `../.github/workflows/build-release.yml` mark manual-only releases explicitly. Verify version, asset URLs and signatures with test keys in staging. Rehearse upgrades from v2.0.8 using both installer formats, including interrupted downloads and unchanged data. Keep production key custody with the owner.
* Run `npm ci`, `npm run check`, `npm test`, `npm run build:desktop` and `npm run test:web` from the app. On the Windows toolchain reproduce `../.github/workflows/verify-desktop.yml:40–102` including `npm run tauri build -- --no-bundle`, then from `src-tauri` run `cargo test --locked --release --lib --features tauri/custom-protocol --config profile.release.lto=false`. Exercise dispatch-only GGUF tests before release. Add a mocked stream suite and website privacy-copy assertion to CI.

| Required regression | Acceptance |
|---|---|
| Fresh, migrated Auto, explicit cloud, disabled, unavailable and loopback profiles × import, Full, forced retrieval, no match | Zero embedding requests and no generation before authorization. Local, cancelled and denied runs send zero document bytes. Strict offline starts and remains quiet across update interval using a fake clock. |
| Edit after preview, key/endpoint mismatch, Compare, legacy aliases, imported paths | Stale and replayed plans rejected. Approved destination receives only the prepared payload and its own test key. No path read before re-link. |
| Distractors, empty scope, stale, deleted, over-budget, SQL failure, no hits | Eligible late match wins. No unrelated result, placeholder source, fabricated answer or model call on failed preparation. Two-chat deletion remains deleted after restart. |
| Window switch, Stop, delayed tokens, worker crash, missing manifest, invalid signature | One terminal state, correct chat, recoverable UI and no unsigned automatic installation. Manual fallback accurately labeled. |

**Risk and release gate.** Lexical-only operation can hurt paraphrase recall for existing hybrid users. Explain it on upgrade, preserve settings and data, record paired retrieval results and offer explicit keyword search. Ship after the above matrix and privacy gates pass and baseline results are recorded. If signing is unavailable, ship a clearly marked manual update with automatic installation disabled for that release.

## Phase 2 · Search immediately and preserve the workspace · L

**Goal.** Deliver a useful offline reader with no installed model. **Depends on** Phase 1 scope, measurement and consent contracts. Ship behind a reversible migration flag until recovery tests pass.

* Build `S/workspace.rs`, `S/migrations.rs` and `S/index_jobs.rs`. Implement the side-by-side migration above and an integrity/repair screen. Move chat writes and draft checkpoints to incremental commands, page recent messages, add FTS over chat text and keep the old backup reader. Add versioned exports with a plain-language contents summary and optional omission of paths and excerpts.
* Evolve `S/document_pipeline.rs`, `S/vector_store.rs` and `R/commands.rs` to publish immutable page or line blocks with a normalized search projection. Preserve exact character mapping and header metadata. Use the [page extraction safeguards](RESEARCH.md#ingestion-and-reading). Add per-file progress, pause, retry and explicit refresh. Check changes on use and rehash on refresh. Skip unchanged revisions. Do not scan folders implicitly.
* Add `search_passages(scope, query, limit, requestId)` and `read_evidence(id)`. Keep FTS triggers transactional, test query plans and limit the cache initially to 64 MiB on A. Read only the winning blocks for indexed sources. Stream jobs in bounded batches. Keep existing revision visible with date and stale warning until a new revision commits. Require explicit use of a saved snapshot when the original is absent.
* In `src/stores/useDocumentStore.ts`, `useChatStore.ts`, `src/lib/migration.ts`, `DashboardView.tsx` and `SpotlightView.tsx` add Search/Ask controls, recent source sets, page and line preview, keyboard navigation, open-in-context and “Ask about these results”. No model load on Search. Keep focus when enrichment finishes. Display incomplete extraction and offer re-link.

**Risk.** Older storage may contain corrupt, partial or path-only records. Recovery must remain possible without auto-overwriting the only copy. Page APIs can silently stop early.

**Tests and exit.** Run v1/v2, corrupted and low-disk migration rehearsals, repeated starts, interrupted indexing, file renames, sharing violations, simultaneous delete and refresh, same-size edits, non-ASCII paths, mixed PDFs and blank middle pages. Verify no indexing job blocks search of the prior revision. Require zero loss, no stale answer presented as fresh, matched page counts or explicit partial state, and Phase 2 scorecard gates. Demonstrate Alt+Space → result → highlighted text on a clean offline install.

## Phase 3 · Ground each answer and tune CPU performance · L

**Goal.** Turn search into a dependable cited answer with predictable latency. **Depends on** Phase 2 stable evidence IDs and Phase 1 measurements.

* Add `S/context_budget.rs` and `S/citations.rs`. Query local worker capabilities for the actual context and tokenize the rendered template there. Reserve reply, margin and question first. Compact history by complete turns, then select diverse evidence within remaining space. Include the full file only if it fits, otherwise switch to ranked excerpts with a visible reason. Estimate conservatively for remote models and never silently expand a reviewed payload. Cap overview claims to pages actually processed.
* Use bounded aliases like `[E3]` and delimit untrusted passages. Parse only aliases from the current map. Require cited quotations to match the immutable block, reject ambiguous or unknown links and mark unsupported text. Show supplied passages separately in `SourceCitations.tsx`, `MessageBubble.tsx`, `Markdown.tsx` and `RagDebugPanel.tsx`. Clicking a link opens the exact section with context. Show incomplete evidence on failed validation, with an extractive view for small models. A valid ID alone never earns a “verified fact” badge.
* In `S/local_runtime.rs`, `local_worker.rs`, `local_engine.rs`, `ai_client.rs` and `R/state.rs` use interruptible lock acquisition, absolute load and cancellation deadlines, stream idle timeout and a bounded recovery retry. Reap unresponsive workers, reset busy state and retain useful diagnostics without prompt text. Keep existing prefix reuse (`S/local_engine.rs:613–630`). Benchmark CPU threads and prefill batches, smaller outputs and release optimization separately. Ship the fastest stable profile meeting quality gates, with current portable behavior as fallback.
* Delay directory scans, provider hydration and dialog warming until interactive. Preserve immediate shortcut registration. Limit rerenders to the streaming row and window long histories. Offer explicit keep-warm or idle unload, with low-memory eviction. Improve provider selector discovery, shortcut collision feedback and contrast tests across all eight themes.

**Risk.** Tiny models may cite poorly even with perfect retrieval. Tokenization round trips and a second validation model can erase speed gains. Batch token counts, keep validation deterministic and avoid a second generator.

**Tests and exit.** Run held-out grading, duplicated filenames, repeated quotes, emoji offsets, adversarial document instructions, very small negotiated contexts, changed revisions, stale replies after Stop, hung and crashed worker, stalled remote stream, keyboard and high-DPI scenarios. Require the launch, memory, stop, generation and claim gates. If lexical paraphrase misses block the overall retrieval target, release only the qualified lexical reader and report those misses until Phase 4. No unqualified accuracy claim. This is the recommended point for the major version launch if the gates pass.

## Phase 4 · Optional local semantic search · M

**Goal.** Find paraphrases without uploading content or slowing down exact searches. **Depends on** Phases 2–3, reviewed encoder artifact and license, and a measured lexical gap.

* In `S/embedding.rs`, `S/local_worker.rs`, `S/index_jobs.rs` and `src/lib/catalog.ts` implement one optional signed or digest-pinned encoder pack using the [encoder experiment](RESEARCH.md#search-and-inference). Validate tokenizer, maximum input, query prefix, pooling and vector normalization against a reference set. Fail safely to lexical mode on incompatible hardware or checksum failure.
* Store vectors separately by revision, span and complete embedding fingerprint. Reject missing, duplicated, reordered without indices, malformed or non-finite outputs. Persist batch progress. Pause and unload the encoder under memory pressure. Reuse one query embedding across the set. Never silently use a cloud endpoint.
* Update `S/vector_store.rs` and `S/context_engine.rs` to filter at SQL level, use bounded exact top-k, fuse deterministic ranks, merge overlapping spans and apply route-specific evidence thresholds. Return lexical hits immediately. Freeze the answer evidence before generation to avoid late candidate changes. Surface partial coverage, disk use and remove/rebuild in `RagContextTab.tsx`.

**Risk.** An English encoder may degrade names, codes or other languages. A second runtime increases installer weight and contention. Keep the pack removable and lexical search independent.

**Tests and exit.** Compare lexical, vector-only and hybrid over identical scopes, full stress corpus and cold start. Test interrupted pack download, revision change mid-batch, model upgrade, mismatched dimensions, no RAM headroom and uninstall. Require the paired hybrid improvement, final retrieval, memory and privacy gates. If no pack passes, retain lexical search and publish the evaluation internally. Consider reranking only when top-20 contains the answer but top-five misses persist. Require ≥5 percentage points better hit rate within the same latency budget.

## Phase 5 · Compare two documents with paired evidence · M

**Goal.** Answer “What changed about cancellation fees?” with both clauses visible and independently checkable. **Depends on** Phase 3. Phase 4 is optional.

* Build `S/compare_documents.rs` and `src/components/chat/DocumentComparison.tsx`. Pin exactly two revisions and one focus question. Search each side independently with the same query, align by heading and terms, reserve space per side and show original excerpts before generating a summary. Reuse the encoder output if installed.
* Classify rows as supported difference, agreement, conflict or insufficient evidence. Label one-sided misses “not found in searched passages”. Never infer removal or absence from a search miss. Save a comparison in the chat with cited revision IDs and export a Markdown table with optional quotes, excluding paths by default. Apply the same remote preview, history and deletion rules.
* Keep model comparison available separately in Advanced. Avoid parallel local generation. Reuse the same reader, budget and citation controls.

**Risk.** Near matches, changed units and conflicting dates can create a plausible but false comparison. Scope the first version to user-selected topics, not exhaustive contract redlining.

**Tests and exit.** Evaluate the labeled 50 pairs including reordered sections, changed numbers, unit shifts, same filename and missing pages. Both links must open their respective pinned revisions after restart. Require the comparison gate and zero cross-side citation swaps. When support fails, ship side-by-side search without a generated verdict.

## Phase 6 · Optional scanned-page recovery · L

**Goal.** Recover machine-printed pages locally while preserving provenance. **Depends on** Phase 2 page jobs, Phase 3 evidence UI, owner demand and a reviewed distribution path for renderer, OCR binary and language data. Independent of Phases 4–5.

* Add `S/ocr_worker.rs` and job types in `S/index_jobs.rs`. Prototype the [PDFium and Tesseract option](RESEARCH.md#ingestion-and-reading) in a constrained helper. Detect low coverage, show affected pages and estimated work, then require user action before downloading a pack or processing. Run one page at a time and yield to chat. Restrict temporary storage and remove it on completion, cancel and next startup after crash.
* Add an extraction review panel, language selection and retry in the reader. Version OCR text separately, store page and bounding boxes with rotation transforms, display OCR provenance and keep digital text on mixed pages. Prevent duplicate indexing. Never upload a failed page for recovery.

**Risk.** Native packaging, malformed documents, memory spikes and digit substitutions. Do not claim reliable handwriting or exact tables. Preserve the original page for inspection.

**Tests and exit.** Exercise blank, rotated, mixed, noisy, encrypted, huge and malformed pages, kill/restart, cancellation and pack removal. Verify page identity, offline operation and the OCR time, memory and phrase gates. If packaging or quality fails, keep the scan detector and explain how to import an externally OCRed copy.

## Decisions reserved for the owner

| Decision | Recommendation and consequence |
|---|---|
| What privacy promise should be public? | Make local processing the default, ask once per service address and offer optional review of every message and strict offline mode. Retire automatic cloud embeddings, including for existing users. This trades some convenience and legacy hybrid behavior for a comprehensible boundary. |
| Which users and devices define success? | Commit to Windows 11 x64, 8 GB CPU-only as the floor and English printed documents first. Fund a second language set before promising multilingual quality. |
| Who owns release trust and distribution? | Assign production updater key custody and recovery, publish signed manifests for every automatic channel release, and decide the repository license. Until then label downloads manual where appropriate. Keep production signing separate from tests. |
| How long should evidence survive a source change? | Retain only cited historical spans by default with a visible purge option. Require explicit consent to retain full historical versions. Explain local plaintext storage and what remains in copies. |
| What to fund after the core? | Approve Phases 1–3 now. Prefer measured semantic improvement and paired comparisons over catalog expansion. Move OCR earlier only if representative users regularly hit unreadable scans and the optional pack is supportable. |
