import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import type { ProductionOrder } from "../../bindings/ledger/internal/domain/models.ts";
import {
  defaultProductionOrderSort,
  filterAndSortProductionOrders,
  getProductionOrderTotal,
  parseProductionOrderSort,
  moveProductionColumnToIndex,
  productionColumnCapabilities,
  productionOrderDisplayTitle,
  productionOrderSortStorageKey,
  readProductionOrderSort,
  reorderProductionColumns,
  saveProductionOrderSort,
  shouldPromptToCompleteOrderAfterMove,
} from "../../src/lib/production-board.ts";

function order(
  id: number,
  title: string,
  createdAt: string,
  updatedAt: string,
  ticketColumns: number[] = [],
  completedAt = "",
): ProductionOrder {
  return {
    id,
    title,
    createdAt,
    updatedAt,
    completedAt,
    archivedAt: "",
    tickets: ticketColumns.map((columnId, index) => ({
      id: id * 100 + index,
      orderId: id,
      productId: index + 1,
      productName: `Product ${index + 1}`,
      columnId,
      agreedPrice: 10 * (index + 1),
      estimatedPrintHours: 1,
      filaments: [],
      cancellationNote: "",
      createdAt,
      updatedAt,
    })),
  };
}

const orders = [
  order(1, "Zulu", "2026-01-01T00:00:00Z", "2026-01-10T00:00:00Z", [4]),
  order(2, "Alpha", "2026-01-03T00:00:00Z", "2026-01-05T00:00:00Z", [1, 2]),
  order(3, "Bravo", "2026-01-02T00:00:00Z", "2026-01-08T00:00:00Z"),
];

assert.equal(
  productionOrderDisplayTitle({ title: "#ORD-0005 - Ana", salesOrderCode: "ORD-0005" }),
  "Ana",
  "a sales-order production lane title drops the duplicated order code and keeps the client name",
);
assert.equal(
  productionOrderDisplayTitle({ title: "#0005 - Ana", salesOrderCode: "0005" }),
  "Ana",
  "a prefixless sales order code is still stripped from the production lane title",
);
assert.equal(
  productionOrderDisplayTitle({ title: "Encomenda de peças", salesOrderCode: "" }),
  "Encomenda de peças",
  "a standalone production order keeps its full title",
);
assert.equal(
  productionOrderDisplayTitle({ title: "Encomenda renomeada", salesOrderCode: "ORD-0005" }),
  "Encomenda renomeada",
  "a custom production title without the sales order prefix is kept intact",
);

const orderTotalColumns = [
  { id: 10, name: "To-do", position: 0, isEntry: true, countsAsCancelled: false, marksFilamentsPrinted: false, completesOrder: false },
  { id: 20, name: "Cancelado (renamed)", position: 1, isEntry: false, countsAsCancelled: true, marksFilamentsPrinted: false, completesOrder: false },
  { id: 30, name: "Done", position: 2, isEntry: false, countsAsCancelled: false, marksFilamentsPrinted: true, completesOrder: true },
];
assert.deepEqual(productionColumnCapabilities(orderTotalColumns[0]), ["entry"]);
assert.deepEqual(productionColumnCapabilities(orderTotalColumns[1]), ["cancelled"]);
assert.deepEqual(productionColumnCapabilities(orderTotalColumns[2]), ["printed", "completes"]);
assert.deepEqual(productionColumnCapabilities({ id: 40, name: "Plain", position: 3, isEntry: false, countsAsCancelled: false, marksFilamentsPrinted: false, completesOrder: false }), [], "a plain stage has no capability trigger");
const orderWithAgreedPrices = order(4, "Order total", "", "", [10, 20, 30]);
assert.equal(
  getProductionOrderTotal(orderWithAgreedPrices, orderTotalColumns),
  40,
  "an order total excludes cancelled-stage tickets and sums the agreed ticket prices",
);
assert.equal(
  getProductionOrderTotal(
    order(5, "Empty order", "", ""),
    orderTotalColumns,
  ),
  0,
  "an order without tickets has a zero total",
);

