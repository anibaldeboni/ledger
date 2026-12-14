# Marketplace review advisories (follow-up session)

Objective: resolve the five non-blocking advisories from the approved T6 reliability review without reopening the reviewed candidate. Each advisory is a separate, small work unit; do not re-run native review on the already-approved T6 target. Branch: `feat/marketplace-engine`. Base commits: reviewed T6 `527027d` + correction `608a6bd`; evidence `b5c89c4`. Test runner: `make test`; build: `make build`.

## Read first

- `odd/tasks/marketplace-engine.md` (feature contract, decisions, review evidence)
- `docs/adr/0007-marketplace-engine.md`
- This file, then the exact files named per advisory.

Do not touch untracked `docs/regras-*.md`.

## Specs

- S1. R3-002: a malformed legacy quote snapshot must not be silently skipped by `migrateLegacyQuoteSnapshots`. It must become an explicit safe snapshot with `MigrationError`/`LegacySnapshot`, and the migration must still drop `sales_channels` and be idempotent.
- S2. R3-003: migration of legacy tiers must be proven at the band boundary. A test must evaluate a migrated snapshot at `threshold-1` and `threshold` and assert the tier replaces fixed fee/freight exactly like the old resolver did.
- S3. R3-004: `ReverseResult` must expose CBS and IBS separately for the hybrid reverse case so `Das + CBS + IBS == Taxes` and the result components reconcile; the reverse UI may show them when non-zero.
- S4. R3-005: the service reverse test must assert a cent-rounded margin/profit contract instead of accepting a 10-basis-point difference.
- S5. R3-006: `hasPricingSnapshot` must have a scenario test for a marketplace-only snapshot with all fiscal fields zero; opening such a quote must preserve its marketplace rules/inputs.
- S6. Each advisory gets its own commit; `make test` and `make build` pass at closure.

## Tasks

- T1 — R3-002 malformed snapshot fallback. Status: done. Commit `ba04597`.
- T2 — R3-003 migrated tier boundary test. Status: done. Commit `5905306`.
- T3 — R3-004 hybrid reverse CBS/IBS decomposition. Status: done. Commit `2672f4d`.
- T4 — R3-005 reverse test tolerance. Status: done. Commit `daa2bb9`.
- T5 — R3-006 marketplace-only snapshot predicate test. Status: done. Commit `bcd4573`.
- T6 — Closure: `make test`, `make build`, evidence. Status: done. Evidence: below.
- T7 — Post-closure native review and real app check (`make dev` + Wails MCP). Status: done. Evidence: L4/L5.
- T8 — Fix the six informational findings from L4. Status: done. Evidence: L6/L7.

## Advisory details

### R3-002 — malformed snapshot skipped

Location: `internal/store/legacy_marketplace_migration.go` around the `json.Unmarshal` error in `migrateLegacyQuoteSnapshots`.
Current behavior: `if err != nil { continue }` leaves the old JSON shape; runtime no longer has `Channel`, so fees are silently lost and the quote calculates as direct.
Fix direction: write a v2 `domain.PricingSnapshot` with `SchemaVersion=2`, `MigrationError`, `LegacySnapshot=raw`, and `Marketplace=nil` (or a clearly named safe direct snapshot). Add a migration test with malformed JSON asserting the fallback and that the table is still dropped/marker set.

### R3-003 — migrated tier boundaries unproved

Location: `internal/store/legacy_marketplace_migration.go` `legacyRulesFromChannel` (bands) and `internal/store/money_migration_test.go`.
Current behavior: migration test queries rule rows but never evaluates the migrated snapshot at a threshold boundary. The old `TestTierCrossing`/`TestTierBelowThresholdKeepsBase` were removed with the legacy engine.
Fix direction: add a test that migrates a channel with a tier and calls `domain.EvaluateMarketplace` on the frozen snapshot at `threshold-1` and `threshold`; assert base fee/freight before the threshold and tier fee/freight at the threshold. Keep it in the store migration test or a focused domain test with the migrated rules.

