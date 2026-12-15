import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { ProductionReport } from "../../bindings/ledger/internal/domain/models.ts";
import {
  buildProductionReportCsv,
  buildProductionReportRange,
  type ProductionReportCsvLabels,
} from "../../src/lib/production-report.ts";
import {
  buildItemDistribution,
  summarizeProductionReport,
  summarizeReportFilaments,
  summarizeReportProducts,
  summarizeReportStages,
} from "../../src/lib/production-report-summary.ts";

const labels: ProductionReportCsvLabels = {
  headers: {
    recordType: "Record type",
    periodStart: "Period start",
    periodEnd: "Period end",
    cancelledOrderCount: "Cancelled orders",
    orderId: "Order ID",
    orderTitle: "Order title",
    orderCreatedAt: "Created at",
    orderCompletedAt: "Completed at",
    orderDurationSeconds: "Order duration (seconds)",
    orderEstimatedPrintHours: "Order estimated print hours",
    ticketId: "Ticket ID",
    productId: "Product ID",
    productName: "Product name",
    ticketEstimatedPrintHours: "Ticket estimated print hours",
    stageId: "Stage ID",
    stageName: "Stage name",
    stageDurationSeconds: "Stage duration (seconds)",
    orderEstimatedFilaments: "Order estimated filament usage",
    ticketEstimatedFilaments: "Ticket estimated filament usage",
    ticketAgreedPrice: "Ticket agreed price",
    ticketCancelled: "Ticket cancelled",
    ticketCancellationNote: "Cancellation reason",
  },
  rows: { summary: "Summary", order: "Order", ticket: "Ticket", stage: "Stage" },
};

const report: ProductionReport = {
  startAt: "2026-04-30T07:00:00Z",
  endAt: "2026-05-02T07:00:00Z",
  cancelledOrderCount: 2,
  orders: [
    {
      orderId: 7,
      title: 'Pedido, "A"',
      createdAt: "2026-04-20T10:00:00Z",
      completedAt: "2026-04-30T12:00:00Z",
      orderDurationSeconds: 90061,
      estimatedPrintHours: 2.25,
      filaments: [{ filamentId: 1, name: 'PLA "White"', printTimeHours: 2.25, weightG: 50.5, pricePerKg: 80000 }],
      tickets: [
        {
          ticketId: 70,
          productId: 700,
          productName: 'Bracket, "A"',
          columnId: 4,
          agreedPrice: 12000,
          cancelled: false,
          cancellationNote: "",
          estimatedPrintHours: 2.25,
          filaments: [{ filamentId: 1, name: 'PLA "White"', printTimeHours: 2.25, weightG: 50.5, pricePerKg: 80000 }],
          stageDurations: [
            { columnId: 1, columnName: "To-do", position: 0, durationSeconds: 3600 },
            { columnId: 4, columnName: "Completed", position: 3, durationSeconds: 7200 },
          ],
        },
      ],
    },
    {
      orderId: 8,
      title: "=1+1",
      createdAt: "2026-04-30T08:00:00Z",
      completedAt: "2026-04-30T08:00:15Z",
      orderDurationSeconds: 15,
      estimatedPrintHours: 0,
      filaments: [],
      tickets: [],
    },
  ],
};

const sameDay = buildProductionReportRange("2026-12-31", "2026-12-31");
assert.ok(sameDay, "a one-day report range is valid");
assert.equal(sameDay.startAt, new Date(2026, 11, 31).toISOString());
assert.equal(sameDay.endAt, new Date(2027, 0, 1).toISOString(), "the selected end date is included through local midnight next day");
assert.equal(buildProductionReportRange("2026-05-02", "2026-05-01"), null, "end date before start date is invalid");
assert.equal(buildProductionReportRange("", "2026-05-01"), null, "missing start date is invalid");
assert.equal(buildProductionReportRange("2026-02-30", "2026-03-01"), null, "impossible calendar dates are invalid");