assert.deepEqual(
  filterAndSortProductionOrders(orders, "", { key: "createdAt", direction: "desc" }, "en").map((item) => item.id),
  [2, 3, 1],
  "an empty name search keeps every order and sorts by creation date",
);
assert.deepEqual(
  filterAndSortProductionOrders(orders, "Al", { key: "updatedAt", direction: "desc" }, "en").map((item) => item.id),
  [1, 3, 2],
  "searches shorter than three characters keep every order",
);
assert.deepEqual(
  filterAndSortProductionOrders(orders, "aLpHa", { key: "updatedAt", direction: "desc" }, "en").map((item) => item.title),
  ["Alpha"],
  "order-name search is case-insensitive",
);
assert.deepEqual(
  filterAndSortProductionOrders(orders, "", { key: "title", direction: "asc" }, "en").map((item) => item.title),
  ["Alpha", "Bravo", "Zulu"],
  "orders can be sorted by title",
);
assert.deepEqual(
  filterAndSortProductionOrders(orders, "", { key: "ticketCount", direction: "desc" }, "en").map((item) => item.id),
  [2, 1, 3],
  "orders can be sorted by ticket count without changing the source list",
);
assert.deepEqual(orders.map((item) => item.id), [1, 2, 3]);
assert.deepEqual(filterAndSortProductionOrders([], "", { key: "createdAt", direction: "asc" }, "en"), []);
assert.deepEqual(
  filterAndSortProductionOrders(orders, "missing", { key: "createdAt", direction: "asc" }, "en"),
  [],
  "a name search with no matches shows no orders",
);
assert.deepEqual(
  filterAndSortProductionOrders(
    [order(4, "Café", "2026-01-04T00:00:00Z", "2026-01-04T00:00:00Z")],
    "cafe",
    { key: "title", direction: "asc" },
    "en",
  ).map((item) => item.title),
  ["Café"],
  "order-name search ignores accents",
);

const invalidDates = [
  order(2, "Beta", "not-a-date", "also-bad"),
  order(1, "Alpha", "not-a-date", "also-bad"),
];
assert.deepEqual(
  filterAndSortProductionOrders(invalidDates, "", { key: "createdAt", direction: "desc" }, "en").map((item) => item.id),
  [1, 2],
  "invalid dates fall back to a deterministic ID order",
);
const missingTickets = { ...order(4, "No tickets", "", ""), tickets: null };
assert.deepEqual(
  filterAndSortProductionOrders([missingTickets, order(5, "Has tickets", "", "", [1])], "", { key: "ticketCount", direction: "desc" }, "en").map((item) => item.id),
  [5, 4],
  "a missing ticket list counts as zero tickets",
);
const caseInsensitiveTitles = [
  order(1, "beta", "", ""),
  order(2, "Alpha", "", ""),
  order(3, "alpha", "", ""),
];
assert.deepEqual(
  filterAndSortProductionOrders(caseInsensitiveTitles, "", { key: "title", direction: "asc" }, "en").map((item) => item.id),
  [2, 3, 1],
  "title sorting follows the active locale without case-sensitive ordering",
);

function memoryStorage(initial: Record<string, string> = {}) {
  const entries = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => entries.get(key) ?? null,
    setItem: (key: string, value: string) => {
      entries.set(key, value);
    },
  };
}

const sortStorage = memoryStorage();
assert.deepEqual(
  readProductionOrderSort(sortStorage),
  defaultProductionOrderSort,
  "a board without a saved sort starts on the updated-newest order",
);
saveProductionOrderSort({ key: "ticketCount", direction: "asc" }, sortStorage);
assert.equal(
  sortStorage.getItem(productionOrderSortStorageKey),
  "ticketCount:asc",
  "the selected order sort is written under its own storage key",
);
assert.deepEqual(
  readProductionOrderSort(sortStorage),
  { key: "ticketCount", direction: "asc" },
  "the last selected order sort is restored on the next visit",
);
assert.deepEqual(
  readProductionOrderSort(memoryStorage({ [productionOrderSortStorageKey]: "title:sideways" })),
  defaultProductionOrderSort,
  "an unknown stored sort falls back to the default instead of breaking the board",
);
assert.deepEqual(
  readProductionOrderSort(memoryStorage({ [productionOrderSortStorageKey]: "" })),
  defaultProductionOrderSort,
  "an empty stored sort falls back to the default",
);
assert.deepEqual(
  parseProductionOrderSort("createdAt:asc"),
  { key: "createdAt", direction: "asc" },
  "every offered sort option round-trips through storage",
);
assert.deepEqual(
  readProductionOrderSort({
    getItem: () => {
      throw new Error("storage denied");
    },
  }),
  defaultProductionOrderSort,
  "unavailable storage keeps the default sort",
);
saveProductionOrderSort(
  { key: "title", direction: "desc" },
  {
    setItem: () => {
      throw new Error("storage denied");
    },
  },
);

