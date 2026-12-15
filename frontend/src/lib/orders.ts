import type {
  Order,
  OrderFixedCost,
  OrderItem,
  OrderItemFixedCost,
  ProductFixedCost,
  ProductionColumn,
  ProductionOrder,
  ProductionTicket,
  SalesChannel,
} from "../../bindings/ledger/internal/domain/models";
import { applyBasisPoints, type BasisPoints, type Cents } from "./money.ts";
import { normalizeDigits } from "./clients.ts";

export const orderStatuses = ["draft", "confirmed", "completed", "canceled"] as const;
export type OrderStatusValue = (typeof orderStatuses)[number];

export function asOrderStatus(status: string): OrderStatusValue {
  return orderStatuses.includes(status as OrderStatusValue)
    ? (status as OrderStatusValue)
    : "draft";
}

export function isMarketplaceChannel(channel: SalesChannel | null | undefined): boolean {
  return channel?.channelType === "MARKETPLACE";
}

export function isDirectChannel(channel: SalesChannel | null | undefined): boolean {
  return channel?.channelType === "DIRECT";
}

export type ParsedSalesChannel = {
  salesChannelType: "DIRECT" | "MARKETPLACE";
  marketplaceId: number;
};

export function salesChannelValue(
  type: string | undefined,
  marketplaceId: number,
): string {
  if (type === "MARKETPLACE" && marketplaceId > 0) return `MARKETPLACE:${marketplaceId}`;
  return "DIRECT";
}

export function parseSalesChannelValue(value: string): ParsedSalesChannel {
  if (value.startsWith("MARKETPLACE:")) {
    const marketplaceId = Number.parseInt(value.slice("MARKETPLACE:".length), 10);
    if (Number.isSafeInteger(marketplaceId) && marketplaceId > 0) {
      return { salesChannelType: "MARKETPLACE", marketplaceId };
    }
  }
  return { salesChannelType: "DIRECT", marketplaceId: 0 };
}

/** Parses a quantity field as a positive integer (0 when invalid). */
export function parseQuantity(raw: string): number {
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return 0;
  const value = Number.parseInt(trimmed, 10);
  return Number.isSafeInteger(value) ? value : 0;
}

export function itemsSubtotal(
  items: Array<Pick<OrderItem, "unitPrice" | "quantity">>,
): Cents {
  let total = 0;
  for (const item of items) {
    if (!Number.isFinite(item.unitPrice) || !Number.isFinite(item.quantity)) continue;
    if (item.unitPrice <= 0 || item.quantity <= 0) continue;
    total += Math.round(item.unitPrice) * Math.round(item.quantity);
  }
  return total;
}

export type FixedCostCategoryOption = { id: number; name: string };

/**
 * Product fixed costs whose category was added to the order. Costs with the
 * same category are summed and default to removed (kept: false) unless listed
 * in keptCategoryIds.
 */
export function matchingItemFixedCosts(
  productFixedCosts: ProductFixedCost[] | null | undefined,
  orderFixedCosts: Array<Pick<OrderFixedCost, "categoryId">>,
  categories: FixedCostCategoryOption[],
  keptCategoryIds: number[],
): OrderItemFixedCost[] {
  const orderCategoryIds = new Set(
    orderFixedCosts.map((cost) => cost.categoryId).filter((id) => id > 0),
  );
  if (orderCategoryIds.size === 0) return [];
  const byCategory = new Map<number, Cents>();
  for (const fixedCost of productFixedCosts ?? []) {
    if (!orderCategoryIds.has(fixedCost.categoryId)) continue;
    if (!Number.isFinite(fixedCost.value) || fixedCost.value <= 0) continue;
    byCategory.set(
      fixedCost.categoryId,
      (byCategory.get(fixedCost.categoryId) ?? 0) + Math.round(fixedCost.value),
    );
  }
  const kept = new Set(keptCategoryIds);
  const names = new Map(categories.map((category) => [category.id, category.name]));
  return [...byCategory.entries()].map(([categoryId, value]) => ({
    categoryId,
    categoryName: names.get(categoryId) ?? `#${categoryId}`,
    value,
    kept: kept.has(categoryId),
  }));
}

/** Sum of fixed costs removed from an item's individual unit price. */
export function fixedCostDeduction(
  fixedCosts: Array<Pick<OrderItemFixedCost, "value" | "kept">>,
): Cents {
  let total = 0;
  for (const fixedCost of fixedCosts) {
    if (fixedCost.kept || !Number.isFinite(fixedCost.value) || fixedCost.value <= 0) continue;
    total += Math.round(fixedCost.value);
  }
  return total;
}

/** Effective unit price after subtracting removed fixed costs, never negative. */
export function effectiveItemUnitPrice(
  baseUnitPrice: Cents,
  fixedCosts: Array<Pick<OrderItemFixedCost, "value" | "kept">>,
): Cents {
  const base = Number.isFinite(baseUnitPrice) ? Math.round(baseUnitPrice) : 0;
  return Math.max(0, base - fixedCostDeduction(fixedCosts));
}

