import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { CircleAlert, Scale } from "lucide-react";
import { LedgerService } from "../../bindings/ledger";
import type { ProductEditor, ProductSummary } from "../../bindings/ledger/internal/domain/models";
import { CurrencyInput } from "../components/currency-input";
import { ErrorBanner } from "../components/error-banner";
import { EmptyState } from "../components/empty-state";
import { HelpTooltip } from "../components/help-tooltip";
import { Page, PageSection } from "../components/page";
import { PageHeader } from "../components/page-header";
import { StatePanel } from "../components/state-panel";
import { StatusText } from "../components/status-text";
import { SearchCombobox } from "../components/search-combobox";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/card";
import { Field, FieldGroup, FieldLabel } from "../components/ui/field";
import { brl, pct } from "../lib/format";
import type { Cents } from "../lib/money";
import { hybridActive } from "../lib/fiscal";
import { reverseBreakdownRows } from "../lib/reverse";
import { useActionError, useAsync } from "../lib/hooks";

const CALC_DEBOUNCE_MS = 300;

function BreakdownRow({
  label,
  value,
  locale,
}: {
  label: string;
  value: Cents;
  locale: string;
}) {
  return (
    <div className="flex items-center justify-between gap-4 text-sm">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="m-0 tabular-nums">{brl(value, locale)}</dd>
    </div>
  );
}

export default function ReverseSimulator() {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage ?? i18n.language;
  const productsList = useAsync(async () => (await LedgerService.ListProducts()) ?? [], []);
  const [productId, setProductId] = useState(0);
  const [competitorPrice, setCompetitorPrice] = useState<Cents>(0);
  const [calculating, setCalculating] = useState(false);
  const [calcError, setCalcError, clearCalcError] = useActionError();
  const [result, setResult] = useState<Awaited<ReturnType<typeof LedgerService.ReverseProduct>> | null>(
    null,
  );

  const selectedProduct = useAsync(
    () => (productId ? LedgerService.GetProduct(productId) : Promise.resolve(null)),
    [productId],
  );
  const products: ProductSummary[] = productsList.data ?? [];
  const product: ProductEditor | null = selectedProduct.data;
  const hybrid = product ? hybridActive(product.pricing) && !product.pricing.marketplace : false;
  const canCalculate = product !== null && !hybrid && competitorPrice > 0;

  useEffect(() => {
    if (!canCalculate) {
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
          const reversed = await LedgerService.ReverseProduct(productId, competitorPrice);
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
  }, [canCalculate, productId, competitorPrice]);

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

      {productsList.error ? <ErrorBanner>{productsList.error}</ErrorBanner> : null}
      {selectedProduct.error ? <ErrorBanner>{selectedProduct.error}</ErrorBanner> : null}
      {calcError ? <ErrorBanner>{calcError}</ErrorBanner> : null}

      {productsList.loading && !productsList.data ? (
        <StatePanel message={t("settings.loading")} busy />
      ) : products.length === 0 ? (
        <EmptyState
          icon={Scale}
          title={t("reverse.noProducts")}
          description={t("reverse.noProductsHint")}
        />
      ) : (
        <div className="@container">
          <div className="grid gap-6 @min-[960px]:grid-cols-2 @min-[960px]:items-start">
          <Card>
            <CardHeader>
              <CardTitle>{t("reverse.title")}</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-5">
              <FieldGroup className="grid gap-4 sm:grid-cols-2">
                <Field>
                  <FieldLabel htmlFor="reverse-product">{t("reverse.product")}</FieldLabel>
                  <SearchCombobox
                    id="reverse-product"
                    label={t("reverse.product")}
                    selectedId={productId}
                    options={products.map((summary) => ({
                      id: summary.id,
                      label: summary.name,
                      description: brl(summary.finalPrice, locale),
                    }))}
                    placeholder={t("orders.items.productSearchPlaceholder")}
                    emptyLabel={t("orders.items.noProductsFound")}
                    onSelect={setProductId}
                  />
                </Field>
                <Field className="sm:col-span-2">
                  <FieldLabel htmlFor="reverse-price">{t("reverse.competitorPrice")}</FieldLabel>
                  <CurrencyInput
                    id="reverse-price"
                    value={competitorPrice}
                    onValueChange={setCompetitorPrice}
                    placeholder={t("reverse.competitorPricePlaceholder")}
                  />
                </Field>
              </FieldGroup>

              {product && hybrid ? (
                <p className="flex items-start gap-2 rounded-lg bg-muted/40 p-3 text-sm">
                  <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                  {t("reverse.hybridUnavailable")}
                </p>
              ) : null}
              {product && !product.pricing.taxesEnabled ? (
                <p className="text-sm text-muted-foreground">{t("reverse.taxesOff")}</p>
              ) : null}
              {product ? (
                <p className="text-sm text-muted-foreground">
                  {t("reverse.productSummary", {
                    name: product.name,
                    price: brl(product.finalPrice, locale),
                  })}
                </p>
              ) : null}
            </CardContent>
          </Card>

          <aside className="min-w-0">
            <Card className={result?.loss ? "bg-destructive/5 ring-2 ring-destructive" : undefined}>
              <CardHeader>
                <CardTitle className="flex items-center gap-1.5">
                  {t("reverse.resultTitle")}
                  <HelpTooltip>{t("reverse.formulaHint")}</HelpTooltip>
                </CardTitle>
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
                          {pct(result.realMarginPercent, locale)}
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
                        <p>{t("productForm.result.fixedFeeWarning")}</p>
                      </div>
                    ) : null}
                    <dl className="space-y-2">
                      <BreakdownRow
                        label={t("reverse.productionCost")}
                        value={result.productionCost}
                        locale={locale}
                      />
                      <BreakdownRow
                        label={t("reverse.commission")}
                        value={result.commission}
                        locale={locale}
                      />
                      <BreakdownRow
                        label={t("reverse.fixedFee")}
                        value={result.fixedFee}
                        locale={locale}
                      />
                      {reverseBreakdownRows(result).map((row) => (
                        <BreakdownRow
                          key={row.key}
                          label={t(row.labelKey)}
                          value={row.value}
                          locale={locale}
                        />
                      ))}
                    </dl>
                  </>
                )}
              </CardContent>
            </Card>
          </aside>
          </div>
        </div>
      )}
    </Page>
  );
}
