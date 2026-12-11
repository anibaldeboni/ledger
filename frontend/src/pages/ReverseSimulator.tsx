import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { CircleAlert, Scale } from "lucide-react";
import { LedgerService } from "../../bindings/ledger";
import type { QuoteEditor, QuoteSummary } from "../../bindings/ledger/internal/domain/models";
import { ErrorBanner } from "../components/error-banner";
import { EmptyState } from "../components/empty-state";
import { Page, PageSection } from "../components/page";
import { PageHeader } from "../components/page-header";
import { StatePanel } from "../components/state-panel";
import { StatusText } from "../components/status-text";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/card";
import { Field, FieldGroup, FieldLabel } from "../components/ui/field";
import { Input } from "../components/ui/input";
import { NativeSelect } from "../components/ui/native-select";
import { brl, parseNum, pct } from "../lib/format";
import { hybridActive } from "../lib/fiscal";
import { useActionError, useAsync } from "../lib/hooks";

const CALC_DEBOUNCE_MS = 300;

export default function ReverseSimulator() {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage ?? i18n.language;
  const quotesList = useAsync(async () => (await LedgerService.ListQuotes()) ?? [], []);
  const channelsList = useAsync(async () => (await LedgerService.ListSalesChannels()) ?? [], []);
  const [quoteId, setQuoteId] = useState(0);
  const [channelId, setChannelId] = useState(0);
  const [competitorPrice, setCompetitorPrice] = useState("");
  const [calculating, setCalculating] = useState(false);
  const [calcError, setCalcError, clearCalcError] = useActionError();
  const [result, setResult] = useState<Awaited<ReturnType<typeof LedgerService.ReverseQuote>> | null>(
    null,
  );

  const selectedQuote = useAsync(
    () => (quoteId ? LedgerService.GetQuote(quoteId) : Promise.resolve(null)),
    [quoteId],
  );
  const channels = channelsList.data ?? [];
  const quotes: QuoteSummary[] = quotesList.data ?? [];
  const quote: QuoteEditor | null = selectedQuote.data;
  const hybrid = quote ? hybridActive(quote.pricing) : false;
  const competitorPriceNum = parseNum(competitorPrice);
  const canCalculate =
    quote !== null &&
    !hybrid &&
    competitorPriceNum !== null &&
    Number.isFinite(competitorPriceNum) &&
    competitorPriceNum > 0;

  useEffect(() => {
    if (!quote) return;
    const exists = channels.some((channel) => channel.id === quote.pricing.channel.id);
    setChannelId(exists ? quote.pricing.channel.id : 0);
    setResult(null);
    clearCalcError();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quote, channels]);

  useEffect(() => {
    if (!canCalculate || competitorPriceNum === null) {
      setResult(null);
      setCalculating(false);
      clearCalcError();
      return;
    }

    setCalculating(true);
    let cancelled = false;
    const timer = setTimeout(() => {
      void (async () => {
        try {
          const reversed = await LedgerService.ReverseQuote(
            quoteId,
            channelId,
            competitorPriceNum,
          );
          if (cancelled) return;
          setResult(reversed);
          clearCalcError();
        } catch (e) {
          if (cancelled) return;
          setResult(null);
          setCalcError(e);
        } finally {
          if (!cancelled) setCalculating(false);
        }
      })();
    }, CALC_DEBOUNCE_MS);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canCalculate, quoteId, channelId, competitorPrice]);

  const header = (
    <PageHeader
      title={
        <span className="flex items-center gap-2.5">
          <Scale aria-hidden="true" className="size-6 text-muted-foreground" />
          {t("reverse.title")}
        </span>
      }
      description={t("reverse.description")}
    />
  );

  return (
    <Page>
      <PageSection>{header}</PageSection>

      {quotesList.error ? <ErrorBanner>{quotesList.error}</ErrorBanner> : null}
      {channelsList.error ? <ErrorBanner>{channelsList.error}</ErrorBanner> : null}
      {selectedQuote.error ? <ErrorBanner>{selectedQuote.error}</ErrorBanner> : null}
      {calcError ? <ErrorBanner>{calcError}</ErrorBanner> : null}

      {quotesList.loading && !quotesList.data ? (
        <StatePanel message={t("settings.loading")} busy />
      ) : quotes.length === 0 ? (
        <EmptyState
          icon={Scale}
          title={t("reverse.noQuotes")}
          description={t("reverse.noQuotesHint")}
        />
      ) : (
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_22rem] xl:items-start">
          <Card>
            <CardHeader>
              <CardTitle>{t("reverse.title")}</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-5">
              <FieldGroup className="grid gap-4 sm:grid-cols-2">
                <Field>
                  <FieldLabel htmlFor="reverse-quote">{t("reverse.quote")}</FieldLabel>
                  <NativeSelect
                    id="reverse-quote"
                    value={quoteId}
                    onChange={(event) => setQuoteId(Number(event.target.value))}
                  >
                    <option value={0}>{t("common.select")}</option>
                    {quotes.map((summary) => (
                      <option key={summary.id} value={summary.id}>
                        {summary.name} · {brl(summary.finalPrice, locale)}
                      </option>
                    ))}
                  </NativeSelect>
                </Field>
                <Field>
                  <FieldLabel htmlFor="reverse-channel">{t("reverse.channel")}</FieldLabel>
                  <NativeSelect
                    id="reverse-channel"
                    value={channelId}
                    onChange={(event) => setChannelId(Number(event.target.value))}
                  >
                    <option value={0}>{t("fiscal.directChannel")}</option>
                    {channels.map((channel) => (
                      <option key={channel.id} value={channel.id}>
                        {channel.name} · {pct(channel.commissionPercent, locale)} +{" "}
                        {brl(channel.fixedFee, locale)}
                      </option>
                    ))}
                  </NativeSelect>
                </Field>
                <Field className="sm:col-span-2">
                  <FieldLabel htmlFor="reverse-price">{t("reverse.competitorPrice")}</FieldLabel>
                  <Input
                    id="reverse-price"
                    inputMode="decimal"
                    value={competitorPrice}
                    onChange={(event) => setCompetitorPrice(event.target.value)}
                    placeholder={t("reverse.competitorPricePlaceholder")}
                  />
                </Field>
              </FieldGroup>

              {quote && hybrid ? (
                <p className="flex items-start gap-2 rounded-lg bg-muted/40 p-3 text-sm">
                  <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                  {t("reverse.hybridUnavailable")}
                </p>
              ) : null}
              {quote && !quote.pricing.taxesEnabled ? (
                <p className="text-sm text-muted-foreground">{t("reverse.taxesOff")}</p>
              ) : null}
              {quote ? (
                <p className="text-sm text-muted-foreground">
                  {t("reverse.quoteSummary", {
                    name: quote.name,
                    price: brl(quote.finalPrice, locale),
                  })}
                </p>
              ) : null}
            </CardContent>
          </Card>

          <aside className="min-w-0 xl:sticky xl:top-6">
            <Card className={result?.loss ? "bg-destructive/5 ring-2 ring-destructive" : undefined}>
              <CardHeader>
                <CardTitle>{t("reverse.resultTitle")}</CardTitle>
              </CardHeader>
              <CardContent className="flex flex-col gap-4">
                {calculating ? (
                  <StatusText code="info">{t("reverse.calculating")}</StatusText>
                ) : null}

                {!result ? (
                  <p className="text-sm text-muted-foreground">{t("reverse.pending")}</p>
                ) : (
                  <>
                    <div>
                      <p className="text-xs text-muted-foreground">
                        {t("reverse.competitorPrice")}
                      </p>
                      <p className="text-2xl font-semibold tabular-nums text-cta">
                        {brl(result.finalPrice, locale)}
                      </p>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <p className="text-xs text-muted-foreground">{t("reverse.profit")}</p>
                        <p
                          className={`text-base font-semibold tabular-nums ${
                            result.loss ? "text-destructive" : ""
                          }`}
                        >
                          {brl(result.profit, locale)}
                        </p>
                      </div>
                      <div>
                        <p className="text-xs text-muted-foreground">{t("reverse.realMargin")}</p>
                        <p
                          className={`text-base font-semibold tabular-nums ${
                            result.loss ? "text-destructive" : ""
                          }`}
                        >
                          {pct(result.realMarginPercent / 100, locale)}
                        </p>
                      </div>
                    </div>
                    {result.loss ? (
                      <p className="flex items-start gap-2 text-sm font-medium text-destructive">
                        <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                        {t("reverse.loss")}
                      </p>
                    ) : null}
                    {result.fixedFeeWarning ? (
                      <div className="flex items-start gap-2 rounded-lg bg-muted/40 p-3 text-sm">
                        <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                        <p>{t("quoteForm.result.fixedFeeWarning")}</p>
                      </div>
                    ) : null}
                    <dl className="space-y-2">
                      <div className="flex items-center justify-between gap-4 text-sm">
                        <dt className="text-muted-foreground">{t("reverse.productionCost")}</dt>
                        <dd className="m-0 tabular-nums">
                          {brl(result.productionCost, locale)}
                        </dd>
                      </div>
                      <div className="flex items-center justify-between gap-4 text-sm">
                        <dt className="text-muted-foreground">{t("reverse.commission")}</dt>
                        <dd className="m-0 tabular-nums">{brl(result.commission, locale)}</dd>
                      </div>
                      <div className="flex items-center justify-between gap-4 text-sm">
                        <dt className="text-muted-foreground">{t("reverse.fixedFee")}</dt>
                        <dd className="m-0 tabular-nums">{brl(result.fixedFee, locale)}</dd>
                      </div>
                      {result.freight > 0 ? (
                        <div className="flex items-center justify-between gap-4 text-sm">
                          <dt className="text-muted-foreground">{t("reverse.freight")}</dt>
                          <dd className="m-0 tabular-nums">{brl(result.freight, locale)}</dd>
                        </div>
                      ) : null}
                      {result.taxes > 0 ? (
                        <div className="flex items-center justify-between gap-4 text-sm">
                          <dt className="text-muted-foreground">{t("reverse.taxes")}</dt>
                          <dd className="m-0 tabular-nums">{brl(result.taxes, locale)}</dd>
                        </div>
                      ) : null}
                    </dl>
                    <p className="text-sm text-muted-foreground">{t("reverse.formulaHint")}</p>
                  </>
                )}
              </CardContent>
            </Card>
          </aside>
        </div>
      )}
    </Page>
  );
}