const columns = [
  { id: 10, name: "To-do", position: 0, isEntry: true, countsAsCancelled: false, marksFilamentsPrinted: false, completesOrder: false },
  { id: 20, name: "Custom", position: 1, isEntry: false, countsAsCancelled: false, marksFilamentsPrinted: false, completesOrder: false },
  { id: 30, name: "Done", position: 2, isEntry: false, countsAsCancelled: false, marksFilamentsPrinted: true, completesOrder: true },
];
assert.deepEqual(
  reorderProductionColumns(columns, 1, -1).map((column) => column.id),
  [20, 10, 30],
  "a stage can be moved without changing its identity or completion role",
);
assert.deepEqual(reorderProductionColumns(columns, 0, -1).map((column) => column.id), [10, 20, 30]);
assert.equal(reorderProductionColumns(columns, -1, -1), columns);
assert.equal(reorderProductionColumns(columns, columns.length, 1), columns);
assert.deepEqual(reorderProductionColumns([], 0, 1), []);
assert.deepEqual(columns.map((column) => column.id), [10, 20, 30]);

assert.deepEqual(
  moveProductionColumnToIndex(columns, 0, 2).map((column) => column.id),
  [20, 30, 10],
  "a dragged stage can move down to the end without changing its identity",
);
assert.deepEqual(
  moveProductionColumnToIndex(columns, 2, 0).map((column) => column.id),
  [30, 10, 20],
  "a dragged stage can move up to the start",
);
assert.equal(
  moveProductionColumnToIndex(columns, 1, 1),
  columns,
  "dropping a stage on its own position keeps the same list",
);
assert.equal(
  moveProductionColumnToIndex(columns, -1, 0),
  columns,
  "an unknown source index keeps the same list",
);
assert.equal(
  moveProductionColumnToIndex(columns, 0, columns.length),
  columns,
  "an unknown target index keeps the same list",
);
assert.equal(
  moveProductionColumnToIndex(columns, 0, -1),
  columns,
  "a negative target index keeps the same list",
);
assert.deepEqual(
  moveProductionColumnToIndex([], 0, 1),
  [],
  "an empty stage list stays empty",
);
assert.deepEqual(columns.map((column) => column.id), [10, 20, 30]);

const almostComplete = order(4, "Finishing", "2026-01-01T00:00:00Z", "2026-01-02T00:00:00Z", [4, 1]);
const completionColumns = [
  { id: 4, name: "Done", position: 0, isEntry: false, countsAsCancelled: false, marksFilamentsPrinted: false, completesOrder: true },
];
const noCompletionColumns = [
  { id: 4, name: "Done", position: 0, isEntry: false, countsAsCancelled: false, marksFilamentsPrinted: false, completesOrder: false },
];
const twoCompletionColumns = [
  { id: 4, name: "Printed", position: 0, isEntry: false, countsAsCancelled: false, marksFilamentsPrinted: true, completesOrder: true },
  { id: 5, name: "Delivered", position: 1, isEntry: false, countsAsCancelled: false, marksFilamentsPrinted: false, completesOrder: true },
];
assert.equal(
  shouldPromptToCompleteOrderAfterMove(almostComplete, 401, 4, completionColumns),
  true,
  "moving the last ticket into a completion stage asks before recording completion",
);
assert.equal(
  shouldPromptToCompleteOrderAfterMove(almostComplete, 401, 2, completionColumns),
  false,
  "an order is not complete while a ticket remains outside every completion stage",
);
assert.equal(
  shouldPromptToCompleteOrderAfterMove(order(5, "Empty", "", ""), 501, 4, completionColumns),
  false,
  "an empty order does not become complete automatically",
);
assert.equal(
  shouldPromptToCompleteOrderAfterMove(
    order(6, "Manually completed", "", "", [4, 1], "2026-01-02T00:00:00Z"),
    601,
    4,
    completionColumns,
  ),
  false,
  "a completed order does not prompt again when a ticket enters a completion stage",
);
assert.equal(
  shouldPromptToCompleteOrderAfterMove(
    { ...order(7, "Archived", "", "", [1]), archivedAt: "2026-01-02T00:00:00Z" },
    700,
    4,
    completionColumns,
  ),
  false,
  "archived orders never prompt for completion",
);
assert.equal(
  shouldPromptToCompleteOrderAfterMove(order(8, "Foreign ticket", "", "", [1]), 999, 4, completionColumns),
  false,
  "a ticket outside the order never triggers its completion prompt",
);
assert.equal(
  shouldPromptToCompleteOrderAfterMove(order(9, "Still in progress", "", "", [1, 2]), 900, 4, completionColumns),
  false,
  "every other ticket must already be in a completion stage",
);
assert.equal(
  shouldPromptToCompleteOrderAfterMove(almostComplete, 401, 4, noCompletionColumns),
  false,
  "without a completion stage the order is completed manually",
);
assert.equal(
  shouldPromptToCompleteOrderAfterMove(order(10, "Delivered", "", "", [4, 5]), 1000, 5, twoCompletionColumns),
  true,
  "several completion stages satisfy the completion condition",
);

