import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  emptyClientAddress,
  filterClients,
  formatAddress,
  formatDocument,
  formatPhone,
  isDocumentOrPhoneQuery,
  matchesClientDocumentOrPhone,
  normalizeDigits,
} from "../../src/lib/clients.ts";
import {
  asOrderStatus,
  cancellableStages,
  channelFeesExcludingSubsidy,
  discountAmountFromPercent,
  discountPercentFromAmount,
  effectiveDiscountAmount,
  effectiveItemUnitPrice,
  filterOrderProducts,
  filterOrders,
  fixedCostDeduction,
  formatOrderDate,
  itemsSubtotal,
  matchingItemFixedCosts,
  netMarginBasisPoints,
  orderFixedCostsTotal,
  parseQuantity,
  parseSalesChannelValue,
  paymentMethodFees,
  salesChannelValue,
  unfinishedTicketsForSalesOrder,
} from "../../src/lib/orders.ts";

// --- Clients: normalization, formatting and search --------------------------
assert.equal(normalizeDigits("123.456.789-00"), "12345678900", "CPF is normalized to digits");
assert.equal(normalizeDigits("(11) 99999-0000"), "11999990000", "phone is normalized to digits");
assert.equal(formatDocument("12345678900"), "123.456.789-00", "CPF is displayed formatted");
assert.equal(formatPhone("11999990000"), "(11) 99999-0000", "11-digit phone is displayed formatted");
assert.equal(formatPhone("1133334444"), "(11) 3333-4444", "10-digit phone is displayed formatted");
const address = {
  ...emptyClientAddress(),
  zipCode: "01001000",
  street: "Praça da Sé",
  number: "100",
  neighborhood: "Centro",
  city: "São Paulo",
  state: "SP",
};
assert.equal(
  formatAddress(address),
  "Praça da Sé, 100, Centro, São Paulo - SP, 01001-000",
  "structured address is summarized for display",
);
const clients = [
  { id: 1, name: "Ana Silva", document: "12345678900", phone: "11999990000", address, notes: "", createdAt: "", updatedAt: "" },
  { id: 2, name: "João Souza", document: "98765432100", phone: "21988887777", address: emptyClientAddress(), notes: "", createdAt: "", updatedAt: "" },
];
assert.deepEqual(filterClients(clients, "ana").map((client) => client.id), [1], "client search is case-insensitive by name");
assert.deepEqual(filterClients(clients, "123.456").map((client) => client.id), [1], "client search matches formatted CPF digits");
assert.deepEqual(filterClients(clients, "219888").map((client) => client.id), [2], "client search matches phone digits");
assert.deepEqual(filterClients(clients, " ").map((client) => client.id), [1, 2], "blank client search keeps every client");
assert.equal(isDocumentOrPhoneQuery("123.456.789-00"), true, "formatted CPF is a document query");
assert.equal(isDocumentOrPhoneQuery("(21) 98888-7777"), true, "formatted phone is a phone query");
assert.equal(isDocumentOrPhoneQuery("Ana 3D"), false, "a name with digits is not a document/phone query");
assert.equal(matchesClientDocumentOrPhone(clients[0], "123.456"), true, "CPF query matches the client document");
assert.equal(matchesClientDocumentOrPhone(clients[1], "219888"), true, "phone query matches the client phone");
assert.equal(matchesClientDocumentOrPhone(clients[0], "219888"), false, "phone query does not match another client");

