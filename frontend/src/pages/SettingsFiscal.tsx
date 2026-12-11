import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { CircleAlert, Landmark, Pencil, Plus, Trash2 } from "lucide-react";
import { LedgerService } from "../../bindings/ledger";
import {
  TaxRegime,
  type FiscalProfile,
  type FiscalRate,
} from "../../bindings/ledger/internal/domain/models";
import { ErrorBanner } from "../components/error-banner";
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
import { useActionError, useSubmission } from "../lib/hooks";
import type { Async } from "../lib/hooks";
import { ConfirmDelete, RowActions, SectionEmpty, TableSurface } from "./settings-shared";

type ProfileForm = {
  regime: TaxRegime;
  das: string;
  hours: string;
  hybrid: boolean;
  cbs: string;
  ibs: string;
  reducedDas: string;
  credit: string;
  defaultRateId: number;
};

type RateForm = { id: number; name: string; value: string };

function emptyForm(): ProfileForm {
  return {
    regime: TaxRegime.$zero,
    das: "",
    hours: "",
    hybrid: false,
    cbs: "",
    ibs: "",
    reducedDas: "",
    credit: "",
    defaultRateId: 0,
  };
}

function formFromProfile(profile: FiscalProfile): ProfileForm {
  const percent = (value: number) => (value > 0 ? String(Math.round(value * 10000) / 100) : "");
  return {
    regime: profile.regime,
    das: profile.dasMonthlyMei > 0 ? String(profile.dasMonthlyMei) : "",
    hours: profile.productiveHoursMonth > 0 ? String(profile.productiveHoursMonth) : "",
    hybrid: profile.hybridEnabled,
    cbs: percent(profile.cbsRate),
    ibs: percent(profile.ibsRate),
    reducedDas: percent(profile.reducedDasRate),
    credit: percent(profile.inputCreditPercent),
    defaultRateId: profile.defaultFiscalRateId,
  };
}

function profileFromForm(form: ProfileForm): FiscalProfile {
  const percent = (value: string) => (parseNum(value) ?? 0) / 100;
  return {
    regime: form.regime,
    dasMonthlyMei: parseNum(form.das) ?? 0,
    productiveHoursMonth: parseNum(form.hours) ?? 0,
    hybridEnabled: form.regime === TaxRegime.RegimeSimples && form.hybrid,
    cbsRate: percent(form.cbs),
    ibsRate: percent(form.ibs),
    reducedDasRate: percent(form.reducedDas),
    inputCreditPercent: percent(form.credit),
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
    setRateForm({ id: 0, name: "", value: "" });
  }

  function openEditRate(rate: FiscalRate) {
    clearErr();
    setRateNameError(false);
    setRateForm({
      id: rate.id,
      name: rate.name,
      value: String(Math.round(rate.rate * 10000) / 100),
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
          rate: (parseNum(rateForm.value) ?? 0) / 100,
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
      <div className="flex flex-col gap-4">
        {err ? <ErrorBanner>{err}</ErrorBanner> : null}

        <Card>
          <CardHeader>
            <CardTitle>{t("settings.fiscal.title")}</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-5">
            <FieldGroup className="grid gap-4 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="fiscal-regime">{t("settings.fiscal.regime")}</FieldLabel>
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
                <p className="text-sm text-muted-foreground">{t("settings.fiscal.regimeHint")}</p>
              </Field>
            </FieldGroup>

            {form.regime === TaxRegime.RegimeMEI ? (
              <FieldGroup className="grid gap-4 sm:grid-cols-2">
                <Field>
                  <FieldLabel htmlFor="fiscal-das">{t("settings.fiscal.das")}</FieldLabel>
                  <Input
                    id="fiscal-das"
                    inputMode="decimal"
                    value={form.das}
                    placeholder="76,00"
                    onChange={(event) =>
                      setForm((current) => ({ ...current, das: event.target.value }))
                    }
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
                <p className="text-sm text-muted-foreground sm:col-span-2">
                  {t("settings.fiscal.meiHint")}
                </p>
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
                    <div>
                      <h3 className="text-sm font-semibold">{t("settings.fiscal.reformTitle")}</h3>
                      <p className="text-sm text-muted-foreground">{t("settings.fiscal.reformHint")}</p>
                    </div>
                    <label
                      htmlFor="fiscal-hybrid"
                      className="flex items-center gap-3 text-sm font-medium"
                    >
                      {t("settings.fiscal.hybrid")}
                      <Switch
                        id="fiscal-hybrid"
                        checked={form.hybrid}
                        onCheckedChange={(checked) =>
                          setForm((current) => ({ ...current, hybrid: checked }))
                        }
                      />
                    </label>
                  </div>
                  <p className="text-sm text-muted-foreground">{t("settings.fiscal.hybridHint")}</p>
                  <FieldGroup className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                    <Field>
                      <FieldLabel htmlFor="fiscal-cbs">{t("settings.fiscal.cbs")}</FieldLabel>
                      <Input
                        id="fiscal-cbs"
                        inputMode="decimal"
                        value={form.cbs}
                        placeholder="9"
                        onChange={(event) =>
                          setForm((current) => ({ ...current, cbs: event.target.value }))
                        }
                      />
                    </Field>
                    <Field>
                      <FieldLabel htmlFor="fiscal-ibs">{t("settings.fiscal.ibs")}</FieldLabel>
                      <Input
                        id="fiscal-ibs"
                        inputMode="decimal"
                        value={form.ibs}
                        placeholder="5"
                        onChange={(event) =>
                          setForm((current) => ({ ...current, ibs: event.target.value }))
                        }
                      />
                    </Field>
                    <Field>
                      <FieldLabel htmlFor="fiscal-reduced-das">
                        {t("settings.fiscal.reducedDas")}
                      </FieldLabel>
                      <Input
                        id="fiscal-reduced-das"
                        inputMode="decimal"
                        value={form.reducedDas}
                        placeholder="1"
                        onChange={(event) =>
                          setForm((current) => ({
                            ...current,
                            reducedDas: event.target.value,
                          }))
                        }
                      />
                    </Field>
                    <Field>
                      <FieldLabel htmlFor="fiscal-credit">{t("settings.fiscal.credit")}</FieldLabel>
                      <Input
                        id="fiscal-credit"
                        inputMode="decimal"
                        value={form.credit}
                        placeholder="10"
                        onChange={(event) =>
                          setForm((current) => ({ ...current, credit: event.target.value }))
                        }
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
            <div>
              <CardTitle>{t("settings.fiscal.ratesTitle")}</CardTitle>
              <p className="text-sm text-muted-foreground">{t("settings.fiscal.ratesDescription")}</p>
            </div>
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
                <Input
                  id="fiscal-rate-value"
                  inputMode="decimal"
                  value={rateForm?.value ?? ""}
                  onChange={(event) =>
                    setRateForm((current) =>
                      current ? { ...current, value: event.target.value } : current,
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