const workspaceText = await readFile(new URL("../../src/pages/ProductionWorkspace.tsx", import.meta.url), "utf8");
const appText = await readFile(new URL("../../src/App.tsx", import.meta.url), "utf8");
const boardText = await readFile(new URL("../../src/pages/ProductionBoard.tsx", import.meta.url), "utf8");
const laneText = await readFile(new URL("../../src/pages/ProductionLane.tsx", import.meta.url), "utf8");
const marqueeText = await readFile(new URL("../../src/components/marquee-text.tsx", import.meta.url), "utf8");
const settingsText = await readFile(new URL("../../src/pages/ProductionSettings.tsx", import.meta.url), "utf8");
const stageManagerText = await readFile(new URL("../../src/pages/ProductionStageManager.tsx", import.meta.url), "utf8");
assert.match(boardText, /LedgerService\.ListProductOptions\(\)/, "the board loads lightweight product references for the ticket picker");
assert.doesNotMatch(boardText, /LedgerService\.ListProducts\(\)/, "the board no longer loads full product summaries with filaments");
assert.match(laneText, /products: ProductOption\[\]/, "the lane picker receives only product ids and names");
assert.match(
  laneText,
  /productionOrderDisplayTitle\(order\)/,
  "the production lane shows the title without duplicating the sales order code",
);
assert.doesNotMatch(
  laneText,
  /production\.salesOrderRef/,
  "the production lane no longer repeats the sales order reference text",
);
assert.match(
  laneText,
  /#\{order\.salesOrderCode\}/,
  "the production lane keeps the sales order code badge",
);
assert.match(laneText, /getProductionOrderTotal\(order,\s*columns\)/, "each production lane derives its total from the frozen agreed prices and stages");
assert.match(laneText, /t\("production\.orderTotal"\)/, "the order total has a localized visible label");
assert.match(laneText, /brl\(orderTotal,\s*locale\)/, "the order total uses the app's currency formatter");
assert.match(
  laneText,
  /<p className="mt-2 flex items-center gap-1\.5 text-xs text-muted-foreground">\s*<ShieldPlus[\s\S]*?className="size-4 shrink-0"[\s\S]*?aria-hidden="true"[\s\S]*?\/>\s*<Tooltip>[\s\S]*?<span\s+className="min-w-0 break-words"[\s\S]*?formatTimestamp\(order\.createdAt, locale\)\}/,
  "the creation date sits beside its icon",
);
assert.match(
  laneText,
  /<p className="mt-2 flex items-center gap-1\.5 text-xs text-muted-foreground">\s*<RotateCcwClock[\s\S]*?className="size-4 shrink-0"[\s\S]*?aria-hidden="true"[\s\S]*?\/>\s*<Tooltip>[\s\S]*?<span\s+className="min-w-0 break-words"[\s\S]*?formatTimestamp\(order\.updatedAt, locale\)\}/,
  "the update date sits beside its icon",
);
assert.match(
  workspaceText,
  /<TabsTrigger value="reports"[^>]*>[\s\S]*?<\/TabsTrigger>\s*<TabsTrigger value="settings"[^>]*>\{t\("production\.columns\.tab"\)\}<\/TabsTrigger>/,
  "localized settings tab appears immediately after reports",
);
assert.match(
  workspaceText,
  /<TabsContent value="settings"[^>]*>[\s\S]*?<ProductionSettings\s*\/>[\s\S]*?<\/TabsContent>/,
  "settings tab renders its dedicated page",
);
assert.doesNotMatch(boardText, /<ProductionStageManager\b/, "stage manager is removed from the board");
assert.match(settingsText, /<ProductionStageManager\b/, "settings page renders the stage manager");
assert.doesNotMatch(stageManagerText, /<details\b|<summary\b/, "stage settings are not collapsible");
assert.match(stageManagerText, /<Card>/, "stage settings use the shared card surface");
assert.match(stageManagerText, /production\.columns\.capabilities\.entry\.description/, "settings explain the entry capability next to its control");
assert.match(stageManagerText, /independentCapabilities/, "the independent capabilities share one definition");
assert.match(stageManagerText, /production\.columns\.capabilities\.\$\{copy\}\.description/, "settings explain each independent capability next to its control");
assert.match(stageManagerText, /production\.columns\.capabilities\.entryLocked/, "settings explain how to move the entry");
assert.match(stageManagerText, /production-cap-\$\{copy\}-/, "each stage exposes capability controls");
assert.match(stageManagerText, /production-cap-entry-/, "the entry uses an exclusive control");
assert.match(settingsText, /title=\{t\("production\.columns\.title"\)\}/, "the settings page titles the stage list");
assert.match(settingsText, /ReorderProductionColumns\(ids\)/, "stage reordering persists the full list of ids");
assert.match(stageManagerText, /DndContext/, "the stage list is a drag and drop context");
assert.match(stageManagerText, /SortableContext/, "the stage list is sortable");
assert.match(stageManagerText, /useSortable\(/, "each stage row is sortable");
assert.match(stageManagerText, /KeyboardSensor/, "the stage list supports keyboard reordering");
assert.match(stageManagerText, /sortableKeyboardCoordinates/, "keyboard reordering follows the list axis");
assert.match(stageManagerText, /setActivatorNodeRef/, "the drag handle is the activation target");
assert.match(stageManagerText, /\.\.\.attributes[\s\S]*?\.\.\.listeners/, "the drag handle receives the sortable attributes and listeners");
assert.match(stageManagerText, /production\.columns\.dragHandle/, "the drag handle has localized copy");
assert.match(stageManagerText, /production\.columns\.dragInstructions/, "screen reader users get drag instructions");
assert.match(stageManagerText, /production\.columns\.saved/, "the detail panel reports the save state");
assert.match(stageManagerText, /production\.columns\.behaviorTitle/, "the detail panel groups the capability controls");
assert.match(stageManagerText, /production\.columns\.emptyDetail/, "the detail panel has an empty selection state");
assert.match(stageManagerText, /moveEarlier/, "each row offers a non-drag move alternative");
assert.match(stageManagerText, /moveLater/, "each row offers a non-drag move alternative");
assert.match(stageManagerText, /<Popover[\s\S]*?production\.columns\.newName/, "adding a stage is revealed on demand");
assert.match(stageManagerText, /production\.columns\.nameRequired/, "the detail panel explains an empty stage name");
assert.match(boardText, /Columns3Cog/, "column capabilities use the column settings icon");
assert.match(boardText, /<DndContext/, "the board is a drag and drop context");
assert.match(boardText, /<DragOverlay/, "the board renders a drag preview");
assert.match(boardText, /onDragEnd=\{handleDragEnd\}/, "drops use the existing move handler");
assert.match(laneText, /useDraggable\(/, "ticket cards are draggable");
assert.match(laneText, /useDroppable\(/, "stage cells are drop targets");
assert.doesNotMatch(laneText, /draggable=/, "native HTML drag and drop is removed");
assert.doesNotMatch(laneText, /dataTransfer/, "native HTML drag and drop is removed");
assert.doesNotMatch(laneText, /onDrop=/, "native HTML drag and drop is removed");
assert.match(boardText, /production\.columns\.capabilities\.popoverTitle/, "the capability popover has a localized title");
assert.match(boardText, /production\.columns\.capabilities\.show/, "the capability trigger has an accessible label");
assert.match(boardText, /production\.columns\.capabilities\.configure/, "the capability popover links to the stage settings");
assert.match(workspaceText, /onValueChange=\{setTab\}/, "the production workspace tabs are controlled");
assert.match(workspaceText, /onOpenSettings=\{\(\) => setTab\("settings"\)\}/, "the board can switch the workspace to settings");
assert.match(boardText, /kind: "archiveOrder"/, "archiving an order requires confirmation");
assert.match(boardText, /production\.archive\.confirmTitle/, "the archive confirmation explains the consequence");
assert.match(boardText, /production\.cancelDialog\.title/, "moving into a cancelled stage asks for an optional reason");
assert.match(boardText, /maxLength=\{500\}/, "the cancellation reason is bounded");
assert.match(laneText, /production\.cancellationReason/, "cancelled cards show their reason");
assert.match(appText, /id="main-content" className="[^"]*overflow-y-auto/, "page content remains vertically scrollable");
const tabsListClass = workspaceText.match(/<TabsList[^>]*className="([^"]*)"/)?.[1] ?? "";
assert.match(tabsListClass, /flex-wrap/, "tabs wrap instead of needing a scrollbar");
assert.match(tabsListClass, /overflow-visible/, "tabs list does not create a scroll container");
assert.match(tabsListClass, /w-fit/, "tabs list width follows its labels");
assert.doesNotMatch(tabsListClass, /(?:^|\s)(?:overflow-x-auto|w-full|mx-auto)(?:\s|$)/, "tabs do not stretch or center in the viewport");
const mainClass = appText.match(/<main id="main-content" className="([^"]*)"/)?.[1] ?? "";
assert.match(mainClass, /min-w-0/, "the main content can shrink to the available viewport width");
assert.match(mainClass, /overflow-y-auto/, "page content remains vertically scrollable");
assert.match(
  appText,
  /className=\{view\.page === "production" \? "w-full" : "mx-auto w-full max-w-7xl"\}/,
  "the production workspace uses available width while other pages stay centered",
);
assert.match(
  workspaceText,
  /<TabsContent value="board">\s*<ProductionBoard\b[\s\S]*?\/>\s*<\/TabsContent>/,
  "the Kanban is not limited by a readable-width container",
);
assert.match(
  workspaceText,
  /<TabsContent value="archive" className="mx-auto w-full max-w-7xl">\s*<ProductionArchive\s*\/>\s*<\/TabsContent>/,
  "the production archive remains centered in a readable container",
);
assert.match(
  workspaceText,
  /<TabsContent value="reports" className="mx-auto w-full max-w-7xl">\s*<ProductionReports\s*\/>\s*<\/TabsContent>/,
  "production reports remain centered in a readable container",
);
assert.match(
  workspaceText,
  /<TabsContent value="settings" className="mx-auto w-full max-w-7xl">\s*<ProductionSettings\s*\/>\s*<\/TabsContent>/,
  "production settings remain centered in a readable container",
);
assert.match(boardText, /<Page>/, "the Kanban page uses the shared page rhythm");
assert.match(boardText, /<PageHeader[\s\S]*?title=\{t\("production\.title"\)\}/, "the Kanban page uses the shared page header");
assert.match(
  boardText,
  /<Popover\s+open=\{createOpen\}\s+onOpenChange=\{setCreateOpen\}>[\s\S]*?<PopoverTrigger asChild>[\s\S]*?t\("production\.createOrder"\)[\s\S]*?<PopoverContent[\s\S]*?onOpenAutoFocus=\{[\s\S]*?orderTitleRef\.current\?\.focus\(\)/,
  "order creation starts with a button that reveals the popover name input and focuses it",
);
assert.doesNotMatch(boardText, /open=\{true\}/, "the floating name input starts closed");
assert.match(boardText, /<PopoverContent[\s\S]*?className="w-\[min\(20rem,calc\(100vw-2rem\)\)\] p-4"/, "the order-name input floats above the board content");
assert.match(boardText, /sticky left-0 top-0 z-30/, "the floating form stacks above the sticky board header");
assert.match(boardText, /type="search"[\s\S]*?placeholder=\{t\("production\.searchPlaceholder"\)\}/, "the order search uses localized search copy");
assert.match(
  boardText,
  /<ListToolbar>[\s\S]*?<FieldGroup[^>]*>[\s\S]*?id="production-order-search"[\s\S]*?<FieldGroup[^>]*>[\s\S]*?id="production-order-sort"/,
  "order search and sorting controls are grouped from the left",
);
assert.match(boardText, /className="w-full sm:max-w-xs"[\s\S]*?type="search"/, "the search control has a responsive width");
assert.match(boardText, /className="w-full sm:max-w-xs"[\s\S]*?<NativeSelect/, "the sort control reuses the shared select");
assert.match(
  boardText,
  /useState<ProductionOrderSort>\(\(\) =>\s*readProductionOrderSort\(\)/,
  "the board restores the last selected order sort",
);
assert.match(
  boardText,
  /saveProductionOrderSort\(nextSort\)/,
  "choosing an order sort stores it for the next visit",
);
assert.doesNotMatch(boardText, /production-order-filter|production-filter-option/, "the multi-select filter is removed");
assert.match(boardText, /max-w-full overflow-auto overscroll-x-contain/, "the board scrolls within its own responsive region");
assert.match(boardText, /w-max min-w-full table-fixed border-separate border-spacing-0/, "the Kanban table keeps its sticky-column geometry");
const ticketCardText = laneText.slice(laneText.indexOf("function TicketCard("));
assert.match(ticketCardText, /ArrowLeftRight/, "each ticket uses the stage-move icon");
assert.match(
  ticketCardText,
  /<DropdownMenuTrigger asChild>\s*<IconButton(?=[^>]*\bvariant="ghost")(?=[^>]*\bsize="icon-lg")[^>]*>/,
  "the stage menu trigger receives the shared touch-target styling",
);
assert.match(ticketCardText, /<DropdownMenuContent[\s\S]*?align="end"/, "the stage menu escapes the board's scroll clipping");
assert.match(ticketCardText, /<DropdownMenuItem[\s\S]*?onSelect=/, "each destination is a menu item");
assert.doesNotMatch(ticketCardText, /PopoverPrimitive/, "the hand-rolled Radix popover is replaced by the shadcn menu");
assert.match(ticketCardText, /columns\.filter\(\s*\(column\)\s*=>\s*column\.id\s*!==\s*ticket\.columnId,?\s*\)/, "the stage menu lists only destination stages");
assert.match(ticketCardText, /onMoveTicket\(\s*orderId,\s*ticket\.id,\s*column\.id\s*\)/, "choosing a destination moves the ticket");
assert.match(ticketCardText, /label=\{t\(\s*"production\.moveTicketLabel"/, "the icon-only trigger has an accessible name");
assert.doesNotMatch(ticketCardText, /production-ticket-stage-select|<select\b/, "the visible move select is removed");
assert.match(ticketCardText, /className="w-auto min-w-48 max-w-\[min\(20rem,calc\(100vw-2rem\)\)\]"/, "the portaled stage menu is responsive and uses semantic colors");
assert.match(ticketCardText, /<DropdownMenuItem[\s\S]*?className="min-h-11 whitespace-normal"/, "stage actions remain touch-friendly and readable");
assert.match(
  marqueeText,
  /overflow-hidden contain-inline-size[\s\S]*?truncate[\s\S]*?animate-marquee/,
  "long names clip and marquee on hover instead of resizing the column",
);
assert.match(
  ticketCardText,
  /<CardTitle\b[^>]*className="min-w-0"[\s\S]*?<MarqueeText text=\{ticket\.productName\} \/>/,
  "the long product name clips inside the card title instead of growing the card",
);
assert.match(
  ticketCardText,
  /<CardAction>[\s\S]*?<Badge\b[\s\S]*?aria-label=\{t\("production\.productId", \{ id: ticket\.productId \}\)\}[\s\S]*?#\{ticket\.productId\}[\s\S]*?<\/CardAction>/,
  "the product id moves to a badge on the right of the title",
);
const stylesText = await readFile(new URL("../../src/styles.css", import.meta.url), "utf8");
assert.match(
  stylesText,
  /@keyframes marquee[\s\S]*?translateX\(-50%\)/,
  "the marquee loops seamlessly without reversing",
);

console.log("Production board filtering, sorting, and completion prompts passed");