### R3-004 — hybrid reverse DAS/CBS reconciliation

Location: `internal/domain/reverse.go` (`Das: das`) and `internal/domain/marketplace_calc.go` (`marketplaceTaxParts`).
Current behavior: `Taxes` includes reduced DAS + CBS + IBS, but `ReverseResult` only exposes DAS; components do not add up.
Fix direction: add `CBS Cents` and `IBS Cents` to `ReverseResult`, populate from `marketplaceTaxParts` for the competitor price, keep `Das` as the reduced DAS, and add a hybrid reverse test asserting `Das+CBS+IBS == Taxes`. Regenerate bindings and optionally show the two rows in `ReverseSimulator`.

### R3-005 — reverse test tolerance

Location: `services_test.go` around the reverse margin tolerance.
Current behavior: allows `diff < -10 || diff > 10` basis points.
Fix direction: tighten to the cent-rounded contract after the R3-003/R3-004 corrections; adjust the expected value only if it is a documented one-cent rounding difference. Add/keep an exact profit assertion.

### R3-006 — marketplace-only `hasPricingSnapshot`

Location: `frontend/src/lib/fiscal.ts` and `frontend/tests/fiscal/scenarios.mts`.
Current behavior: `if (pricing.marketplace) return true;` exists, but no scenario covers a marketplace snapshot with all fiscal fields zero; QuoteForm would otherwise fall back to `emptyPricing` and drop the marketplace.
Fix direction: add a scenario snapshot with `marketplace` set and all fiscal fields zero; assert `hasPricingSnapshot` is true and (if practical) that `pricingWithProfile` preserves the marketplace. No production change expected.

## Log

- L1 (verbatim): "ataque os advisories em uma nova sessão o contexto está muito cheio, vc pode cometer erros"
- Context: T6 native review `review-6a6abde9aed2326b` approved and acknowledged. Advisory findings R3-002..R3-006 are non-blocking and must not reopen the reviewed T6 target.
- Current branch state: `feat/marketplace-engine` at `b5c89c4`; working tree clean except untracked `docs/regras-*.md`.

- L2 evidence (2026-12-12): advisories resolved as five separate commits on `feat/marketplace-engine`, without reopening the approved T6 target (`review-6a6abde9aed2326b`) and without touching the untracked `docs/regras-*.md` files.
  - R3-002 (`ba04597`): `migrateLegacyQuoteSnapshots` now rewrites an unparsable snapshot as a v2 safe direct sale with `MigrationError` and `LegacySnapshot=raw` instead of `continue`; `TestLegacyMarketplaceMigrationKeepsMalformedSnapshotAuditable` asserts the fallback, `Marketplace=nil`, `sales_channels` dropped, marker `done` and idempotence.
  - R3-003 (`5905306`): the migration test evaluates the frozen snapshot at `7899` and `7900`; below the band fee/freight are `4.00/1.25`, at the threshold they are `0/20.00`, matching the old tier resolver.
  - R3-004 (`2672f4d`): `ReverseResult` exposes `CBS` and `IBS` alongside the reduced `Das`; `TestReverseHybridDecomposesCBSAndIBS` asserts `Das+CBS+IBS == Taxes` and equality with `Calculate`'s parts; `ReverseSimulator` shows CBS/IBS rows when non-zero (en/pt-BR/es) and bindings were regenerated.
  - R3-005 (`daa2bb9`): the service reverse test asserts the exact cent-rounded contract — `Profit == ApplyBP(FinalPrice, MarginPercent)`, the margin recomputed from that profit, and `price - fees - taxes - profit == productionCost`; the 10bp tolerance is gone.
  - R3-006 (`bcd4573`): `frontend/tests/fiscal/scenarios.mts` covers a marketplace-only snapshot with zero fiscal fields; `hasPricingSnapshot` is true and `pricingWithProfile` preserves the marketplace. No production change needed.
