# Feature: store-performance

Implement the seven store optimizations from the loading-slowness audit (P1-P7), keeping every user-visible behavior and migrating existing databases transparently.

Branch: `perf/store-performance` · Delivery: `ask-on-risk` (forecast ~950 authored lines, 7 work-unit commits; push/PR remain the user's decision) · Test runner: `make test`; focused: `go test ./internal/store/ ./...` and `cd frontend && npm run test:quotes && npm run test:production-board && npm run build`; bindings: `wails3 task generate:bindings`.

## Specs

- **S1 — Transparent database-file migration (P1).** Opening an existing database in rollback-journal mode creates a one-time backup at `<db>.bak` (first copy preserved), converts the file to WAL before any schema migration, and leaves fresh, empty, or already-WAL databases untouched. The app pool allows concurrent readers (WAL) while writes stay serialized by SQLite. User quote: "gostaria que a app migração o arquivo de banco de dados de forma transparente para o usuário".
- **S2 — Batched Spoolman import (P2).** The import writes every filament in a single transaction; manual and `spoolman_id` upsert semantics, assigned IDs, and error behavior stay identical to repeated `SaveFilament` calls.
- **S3 — Light quote-order usage for the Quotes popover (P3).** The Quotes screen no longer loads `ListProductionOrders` for the per-row popover. A dedicated query returns only open orders with the ticket count for the selected quote; it loads on open and reloads after add/remove, and creating an order still adds the quote.
- **S4 — Light quote options for the production board (P4).** The board and its add-ticket picker load only quote `id`/`name` (same `updated_at` ordering), not full quote summaries with filaments.
- **S5 — Quotes list without the filament join (P5).** `ListQuotes` returns only quote rows. Filament colors for the visible page are fetched separately, preserving client-side search/sort/pagination, per-quote deduplication, plate order, and the tooltip's full name list.
- **S6 — Child/FK indexes (P6).** Migration 8 adds indexes for `quote_filaments(filament_id)`, `quote_fixed_costs(category_id)`, `quotes(printer_id)`, `quotes(tariff_id)`, and `production_tickets(column_id)`; the down migration removes them.
- **S7 — Batched quote calculation and inserts (P7).** `CalculateQuote` resolves all filament prices and category names with one query per collection instead of one per row, keeping the existing error messages; `SaveQuote` prepares its inserts once inside the transaction. `GetQuote` stays as three indexed point queries (a join would multiply rows for no measurable gain).
- **S8 — Behavior preserved and proven.** Calculation results, margin/price derivation, delete guards, production board/report data, quote ordering, locale-aware client sorting/search, and API shapes used by the UI keep working. Existing tests that pin changed structure are updated intentionally; new tests pin the new queries. `go test ./...`, the frontend suites, `npm run build`, and the Wails bindings generation pass.

## Tasks

- [x] T1 — S1 — inline — transparent WAL migration, `<db>.bak`, `synchronous=NORMAL`, pool 4, tests, README. Commits `26beb40`, `5c6ca87`.
- [x] T2 — S2 — inline — `Store.SaveFilaments` in one transaction + `ImportSpoolman` uses it + tests. Commit `84dda25`.
- [x] T3 — S3 — inline — `ListQuoteOrderUsage` + service + Quotes popover lazy load + scenario test updates. Commit `74aedac`.
- [x] T4 — S4 — inline — `QuoteOption` + `ListQuoteOptions` + board/lane + bindings + tests. Commit `b45fe26`.
- [x] T5 — S5 — inline — light `ListQuotes` + `ListQuoteFilaments` + per-page colors + tests. Commit `01f9b8f`.
- [x] T6 — S6 — inline — migration `000008` up/down + version/index tests. Commit `9b92df4`.
- [x] T7 — S7 — inline — batched `CalculateQuote`, prepared inserts in `SaveQuote`, error tests. Commit `6cc5e33`.
- [x] T8 — S8 — inline — bindings, `make test`, independent verification, native review. Commits `2f0fe2c`, `40b2afb`; 4R approved and acknowledged (authority burned).

## Log

### L1 — 2026-12-11 — User request (verbatim)

```text
gostaria que a app migração o arquivo de banco de dados de forma transparente para o usuário
```

### L2 — 2026-12-11 — User request (verbatim)

```text
Gere o plano para implementar p1 a p7 e faça a implementação na sequência
```

### L3 — 2026-12-11 — Decisions

- P1 was implemented before this branch was created; T1 lands it in this branch (commit `26beb40`).
- P3 and P5 share the Quotes screen but stay separate work units so each behavior is reviewable alone.
- P5 keeps search/sort/pagination on the client because name sorting is locale-aware; the heavy part removed is the full-list filament join and the repeated per-quote rows.
- P7 leaves `GetQuote` on its three indexed point queries; a join would multiply quote rows and add no measurable win.

### L4 — 2026-12-11 — Implementation evidence

- S1: WAL conversion + backup covered by `TestOpen*` (13 tests) including byte-identical backup, idempotent backup, failed-backup safety, corrupt file, empty file, already-WAL, backup-before-migration, concurrent readers/writers. Independent verifier: no blockers; advisories addressed with the pid-suffixed temp name, README wording, and single-connection down-migration test.
- S2: `go test ./internal/store -run TestSaveFilaments` green; import now one transaction.
- S3: `TestListQuoteOrderUsageCountsTicketsPerOpenOrder` green; `npm run test:quotes` green; frontend build green.
- S4: `TestListQuoteOptionsReturnsOrderedReferences` green; `npm run test:production-board` green.
- S5: `TestListQuoteFilamentsReturnsColorsForQuotes` green; quotes scenario green; build green.
- S6: migration version 8; `TestStorePerformanceIndexesExist` and down-migration test green.
- S7: `TestCalculateQuoteReportsMissingReferences` green before and after the batching; quote round-trip green.
- `go test ./...`: 91 passed, 7 packages. `make test` and bindings regeneration run at T8.

### L5 — 2026-12-11 — 4R review and correction

- Native 4R review (risk, resilience, readability, reliability) over `master...HEAD`: 4 lens outputs, refuter corroborated the severe finding, one bounded correction.
- Blocker (all four lenses + verifier): `ListQuoteOrderUsage` returned completed-but-not-archived orders, while the baseline popover also hid `completedAt`. Fixed in `2f0fe2c` (`AND o.completed_at IS NULL`) and pinned by the completed-only order in `TestListQuoteOrderUsageCountsTicketsPerOpenOrder` (correction: 18 authored lines, within the 200-line budget).
- Targeted validator: original criterion passed, no correction regression. Review state `approved`; `review acknowledge-approved` consumed revision `sha256:be18e...` and burned authority (`gentle-ai.review-acknowledged/v1`).
- Non-blocking follow-ups reported by the review, deliberately not applied to this candidate: `synchronous=NORMAL` power-loss durability trade-off; backup raw file copy vs a second instance/hot journal; chmod-based backup-failure test is root/Windows dependent; new popover count logic pinned by source assertions rather than a unit test; minor readability suggestions (IN-clause helper, ordering-assumption comment, `visibleIds.join` comment, named pool constants).
