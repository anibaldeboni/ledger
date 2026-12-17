import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { CircleAlert, Landmark, Pencil, Plus, Trash2 } from "lucide-react";
import { LedgerService } from "../../bindings/ledger";
import {
  TaxRegime,
  type FiscalProfile,
  type FiscalRate,
} from "../../bindings/ledger/internal/domain/models";
import { CurrencyInput } from "../components/currency-input";
import { ErrorBanner } from "../components/error-banner";
import { HelpTooltip } from "../components/help-tooltip";
import { PercentInput } from "../components/percent-input";
import { PageHeader } from "../components/page-header";
import { StatePanel } from "../components/state-panel";
import { StatusText } from "../components/status-text";
import { Button } from "../components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../components/ui/dialog";
import { Field, FieldError, FieldGroup, FieldLabel } from "../components/ui/field";
import { Input } from "../components/ui/input";
import { NativeSelect } from "../components/ui/native-select";
import { Switch } from "../components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "../components/ui/table";
import { fiscalMissing, type FiscalMissing } from "../lib/fiscal";
import { parseNum, pct } from "../lib/format";
import type { BasisPoints, Cents } from "../lib/money";
import { useActionError, useSubmission } from "../lib/hooks";
import type { Async } from "../lib/hooks";
import { ConfirmDelete, RowActions, SectionEmpty, TableSurface } from "./settings-shared";

type ProfileForm = {
  regime: TaxRegime;
  das: Cents;
  hours: string;
  hybrid: boolean;
  cbs: BasisPoints;
  ibs: BasisPoints;
  reducedDas: BasisPoints;
  credit: BasisPoints;
  defaultRateId: number;
};

type RateForm = { id: number; name: string; value: BasisPoints };

function emptyForm(): ProfileForm {
  return {
    regime: TaxRegime.$zero,
    das: 0,
    hours: "",
    hybrid: false,
    cbs: 0,
    ibs: 0,
    reducedDas: 0,
    credit: 0,
    defaultRateId: 0,
  };
}

function formFromProfile(profile: FiscalProfile): ProfileForm {
  return {
    regime: profile.regime,
    das: profile.dasMonthlyMei,
    hours: profile.productiveHoursMonth > 0 ? String(profile.productiveHoursMonth) : "",
    hybrid: profile.hybridEnabled,
    cbs: profile.cbsRate,
    ibs: profile.ibsRate,
    reducedDas: profile.reducedDasRate,
    credit: profile.inputCreditPercent,
    defaultRateId: profile.defaultFiscalRateId,
  };
}

function profileFromForm(form: ProfileForm): FiscalProfile {
  return {
    regime: form.regime,
    dasMonthlyMei: form.das,
    productiveHoursMonth: parseNum(form.hours) ?? 0,
    hybridEnabled: form.regime === TaxRegime.RegimeSimples && form.hybrid,
    cbsRate: form.cbs,
    ibsRate: form.ibs,
    reducedDasRate: form.reducedDas,
    inputCreditPercent: form.credit,
    defaultFiscalRateId: form.defaultRateId,
  };
}

function missingLabels(
  t: (key: string) => string,
  missing: FiscalMissing[],
): string {
  return missing.map((key) => t(`fiscal.missing.${key}`)).join(", ");
}

