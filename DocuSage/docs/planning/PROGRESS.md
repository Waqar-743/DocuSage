# DocuSage v3 progress

Audit against the implementation plan on feature/v3-upgrade, starting at 078f4bb. Windows 11 x64, 8 GB, CPU and English are the primary targets. Windows 10 remains in scope. A passing unit suite does not qualify an installer or a model.

| Phase | In place | Gaps and release checks |
| --- | --- | --- |
| 1A | Scoped displacement, invalid FTS, budget, stale revision, PDF fixtures, opt-in stage and submit-to-paint opportunity timers. Hash-pinned 200-question synthetic diagnostic. | Actual first focus and painted UI, pre-change A/B runs, independent acceptance set and support grading remain open. |
| 1B | Lexical overlay and migration notice, native grants, single-use preview, endpoint-bound credentials, offline policy, interrupted streams and backup quarantine. Preview uses indexed fixtures, enabled profiles and cancellable waits. | Packaged network trace and full provider matrix. Website claims corrected. |
| 1C | Authorized candidates, typed misses, atomic replacement, job revocation, impact preview, multi-chat detach and optional purge including comparison evidence. | The removal dialog shows affected chats and sets. |
| 1D | Guarded downloads and removal, CSP, manual updater, signed manifest verification and website CI assertion. Windows no-bundle release build passed during development with LTO disabled. | Privacy check fails in index.html, src/marketing/data.ts and src/marketing/PrivacyVault.tsx. Fix before publishing. Final installer upgrade and interruption rehearsal, signed staging and real GGUF smoke test pending. |
| 2 | Side-by-side SQLite copy with Windows space check, journal, sample hashes and version guard. Integrity and FTS rebuild API, backup validation, opt-in checkpoints and 50-row branch pages. Exact spans, partial pages, saved sets, 64 MiB cache cap, unchanged refresh shortcut, bounded search, cancellation during SQL and hashing. | WebView stays authoritative pending forced power-loss, disk-full and downgrade tests. No automatic legacy cleanup, durable job resumption or authoritative SQLite cutover. Repair, relink and search are in the interface; painted search timing is unmeasured. |
| 3 | Complete history turns, worker template token limit, bounded local excerpt reduction, conservative remote estimate, scope and whole-text disclosure, quote and alias checks, stream sequence, worker deadlines and idle eviction. A child process test covers a crash, Stop while hung, ignored late output and redacted reporting. | CPU tuning, real model support grading, 100-cycle qualification, startup, themes and keyboard tests remain open. Event sequence and whole-text flags are wired. |
| 4 | Test-only encoder parity, indexed atomic batches, separate span vectors with complete fingerprint, stale/duplicate/nonfinite/low-memory rejection, bounded ranking and lexical diagnostic. | Keep lexical only. No qualified pack, active enrichment, hybrid gain or live memory result. Legacy vectors are excluded from the production scan. |
| 5 | Independent pinned columns, cancellable comparison, conservative term and heading alignment, page warnings, validated Markdown rows and retained citations. Reader supports live context and explicit snapshot access. Synthetic 50-pair identity and reordered heading checks. | Human grading of supported clauses is outstanding. Keep generated verdicts off. |
| 6 | Low-coverage detection and local OCR guidance. Test-only helper enforces digest pins, page and time limits, geometry, cancellation and scratch cleanup. The evaluation scores page identity, clean and degraded phrase coverage, character errors and latency at 200 and 300 dpi. | No pack installation, searchable OCR revisions, crash cleanup, memory certification or reviewed 30-page quality result. Keep the detector only. |

## Interface

Connected features include service and address permission, optional review before each online message, offline-only mode, find in files, passage reader, document comparison, saved selections, indexing jobs, removal impact, backup options, index repair and manual update downloads. 24 Vitest tests, the desktop frontend build, the website smoke test and the privacy assertion pass. Screens were checked in a browser with preview data, not in the packaged app.

## Needs owner

- Production signing custody, recovery, release approval and repository licence. Manual downloads only until qualified.
- The live model test is pinned in the workflows to the SHA-256 that the Qwen repository on Hugging Face publishes for Qwen 2.5 1.5B Instruct Q4_K_M. Set the repository variable DOCUSAGE_TEST_GGUF_SHA256 to override it. Reviewed English encoder, redistribution permission, digest and reference vectors for Phase 4.
- Confirm OCR demand and supply reviewed PDFium helper, Tesseract, English data, redistribution terms and representative scan fixtures for Phase 6.
- Reference machines, independent reviewers and any paid provider credentials for live qualification. Synthetic tests use no real user documents or keys.