// --- Order money helpers (integer cents and basis points) -------------------
assert.equal(parseQuantity("3"), 3);
assert.equal(parseQuantity("2.5"), 0, "quantities are positive integers");
assert.equal(parseQuantity(""), 0);
const items = [
  { unitPrice: 5000, quantity: 2 },
  { unitPrice: 1500, quantity: 1 },
];
assert.equal(itemsSubtotal(items), 11500, "order items subtotal uses integer cents");
const fixedCostCategories = [
  { id: 1, name: "Embalagem" },
  { id: 2, name: "Acabamento" },
];
const productFixedCosts = [
  { categoryId: 1, value: 300 },
  { categoryId: 1, value: 100 },
  { categoryId: 2, value: 50 },
];
const orderFixedCosts = [{ categoryId: 1 }];
const removedFixedCosts = matchingItemFixedCosts(
  productFixedCosts,
  orderFixedCosts,
  fixedCostCategories,
  [],
);
assert.deepEqual(
  removedFixedCosts,
  [{ categoryId: 1, categoryName: "Embalagem", value: 400, kept: false }],
  "matching product fixed costs sum duplicates and default to removed",
);
assert.equal(fixedCostDeduction(removedFixedCosts), 400, "removed fixed cost is deducted");
assert.equal(
  effectiveItemUnitPrice(5000, removedFixedCosts),
  4600,
  "effective unit price subtracts removed fixed costs",
);
const keptFixedCosts = matchingItemFixedCosts(
  productFixedCosts,
  orderFixedCosts,
  fixedCostCategories,
  [1],
);
assert.deepEqual(
  keptFixedCosts,
  [{ categoryId: 1, categoryName: "Embalagem", value: 400, kept: true }],
  "selected fixed cost stays in the item price",
);
assert.equal(fixedCostDeduction(keptFixedCosts), 0, "kept fixed cost is not deducted");
assert.equal(
  effectiveItemUnitPrice(5000, keptFixedCosts),
  5000,
  "kept fixed cost keeps the base unit price",
);
assert.equal(
  effectiveItemUnitPrice(100, removedFixedCosts),
  0,
  "effective unit price never goes negative",
);
assert.equal(
  orderFixedCostsTotal([{ value: 300 }, { value: 100 }]),
  400,
  "order fixed costs total sums the charges",
);
const productOptions = [
  { id: 1, name: "Café Articulado", finalPrice: 1000, marginPercent: 1000, updatedAt: "" },
  { id: 2, name: "Suporte de Celular", finalPrice: 2000, marginPercent: 1000, updatedAt: "" },
];
assert.deepEqual(
  filterOrderProducts(productOptions, "cafe").map((product) => product.id),
  [1],
  "product picker search ignores accents and case",
);
assert.deepEqual(
  filterOrderProducts(productOptions, "CEL").map((product) => product.id),
  [2],
  "product picker search matches name substrings",
);
assert.deepEqual(filterOrderProducts(productOptions, "inexistente"), [], "product picker reports no match");
const manyProducts = Array.from({ length: 60 }, (_, index) => ({
  id: index + 1,
  name: `Produto ${index + 1}`,
  finalPrice: 0,
  marginPercent: 0,
  updatedAt: "",
}));
assert.equal(
  filterOrderProducts(manyProducts, "").length,
  60,
  "product picker lists every product when unfiltered",
);
assert.equal(
  filterOrderProducts(manyProducts, "", 50).length,
  50,
  "product picker supports an optional list cap",
);
assert.equal(discountAmountFromPercent(10000, 1000), 1000, "10% discount uses basis-point math");
assert.equal(discountPercentFromAmount(10000, 1000), 1000, "discount amount converts to basis points");
assert.equal(discountPercentFromAmount(10000, 20000), 10000, "percent conversion clamps to 100%");
assert.equal(effectiveDiscountAmount(10000, "percent", 999, 1000), 1000, "percent mode derives the persisted discount amount");
assert.equal(effectiveDiscountAmount(10000, "amount", 999, 1000), 999, "amount mode keeps the entered cents");
assert.equal(netMarginBasisPoints(2500, 10000), 2500, "net margin derives from net profit and customer total");
assert.equal(netMarginBasisPoints(100, 0), null, "margin is omitted when total paid is zero");
assert.equal(
  paymentMethodFees(10000, 300, 1000, 50),
  1350,
  "payment method fees add fixed fee, gateway rate and anticipation",
);
assert.equal(paymentMethodFees(0, 300, 1000, 50), 350, "payment method fees handle a zero fee base");
assert.equal(
  channelFeesExcludingSubsidy(1200, 200, 300),
  700,
  "channel fee breakdown separates subsidy and payment method fees",
);
assert.equal(channelFeesExcludingSubsidy(100, 200, 300), 0, "channel fee breakdown never goes negative");
assert.equal(salesChannelValue("DIRECT", 0), "DIRECT");
assert.equal(salesChannelValue("MARKETPLACE", 7), "MARKETPLACE:7");
assert.deepEqual(parseSalesChannelValue("MARKETPLACE:7"), {
  salesChannelType: "MARKETPLACE",
  marketplaceId: 7,
});
assert.deepEqual(parseSalesChannelValue("DIRECT"), {
  salesChannelType: "DIRECT",
  marketplaceId: 0,
});
assert.deepEqual(parseSalesChannelValue("bad"), {
  salesChannelType: "DIRECT",
  marketplaceId: 0,
});
assert.equal(asOrderStatus("confirmed"), "confirmed");
assert.equal(asOrderStatus("unexpected"), "draft");
assert.match(formatOrderDate("2026-12-15", "pt-BR"), /15\/12\/2026/);

