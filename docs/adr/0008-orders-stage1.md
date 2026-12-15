# Commercial orders, clients and typed sales channels (stage 1)

Status: accepted (backend/domain/SQLite); sales-channel types superseded by ADR 0010.

## Context

The calculator priced one product at a time, so fixed channel fees were charged
per unit instead of once per sale and there was no client or commercial order
entity. Production orders already used the "pedido" vocabulary and had their own
snapshots and Kanban lifecycle.

## Decision

- **Entities:** add `clients`, `sales_channels`, `orders` and `order_items`
  (migration `000013`). The legacy flat `sales_channels` table is preserved as
  `legacy_sales_channels` during upgrades so the older marketplace migration can
  still convert custom channels before dropping it. Two direct channels are
  seeded: `Pix / Dinheiro` (default) and `Cartão / Link`, both with zero fees.
- **Sales channels:** `channel_type` is `MARKETPLACE`, `DIRECT_PIX_CASH` or
  `DIRECT_CARD_LINK`. Marketplace channels reference an existing marketplace and
  reuse its versioned rule engine; direct channels store their own flat rates.
  `is_default` is unique (partial index).
- **Hybrid calculation:** `OrderFinancialCalculatorService` is pure. It allocates
  the global discount proportionally to item subtotals (remainder to the last
  item, clamped to item capacity), calculates tax per item (MEI 0%, Simples
  traditional rate, Simples hybrid reusing `marketplaceTaxParts`) and applies
  channel fees on `items_subtotal + customer_shipping_paid - discount_amount`.
  Marketplace fees run the existing rule engine on the consolidated order as a
  single quantity-1 evaluation: fixed fees apply once, price/order bands use the
  order base and weight tables use the consolidated filament weight. Shipping
  lines are extracted as `seller_shipping_subsidy`; a manual override replaces
  that component.
- **Draft vs confirmed:** drafts recalculate from current product/cost data,
  current `FiscalProfile` and active marketplace version; `GetOrder` also
  recalculates drafts in memory. Draft persistence replaces order items. On
  confirmation all item, tax, production-cost, client, channel and marketplace
  snapshots are frozen and structural edits are rejected.
- **Production integration:** confirming creates one `production_orders` row
  linked by `sales_order_id` with one ticket per item unit, `agreed_price` equal
  to the negotiated unit price and `sales_order_item_id` links. Reverting to
  draft is blocked once any ticket leaves the entry stage; otherwise tickets are
  removed and the production lane is soft-deleted. Cancelling accepts a
  production action (`keep` or `cancel`). Completing a production order marks
  the linked order completed; reopening production returns it to confirmed.
  Manual order completion is allowed.
- **Deletion guards:** products referenced by draft/confirmed orders cannot be
  deleted; completed/cancelled history keeps item snapshots.
- **Unit calculator:** left intact; the new default channel is exposed for the
  stage 2 product calculator UI.

## Consequences

The production report continues summing ticket `agreed_price`; financial totals
live on orders. Stage 2 adds screens, autocomplete and i18n. The order code is
derived from the inserted id (`PED-0001`). Client `document` is normalized but
not unique, matching the fast-sale requirement.
