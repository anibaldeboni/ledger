import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { filterByName, filterSearchOptions } from "../../src/lib/search.ts";
import { formatCents, parseCurrencyDigits } from "../../src/lib/money.ts";
import { fixedCostValue } from "../../src/lib/product-fixed-cost.ts";
import {
  defaultProductPageSize,
  defaultProductSort,
  parseProductPageSize,
  parseProductSort,
  productPageSizeStorageKey,
  productRange,
  productSortStorageKey,
  readProductPageSize,
  readProductSort,
  saveProductPageSize,
  saveProductSort,
  sliceProductPage,
} from "../../src/lib/products-pagination.ts";

assert.equal(formatCents(14889, "pt-BR").replace(/\u00a0/g, " "), "R$ 148,89", "money is formatted from integer cents");
assert.equal(parseCurrencyDigits("R$ 1.234,56"), 123456, "the currency mask stores integer cents");
assert.equal(parseCurrencyDigits(""), 0, "an empty currency input stores zero cents");

const costCategories = [
  { id: 1, name: "Mão de obra", defaultValue: 2500 },
  { id: 2, name: "Embalagem", defaultValue: 0 },
];
assert.equal(
  fixedCostValue(1, costCategories, 1000),
  2500,
  "changing the fixed-cost category replaces the value with its default",
);
assert.equal(
  fixedCostValue(2, costCategories, 1000),
  0,
  "a category with a zero default clears the previous value",
);
assert.equal(
  fixedCostValue(0, costCategories, 1000),
  1000,
  "clearing the category keeps the typed value",
);

const searchOrders = [
  { id: 1, title: "Pedido Café" },
  { id: 2, title: "Pedido Azul" },
];
assert.deepEqual(
  filterByName(searchOrders, " cafe ", (order) => order.title).map((order) => order.id),
  [1],
  "the order search ignores accents and surrounding whitespace",
);
assert.deepEqual(
  filterByName(searchOrders, "Pe", (order) => order.title),
  searchOrders,
  "searches shorter than three characters keep every order",
);

const comboboxOptions = [
  { id: 1, name: "PLA Preto" },
  { id: 2, name: "PETG Azul" },
];
assert.deepEqual(
  filterSearchOptions(comboboxOptions, " pla ", (option) => option.name).map((option) => option.id),
  [1],
  "searchable combobox options filter by name ignoring case, accents and surrounding whitespace",
);
assert.deepEqual(
  filterSearchOptions(comboboxOptions, "", (option) => option.name).map((option) => option.id),
  [1, 2],
  "an empty combobox query lists every option",
);