const makeOrder = (overrides = {}) => ({
  id: 1,
  code: "ORD-0001",
  status: "draft",
  clientId: 1,
  clientName: "Ana Silva",
  clientDocument: "12345678900",
  clientPhone: "11999990000",
  clientAddressSnapshot: emptyClientAddress(),
  salesChannelType: "DIRECT",
  marketplaceId: 0,
  paymentMethodId: 1,
  paymentMethodName: "Pix",
  itemsSubtotal: 0,
  discountAmount: 0,
  customerShippingPaid: 0,
  shippingCostPaidBySeller: 0,
  sellerShippingSubsidyOverride: false,
  sellerShippingSubsidy: 0,
  totalPaidByCustomer: 0,
  totalProductionCost: 0,
  totalTaxAmount: 0,
  totalFeesAmount: 0,
  netProfit: 0,
  commissionRateSnapshot: 0,
  fixedFeeSnapshot: 0,
  paymentFixedFeeSnapshot: 0,
  paymentGatewayRateSnapshot: 0,
  anticipationFeeSnapshot: 0,
  notes: "",
  orderDate: "2026-12-10",
  confirmedAt: "",
  createdAt: "2026-12-10T12:00:00Z",
  updatedAt: "2026-12-10T12:00:00Z",
  items: [],
  ...overrides,
});
const orderList = [
  makeOrder({ id: 1, code: "ORD-0001", clientName: "Ana Silva", orderDate: "2026-12-10" }),
  makeOrder({ id: 2, code: "ORD-0002", status: "confirmed", clientName: "João Souza", clientDocument: "98765432100", orderDate: "2026-12-12" }),
  makeOrder({ id: 3, code: "ORD-0003", status: "canceled", clientName: "Maria", orderDate: "2026-11-30" }),
];
assert.deepEqual(
  filterOrders(orderList, { status: "confirmed" }).map((order) => order.id),
  [2],
  "orders can be filtered by status",
);
assert.deepEqual(
  filterOrders(orderList, { query: "ORD-0003" }).map((order) => order.id),
  [3],
  "orders can be searched by code",
);
assert.deepEqual(
  filterOrders(orderList, { query: "987.654" }).map((order) => order.id),
  [2],
  "orders can be searched by CPF digits",
);
assert.deepEqual(
  filterOrders(orderList, { query: "ana" }).map((order) => order.id),
  [1],
  "orders can be searched by client name ignoring case",
);
assert.deepEqual(
  filterOrders(orderList, { from: "2026-12-01", to: "2026-12-31" }).map((order) => order.id),
  [1, 2],
  "orders can be filtered by inclusive date period",
);
assert.deepEqual(
  filterOrders(orderList, { status: "draft", query: "joão" }),
  [],
  "filters combine with AND",
);

