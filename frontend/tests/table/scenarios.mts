import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { prefKeys } from "../../src/lib/prefs.ts";
import {
  defaultTablePageSize,
  fallbackRowsPerPage,
  pageRange,
  parseTablePageSize,
  readTablePageSize,
  rowsPerPageForHeight,
  saveTablePageSize,
  slicePage,
  tablePageSizes,
} from "../../src/lib/table-pagination.ts";

assert.deepEqual(
  [...tablePageSizes],
  [10, 25, 50, 100],
  "the selector offers the previous fixed page sizes",
);
assert.equal(defaultTablePageSize, "auto", "the default choice is automatic");
assert.equal(parseTablePageSize(null), "auto", "a missing preference uses automatic");
assert.equal(parseTablePageSize(undefined), "auto", "an undefined preference uses automatic");
assert.equal(parseTablePageSize("auto"), "auto", "the automatic choice is parsed");
assert.equal(parseTablePageSize("10"), 10, "a supported fixed page size is parsed");
assert.equal(parseTablePageSize("25"), 25, "a supported fixed page size is parsed");
assert.equal(parseTablePageSize("50"), 50, "a supported fixed page size is parsed");
assert.equal(parseTablePageSize("100"), 100, "a supported fixed page size is parsed");
assert.equal(parseTablePageSize("7"), "auto", "an unsupported page size falls back to automatic");
assert.equal(parseTablePageSize("25abc"), "auto", "a malformed page size falls back to automatic");
assert.equal(parseTablePageSize(""), "auto", "an empty page size falls back to automatic");

assert.notEqual(
  prefKeys.productsTablePageSize,
  prefKeys.clientsTablePageSize,
  "each table owns its own stored page size",
);
assert.notEqual(
  prefKeys.clientsTablePageSize,
  prefKeys.ordersTablePageSize,
  "each table owns its own stored page size",
);
assert.notEqual(
  prefKeys.productsTablePageSize,
  prefKeys.ordersTablePageSize,
  "each table owns its own stored page size",
);
const tablePrefs = new Map<string, string>();
const tableStorage = {
  getItem: (key: string) => tablePrefs.get(key) ?? null,
  setItem: (key: string, value: string) => void tablePrefs.set(key, value),
};
saveTablePageSize(prefKeys.productsTablePageSize, 50, tableStorage);
saveTablePageSize(prefKeys.clientsTablePageSize, 25, tableStorage);
saveTablePageSize(prefKeys.ordersTablePageSize, "auto", tableStorage);
assert.equal(tablePrefs.get(prefKeys.productsTablePageSize), "50", "the chosen fixed size is persisted as text");
assert.equal(tablePrefs.get(prefKeys.ordersTablePageSize), "auto", "the automatic choice is persisted as text");
assert.equal(
  readTablePageSize(prefKeys.productsTablePageSize, tableStorage),
  50,
  "the product table restores its own page size",
);
assert.equal(
  readTablePageSize(prefKeys.clientsTablePageSize, tableStorage),
  25,
  "the client table restores its own page size",
);
assert.equal(
  readTablePageSize(prefKeys.ordersTablePageSize, tableStorage),
  "auto",
  "the order table restores its own page size",
);
assert.equal(
  readTablePageSize("ledger-unknown-table-page-size", tableStorage),
  "auto",
  "a table without a saved preference starts automatic",
);
assert.equal(
  readTablePageSize(prefKeys.productsTablePageSize, {
    getItem: () => {
      throw new Error("storage unavailable");
    },
  }),
  "auto",
  "unavailable storage keeps automatic",
);

assert.equal(
  fallbackRowsPerPage,
  25,
  "the unmeasured fallback keeps the previous default page size",
);
assert.equal(
  rowsPerPageForHeight(640, 40, 60),
  10,
  "a 640px viewport fits ten 60px rows below a 40px header",
);
assert.equal(
  rowsPerPageForHeight(639, 40, 60),
  9,
  "a partially visible row does not count",
);
assert.equal(
  rowsPerPageForHeight(99, 40, 60),
  1,
  "a viewport shorter than one row still shows a single row",
);
assert.equal(
  rowsPerPageForHeight(40, 40, 60),
  1,
  "a viewport with only the header still shows a single row",
);
assert.equal(
  rowsPerPageForHeight(0, 40, 60),
  fallbackRowsPerPage,
  "an unmeasured viewport falls back to the default page size",
);
assert.equal(
  rowsPerPageForHeight(640, 40, 0),
  fallbackRowsPerPage,
  "an unknown row height falls back to the default page size",
);

