# Orders — Sales channels vs payment methods correction

Objective: fix the Stage 2 modeling error where payment methods (Pix, Dinheiro, Cartão) were exposed as sales channels. Sales channels become "Venda direta" + configured marketplaces; payment methods become a separate user-configurable CRUD with their own fees and snapshots.
Branch: feat/orders-stage2. Delivery: work-unit commit. Test runner: `go test -count=1 ./...`, `go vet ./...`, `make test`.

## Specs

- S1: Sales channel options in orders and the unit product calculator are "Venda direta" (built-in, default) plus every configured marketplace. The separate `sales_channels` table/CRUD screen is removed; marketplaces remain managed in Settings → Marketplaces.
- S2: Payment methods are a new persisted entity with CRUD in Settings: required name, `fixedFeePerOrder` (Cents), `paymentGatewayRate` (BasisPoints, 0–100%), `anticipationFee` (Cents), and `isDefault` with a single default. Seed Pix (default), Dinheiro and Cartão; deletion is blocked when linked to an order.
- S3: Migration `000014` creates `payment_methods`, rebuilds `orders` with `sales_channel_type` (`DIRECT`/`MARKETPLACE`), `marketplace_id`, `payment_method_id`, `payment_method_name_snapshot`, `payment_fixed_fee_snapshot` and keeps payment gateway/anticipation snapshots, migrating legacy direct channels/orders, then drops `sales_channels`. Orders persist and freeze channel + payment method snapshots.
- S4: Order calculator separates fees: `DIRECT` channel has no channel fee; `MARKETPLACE` uses the versioned marketplace engine (commission/fixed fee/consolidated weight/subsidy); payment method fees (`fixedFeePerOrder + ApplyBP(feeBase, paymentGatewayRate) + anticipationFee`) are added for every channel on `feeBase = itemsSubtotal + customerShippingPaid - discountAmount`; `sellerShippingSubsidy` remains separate; net profit subtracts production, taxes, total fees and seller shipping cost.
- S5: Order form card "Canal, frete e desconto" has a sales-channel select showing Venda direta + marketplaces and a separate payment-method select with the configured options. Both are required and default to Venda direta / default payment method for new drafts. Confirmed/completed/canceled snapshots show both channel and payment method details. Financial summary shows channel fees and payment-method fees separately (plus subsidy, production cost, taxes, net profit and margin).
- S6: Update frontend/backend tests, Wails bindings, all three i18n catalogs and docs/glossary for the corrected terminology; no behavioral regressions in clients, production or product calculator.

## Tasks

- [x] T1 Domain + migration 000014 + store payment methods + derived sales channels
- [x] T2 Order calculator/persistence/workflows and backend tests
- [x] T3 Wails bindings + Settings payment methods CRUD + remove Sales Channels screen
- [x] T4 Order form channel/payment select, summary and snapshots + product calculator channel list
- [x] T5 i18n, frontend scenarios, docs and validation

## Log

- L1 (2026-12-15, user): "Encontrei um bug grave. O card \"Canal, frete e desconto\" está totalmente incorreto, Nos canais estão sendo exibidos meios de pagamento e não os marketplaces e a Venda direta. Pix, Dinheiro, Cartão são meios de pagamento e devem ser registrado num campo a parte com opções configuráveis pelo usuário."
- Decisions (2026-12-15, user answers): (1) sales channel list is formed by marketplaces + Venda direta; the separate Sales Channels entity/screen is removed; (2) payment methods are CRUD with their own fees (`fixedFeePerOrder`, `paymentGatewayRate`, `anticipationFee`, `isDefault`) and their fees are added to the order total together with channel/marketplace fees.

- Evidence (2026-12-15): domain `SalesChannel` is now derived DIRECT/MARKETPLACE with `PaymentMethod` entity; migration `000014_payment_methods_and_channels` creates/seeds payment_methods (Pix default, Dinheiro, Cartão), migrates old direct channels/orders, rebuilds orders with channel/payment snapshots and drops sales_channels; compatibility upgrade path skips 000013/000014 until legacy channels are preserved. Calculator separates channel fees (marketplace engine or zero on direct) and payment fees (`fixedFeePerOrder + ApplyBP(feeBase, gatewayRate) + anticipationFee`); store/services expose `List/Get/GetDefault/Save/DeletePaymentMethod`, `ListSalesChannels` returns Venda direta + marketplaces, `GetDefaultSalesChannel` returns Venda direta. Frontend: Settings → Meios de pagamento CRUD replaces Canais de venda; OrderForm has separate Canal de venda (Venda direta + marketplaces) and Meio de pagamento selects with defaults, payment snapshots, summary line for payment fees; ProductForm simulation uses derived channels; bindings regenerated; pt-BR/en/es catalogs, ADR 0010, GLOSSARY and README updated; backend migration/domain/store/service tests and frontend `test:orders` updated. Validation: `go test -count=1 ./...` (193 tests), `go vet ./...`, `make test`, `npm run test:i18n`, `npm run test:orders` all green.
