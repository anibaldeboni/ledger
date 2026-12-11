import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { LedgerService } from "../../bindings/ledger";
import {
  type CostCategory,
  type Costs,
  type Filament,
  type Printer,
  type QuoteEditor,
  type Tariff,
} from "../../bindings/ledger/internal/domain/models";
import { PageHeader } from "../components/page-header";
import { ColorSwatch } from "../components/color-swatch";
import { FilamentColors } from "../components/filament-colors";
import { IconButton } from "../components/icon-button";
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
  FieldError,
  FieldGroup,
  FieldLabel,
} from "../components/ui/field";
import { Input } from "../components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "../components/ui/popover";
import { Tooltip, TooltipContent, TooltipTrigger } from "../components/ui/tooltip";
import { NativeSelect } from "../components/ui/native-select";
import { brl, parseNum } from "../lib/format";
import { useActionError, useAsync, useSubmission } from "../lib/hooks";
import { isValidPrintDuration } from "../lib/print-time";
import { fixedCostValue } from "../lib/quote-fixed-cost";
import { marginPercentFromPrice, priceInput } from "../lib/quote-pricing";
import { ArrowLeft, Calculator, ChevronDown, Plus, Trash2 } from "lucide-react";

/** Um "plate": filamento + tempo + peso. */
type PlateForm = { filamentId: number; time: string; weight: string };
type FixedForm = { categoryId: number; value: string };

const emptyPlate: PlateForm = { filamentId: 0, time: "", weight: "" };

// Cálculo ao vivo: evita resultados antigos enquanto o usuário digita.
const CALC_DEBOUNCE_MS = 300;