const productPage = await readFile(new URL("../../src/pages/Products.tsx", import.meta.url), "utf8");
const productFormPage = await readFile(new URL("../../src/pages/ProductForm.tsx", import.meta.url), "utf8");
const searchCombobox = await readFile(
  new URL("../../src/components/search-combobox.tsx", import.meta.url),
  "utf8",
);
const reverseSimulatorPage = await readFile(
  new URL("../../src/pages/ReverseSimulator.tsx", import.meta.url),
  "utf8",
);
assert.match(searchCombobox, /role="combobox"/, "the shared search combobox exposes the combobox role");
assert.match(searchCombobox, /role="listbox"/, "the shared search combobox exposes a listbox");
assert.match(searchCombobox, /<Popover/, "the shared search combobox lists options in a portal popover");
assert.match(searchCombobox, /<PopoverContent/, "the shared search combobox uses the shared popover content");
assert.match(searchCombobox, /onFocus=/, "focusing the combobox opens the option list");
assert.match(searchCombobox, /onChange=\{/, "typing filters the combobox options");
assert.match(searchCombobox, /ChevronDown/, "the combobox shows a dropdown affordance");
assert.match(
  productFormPage,
  /<SearchCombobox[\s\S]*?id=\{`product-filament-\$\{i\}`\}[\s\S]*?selectedId=\{p\.filamentId\}/,
  "the product form filament selector is the searchable combobox",
);
assert.match(
  productFormPage,
  /productForm\.options\.noFilamentsFound/,
  "the filament combobox has a localized empty-search message",
);
assert.match(
  reverseSimulatorPage,
  /<SearchCombobox/,
  "the reverse simulator product selector is the searchable combobox",
);
assert.match(
  reverseSimulatorPage,
  /selectedId=\{productId\}/,
  "the reverse simulator combobox reflects the selected product",
);
assert.doesNotMatch(
  reverseSimulatorPage,
  /NativeSelect/,
  "the reverse simulator no longer uses a native product select",
);
assert.doesNotMatch(
  productFormPage,
  /className=(?:"[^"]*\b(?:page-head|block|row|field|plate-row|plate-picker|chip|result|result-line|result-final|btn|toolbar|hint|error-text|invalid)\b|\{[^}]*\b(?:page-head|block|row|field|plate-row|plate-picker|chip|result|result-line|result-final|btn|toolbar|hint|error-text|invalid)\b)/,
  "the product form uses Tailwind utilities and shared components instead of legacy style classes",
);
assert.doesNotMatch(
  productFormPage,
  /style=\{\{\s*(?:margin|padding|justifySelf|flexBasis|gridTemplateColumns|alignItems|height|width)/,
  "the product form uses Tailwind for layout rather than static inline styles",
);
assert.match(productFormPage, /productForm\.fields\.adjustedPrice/, "the product result exposes an adjusted sale-price field");
assert.match(productFormPage, /LedgerService\.ListPaymentMethods\(\)/, "the product simulator loads payment methods");
assert.match(productFormPage, /LedgerService\.GetDefaultPaymentMethod\(\)/, "the product simulator preselects the default payment method");
assert.match(productFormPage, /productForm\.fields\.paymentMethod/, "the product simulator exposes a payment method selector");
assert.match(productFormPage, /productForm\.channel\.paymentMethodSimulationHint/, "the product simulator explains payment method simulation");
assert.match(productFormPage, /paymentMethodFees\(/, "the product simulator estimates payment method fees");
assert.match(productFormPage, /productForm\.summary\.netProfitAfterPayment/, "the product summary shows net profit after payment fee");
assert.match(productFormPage, /productForm\.summary\.realMarginAfterPayment/, "the product summary shows margin after payment fee");
assert.match(productFormPage, /xl:grid-cols-\[minmax\(0,1fr\)_20rem\]/, "the product form uses a two-column workspace on wide screens");
assert.match(productFormPage, /sticky bottom-0[^"]*xl:hidden/, "narrow screens keep a sticky summary action bar");
assert.match(productFormPage, /costs\.selected\.marginPercent/, "the engine derives the margin for an adjusted sale price");
assert.match(productFormPage, /finalPrice:\s*priceWasAdjusted\s*\?\s*adjustedPrice\s*:\s*0/, "auto-calculated prices are recomputed while manual sale prices are preserved");
assert.match(productFormPage, /setAdjustedPrice\(value\);\s*setPriceWasAdjusted\(value > 0\);/, "clearing an adjustment returns to the calculated sale price");
assert.match(productFormPage, /setAdjustedPrice\(costs\.selected\.finalPrice\)/, "auto-calculated prices fill the sale-price input");
assert.match(productFormPage, /\(\(priceWasAdjusted \|\| result\)[\s\S]*?\?\s*adjustedPriceValid\s*:\s*margin > 0 && margin < 10000/, "saved loss-making products remain editable without relaxing new-product margin validation");
assert.match(
  productFormPage,
  /const canCalculate =\s*priceWasAdjusted\s*\?\s*adjustedPriceValid\s*:\s*margin < 10000 && \(margin > 0 \|\| productId !== undefined\);/,
  "adjusting the sale price keeps calculating from the adjusted price even when a partial value derives a negative margin",
);
assert.match(
  productFormPage,
  /\(productId !== undefined \|\| margin > 0\)/,
  "a new product cannot be saved with a negative margin derived from an adjusted sale price",
);
assert.match(productPage, /\bSend\b/, "each product row has a Send action");
assert.match(productPage, /\bBetweenHorizontalStart\b/, "new-order creation uses the requested icon");
assert.match(
  productPage,
  /<MarqueeText text=\{q\.name\} \/>/,
  "long product names marquee on hover instead of resizing the row",
);
assert.match(
  productPage,
  /<ProductOrderPopover[\s\S]*?<RowActions[\s\S]*?label=\{t\("settings\.rowActions"/,
  "the Send primary action stays inline and secondary actions live in the row menu",
);
assert.match(
  productPage,
  /<IconButton\s+asChild\s+variant="outline"\s+size="icon-lg"\s+label=\{t\("products\.addToOrder"[\s\S]*?<PopoverTrigger type="button">/,
  "the Send trigger exposes its tooltip and uses the shared 44px icon size",
);
assert.match(
  productPage,
  /actions=\{\[[\s\S]*?label: t\("common\.edit"\)[\s\S]*?onSelect: \(\) => onEdit\(q\.id\)[\s\S]*?label: t\("common\.delete"\)[\s\S]*?onSelect: \(\) => setPendingDelete\(q\)[\s\S]*?destructive: true/,
  "edit and delete are grouped in the overflow menu, with delete confirmed",
);
assert.match(
  productPage,
  /<ConfirmDialog[\s\S]*?settings\.deleteTitle/,
  "deleting a product goes through the shared confirmation dialog",
);
assert.match(productPage, /<PopoverContent[\s\S]*?align="end"/, "the popover is aligned to its trigger through the shared component");
assert.match(
  productPage,
  /<PopoverContent[\s\S]*?products\.orderSearchPlaceholder[\s\S]*?products\.openOrders/,
  "the popover exposes its order search and open-orders section",
);
assert.match(productPage, /max-w-\[calc\(100vw-2rem\)\]/, "the popover uses responsive Tailwind styling");
assert.match(
  productPage,
  /const openOrders = usage \?\? \[\];/,
  "the popover lists the usage rows returned for the selected product",
);
assert.match(
  productPage,
  /filterByName\(\s*openOrders,\s*search,\s*\(order\)\s*=>\s*order\.title,?\s*\)/,
  "the popover filters orders with the product-list name search behavior",
);
assert.match(
  productPage,
  /LedgerService\.ListProductOrderUsage\(product\.id\)/,
  "the popover loads only the selected product's order usage",
);
assert.match(
  productPage,
  /function countFor\(order: ProductionOrderProductUsage\) \{\s*return countOverrides\[order\.id\] \?\? order\.count;/,
  "the execution count starts from the server usage and honors optimistic overrides",
);
assert.doesNotMatch(
  productPage,
  /ListProductionOrders|productionOrders/,
  "the products screen no longer loads the whole production board",
);
assert.match(
  productPage,
  /LedgerService\.ListProductFilaments\(visibleIds\)/,
  "filament colors are loaded only for the visible page",
);
assert.doesNotMatch(
  productPage,
  /q\.filaments/,
  "the products list no longer carries filament colors inside each row",
);
assert.match(
  productPage,
  /inputMode="numeric"[\s\S]*?readOnly[\s\S]*?value=\{count\}/,
  "each order shows its execution count in a read-only input",
);
assert.match(
  productPage,
  /onClick=\{\(\) => changeCount\(order, -1\)\}/,
  "the minus button removes one execution",
);
assert.match(
  productPage,
  /onClick=\{\(\) => changeCount\(order, 1\)\}/,
  "the plus button adds one execution",
);
assert.match(
  productPage,
  /if \(delta > 0\) \{\s*await LedgerService\.AddProductionTicket\(order\.id, product\.id\);\s*\} else \{\s*await LedgerService\.RemoveProductionProductFromOrder\(/,
  "increasing adds and decreasing removes one execution on that order",
);
assert.match(
  productPage,
  /products\.removeFromOrderFailed/,
  "a refused removal explains which product and order failed",
);
assert.match(
  productPage,
  /delete next\[order\.id\]/,
  "a failed change returns the count to the server state",
);
assert.doesNotMatch(
  productPage,
  /<Checkbox|addSelectedOrders|addSelectedOrder|selectOrdersToAdd|addToSelectedOrders/,
  "the popover no longer uses checkboxes or a separate add-selected button",
);
assert.match(
  productPage,
  /const order = await LedgerService\.CreateProductionOrder\(title\);[\s\S]*?await LedgerService\.AddProductionTicket\(order\.id, product\.id\);/,
  "creating an order also adds the selected product to it",
);
assert.match(
  productPage,
  /async function createOrderAndAddProduct[\s\S]*?setFailure\(null\);/,
  "the new-order flow clears a stale failure header from an earlier action",
);
assert.match(
  productPage,
  /label=\{t\("products\.createOrderAndAddTooltip"\)\}/,
  "the new-order action exposes its tooltip",
);

const locales = await Promise.all(
  ["pt-BR", "en", "es"].map(async (locale) => {
    const text = await readFile(
      new URL(`../../src/i18n/locales/${locale}/translation.json`, import.meta.url),
      "utf8",
    );
    return [locale, JSON.parse(text)] as const;
  }),
);
for (const [locale, translations] of locales) {
  assert.ok(translations.productForm.fields.adjustedPrice, `${locale} has productForm.fields.adjustedPrice`);
  assert.ok(
    translations.productForm.options.noFilamentsFound,
    `${locale} has productForm.options.noFilamentsFound`,
  );
  for (const key of [
    "addToOrder",
    "orderSearchPlaceholder",
    "openOrders",
    "noOpenOrders",
    "noMatchingOrders",
    "loadingOrders",
    "executionCount",
    "decreaseExecution",
    "increaseExecution",
    "addToOrderFailed",
    "removeFromOrderFailed",
    "creatingOrder",
    "createOrderLabel",
    "createOrderPlaceholder",
    "createOrderAndAddTooltip",
    "createdOrderAndAdded",
    "createdOrderButAddFailed",
  ]) {
    assert.ok(translations.products[key], `${locale} has products.${key}`);
  }
  for (const key of [
    "addingToOrders",
    "addSelectedOrder",
    "addSelectedOrders",
    "selectOrdersToAdd",
    "addedToOneOrder",
    "addedToManyOrders",
    "partiallyAddedOrders",
  ]) {
    assert.equal(
      translations.products[key],
      undefined,
      `${locale} no longer has the removed products.${key}`,
    );
  }
}
assert.equal(
  locales.find(([locale]) => locale === "pt-BR")?.[1].products.createOrderAndAddTooltip,
  "Criar nova ordem de produção e adicionar item",
  "the create-order tooltip matches the requested Portuguese copy",
);
assert.equal(
  locales.find(([locale]) => locale === "pt-BR")?.[1].productForm.fields.adjustedPrice,
  "Preço ajustado",
  "the adjusted sale-price field uses the requested Portuguese copy",
);

// --- Listagem paginada ---------------------------------------------------------

assert.equal(
  parseProductPageSize(null),
  defaultProductPageSize,
  "an unset page size falls back to the default",
);
assert.equal(parseProductPageSize("50"), 50, "a saved page size is restored");
assert.equal(
  parseProductPageSize("7"),
  defaultProductPageSize,
  "an unsupported page size falls back to the default",
);
assert.equal(
  parseProductPageSize("25abc"),
  defaultProductPageSize,
  "a malformed page size falls back to the default",
);

const pageSizeStorage = new Map<string, string>();
const memoryStorage = {
  getItem: (key: string) => pageSizeStorage.get(key) ?? null,
  setItem: (key: string, value: string) => void pageSizeStorage.set(key, value),
};
saveProductPageSize(100, memoryStorage);
assert.equal(
  pageSizeStorage.get(productPageSizeStorageKey),
  "100",
  "the chosen page size is persisted",
);
assert.equal(readProductPageSize(memoryStorage), 100, "the persisted page size is read back");
assert.equal(
  readProductPageSize({
    getItem: () => {
      throw new Error("storage unavailable");
    },
  }),
  defaultProductPageSize,
  "unavailable storage keeps the default page size",
);

assert.deepEqual(parseProductSort("name:asc"), { key: "name", dir: "asc" });
assert.deepEqual(parseProductSort("updated:desc"), { key: "updated", dir: "desc" });
assert.deepEqual(parseProductSort("bogus"), defaultProductSort, "a malformed sort falls back to the default");
assert.deepEqual(parseProductSort("name:sideways"), defaultProductSort, "an unknown direction falls back to the default");
assert.deepEqual(parseProductSort(null), defaultProductSort, "a missing sort falls back to the default");
saveProductSort({ key: "name", dir: "asc" }, memoryStorage);
assert.equal(
  pageSizeStorage.get(productSortStorageKey),
  "name:asc",
  "the chosen sort is persisted",
);
assert.deepEqual(
  readProductSort(memoryStorage),
  { key: "name", dir: "asc" },
  "the persisted sort is read back",
);
assert.deepEqual(
  readProductSort({
    getItem: () => {
      throw new Error("storage unavailable");
    },
  }),
  defaultProductSort,
  "unavailable storage keeps the default sort",
);

const sevenProducts = [1, 2, 3, 4, 5, 6, 7];
assert.deepEqual(
  sliceProductPage(sevenProducts, 1, 3),
  [1, 2, 3],
  "the first page shows the first page-size products",
);
assert.deepEqual(
  sliceProductPage(sevenProducts, 3, 3),
  [7],
  "the last page shows its remaining products",
);
assert.deepEqual(
  sliceProductPage(sevenProducts, 9, 3),
  [7],
  "a page past the end clamps to the last page",
);
assert.deepEqual(productRange(1, 25, 381), { page: 1, pages: 16, start: 1, end: 25 });
assert.deepEqual(productRange(16, 25, 381), { page: 16, pages: 16, start: 376, end: 381 });
assert.deepEqual(productRange(99, 25, 381), { page: 16, pages: 16, start: 376, end: 381 });
assert.deepEqual(productRange(0, 25, 381), { page: 1, pages: 16, start: 1, end: 25 });
assert.deepEqual(productRange(1, 25, 0), { page: 1, pages: 1, start: 0, end: 0 });

assert.match(
  productPage,
  /useState\(\(\) =>\s*readProductPageSize\(\)/,
  "the list restores the saved page size",
);
assert.match(
  productPage,
  /saveProductPageSize\(next\)/,
  "changing the page size persists it",
);
assert.match(
  productPage,
  /useState<ProductSort>\(\(\) =>\s*readProductSort\(\)/,
  "the list restores the saved sort",
);
assert.match(
  productPage,
  /saveProductSort\(next\)/,
  "changing the sort persists it",
);
assert.match(
  productPage,
  /sliceProductPage\(rows,\s*range\.page,\s*pageSize\)/,
  "only the current range of rows renders",
);
assert.match(
  productPage,
  /function toggleSort[\s\S]*?setPage\(1\);/,
  "changing the sort returns to the first page",
);
assert.match(
  productPage,
  /setSearch\(e\.target\.value\);\s*setPage\(1\);/,
  "changing the search returns to the first page",
);
assert.match(
  productPage,
  /products\.pagination\.range/,
  "the footer reports the visible range",
);
assert.match(
  productPage,
  /products\.pagination\.previous/,
  "the footer offers the previous page",
);
assert.match(
  productPage,
  /products\.pagination\.next/,
  "the footer offers the next page",
);

for (const [locale, translations] of locales) {
  for (const key of ["range", "pageSize", "page", "previous", "next", "label"]) {
    assert.ok(
      translations.products.pagination[key],
      `${locale} has products.pagination.${key}`,
    );
  }
}
assert.equal(
  locales.find(([locale]) => locale === "pt-BR")?.[1].products.pagination.range,
  "Mostrando {{start}}–{{end}} de {{total}}",
  "the range copy matches the requested Portuguese text",
);

console.log("Product-to-production order actions passed");
