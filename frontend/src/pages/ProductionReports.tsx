import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { Download, FileText, List } from "lucide-react";
import { Window as WailsWindow } from "@wailsio/runtime";
import { LedgerService } from "../../bindings/ledger";
import type { ProductionReport } from "../../bindings/ledger/internal/domain/models";
import { EmptyState } from "../components/empty-state";
import { ErrorBanner } from "../components/error-banner";
import { HelpTooltip } from "../components/help-tooltip";
import { Page } from "../components/page";
import { PageHeader } from "../components/page-header";
import { Button } from "../components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "../components/ui/dialog";
import { Field, FieldError, FieldLabel } from "../components/ui/field";
import { Input } from "../components/ui/input";
import { useActionError, useSubmission } from "../lib/hooks";
import { buildProductionReportCsv, buildProductionReportRange, type ProductionReportCsvLabels } from "../lib/production-report";
import ProductionReportCharts from "./ProductionReportCharts";
import ProductionReportOrderCard from "./ProductionReportOrderCard";
import ProductionReportSummary from "./ProductionReportSummary";

export default function ProductionReports() {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage ?? i18n.language;
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [periodError, setPeriodError] = useState<string | null>(null);
  const [report, setReport] = useState<ProductionReport | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [actionError, setActionError, clearActionError] = useActionError();
  const { busy, run } = useSubmission();

  async function generate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    clearActionError();
    setPeriodError(null);
    setReport(null);
    const range = buildProductionReportRange(startDate, endDate);
    if (!range) {
      setPeriodError(t("production.reports.invalidPeriod"));
      return;
    }

    try {
      const result = await run(() => LedgerService.GenerateProductionReport(range.startAt, range.endAt));
      if (result) setReport(result);
    } catch (error) {
      setActionError(error);
    }
  }

  function exportCsv() {
    if (!report) return;
    const csv = buildProductionReportCsv(report, startDate, endDate, csvLabels(t));
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `production-report-${startDate}-to-${endDate}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  }

  async function exportPdf() {
    try {
      await WailsWindow.Print();
    } catch {
      window.print();
    }
  }

  return (
    <Page>
      <PageHeader
        title={t("production.reports.title")}
        description={t("production.reports.description")}
      />

      <form className="flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-end print:hidden" onSubmit={generate}>
        <Field className="w-full sm:w-fit">
          <FieldLabel htmlFor="production-report-start">{t("production.reports.startDate")}</FieldLabel>
          <Input
            id="production-report-start"
            name="production-report-start"
            type="date"
            autoComplete="off"
            value={startDate}
            onChange={(event) => {
              setStartDate(event.target.value);
              setReport(null);
              setPeriodError(null);
              clearActionError();
            }}
            disabled={busy}
            required
          />
        </Field>
        <Field className="w-full sm:w-fit" data-invalid={Boolean(periodError)}>
          <div className="flex items-center gap-1.5">
            <FieldLabel htmlFor="production-report-end">
              {t("production.reports.endDate")}
            </FieldLabel>
            <HelpTooltip>{t("production.reports.endDateInclusive")}</HelpTooltip>
          </div>
          <Input
            id="production-report-end"
            name="production-report-end"
            type="date"
            autoComplete="off"
            value={endDate}
            onChange={(event) => {
              setEndDate(event.target.value);
              setReport(null);
              setPeriodError(null);
              clearActionError();
            }}
            disabled={busy}
            aria-invalid={Boolean(periodError)}
            required
          />
        </Field>
        <Button type="submit" size="lg" className="w-fit" disabled={busy || !startDate || !endDate}>
          {busy ? t("production.reports.generating") : t("production.reports.generate")}
        </Button>
        {periodError ? (
          <div className="grid w-full basis-full gap-1">
            <FieldError>{periodError}</FieldError>
          </div>
        ) : null}
      </form>

      {actionError ? <ErrorBanner>{actionError}</ErrorBanner> : null}
      {report ? (
        <div className="grid gap-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground" role="status" aria-live="polite">
              {t("production.reports.selectedPeriod", { start: startDate, end: endDate })}
            </p>
            <div className="flex flex-wrap gap-2 print:hidden">
              <Button type="button" variant="outline" size="lg" onClick={exportCsv}>
                <Download data-icon="inline-start" aria-hidden="true" />
                {t("production.reports.exportCsv")}
              </Button>
              <Button type="button" variant="outline" size="lg" onClick={() => void exportPdf()}>
                <FileText data-icon="inline-start" aria-hidden="true" />
                {t("production.reports.exportPdf")}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="lg"
                onClick={() => setDetailsOpen(true)}
              >
                <List data-icon="inline-start" aria-hidden="true" />
                {t("production.reports.viewDetails")}
              </Button>
            </div>
          </div>

          <ProductionReportSummary report={report} locale={locale} />
          <ProductionReportCharts report={report} startDate={startDate} endDate={endDate} locale={locale} />

          {report.orders?.length ? null : (
            <EmptyState
              icon={FileText}
              title={t("production.reports.noCompletedOrdersTitle")}
              description={t("production.reports.noCompletedOrders")}
            />
          )}

          <Dialog open={detailsOpen} onOpenChange={setDetailsOpen}>
            <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-4xl print:hidden">
              <DialogHeader>
                <DialogTitle>{t("production.reports.detailsTitle")}</DialogTitle>
                <DialogDescription>
                  {t("production.reports.detailsDescription", { start: startDate, end: endDate })}
                </DialogDescription>
              </DialogHeader>
              {report.orders?.length ? (
                <div className="grid gap-4">
                  {report.orders.map((order) => (
                    <ProductionReportOrderCard key={order.orderId} order={order} locale={locale} />
                  ))}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">{t("production.reports.noCompletedOrders")}</p>
              )}
            </DialogContent>
          </Dialog>
        </div>
      ) : null}
    </Page>
  );
}

function csvLabels(t: TFunction): ProductionReportCsvLabels {
  return {
    headers: {
      recordType: t("production.reports.csv.headers.recordType"),
      periodStart: t("production.reports.csv.headers.periodStart"),
      periodEnd: t("production.reports.csv.headers.periodEnd"),
      cancelledOrderCount: t("production.reports.csv.headers.cancelledOrderCount"),
      orderId: t("production.reports.csv.headers.orderId"),
      orderTitle: t("production.reports.csv.headers.orderTitle"),
      orderCreatedAt: t("production.reports.csv.headers.orderCreatedAt"),
      orderCompletedAt: t("production.reports.csv.headers.orderCompletedAt"),
      orderDurationSeconds: t("production.reports.csv.headers.orderDurationSeconds"),
      orderEstimatedPrintHours: t("production.reports.csv.headers.orderEstimatedPrintHours"),
      orderEstimatedFilaments: t("production.reports.csv.headers.orderEstimatedFilaments"),
      ticketId: t("production.reports.csv.headers.ticketId"),
      productId: t("production.reports.csv.headers.productId"),
      productName: t("production.reports.csv.headers.productName"),
      ticketEstimatedPrintHours: t("production.reports.csv.headers.ticketEstimatedPrintHours"),
      ticketEstimatedFilaments: t("production.reports.csv.headers.ticketEstimatedFilaments"),
      stageId: t("production.reports.csv.headers.stageId"),
      stageName: t("production.reports.csv.headers.stageName"),
      stageDurationSeconds: t("production.reports.csv.headers.stageDurationSeconds"),
      ticketAgreedPrice: t("production.reports.csv.headers.ticketAgreedPrice"),
      ticketCancelled: t("production.reports.csv.headers.ticketCancelled"),
      ticketCancellationNote: t("production.reports.csv.headers.ticketCancellationNote"),
    },
    rows: {
      summary: t("production.reports.csv.rows.summary"),
      order: t("production.reports.csv.rows.order"),
      ticket: t("production.reports.csv.rows.ticket"),
      stage: t("production.reports.csv.rows.stage"),
    },
  };
}