const sevenItems = [1, 2, 3, 4, 5, 6, 7];
assert.deepEqual(
  slicePage(sevenItems, 1, 3),
  [1, 2, 3],
  "the first page shows the first page-size items",
);
assert.deepEqual(
  slicePage(sevenItems, 3, 3),
  [7],
  "the last page shows its remaining items",
);
assert.deepEqual(
  slicePage(sevenItems, 9, 3),
  [7],
  "a page past the end clamps to the last page",
);
assert.deepEqual(pageRange(1, 25, 381), { page: 1, pages: 16, start: 1, end: 25 });
assert.deepEqual(pageRange(16, 25, 381), { page: 16, pages: 16, start: 376, end: 381 });
assert.deepEqual(pageRange(99, 25, 381), { page: 16, pages: 16, start: 376, end: 381 });
assert.deepEqual(pageRange(0, 25, 381), { page: 1, pages: 16, start: 1, end: 25 });
assert.deepEqual(pageRange(1, 25, 0), { page: 1, pages: 1, start: 0, end: 0 });
assert.deepEqual(pageRange(2, 1, 3), { page: 2, pages: 3, start: 2, end: 2 });

const dataTable = await readFile(
  new URL("../../src/components/data-table.tsx", import.meta.url),
  "utf8",
);
assert.match(
  dataTable,
  /const DESKTOP_QUERY = "\(min-width: 48rem\)"/,
  "the table switches to fit-height at the md breakpoint",
);
assert.match(
  dataTable,
  /new ResizeObserver\(/,
  "the table remeasures its available height when the window changes",
);
assert.match(
  dataTable,
  /rowsPerPageForHeight\(/,
  "rows per page are derived from the measured height",
);
assert.match(
  dataTable,
  /data-slot="data-table-scroll"/,
  "the scrollable area is exposed for styling and tests",
);
assert.match(
  dataTable,
  /md:min-h-0 md:flex-1 md:overflow-auto/,
  "only the table area scrolls once the height is constrained",
);
assert.match(
  dataTable,
  /\[&_th\]:sticky \[&_th\]:top-0/,
  "the table header stays visible while rows scroll",
);
assert.match(
  dataTable,
  /table-fixed/,
  "fixed table layout keeps column widths stable for clipping",
);
assert.match(
  dataTable,
  /<Tooltip[\s\S]*?<TooltipContent>\{text\}<\/TooltipContent>/,
  "clipped text exposes the full value in a tooltip",
);
assert.match(
  dataTable,
  /scrollWidth > [\w.]*clientWidth/,
  "the tooltip only opens when the cell content is actually clipped",
);
assert.match(
  dataTable,
  /scrollTo\(\{ top: 0 \}\)/,
  "page changes and resets return the table scroll to the top",
);
assert.match(
  dataTable,
  /resetPageKey/,
  "search and sort changes reset the current page",
);
assert.match(dataTable, /setPage\(1\)/, "a reset returns to the first page");
assert.match(
  dataTable,
  /onVisibleRowsChange/,
  "the component reports the visible rows to callers that load cell data",
);
assert.match(
  dataTable,
  /rowProps/,
  "rows can expose click, keyboard and accessible-name props",
);
assert.match(
  dataTable,
  /typeof column\.cellClassName === "function"/,
  "cell classes can vary per row",
);
assert.match(
  dataTable,
  /readTablePageSize\(pageSizeStorageKey\)/,
  "the table restores its own saved page size",
);
assert.match(
  dataTable,
  /saveTablePageSize\(pageSizeStorageKey, next\)/,
  "changing the selector persists the table's page size",
);
assert.match(
  dataTable,
  /pageSizeChoice === "auto" \? autoPageSize : pageSizeChoice/,
  "automatic mode uses the measured page size while fixed mode honors the choice",
);
assert.match(
  dataTable,
  /<NativeSelect[\s\S]*?value=\{pageSizeChoice\}[\s\S]*?<option value="auto">\{pagination\.autoPageSizeLabel\}<\/option>[\s\S]*?tablePageSizes\.map/,
  "the footer offers automatic plus the fixed row counts",
);
assert.match(
  dataTable,
  /pagination\.pageSizeLabel/,
  "the footer labels the page-size selector",
);
assert.match(
  dataTable,
  /changePageSize\(parseTablePageSize\(event\.target\.value\)\)/,
  "the selector parses the chosen value",
);
assert.match(
  dataTable,
  /function changePageSize[\s\S]*?setPage\(1\);[\s\S]*?scrollTo\(\{ top: 0 \}\)/,
  "changing the page size returns to page 1 and the top",
);
assert.doesNotMatch(dataTable, /title=\{/, "the clipped cell does not use a native title tooltip");

const [productPage, clientsPage, ordersPage, app] = await Promise.all([
  readFile(new URL("../../src/pages/Products.tsx", import.meta.url), "utf8"),
  readFile(new URL("../../src/pages/Clients.tsx", import.meta.url), "utf8"),
  readFile(new URL("../../src/pages/Orders.tsx", import.meta.url), "utf8"),
  readFile(new URL("../../src/App.tsx", import.meta.url), "utf8"),
]);

assert.match(productPage, /<DataTable/, "products list uses the reusable DataTable");
assert.match(
  productPage,
  /onVisibleRowsChange=/,
  "products list loads colors for the visible page",
);
assert.match(
  productPage,
  /resetPageKey=\{`[^`]*search[^`]*sort[^`]*`\}/,
  "products search and sort reset the current page",
);
assert.match(
  productPage,
  /products\.pagination\.(?:range|page|previous|next|label)/,
  "products keeps its pagination copy",
);
assert.match(
  productPage,
  /pageSizeStorageKey=\{prefKeys\.productsTablePageSize\}/,
  "the product table persists its own page-size preference",
);
assert.match(productPage, /products\.pagination\.pageSize/, "products labels the page-size selector");
assert.match(productPage, /products\.pagination\.autoSize/, "products offers the automatic choice");
assert.doesNotMatch(
  productPage,
  /productPageSizes|parseProductPageSize|readProductPageSize|saveProductPageSize/,
  "the legacy product page-size helpers are gone",
);

assert.match(clientsPage, /<DataTable/, "clients list uses the reusable DataTable");
assert.match(
  clientsPage,
  /text:\s*\(client\)\s*=>\s*client\.name/,
  "the client name column uses the clipped text rule",
);
assert.match(
  clientsPage,
  /text:\s*\(client\)\s*=>\s*formatAddress\(client\.address\)\s*\|\|\s*"—"/,
  "the client address column uses the clipped text rule",
);
assert.match(
  clientsPage,
  /clients\.pagination\.(?:range|page|previous|next|label)/,
  "clients uses the shared pagination copy",
);
assert.match(clientsPage, /resetPageKey=\{search\}/, "clients search resets the current page");
assert.match(
  clientsPage,
  /pageSizeStorageKey=\{prefKeys\.clientsTablePageSize\}/,
  "the client table persists its own page-size preference",
);
assert.match(clientsPage, /clients\.pagination\.pageSize/, "clients labels the page-size selector");
assert.match(clientsPage, /clients\.pagination\.autoSize/, "clients offers the automatic choice");

assert.match(ordersPage, /<DataTable/, "orders list uses the reusable DataTable");
assert.match(
  ordersPage,
  /rowProps=\{\(order\)\s*=>/,
  "orders keeps clickable and keyboard-operable rows",
);
assert.match(
  ordersPage,
  /resetPageKey=\{`[^`]*query[^`]*status[^`]*from[^`]*to[^`]*`\}/,
  "orders filters reset the current page",
);
assert.match(
  ordersPage,
  /orders\.pagination\.(?:range|page|previous|next|label)/,
  "orders uses the shared pagination copy",
);
assert.match(
  ordersPage,
  /text:\s*\(order\)\s*=>\s*order\.clientName/,
  "the order client column uses the clipped text rule",
);
assert.match(
  ordersPage,
  /pageSizeStorageKey=\{prefKeys\.ordersTablePageSize\}/,
  "the order table persists its own page-size preference",
);
assert.match(ordersPage, /orders\.pagination\.pageSize/, "orders labels the page-size selector");
assert.match(ordersPage, /orders\.pagination\.autoSize/, "orders offers the automatic choice");

assert.match(
  app,
  /view\.page === "products" \|\| view\.page === "clients" \|\| view\.page === "orders"/,
  "the shell applies the fill-height layout to products, clients and orders",
);
assert.match(app, /md:overflow-hidden/, "fill-height screens do not scroll the main area");
assert.match(app, /md:h-full/, "fill-height screens stretch to the available height");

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
  for (const key of ["range", "page", "previous", "next", "label", "pageSize", "autoSize"]) {
    assert.ok(
      translations.products.pagination[key],
      `${locale} has products.pagination.${key}`,
    );
    assert.ok(
      translations.clients.pagination?.[key],
      `${locale} has clients.pagination.${key}`,
    );
    assert.ok(
      translations.orders.pagination?.[key],
      `${locale} has orders.pagination.${key}`,
    );
  }
}
assert.equal(
  locales.find(([locale]) => locale === "pt-BR")?.[1].clients.pagination.range,
  "Mostrando {{start}}–{{end}} de {{total}}",
  "the clients range copy reuses the requested Portuguese layout",
);

console.log("Fill-height DataTable behavior passed");
