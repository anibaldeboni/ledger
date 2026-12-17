import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import type { ProductionReport } from "../../bindings/ledger/internal/domain/models";
import { HelpTooltip } from "../components/help-tooltip";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/card";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "../components/ui/chart";
import { Tabs, TabsList, TabsTrigger } from "../components/ui/tabs";
import {
  buildItemDistribution,
  summarizeReportFilaments,
  type ItemDistributionGranularity,
  type ReportFilamentSummary,
} from "../lib/production-report-summary";

export default function ProductionReportCharts({
  report,
  startDate,
  endDate,
  locale,
}: {
  report: ProductionReport;
  startDate: string;
  endDate: string;
  locale: string;
}) {
  const { t } = useTranslation();
  const [granularity, setGranularity] = useState<ItemDistributionGranularity>("day");
  const buckets = buildItemDistribution(report, startDate, endDate, granularity, locale);
  const filaments = summarizeReportFilaments(report);
  const hasItems = buckets.some((bucket) => bucket.itemCount > 0);
  const filamentChartHeight = Math.max(240, filaments.length * 44);

  const itemsConfig = {
    itemCount: { label: t("production.reports.itemDistributionSeries"), color: "var(--chart-1)" },
  } satisfies ChartConfig;
  const filamentConfig = {
    weightG: { label: t("production.reports.filamentUsageSeries"), color: "var(--chart-2)" },
  } satisfies ChartConfig;

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card className="print:break-inside-avoid">
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="grid gap-1">
              <CardTitle className="flex items-center gap-1.5">
                {t("production.reports.itemDistributionTitle")}
                <HelpTooltip>{t("production.reports.itemDistributionDescription")}</HelpTooltip>
              </CardTitle>
            </div>
            <Tabs
              value={granularity}
              onValueChange={(value) => setGranularity(value === "week" ? "week" : "day")}
              className="print:hidden"
            >
              <TabsList aria-label={t("production.reports.itemDistributionGranularity")}>
                <TabsTrigger value="day">{t("production.reports.granularityDay")}</TabsTrigger>
                <TabsTrigger value="week">{t("production.reports.granularityWeek")}</TabsTrigger>
              </TabsList>
            </Tabs>
          </div>
        </CardHeader>
        <CardContent>
          {hasItems ? (
            <>
              <ChartContainer config={itemsConfig} className="aspect-auto h-64 w-full">
                <BarChart data={buckets} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid vertical={false} />
                  <XAxis
                    dataKey="label"
                    tickLine={false}
                    axisLine={false}
                    tickMargin={8}
                    interval="preserveStartEnd"
                    minTickGap={16}
                  />
                  <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={28} />
                  <ChartTooltip content={<ChartTooltipContent labelKey="label" />} />
                  <Bar dataKey="itemCount" fill="var(--color-itemCount)" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ChartContainer>
              <table className="sr-only">
                <caption>{t("production.reports.itemDistributionTitle")}</caption>
                <tbody>
                  {buckets.map((bucket) => (
                    <tr key={bucket.key}>
                      <th scope="row">{bucket.label}</th>
                      <td>{bucket.itemCount}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          ) : (
            <p className="text-sm text-muted-foreground" role="status">{t("production.reports.itemDistributionEmpty")}</p>
          )}
        </CardContent>
      </Card>

      <Card className="print:break-inside-avoid">
        <CardHeader>
          <CardTitle className="flex items-center gap-1.5">
            {t("production.reports.filamentUsageTitle")}
            <HelpTooltip>{t("production.reports.filamentUsageDescription")}</HelpTooltip>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {filaments.length > 0 ? (
            <>
              <ChartContainer
                config={filamentConfig}
                className="aspect-auto w-full"
                style={{ height: filamentChartHeight }}
              >
                <BarChart data={filaments} layout="vertical" margin={{ top: 4, right: 16, left: 0, bottom: 4 }}>
                  <CartesianGrid horizontal={false} />
                  <XAxis type="number" tickLine={false} axisLine={false} tickMargin={8} />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={120}
                    tickLine={false}
                    axisLine={false}
                    tickMargin={6}
                  />
                  <ChartTooltip
                    content={(
                      <ChartTooltipContent
                        hideLabel
                        formatter={(_value, _name, item) => {
                          const filament = item.payload as ReportFilamentSummary;
                          return (
                            <div className="flex w-full items-center justify-between gap-4">
                              <span className="min-w-0 truncate text-muted-foreground">{filament.name}</span>
                              <span className="shrink-0 font-mono tabular-nums">
                                {t("production.reports.filamentUsageTooltip", {
                                  weight: filament.weightG.toLocaleString(locale, { maximumFractionDigits: 1 }),
                                  hours: filament.printTimeHours.toLocaleString(locale, { maximumFractionDigits: 2 }),
                                })}
                              </span>
                            </div>
                          );
                        }}
                      />
                    )}
                  />
                  <Bar dataKey="weightG" fill="var(--color-weightG)" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ChartContainer>
              <table className="sr-only">
                <caption>{t("production.reports.filamentUsageTitle")}</caption>
                <tbody>
                  {filaments.map((filament) => (
                    <tr key={filament.filamentId}>
                      <th scope="row">{filament.name}</th>
                      <td>{t("production.reports.filamentUsageTooltip", {
                        weight: filament.weightG.toLocaleString(locale, { maximumFractionDigits: 1 }),
                        hours: filament.printTimeHours.toLocaleString(locale, { maximumFractionDigits: 2 }),
                      })}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          ) : (
            <p className="text-sm text-muted-foreground" role="status">{t("production.reports.filamentUsageEmpty")}</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
