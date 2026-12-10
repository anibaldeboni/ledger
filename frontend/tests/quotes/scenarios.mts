import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { filterByName } from "../../src/lib/search.ts";
import {
  countQuoteTickets,
  quoteCountFor,
} from "../../src/lib/production-board.ts";
import type { ProductionOrder } from "../../bindings/ledger/internal/domain/models.ts";
import {
  marginPercentFromPrice,
  priceInput,
} from "../../src/lib/quote-pricing.ts";
import { fixedCostValue } from "../../src/lib/quote-fixed-cost.ts";

assert.equal(marginPercentFromPrice(75, 100), 25, "calculates margin from the sale price");
assert.equal(marginPercentFromPrice(125, 100), -25, "reports a loss when sale price is below cost");
assert.equal(marginPercentFromPrice(75, 0), null, "does not calculate a margin for a zero sale price");

assert.equal(
  priceInput(148.88888888),
  "148.89",
  "calculated prices fill the sale-price input with two decimals",
);
assert.equal(priceInput(0), "", "a zero calculated price leaves the sale-price input empty");
assert.equal(
  priceInput(Number.NaN),
  "",
  "an invalid calculated price leaves the sale-price input empty",
);

const costCategories = [
  { id: 1, name: "Mão de obra", defaultValue: 25 },
  { id: 2, name: "Embalagem", defaultValue: 0 },
];
assert.equal(
  fixedCostValue(1, costCategories, "10"),
  "25",
  "changing the fixed-cost category replaces the value with its default",
);
assert.equal(
  fixedCostValue(2, costCategories, "10"),
  "0",
  "a category with a zero default clears the previous value",
);
assert.equal(
  fixedCostValue(0, costCategories, "10"),
  "10",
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

const quotePage = await readFile(new URL("../../src/pages/Quotes.tsx", import.meta.url), "utf8");
const quoteFormPage = await readFile(new URL("../../src/pages/QuoteForm.tsx", import.meta.url), "utf8");
assert.doesNotMatch(
  quoteFormPage,
  /className=(?:"[^"]*\b(?:page-head|block|row|field|plate-row|plate-picker|chip|result|result-line|result-final|btn|toolbar|hint|error-text|invalid)\b|\{[^}]*\b(?:page-head|block|row|field|plate-row|plate-picker|chip|result|result-line|result-final|btn|toolbar|hint|error-text|invalid)\b)/,
  "the quote form uses Tailwind utilities and shared components instead of legacy style classes",
);
assert.doesNotMatch(
  quoteFormPage,
  /style=\{\{\s*(?:margin|padding|justifySelf|flexBasis|gridTemplateColumns|alignItems|height|width)/,
  "the quote form uses Tailwind for layout rather than static inline styles",
);
assert.match(quoteFormPage, /quoteForm\.fields\.adjustedPrice/, "the quote result exposes an adjusted sale-price field");
assert.match(quoteFormPage, /xl:grid-cols-\[minmax\(0,1fr\)_20rem\]/, "the quote form uses a two-column workspace on wide screens");
assert.match(quoteFormPage, /sticky bottom-0[^"]*xl:hidden/, "narrow screens keep a sticky summary action bar");
assert.match(quoteFormPage, /marginPercentFromPrice\(result\.totalCost,\s*price\)/, "adjusting the sale price recalculates the displayed margin");
assert.match(quoteFormPage, /finalPrice:\s*priceWasAdjusted\s*\?\s*\(adjustedPriceNum\s*\?\?\s*0\)\s*:\s*0/, "auto-calculated prices are recomputed while manual sale prices are preserved");
assert.match(quoteFormPage, /if \(value\.trim\(\) === "" && result\)[\s\S]*?setAdjustedPrice\(priceInput\(result\.finalPrice\)\)/, "clearing an adjustment restores the calculated sale price");
assert.match(quoteFormPage, /\(\(priceWasAdjusted \|\| result\)[\s\S]*?\?\s*adjustedPriceValid\s*:\s*marginNum > 0 && marginNum < 100/, "saved loss-making quotes remain editable without relaxing new-quote margin validation");
assert.match(quotePage, /\bSend\b/, "each quote row has a Send action");
assert.match(quotePage, /\bBetweenHorizontalStart\b/, "new-order creation uses the requested icon");
assert.match(
  quotePage,
  /<MarqueeText text=\{q\.name\} \/>/,
  "long quote names marquee on hover instead of resizing the row",
);
const editAction = quotePage.indexOf("onClick={() => onEdit(q.id)}");
const addAction = quotePage.indexOf("<QuoteOrderPopover", editAction);
const deleteAction = quotePage.indexOf("{confirmId === q.id ? (", addAction);
assert.ok(editAction < addAction && addAction < deleteAction, "the Send action sits immediately after edit and before delete");
assert.match(
  quotePage,
  /<IconButton\s+asChild\s+variant="outline"\s+size="icon-lg"\s+className="size-11"\s+label=\{t\("quotes\.addToOrder"[\s\S]*?<PopoverTrigger type="button">/,
  "the Send trigger exposes its tooltip and meets the shared action touch target",
);
assert.match(quotePage, /<PopoverContent[\s\S]*?align="end"/, "the popover is aligned to its trigger through the shared component");
assert.match(
  quotePage,
  /<PopoverContent[\s\S]*?quotes\.orderSearchPlaceholder[\s\S]*?quotes\.openOrders/,
  "the popover exposes its order search and open-orders section",
);
assert.match(quotePage, /max-w-\[calc\(100vw-2rem\)\]/, "the popover uses responsive Tailwind styling");
assert.match(
  quotePage,
  /const openOrders = orders\.filter\([\s\S]*?!order\.completedAt[\s\S]*?!order\.archivedAt[\s\S]*?\);/,
  "the popover lists only open production orders",
);
assert.match(
  quotePage,
  /filterByName\(\s*openOrders,\s*search,\s*\(order\)\s*=>\s*order\.title,?\s*\)/,
  "the popover filters orders with the quote-list name search behavior",
);
assert.equal(
  countQuoteTickets({ id: 8, tickets: null } as unknown as ProductionOrder, 9),
  0,
  "an order without tickets has no execution of the quote",
);
assert.equal(
  countQuoteTickets(
    {
      id: 7,
      tickets: [{ quoteId: 3 }, { quoteId: 9 }, { quoteId: 9 }],
    } as unknown as ProductionOrder,
    9,
  ),
  2,
  "every execution of the quote counts and other quotes are ignored",
);
const countedOrder = { id: 9, tickets: [{ quoteId: 3 }] } as unknown as ProductionOrder;
assert.equal(
  quoteCountFor(countedOrder, 3, {}),
  1,
  "the count starts from the order's tickets",
);
assert.equal(
  quoteCountFor(countedOrder, 3, { 9: 0 }),
  0,
  "the minus button overrides the count before the server confirms",
);
assert.equal(
  quoteCountFor({ id: 9, tickets: null } as unknown as ProductionOrder, 3, { 9: 2 }),
  2,
  "the plus button overrides the count before the server confirms",
);
assert.match(
  quotePage,
  /inputMode="numeric"[\s\S]*?readOnly[\s\S]*?value=\{count\}/,
  "each order shows its execution count in a read-only input",
);
assert.match(
  quotePage,
  /onClick=\{\(\) => changeCount\(order, -1\)\}/,
  "the minus button removes one execution",
);
assert.match(
  quotePage,
  /onClick=\{\(\) => changeCount\(order, 1\)\}/,
  "the plus button adds one execution",
);
assert.match(
  quotePage,
  /if \(delta > 0\) \{\s*await LedgerService\.AddProductionTicket\(order\.id, quote\.id\);\s*\} else \{\s*await LedgerService\.RemoveProductionQuoteFromOrder\(/,
  "increasing adds and decreasing removes one execution on that order",
);
assert.match(
  quotePage,
  /quotes\.removeFromOrderFailed/,
  "a refused removal explains which quote and order failed",
);
assert.match(
  quotePage,
  /delete next\[order\.id\]/,
  "a failed change returns the count to the server state",
);
assert.doesNotMatch(
  quotePage,
  /<Checkbox|addSelectedOrders|addSelectedOrder|selectOrdersToAdd|addToSelectedOrders/,
  "the popover no longer uses checkboxes or a separate add-selected button",
);
assert.match(
  quotePage,
  /const order = await LedgerService\.CreateProductionOrder\(title\);[\s\S]*?await LedgerService\.AddProductionTicket\(order\.id, quote\.id\);/,
  "creating an order also adds the selected quote to it",
);
assert.match(
  quotePage,
  /async function createOrderAndAddQuote[\s\S]*?setFailure\(null\);/,
  "the new-order flow clears a stale failure header from an earlier action",
);
assert.match(
  quotePage,
  /label=\{t\("quotes\.createOrderAndAddTooltip"\)\}/,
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
  assert.ok(translations.quoteForm.fields.adjustedPrice, `${locale} has quoteForm.fields.adjustedPrice`);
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
    assert.ok(translations.quotes[key], `${locale} has quotes.${key}`);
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
      translations.quotes[key],
      undefined,
      `${locale} no longer has the removed quotes.${key}`,
    );
  }
}
assert.equal(
  locales.find(([locale]) => locale === "pt-BR")?.[1].quotes.createOrderAndAddTooltip,
  "Criar novo pedido e adicionar item",
  "the create-order tooltip matches the requested Portuguese copy",
);
assert.equal(
  locales.find(([locale]) => locale === "pt-BR")?.[1].quoteForm.fields.adjustedPrice,
  "Preço ajustado",
  "the adjusted sale-price field uses the requested Portuguese copy",
);

console.log("Quote-to-production order actions passed");
