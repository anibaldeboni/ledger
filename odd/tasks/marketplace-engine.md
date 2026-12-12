# Configurable marketplace fee engine (phase 1)

Objective: add the data-driven marketplace engine approved in the plan — versioned SQLite rules, exact `int64` fee calculation with audit items, reverse-price step handling, seed for Mercado Livre/Shopee/Elo7, Wails bindings and a configuration UI — on top of the phase-0 integer money model.
Branch: `feat/marketplace-engine`. Delivery: local work-unit commits; push/PR pending user decision. Test runner: `make test`.

## Specs

- S1. "Rule Engine Data-Driven (Sem Hardcode)": no marketplace-name `if/else` in calculation code. Commission bands, fixed fees, weight/cubage tables, caps, freight subsidies and conditional modifiers are SQLite rows.
- S2. Versioning: marketplaces have versions with `revision`, `label`, `effective_from`, `active`; one active version per marketplace. Quotes freeze the full marketplace snapshot so editing a version never changes historical calculations.
- S3. Calculation returns `NetCents`, `FeesCents`, `GrossCents` and a `[]ItemTarifa` audit trail per applied fee (`"Comissão Base (14%)"`, `"Taxa Fixa Unitária"`, `"Adicional CPF"`, `"Subsídio Frete"`, caps and discounts).
- S4. Exact money: cents/basis points only; weight uses max(real, cubed = H×W×L/6000); quantity rules use per-unit vs per-order semantics.
- S5. Reverse pricing: evaluate every active price segment; choose the smallest price meeting the target margin; emit `dead_zone` warnings at tariff steps (Shopee 79.99→80.00, Elo7 79.90, ML 79.00).
- S6. Seed is idempotent and includes Mercado Livre, Shopee and Elo7 with the documented exact values plus conservative assumptions recorded in the seed notes: ML classic 14%/premium +5pp, no promo discount, ML Mercado Envios ceiling R$14.45 and cap 50% below R$19, ML free-shipping seller share 50%, Shopee CPF regressive 25% capped at R$3.00.
- S7. User autonomy: edit rates/bands/fixed fees/weight tables/modifiers, duplicate a version, activate a version, create custom marketplaces, restore builtin defaults, export/import JSON; backend validates overlapping bands and invalid ranges.
- S8. Wails v3 bindings and a React/shadcn settings screen; quote form selects a marketplace, edits its inputs and shows the audit trail/warnings; reverse simulator uses the quote snapshot.
- S9. Tests cover ML R$79, Shopee R$80/dead zone, 50% caps, real vs cubed weight, CPF, campaign, Elo7 cart/subsidy, reverse crossing steps, seed idempotence, versioning and snapshot freezing.
- S10. `make test` passes and `make build` succeeds.

## Tasks

- T1 — Domain: marketplace entities, rule evaluation, weight tables, caps/modifiers, audit items, price resolver + dead zones; tests. Route: inline. Status: done. Evidence: `internal/domain/marketplace_engine_test.go` (Shopee 79.99→80.00 + recovery 87.78, ML bands/cap/cubage, Elo7 cart/freight, CPF/campaign/premium, reverse solver).
- T2 — Store: migration `000011_marketplace_engine`, CRUD/versioning/seed/restore/export/import; tests. Route: inline. Status: done. Evidence: `internal/store/marketplace_test.go` seed/versioning/export/import/restore/validation; v10→v11 migration.
- T3 — Integration: `PricingSnapshot.Marketplace`, `Calculate`/`Reverse`, snapshot freezing; tests. Route: inline. Status: done. Evidence: `TestCalculateUsesMarketplaceSnapshot`, `TestReverseUsesMarketplaceSnapshot`, `TestQuoteFreezesMarketplaceSnapshot`.
- T4 — Services/bindings and frontend core. Route: inline. Status: done. Evidence: `services.go`, regenerated bindings, `CurrencyInput`/`PercentInput` from phase 0, quote marketplace inputs/audit.
- T5 — SettingsMarketplaces UI, QuoteForm and ReverseSimulator integration; i18n/tests. Route: inline. Status: done. Evidence: `SettingsMarketplaces.tsx` version/rule/weight editors, restore/export/import, hub card, quote marketplace selector/audit/warnings, reverse hybrid gate. `make test` and `make build` pass.
- T6 — Migrate legacy sales channels/quotes and remove the old path. Route: inline. Status: done. Evidence: Go backfill converts `sales_channels` to custom marketplaces and every old quote snapshot to a frozen marketplace snapshot, then drops the table; domain/store/services and frontend legacy code were removed; `TestOpenMigratesMoneyRatesAndSnapshotsToIntegers` covers the migration.

## Log

- L1 (verbatim): "pode seguir para o próximo passo"
- Decisions: use the approved phase-1 plan and conservative seed assumptions from the previous approval; keep legacy channel path temporarily until T6.

- L2 evidence (2026-12-12): marketplace engine and UI implemented on branch `feat/marketplace-engine`. Seed includes ML/Shopee/Elo7 with documented exact values and conservative assumptions. `make test` passes with 150 Go tests; `make build` succeeds. The old `sales_channels` path remains for T6; marketplace quotes use the new frozen snapshot. Wails MCP UI click-through remains unavailable in this runtime.
- L3 review evidence (2026-12-12): RDD mode on. `gentle-ai review assess --base-ref feat/money-int64 --committed-only` returned high risk after explicit contract escalation; fresh START was refused with `lens_context_budget_exceeded` (29 paths / 4,104 lines), no authority created. No PASS receipt is claimed; the candidate must be split into smaller chained commits for native review.

- L4 evidence (2026-12-12): phase 2 legacy removal completed on `feat/marketplace-engine`. `sales_channels`, `ChannelSnapshot`/`SalesChannel` types, channel UI, `ListSalesChannels`, `pricingWithChannel` and the legacy tier evaluator were removed. `make test` passes with 144 Go tests + frontend scenarios + build; `make build` succeeds.
- L5 review evidence (2026-12-12): native reliability review on the T6 candidate required one correction. R3-001 (CRITICAL) was corroborated: a legacy direct-sale snapshot with name "Venda direta" and zero fees was being migrated to a non-nil empty marketplace. Fix `608a6bd` removes the name condition and adds a direct-sale migration regression test. Targeted validation passed (`original_criteria` and `correction_regression`), review reached `approved`, and acknowledgement burned the authority (`review-6a6abde9aed2326b`). Advisory findings R3-002..R3-006 are non-blocking follow-ups: malformed-snapshot skip, untested tier boundary fidelity, hybrid reverse DAS/CBS decomposition, reverse test tolerance, and marketplace-only `hasPricingSnapshot` coverage.
- Follow-up: `odd/tasks/marketplace-advisories.md` contains the R3-002..R3-006 handoff for a fresh session. Do not reopen the approved T6 review target; resolve each advisory as separate work units.