// --- Order cancellation production planning ---------------------------------
const columns = [
  { id: 1, name: "Entrada", position: 0, isEntry: true, countsAsCancelled: false, marksFilamentsPrinted: false, completesOrder: false },
  { id: 2, name: "Impressão", position: 1, isEntry: false, countsAsCancelled: false, marksFilamentsPrinted: false, completesOrder: false },
  { id: 3, name: "Concluído", position: 2, isEntry: false, countsAsCancelled: false, marksFilamentsPrinted: true, completesOrder: true },
  { id: 4, name: "Cancelado", position: 3, isEntry: false, countsAsCancelled: true, marksFilamentsPrinted: false, completesOrder: false },
];
assert.deepEqual(
  cancellableStages(columns).map((column) => column.id),
  [4],
  "only stages with the cancellation capability are offered",
);
const ticket = (id: number, columnId: number) => ({
  id,
  orderId: 10,
  salesOrderItemId: 100 + id,
  productId: 1,
  productName: `Product ${id}`,
  columnId,
  agreedPrice: 1000,
  estimatedPrintHours: 1,
  filaments: [],
  cancellationNote: "",
  createdAt: "",
  updatedAt: "",
});
const productionOrders = [
  {
    id: 10,
    salesOrderId: 5,
    salesOrderCode: "ORD-0005",
    title: "#ORD-0005 - Ana",
    createdAt: "",
    updatedAt: "",
    completedAt: "",
    archivedAt: "",
    tickets: [ticket(1, 1), ticket(2, 2), ticket(3, 3), ticket(4, 4)],
  },
];
assert.deepEqual(
  unfinishedTicketsForSalesOrder(5, productionOrders, columns).map((item) => item.id),
  [1, 2],
  "entry and in-progress tickets move, while completed and cancelled stages are skipped",
);
assert.deepEqual(
  unfinishedTicketsForSalesOrder(99, productionOrders, columns),
  [],
  "orders without a linked production lane have no tickets to move",
);

// --- Frontend integration source probes -------------------------------------
const [
  clientsPage,
  clientDialog,
  ordersPage,
  orderForm,
  orderClientPicker,
  orderProductPicker,
  orderCancelDialog,
  orderSummaryCard,
  orderItemsEditor,
  orderFixedCostsEditor,
  settingsPaymentMethods,
  settingsMarketplaces,
  settingsOrders,
  settingsPage,
  productForm,
  productionLane,
  appSource,
] = await Promise.all([
  readFile(new URL("../../src/pages/Clients.tsx", import.meta.url), "utf8"),
  readFile(new URL("../../src/components/client-form-dialog.tsx", import.meta.url), "utf8"),
  readFile(new URL("../../src/pages/Orders.tsx", import.meta.url), "utf8"),
  readFile(new URL("../../src/pages/OrderForm.tsx", import.meta.url), "utf8"),
  readFile(new URL("../../src/pages/OrderClientPicker.tsx", import.meta.url), "utf8"),
  readFile(new URL("../../src/pages/OrderProductPicker.tsx", import.meta.url), "utf8"),
  readFile(new URL("../../src/pages/OrderCancelDialog.tsx", import.meta.url), "utf8"),
  readFile(new URL("../../src/pages/OrderSummaryCard.tsx", import.meta.url), "utf8"),
  readFile(new URL("../../src/pages/OrderItemsEditor.tsx", import.meta.url), "utf8"),
  readFile(new URL("../../src/pages/OrderFixedCostsEditor.tsx", import.meta.url), "utf8"),
  readFile(new URL("../../src/pages/SettingsPaymentMethods.tsx", import.meta.url), "utf8"),
  readFile(new URL("../../src/pages/SettingsMarketplaces.tsx", import.meta.url), "utf8"),
  readFile(new URL("../../src/pages/SettingsOrders.tsx", import.meta.url), "utf8"),
  readFile(new URL("../../src/pages/Settings.tsx", import.meta.url), "utf8"),
  readFile(new URL("../../src/pages/ProductForm.tsx", import.meta.url), "utf8"),
  readFile(new URL("../../src/pages/ProductionLane.tsx", import.meta.url), "utf8"),
  readFile(new URL("../../src/App.tsx", import.meta.url), "utf8"),
]);

