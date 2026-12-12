# Configurable marketplace fee engine

Status: accepted (phase 1).

## Context

Marketplace fees differ by listing type, category, price bands, shipping mode,
weight/cubage, seller reputation, account type, campaigns and cart total. The
legacy `sales_channels` model only supported a flat commission, fixed fee,
freight and price tiers. The product needs user-editable rules, versioning,
auditable fee lines and reverse pricing across tariff steps (Shopee 79.99→80.00,
Elo7 79.90, Mercado Livre 79.00).

## Decision

- **Data-driven rules:** SQLite `marketplace_rules` rows carry a group, kind,
  calculation, conditions and value. Calculation code never branches on a
  marketplace name. Within one `group_key` the highest-priority matching rule
  wins; different groups stack.
- **Calculation kinds:** `percent`, `percent_of_price`, `fixed_per_unit`,
  `fixed_per_order`, `weight_table`, `input_amount`, `fee_cap` and
  `fee_percent` (signed adjustment on a target group).
- **Versioning:** one active version per marketplace; quotes freeze the full
  `MarketplaceSnapshot` (inputs, rules, weight tables) inside
  `pricing_snapshot_json`.
- **Audit:** every result carries `[]ItemTarifa` with label, group, rate, base
  and amount. Caps and discounts are negative lines so the sum is transparent.
- **Weight:** `max(realGrams, heightMM × widthMM × lengthMM / 6000)`.
- **Reverse pricing:** enumerate rule breakpoints, linearize the selected rules
  into `A × price + B`, solve the tax-aware price equation, validate with the
  real engine and choose the smallest valid price. Dead zones are detected by
  comparing the net repasse at `breakpoint-1` and `breakpoint`, with a binary
  search for the recovery price.
- **Seed:** Mercado Livre, Shopee and Elo7 are built-in marketplaces seeded in Go
  with idempotent `schema_meta` tracking and a restore-defaults operation.
  Missing official tables use the conservative assumptions approved by the user:
  ML classic 14%, premium +5 p.p., no promo discount, Mercado Envios ceiling
  R$14.45, cap 50% below R$19, seller pays 50% of free-shipping freight; Shopee
  CPF regressive 25% capped at R$3.00; Elo7 historical values.
- **UI:** a Marketplace settings section edits versions, rules and weight tables;
  the quote form selects a marketplace, edits its generic inputs and shows the
  `ItemTarifa` audit plus dead-zone warnings.

## Consequences

- The legacy `sales_channels` path was migrated in phase 2: each channel became a
  custom marketplace with flat rules, every old quote received a frozen
  marketplace snapshot, and the `sales_channels` table was dropped. Quotes
  without a marketplace are direct sales with zero fees.
- The seed is intentionally conservative where the documents omit numeric
  tables; the UI exposes the values for correction.
- Rule overlap validation is coarse (same group and condition signature), which
  prevents accidental double bands without rejecting legitimate stacking.
- The engine is covered by Go tests for the documented steps, caps, cubage, CPF,
  campaigns, cart totals and reverse solving.