/** Sum of the fixed costs charged once on the order. */
export function orderFixedCostsTotal(
  fixedCosts: Array<Pick<OrderFixedCost, "value">>,
): Cents {
  let total = 0;
  for (const fixedCost of fixedCosts) {
    if (!Number.isFinite(fixedCost.value) || fixedCost.value <= 0) continue;
    total += Math.round(fixedCost.value);
  }
  return total;
}

export function discountAmountFromPercent(
  subtotal: Cents,
  percent: BasisPoints,
): Cents {
  if (subtotal <= 0 || percent <= 0) return 0;
  return applyBasisPoints(subtotal, percent);
}

export function discountPercentFromAmount(
  subtotal: Cents,
  amount: Cents,
): BasisPoints {
  if (subtotal <= 0 || amount <= 0) return 0;
  const bp = Math.round((amount * 10000) / subtotal);
  return Math.min(Math.max(bp, 0), 10000);
}

export function effectiveDiscountAmount(
  subtotal: Cents,
  mode: "amount" | "percent",
  amount: Cents,
  percent: BasisPoints,
): Cents {
  return mode === "percent" ? discountAmountFromPercent(subtotal, percent) : amount;
}

/** Net margin in basis points derived from net profit and the customer total. */
export function netMarginBasisPoints(
  netProfit: Cents,
  totalPaidByCustomer: Cents,
): BasisPoints | null {
  if (totalPaidByCustomer <= 0) return null;
  return Math.round((netProfit * 10000) / totalPaidByCustomer);
}

/** Payment method fees derived from the frozen snapshots and fee base. */
export function paymentMethodFees(
  feeBase: Cents,
  fixedFee: Cents,
  gatewayRate: BasisPoints,
  anticipationFee: Cents,
): Cents {
  const gateway = feeBase > 0 ? applyBasisPoints(feeBase, gatewayRate) : 0;
  return Math.max(fixedFee, 0) + gateway + Math.max(anticipationFee, 0);
}

/** Channel fees without the payment method fees and shipping subsidy. */
export function channelFeesExcludingSubsidy(
  totalFeesAmount: Cents,
  sellerShippingSubsidy: Cents,
  paymentFees = 0,
): Cents {
  return Math.max(totalFeesAmount - sellerShippingSubsidy - paymentFees, 0);
}

export function localISODate(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function orderListDate(order: Pick<Order, "orderDate" | "createdAt">): string {
  return order.orderDate || order.createdAt || "";
}

export function formatOrderDate(value: string, locale = "pt-BR"): string {
  if (!value) return "";
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (dateOnly) {
    const date = new Date(
      Number(dateOnly[1]),
      Number(dateOnly[2]) - 1,
      Number(dateOnly[3]),
    );
    if (!Number.isNaN(date.getTime())) {
      return date.toLocaleDateString(locale, { dateStyle: "short" });
    }
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleDateString(locale, { dateStyle: "short" });
}

function normalizeText(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

export type OrderListFilters = {
  query?: string;
  status?: string;
  from?: string;
  to?: string;
};

/** Filters products by name (accent/case-insensitive), with an optional list cap. */
export function filterOrderProducts<T extends { name: string }>(
  products: T[],
  query: string,
  limit = 0,
): T[] {
  const needle = normalizeText(query.trim());
  const matches = needle
    ? products.filter((product) => normalizeText(product.name).includes(needle))
    : products;
  return limit > 0 ? matches.slice(0, limit) : matches;
}

/** Filters commercial orders by code/client/CPF/phone, status and date period. */
export function filterOrders(orders: Order[], filters: OrderListFilters): Order[] {
  const query = normalizeText((filters.query ?? "").trim());
  const digits = normalizeDigits(filters.query ?? "");
  const status = filters.status ?? "all";
  const from = (filters.from ?? "").trim();
  const to = (filters.to ?? "").trim();

  return orders.filter((order) => {
    if (status !== "all" && order.status !== status) return false;
    if (query || digits) {
      const matchesText =
        (query &&
          (normalizeText(order.code).includes(query) ||
            normalizeText(order.clientName).includes(query))) ||
        (digits &&
          (order.clientDocument.includes(digits) || order.clientPhone.includes(digits)));
      if (!matchesText) return false;
    }
    if (from || to) {
      const date = orderListDate(order).slice(0, 10);
      if (!date) return false;
      if (from && date < from) return false;
      if (to && date > to) return false;
    }
    return true;
  });
}

export function cancellableStages(columns: ProductionColumn[]): ProductionColumn[] {
  return columns.filter((column) => column.countsAsCancelled);
}

/**
 * Finds tickets of the linked production lane that are neither in a cancelled
 * stage nor in a completion stage, i.e. unfinished work for cancellation.
 */
export function unfinishedTicketsForSalesOrder(
  salesOrderId: number,
  productionOrders: ProductionOrder[],
  columns: ProductionColumn[],
): ProductionTicket[] {
  if (salesOrderId <= 0) return [];
  const lane = productionOrders.find(
    (order) => order.salesOrderId === salesOrderId && !order.archivedAt,
  );
  if (!lane) return [];
  const tickets = lane.tickets ?? [];
  const byColumn = new Map(columns.map((column) => [column.id, column]));
  return tickets.filter((ticket) => {
    const column = byColumn.get(ticket.columnId);
    if (!column) return true;
    return !column.countsAsCancelled && !column.completesOrder;
  });
}


