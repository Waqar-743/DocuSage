# DocuSage v3 progress

Audit against the implementation plan on feature/v3-upgrade, starting at 078f4bb. Windows 11 x64, 8 GB, CPU and English are the primary targets. Windows 10 remains in scope. A passing unit suite does not qualify an installer or a model.

| Phase | In place | Gaps and release checks |
| --- | --- | --- |
| 1A | Scoped displacement, invalid FTS, budget, stale revision, PDF fixtures, opt-in stage and submit-to-paint opportunity timers. | Actual first focus and painted UI, pre-change A/B runs, locked 200-question set and independent grading remain open. |
| 1B | Lexical overlay and migration notice, native grants, single-use preview, endpoint-bound credentials, offline policy, interrupted streams and backup quarantine. Preview uses indexed fixtures, enabled profiles and cancellable waits. | Packaged network trace and full provider matrix. Frontend owner must correct excerpts-only website claims. |
| 1C | Authorized candidates, typed misses, atomic replacement, job revocation, impact preview, multi-chat detach and optional purge including comparison evidence. | UI owner must present affected records and confirm the requested removal scope. |
| 1D | Guarded downloads and removal, CSP, manual updater, signed manifest verification and website CI assertion. | Privacy check fails in index.html, src/marketing/data.ts and src/marketing/PrivacyVault.tsx. Fix before publishing. Release build, installer upgrade and interruption rehearsal, signed staging and real GGUF smoke test pending. |
| 2 | Side-by-side SQLite copy with Windows space check, journal, sample hashes and version guard. Integrity and FTS rebuild API, backup validation, opt-in checkpoints and 50-row branch pages. Exact spans, partial pages, saved sets, 64 MiB cache cap, unchanged refresh shortcut, bounded search, cancellation during SQL and hashing. | WebView stays authoritative pending forced power-loss, disk-full and downgrade tests. No automatic legacy cleanup, durable job resumption or authoritative SQLite cutover. UI owner covers repair, relink, keyboard and painted search. |
| 3 | Complete history turns, worker template token limit, bounded local excerpt reduction, conservative remote estimate, scope and whole-text disclosure, quote and alias checks, stream sequence, worker deadlines and idle eviction. | CPU tuning, real model support grading, hung-worker and 100-cycle qualification, startup, themes and keyboard tests remain open. Frontend owner must pass event sequence and display all whole-text flags. |
| 4 | Test-only encoder parity and bounded vector ranking (daedf20). | Keep lexical only. No qualified encoder, persistent enrichment, hybrid gain or memory result. |
| 5 | Independent revision-pinned columns, save and Markdown export (bc6f5fc). Synthetic 50-pair identity check. | Improve pairing and retention. Human grading of supported clauses is outstanding. Keep generated verdicts off. |
| 6 | Low-coverage detection, external OCR guidance and test-only page helper (3a07cc6). | Validate artifacts and page geometry. No pack installation, searchable OCR revisions or 30-page quality result. |

## Needs owner

- Production signing custody, recovery, release approval and repository licence. Manual downloads only until qualified.
- Reviewed GGUF digest for reference runs. Reviewed English encoder, redistribution permission, digest and reference vectors for Phase 4.
- Confirm OCR demand and supply reviewed PDFium helper, Tesseract, English data, redistribution terms and representative scan fixtures for Phase 6.
- Reference machines, independent reviewers and any paid provider credentials for live qualification. Synthetic tests use no real user documents or keys.

## Measurement log

Windows 10 Pro, approximately 8 GB visible RAM. The release custom-protocol harness with LTO disabled measured 30 imports per fixture. Text median 325 ms, p95 528 ms, maximum 577 ms. PDF median 1,301 ms, p95 1,495 ms, maximum 1,825 ms. Full-library debug search at 100k chunks had p95 731 ms. These runs do not qualify the Windows 11 reference targets.

The debug and release custom-protocol suites both passed 53 tests with four ignored after updating native dependencies. Coverage includes interrupted staging, WAL copy, invalid future schema, FTS repair, 10k messages and shared branch prefixes. The first concurrent release attempt used a dependency graph from before the manifest edit and failed. A fresh locked run passed.

Local Windows GNU debug diagnostics only. Earlier local logs recorded 30 clean imports per fixture with p95 of 1.355 s for 1 MiB text and 3.087 s for 50 text PDF pages. The prior scoped runner recorded p95 of 27.35 ms at 10k chunks and 118.17 ms at 100k for 500 eligible rows. These are backend timings on this machine, without the WebView.

With scope-local BM25 for up to 16 sources, 1,000 chunks and 1.25M source characters, the debug Rust harness measured 13.31 ms and 25.95 ms respectively (100 warm runs each, 1.95×). The small-scope path retokenizes selected text. Larger scopes retain the on-disk index. The earlier harness was a separate build, so this is not a paired speedup estimate. The GNU test manifest fix removed duplicate resource warnings. Rust 51 passed, 4 ignored. TypeScript and 18 Vitest tests passed.
