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
- Next step: none for these advisories; push/PR and any new native review remain the user's decision.