for (const [name, source] of [
  ["Clients", clientsPage],
  ["ClientFormDialog", clientDialog],
  ["Orders", ordersPage],
  ["OrderForm", orderForm],
  ["OrderClientPicker", orderClientPicker],
  ["OrderProductPicker", orderProductPicker],
  ["OrderCancelDialog", orderCancelDialog],
  ["SettingsPaymentMethods", settingsPaymentMethods],
  ["OrderItemsEditor", orderItemsEditor],
  ["lib/orders", await readFile(new URL("../../src/lib/orders.ts", import.meta.url), "utf8")],
  ["lib/clients", await readFile(new URL("../../src/lib/clients.ts", import.meta.url), "utf8")],
]) {
  assert.doesNotMatch(source, /parseFloat\(/, `${name} must not parse money with parseFloat`);
}

assert.match(clientsPage, /LedgerService\.ListClients\(\)/);
assert.match(clientsPage, /LedgerService\.DeleteClient\(/);
assert.match(clientsPage, /<ClientFormDialog/);
assert.match(clientDialog, /LedgerService\.FindClientsByDocument\(/);
assert.match(clientDialog, /LedgerService\.SaveClient\(/);
assert.match(clientDialog, /formatDocument/);
assert.match(clientDialog, /formatPhone/);
assert.match(clientDialog, /addressTitle/);
assert.match(clientDialog, /zipCode/);
assert.match(clientDialog, /neighborhood/);
assert.match(clientDialog, /notes/);

assert.match(ordersPage, /LedgerService\.ListOrders\(\)/);
assert.match(ordersPage, /filterOrders\(/);
assert.match(ordersPage, /<OrderStatusBadge/);
assert.match(ordersPage, /onClick: \(\) => onOpen\(order\.id\)/);
assert.match(ordersPage, /onKeyDown:/);
assert.match(ordersPage, /orders\.openLabel/);
assert.doesNotMatch(ordersPage, /RowActions|DeleteOrder|Trash2/);
assert.match(ordersPage, /orders\.table\.code/);
assert.match(ordersPage, /orders\.table\.profit/);

assert.match(orderForm, /LedgerService\.CalculateOrder\(/);
assert.match(orderForm, /LedgerService\.SaveOrder\(/);
assert.match(orderForm, /LedgerService\.ConfirmOrder\(/);
assert.match(orderForm, /LedgerService\.RevertOrderToDraft\(/);
assert.match(orderForm, /LedgerService\.CancelOrder\(/);
assert.match(orderForm, /LedgerService\.CompleteOrder\(/);
assert.match(orderForm, /LedgerService\.SearchClients\(query,\s*15\)/);
assert.match(orderForm, /LedgerService\.ListSalesChannels\(\)/);
assert.match(orderForm, /LedgerService\.ListPaymentMethods\(\)/);
assert.match(orderForm, /LedgerService\.ListCostCategories\(\)/);
assert.match(orderForm, /<OrderFixedCostsEditor/);
assert.match(orderForm, /matchingItemFixedCosts\(/);
assert.match(orderForm, /effectiveItemUnitPrice\(/);
assert.match(orderFixedCostsEditor, /matchingItemFixedCosts\(/);
assert.match(orderFixedCostsEditor, /<Checkbox/);
assert.match(orderFixedCostsEditor, /orders\.fixedCosts\.keepInItemPrice/);
assert.match(orderForm, /LedgerService\.GetDefaultPaymentMethod\(\)/);
assert.match(orderForm, /orders\.channel\.paymentMethodLabel/);
assert.match(orderForm, /paymentMethodId/);
assert.match(orderForm, /salesChannelType/);
assert.doesNotMatch(orderForm, /salesChannelId/);
assert.match(orderForm, /LedgerService\.MoveProductionTicket\(/);
assert.match(orderForm, /LedgerService\.SaveClient\(/);
assert.match(orderForm, /resolveClientId\(/);
assert.match(orderForm, /matchesClientDocumentOrPhone/);
assert.match(orderForm, /orders\.errors\.selectClientSuggestion/);
assert.match(orderForm, /LedgerService\.DeleteOrder\(/);
assert.match(orderForm, /orders\.deleteDraft/);
assert.match(orderForm, /orders\.deleteConfirmTitle/);
assert.match(orderForm, /clearCalcError\(\);\s*clearActionError\(\);/);
assert.doesNotMatch(orderForm, /set(?:Calc|Action)Error\(null\)/);
assert.match(orderForm, /<OrderCancelDialog/);
assert.doesNotMatch(orderForm, /<ClientFormDialog/);
assert.doesNotMatch(
  orderForm,
  /clientMode|quickName|orders\.client\.modeRegistered|orders\.client\.modeQuick|orders\.client\.newClient/,
);
assert.match(orderForm, /readOnly\s*=\s*status\s*!==\s*"draft"/);
assert.match(orderForm, /discountAmount/);
assert.match(orderForm, /discountMode/);
assert.match(orderForm, /sellerShippingSubsidyOverride/);
assert.match(orderForm, /orderDate/);
assert.match(orderForm, /orders\.errors\.revertProductionStarted/);
assert.match(orderForm, /orders\.items\.discountAllocated/);
assert.match(orderForm, /orders\.items\.productionCost/);
assert.match(orderSummaryCard, /orders\.summary\.itemsSubtotal/);
assert.match(orderSummaryCard, /orders\.summary\.channelFees/);
assert.match(orderSummaryCard, /orders\.summary\.paymentFees/);
assert.match(orderSummaryCard, /paymentMethodFees\(/);
assert.match(orderSummaryCard, /orders\.summary\.margin/);
assert.match(orderSummaryCard, /orders\.summary\.netProfit/);

assert.match(orderClientPicker, /role="combobox"/);
assert.match(orderClientPicker, /role="listbox"/);
assert.doesNotMatch(orderClientPicker, /<FieldLabel\b/, "the client name input has no visible label above it");
assert.doesNotMatch(
  orderClientPicker,
  /modeRegistered|modeQuick|newClient|quickName|editClient|changeClient/,
);
assert.match(orderClientPicker, /formatDocument/);
assert.match(orderClientPicker, /formatPhone/);
assert.match(orderItemsEditor, /<OrderProductPicker/);
assert.doesNotMatch(orderItemsEditor, /NativeSelect/);
assert.match(orderItemsEditor, /<Table className="w-full table-fixed">/);
assert.doesNotMatch(orderItemsEditor, /min-w-\[/);
assert.match(orderForm, /<Table className="w-full table-fixed">/);
assert.doesNotMatch(orderForm, /min-w-\[52rem\]/);
assert.match(
  orderProductPicker,
  /SearchCombobox/,
  "the order product picker reuses the shared searchable combobox",
);
assert.match(orderProductPicker, /selectedId=\{productId\}/);
assert.match(orderProductPicker, /selectedLabel=\{productName\}/);
assert.match(orderProductPicker, /description: brl\(product\.finalPrice, locale\)/);
assert.match(orderProductPicker, /orders\.items\.productSearchPlaceholder/);
assert.match(orderProductPicker, /orders\.items\.noProductsFound/);
assert.doesNotMatch(
  orderProductPicker,
  /role="combobox"|role="listbox"|<Popover|ChevronDown/,
  "the order product picker no longer duplicates combobox implementation",
);
assert.match(orderCancelDialog, /unfinishedTicketsForSalesOrder\(/);
assert.match(orderCancelDialog, /cancellableStages\(/);
assert.match(orderCancelDialog, /MoveProductionTicket|unfinishedTicketsForSalesOrder/);
assert.match(orderCancelDialog, /orders\.cancelDialog\.productionAction/);
assert.match(orderCancelDialog, /orders\.cancelDialog\.actionKeep/);
assert.match(orderCancelDialog, /orders\.cancelDialog\.actionCancel/);

assert.match(settingsPaymentMethods, /LedgerService\.SavePaymentMethod\(/);
assert.match(settingsPaymentMethods, /LedgerService\.DeletePaymentMethod\(/);
assert.match(settingsPaymentMethods, /isDefault/);
assert.match(settingsPaymentMethods, /paymentGatewayRate/);
assert.match(settingsPaymentMethods, /fixedFeePerOrder/);
assert.match(settingsPaymentMethods, /anticipationFee/);
assert.doesNotMatch(settingsPaymentMethods, /channelType|marketplaceEngineHint/);
assert.match(settingsMarketplaces, /settings\.marketplaces\.inUseError/);
assert.match(settingsOrders, /LedgerService\.SaveOrderCodePrefix\(/);
assert.match(settingsOrders, /settings\.orders\.prefixLabel/);
assert.match(settingsOrders, /settings\.orders\.prefixHint/);
assert.match(settingsOrders, /<Card className="max-w-3xl">/, "the single order-settings card keeps a readable width");
assert.doesNotMatch(settingsOrders, /xl:grid-cols-2/, "the single order-settings card no longer stretches in a two-column grid");
assert.match(settingsPage, /LedgerService\.GetOrderCodePrefix\(\)/);
assert.match(settingsPage, /settings\.orders\.title/);

assert.match(appSource, /nav\.orders/);
assert.match(appSource, /nav\.clients/);
assert.match(appSource, /<OrderForm/);
assert.match(appSource, /<Clients/);

assert.match(productForm, /LedgerService\.ListSalesChannels\(\)/);
assert.match(productForm, /LedgerService\.GetDefaultSalesChannel\(\)/);
assert.match(productForm, /selectSalesChannel/);
assert.doesNotMatch(productForm, /directChannelFeeSummary/);
assert.match(productForm, /LedgerService\.CalculateProduct\(/);
assert.match(productForm, /LedgerService\.GetMarketplaceSnapshot\(/);
assert.match(productForm, /productForm\.fields\.salesChannel/);
assert.match(productForm, /productForm\.channel\.simulationHint/);

assert.match(productionLane, /order\.salesOrderCode/);
assert.doesNotMatch(productionLane, /order\.salesOrderId/);
assert.doesNotMatch(productionLane, /ticket\.salesOrderItemId/);
assert.doesNotMatch(productionLane, /production\.salesOrderRef/);
assert.doesNotMatch(productionLane, /production\.ticketSalesOrderRef/);

// --- i18n coverage for new surface -----------------------------------------
const catalogs = Object.fromEntries(
  await Promise.all(
    ["pt-BR", "en", "es"].map(async (locale) => [
      locale,
      JSON.parse(
        await readFile(
          new URL(`../../src/i18n/locales/${locale}/translation.json`, import.meta.url),
          "utf8",
        ),
      ),
    ]),
  ),
);
for (const [locale, catalog] of Object.entries(catalogs)) {
  assert.equal(catalog.nav.orders, locale === "en" ? "Orders" : "Pedidos");
  assert.equal(catalog.nav.clients, locale === "en" ? "Clients" : "Clientes");
  assert.ok(catalog.clients.form.nameRequired, `${locale} has the client name error`);
  assert.ok(catalog.clients.duplicateWarning, `${locale} has the duplicate CPF warning`);
  assert.ok(catalog.orders.form.confirmedBanner, `${locale} has the confirmed read-only banner`);
  assert.ok(
    catalog.orders.client.searchHint.includes("automatic") ||
      catalog.orders.client.searchHint.includes("automáticamente") ||
      catalog.orders.client.searchHint.includes("automaticamente"),
    `${locale} explains automatic client creation`,
  );
  assert.ok(catalog.orders.errors.revertProductionStarted, `${locale} has the revert block message`);
  assert.ok(catalog.orders.errors.selectClientSuggestion, `${locale} has the client selection guard`);
  assert.ok(catalog.orders.errors.deleteOnlyDraft, `${locale} has the delete draft guard`);
  assert.ok(catalog.orders.deleteDraft, `${locale} has the delete draft action`);
  assert.ok(catalog.orders.deleteConfirmTitle, `${locale} has the delete draft confirmation title`);
  assert.ok(catalog.orders.deleteConfirmDescription, `${locale} has the delete draft confirmation description`);
  assert.ok(catalog.orders.cancelDialog.moveTickets_one, `${locale} has the cancel ticket move option`);
  assert.ok(catalog.orders.channel.paymentMethodLabel, `${locale} has the payment method label`);
  assert.ok(catalog.orders.items.productSearchPlaceholder, `${locale} has the product search placeholder`);
  assert.ok(catalog.orders.items.noProductsFound, `${locale} has the empty product search message`);
  assert.ok(catalog.orders.summary.paymentFees, `${locale} has the payment method fee summary row`);
  assert.ok(catalog.orders.summary.orderFixedCosts, `${locale} has the order fixed costs summary row`);
  assert.ok(catalog.orders.fixedCosts.title, `${locale} has the order fixed costs title`);
  assert.ok(catalog.orders.fixedCosts.keepInItemPrice, `${locale} has the keep fixed cost label`);
  assert.ok(catalog.orders.fixedCosts.deductedSummary, `${locale} has the deducted fixed cost summary`);
  assert.ok(catalog.orders.errors.fixedCostsNegative, `${locale} has the negative fixed costs error`);
  assert.ok(catalog.orders.errors.paymentMethodRequired, `${locale} has the payment method required error`);
  assert.ok(catalog.settings.paymentMethods.title, `${locale} has the payment methods settings title`);
  assert.ok(catalog.settings.paymentMethods.isDefault, `${locale} has the default payment method label`);
  assert.ok(catalog.settings.marketplaces.inUseError, `${locale} has the marketplace in-use error`);
  assert.ok(catalog.settings.orders.prefixLabel, `${locale} has the order code prefix label`);
  assert.ok(catalog.settings.orders.prefixHint, `${locale} has the order code prefix hint`);
  assert.ok(catalog.settings.hub.ordersSummary, `${locale} has the order code prefix hub summary`);
  assert.equal("channels" in catalog.settings, false, `${locale} drops the removed sales channels catalog`);
  assert.ok(catalog.settings.hub.paymentMethodsNone, `${locale} has the payment methods hub summary`);
  assert.ok(catalog.productForm.fields.salesChannel, `${locale} has the simulation channel label`);
  assert.equal("salesOrderRef" in catalog.production, false, `${locale} drops the duplicated lane sales order text key`);
  assert.equal("ticketSalesOrderRef" in catalog.production, false, `${locale} drops the removed ticket sales order reference`);
}
assert.equal(
  catalogs["pt-BR"].orders.form.sections.client,
  "Nome do Cliente",
  "the client card title matches the requested copy",
);
assert.equal(
  catalogs["pt-BR"].orders.client.searchPlaceholder,
  "Escreva o nome do cliente aqui",
  "the client input placeholder matches the requested copy",
);
assert.equal(catalogs["pt-BR"].production.order, "Ordem de produção", "production UI uses Ordem de produção");
assert.equal(catalogs.en.production.order, "Production order", "English production UI uses Production order");
assert.equal(catalogs.es.production.order, "Orden de producción", "Spanish production UI uses Orden de producción");

console.log("Orders, clients, payment methods and sales channels frontend scenarios passed");
