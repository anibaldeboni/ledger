# Orders stage 2 — frontend, clients, sales channels and order UI

Status: superseded by ADR 0010 for sales channels and payment methods; the remaining frontend/UI/i18n decisions remain accepted.

## Context

Stage 1 exposed clients, typed sales channels, commercial orders and production
links only through the Go domain, store and Wails service. The React app still
had only Products, Production and Settings, and the product calculator could
only pick a marketplace snapshot directly. Production still used the word
"pedido" for its kanban lanes, colliding with the new commercial order.

## Decision

- **Bindings:** the frontend uses the generated Wails bindings from the
  `generate:bindings` task; generated files are not edited by hand.
- **Clients:** a main navigation section lists clients with local search by
  name/CPF/phone digits, formatted display and a shared client form dialog
  reused inside the order form. The dialog normalizes document/phone on save
  and checks `FindClientsByDocument` to warn about duplicate CPFs.
- **Sales channels:** Settings has a typed channel CRUD. Marketplace channels
  link to a marketplace and explain that fees come from its versioned engine;
  direct channels expose their own `fixedFeePerOrder`, `paymentGatewayRate`
  and `anticipationFee` rates. Setting a default channel is available in the
  form and as a row action.
- **Commercial orders:** the list shows code, client, status, date, total paid
  and net profit with filters by status, client/code/CPF/phone and date
  period. The form keeps a draft editable with live `CalculateOrder` calls and
  persists `discountAmount` in cents even when the user enters a percentage.
  Confirmation freezes the view into read-only snapshots; revert/cancel/
  complete call the existing Wails workflows. Reverting maps the backend's
  production-started error to localized copy. Cancelling asks for the
  production action and, when the lane is kept and there is a stage with
  `countsAsCancelled`, offers moving unfinished tickets through
  `MoveProductionTicket`.
- **Production vocabulary:** the UI calls lanes/orders "Ordem de produção"
  (en: "Production order"; es: "Orden de producción") and reserves "Pedido"
  for the commercial order. Lanes show the `#PED-0001` badge and tickets show
  the sales order code plus `salesOrderItemId`, while `agreed_price` report
  totals stay unchanged.
- **Unit calculator:** `CalculateProduct` and the product snapshot shape stay
  unchanged. The form loads `GetDefaultSalesChannel`, preselects it in a
  simulation-only channel selector and switches the marketplace snapshot when
  a marketplace channel is chosen or clears it for a direct channel. Direct
  channel rates are shown next to the selector.
- **i18n/tests:** new copy lives in `pt-BR`, `en` and `es`; frontend scenario
  tests cover pure client/order helpers, production cancellation planning,
  source integration probes and catalog coverage, and are wired into
  `make test`.

## Consequences

Money stays in integer cents and rates in basis points in UI state and
payloads. Commercial financial totals stay on the order; production reports
continue summing ticket `agreed_price`. Installments and a product
profitability dashboard remain out of scope.
