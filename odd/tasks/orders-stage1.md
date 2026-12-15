# Orders Stage 1 — Backend, domain and SQLite

Objective: add Clients, SalesChannels, Orders/OrderItems, the hybrid order financial calculator, and production integration as the backend half of the Orders feature.
Branch: feat/orders-stage1. Delivery: auto-chain per work-unit commit. Test runner: `go test ./...` (backend) and `make test` at closure.

## Specs

- S1: `sales_channels` has `channel_type` (`MARKETPLACE`, `DIRECT_PIX_CASH`, `DIRECT_CARD_LINK`), optional FK to `marketplaces`, direct-channel rate fields (`fixed_fee_per_order`, `payment_gateway_rate`, `anticipation_fee`) and a single `is_default`.
- S2: Seed default direct channels: "Pix / Dinheiro" (default, zero fees) and "Cartão / Link" (zero fees).
- S3: Clients store required name, normalized-digit document/phone, structured optional address (cep, street, number, complement, neighborhood, city, state), notes. Search is substring case-insensitive over name/document/phone, ordered by most recent use, limited to 15. Document is not unique.
- S4: Orders persist code (e.g. `PED-0001`), status (`draft`, `confirmed`, `completed`, `canceled`), optional `client_id`, client snapshot, sales channel, totals, notes, order_date, confirmed_at. Orders can exist for "Consumidor Final" with a typed name.
- S5: Order items persist product reference, product name snapshot, quantity, negotiated unit price, allocated discount, frozen unit production cost, tax snapshot/amount/components and timestamps. Quantity > 1 generates one production ticket per unit on confirmation.
- S6: `OrderFinancialCalculatorService` is pure and applies item-level taxes: MEI variable tax = 0%; Simples traditional rate on item net base; Simples hybrid reuses current DAS/CBS/IBS logic with NCM reduction. Product `TaxesEnabled=false` means zero tax.
- S7: Production cost uses `Costs.ProductionCost` for MEI/Simples traditional and `Costs.NetProductionCost` for Simples hybrid with input credits; it is frozen per item on confirmation.
- S8: Channel fees: DIRECT_PIX_CASH = `fixed_fee_per_order`; DIRECT_CARD_LINK = `ApplyBP(feeBase, payment_gateway_rate) + anticipation_fee + fixed_fee_per_order`; MARKETPLACE uses the versioned marketplace engine consolidated as a single order (quantity=1, gross=feeBase, consolidated weight, fixed fees once), with seller shipping subsidy auto-extracted from shipping lines and overridable manually. `feeBase = items_subtotal + customer_shipping_paid - discount_amount`.
- S9: Discount is proportional to item subtotal with remainder in the last item (clamped to item capacity); discount greater than items_subtotal is rejected; item tax base never negative.
- S10: `total_paid_by_customer = items_subtotal + customer_shipping_paid - discount_amount`; `net_profit = total_paid_by_customer - total_production_cost - total_tax_amount - total_fees_amount - shipping_cost_paid_by_seller`.
- S11: Draft orders recalculate live using current product/cost data, current FiscalProfile and active marketplace version; confirmation freezes all snapshots. Confirmed orders block structural financial edits.
- S12: Confirming creates one linked `production_order` (title `#PED-0001 - Cliente`, sales_order_id) and N tickets per item (agreed_price = unit_price, sales_order_item_id). Existing production report keeps summing agreed_price.
- S13: Reverting confirmed→draft is blocked if any ticket left the entry stage; otherwise tickets are removed and the production order is soft-deleted. Cancel accepts a production action (`keep` / `cancel`). Completing a production order marks linked order completed; reopening production returns it to confirmed. Manual order completion is allowed.
- S14: Products linked to draft/confirmed orders cannot be deleted; completed/canceled orders keep snapshots.

## Tasks

- [x] T1 Migration 000013 + domain entities and production link fields
- [x] T2 Store clients/sales channels + tests
- [x] T3 OrderFinancialCalculatorService + domain tests
- [x] T4 Order draft store/calculation + tests
- [x] T5 Confirm/revert/cancel/complete workflows + production sync + tests
- [x] T6 Wails service methods + service tests
- [x] T7 Docs/ADR + final validation

## Log

- Evidence: migration 000013 + legacy preservation path; `internal/domain/{client,sales_channel,order,order_calc}.go`; `internal/store/{clients,sales_channels,orders}.go`; production link/sync + product deletion guard; `order_services.go`; tests in `internal/domain/order_calc_test.go`, `internal/store/orders_test.go`, `services_orders_test.go`. `go test -count=1 ./...` green; `make test` green (frontend tests/build + Go tests). T7: added docs/adr/0008-orders-stage1.md and GLOSSARY terms.

- L1: User requested the Orders feature and hybrid pricing/tax/order engine, demanding all doubts be asked before concluding planning. Confirmed Stage 1 backend/domain/SQLite plan and answered the five design questions: marketplace consolidated evaluation accepted; product fiscal rate with current FiscalProfile accepted; reuse hybrid tax engine accepted; shipping subsidy extracted from marketplace shipping lines and override replaces it accepted; revert blocked after leaving entry stage and removes tickets/soft-deletes production order; cancel takes keep/cancel production; completion sync and manual completion; draft recalc uses current data/profile/active marketplace; seed direct channels.