- L3 closure evidence (2026-12-12): `make test` exit 0 — frontend suites `test:i18n`, `test:prefs`, `test:money`, `test:quotes`, `test:production-board`, `test:production-report`, `test:hooks`, `test:print-time`, `test:fiscal`, `test:theme`, plus the production frontend build (`tsc && vite build`), and Go packages `ledger`, `ledger/internal/domain`, `ledger/internal/spoolman`, `ledger/internal/store` all `ok`. `make build` exit 0 — Linux native binary built at `bin/ledger`, regenerated bindings produced no diff against the committed `frontend/bindings`.
- L4 native review evidence (2026-12-12): post-closure review `review-0bf92dd2848558ec` over target `sha256:b7f53c4ec51f0efaf71105ead2e4e338800b866e5aa15118a5f996812d50ceb9` (base `1a1c855`, committed-only, 12 paths / 255 lines) with four lenses (`review-risk`, `review-resilience`, `review-readability`, `review-reliability`). The four reviewer captures were admitted, the review was approved on the last admitted event, and exact acknowledgement burned the authority (`authority: burned`). The risk lens and resilience lens reported no findings. Non-blocking advisory findings (informational, no correction opened, T6 untouched): `R2-dup-reverse-rows` (SUGGESTION, ReverseSimulator.tsx:237-248), `R2-hardcoded-locale-message` (WARNING, legacy_marketplace_migration.go:196), `R2-magic-schema-version` (SUGGESTION, legacy_marketplace_migration.go:195), `R2-undocumented-tax-invariant` (SUGGESTION, reverse.go:24-25), `R3-MALFORMED-FISCAL-EDGE` (SUGGESTION, money_migration_test.go:224-226), `R3-UI-CBS-IBS` (WARNING, ReverseSimulator.tsx:237-248).
- L5 real app check (2026-12-12): `make dev` started with an isolated `XDG_DATA_HOME`/`XDG_CONFIG_HOME` under `/tmp/opencode` so the real user database was not touched; Wails MCP served at `http://127.0.0.1:9099/mcp` (window 1400x900). Seeded printer, tariff, filament and two Shopee quotes through the bound `LedgerService` methods. Reverse simulator with `Check Híbrido` at competitor price R$ 17,09 rendered `CBS R$ 1,35`, `IBS R$ 0,75`, `Impostos R$ 2,25` and `Lucro R$ 3,75`; the same bound `ReverseQuote` returned `das=15, cbs=135, ibs=75, taxes=225`, so `Das+CBS+IBS == Taxes`. The quote form detail showed `DAS R$ 0,15`, `CBS R$ 1,35`, `IBS R$ 0,75` and `Lucro R$ 3,75`, matching the reverse result. The marketplace-only quote (taxes off, every fiscal field zero) reopened in `QuoteForm` with `#quote-marketplace = 2` (`Shopee · 2026-10`), `quote-taxes` off and summary `Canal: Shopee`; after saving and reopening, the marketplace was still preserved. Settings → Marketplaces rendered the three seeded marketplaces and rule tables, and no UI runtime errors were captured. The app was stopped and the isolated data/scripts were removed; `git status` stayed clean except the untouched untracked `docs/regras-*.md`.
- L6 fixes (2026-12-12): the six informational findings from L4 were corrected in separate commits.
  - `R2-magic-schema-version` (`46d4039`): `domain.PricingSnapshotSchemaVersion` names the current schema and replaces the literals in the store (money conversion, quote save and the legacy fallback).
  - `R2-hardcoded-locale-message` (`c157d52`): the money and legacy fallbacks persist stable codes (`pricing_snapshot_unmigratable`, `legacy_snapshot_unmigratable`) instead of a Portuguese sentence; the tests assert the exact codes.
  - `R3-MALFORMED-FISCAL-EDGE` (`537b2a0`): a malformed legacy row now re-parses the v2 payload and keeps the readable fiscal fields (taxes/regime/rates/failure) while the unreadable channel is dropped; the fixture asserts preservation, the migration code, the raw audit and idempotence. RED was observed before the fix.
  - `R2-undocumented-tax-invariant` (`fb5c590`): the `ReverseResult` doc states `Taxes = Das + CBS + IBS`; the regenerated binding followed in `bd33c32`.
  - `R2-dup-reverse-rows` (`269162d`): `frontend/src/lib/reverse.ts` owns the conditional breakdown rows and `ReverseSimulator` renders them through one `BreakdownRow` component.
  - `R3-UI-CBS-IBS` (`abcf19f`): `frontend/tests/reverse/scenarios.mts` covers hybrid (CBS+IBS+taxes), MEI (taxes only), freight and all-zero cases; `test:reverse` was added to `package.json` and `make test`.
