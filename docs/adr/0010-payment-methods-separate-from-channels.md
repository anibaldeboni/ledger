# Payment methods separated from sales channels

Status: accepted. Supersedes the channel-type/payment-method conflation of ADR 0008/0009.

## Context

Stage 1 modeled `Pix / Dinheiro` and `Cartão / Link` as sales channel types
(`DIRECT_PIX_CASH`, `DIRECT_CARD_LINK`). The commercial order screen therefore
showed payment methods in the sales channel field instead of the configured
marketplaces and direct sale, and the user corrected the domain split: Pix,
Dinheiro and Cartão are payment methods and must be configurable separately.

## Decision

- **Sales channel:** the selectable channel is the built-in **Venda direta**
  plus every marketplace configured in Settings → Marketplaces. The separate
  `sales_channels` table/CRUD is removed. `DIRECT` has no channel fees;
  `MARKETPLACE` uses the versioned marketplace engine.
- **Payment methods:** new `payment_methods` table/CRUD with required name,
  `fixedFeePerOrder`, `paymentGatewayRate` (0–100%), `anticipationFee` and a
  single `isDefault`. Seeds: Pix (default), Dinheiro and Cartão. Deletion is
  blocked while an order references the method.
- **Order persistence:** migration `000014` rebuilds `orders` with
  `sales_channel_type`, `marketplace_id`, `payment_method_id`,
  `payment_method_name_snapshot` and `payment_fixed_fee_snapshot` (reusing the
  payment gateway/anticipation snapshots), migrates legacy direct channels and
  orders, then drops `sales_channels`. Confirmed orders freeze both channel and
  payment method snapshots.
- **Fees:** channel fees (zero for direct, marketplace engine for marketplace)
  and payment method fees (`fixedFeePerOrder + ApplyBP(feeBase, gatewayRate) +
  anticipationFee` on `feeBase = totalPaidByCustomer`) are summed with the
  seller shipping subsidy into `totalFeesAmount`; net profit subtracts all of
  them plus seller shipping cost.
- **UI:** the order form has separate "Canal de venda" and "Meio de pagamento"
  selects; the summary separates channel fees from payment method fees; Settings
  replaces the Sales Channels section with Payment Methods and keeps
  Marketplaces unchanged. The unit product calculator uses the derived channel
  list without channel fee fields and simulates the selected payment method's
  fees on the final price without persisting them in the product snapshot.

## Consequences

`orders.sales_channel_id` and the direct payment channel types are gone.
`ListSalesChannels`/`GetDefaultSalesChannel` remain as read-only derived DTOs
for the order and product calculator selectors. Money remains Cents and rates
BasisPoints.
