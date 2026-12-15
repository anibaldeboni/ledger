import type {
  ProductionFilamentUsage,
  ProductionOrderReport,
  ProductionReport,
  ProductionTicketReport,
} from "../../bindings/ledger/internal/domain/models";
import { localDate } from "./production-report.ts";
import { materialCostCents, type BasisPoints, type Cents } from "./money.ts";

export type ProductionReportSummary = {
  completedOrderCount: number;
  producedItemCount: number;
  cancelledOrderCount: number;
  totalRevenue: Cents;
  averageOrderTicket: Cents;
  totalPrintHours: number;
  materialCost: Cents;
  grossMargin: Cents;
  grossMarginPercent: BasisPoints | null;
  revenuePerPrintHour: Cents | null;
  averageLeadTimeSeconds: number;
  medianLeadTimeSeconds: number;
  cancellationRate: number | null;
};

export type ReportFilamentSummary = {
  filamentId: number;
  name: string;
  weightG: number;
  printTimeHours: number;
  materialCost: Cents;
};

export type ReportStageSummary = {
  columnId: number;
  columnName: string;
  position: number;
  totalSeconds: number;
  averageSeconds: number;
};

export type ReportProductSummary = {
  productId: number;
  productName: string;
  ticketCount: number;
  revenue: Cents;
};

export type ReportItemBucket = {
  key: string;
  label: string;
  itemCount: number;
};

export type ItemDistributionGranularity = "day" | "week";

type ProducedTicket = {
  order: ProductionOrderReport;
  ticket: ProductionTicketReport;
};

// Produced items are tickets of completed orders that are not in the cancelled stage.
export function producedTickets(report: ProductionReport): ProducedTicket[] {
  const produced: ProducedTicket[] = [];
  for (const order of report.orders ?? []) {
    for (const ticket of order.tickets ?? []) {
      if (!ticket.cancelled) produced.push({ order, ticket });
    }
  }
  return produced;
}

export function summarizeProductionReport(report: ProductionReport): ProductionReportSummary {
  const orders = report.orders ?? [];
  const items = producedTickets(report);
  const totalRevenue = items.reduce((total, { ticket }) => total + (ticket.agreedPrice ?? 0), 0);
  const totalPrintHours = items.reduce((total, { ticket }) => total + (ticket.estimatedPrintHours ?? 0), 0);
  const materialCost = items.reduce((total, { ticket }) => total + materialCostOf(ticket.filaments), 0);
  const durations = orders.map((order) => order.orderDurationSeconds).sort((a, b) => a - b);
  const cancelledOrderCount = report.cancelledOrderCount;
  const totalOrders = orders.length + cancelledOrderCount;

  return {
    completedOrderCount: orders.length,
    producedItemCount: items.length,
    cancelledOrderCount,
    totalRevenue,
    averageOrderTicket: orders.length > 0 ? Math.round(totalRevenue / orders.length) : 0,
    totalPrintHours,
    materialCost,
    grossMargin: totalRevenue - materialCost,
    grossMarginPercent: totalRevenue > 0
      ? Math.round(((totalRevenue - materialCost) * 10000) / totalRevenue)
      : null,
    revenuePerPrintHour: totalPrintHours > 0 ? Math.round(totalRevenue / totalPrintHours) : null,
    averageLeadTimeSeconds: durations.length > 0 ? durations.reduce((total, value) => total + value, 0) / durations.length : 0,
    medianLeadTimeSeconds: median(durations),
    cancellationRate: totalOrders > 0 ? cancelledOrderCount / totalOrders : null,
  };
}

export function summarizeReportFilaments(report: ProductionReport): ReportFilamentSummary[] {
  const positions = new Map<number, number>();
  const filaments: ReportFilamentSummary[] = [];
  for (const { ticket } of producedTickets(report)) {
    for (const filament of ticket.filaments ?? []) {
      const cost = materialCostOf([filament]);
      const position = positions.get(filament.filamentId);
      if (position === undefined) {
        positions.set(filament.filamentId, filaments.length);
        filaments.push({
          filamentId: filament.filamentId,
          name: filament.name,
          weightG: filament.weightG,
          printTimeHours: filament.printTimeHours,
          materialCost: cost,
        });
      } else {
        filaments[position].weightG += filament.weightG;
        filaments[position].printTimeHours += filament.printTimeHours;
        filaments[position].materialCost += cost;
      }
    }
  }
  return filaments.sort(
    (a, b) => b.weightG - a.weightG || a.name.localeCompare(b.name) || a.filamentId - b.filamentId,
  );
}