- L7 closure evidence (2026-12-12): `make test` exit 0 — 11 frontend suites (including the new `test:reverse`) plus the production frontend build, and Go packages `ledger`, `ledger/internal/domain`, `ledger/internal/spoolman`, `ledger/internal/store` all `ok`. `make build` exit 0 — the only regenerated binding change was the `ReverseResult` doc comment, committed in `bd33c32`.
- L8 bugfix (2026-12-14): user reported that selecting "Marketplace: Nenhum" still applied Comissão Base and Taxa Fixa Unitária. Root cause: `migrateLegacyQuoteSnapshots` resolved a default legacy channel (Shopee/Mercado Livre/Elo7, skipped by `migrateLegacyChannels` because the builtin seed represents it) through `legacyMarketplaceForChannel` by `legacy_channel_id` only; no row matched, so the frozen snapshot was written with `MarketplaceID: 0` plus the channel rules. `QuoteForm` renders id 0 as "Nenhum", so the select showed no marketplace while the backend still applied the non-nil snapshot. Fix `b7cf3c7`: resolve the builtin marketplace by name when the id lookup misses; never write a non-nil snapshot with id 0 (unresolved channels degrade to a safe direct sale with `MigrationError` and `LegacySnapshot`); and add a one-time `legacy_marketplace_snapshot_repair` pass that restores ids on existing rows or converts unresolvable ones to a safe direct sale. Tests: `TestLegacyDefaultChannelQuoteResolvesBuiltinMarketplace` (RED before the fix: identity 0/0 vs 2/2) and `TestRepairLegacyMarketplaceSnapshotIDs`, plus the corrected legacy fixture id. The label commit `b5d5282` renames the option to "Nenhum (venda direta)".
- L9 verification (2026-12-14): `make test` exit 0 (Go packages `ledger`, `domain`, `spoolman`, `store`; frontend suites and production build) and `make build` exit 0. Real app check on an isolated copy of the user database: after startup the repaired quote 3 returned `marketplaceId 2`, name `Shopee`, rules 14% + R$ 4,00 preserved; the form showed `Shopee · 2026-10` instead of "Nenhum", and selecting "Nenhum (venda direta)" recalculated to `Canal: Venda direta` with `Comissão do marketplace R$ 0,00` and `Taxa fixa R$ 0,00`. The isolated instance and copied data were removed; the user's live app/database were not touched.
- L10 bugfix (2026-12-14): user reported that the currency mask did not add the comma while editing the "Preço ajustado" field. The `CurrencyInput` intentionally kept the raw typed text while focused and only formatted on blur (ADR 0006/GLOSSARY), so "2799" stayed "2799" until blur. Fix `f4fadbb`: added `centsInput` (editable localized mask without the currency symbol), `CurrencyInput` now shows `27,99` while focused and `R$ 27,99` on blur, and ADR 0006/GLOSSARY were updated. `PercentInput` keeps its previous focus behavior.
- L11 verification (2026-12-14): `make test` exit 0 (including `test:money` with the new `centsInput` probes; Go packages and frontend build) and `make build` exit 0. Real app check on an isolated copy of the database: typing `2799` into `#quote-adjusted-price` showed `27,99` while focused and `R$ 27,99` on blur; the summary recalculated to `R$ 27,99`. The isolated instance and copied data were removed.
- Note: the six findings recorded in L4 and the reported bugs are resolved. Next step: none required; push/PR remains the user's decision.
