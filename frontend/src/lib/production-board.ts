import type {
  ProductionColumn,
  ProductionOrder,
} from "../../bindings/ledger/internal/domain/models";
import { prefKeys, prefStorage, readPref, writePref } from "./prefs.ts";
import { filterByName } from "./search.ts";

export type ProductionOrderSort = {
  key: "createdAt" | "updatedAt" | "title" | "ticketCount";
  direction: "asc" | "desc";
};

export const productionOrderSortStorageKey = prefKeys.productionOrderSort;

export const defaultProductionOrderSort: ProductionOrderSort = {
  key: "updatedAt",
  direction: "desc",
};

const productionOrderSortKeys: ReadonlyArray<ProductionOrderSort["key"]> = [
  "createdAt",
  "updatedAt",
  "title",
  "ticketCount",
];

export function parseProductionOrderSort(
  value: string | null | undefined,
): ProductionOrderSort {
  const [key, direction] = (value ?? "").split(":");
  if (
    !productionOrderSortKeys.includes(key as ProductionOrderSort["key"]) ||
    (direction !== "asc" && direction !== "desc")
  ) {
    return { ...defaultProductionOrderSort };
  }
  return { key: key as ProductionOrderSort["key"], direction };
}

export function readProductionOrderSort(
  storage: Pick<Storage, "getItem"> | null = prefStorage(),
): ProductionOrderSort {
  return readPref(
    storage,
    productionOrderSortStorageKey,
    parseProductionOrderSort,
    { ...defaultProductionOrderSort },
  );
}

export function saveProductionOrderSort(
  sort: ProductionOrderSort,
  storage: Pick<Storage, "setItem"> | null = prefStorage(),
): void {
  writePref(
    storage,
    productionOrderSortStorageKey,
    `${sort.key}:${sort.direction}`,
  );
}

export function reorderProductionColumns<T>(columns: T[], index: number, offset: -1 | 1): T[] {
  const target = index + offset;
  if (index < 0 || target < 0 || index >= columns.length || target >= columns.length) return columns;

  const reordered = [...columns];
  [reordered[index], reordered[target]] = [reordered[target], reordered[index]];
  return reordered;
}

export function filterAndSortProductionOrders(
  orders: ProductionOrder[],
  search: string,
  sort: ProductionOrderSort,
  locale: string,
): ProductionOrder[] {
  const filteredOrders = filterByName(orders, search, (order) => order.title);
  const direction = sort.direction === "asc" ? 1 : -1;
  const collator = new Intl.Collator(locale, { numeric: true, sensitivity: "base" });

  return [...filteredOrders].sort((a, b) => {
    const comparison =
      sort.key === "title"
        ? collator.compare(a.title, b.title)
        : sort.key === "ticketCount"
          ? (a.tickets?.length ?? 0) - (b.tickets?.length ?? 0)
          : Date.parse(a[sort.key]) - Date.parse(b[sort.key]);
    return direction * comparison || a.id - b.id;
  });
}

export function countQuoteTickets(
  order: ProductionOrder,
  quoteId: number,
): number {
  return (order.tickets ?? []).filter((ticket) => ticket.quoteId === quoteId)
    .length;
}

export function quoteCountFor(
  order: ProductionOrder,
  quoteId: number,
  overrides: Record<number, number>,
): number {
  return overrides[order.id] ?? countQuoteTickets(order, quoteId);
}

export type ProductionColumnCapability =
  | "entry"
  | "cancelled"
  | "printed"
  | "completes";

export function productionColumnCapabilities(
  column: ProductionColumn,
): ProductionColumnCapability[] {
  const capabilities: ProductionColumnCapability[] = [];
  if (column.isEntry) capabilities.push("entry");
  if (column.countsAsCancelled) capabilities.push("cancelled");
  if (column.marksFilamentsPrinted) capabilities.push("printed");
  if (column.completesOrder) capabilities.push("completes");
  return capabilities;
}

export const capabilityBadgeKeys: Record<ProductionColumnCapability, string> = {
  entry: "production.columns.badges.entry",
  cancelled: "production.columns.badges.cancelled",
  printed: "production.columns.badges.printed",
  completes: "production.columns.badges.completes",
};

export function moveProductionColumnToIndex<T>(
  columns: T[],
  from: number,
  to: number,
): T[] {
  if (
    from === to ||
    from < 0 ||
    to < 0 ||
    from >= columns.length ||
    to >= columns.length
  ) {
    return columns;
  }

  const moved = [...columns];
  const [item] = moved.splice(from, 1);
  moved.splice(to, 0, item);
  return moved;
}

export function getProductionOrderTotal(
  order: ProductionOrder,
  columns: ProductionColumn[],
): number {
  const cancelledColumnIds = new Set(
    columns
      .filter((column) => column.countsAsCancelled)
      .map((column) => column.id),
  );
  return (order.tickets ?? []).reduce(
    (total, ticket) =>
      cancelledColumnIds.has(ticket.columnId) ? total : total + ticket.agreedPrice,
    0,
  );
}

export function shouldPromptToCompleteOrderAfterMove(
  order: ProductionOrder,
  ticketId: number,
  destinationColumnId: number,
  columns: ProductionColumn[],
): boolean {
  const completionColumnIds = new Set(
    columns
      .filter((column) => column.completesOrder)
      .map((column) => column.id),
  );
  const tickets = order.tickets ?? [];
  return (
    completionColumnIds.size > 0 &&
    !order.archivedAt &&
    !order.completedAt &&
    tickets.length > 0 &&
    tickets.some((ticket) => ticket.id === ticketId) &&
    tickets.every((ticket) =>
      completionColumnIds.has(
        ticket.id === ticketId ? destinationColumnId : ticket.columnId,
      ),
    )
  );
}
