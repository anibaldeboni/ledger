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
  type Marketplace,
  type MarketplaceInputField,
  type MarketplaceInputs,
  type PricingSnapshot,
  type Printer,
  type QuoteEditor,
  type SalesChannel,
  type Tariff,
} from "../../bindings/ledger/internal/domain/models";
import { ColorSwatch } from "../components/color-swatch";
import { CurrencyInput } from "../components/currency-input";
import { ErrorBanner } from "../components/error-banner";
import { FilamentColors } from "../components/filament-colors";
import { IconButton } from "../components/icon-button";
import { Page, PageSection } from "../components/page";
import { PageHeader } from "../components/page-header";
import { PercentInput } from "../components/percent-input";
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
import { Tooltip, TooltipContent, TooltipTrigger } from "../components/ui/tooltip";
import { NativeSelect } from "../components/ui/native-select";
import { Switch } from "../components/ui/switch";
import {
  defaultPricing,
  hasPricingSnapshot,
  hybridActive,
  legacyPricing,
  pricingMissing,
  pricingWithChannel,
  pricingWithProfile,
  pricingWithRate,
} from "../lib/fiscal";
import { brl, parseNum, pct } from "../lib/format";
import type { BasisPoints, Cents } from "../lib/money";
import { useActionError, useAsync, useSubmission } from "../lib/hooks";
import { isValidPrintDuration } from "../lib/print-time";
import { fixedCostValue } from "../lib/quote-fixed-cost";
import { ArrowLeft, Calculator, ChevronDown, CircleAlert, Plus, Trash2 } from "lucide-react";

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
  onSelectChannel,
}: {
  result: Costs | null;
  locale: string;
  onSelectChannel: (id: number) => void;
}) {
  const { t } = useTranslation();
  if (!result) {
    return (
      <p className="text-sm text-muted-foreground">
        {t("quoteForm.summary.pending")}
      </p>
    );
  }

  const selected = result.selected;
  if (selected.error) {
    return (
      <p className="text-sm text-muted-foreground">
        {selected.error === DENOMINATOR_PT
          ? t("quoteForm.result.denominatorError")
          : selected.error}
      </p>
    );
  }

  const channelName = selected.id === 0 ? t("fiscal.directChannel") : selected.name;
  const estimatedTaxes = selected.taxes + result.meiDas;
  const feeItems = selected.feeItems ?? [];
  const marketplaceMode = (selected.marketplaceId ?? 0) > 0;
  const rows: { label: string; value: number; strong?: boolean }[] = [
    { label: t("quoteForm.result.filament"), value: result.filament },
    { label: t("quoteForm.result.energy"), value: result.energy },
    { label: t("quoteForm.result.amortization"), value: result.amortization },
    { label: t("quoteForm.result.maintenance"), value: result.maintenance },
    { label: t("quoteForm.result.extras"), value: result.extras },
    { label: t("quoteForm.result.failure"), value: result.failure },
  ];
  if (result.meiDas > 0) {
    rows.push({ label: t("quoteForm.result.meiDas"), value: result.meiDas });
  }
  rows.push({ label: t("quoteForm.result.productionCost"), value: result.productionCost, strong: true });
  if (result.credit > 0) {
    rows.push({ label: t("quoteForm.result.credit"), value: -result.credit });
    rows.push({ label: t("quoteForm.result.netProductionCost"), value: result.netProductionCost, strong: true });
  }
  if (feeItems.length > 0) {
    rows.push(...feeItems.map((item) => ({
      label: item.detail ? `${item.label} (${item.detail})` : item.label,
      value: item.amountCents,
    })));
  } else {
    rows.push({ label: t("quoteForm.result.commission"), value: selected.commission });
    rows.push({ label: t("quoteForm.result.fixedFee"), value: selected.fixedFee });
    if (selected.freight > 0) {
      rows.push({ label: t("quoteForm.result.freight"), value: selected.freight });
    }
  }
  if (selected.das > 0) {
    rows.push({ label: t("quoteForm.result.das"), value: selected.das });
  }
  if (selected.cbs > 0) {
    rows.push({ label: t("quoteForm.result.cbs"), value: selected.cbs });
  }
  if (selected.ibs > 0) {
    rows.push({ label: t("quoteForm.result.ibs"), value: selected.ibs });
  }
  rows.push({ label: t("quoteForm.result.profit"), value: selected.profit });

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-baseline justify-between gap-4">
        <span className="text-sm font-medium">{t("quoteForm.result.finalPrice")}</span>
        <span className="text-2xl font-semibold tabular-nums text-cta">
          {brl(selected.finalPrice, locale)}
        </span>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <p className="text-xs text-muted-foreground">{t("quoteForm.summary.netProfit")}</p>
          <p className="text-base font-semibold tabular-nums">{brl(selected.profit, locale)}</p>
        </div>
        <div>
          <p className="text-xs text-muted-foreground">{t("quoteForm.summary.realMargin")}</p>
          <p className="text-base font-semibold tabular-nums">
            {pct(selected.realMarginPercent, locale)}
          </p>
        </div>
      </div>
      <p className="text-sm text-muted-foreground">
        {t("quoteForm.summary.estimatedTaxes")}: {brl(estimatedTaxes, locale)}
      </p>
      <p className="text-sm text-muted-foreground">
        {t("quoteForm.result.channel", { name: channelName })}
      </p>

      {selected.fixedFeeWarning ? (
        <div className="flex items-start gap-2 rounded-lg bg-muted/40 p-3 text-sm">
          <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <p>{t("quoteForm.result.fixedFeeWarning")}</p>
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
            {t("quoteForm.summary.breakdown")}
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

      {!marketplaceMode && result.channels && result.channels.length > 0 ? (
        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium">{t("quoteForm.summary.comparison")}</p>
          <p className="text-xs text-muted-foreground">{t("quoteForm.summary.comparisonHint")}</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {result.channels.map((channel) => {
              const active = channel.id === selected.id;
              const name = channel.id === 0 ? t("fiscal.directChannel") : channel.name;
              return (
                <button
                  key={`${channel.id}-${channel.name}`}
                  type="button"
                  aria-pressed={active}
                  title={channel.error || undefined}
                  className={`flex flex-col gap-1 rounded-lg p-2.5 text-left text-sm ring-1 transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none motion-reduce:transition-none ${
                    active
                      ? "bg-muted/60 ring-primary"
                      : "bg-card ring-foreground/10 hover:bg-muted/30"
                  }`}
                  onClick={() => onSelectChannel(channel.id)}
                >
                  <span className="flex items-center justify-between gap-2">
                    <span className="truncate font-medium">{name}</span>
                    {channel.fixedFeeWarning ? (
                      <CircleAlert
                        aria-hidden="true"
                        className="size-4 shrink-0 text-muted-foreground"
                      />
                    ) : null}
                  </span>
                  <span className="tabular-nums">
                    {channel.error ? "—" : brl(channel.finalPrice, locale)}
                  </span>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {channel.error
                      ? t("quoteForm.summary.channelError")
                      : `${t("quoteForm.summary.netProfit")}: ${brl(channel.profit, locale)}`}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      ) : null}
    </div>
  );
}

export default function QuoteForm({
  quoteId,
  onBack,
}: {
  quoteId?: number;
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
        LedgerService.ListMarketplaces(),
      ] as const),
    [],
  );
  const editing = useAsync(
    () => (quoteId ? LedgerService.GetQuote(quoteId) : Promise.resolve(null)),
    [quoteId],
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
  const [freight, setFreight] = useState<Cents>(0);
  const [result, setResult] = useState<Costs | null>(null);
  const [calculating, setCalculating] = useState(false);
  const [newCat, setNewCat] = useState({ name: "", value: 0 as Cents });
  const [newCatOpen, setNewCatOpen] = useState(false);

  // Pré-preenche a partir do orçamento carregado (edição).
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
    const savedPricing = hasPricingSnapshot(q.pricing) ? q.pricing : legacyPricing();
    setPricing(savedPricing);
    setFailure(savedPricing.failureRate);
    setFreight(savedPricing.marketplace?.inputs.freightTableCents ?? savedPricing.channel.sellerFreight);
  }, [editing.data]);

  // Orçamento novo: parte do perfil fiscal global.
  useEffect(() => {
    if (quoteId !== undefined || pricing !== null || !lists.data) return;
    const profile = lists.data[4];
    if (!profile) return;
    const initial = defaultPricing(profile, lists.data[5] ?? []);
    setPricing(initial);
    setFailure(initial.failureRate);
    setFreight(initial.channel.sellerFreight);
  }, [quoteId, pricing, lists.data]);

  const printers = lists.data?.[0] ?? [];
  const tariffs = lists.data?.[1] ?? [];
  const filaments = lists.data?.[2] ?? [];
  const categories = lists.data?.[3] ?? [];
  const profile: FiscalProfile | undefined = lists.data?.[4];
  const rates: FiscalRate[] = lists.data?.[5] ?? [];
  const channels: SalesChannel[] = lists.data?.[6] ?? [];
  const marketplaces: Marketplace[] = lists.data?.[7] ?? [];
  const marketplace = pricing?.marketplace ?? null;
  const marketplaceId = marketplace?.marketplaceId ?? 0;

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
    result !== null &&
    result.selected.error === "" &&
    calcError === null;

  // Cálculo só é possível com insumos válidos; margem negativa é permitida em
  // orçamentos já salvos (preço ajustado com prejuízo), nunca em um novo.
  const canCalculate = margin < 10000 && (margin > 0 || quoteId !== undefined);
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
          const costs = await LedgerService.CalculateQuote(buildQuote());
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
    if (!pricing) return;
    if (id === 0) {
      setPricing({ ...pricing, marketplace: null });
      return;
    }
    try {
      clearError();
      const snapshot = await LedgerService.GetMarketplaceSnapshot(id);
      setPricing({ ...pricing, marketplace: snapshot });
      setFreight(snapshot.inputs.freightTableCents);
    } catch (e) {
      setActionError(e);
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

  function selectChannel(id: number) {
    if (pricing && id === pricing.channel.id && id !== 0) return;
    const channel = channels.find((item) => item.id === id) ?? null;
    setPricing((current) => (current ? pricingWithChannel(current, channel) : current));
    setFreight(channel?.sellerFreight ?? 0);
  }

  function changeRate(id: number) {
    const rate = rateOptions.find((item) => item.id === id) ?? null;
    setPricing((current) => (current ? pricingWithRate(current, rate) : current));
  }

  function changeFreight(value: Cents) {
    setFreight(value);
    setPricing((current) => {
      if (!current) return current;
      const next = {
        ...current,
        channel: { ...current.channel, sellerFreight: value },
      };
      if (current.marketplace) {
        next.marketplace = {
          ...current.marketplace,
          inputs: { ...current.marketplace.inputs, freightTableCents: value },
        };
      }
      return next;
    });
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
    const channelId = current?.channel.id ?? 0;
    let initial = defaultPricing(profile, rates);
    if (channelId !== 0) {
      const channel = channels.find((item) => item.id === channelId);
      if (channel) initial = pricingWithChannel(initial, channel);
    }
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
    setFreight(initial.channel.sellerFreight);
  }

  function buildQuote(): QuoteEditor {
    const currentPricing = pricing ?? legacyPricing();
    return {
      id: quoteId ?? 0,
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
        await LedgerService.SaveQuote(buildQuote());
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
  const saveLabel = quoteId
    ? t("quoteForm.saveChanges")
    : t("quoteForm.saveQuote");
  const hint =
    name.trim() === ""
      ? t("quoteForm.needName")
      : !valid
        ? t("quoteForm.requiredFields")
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
          <FieldLabel htmlFor={`quote-marketplace-${field.key}`}>{field.label}</FieldLabel>
          <NativeSelect
            id={`quote-marketplace-${field.key}`}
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
          <FieldLabel htmlFor={`quote-marketplace-${field.key}`}>{field.label}</FieldLabel>
          <div className="flex h-9 items-center">
            <Switch
              id={`quote-marketplace-${field.key}`}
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
          <FieldLabel htmlFor={`quote-marketplace-${field.key}`}>{field.label}</FieldLabel>
          <CurrencyInput
            id={`quote-marketplace-${field.key}`}
            value={typeof value === "number" ? value : 0}
            onValueChange={(next) => updateMarketplaceInput(field.key, next)}
          />
        </Field>
      );
    }
    return (
      <Field key={field.key}>
        <FieldLabel htmlFor={`quote-marketplace-${field.key}`}>{field.label}</FieldLabel>
        <Input
          id={`quote-marketplace-${field.key}`}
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
    <CostBreakdown result={result} locale={locale} onSelectChannel={selectChannel} />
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
          {t("quotes.back")}
        </Button>
        <PageHeader
          title={
            <span className="flex items-center gap-2.5">
              <Calculator aria-hidden="true" className="size-6 text-muted-foreground" />
              {quoteId ? t("quoteForm.title.edit") : t("quoteForm.title.new")}
            </span>
          }
          description={t("quoteForm.description")}
        />
      </PageSection>

      {lists.error ? <ErrorBanner>{lists.error}</ErrorBanner> : null}
      {editing.error ? <ErrorBanner>{editing.error}</ErrorBanner> : null}
      {actionError ? <ErrorBanner>{actionError}</ErrorBanner> : null}
      {calcError ? (
        <ErrorBanner>
          {calcError === DENOMINATOR_PT
            ? t("quoteForm.result.denominatorError")
            : calcError}
        </ErrorBanner>
      ) : null}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_20rem] xl:items-start">
        <div className="flex min-w-0 flex-col gap-5">
          <Card>
            <CardHeader>
              <CardTitle>{t("quoteForm.sections.setup")}</CardTitle>
            </CardHeader>
            <CardContent>
              <FieldGroup className="grid gap-4 md:grid-cols-2">
                <Field className="md:col-span-2">
                  <FieldLabel htmlFor="quote-name">
                    {t("quoteForm.fields.quoteName")}
                  </FieldLabel>
                  <Input
                    id="quote-name"
                    value={name}
                    placeholder={t("quoteForm.placeholders.quoteName")}
                    onChange={(e) => setName(e.target.value)}
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="quote-printer">
                    {t("quoteForm.fields.printer")}
                  </FieldLabel>
                  <NativeSelect
                    id="quote-printer"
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
                  <FieldLabel htmlFor="quote-tariff">
                    {t("quoteForm.fields.tariff")}
                  </FieldLabel>
                  <NativeSelect
                    id="quote-tariff"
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

          <Card>
            <CardHeader>
              <CardTitle>{t("quoteForm.sections.tax")}</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-medium">{t("quoteForm.fields.taxes")}</p>
                  <p className="text-sm text-muted-foreground">{t("quoteForm.tax.taxesHint")}</p>
                </div>
                <Switch
                  id="quote-taxes"
                  aria-label={t("quoteForm.fields.taxes")}
                  checked={taxesOn}
                  disabled={!pricing}
                  onCheckedChange={changeTaxes}
                />
              </div>

              {taxesOn && missing.length > 0 ? (
                <div className="flex flex-col gap-1 rounded-lg bg-muted/40 p-3 text-sm">
                  <p className="flex items-start gap-2">
                    <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                    {t("quoteForm.tax.missing", { fields: missingText })}
                  </p>
                  <p className="text-muted-foreground">{t("quoteForm.tax.missingHint")}</p>
                </div>
              ) : null}

              <p className="text-sm text-muted-foreground">
                {t("quoteForm.tax.regime")}:{" "}
                <span className="font-medium text-foreground">{regimeLabel}</span>
                {pricing && hybridActive(pricing) ? ` · ${t("quoteForm.tax.hybrid")}` : ""}
              </p>

              <FieldGroup className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                <Field>
                  <FieldLabel htmlFor="quote-marketplace">{t("quoteForm.fields.marketplace")}</FieldLabel>
                  <NativeSelect
                    id="quote-marketplace"
                    value={marketplaceId}
                    disabled={!pricing}
                    onChange={(e) => void selectMarketplace(Number(e.target.value))}
                  >
                    <option value={0}>{t("quoteForm.marketplaceNone")}</option>
                    {marketplaces.map((item) => {
                      const active = item.versions?.find((version) => version.active);
                      return (
                        <option key={item.id} value={item.id}>
                          {item.name}{active ? ` · ${active.label}` : ""}
                        </option>
                      );
                    })}
                  </NativeSelect>
                </Field>

                {!marketplace ? (
                <Field>
                  <FieldLabel htmlFor="quote-channel">{t("quoteForm.fields.channel")}</FieldLabel>
                  <NativeSelect
                    id="quote-channel"
                    value={pricing?.channel.id ?? 0}
                    disabled={!pricing}
                    onChange={(e) => selectChannel(Number(e.target.value))}
                  >
                    <option value={0}>{t("fiscal.directChannel")}</option>
                    {channels.map((channel) => (
                      <option key={channel.id} value={channel.id}>
                        {channel.name} · {pct(channel.commissionPercent, locale)} +{" "}
                        {brl(channel.fixedFee, locale)}
                      </option>
                    ))}
                    {pricing && pricing.channel.id > 0 && !channels.some((c) => c.id === pricing.channel.id) ? (
                      <option value={pricing.channel.id}>{pricing.channel.name}</option>
                    ) : null}
                  </NativeSelect>
                </Field>
                ) : null}

                {marketplace ? (marketplace.fields ?? []).map(renderMarketplaceField) : null}

                {pricing?.regime === TaxRegime.RegimeSimples && !pricing.hybridEnabled ? (
                  <Field>
                    <FieldLabel htmlFor="quote-rate">{t("quoteForm.fields.rate")}</FieldLabel>
                    <NativeSelect
                      id="quote-rate"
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

                {!marketplace ? (
                <Field>
                  <FieldLabel htmlFor="quote-freight">{t("quoteForm.fields.freight")}</FieldLabel>
                  <CurrencyInput
                    id="quote-freight"
                    value={freight}
                    onValueChange={changeFreight}
                    placeholder="0,00"
                  />
                  <p className="text-sm text-muted-foreground">{t("quoteForm.tax.freightHint")}</p>
                </Field>
                ) : null}

                <Field data-invalid={!failureValid || undefined}>
                  <FieldLabel htmlFor="quote-failure">{t("quoteForm.fields.failure")}</FieldLabel>
                  <PercentInput
                    id="quote-failure"
                    aria-invalid={!failureValid || undefined}
                    value={failure}
                    onValueChange={changeFailure}
                    placeholder="0,00"
                  />
                </Field>
              </FieldGroup>

              <Collapsible>
                <CollapsibleTrigger asChild>
                  <Button
                    type="button"
                    variant="outline"
                    size="lg"
                    className="w-full justify-between [&[data-state=open]_svg]:rotate-180 sm:w-auto"
                  >
                    {t("quoteForm.tax.advanced")}
                    <ChevronDown aria-hidden="true" className="transition-transform" />
                  </Button>
                </CollapsibleTrigger>
                <CollapsibleContent>
                  <FieldGroup className="mt-4 grid gap-4 border-t border-border pt-4 sm:grid-cols-2">
                    <Field>
                      <FieldLabel htmlFor="quote-ncm">{t("quoteForm.fields.ncm")}</FieldLabel>
                      <Input
                        id="quote-ncm"
                        value={pricing?.ncm ?? ""}
                        onChange={(e) => changeNCM(e.target.value)}
                        placeholder="3926.90.90"
                      />
                    </Field>
                    <Field>
                      <FieldLabel htmlFor="quote-ncm-reduction">
                        {t("quoteForm.fields.ncmReduction")}
                      </FieldLabel>
                      <NativeSelect
                        id="quote-ncm-reduction"
                        value={pricing?.ncmReduction ?? NCMReduction.NCMStandard}
                        onChange={(e) => changeNCMReduction(e.target.value as NCMReduction)}
                      >
                        <option value={NCMReduction.NCMStandard}>
                          {t("quoteForm.options.ncmStandard")}
                        </option>
                        <option value={NCMReduction.NCMReduced60}>
                          {t("quoteForm.options.ncmReduced60")}
                        </option>
                        <option value={NCMReduction.NCMExempt}>
                          {t("quoteForm.options.ncmExempt")}
                        </option>
                      </NativeSelect>
                      <p className="text-sm text-muted-foreground">{t("quoteForm.tax.ncmHint")}</p>
                    </Field>
                  </FieldGroup>

                  <div className="mt-4 grid gap-2 rounded-lg bg-muted/30 p-3 text-sm sm:grid-cols-2">
                    <p>
                      {t("quoteForm.tax.meiDas")}: {brl(pricing?.dasMonthlyMei ?? 0, locale)}
                    </p>
                    <p>
                      {t("quoteForm.tax.hours")}:{" "}
                      {(pricing?.productiveHoursMonth ?? 0).toLocaleString(locale)}
                    </p>
                    <p>
                      {t("quoteForm.tax.rateLabel")}:{" "}
                      {pricing && pricing.fiscalRate > 0 ? pct(pricing.fiscalRate, locale) : "—"}
                    </p>
                    <p>
                      {t("quoteForm.tax.cbs")}: {pct(pricing?.cbsRate ?? 0, locale)}
                    </p>
                    <p>
                      {t("quoteForm.tax.ibs")}: {pct(pricing?.ibsRate ?? 0, locale)}
                    </p>
                    <p>
                      {t("quoteForm.tax.reducedDas")}: {pct(pricing?.reducedDasRate ?? 0, locale)}
                    </p>
                    <p>
                      {t("quoteForm.tax.credit")}: {pct(pricing?.inputCreditPercent ?? 0, locale)}
                    </p>
                  </div>

                  {quoteId ? (
                    <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                      <p className="text-sm text-muted-foreground">{t("quoteForm.tax.snapshot")}</p>
                      <Button type="button" variant="outline" size="lg" onClick={refreshPricing}>
                        {t("quoteForm.tax.refresh")}
                      </Button>
                    </div>
                  ) : null}
                </CollapsibleContent>
              </Collapsible>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{t("quoteForm.sections.filaments")}</CardTitle>
            </CardHeader>
            <CardContent>
              <TableSurface className="overflow-hidden">
                <Table className="min-w-[44rem]">
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t("quoteForm.fields.filament")}</TableHead>
                      <TableHead className="w-32">{t("quoteForm.fields.duration")}</TableHead>
                      <TableHead className="w-32">{t("quoteForm.fields.weight")}</TableHead>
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
                              <NativeSelect
                                id={`quote-filament-${i}`}
                                aria-label={`${t("quoteForm.fields.filament")} ${i + 1}`}
                                aria-invalid={rowTouched && p.filamentId === 0}
                                value={p.filamentId}
                                onChange={(e) =>
                                  setPlates((ps) =>
                                    ps.map((row, j) =>
                                      j === i
                                        ? {
                                            ...row,
                                            filamentId: Number(e.target.value),
                                          }
                                        : row,
                                    ),
                                  )
                                }
                              >
                                <option value={0}>
                                  {t("quoteForm.options.chooseFilament")}
                                </option>
                                {filaments.map((f: Filament) => (
                                  <option key={f.id} value={f.id}>
                                    {f.name}
                                    {f.material ? ` · ${f.material}` : ""} ·{" "}
                                    {brl(f.pricePerKg, locale)}/kg
                                  </option>
                                ))}
                              </NativeSelect>
                            </div>
                          </TableCell>
                          <TableCell>
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <Input
                                  id={`quote-duration-${i}`}
                                  aria-label={`${t("quoteForm.fields.duration")} ${i + 1}`}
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
                              </TooltipTrigger>
                              <TooltipContent>{t("quoteForm.printTimeHint")}</TooltipContent>
                            </Tooltip>
                          </TableCell>
                          <TableCell>
                            <Input
                              id={`quote-weight-${i}`}
                              inputMode="decimal"
                              aria-label={`${t("quoteForm.fields.weight")} ${i + 1}`}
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
                                label={`${t("quoteForm.removeFilament")} ${i + 1}`}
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
                          {t("quoteForm.addFilament")}
                        </Button>
                      </TableCell>
                    </TableRow>
                  </TableBody>
                </Table>
              </TableSurface>
              {plates.length === 0 ? (
                <p className="mt-2 text-sm text-muted-foreground">
                  {t("quoteForm.needFilament")}
                </p>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{t("quoteForm.sections.fixedCosts")}</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              <p className="text-sm text-muted-foreground">{t("quoteForm.fixedCostsHint")}</p>
              <TableSurface className="overflow-hidden">
                <Table className="min-w-[34rem]">
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t("quoteForm.fields.category")}</TableHead>
                      <TableHead className="w-32">{t("quoteForm.fields.fixedCost")}</TableHead>
                      <TableHead className="w-14" />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {fixed.map((f, i) => (
                      <TableRow key={i}>
                        <TableCell className="whitespace-normal">
                          <NativeSelect
                            id={`quote-category-${i}`}
                            aria-label={`${t("quoteForm.fields.category")} ${i + 1}`}
                            value={f.categoryId}
                            onChange={(e) =>
                              pickCategory(i, Number(e.target.value))
                            }
                          >
                            <option value={0}>
                              {t("quoteForm.options.chooseCategory")}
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
                            id={`quote-fixed-cost-${i}`}
                            aria-label={`${t("quoteForm.fields.fixedCost")} ${i + 1}`}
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
                              label={`${t("quoteForm.removeCost")} ${i + 1}`}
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
                          {t("quoteForm.addCost")}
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
                    {t("quoteForm.fields.newCategory")}
                    <ChevronDown
                      aria-hidden="true"
                      className="transition-transform"
                    />
                  </Button>
                </CollapsibleTrigger>
                <CollapsibleContent>
                  <FieldGroup className="mt-4 grid gap-4 border-t border-border pt-4 sm:grid-cols-[minmax(0,1fr)_10rem_auto] sm:items-end">
                    <Field>
                      <FieldLabel htmlFor="quote-new-category">
                        {t("quoteForm.fields.newCategory")}
                      </FieldLabel>
                      <Input
                        id="quote-new-category"
                        value={newCat.name}
                        placeholder={t("quoteForm.placeholders.newCategory")}
                        onChange={(e) =>
                          setNewCat((c) => ({ ...c, name: e.target.value }))
                        }
                      />
                    </Field>
                    <Field>
                      <FieldLabel htmlFor="quote-new-category-value">
                        {t("quoteForm.fields.defaultValue")}
                      </FieldLabel>
                      <CurrencyInput
                        id="quote-new-category-value"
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
                      {t("quoteForm.createAndAddCategory")}
                    </Button>
                  </FieldGroup>
                </CollapsibleContent>
              </Collapsible>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{t("quoteForm.sections.price")}</CardTitle>
            </CardHeader>
            <CardContent>
              <FieldGroup className="grid gap-4 sm:grid-cols-[14rem_minmax(0,1fr)] sm:items-end">
                <Field>
                  <FieldLabel htmlFor="quote-margin">
                    {t("quoteForm.fields.margin")}
                  </FieldLabel>
                  <PercentInput
                    id="quote-margin"
                    value={margin}
                    placeholder={t("quoteForm.placeholders.margin")}
                    onValueChange={changeMargin}
                  />
                </Field>
                <Field
                  data-invalid={
                    (priceWasAdjusted && !adjustedPriceValid) || undefined
                  }
                >
                  <FieldLabel htmlFor="quote-adjusted-price">
                    {t("quoteForm.fields.adjustedPrice")}
                  </FieldLabel>
                  <CurrencyInput
                    id="quote-adjusted-price"
                    value={adjustedPrice}
                    placeholder={t("quoteForm.placeholders.adjustedPrice")}
                    aria-invalid={priceWasAdjusted && !adjustedPriceValid}
                    onValueChange={changeAdjustedPrice}
                  />
                </Field>
              </FieldGroup>
              <p className="mt-3 text-sm text-muted-foreground">
                {t("quoteForm.finalPriceFormula")}
              </p>
            </CardContent>
          </Card>
        </div>

        <aside className="min-w-0 max-xl:hidden xl:sticky xl:top-6">
          <Card>
            <CardHeader>
              <CardTitle>{t("quoteForm.summary.title")}</CardTitle>
              {usedColors.length > 0 ? (
                <CardAction>
                  <FilamentColors filaments={usedColors} />
                </CardAction>
              ) : null}
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              {calculating ? (
                <StatusText code="info">{t("quoteForm.summary.calculating")}</StatusText>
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
              {t("quoteForm.result.finalPrice")}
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
                {t("quoteForm.summary.title")}
              </Button>
            </PopoverTrigger>
            <PopoverContent
              side="top"
              align="end"
              className="w-96 max-w-[calc(100vw-2rem)]"
            >
              {calculating ? (
                <StatusText code="info">{t("quoteForm.summary.calculating")}</StatusText>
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