function CostBreakdown({
  result,
  finalPrice,
  profit,
  locale,
}: {
  result: Costs | null;
  finalPrice: number;
  profit: number;
  locale: string;
}) {
  const { t } = useTranslation();
  if (!result) {
    return (
      <p className="text-sm text-muted-foreground">
        {t("quoteForm.summary.pending")}
      </p>
    );
  }

  const rows = [
    { label: t("quoteForm.result.filament"), value: result.filament },
    { label: t("quoteForm.result.energy"), value: result.energy },
    { label: t("quoteForm.result.amortization"), value: result.amortization },
    { label: t("quoteForm.result.fixedCosts"), value: result.fixedCosts },
    { label: t("quoteForm.result.totalCost"), value: result.totalCost },
    { label: t("quoteForm.result.profit"), value: profit },
  ];

  return (
    <>
      <dl className="space-y-2">
        {rows.map((row) => (
          <div
            className="flex items-center justify-between gap-4 text-sm"
            key={row.label}
          >
            <dt className="text-muted-foreground">{row.label}</dt>
            <dd className="m-0 tabular-nums">{brl(row.value, locale)}</dd>
          </div>
        ))}
      </dl>
      <div className="flex items-baseline justify-between gap-4 border-t border-border pt-3">
        <span className="text-sm font-medium">
          {t("quoteForm.result.finalPrice")}
        </span>
        <span className="text-2xl font-semibold tabular-nums text-cta">
          {brl(finalPrice, locale)}
        </span>
      </div>
    </>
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
  const [margin, setMargin] = useState("");
  const [adjustedPrice, setAdjustedPrice] = useState("");
  const [priceWasAdjusted, setPriceWasAdjusted] = useState(false);
  const [plates, setPlates] = useState<PlateForm[]>([{ ...emptyPlate }]);
  const [fixed, setFixed] = useState<FixedForm[]>([]);
  const [result, setResult] = useState<Costs | null>(null);
  const [calculating, setCalculating] = useState(false);
  const [newCat, setNewCat] = useState({ name: "", value: "" });
  const [newCatOpen, setNewCatOpen] = useState(false);

  // Pré-preenche a partir do orçamento carregado (edição).
  useEffect(() => {
    const q = editing.data;
    if (!q) return;
    setName(q.name);
    setPrinterId(q.printerId);
    setTariffId(q.tariffId);
    setMargin(String(q.marginPercent));
    setAdjustedPrice(q.finalPrice > 0 ? priceInput(q.finalPrice) : "");
    setPriceWasAdjusted(q.finalPrice > 0);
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
        value: String(c.value),
      })),
    );
  }, [editing.data]);

  const printers = lists.data?.[0] ?? [];
  const tariffs = lists.data?.[1] ?? [];
  const filaments = lists.data?.[2] ?? [];
  const categories = lists.data?.[3] ?? [];

  // Validação (S8) derivada do estado, sem efeitos.
  const platesValid =
    plates.length > 0 &&
    plates.every(
      (p) =>
        p.filamentId > 0 &&
        isValidPrintDuration(p.time) &&
        (parseNum(p.weight) ?? 0) > 0,
    );
  const marginNum = parseNum(margin);
  const adjustedPriceNum = parseNum(adjustedPrice);
  const adjustedPriceValid =
    adjustedPriceNum !== null &&
    Number.isFinite(adjustedPriceNum) &&
    adjustedPriceNum > 0;
  const valid =
    printerId > 0 &&
    tariffId > 0 &&
    platesValid &&
    marginNum !== null &&
    Number.isFinite(marginNum) &&
    ((priceWasAdjusted || result)
      ? adjustedPriceValid
      : marginNum > 0 && marginNum < 100);
  const canSave = valid && name.trim() !== "";

  // Cálculo só é possível com insumos válidos; margem negativa é permitida em
  // orçamentos já salvos (preço ajustado com prejuízo), nunca em um novo.
  const canCalculate =
    marginNum !== null &&
    Number.isFinite(marginNum) &&
    marginNum < 100 &&
    (marginNum > 0 || quoteId !== undefined);
  const calcReady =
    printerId > 0 && tariffId > 0 && platesValid && canCalculate;

  // Recalcula com debounce e descarta respostas fora de ordem.
  useEffect(() => {
    if (!calcReady) {
      setResult(null);
      setCalculating(false);
      clearCalcError();
      if (!priceWasAdjusted) setAdjustedPrice("");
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
          clearCalcError();
          if (priceWasAdjusted && adjustedPriceNum !== null && adjustedPriceNum > 0) {
            const nextMargin = marginPercentFromPrice(
              costs.totalCost,
              adjustedPriceNum,
            );
            if (nextMargin !== null) {
              setMargin(String(Math.round(nextMargin * 100) / 100));
            }
          } else {
            setAdjustedPrice(priceInput(costs.finalPrice));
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
    priceWasAdjusted,
    priceWasAdjusted ? adjustedPrice : "",
  ]);

  function changeMargin(value: string) {
    setMargin(value);
    setPriceWasAdjusted(false);
    const nextMargin = parseNum(value);
    if (!result) {
      setAdjustedPrice("");
      return;
    }
    if (
      nextMargin === null ||
      !Number.isFinite(nextMargin) ||
      nextMargin >= 100
    ) {
      setAdjustedPrice("");
      return;
    }

    const nextPrice = result.totalCost / (1 - nextMargin / 100);
    setAdjustedPrice(priceInput(nextPrice));
    setResult((current) =>
      current
        ? {
            ...current,
            finalPrice: nextPrice,
            profit: nextPrice - current.totalCost,
          }
        : current,
    );
  }

  function changeAdjustedPrice(value: string) {
    setAdjustedPrice(value);
    if (value.trim() === "" && result) {
      setPriceWasAdjusted(false);
      setAdjustedPrice(priceInput(result.finalPrice));
      const nextMargin = marginPercentFromPrice(
        result.totalCost,
        result.finalPrice,
      );
      if (nextMargin !== null) {
        setMargin(String(Math.round(nextMargin * 100) / 100));
      }
      return;
    }

    const price = parseNum(value);
    if (!result || price === null || !Number.isFinite(price) || price <= 0) {
      setPriceWasAdjusted(false);
      return;
    }

    const nextMargin = marginPercentFromPrice(result.totalCost, price);
    if (nextMargin !== null) {
      setPriceWasAdjusted(true);
      setMargin(String(Math.round(nextMargin * 100) / 100));
    }
  }

  function buildQuote(): QuoteEditor {
    return {
      id: quoteId ?? 0,
      name: name.trim(),
      printerId,
      tariffId,
      marginPercent: marginNum ?? 0,
      filaments: plates.map((p) => ({
        filamentId: p.filamentId,
        printTime: p.time,
        weightG: parseNum(p.weight) ?? 0,
      })),
      fixedCosts: fixed.map((f) => ({
        categoryId: f.categoryId,
        value: parseNum(f.value) ?? 0,
      })),
      finalPrice: priceWasAdjusted ? (adjustedPriceNum ?? 0) : 0,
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
          defaultValue: parseNum(newCat.value) ?? 0,
        });
        setFixed((f) => [
          ...f,
          { categoryId: saved.id, value: newCat.value || "0" },
        ]);
        setNewCat({ name: "", value: "" });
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
  const effectivePrice = result
    ? priceWasAdjusted && adjustedPriceValid && adjustedPriceNum !== null
      ? adjustedPriceNum
      : result.finalPrice
    : 0;
  const effectiveProfit = result ? effectivePrice - result.totalCost : 0;
  const saveLabel = quoteId
    ? t("quoteForm.saveChanges")
    : t("quoteForm.saveQuote");
  const hint =
    name.trim() === ""
      ? t("quoteForm.needName")
      : !valid
        ? t("quoteForm.requiredFields")
        : null;

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4">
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
      </div>

      {lists.error ? <FieldError>{lists.error}</FieldError> : null}
      {editing.error ? <FieldError>{editing.error}</FieldError> : null}
      {actionError ? <FieldError>{actionError}</FieldError> : null}
      {calcError ? <FieldError>{calcError}</FieldError> : null}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_20rem] xl:items-start">
        <div className="min-w-0 space-y-5">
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
                    className="h-11"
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
              <CardTitle>{t("quoteForm.sections.filaments")}</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="overflow-hidden rounded-lg border border-border">
                <div className="hidden gap-3 border-b border-border bg-muted/40 px-3 py-2 text-xs font-medium text-muted-foreground sm:grid sm:grid-cols-[minmax(0,1fr)_7rem_7rem_2.75rem]">
                  <span>{t("quoteForm.fields.filament")}</span>
                  <span>{t("quoteForm.fields.duration")}</span>
                  <span>{t("quoteForm.fields.weight")}</span>
                  <span className="sr-only">
                    {t("quoteForm.removeFilament")}
                  </span>
                </div>
                {plates.map((p, i) => {
                  const fil = filById.get(p.filamentId);
                  const printTimeValid = isValidPrintDuration(p.time);
                  const rowTouched =
                    p.filamentId !== 0 || p.time !== "" || p.weight !== "";
                  const invalidTime = p.time !== "" && !printTimeValid;
                  const invalidWeight =
                    p.weight !== "" && (parseNum(p.weight) ?? 0) <= 0;
                  return (
                    <div
                      className="grid gap-3 border-b border-border px-3 py-3 sm:grid-cols-[minmax(0,1fr)_7rem_7rem_2.75rem] sm:items-center"
                      key={i}
                    >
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
                      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_2.75rem] gap-2 sm:contents">
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Input
                              id={`quote-duration-${i}`}
                              className="h-11"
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
                        <Input
                          id={`quote-weight-${i}`}
                          className="h-11"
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
                        <IconButton
                          type="button"
                          variant="destructive"
                          size="icon-lg"
                          className="size-11"
                          label={`${t("quoteForm.removeFilament")} ${i + 1}`}
                          onClick={() =>
                            setPlates((ps) => ps.filter((_, j) => j !== i))
                          }
                        >
                          <Trash2 aria-hidden="true" />
                        </IconButton>
                      </div>
                    </div>
                  );
                })}
                <div className="p-3">
                  <Button
                    type="button"
                    variant="outline"
                    size="lg"
                    className="min-h-11 w-full"
                    onClick={() =>
                      setPlates((ps) => [...ps, { ...emptyPlate }])
                    }
                  >
                    <Plus aria-hidden="true" />
                    {t("quoteForm.addFilament")}
                  </Button>
                </div>
              </div>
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
            <CardContent className="space-y-4">
              <div className="overflow-hidden rounded-lg border border-border">
                <div className="hidden gap-3 border-b border-border bg-muted/40 px-3 py-2 text-xs font-medium text-muted-foreground sm:grid sm:grid-cols-[minmax(0,1fr)_8rem_2.75rem]">
                  <span>{t("quoteForm.fields.category")}</span>
                  <span>{t("quoteForm.fields.fixedCost")}</span>
                  <span className="sr-only">{t("quoteForm.removeCost")}</span>
                </div>
                {fixed.map((f, i) => (
                  <div
                    className="grid gap-3 border-b border-border px-3 py-3 sm:grid-cols-[minmax(0,1fr)_8rem_2.75rem] sm:items-center"
                    key={i}
                  >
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
                    <div className="grid grid-cols-[minmax(0,1fr)_2.75rem] gap-2 sm:contents">
                      <Input
                        id={`quote-fixed-cost-${i}`}
                        className="h-11"
                        inputMode="decimal"
                        aria-label={`${t("quoteForm.fields.fixedCost")} ${i + 1}`}
                        value={f.value}
                        placeholder="0"
                        onChange={(e) =>
                          setFixed((fs) =>
                            fs.map((row, j) =>
                              j === i
                                ? { ...row, value: e.target.value }
                                : row,
                            ),
                          )
                        }
                      />
                      <IconButton
                        type="button"
                        variant="destructive"
                        size="icon-lg"
                        className="size-11"
                        label={`${t("quoteForm.removeCost")} ${i + 1}`}
                        onClick={() =>
                          setFixed((fs) => fs.filter((_, j) => j !== i))
                        }
                      >
                        <Trash2 aria-hidden="true" />
                      </IconButton>
                    </div>
                  </div>
                ))}
                <div className="p-3">
                  <Button
                    type="button"
                    variant="outline"
                    size="lg"
                    className="min-h-11 w-full"
                    onClick={() =>
                      setFixed((fs) => [...fs, { categoryId: 0, value: "" }])
                    }
                  >
                    <Plus aria-hidden="true" />
                    {t("quoteForm.addCost")}
                  </Button>
                </div>
              </div>

              <Collapsible open={newCatOpen} onOpenChange={setNewCatOpen}>
                <CollapsibleTrigger asChild>
                  <Button
                    type="button"
                    variant="outline"
                    size="lg"
                    className="min-h-11 w-full justify-between [&[data-state=open]_svg]:rotate-180 sm:w-auto"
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
                        className="h-11"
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
                      <Input
                        id="quote-new-category-value"
                        className="h-11"
                        inputMode="decimal"
                        value={newCat.value}
                        placeholder="0"
                        onChange={(e) =>
                          setNewCat((c) => ({ ...c, value: e.target.value }))
                        }
                      />
                    </Field>
                    <Button
                      type="button"
                      variant="outline"
                      size="lg"
                      className="min-h-11"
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
                  <Input
                    id="quote-margin"
                    className="h-11"
                    inputMode="decimal"
                    value={margin}
                    placeholder={t("quoteForm.placeholders.margin")}
                    onChange={(e) => changeMargin(e.target.value)}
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
                  <Input
                    id="quote-adjusted-price"
                    className="h-11"
                    inputMode="decimal"
                    value={adjustedPrice}
                    placeholder={t("quoteForm.placeholders.adjustedPrice")}
                    aria-invalid={priceWasAdjusted && !adjustedPriceValid}
                    onChange={(e) => changeAdjustedPrice(e.target.value)}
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
            <CardContent className="space-y-4">
              {calculating ? (
                <p
                  className="text-xs text-muted-foreground"
                  role="status"
                >
                  {t("quoteForm.summary.calculating")}
                </p>
              ) : null}
              <CostBreakdown
                result={result}
                finalPrice={effectivePrice}
                profit={effectiveProfit}
                locale={locale}
              />
              {hint ? (
                <p className="text-sm text-muted-foreground" role="status">
                  {hint}
                </p>
              ) : null}
              <Button
                type="button"
                variant="cta"
                size="lg"
                className="min-h-11 w-full"
                disabled={!canSave || busy}
                onClick={save}
              >
                {saveLabel}
              </Button>
            </CardContent>
          </Card>
        </aside>
      </div>

      <div className="sticky bottom-0 z-10 -mx-4 border-t border-border bg-background/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8 xl:hidden">
        <div className="flex flex-wrap items-center gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-xs text-muted-foreground">
              {t("quoteForm.result.finalPrice")}
            </p>
            <p className="truncate text-lg font-semibold tabular-nums text-cta">
              {result ? brl(effectivePrice, locale) : "—"}
            </p>
          </div>
          <Popover>
            <PopoverTrigger asChild>
              <Button
                type="button"
                variant="outline"
                size="lg"
                className="min-h-11"
              >
                {t("quoteForm.summary.title")}
              </Button>
            </PopoverTrigger>
            <PopoverContent
              side="top"
              align="end"
              className="w-80 max-w-[calc(100vw-2rem)]"
            >
              {calculating ? (
                <p className="text-xs text-muted-foreground" role="status">
                  {t("quoteForm.summary.calculating")}
                </p>
              ) : null}
              <CostBreakdown
                result={result}
                finalPrice={effectivePrice}
                profit={effectiveProfit}
                locale={locale}
              />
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
            className="min-h-11"
            disabled={!canSave || busy}
            onClick={save}
          >
            {saveLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}
