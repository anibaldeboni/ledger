import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { LedgerService } from "../../bindings/ledger";
import {
  NCMReduction,
  TaxRegime,
  type CostCategory,
  type Costs,
  type Filament,
  type FiscalProfile,
  type FiscalRate,
  type MarketplaceInputField,
  type MarketplaceInputs,
  type PaymentMethod,
  type PricingSnapshot,
  type Printer,
  type ProductEditor,
  SalesChannelType,
  type SalesChannel,
  type Tariff,
} from "../../bindings/ledger/internal/domain/models";
import { ColorSwatch } from "../components/color-swatch";
import { CurrencyInput } from "../components/currency-input";
import { ErrorBanner } from "../components/error-banner";
import { FilamentColors } from "../components/filament-colors";
import { HelpTooltip } from "../components/help-tooltip";
import { IconButton } from "../components/icon-button";
import { Page, PageSection } from "../components/page";
import { PageHeader } from "../components/page-header";
import { PercentInput } from "../components/percent-input";
import { SearchCombobox } from "../components/search-combobox";
import { StatusText } from "../components/status-text";
import { TableSurface } from "../components/table-surface";
import { Button } from "../components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from "../components/ui/card";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "../components/ui/collapsible";
import {
  Field,
  FieldGroup,
  FieldLabel,
} from "../components/ui/field";
import { Input } from "../components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "../components/ui/popover";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "../components/ui/table";
import { NativeSelect } from "../components/ui/native-select";
import { Switch } from "../components/ui/switch";
import {
  defaultPricing,
  hasPricingSnapshot,
  emptyPricing,
  hybridActive,
  pricingMissing,
  pricingWithProfile,
  pricingWithRate,
} from "../lib/fiscal";
import { brl, parseNum, pct } from "../lib/format";
import type { BasisPoints, Cents } from "../lib/money";
import { useActionError, useAsync, useSubmission } from "../lib/hooks";
import { isValidPrintDuration } from "../lib/print-time";
import { fixedCostValue } from "../lib/product-fixed-cost";
import { netMarginBasisPoints, paymentMethodFees } from "../lib/orders";
import { ArrowLeft, ChevronDown, CircleAlert, Package, Plus, Trash2 } from "lucide-react";

/** Um "plate": filamento + tempo + peso. */
type PlateForm = { filamentId: number; time: string; weight: string };
type FixedForm = { categoryId: number; value: Cents };

const emptyPlate: PlateForm = { filamentId: 0, time: "", weight: "" };

// Cálculo ao vivo: evita resultados antigos enquanto o usuário digita.
const CALC_DEBOUNCE_MS = 300;

// Mensagem de negócio do backend; o texto em pt-BR é o exigido pela regra S7.
const DENOMINATOR_PT =
  "A soma da margem de lucro, taxas do marketplace e impostos atingiu ou ultrapassou 100%. Reduza a margem desejada ou altere o canal de venda.";

function CostBreakdown({
  result,
  locale,
  paymentMethod,
}: {
  result: Costs | null;
  locale: string;
  paymentMethod: PaymentMethod | null;
}) {
  const { t } = useTranslation();
  if (!result) {
    return (
      <p className="text-sm text-muted-foreground">
        {t("productForm.summary.pending")}
      </p>
    );
  }

  const selected = result.selected;
  if (selected.error) {
    return (
      <p className="text-sm text-muted-foreground">
        {selected.error === DENOMINATOR_PT
          ? t("productForm.result.denominatorError")
          : selected.error}
      </p>
    );
  }

  const channelName = selected.id === 0 ? t("fiscal.directChannel") : selected.name;
  const estimatedTaxes = selected.taxes + result.meiDas;
  const feeItems = selected.feeItems ?? [];
  const paymentFees = paymentMethod
    ? paymentMethodFees(
        selected.finalPrice,
        paymentMethod.fixedFeePerOrder,
        paymentMethod.paymentGatewayRate,
        paymentMethod.anticipationFee,
      )
    : 0;
  const profitAfterPayment = selected.profit - paymentFees;
  const marginAfterPayment = paymentMethod
    ? netMarginBasisPoints(profitAfterPayment, selected.finalPrice) ?? selected.realMarginPercent
    : selected.realMarginPercent;
  const rows: { label: string; value: number; strong?: boolean }[] = [
    { label: t("productForm.result.filament"), value: result.filament },
    { label: t("productForm.result.energy"), value: result.energy },
    { label: t("productForm.result.amortization"), value: result.amortization },
    { label: t("productForm.result.maintenance"), value: result.maintenance },
    { label: t("productForm.result.extras"), value: result.extras },
    { label: t("productForm.result.failure"), value: result.failure },
  ];
  if (result.meiDas > 0) {
    rows.push({ label: t("productForm.result.meiDas"), value: result.meiDas });
  }
  rows.push({ label: t("productForm.result.productionCost"), value: result.productionCost, strong: true });
  if (result.credit > 0) {
    rows.push({ label: t("productForm.result.credit"), value: -result.credit });
    rows.push({ label: t("productForm.result.netProductionCost"), value: result.netProductionCost, strong: true });
  }
  if (feeItems.length > 0) {
    rows.push(...feeItems.map((item) => ({
      label: item.detail ? `${item.label} (${item.detail})` : item.label,
      value: item.amountCents,
    })));
  } else {
    rows.push({ label: t("productForm.result.commission"), value: selected.commission });
    rows.push({ label: t("productForm.result.fixedFee"), value: selected.fixedFee });
    if (selected.freight > 0) {
      rows.push({ label: t("productForm.result.freight"), value: selected.freight });
    }
  }
  if (paymentMethod) {
    rows.push({
      label: t("productForm.result.paymentMethodFee", { name: paymentMethod.name }),
      value: paymentFees,
    });
  }
  if (selected.das > 0) {
    rows.push({ label: t("productForm.result.das"), value: selected.das });
  }
  if (selected.cbs > 0) {
    rows.push({ label: t("productForm.result.cbs"), value: selected.cbs });
  }
  if (selected.ibs > 0) {
    rows.push({ label: t("productForm.result.ibs"), value: selected.ibs });
  }
  rows.push({ label: t("productForm.result.profit"), value: profitAfterPayment });

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-baseline justify-between gap-4">
        <span className="text-sm font-medium">{t("productForm.result.finalPrice")}</span>
        <span className="text-2xl font-semibold tabular-nums text-cta">
          {brl(selected.finalPrice, locale)}
        </span>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <p className="text-xs text-muted-foreground">
            {t(
              paymentMethod
                ? "productForm.summary.netProfitAfterPayment"
                : "productForm.summary.netProfit",
            )}
          </p>
          <p className="text-base font-semibold tabular-nums">{brl(profitAfterPayment, locale)}</p>
        </div>
        <div>
          <p className="text-xs text-muted-foreground">
            {t(
              paymentMethod
                ? "productForm.summary.realMarginAfterPayment"
                : "productForm.summary.realMargin",
            )}
          </p>
          <p className="text-base font-semibold tabular-nums">
            {pct(marginAfterPayment, locale)}
          </p>
        </div>
      </div>
      <p className="text-sm text-muted-foreground">
        {t("productForm.summary.estimatedTaxes")}: {brl(estimatedTaxes, locale)}
      </p>
      <p className="text-sm text-muted-foreground">
        {t("productForm.result.channel", { name: channelName })}
      </p>

      {selected.fixedFeeWarning ? (
        <div className="flex items-start gap-2 rounded-lg bg-muted/40 p-3 text-sm">
          <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <p>{t("productForm.result.fixedFeeWarning")}</p>
        </div>
      ) : null}

      {selected.warnings && selected.warnings.length > 0 ? (
        <div className="flex items-start gap-2 rounded-lg bg-muted/40 p-3 text-sm">
          <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <div className="flex flex-col gap-1">
            {selected.warnings.slice(0, 2).map((warning) => (
              <p key={`${warning.code}-${warning.atCents}`}>{warning.message}</p>
            ))}
          </div>
        </div>
      ) : null}

      <Collapsible>
        <CollapsibleTrigger asChild>
          <Button
            type="button"
            variant="outline"
            size="lg"
            className="w-full justify-between [&[data-state=open]_svg]:rotate-180"
          >
            {t("productForm.summary.breakdown")}
            <ChevronDown aria-hidden="true" className="transition-transform" />
          </Button>
        </CollapsibleTrigger>
        <CollapsibleContent>
          <dl className="mt-3 space-y-2">
            {rows.map((item) => (
              <div
                className="flex items-center justify-between gap-4 text-sm"
                key={item.label}
              >
                <dt className={item.strong ? "font-medium" : "text-muted-foreground"}>
                  {item.label}
                </dt>
                <dd className={`m-0 tabular-nums${item.strong ? " font-medium" : ""}`}>
                  {brl(item.value, locale)}
                </dd>
              </div>
            ))}
          </dl>
        </CollapsibleContent>
      </Collapsible>
    </div>
  );
}