export function summarizeReportStages(report: ProductionReport): ReportStageSummary[] {
  const items = producedTickets(report);
  const positions = new Map<number, number>();
  const stages: ReportStageSummary[] = [];
  for (const { ticket } of items) {
    for (const stage of ticket.stageDurations ?? []) {
      const position = positions.get(stage.columnId);
      if (position === undefined) {
        positions.set(stage.columnId, stages.length);
        stages.push({
          columnId: stage.columnId,
          columnName: stage.columnName,
          position: stage.position,
          totalSeconds: stage.durationSeconds,
          averageSeconds: 0,
        });
      } else {
        stages[position].totalSeconds += stage.durationSeconds;
      }
    }
  }
  for (const stage of stages) {
    stage.averageSeconds = items.length > 0 ? stage.totalSeconds / items.length : 0;
  }
  return stages.sort((a, b) => a.position - b.position || a.columnId - b.columnId);
}

export function summarizeReportProducts(report: ProductionReport, limit = 5): ReportProductSummary[] {
  const positions = new Map<number, number>();
  const products: ReportProductSummary[] = [];
  for (const { ticket } of producedTickets(report)) {
    const position = positions.get(ticket.productId);
    if (position === undefined) {
      positions.set(ticket.productId, products.length);
      products.push({ productId: ticket.productId, productName: ticket.productName, ticketCount: 1, revenue: ticket.agreedPrice ?? 0 });
    } else {
      products[position].ticketCount += 1;
      products[position].revenue += ticket.agreedPrice ?? 0;
    }
  }
  return products
    .sort(
      (a, b) =>
        b.ticketCount - a.ticketCount ||
        b.revenue - a.revenue ||
        a.productName.localeCompare(b.productName) ||
        a.productId - b.productId,
    )
    .slice(0, limit);
}

export function buildItemDistribution(
  report: ProductionReport,
  startDate: string,
  endDate: string,
  granularity: ItemDistributionGranularity,
  locale: string,
): ReportItemBucket[] {
  const start = localDate(startDate);
  const end = localDate(endDate);
  if (!start || !end || end < start) return [];

  const counts = new Map<string, number>();
  for (const { order } of producedTickets(report)) {
    const completed = new Date(order.completedAt);
    if (Number.isNaN(completed.getTime())) continue;
    const bucket = granularity === "week" ? startOfWeek(completed) : completed;
    const key = localDateKey(bucket);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }

  const buckets: ReportItemBucket[] = [];
  const cursor = granularity === "week" ? startOfWeek(start) : start;
  const last = granularity === "week" ? startOfWeek(end) : end;
  while (cursor <= last) {
    const key = localDateKey(cursor);
    buckets.push({ key, label: bucketLabel(cursor, locale), itemCount: counts.get(key) ?? 0 });
    cursor.setDate(cursor.getDate() + (granularity === "week" ? 7 : 1));
  }
  return buckets;
}

function materialCostOf(filaments: ProductionFilamentUsage[] | null | undefined): Cents {
  return (filaments ?? []).reduce(
    (total, filament) => total + materialCostCents(filament.pricePerKg ?? 0, filament.weightG),
    0,
  );
}

function median(sortedValues: number[]): number {
  if (sortedValues.length === 0) return 0;
  const middle = Math.floor(sortedValues.length / 2);
  return sortedValues.length % 2 === 1
    ? sortedValues[middle]
    : (sortedValues[middle - 1] + sortedValues[middle]) / 2;
}

function startOfWeek(date: Date): Date {
  const start = new Date(date);
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  return start;
}

function localDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function bucketLabel(date: Date, locale: string): string {
  return new Intl.DateTimeFormat(locale, { day: "2-digit", month: "2-digit" }).format(date);
}
