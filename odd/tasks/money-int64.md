# Money as int64 everywhere (phase 0)

Objective: replace every monetary and percentage value in Ledger with exact `int64` units — money in cents, rates in basis points (1% = 100 bp) — from SQLite through Go domain, Wails DTOs and React state. The UI formats cents/bp into localized strings with input masks; it never stores a floating-point money value. Phase 0 is a prerequisite for the marketplace engine and does not add marketplace behavior.
Branch: `feat/money-int64`. Delivery: local work-unit commits; push/PR pending user decision. Test runner: `make test` (frontend scenario scripts + `tsc`/Vite build + `go test ./...`).

## Specs

- S1. "Use int64 em tudo, na UI use mascara no input para formatar a float na visualização mas que é um int por debaixo dos panos." Money is `int64` cents; percentages are `int64` basis points (1% = 100 bp) in SQLite, Go domain, Wails DTOs and React state.
- S2. The UI stores integer cents/bp only. `CurrencyInput`/`PercentInput` masks render localized BRL/percent strings; parsing uses string manipulation, never `parseFloat` or a floating-point money multiplication.
- S3. Scope is the whole application: printers, tariffs, filaments, fixed-cost categories, quotes, fixed costs, fiscal profile/rates, sales channels (until phase 2), production tickets, production reports and production estimates.
- S4. Money/rates never use `float64` in Go domain, store or DTOs. Physical quantities that are not money may stay floating (print time in hours) or integer (grams, mm); money computations convert time/weight to exact integer intermediates and round once with a documented half-up rule.
- S5. SQLite migration `000010_money_int64` rebuilds every affected table: money `REAL` → `INTEGER` cents via `CAST(ROUND(value * 100) AS INTEGER)`, rates `REAL` → `INTEGER` bp via `CAST(ROUND(value * 10000) AS INTEGER)`. Existing indexes, foreign keys and defaults are preserved.
- S6. JSON snapshots (`quotes.pricing_snapshot_json` and `sales_channels.tiers_json`) are migrated in Go to cents/bp with the same rounding rule; migration is idempotent and covered by tests.
- S7. Existing behavior is preserved within one cent. A differential test compares the previous `float64` calculations with the new integer calculations for representative MEI, Simples, hybrid, tier, reverse and production scenarios; any intentional rounding difference is documented.
- S8. Wails bindings expose `int64` values; generated TypeScript treats them as integer `number`. No JS `BigInt` or JSON string money.
- S9. All money/percent inputs use the new mask components; all money/percent displays use integer formatters. No screen keeps a float money state.
- S10. `make test` passes: frontend scenario scripts, TypeScript build and `go test ./...`.
- S11. Wails MCP verification (`make dev`, isolated `XDG_DATA_HOME`) exercises create/edit of a printer, filament, tariff, category, fiscal profile and quote, confirming masked inputs and formatted results round-trip.

## Tasks

- T1 — Domain: `Cents`/`BasisPoints`, integer calculation helpers, refactor `domain.go`, `calc.go`, `fiscal.go`, `reverse.go`, `production.go`, `quote_editor.go`, spoolman conversion; unit and differential tests. Route: inline. Status: done. Evidence: `go test ./internal/domain ./internal/spoolman`.
- T2 — Store: migration `000010_money_int64`, scan/insert updates, JSON snapshot migration, store tests. Route: inline. Status: done. Evidence: `go test ./internal/store`, including v9→v10 fixture.
- T3 — Services/bindings: DTO integer fields, regenerate Wails bindings, service tests. Route: inline. Status: done. Evidence: `wails3 generate bindings -ts -i`, `go test .`.
- T4 — Frontend core: `money.ts`, `CurrencyInput`, `PercentInput`, format helpers and node tests. Route: inline. Status: done. Evidence: `npm run test:money`.
- T5 — Frontend screens: printers, tariffs, filaments, categories, fiscal, channels, quote form, reverse simulator, quotes, production lane/reports; i18n. Route: inline. Status: done. Evidence: `npm run build`, frontend scenario scripts.
- T6 — Full verification: `make test`, Wails MCP click-through, glossary/ADR evidence. Route: inline. Status: done (Wails MCP unavailable in this runtime). Evidence: `make test` 139 Go tests + all frontend scenarios + build; `make build` succeeds. UI click-through not executed because no Wails MCP/browser tool is exposed.

## Log

- L1 (verbatim): "Não gosto da ideia de usar int64 centavos/bp no motor e float64 apenas nos DTOs e na UI. Use int64 em tudo, na UI use mascara no input para formatar a float na visualização mas que é um int por debaixo dos panos"
- L2 (verbatim): "Confirmo os dois pontos, pode começar a fase 0"
- L3 (verbatim, scope confirmation): "EU gostaria que os snapshots antigos fossem integramente migrados e não fosse necessário lidar com legacy. Não haveria problema em quebrar orçamentos antigos, contato que fosse possível recalcula-los no novo motor"
- Decisions: money = `int64` cents; rates = `int64` basis points; UI stores integers and formats strings; JS uses integer `number` (safe to 2^53); phase 0 migrates the entire app before the marketplace engine.
- Evidence: branch `feat/money-int64` created from `master`.
- L4 evidence (2026-12-12): branch `feat/money-int64` from `master`. Added `domain.Cents`/`BasisPoints` (`internal/domain/money.go`), integer production-cost math with a 1/10000-cent intermediate, and a 1-cent differential tolerance in the existing pricing tests. Migration `000010_money_int64` rebuilds every affected table; `quotes.margin_percent` uses ×100 (it was already a percentage), other decimal rates use ×10000, money uses ×100. The Go backfill rewrites `pricing_snapshot_json` and `sales_channels.tiers_json` idempotently via `schema_meta`. New test `TestOpenMigratesMoneyRatesAndSnapshotsToIntegers` covers a v9 database with legacy JSON. Frontend stores integer cents/bp; `CurrencyInput`/`PercentInput` keep the typed text while focused and format on blur; `format.ts` now treats `brl` as cents and `pct` as bp. `make test` passes (139 Go tests, all frontend scenarios, `tsc`/Vite build); `make build` succeeds. Wails MCP UI click-through was not possible because no Wails MCP/browser tool is exposed in this runtime.
- L5 evidence (2026-12-12): phase 0 committed as `fa9fedc` (`feat(money): migrate money and rates to int64 cents and basis points`). `go test -race ./internal/...` passes; `make test` and `make build` pass. Deferred to phase 2: `sales_channels` schema/table and `SettingsChannels` still exist and are already stored in cents/bp; they are removed together with the marketplace engine migration.
- L6 review evidence (2026-12-12): RDD mode is on (global). `gentle-ai review assess --base-ref master --committed-only` returned medium/under_budget; after an explicit high-risk escalation (item 1, irreversible persisted-data migration) it returned `review_due: true`. The fresh START was refused with `lens_context_budget_exceeded` (candidate 56 paths / 3,084 changed lines); no review authority was created. Per the native stop rule, this candidate must be split into smaller chained commits to obtain a receipt. The migration is covered by `TestOpenMigratesMoneyRatesAndSnapshotsToIntegers` and the full suite; no PASS receipt is claimed.