## Optional evaluations

Both harnesses run only under Rust tests. They have no download or activation commands. Use local reviewed files in a disposable offline test environment.

- Run `cargo test --locked --lib encoder_parity -- --ignored` with DOCUSAGE_TEST_ENCODER, DOCUSAGE_TEST_ENCODER_SHA256 and DOCUSAGE_TEST_REFERENCE. The reference JSON contains triples of text, a query boolean and 384 floats. Include query and document rows. Passing parity still requires paired retrieval, resource and distribution checks.
- Run `cargo test --locked --lib english_scan -- --ignored --nocapture` with absolute paths in DOCUSAGE_TEST_PDFIUM, DOCUSAGE_TEST_TESSERACT, DOCUSAGE_TEST_ENG, DOCUSAGE_TEST_SCAN and DOCUSAGE_TEST_SCAN_LABELS. Supply an independently reviewed pin for each variable by appending _SHA256 to its name. ENG must point to eng.traineddata. The renderer receives PDF path, one-based page number, dpi, output PNG path and maximum pixel count.
- Scan labels are a JSON array with exactly 30 distinct clean pages and optional additional degraded pages. Each object has page, phrase, transcript, optional clockwise rotation in degrees and optional degraded boolean. Transcripts use spaces between words. The harness reports aggregate counts only. Measure peak process-tree memory separately. Do not activate a helper based on phrase coverage alone.

## Measurement log

Debug and release custom-protocol Rust suites each passed 60 tests with five opt-in checks skipped. One release run exposed a race in the log tail test. Isolating its fixture and writing crash reports to the worker's own log fixed the failure on rerun. TypeScript and 21 Vitest tests passed. A clean frontend install in an isolated copy also passed check, unit tests and one Playwright website smoke test during development. The website privacy assertion passes after the copy correction.

The Windows no-bundle build started before the last search, reader and worker edits, so repeat it at release. The executable rejected a corrupt GGUF with exit code 1. Four offline PowerShell checks of the CI download helper covered absent and incorrect pins, failed transfer, successful verification and staging cleanup. No live model was downloaded or run.

The final lexical run found all expected top-five passages on 130/150 answerable questions (86.7%, below the 90% gate). Exact 50/50, table 20/20, follow-up 20/20, multi-file 20/20 with both sides, paraphrase 20/40. Span recall was 150/170. All 30 unanswerable and 20 wrong-scope searches returned no hits. This measures retrieval only. No model or grader was involved.

Run the synthetic diagnostic with `cargo test --locked --lib lexical_quality -- --ignored --nocapture`. The development and holdout families have separate document IDs and shared templates. Each has 25 exact, 20 paraphrase, 10 table, 10 follow-up, 10 multi-file, 15 unanswerable and 10 wrong-scope questions. Expected chunks, answers and forbidden files are deterministic. The initial run exposed a false match on the word “is” in all 30 unanswerable questions. The correction filters common English function words only when informative terms remain. Because both splits were inspected, collect a fresh independent set before acceptance.

Windows 10 Pro, approximately 8 GB visible RAM. The release custom-protocol harness with LTO disabled measured 30 imports per fixture. Text median 325 ms, p95 528 ms, maximum 577 ms. PDF median 1,301 ms, p95 1,495 ms, maximum 1,825 ms. Full-library debug search at 100k chunks had p95 731 ms. These runs do not qualify the Windows 11 reference targets.

An earlier migration checkpoint passed 53 tests with four ignored in both Rust profiles after updating native dependencies. Coverage includes interrupted staging, WAL copy, invalid future schema, FTS repair, 10k messages and shared branch prefixes. The first concurrent release attempt used a dependency graph from before the manifest edit and failed. A fresh locked run passed.

Local Windows GNU debug diagnostics only. Earlier local logs recorded 30 clean imports per fixture with p95 of 1.355 s for 1 MiB text and 3.087 s for 50 text PDF pages. The prior scoped runner recorded p95 of 27.35 ms at 10k chunks and 118.17 ms at 100k for 500 eligible rows. These are backend timings on this machine, without the WebView.

With scope-local BM25 for up to 16 sources, 1,000 chunks and 1.25M source characters, the debug Rust harness measured 13.31 ms and 25.95 ms respectively (100 warm runs each, 1.95×). The small-scope path retokenizes selected text. Larger scopes retain the on-disk index. The earlier harness was a separate build, so this is not a paired speedup estimate. The GNU test manifest fix removed duplicate resource warnings. Rust 51 passed, 4 ignored. TypeScript and 18 Vitest tests passed.
