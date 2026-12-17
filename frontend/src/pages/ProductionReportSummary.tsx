import { useTranslation } from "react-i18next";
import type { ProductionReport } from "../../bindings/ledger/internal/domain/models";
import { HelpTooltip } from "../components/help-tooltip";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../components/ui/card";
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from "../components/ui/table";
import { formatDuration } from "../lib/duration";
import { brl } from "../lib/format";
import { summarizeProductionReport, summarizeReportProducts, summarizeReportStages } from "../lib/production-report-summary";

export default function ProductionReportSummary({
  report,
  locale,
}: {
  report: ProductionReport;
  locale: string;
}) {
  const { t } = useTranslation();
  const summary = summarizeProductionReport(report);
  const stages = summarizeReportStages(report);
  const products = summarizeReportProducts(report);

  return (
    <>
      <Card className="print:break-inside-avoid">
        <CardHeader>
          <CardTitle className="flex items-center gap-1.5">
            {t("production.reports.summaryTitle")}
            <HelpTooltip>{t("production.reports.summaryDescription")}</HelpTooltip>
          </CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4">
          <Table>
            <TableCaption>{t("production.reports.summaryCaption")}</TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead scope="col">{t("production.reports.summaryMetric")}</TableHead>
                <TableHead scope="col" className="text-right">{t("production.reports.summaryValue")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <SummaryRow
                label={t("production.reports.completedOrders")}
                value={summary.completedOrderCount.toLocaleString(locale)}
              />
              <SummaryRow
                label={t("production.reports.averageTicket")}
                value={brl(summary.averageOrderTicket, locale)}
              />
              <SummaryRow
                label={t("production.reports.producedItems")}
                value={summary.producedItemCount.toLocaleString(locale)}
              />
              <SummaryRow
                label={t("production.reports.totalPrintHours")}
                value={`${summary.totalPrintHours.toLocaleString(locale, { maximumFractionDigits: 2 })} h`}
              />
              <SummaryRow
                label={t("production.reports.totalRevenue")}
                value={brl(summary.totalRevenue, locale)}
              />
              <SummaryRow
                label={t("production.reports.materialCost")}
                help={t("production.reports.materialCostNote")}
                value={brl(summary.materialCost, locale)}
              />
              <SummaryRow
                label={t("production.reports.grossMargin")}
                value={brl(summary.grossMargin, locale)}
                detail={summary.grossMarginPercent === null
                  ? undefined
                  : t("production.reports.marginDetail", { percent: formatPercent(summary.grossMarginPercent, locale) })}
              />
              <SummaryRow
                label={t("production.reports.revenuePerHour")}
                value={summary.revenuePerPrintHour === null
                  ? "—"
                  : `${brl(summary.revenuePerPrintHour, locale)}/h`}
              />
              <SummaryRow
                label={t("production.reports.averageLeadTime")}
                value={formatDuration(summary.averageLeadTimeSeconds, t)}
                detail={t("production.reports.leadTimeDetail", {
                  duration: formatDuration(summary.medianLeadTimeSeconds, t),
                })}
              />
              <SummaryRow
                label={t("production.reports.cancellationRate")}
                value={formatRate(summary.cancellationRate, locale)}
                detail={t("production.reports.cancellationDetail", {
                  cancelled: summary.cancelledOrderCount.toLocaleString(locale),
                  total: (summary.completedOrderCount + summary.cancelledOrderCount).toLocaleString(locale),
                })}
              />
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="print:break-inside-avoid">
          <CardHeader>
            <CardTitle>{t("production.reports.stageSummaryTitle")}</CardTitle>
            <CardDescription>{t("production.reports.stageSummaryCaption", { count: summary.producedItemCount })}</CardDescription>
          </CardHeader>
          <CardContent>
            {stages.length > 0 ? (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead scope="col">{t("production.reports.stageSummaryColumn")}</TableHead>
                    <TableHead scope="col" className="text-right">{t("production.reports.stageSummaryAverage")}</TableHead>
                    <TableHead scope="col" className="text-right">{t("production.reports.stageSummaryTotal")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {stages.map((stage) => (
                    <TableRow key={stage.columnId}>
                      <TableCell className="break-words">{stage.columnName}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatDuration(stage.averageSeconds, t)}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatDuration(stage.totalSeconds, t)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            ) : (
              <p className="text-sm text-muted-foreground">{t("production.reports.stageSummaryEmpty")}</p>
            )}
          </CardContent>
        </Card>

        <Card className="print:break-inside-avoid">
          <CardHeader>
            <CardTitle>{t("production.reports.topProductsTitle")}</CardTitle>
            <CardDescription>{t("production.reports.topProductsCaption")}</CardDescription>
          </CardHeader>
          <CardContent>
            {products.length > 0 ? (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead scope="col">{t("production.reports.topProductsColumn")}</TableHead>
                    <TableHead scope="col" className="text-right">{t("production.reports.topProductsCount")}</TableHead>
                    <TableHead scope="col" className="text-right">{t("production.reports.topProductsRevenue")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {products.map((product) => (
                    <TableRow key={product.productId}>
                      <TableCell className="break-words">{product.productName}</TableCell>
                      <TableCell className="text-right tabular-nums">{product.ticketCount.toLocaleString(locale)}</TableCell>
                      <TableCell className="text-right tabular-nums">{brl(product.revenue, locale)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            ) : (
              <p className="text-sm text-muted-foreground">{t("production.reports.topProductsEmpty")}</p>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}

function SummaryRow({
  label,
  value,
  detail,
  help,
}: {
  label: string;
  value: string;
  detail?: string;
  help?: string;
}) {
  return (
    <TableRow>
      <TableCell className="align-top">
        <span className="flex items-center gap-1.5 text-sm">
          {label}
          {help ? <HelpTooltip>{help}</HelpTooltip> : null}
        </span>
        {detail ? <span className="block text-xs text-muted-foreground">{detail}</span> : null}
      </TableCell>
      <TableCell className="text-right align-top tabular-nums">{value}</TableCell>
    </TableRow>
  );
}

function formatPercent(value: number, locale: string): string {
  return new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 1 }).format(value / 10000);
}

function formatRate(value: number | null, locale: string): string {
  if (value === null) return "—";
  return new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 1 }).format(value);
}