const csv = buildProductionReportCsv(report, "2026-04-30", "2026-05-01", labels);
assert.ok(csv.startsWith("\uFEFF"), "CSV is UTF-8 BOM-prefixed for spreadsheet compatibility");
const rows = csv.slice(1).split("\r\n");
assert.equal(rows.length, 5, "CSV contains one header, one summary, two stage rows, and an empty-ticket order row");
assert.ok(rows[1].startsWith("Summary,2026-04-30,2026-05-01,2,"), "summary includes inclusive dates and cancelled-order count");
assert.ok(csv.includes('"Pedido, ""A"""'), "CSV escapes products and commas in order titles");
assert.ok(csv.includes('"Bracket, ""A"""'), "CSV escapes products and commas in product names");
assert.ok(csv.includes('"PLA ""White"": 50.5 g (2.25 h)"'), "CSV marks per-ticket filament values as estimates");
assert.ok(csv.includes("Order estimated filament usage"), "CSV includes order-level filament estimates");
assert.ok(csv.includes("Ticket estimated filament usage"), "CSV includes per-ticket filament estimates");
assert.ok(csv.includes("Completed"), "CSV includes stage-duration rows");
assert.ok(csv.includes("90061"), "CSV includes order duration in seconds");
assert.ok(csv.includes("2.25"), "CSV includes estimated print hours");
const emptyOrder = report.orders?.[1];
assert.ok(emptyOrder);
for (const formula of ["=1+1", "+1+1", "-1+1", "@SUM(1,1)", " \t=1+1", "\x01=1+1", "\x1b=1+1", "\x7f=1+1", "\x01\x02 \t=1+1"]) {
  const formulaReport = { ...report, orders: [{ ...emptyOrder, title: formula }] };
  const formulaCsv = buildProductionReportCsv(formulaReport, "2026-04-30", "2026-05-01", labels);
  assert.ok(formulaCsv.includes(`'${formula}`), `CSV text cells must neutralize spreadsheet formula prefix ${formula}`);
}
const multilineReport = { ...report, orders: [{ ...emptyOrder, title: 'Name, "productd"\ncontinued' }] };
const multilineCsv = buildProductionReportCsv(multilineReport, "2026-04-30", "2026-05-01", labels);
assert.ok(multilineCsv.includes('"Name, ""productd""\ncontinued"'), "CSV preserves line breaks and escapes products in one field");
assert.ok(rows[0].includes("Ticket agreed price"), "CSV header includes the ticket agreed price");
assert.ok(rows[0].includes("Ticket cancelled"), "CSV header includes the ticket cancelled flag");
assert.ok(rows[0].includes("Cancellation reason"), "CSV header includes the cancellation reason");
assert.ok(csv.includes(",120.00,false"), "CSV includes the ticket agreed price and cancelled flag as raw data");

function isoAt(year: number, monthIndex: number, day: number, hour = 12): string {
  return new Date(year, monthIndex, day, hour, 0, 0).toISOString();
}

const summaryReport: ProductionReport = {
  startAt: isoAt(2026, 4, 4),
  endAt: isoAt(2026, 4, 7),
  cancelledOrderCount: 1,
  orders: [
    {
      orderId: 1,
      title: "Pedido A",
      createdAt: isoAt(2026, 4, 2),
      completedAt: isoAt(2026, 4, 4),
      orderDurationSeconds: 172800,
      estimatedPrintHours: 5,
      filaments: [],
      tickets: [
        {
          ticketId: 11,
          productId: 101,
          productName: "Suporte A",
          columnId: 4,
          agreedPrice: 10000,
          cancelled: false,
          cancellationNote: "",
          estimatedPrintHours: 2,
          filaments: [{ filamentId: 1, name: "PLA", printTimeHours: 2, weightG: 100, pricePerKg: 100000 }],
          stageDurations: [
            { columnId: 1, columnName: "To-do", position: 0, durationSeconds: 3600 },
            { columnId: 4, columnName: "Concluído", position: 3, durationSeconds: 7200 },
          ],
        },
        {
          ticketId: 12,
          productId: 101,
          productName: "Suporte A",
          columnId: 5,
          agreedPrice: 5000,
          cancelled: true,
          cancellationNote: "material úmido",
          estimatedPrintHours: 3,
          filaments: [{ filamentId: 1, name: "PLA", printTimeHours: 3, weightG: 50, pricePerKg: 100000 }],
          stageDurations: [],
        },
      ],
    },
    {
      orderId: 2,
      title: "Pedido B",
      createdAt: isoAt(2026, 4, 2),
      completedAt: isoAt(2026, 4, 6),
      orderDurationSeconds: 345600,
      estimatedPrintHours: 4,
      filaments: [],
      tickets: [
        {
          ticketId: 21,
          productId: 102,
          productName: "Suporte B",
          columnId: 4,
          agreedPrice: 30000,
          cancelled: false,
          cancellationNote: "",
          estimatedPrintHours: 4,
          filaments: [{ filamentId: 2, name: "PETG", printTimeHours: 4, weightG: 200, pricePerKg: 50000 }],
          stageDurations: [{ columnId: 1, columnName: "To-do", position: 0, durationSeconds: 1800 }],
        },
      ],
    },
  ],
};