export default function ProductForm({
  productId,
  onBack,
}: {
  productId?: number;
  onBack: () => void;
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage ?? i18n.language;
  const lists = useAsync(
    () =>
      Promise.all([
        LedgerService.ListPrinters(),
        LedgerService.ListTariffs(),
        LedgerService.ListFilaments(),
        LedgerService.ListCostCategories(),
        LedgerService.GetFiscalProfile(),
        LedgerService.ListFiscalRates(),
        LedgerService.ListSalesChannels(),
        (async () => {
          try {
            return await LedgerService.GetDefaultSalesChannel();
          } catch {
            return null;
          }
        })(),
        LedgerService.ListPaymentMethods(),
        (async () => {
          try {
            return await LedgerService.GetDefaultPaymentMethod();
          } catch {
            return null;
          }
        })(),
      ] as const),
    [],
  );
  const editing = useAsync(
    () => (productId ? LedgerService.GetProduct(productId) : Promise.resolve(null)),
    [productId],
  );
  const [actionError, setActionError, clearError] = useActionError();
  const [calcError, setCalcError, clearCalcError] = useActionError();
  const { busy, run: runExclusive } = useSubmission();

  const [name, setName] = useState("");
  const [printerId, setPrinterId] = useState(0);
  const [tariffId, setTariffId] = useState(0);
  const [margin, setMargin] = useState<BasisPoints>(0);
  const [adjustedPrice, setAdjustedPrice] = useState<Cents>(0);
  const [priceWasAdjusted, setPriceWasAdjusted] = useState(false);
  const [plates, setPlates] = useState<PlateForm[]>([{ ...emptyPlate }]);
  const [fixed, setFixed] = useState<FixedForm[]>([]);
  const [pricing, setPricing] = useState<PricingSnapshot | null>(null);
  const [failure, setFailure] = useState<BasisPoints>(0);
  const [result, setResult] = useState<Costs | null>(null);
  const [calculating, setCalculating] = useState(false);
  const [newCat, setNewCat] = useState({ name: "", value: 0 as Cents });
  const [newCatOpen, setNewCatOpen] = useState(false);
  const [simulationChannelId, setSimulationChannelId] = useState<number | null>(null);
  const [simulationPaymentMethodId, setSimulationPaymentMethodId] = useState(0);

  // Pré-preenche a partir do produto carregado (edição).
  useEffect(() => {
    const q = editing.data;
    if (!q) return;
    setName(q.name);
    setPrinterId(q.printerId);
    setTariffId(q.tariffId);
    setMargin(q.marginPercent);
    setAdjustedPrice(q.finalPrice > 0 ? q.finalPrice : 0);
    // O preço salvo já reproduz a margem; abrir no modo margem mantém a
    // comparação entre canais no preço forward de cada um.
    setPriceWasAdjusted(false);
    setPlates(
      (q.filaments ?? []).map((f) => ({
        filamentId: f.filamentId,
        time: f.printTime,
        weight: String(f.weightG),
      })),
    );
    setFixed(
      (q.fixedCosts ?? []).map((c) => ({
        categoryId: c.categoryId,
        value: c.value,
      })),
    );
    const savedPricing = hasPricingSnapshot(q.pricing) ? q.pricing : emptyPricing();
    setPricing(savedPricing);
    setFailure(savedPricing.failureRate);

  }, [editing.data]);

  // Produto novo: parte do perfil fiscal global.
  useEffect(() => {
    if (productId !== undefined || pricing !== null || !lists.data) return;
    const profile = lists.data[4];
    if (!profile) return;
    const initial = defaultPricing(profile, lists.data[5] ?? []);
    setPricing(initial);
    setFailure(initial.failureRate);

  }, [productId, pricing, lists.data]);

  const printers = lists.data?.[0] ?? [];
  const tariffs = lists.data?.[1] ?? [];
  const filaments = lists.data?.[2] ?? [];
  const categories = lists.data?.[3] ?? [];
  const profile: FiscalProfile | undefined = lists.data?.[4];
  const rates: FiscalRate[] = lists.data?.[5] ?? [];
  const salesChannels: SalesChannel[] = lists.data?.[6] ?? [];
  const paymentMethods: PaymentMethod[] = lists.data?.[8] ?? [];
  const marketplace = pricing?.marketplace ?? null;

  useEffect(() => {
    if (!lists.data || simulationPaymentMethodId !== 0) return;
    const fallback = lists.data[9] ?? lists.data[8]?.[0] ?? null;
    if (fallback) setSimulationPaymentMethodId(fallback.id);
  }, [lists.data, simulationPaymentMethodId]);

  const simulationPaymentMethod =
    paymentMethods.find((method) => method.id === simulationPaymentMethodId) ?? null;

  useEffect(() => {
    if (!lists.data || !pricing || simulationChannelId !== null) return;
    const savedMarketplaceId = pricing.marketplace?.marketplaceId ?? 0;
    if (savedMarketplaceId > 0) {
      const matching = salesChannels.find(
        (channel) =>
          channel.channelType === SalesChannelType.SalesChannelMarketplace &&
          channel.marketplaceId === savedMarketplaceId,
      );
      setSimulationChannelId(matching?.id ?? 0);
      return;
    }
    const defaultChannel = lists.data[7] ?? salesChannels[0] ?? null;
    if (!defaultChannel) {
      setSimulationChannelId(0);
      return;
    }
    setSimulationChannelId(defaultChannel.id);
    if (defaultChannel.channelType === SalesChannelType.SalesChannelMarketplace) {
      void selectMarketplace(defaultChannel.marketplaceId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lists.data, pricing, salesChannels, simulationChannelId]);

  // Validação (S8) derivada do estado, sem efeitos.
  const platesValid =
    plates.length > 0 &&
    plates.every(
      (p) =>
        p.filamentId > 0 &&
        isValidPrintDuration(p.time) &&
        (parseNum(p.weight) ?? 0) > 0,
    );
  const adjustedPriceValid = adjustedPrice > 0;
  const failureValid = failure >= 0 && failure <= 10000;
  const pricingReady = pricing !== null;
  const valid =
    pricingReady &&
    printerId > 0 &&
    tariffId > 0 &&
    platesValid &&
    failureValid &&
    ((priceWasAdjusted || result)
      ? adjustedPriceValid
      : margin > 0 && margin < 10000);
  const canSave =
    valid &&
    name.trim() !== "" &&
    (productId !== undefined || margin > 0) &&
    result !== null &&
    result.selected.error === "" &&
    calcError === null;

  // No modo preço ajustado o cálculo é inverso e não depende da margem
  // derivada (que pode ficar negativa durante a digitação); no modo margem,
  // margem negativa só é permitida em produto já salvo (preço com prejuízo).
  const canCalculate =
    priceWasAdjusted
      ? adjustedPriceValid
      : margin < 10000 && (margin > 0 || productId !== undefined);
  const calcReady =
    pricingReady && printerId > 0 && tariffId > 0 && platesValid && failureValid && canCalculate;

  const missing = pricing ? pricingMissing(pricing) : [];
  const missingText = missing.map((key) => t(`fiscal.missing.${key}`)).join(", ");
  const taxesOn = pricing?.taxesEnabled ?? false;
  const regimeLabel =
    pricing?.regime === TaxRegime.RegimeMEI
      ? t("fiscal.regime.mei")
      : pricing?.regime === TaxRegime.RegimeSimples
        ? t("fiscal.regime.simples")
        : t("settings.fiscal.regimeNone");

  const rateOptions = [...rates];
  if (
    pricing &&
    pricing.fiscalRateId > 0 &&
    !rateOptions.some((rate) => rate.id === pricing.fiscalRateId) &&
    pricing.fiscalRateName
  ) {
    rateOptions.push({
      id: pricing.fiscalRateId,
      name: pricing.fiscalRateName,
      rate: pricing.fiscalRate,
    });
  }

  // Recalcula com debounce e descarta respostas fora de ordem.
  useEffect(() => {
    if (!calcReady) {
      setResult(null);
      setCalculating(false);
      clearCalcError();
      if (!priceWasAdjusted) setAdjustedPrice(0);
      return;
    }

    setCalculating(true);
    let cancelled = false;
    const timer = setTimeout(() => {
      void (async () => {
        try {
          const costs = await LedgerService.CalculateProduct(buildProduct());
          if (cancelled) return;
          setResult(costs);
          if (costs.selected.error) {
            setCalcError(costs.selected.error);
          } else {
            clearCalcError();
          }
          if (priceWasAdjusted && adjustedPrice > 0) {
            setMargin(costs.selected.marginPercent);
          } else {
            setAdjustedPrice(costs.selected.finalPrice);
          }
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
  }, [
    calcReady,
    printerId,
    tariffId,
    margin,
    plates,
    fixed,
    failure,
    pricing,
    priceWasAdjusted,
    priceWasAdjusted ? adjustedPrice : "",
  ]);

  function changeMargin(value: BasisPoints) {
    setMargin(value);
    setPriceWasAdjusted(false);
  }

  function changeAdjustedPrice(value: Cents) {
    setAdjustedPrice(value);
    setPriceWasAdjusted(value > 0);
  }

  function changeTaxes(checked: boolean) {
    setPricing((current) => {
      if (!current) return current;
      // Snapshot legado não tem dados fiscais: herda o perfil atual.
      if (checked && !current.regime && profile) {
        return { ...pricingWithProfile(current, profile, rates), taxesEnabled: true };
      }
      return { ...current, taxesEnabled: checked };
    });
  }

  async function selectMarketplace(id: number) {
    if (id === 0) {
      setPricing((current) => (current ? { ...current, marketplace: null } : current));
      return;
    }
    try {
      clearError();
      const snapshot = await LedgerService.GetMarketplaceSnapshot(id);
      setPricing((current) => (current ? { ...current, marketplace: snapshot } : current));
    } catch (e) {
      setActionError(e);
    }
  }

  async function selectSalesChannel(id: number) {
    setSimulationChannelId(id);
    const channel = salesChannels.find((item) => item.id === id) ?? null;
    if (!channel) {
      await selectMarketplace(0);
      return;
    }
    if (channel.channelType === SalesChannelType.SalesChannelMarketplace) {
      await selectMarketplace(channel.marketplaceId);
    } else {
      await selectMarketplace(0);
    }
  }

  function updateMarketplaceInput(key: string, value: string | number | boolean) {
    setPricing((current) => {
      if (!current?.marketplace) return current;
      const inputs = { ...current.marketplace.inputs } as Record<string, unknown>;
      inputs[key] = value;
      return {
        ...current,
        marketplace: {
          ...current.marketplace,
          inputs: inputs as unknown as MarketplaceInputs,
        },
      };
    });
  }

  function changeRate(id: number) {
    const rate = rateOptions.find((item) => item.id === id) ?? null;
    setPricing((current) => (current ? pricingWithRate(current, rate) : current));
  }

  function changeFailure(value: BasisPoints) {
    setFailure(value);
    setPricing((current) =>
      current ? { ...current, failureRate: value } : current,
    );
  }

  function changeNCM(value: string) {
    setPricing((current) => (current ? { ...current, ncm: value } : current));
  }

  function changeNCMReduction(value: NCMReduction) {
    setPricing((current) => (current ? { ...current, ncmReduction: value } : current));
  }

  function refreshPricing() {
    if (!profile) return;
    const current = pricing;
    let initial = defaultPricing(profile, rates);
    if (current) {
      initial = {
        ...initial,
        failureRate: current.failureRate,
        ncm: current.ncm,
        ncmReduction: current.ncmReduction,
        marketplace: current.marketplace,
      };
    }
    setPricing(initial);
    setFailure(initial.failureRate);

  }

  function buildProduct(): ProductEditor {
    const currentPricing = pricing ?? emptyPricing();
    return {
      id: productId ?? 0,
      name: name.trim(),
      printerId,
      tariffId,
      marginPercent: margin,
      filaments: plates.map((p) => ({
        filamentId: p.filamentId,
        printTime: p.time,
        weightG: parseNum(p.weight) ?? 0,
      })),
      fixedCosts: fixed.map((f) => ({
        categoryId: f.categoryId,
        value: f.value,
      })),
      finalPrice: priceWasAdjusted ? adjustedPrice : 0,
      pricing: {
        ...currentPricing,
        failureRate: failure,
      },
      createdAt: "",
      updatedAt: "",
    };
  }

  async function save() {
    await runExclusive(async () => {
      clearError();
      try {
        await LedgerService.SaveProduct(buildProduct());
        onBack();
      } catch (e) {
        setActionError(e);
      }
    });
  }

  async function createCategory() {
    if (!newCat.name.trim()) return;
    await runExclusive(async () => {
      clearError();
      try {
        const saved = await LedgerService.SaveCostCategory({
          id: 0,
          name: newCat.name.trim(),
          defaultValue: newCat.value,
        });
        setFixed((f) => [
          ...f,
          { categoryId: saved.id, value: newCat.value },
        ]);
        setNewCat({ name: "", value: 0 });
        setNewCatOpen(false);
        lists.reload();
      } catch (e) {
        setActionError(e);
      }
    });
  }

  function pickCategory(i: number, categoryId: number) {
    setFixed((f) =>
      f.map((row, j) =>
        j === i
          ? {
              categoryId,
              value: fixedCostValue(categoryId, categories, row.value),
            }
          : row,
      ),
    );
  }

  const filById = new Map(filaments.map((f) => [f.id, f]));
  const usedColors = Array.from(
    new Map(
      plates
        .map((p) => filById.get(p.filamentId))
        .filter((f): f is Filament => Boolean(f))
        .map((f) => [f.id, { id: f.id, name: f.name, color: f.color }]),
    ).values(),
  );
  const saveLabel = productId
    ? t("productForm.saveChanges")
    : t("productForm.saveProduct");
  const hint =
    name.trim() === ""
      ? t("productForm.needName")
      : !valid
        ? t("productForm.requiredFields")
        : null;
  const finalPrice = result && !result.selected.error ? result.selected.finalPrice : null;

  function marketplaceFieldValue(key: string): string | number | boolean {
    if (!marketplace) return "";
    const record = marketplace.inputs as unknown as Record<string, string | number | boolean>;
    return record[key] ?? "";
  }

  function renderMarketplaceField(field: MarketplaceInputField) {
    const value = marketplaceFieldValue(field.key);
    if (field.type === "select") {
      return (
        <Field key={field.key}>
          <FieldLabel htmlFor={`product-marketplace-${field.key}`}>{field.label}</FieldLabel>
          <NativeSelect
            id={`product-marketplace-${field.key}`}
            value={String(value)}
            onChange={(event) => updateMarketplaceInput(field.key, event.target.value)}
          >
            {(field.options ?? []).map((option) => (
              <option key={option} value={option}>{option}</option>
            ))}
          </NativeSelect>
        </Field>
      );
    }
    if (field.type === "bool") {
      return (
        <Field key={field.key}>
          <FieldLabel htmlFor={`product-marketplace-${field.key}`}>{field.label}</FieldLabel>
          <div className="flex h-9 items-center">
            <Switch
              id={`product-marketplace-${field.key}`}
              checked={Boolean(value)}
              onCheckedChange={(checked) => updateMarketplaceInput(field.key, checked)}
            />
          </div>
        </Field>
      );
    }
    if (field.type === "decimal") {
      return (
        <Field key={field.key}>
          <FieldLabel htmlFor={`product-marketplace-${field.key}`}>{field.label}</FieldLabel>
          <CurrencyInput
            id={`product-marketplace-${field.key}`}
            value={typeof value === "number" ? value : 0}
            onValueChange={(next) => updateMarketplaceInput(field.key, next)}
          />
        </Field>
      );
    }
    return (
      <Field key={field.key}>
        <FieldLabel htmlFor={`product-marketplace-${field.key}`}>{field.label}</FieldLabel>
        <Input
          id={`product-marketplace-${field.key}`}
          inputMode={field.type === "int" ? "numeric" : "text"}
          value={String(value)}
          onChange={(event) => {
            const raw = event.target.value;
            if (field.type === "int") {
              const parsed = parseNum(raw);
              updateMarketplaceInput(field.key, parsed === null ? 0 : Math.trunc(parsed));
            } else {
              updateMarketplaceInput(field.key, raw);
            }
          }}
        />
      </Field>
    );
  }

  const breakdown = (
    <CostBreakdown
      result={result}
      locale={locale}
      paymentMethod={simulationPaymentMethod}
    />
  );

  return (
    <Page>
      <PageSection>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="-ml-2 w-fit"
          onClick={onBack}
        >
          <ArrowLeft data-icon="inline-start" aria-hidden="true" />
          {t("products.back")}
        </Button>
        <PageHeader
          title={
            <span className="flex items-center gap-2.5">
              <Package aria-hidden="true" className="size-6 text-muted-foreground" />
              {productId ? t("productForm.title.edit") : t("productForm.title.new")}
            </span>
          }
          description={t("productForm.description")}
        />
      </PageSection>

      {lists.error ? <ErrorBanner>{lists.error}</ErrorBanner> : null}
      {editing.error ? <ErrorBanner>{editing.error}</ErrorBanner> : null}
      {actionError ? <ErrorBanner>{actionError}</ErrorBanner> : null}
      {calcError ? (
        <ErrorBanner>
          {calcError === DENOMINATOR_PT
            ? t("productForm.result.denominatorError")
            : calcError}
        </ErrorBanner>
      ) : null}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_20rem] xl:items-start">
        <div className="@container min-w-0">
          <div className="grid grid-cols-1 items-start gap-5 @min-[960px]:grid-cols-2 @min-[1440px]:grid-cols-3">
          <Card className="order-1">
            <CardHeader>
              <CardTitle>{t("productForm.sections.setup")}</CardTitle>
            </CardHeader>
            <CardContent>
              <FieldGroup className="grid gap-4 md:grid-cols-2">
                <Field className="md:col-span-2">
                  <FieldLabel htmlFor="product-name">
                    {t("productForm.fields.productName")}
                  </FieldLabel>
                  <Input
                    id="product-name"
                    value={name}
                    placeholder={t("productForm.placeholders.productName")}
                    onChange={(e) => setName(e.target.value)}
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="product-printer">
                    {t("productForm.fields.printer")}
                  </FieldLabel>
                  <NativeSelect
                    id="product-printer"
                    value={printerId}
                    onChange={(e) => setPrinterId(Number(e.target.value))}
                  >
                    <option value={0}>{t("common.select")}</option>
                    {printers.map((p: Printer) => (
                      <option key={p.id} value={p.id}>
                        {p.name} · {p.powerWatts} W
                      </option>
                    ))}
                  </NativeSelect>
                </Field>
                <Field>
                  <FieldLabel htmlFor="product-tariff">
                    {t("productForm.fields.tariff")}
                  </FieldLabel>
                  <NativeSelect
                    id="product-tariff"
                    value={tariffId}
                    onChange={(e) => setTariffId(Number(e.target.value))}
                  >
                    <option value={0}>{t("common.select")}</option>
                    {tariffs.map((t: Tariff) => (
                      <option key={t.id} value={t.id}>
                        {t.name} · {brl(t.kwhPrice, locale)}/kWh
                      </option>
                    ))}
                  </NativeSelect>
                </Field>
              </FieldGroup>
            </CardContent>
          </Card>

          <Card className="order-3">
            <CardHeader>
              <CardTitle>{t("productForm.sections.tax")}</CardTitle>
            </CardHeader>
            <CardContent className="@container flex flex-col gap-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-center gap-1.5">
                  <p className="text-sm font-medium">{t("productForm.fields.taxes")}</p>
                  <HelpTooltip>{t("productForm.tax.taxesHint")}</HelpTooltip>
                </div>
                <Switch
                  id="product-taxes"
                  aria-label={t("productForm.fields.taxes")}
                  checked={taxesOn}
                  disabled={!pricing}
                  onCheckedChange={changeTaxes}
                />
              </div>

              {taxesOn && missing.length > 0 ? (
                <div className="flex flex-col gap-1 rounded-lg bg-muted/40 p-3 text-sm">
                  <p className="flex items-start gap-2">
                    <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                    {t("productForm.tax.missing", { fields: missingText })}
                  </p>
                  <p className="text-muted-foreground">{t("productForm.tax.missingHint")}</p>
                </div>
              ) : null}

              <p className="text-sm text-muted-foreground">
                {t("productForm.tax.regime")}:{" "}
                <span className="font-medium text-foreground">{regimeLabel}</span>
                {pricing && hybridActive(pricing) ? ` · ${t("productForm.tax.hybrid")}` : ""}
              </p>

              <FieldGroup className="grid gap-4 sm:grid-cols-2 @min-[42rem]:grid-cols-3">
                <Field>
                  <div className="flex items-center gap-1.5">
                    <FieldLabel htmlFor="product-sales-channel">
                      {t("productForm.fields.salesChannel")}
                    </FieldLabel>
                    <HelpTooltip>{t("productForm.channel.simulationHint")}</HelpTooltip>
                  </div>
                  <NativeSelect
                    id="product-sales-channel"
                    value={simulationChannelId ?? 0}
                    disabled={!pricing}
                    onChange={(e) => void selectSalesChannel(Number(e.target.value))}
                  >
                    {salesChannels.map((channel) => (
                      <option key={`${channel.channelType}:${channel.id}`} value={channel.id}>
                        {channel.channelType === SalesChannelType.SalesChannelDirect
                          ? t("fiscal.directChannel")
                          : channel.name}
                      </option>
                    ))}
                  </NativeSelect>
                </Field>

                <Field>
                  <div className="flex items-center gap-1.5">
                    <FieldLabel htmlFor="product-payment-method">
                      {t("productForm.fields.paymentMethod")}
                    </FieldLabel>
                    <HelpTooltip>
                      {t("productForm.channel.paymentMethodSimulationHint")}
                    </HelpTooltip>
                  </div>
                  <NativeSelect
                    id="product-payment-method"
                    value={simulationPaymentMethodId}
                    disabled={!pricing || paymentMethods.length === 0}
                    onChange={(e) => setSimulationPaymentMethodId(Number(e.target.value))}
                  >
                    <option value={0}>{t("common.select")}</option>
                    {paymentMethods.map((method) => (
                      <option key={method.id} value={method.id}>
                        {method.name}
                      </option>
                    ))}
                  </NativeSelect>
                </Field>

                {marketplace ? (marketplace.fields ?? []).map(renderMarketplaceField) : null}

                {pricing?.regime === TaxRegime.RegimeSimples && !pricing.hybridEnabled ? (
                  <Field>
                    <FieldLabel htmlFor="product-rate">{t("productForm.fields.rate")}</FieldLabel>
                    <NativeSelect
                      id="product-rate"
                      value={pricing?.fiscalRateId ?? 0}
                      disabled={!pricing}
                      onChange={(e) => changeRate(Number(e.target.value))}
                    >
                      <option value={0}>{t("common.select")}</option>
                      {rateOptions.map((rate) => (
                        <option key={rate.id} value={rate.id}>
                          {rate.name} · {pct(rate.rate, locale)}
                        </option>
                      ))}
                    </NativeSelect>
                  </Field>
                ) : null}
              </FieldGroup>

              <Collapsible>
                <CollapsibleTrigger asChild>
                  <Button
                    type="button"
                    variant="outline"
                    size="lg"
                    className="w-full justify-between [&[data-state=open]_svg]:rotate-180 sm:w-auto"
                  >
                    {t("productForm.tax.advanced")}
                    <ChevronDown aria-hidden="true" className="transition-transform" />
                  </Button>
                </CollapsibleTrigger>
                <CollapsibleContent>
                  <FieldGroup className="mt-4 grid gap-4 border-t border-border pt-4 sm:grid-cols-2">
                    <Field>
                      <FieldLabel htmlFor="product-ncm">{t("productForm.fields.ncm")}</FieldLabel>
                      <Input
                        id="product-ncm"
                        value={pricing?.ncm ?? ""}
                        onChange={(e) => changeNCM(e.target.value)}
                        placeholder="3926.90.90"
                      />
                    </Field>
                    <Field>
                      <div className="flex items-center gap-1.5">
                        <FieldLabel htmlFor="product-ncm-reduction">
                          {t("productForm.fields.ncmReduction")}
                        </FieldLabel>
                        <HelpTooltip>{t("productForm.tax.ncmHint")}</HelpTooltip>
                      </div>
                      <NativeSelect
                        id="product-ncm-reduction"
                        value={pricing?.ncmReduction ?? NCMReduction.NCMStandard}
                        onChange={(e) => changeNCMReduction(e.target.value as NCMReduction)}
                      >
                        <option value={NCMReduction.NCMStandard}>
                          {t("productForm.options.ncmStandard")}
                        </option>
                        <option value={NCMReduction.NCMReduced60}>
                          {t("productForm.options.ncmReduced60")}
                        </option>
                        <option value={NCMReduction.NCMExempt}>
                          {t("productForm.options.ncmExempt")}
                        </option>
                      </NativeSelect>
                    </Field>
                  </FieldGroup>

                  <div className="mt-4 grid gap-2 rounded-lg bg-muted/30 p-3 text-sm sm:grid-cols-2">
                    <p>
                      {t("productForm.tax.meiDas")}: {brl(pricing?.dasMonthlyMei ?? 0, locale)}
                    </p>
                    <p>
                      {t("productForm.tax.hours")}:{" "}
                      {(pricing?.productiveHoursMonth ?? 0).toLocaleString(locale)}
                    </p>
                    <p>
                      {t("productForm.tax.rateLabel")}:{" "}
                      {pricing && pricing.fiscalRate > 0 ? pct(pricing.fiscalRate, locale) : "—"}
                    </p>
                    <p>
                      {t("productForm.tax.cbs")}: {pct(pricing?.cbsRate ?? 0, locale)}
                    </p>
                    <p>
                      {t("productForm.tax.ibs")}: {pct(pricing?.ibsRate ?? 0, locale)}
                    </p>
                    <p>
                      {t("productForm.tax.reducedDas")}: {pct(pricing?.reducedDasRate ?? 0, locale)}
                    </p>
                    <p>
                      {t("productForm.tax.credit")}: {pct(pricing?.inputCreditPercent ?? 0, locale)}
                    </p>
                  </div>

                  {productId ? (
                    <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                      <p className="text-sm text-muted-foreground">{t("productForm.tax.snapshot")}</p>
                      <Button type="button" variant="outline" size="lg" onClick={refreshPricing}>
                        {t("productForm.tax.refresh")}
                      </Button>
                    </div>
                  ) : null}
                </CollapsibleContent>
              </Collapsible>
            </CardContent>
          </Card>

          <Card className="order-4 @min-[960px]:order-5 @min-[960px]:col-span-full @min-[1440px]:order-4 @min-[1440px]:col-span-2">
            <CardHeader>
              <CardTitle>{t("productForm.sections.filaments")}</CardTitle>
            </CardHeader>
            <CardContent>
              <TableSurface className="overflow-hidden">
                <Table className="min-w-[44rem]">
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t("productForm.fields.filament")}</TableHead>
                      <TableHead className="w-32">
                        <span className="inline-flex items-center gap-1.5">
                          {t("productForm.fields.duration")}
                          <HelpTooltip>{t("productForm.printTimeHint")}</HelpTooltip>
                        </span>
                      </TableHead>
                      <TableHead className="w-32">{t("productForm.fields.weight")}</TableHead>
                      <TableHead className="w-14" />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {plates.map((p, i) => {
                      const fil = filById.get(p.filamentId);
                      const printTimeValid = isValidPrintDuration(p.time);
                      const rowTouched =
                        p.filamentId !== 0 || p.time !== "" || p.weight !== "";
                      const invalidTime = p.time !== "" && !printTimeValid;
                      const invalidWeight =
                        p.weight !== "" && (parseNum(p.weight) ?? 0) <= 0;
                      return (
                        <TableRow key={i}>
                          <TableCell className="whitespace-normal">
                            <div className="flex min-w-0 items-center gap-2">
                              <ColorSwatch color={fil?.color} />
                              <SearchCombobox
                                id={`product-filament-${i}`}
                                label={`${t("productForm.fields.filament")} ${i + 1}`}
                                invalid={rowTouched && p.filamentId === 0}
                                selectedId={p.filamentId}
                                options={filaments.map((f: Filament) => ({
                                  id: f.id,
                                  label: f.name,
                                  description: `${f.material ? `${f.material} · ` : ""}${brl(f.pricePerKg, locale)}/kg`,
                                }))}
                                placeholder={t("productForm.options.chooseFilament")}
                                emptyLabel={t("productForm.options.noFilamentsFound")}
                                onSelect={(filamentId) =>
                                  setPlates((ps) =>
                                    ps.map((row, j) =>
                                      j === i ? { ...row, filamentId } : row,
                                    ),
                                  )
                                }
                              />
                            </div>
                          </TableCell>
                          <TableCell>
                            <Input
                              id={`product-duration-${i}`}
                              aria-label={`${t("productForm.fields.duration")} ${i + 1}`}
                              aria-invalid={invalidTime}
                              value={p.time}
                              placeholder="1h57m"
                              spellCheck={false}
                              onChange={(e) =>
                                setPlates((ps) =>
                                  ps.map((row, j) =>
                                    j === i
                                      ? { ...row, time: e.target.value }
                                      : row,
                                  ),
                                )
                              }
                            />
                          </TableCell>
                          <TableCell>
                            <Input
                              id={`product-weight-${i}`}
                              inputMode="decimal"
                              aria-label={`${t("productForm.fields.weight")} ${i + 1}`}
                              aria-invalid={invalidWeight}
                              value={p.weight}
                              placeholder="35"
                              onChange={(e) =>
                                setPlates((ps) =>
                                  ps.map((row, j) =>
                                    j === i
                                      ? { ...row, weight: e.target.value }
                                      : row,
                                  ),
                                )
                              }
                            />
                          </TableCell>
                          <TableCell>
                            <div className="flex justify-end">
                              <IconButton
                                type="button"
                                variant="destructive"
                                size="icon-lg"
                                label={`${t("productForm.removeFilament")} ${i + 1}`}
                                onClick={() =>
                                  setPlates((ps) => ps.filter((_, j) => j !== i))
                                }
                              >
                                <Trash2 aria-hidden="true" />
                              </IconButton>
                            </div>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                    <TableRow className="hover:bg-transparent">
                      <TableCell colSpan={4} className="p-3">
                        <Button
                          type="button"
                          variant="outline"
                          size="lg"
                          className="w-full"
                          onClick={() =>
                            setPlates((ps) => [...ps, { ...emptyPlate }])
                          }
                        >
                          <Plus data-icon="inline-start" aria-hidden="true" />
                          {t("productForm.addFilament")}
                        </Button>
                      </TableCell>
                    </TableRow>
                  </TableBody>
                </Table>
              </TableSurface>
              {plates.length === 0 ? (
                <p className="mt-2 text-sm text-muted-foreground">
                  {t("productForm.needFilament")}
                </p>
              ) : null}
            </CardContent>
          </Card>

          <Card className="order-5 @min-[960px]:order-4 @min-[1440px]:order-5">
            <CardHeader>
              <CardTitle className="flex items-center gap-1.5">
                {t("productForm.sections.fixedCosts")}
                <HelpTooltip>{t("productForm.fixedCostsHint")}</HelpTooltip>
              </CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              <TableSurface className="overflow-hidden">
                <Table className="min-w-[34rem]">
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t("productForm.fields.category")}</TableHead>
                      <TableHead className="w-32">{t("productForm.fields.fixedCost")}</TableHead>
                      <TableHead className="w-14" />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {fixed.map((f, i) => (
                      <TableRow key={i}>
                        <TableCell className="whitespace-normal">
                          <NativeSelect
                            id={`product-category-${i}`}
                            aria-label={`${t("productForm.fields.category")} ${i + 1}`}
                            value={f.categoryId}
                            onChange={(e) =>
                              pickCategory(i, Number(e.target.value))
                            }
                          >
                            <option value={0}>
                              {t("productForm.options.chooseCategory")}
                            </option>
                            {categories.map((c: CostCategory) => (
                              <option key={c.id} value={c.id}>
                                {c.name}
                              </option>
                            ))}
                          </NativeSelect>
                        </TableCell>
                        <TableCell>
                          <CurrencyInput
                            id={`product-fixed-cost-${i}`}
                            aria-label={`${t("productForm.fields.fixedCost")} ${i + 1}`}
                            value={f.value}
                            placeholder="0,00"
                            onValueChange={(value) =>
                              setFixed((fs) =>
                                fs.map((row, j) => (j === i ? { ...row, value } : row)),
                              )
                            }
                          />
                        </TableCell>
                        <TableCell>
                          <div className="flex justify-end">
                            <IconButton
                              type="button"
                              variant="destructive"
                              size="icon-lg"
                              label={`${t("productForm.removeCost")} ${i + 1}`}
                              onClick={() =>
                                setFixed((fs) => fs.filter((_, j) => j !== i))
                              }
                            >
                              <Trash2 aria-hidden="true" />
                            </IconButton>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                    <TableRow className="hover:bg-transparent">
                      <TableCell colSpan={3} className="p-3">
                        <Button
                          type="button"
                          variant="outline"
                          size="lg"
                          className="w-full"
                          onClick={() =>
                            setFixed((fs) => [...fs, { categoryId: 0, value: 0 }])
                          }
                        >
                          <Plus data-icon="inline-start" aria-hidden="true" />
                          {t("productForm.addCost")}
                        </Button>
                      </TableCell>
                    </TableRow>
                  </TableBody>
                </Table>
              </TableSurface>

              <Collapsible open={newCatOpen} onOpenChange={setNewCatOpen}>
                <CollapsibleTrigger asChild>
                  <Button
                    type="button"
                    variant="outline"
                    size="lg"
                    className="w-full justify-between [&[data-state=open]_svg]:rotate-180 sm:w-auto"
                  >
                    {t("productForm.fields.newCategory")}
                    <ChevronDown
                      aria-hidden="true"
                      className="transition-transform"
                    />
                  </Button>
                </CollapsibleTrigger>
                <CollapsibleContent>
                  <FieldGroup className="mt-4 grid gap-4 border-t border-border pt-4 sm:grid-cols-[minmax(0,1fr)_10rem_auto] sm:items-end">
                    <Field>
                      <FieldLabel htmlFor="product-new-category">
                        {t("productForm.fields.newCategory")}
                      </FieldLabel>
                      <Input
                        id="product-new-category"
                        value={newCat.name}
                        placeholder={t("productForm.placeholders.newCategory")}
                        onChange={(e) =>
                          setNewCat((c) => ({ ...c, name: e.target.value }))
                        }
                      />
                    </Field>
                    <Field>
                      <FieldLabel htmlFor="product-new-category-value">
                        {t("productForm.fields.defaultValue")}
                      </FieldLabel>
                      <CurrencyInput
                        id="product-new-category-value"
                        value={newCat.value}
                        placeholder="0,00"
                        onValueChange={(value) => setNewCat((c) => ({ ...c, value }))}
                      />
                    </Field>
                    <Button
                      type="button"
                      variant="outline"
                      size="lg"
                      onClick={createCategory}
                      disabled={!newCat.name.trim() || busy}
                    >
                      {t("productForm.createAndAddCategory")}
                    </Button>
                  </FieldGroup>
                </CollapsibleContent>
              </Collapsible>
            </CardContent>
          </Card>

          <Card className="order-2">
            <CardHeader>
              <CardTitle className="flex items-center gap-1.5">
                {t("productForm.sections.price")}
                <HelpTooltip>{t("productForm.finalPriceFormula")}</HelpTooltip>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <FieldGroup className="grid gap-4 sm:grid-cols-2">
                <Field>
                  <FieldLabel htmlFor="product-margin">
                    {t("productForm.fields.margin")}
                  </FieldLabel>
                  <PercentInput
                    id="product-margin"
                    value={margin}
                    placeholder={t("productForm.placeholders.margin")}
                    onValueChange={changeMargin}
                  />
                </Field>
                <Field data-invalid={!failureValid || undefined}>
                  <FieldLabel htmlFor="product-failure">{t("productForm.fields.failure")}</FieldLabel>
                  <PercentInput
                    id="product-failure"
                    aria-invalid={!failureValid || undefined}
                    value={failure}
                    onValueChange={changeFailure}
                    placeholder="0,00"
                  />
                </Field>
                <Field
                  className="sm:col-span-2"
                  data-invalid={
                    (priceWasAdjusted && !adjustedPriceValid) || undefined
                  }
                >
                  <FieldLabel htmlFor="product-adjusted-price">
                    {t("productForm.fields.adjustedPrice")}
                  </FieldLabel>
                  <CurrencyInput
                    id="product-adjusted-price"
                    value={adjustedPrice}
                    placeholder={t("productForm.placeholders.adjustedPrice")}
                    aria-invalid={priceWasAdjusted && !adjustedPriceValid}
                    onValueChange={changeAdjustedPrice}
                  />
                </Field>
              </FieldGroup>
            </CardContent>
          </Card>
          </div>
        </div>

        <aside className="min-w-0 max-xl:hidden xl:sticky xl:top-6">
          <Card>
            <CardHeader>
              <CardTitle>{t("productForm.summary.title")}</CardTitle>
              {usedColors.length > 0 ? (
                <CardAction>
                  <FilamentColors filaments={usedColors} />
                </CardAction>
              ) : null}
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              {calculating ? (
                <StatusText code="info">{t("productForm.summary.calculating")}</StatusText>
              ) : null}
              {breakdown}
              {hint ? (
                <p className="text-sm text-muted-foreground" role="status">
                  {hint}
                </p>
              ) : null}
              <Button
                type="button"
                variant="cta"
                size="lg"
                className="w-full"
                disabled={!canSave || busy}
                onClick={save}
              >
                {saveLabel}
              </Button>
            </CardContent>
          </Card>
        </aside>
      </div>

      <div className="sticky bottom-0 z-10 -mx-4 border-t border-border bg-background/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8 print:hidden xl:hidden">
        <div className="flex flex-wrap items-center gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-xs text-muted-foreground">
              {t("productForm.result.finalPrice")}
            </p>
            <p className="truncate text-lg font-semibold tabular-nums text-cta">
              {finalPrice !== null ? brl(finalPrice, locale) : "—"}
            </p>
          </div>
          <Popover>
            <PopoverTrigger asChild>
              <Button
                type="button"
                variant="outline"
                size="lg"
              >
                {t("productForm.summary.title")}
              </Button>
            </PopoverTrigger>
            <PopoverContent
              side="top"
              align="end"
              className="w-96 max-w-[calc(100vw-2rem)]"
            >
              {calculating ? (
                <StatusText code="info">{t("productForm.summary.calculating")}</StatusText>
              ) : null}
              {breakdown}
              {hint ? (
                <p className="text-sm text-muted-foreground" role="status">
                  {hint}
                </p>
              ) : null}
            </PopoverContent>
          </Popover>
          <Button
            type="button"
            variant="cta"
            size="lg"
            disabled={!canSave || busy}
            onClick={save}
          >
            {saveLabel}
          </Button>
        </div>
      </div>
    </Page>
  );
}