export function FiscalSection({
  profile,
  rates,
}: {
  profile: Async<FiscalProfile>;
  rates: Async<FiscalRate[]>;
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage ?? i18n.language;
  const [form, setForm] = useState<ProfileForm>(emptyForm);
  const [saved, setSaved] = useState(false);
  const [err, setErr, clearErr] = useActionError();
  const { busy, run } = useSubmission();

  const [rateForm, setRateForm] = useState<RateForm | null>(null);
  const [rateNameError, setRateNameError] = useState(false);
  const [pendingRateDelete, setPendingRateDelete] = useState<FiscalRate | null>(null);

  useEffect(() => {
    if (profile.data) setForm(formFromProfile(profile.data));
  }, [profile.data]);

  const rateRows = rates.data ?? [];
  const currentProfile = profileFromForm(form);
  const missing = fiscalMissing(currentProfile, rateRows);

  async function saveProfile() {
    await run(async () => {
      clearErr();
      setSaved(false);
      try {
        await LedgerService.SaveFiscalProfile(currentProfile);
        profile.reload();
        setSaved(true);
      } catch (e) {
        setErr(e);
      }
    });
  }

  function openCreateRate() {
    clearErr();
    setRateNameError(false);
    setRateForm({ id: 0, name: "", value: 0 });
  }

  function openEditRate(rate: FiscalRate) {
    clearErr();
    setRateNameError(false);
    setRateForm({
      id: rate.id,
      name: rate.name,
      value: rate.rate,
    });
  }

  function closeRateForm() {
    setRateForm(null);
    setRateNameError(false);
  }

  async function saveRate() {
    if (!rateForm) return;
    if (!rateForm.name.trim()) {
      setRateNameError(true);
      return;
    }
    await run(async () => {
      clearErr();
      try {
        await LedgerService.SaveFiscalRate({
          id: rateForm.id,
          name: rateForm.name.trim(),
          rate: rateForm.value,
        });
        closeRateForm();
        rates.reload();
        profile.reload();
      } catch (e) {
        setErr(e);
      }
    });
  }

  async function removeRate() {
    const rate = pendingRateDelete;
    if (!rate) return;
    setPendingRateDelete(null);
    await run(async () => {
      clearErr();
      try {
        await LedgerService.DeleteFiscalRate(rate.id);
        rates.reload();
        profile.reload();
      } catch (e) {
        setErr(e);
      }
    });
  }

  const header = (
    <PageHeader
      title={
        <span className="flex items-center gap-2.5">
          <Landmark aria-hidden="true" className="size-6 text-muted-foreground" />
          {t("settings.fiscal.title")}
        </span>
      }
      description={t("settings.fiscal.description")}
    />
  );

  if (profile.error) {
    return (
      <>
        {header}
        <ErrorBanner>{profile.error}</ErrorBanner>
      </>
    );
  }
  if (profile.loading && !profile.data) {
    return (
      <>
        {header}
        <StatePanel message={t("settings.loading")} busy />
      </>
    );
  }

  return (
    <>
      {header}
      {err ? <ErrorBanner>{err}</ErrorBanner> : null}
      <div className="@container">
        <div className="grid grid-cols-1 items-start gap-4 @min-[960px]:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>{t("settings.fiscal.title")}</CardTitle>
          </CardHeader>
          <CardContent className="@container flex flex-col gap-5">
            <FieldGroup className="grid gap-4 sm:grid-cols-2">
              <Field>
                <div className="flex items-center gap-1.5">
                  <FieldLabel htmlFor="fiscal-regime">{t("settings.fiscal.regime")}</FieldLabel>
                  <HelpTooltip>{t("settings.fiscal.regimeHint")}</HelpTooltip>
                </div>
                <NativeSelect
                  id="fiscal-regime"
                  value={form.regime}
                  onChange={(event) => {
                    const regime = event.target.value as TaxRegime;
                    setForm((current) => ({
                      ...current,
                      regime,
                      hybrid: regime === TaxRegime.RegimeSimples ? current.hybrid : false,
                    }));
                  }}
                >
                  <option value={TaxRegime.$zero}>{t("settings.fiscal.regimeNone")}</option>
                  <option value={TaxRegime.RegimeMEI}>{t("fiscal.regime.mei")}</option>
                  <option value={TaxRegime.RegimeSimples}>{t("fiscal.regime.simples")}</option>
                </NativeSelect>
              </Field>
            </FieldGroup>

            {form.regime === TaxRegime.RegimeMEI ? (
              <FieldGroup className="grid gap-4 sm:grid-cols-2">
                <Field>
                  <div className="flex items-center gap-1.5">
                    <FieldLabel htmlFor="fiscal-das">{t("settings.fiscal.das")}</FieldLabel>
                    <HelpTooltip>{t("settings.fiscal.meiHint")}</HelpTooltip>
                  </div>
                  <CurrencyInput
                    id="fiscal-das"
                    value={form.das}
                    placeholder="76,00"
                    onValueChange={(value) => setForm((current) => ({ ...current, das: value }))}
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="fiscal-hours">{t("settings.fiscal.hours")}</FieldLabel>
                  <Input
                    id="fiscal-hours"
                    inputMode="decimal"
                    value={form.hours}
                    placeholder="160"
                    onChange={(event) =>
                      setForm((current) => ({ ...current, hours: event.target.value }))
                    }
                  />
                </Field>
              </FieldGroup>
            ) : null}

            {form.regime === TaxRegime.RegimeSimples ? (
              <>
                <FieldGroup className="grid gap-4 sm:grid-cols-2">
                  <Field>
                    <FieldLabel htmlFor="fiscal-default-rate">
                      {t("settings.fiscal.defaultRate")}
                    </FieldLabel>
                    <NativeSelect
                      id="fiscal-default-rate"
                      value={form.defaultRateId}
                      onChange={(event) =>
                        setForm((current) => ({
                          ...current,
                          defaultRateId: Number(event.target.value),
                        }))
                      }
                    >
                      <option value={0}>{t("settings.fiscal.noDefaultRate")}</option>
                      {rateRows.map((rate) => (
                        <option key={rate.id} value={rate.id}>
                          {rate.name} · {pct(rate.rate, locale)}
                        </option>
                      ))}
                    </NativeSelect>
                  </Field>
                </FieldGroup>

                <div className="flex flex-col gap-4 border-t border-border pt-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <h3 className="flex items-center gap-1.5 text-sm font-semibold">
                      {t("settings.fiscal.reformTitle")}
                      <HelpTooltip>{t("settings.fiscal.reformHint")}</HelpTooltip>
                    </h3>
                    <label
                      htmlFor="fiscal-hybrid"
                      className="flex items-center gap-3 text-sm font-medium"
                    >
                      <span className="inline-flex items-center gap-1.5">
                        {t("settings.fiscal.hybrid")}
                        <HelpTooltip>{t("settings.fiscal.hybridHint")}</HelpTooltip>
                      </span>
                      <Switch
                        id="fiscal-hybrid"
                        checked={form.hybrid}
                        onCheckedChange={(checked) =>
                          setForm((current) => ({ ...current, hybrid: checked }))
                        }
                      />
                    </label>
                  </div>
                  <FieldGroup className="grid gap-4 sm:grid-cols-2 @min-[42rem]:grid-cols-4">
                    <Field>
                      <FieldLabel htmlFor="fiscal-cbs">{t("settings.fiscal.cbs")}</FieldLabel>
                      <PercentInput
                        id="fiscal-cbs"
                        value={form.cbs}
                        placeholder="9,00"
                        onValueChange={(value) => setForm((current) => ({ ...current, cbs: value }))}
                      />
                    </Field>
                    <Field>
                      <FieldLabel htmlFor="fiscal-ibs">{t("settings.fiscal.ibs")}</FieldLabel>
                      <PercentInput
                        id="fiscal-ibs"
                        value={form.ibs}
                        placeholder="5,00"
                        onValueChange={(value) => setForm((current) => ({ ...current, ibs: value }))}
                      />
                    </Field>
                    <Field>
                      <FieldLabel htmlFor="fiscal-reduced-das">
                        {t("settings.fiscal.reducedDas")}
                      </FieldLabel>
                      <PercentInput
                        id="fiscal-reduced-das"
                        value={form.reducedDas}
                        placeholder="1,00"
                        onValueChange={(value) =>
                          setForm((current) => ({ ...current, reducedDas: value }))
                        }
                      />
                    </Field>
                    <Field>
                      <FieldLabel htmlFor="fiscal-credit">{t("settings.fiscal.credit")}</FieldLabel>
                      <PercentInput
                        id="fiscal-credit"
                        value={form.credit}
                        placeholder="10,00"
                        onValueChange={(value) => setForm((current) => ({ ...current, credit: value }))}
                      />
                    </Field>
                  </FieldGroup>
                </div>
              </>
            ) : null}

            {missing.length === 0 ? (
              <StatusText>{t("settings.fiscal.complete")}</StatusText>
            ) : (
              <p className="flex items-start gap-1.5 text-sm text-muted-foreground">
                <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                {t("settings.fiscal.incomplete", {
                  fields: missingLabels(t, missing),
                })}
              </p>
            )}
            {saved ? <StatusText>{t("settings.fiscal.saved")}</StatusText> : null}

            <div className="flex justify-end">
              <Button type="button" size="lg" onClick={saveProfile} disabled={busy}>
                {busy ? t("common.saving") : t("settings.fiscal.save")}
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-wrap items-start justify-between gap-3">
            <CardTitle className="flex items-center gap-1.5">
              {t("settings.fiscal.ratesTitle")}
              <HelpTooltip>{t("settings.fiscal.ratesDescription")}</HelpTooltip>
            </CardTitle>
            <Button type="button" size="lg" onClick={openCreateRate}>
              <Plus data-icon="inline-start" aria-hidden="true" />
              {t("settings.fiscal.addRate")}
            </Button>
          </CardHeader>
          <CardContent>
            {rates.error ? <ErrorBanner>{rates.error}</ErrorBanner> : null}
            {rates.loading && !rates.data ? (
              <StatePanel message={t("settings.loading")} busy />
            ) : rateRows.length === 0 ? (
              <SectionEmpty
                icon={Landmark}
                title={t("settings.fiscal.ratesEmpty")}
                description={t("settings.fiscal.ratesEmptyHint")}
              />
            ) : (
              <TableSurface className="overflow-hidden">
                <Table className="min-w-[32rem]">
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t("settings.fiscal.rateName")}</TableHead>
                      <TableHead className="text-right">{t("settings.fiscal.rateValue")}</TableHead>
                      <TableHead className="w-14" />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rateRows.map((rate) => (
                      <TableRow key={rate.id}>
                        <TableCell className="font-medium">{rate.name}</TableCell>
                        <TableCell className="text-right tabular-nums">
                          {pct(rate.rate, locale)}
                        </TableCell>
                        <TableCell>
                          <div className="flex justify-end">
                            <RowActions
                              label={t("settings.rowActions", { item: rate.name })}
                              actions={[
                                {
                                  label: t("common.edit"),
                                  icon: Pencil,
                                  onSelect: () => openEditRate(rate),
                                },
                                {
                                  label: t("common.delete"),
                                  icon: Trash2,
                                  onSelect: () => setPendingRateDelete(rate),
                                  destructive: true,
                                },
                              ]}
                            />
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableSurface>
            )}
          </CardContent>
        </Card>
        </div>
      </div>

      <Dialog open={rateForm !== null} onOpenChange={(open) => { if (!open) closeRateForm(); }}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {rateForm?.id
                ? t("settings.fiscal.editRateTitle")
                : t("settings.fiscal.newRateTitle")}
            </DialogTitle>
          </DialogHeader>
          <form
            className="flex flex-col gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              void saveRate();
            }}
          >
            <FieldGroup>
              <Field data-invalid={rateNameError}>
                <FieldLabel htmlFor="fiscal-rate-name">
                  {t("settings.fiscal.rateName")}
                </FieldLabel>
                <Input
                  id="fiscal-rate-name"
                  autoComplete="off"
                  aria-invalid={rateNameError || undefined}
                  value={rateForm?.name ?? ""}
                  onChange={(event) => {
                    setRateNameError(false);
                    setRateForm((current) =>
                      current ? { ...current, name: event.target.value } : current,
                    );
                  }}
                  placeholder={t("settings.fiscal.rateNamePlaceholder")}
                />
                {rateNameError ? <FieldError>{t("settings.nameRequired")}</FieldError> : null}
              </Field>
              <Field>
                <FieldLabel htmlFor="fiscal-rate-value">
                  {t("settings.fiscal.rateValue")}
                </FieldLabel>
                <PercentInput
                  id="fiscal-rate-value"
                  value={rateForm?.value ?? 0}
                  onValueChange={(value) =>
                    setRateForm((current) =>
                      current ? { ...current, value } : current,
                    )
                  }
                  placeholder={t("settings.fiscal.rateValuePlaceholder")}
                />
              </Field>
            </FieldGroup>
            <DialogFooter>
              <Button type="button" variant="outline" size="lg" onClick={closeRateForm} disabled={busy}>
                {t("common.cancel")}
              </Button>
              <Button type="submit" size="lg" disabled={busy}>
                {busy ? t("common.saving") : t("common.save")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDelete
        open={pendingRateDelete !== null}
        name={pendingRateDelete?.name ?? ""}
        busy={busy}
        onCancel={() => setPendingRateDelete(null)}
        onConfirm={() => void removeRate()}
      />
    </>
  );
}