const cancellationCsv = buildProductionReportCsv(summaryReport, "2026-05-04", "2026-05-06", labels);
assert.ok(cancellationCsv.includes("material úmido"), "CSV includes the cancellation reason of a cancelled ticket");
const firstOrder = report.orders?.[0];
assert.ok(firstOrder?.tickets?.[0]);
const formulaNoteReport: ProductionReport = {
  ...report,
  orders: [
    {
      ...firstOrder,
      tickets: [{ ...firstOrder.tickets[0], cancelled: true, cancellationNote: "=1+1" }],
    },
  ],
};
const formulaNoteCsv = buildProductionReportCsv(formulaNoteReport, "2026-04-30", "2026-05-01", labels);
assert.ok(formulaNoteCsv.includes("'=1+1"), "CSV neutralizes spreadsheet formulas in the cancellation reason");

const summary = summarizeProductionReport(summaryReport);
assert.equal(summary.completedOrderCount, 2, "summary counts completed orders");
assert.equal(summary.producedItemCount, 2, "summary counts produced items and skips cancelled tickets");
assert.equal(summary.cancelledOrderCount, 1, "summary keeps the cancelled-order count");
assert.equal(summary.totalRevenue, 40000, "summary sums agreed prices of produced tickets");
assert.equal(summary.averageOrderTicket, 20000, "average ticket divides revenue by completed orders");
assert.equal(summary.totalPrintHours, 6, "summary sums estimated print hours of produced tickets");
assert.equal(summary.materialCost, 20000, "material cost uses grams and the current price per kg");
assert.equal(summary.grossMargin, 20000, "gross margin is revenue minus material cost");
assert.equal(summary.grossMarginPercent, 5000, "gross margin percent divides margin by revenue");
assert.equal(summary.revenuePerPrintHour, Math.round(40000 / 6), "revenue per print hour divides revenue by produced hours");
assert.equal(summary.averageLeadTimeSeconds, 259200, "average lead time averages order durations");
assert.equal(summary.medianLeadTimeSeconds, 259200, "median lead time averages the two middle durations");
assert.equal(summary.cancellationRate, 1 / 3, "cancellation rate divides cancelled by completed plus cancelled");

const filaments = summarizeReportFilaments(summaryReport);
assert.deepEqual(filaments.map((filament) => filament.filamentId), [2, 1], "filaments are sorted by summarized weight");
assert.equal(filaments[0].weightG, 200);
assert.equal(filaments[0].materialCost, 10000);
assert.equal(filaments[1].weightG, 100, "cancelled-ticket filament usage is excluded");
assert.equal(filaments[1].materialCost, 10000);

const stages = summarizeReportStages(summaryReport);
assert.equal(stages[0].columnId, 1);
assert.equal(stages[0].totalSeconds, 5400, "stage durations are summed across produced tickets");
assert.equal(stages[0].averageSeconds, 2700, "stage average divides by produced items");
assert.equal(stages[1].columnId, 4);
assert.equal(stages[1].totalSeconds, 7200);
assert.equal(stages[1].averageSeconds, 3600);

const products = summarizeReportProducts(summaryReport, 5);
assert.deepEqual(products.map((product) => product.productId), [102, 101], "products are ranked by count then revenue");
assert.equal(products[0].ticketCount, 1);
assert.equal(products[0].revenue, 30000);
assert.equal(summarizeReportProducts(summaryReport, 1).length, 1, "product ranking honors the limit");

const dailyBuckets = buildItemDistribution(summaryReport, "2026-05-04", "2026-05-06", "day", "pt-BR");
assert.deepEqual(dailyBuckets.map((bucket) => bucket.itemCount), [1, 0, 1], "daily distribution fills empty days");
assert.equal(dailyBuckets[0].key, "2026-05-04");
assert.equal(dailyBuckets[0].label, "04/05");
const weeklyBuckets = buildItemDistribution(summaryReport, "2026-05-04", "2026-05-06", "week", "pt-BR");
assert.equal(weeklyBuckets.length, 1, "one week bucket covers a single-week range");
assert.equal(weeklyBuckets[0].itemCount, 2);
const weeklyRange = buildItemDistribution(summaryReport, "2026-05-04", "2026-05-12", "week", "pt-BR");
assert.deepEqual(weeklyRange.map((bucket) => bucket.key), ["2026-05-04", "2026-05-11"]);
assert.deepEqual(weeklyRange.map((bucket) => bucket.itemCount), [2, 0]);

const emptySummary = summarizeProductionReport({ startAt: "", endAt: "", cancelledOrderCount: 0, orders: [] });
assert.equal(emptySummary.completedOrderCount, 0);
assert.equal(emptySummary.averageOrderTicket, 0);
assert.equal(emptySummary.grossMarginPercent, null, "margin percent is unknown without revenue");
assert.equal(emptySummary.revenuePerPrintHour, null, "revenue per hour is unknown without print hours");
assert.equal(emptySummary.cancellationRate, null, "cancellation rate is unknown without orders");
assert.deepEqual(summarizeReportFilaments({ startAt: "", endAt: "", cancelledOrderCount: 0, orders: [] }), []);
assert.equal(buildItemDistribution({ startAt: "", endAt: "", cancelledOrderCount: 0, orders: [] }, "2026-05-04", "2026-05-04", "day", "pt-BR").length, 1);

const locales = ["pt-BR", "en", "es"] as const;
const catalogs = Object.fromEntries(locales.map((locale) => [
  locale,
  JSON.parse(readFileSync(new URL(`../../src/i18n/locales/${locale}/translation.json`, import.meta.url), "utf8")),
])) as Record<(typeof locales)[number], Record<string, unknown>>;
const productionScreens = [
  "../../src/App.tsx",
  "../../src/pages/ProductionBoard.tsx",
  "../../src/pages/ProductionLane.tsx",
  "../../src/pages/ProductionStageManager.tsx",
  "../../src/pages/ProductionWorkspace.tsx",
  "../../src/pages/ProductionArchive.tsx",
  "../../src/pages/ProductionReports.tsx",
  "../../src/pages/ProductionReportOrderCard.tsx",
  "../../src/pages/ProductionReportSummary.tsx",
  "../../src/pages/ProductionReportCharts.tsx",
  "../../src/pages/ProductionFilamentEstimates.tsx",
];
function hasTranslation(catalog: unknown, key: string): boolean {
  let value = catalog;
  for (const part of key.split(".")) {
    if (typeof value !== "object" || value === null || !(part in value)) return false;
    value = (value as Record<string, unknown>)[part];
  }
  return typeof value === "string";
}
for (const locale of locales) {
  for (const path of productionScreens) {
    const source = readFileSync(new URL(path, import.meta.url), "utf8");
    const keys = new Set([...source.matchAll(/"(production(?:\.[\w]+)+|nav\.production)"/g)].map((match) => match[1]));
    for (const key of keys) assert.ok(hasTranslation(catalogs[locale], key), `${locale} is missing ${key}`);
  }
}

console.log("Production report range and CSV probes passed");
