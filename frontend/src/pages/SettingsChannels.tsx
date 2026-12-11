import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pencil, Plus, Store, Trash2, X } from "lucide-react";
import { LedgerService } from "../../bindings/ledger";
import type { SalesChannel, SalesChannelTier } from "../../bindings/ledger/internal/domain/models";
import { ErrorBanner } from "../components/error-banner";
import { IconButton } from "../components/icon-button";
import { PageHeader } from "../components/page-header";
import { StatePanel } from "../components/state-panel";
import { Button } from "../components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../components/ui/dialog";
import { Field, FieldError, FieldGroup, FieldLabel } from "../components/ui/field";
import { Input } from "../components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "../components/ui/table";
import { brl, parseNum, pct } from "../lib/format";
import { useActionError, useSubmission } from "../lib/hooks";
import type { Async } from "../lib/hooks";
import { ConfirmDelete, RowActions, SectionEmpty, TableSurface } from "./settings-shared";

type TierForm = { threshold: string; fixedFee: string; freight: string };
type ChannelForm = {
  id: number;
  name: string;
  commission: string;
  fixedFee: string;
  freight: string;
  tiers: TierForm[];
};

const emptyTier: TierForm = { threshold: "", fixedFee: "", freight: "" };

const emptyForm: ChannelForm = {
  id: 0,
  name: "",
  commission: "",
  fixedFee: "",
  freight: "",
  tiers: [],
};

function formFromChannel(channel: SalesChannel): ChannelForm {
  return {
    id: channel.id,
    name: channel.name,
    commission: String(Math.round(channel.commissionPercent * 10000) / 100),
    fixedFee: String(channel.fixedFee),
    freight: String(channel.sellerFreight),
    tiers: (channel.tiers ?? []).map((tier) => ({
      threshold: String(tier.threshold),
      fixedFee: String(tier.fixedFee),
      freight: String(tier.sellerFreight),
    })),
  };
}

function channelFromForm(form: ChannelForm): SalesChannel {
  const tiers: SalesChannelTier[] = form.tiers
    .map((tier) => ({
      threshold: parseNum(tier.threshold) ?? 0,
      fixedFee: parseNum(tier.fixedFee) ?? 0,
      sellerFreight: parseNum(tier.freight) ?? 0,
    }))
    .filter((tier) => tier.threshold > 0)
    .sort((a, b) => a.threshold - b.threshold);

  return {
    id: form.id,
    name: form.name.trim(),
    commissionPercent: (parseNum(form.commission) ?? 0) / 100,
    fixedFee: parseNum(form.fixedFee) ?? 0,
    sellerFreight: parseNum(form.freight) ?? 0,
    tiers,
  };
}

export function SalesChannelsSection({ list }: { list: Async<SalesChannel[]> }) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage ?? i18n.language;
  const rows = list.data ?? [];
  const [form, setForm] = useState<ChannelForm | null>(null);
  const [nameError, setNameError] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<SalesChannel | null>(null);
  const [err, setErr, clearErr] = useActionError();
  const { busy, run } = useSubmission();

  function openCreate() {
    clearErr();
    setNameError(false);
    setForm(emptyForm);
  }

  function openEdit(channel: SalesChannel) {
    clearErr();
    setNameError(false);
    setForm(formFromChannel(channel));
  }

  function closeForm() {
    setForm(null);
    setNameError(false);
  }

  function updateTier(index: number, patch: Partial<TierForm>) {
    setForm((current) =>
      current
        ? {
            ...current,
            tiers: current.tiers.map((tier, i) => (i === index ? { ...tier, ...patch } : tier)),
          }
        : current,
    );
  }

  async function save() {
    if (!form) return;
    if (!form.name.trim()) {
      setNameError(true);
      return;
    }
    await run(async () => {
      clearErr();
      try {
        await LedgerService.SaveSalesChannel(channelFromForm(form));
        closeForm();
        list.reload();
      } catch (e) {
        setErr(e);
      }
    });
  }

  async function remove() {
    const channel = pendingDelete;
    if (!channel) return;
    setPendingDelete(null);
    await run(async () => {
      clearErr();
      try {
        await LedgerService.DeleteSalesChannel(channel.id);
        list.reload();
      } catch (e) {
        setErr(e);
      }
    });
  }

  return (
    <>
      <PageHeader
        title={
          <span className="flex items-center gap-2.5">
            <Store aria-hidden="true" className="size-6 text-muted-foreground" />
            {t("settings.channels.title")}
          </span>
        }
        description={t("settings.channels.description")}
        actions={
          <Button type="button" size="lg" onClick={openCreate}>
            <Plus data-icon="inline-start" aria-hidden="true" />
            {t("settings.channels.add")}
          </Button>
        }
      />

      <div className="flex flex-col gap-4">
        <p className="text-sm text-muted-foreground">{t("settings.channels.exampleHint")}</p>
        {err && !form ? <ErrorBanner>{err}</ErrorBanner> : null}
        {list.error ? <ErrorBanner>{list.error}</ErrorBanner> : null}
        {list.loading && !list.data ? (
          <StatePanel message={t("settings.loading")} busy />
        ) : rows.length === 0 ? (
          <SectionEmpty
            icon={Store}
            title={t("settings.channels.empty")}
            description={t("settings.channels.emptyHint")}
          />
        ) : (
          <TableSurface className="overflow-hidden">
            <Table className="min-w-[56rem]">
              <TableHeader>
                <TableRow>
                  <TableHead>{t("settings.channels.table.name")}</TableHead>
                  <TableHead className="text-right">{t("settings.channels.table.commission")}</TableHead>
                  <TableHead className="text-right">{t("settings.channels.table.fixedFee")}</TableHead>
                  <TableHead className="text-right">{t("settings.channels.table.freight")}</TableHead>
                  <TableHead>{t("settings.channels.table.tiers")}</TableHead>
                  <TableHead className="w-14" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((channel) => (
                  <TableRow key={channel.id}>
                    <TableCell className="font-medium">{channel.name}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {pct(channel.commissionPercent, locale)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {brl(channel.fixedFee, locale)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {brl(channel.sellerFreight, locale)}
                    </TableCell>
                    <TableCell className="tabular-nums">
                      {t("settings.channels.tierCount", { count: channel.tiers?.length ?? 0 })}
                    </TableCell>
                    <TableCell>
                      <div className="flex justify-end">
                        <RowActions
                          label={t("settings.rowActions", { item: channel.name })}
                          actions={[
                            {
                              label: t("common.edit"),
                              icon: Pencil,
                              onSelect: () => openEdit(channel),
                            },
                            {
                              label: t("common.delete"),
                              icon: Trash2,
                              onSelect: () => setPendingDelete(channel),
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
      </div>

      <Dialog open={form !== null} onOpenChange={(open) => { if (!open) closeForm(); }}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>
              {form?.id ? t("settings.channels.editTitle") : t("settings.channels.newTitle")}
            </DialogTitle>
          </DialogHeader>
          <form
            className="flex flex-col gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              void save();
            }}
          >
            <FieldGroup>
              <Field data-invalid={nameError}>
                <FieldLabel htmlFor="channel-name">{t("settings.channels.name")}</FieldLabel>
                <Input
                  id="channel-name"
                  autoComplete="off"
                  aria-invalid={nameError || undefined}
                  value={form?.name ?? ""}
                  onChange={(event) => {
                    setNameError(false);
                    setForm((current) =>
                      current ? { ...current, name: event.target.value } : current,
                    );
                  }}
                  placeholder={t("settings.channels.namePlaceholder")}
                />
                {nameError ? <FieldError>{t("settings.nameRequired")}</FieldError> : null}
              </Field>
              <FieldGroup className="grid gap-4 sm:grid-cols-3">
                <Field>
                  <FieldLabel htmlFor="channel-commission">
                    {t("settings.channels.commission")}
                  </FieldLabel>
                  <Input
                    id="channel-commission"
                    inputMode="decimal"
                    value={form?.commission ?? ""}
                    onChange={(event) =>
                      setForm((current) =>
                        current ? { ...current, commission: event.target.value } : current,
                      )
                    }
                    placeholder="14"
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="channel-fixed">{t("settings.channels.fixedFee")}</FieldLabel>
                  <Input
                    id="channel-fixed"
                    inputMode="decimal"
                    value={form?.fixedFee ?? ""}
                    onChange={(event) =>
                      setForm((current) =>
                        current ? { ...current, fixedFee: event.target.value } : current,
                      )
                    }
                    placeholder="4,00"
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="channel-freight">{t("settings.channels.freight")}</FieldLabel>
                  <Input
                    id="channel-freight"
                    inputMode="decimal"
                    value={form?.freight ?? ""}
                    onChange={(event) =>
                      setForm((current) =>
                        current ? { ...current, freight: event.target.value } : current,
                      )
                    }
                    placeholder="0,00"
                  />
                </Field>
              </FieldGroup>
            </FieldGroup>

            <div className="flex flex-col gap-3 border-t border-border pt-4">
              <div>
                <h3 className="text-sm font-semibold">{t("settings.channels.tiers")}</h3>
                <p className="text-sm text-muted-foreground">{t("settings.channels.tiersHint")}</p>
              </div>
              {form?.tiers.map((tier, index) => (
                <div
                  key={index}
                  className="grid gap-3 rounded-lg bg-muted/30 p-3 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-end"
                >
                  <Field>
                    <FieldLabel htmlFor={`tier-threshold-${index}`}>
                      {t("settings.channels.tierThreshold")}
                    </FieldLabel>
                    <Input
                      id={`tier-threshold-${index}`}
                      inputMode="decimal"
                      value={tier.threshold}
                      onChange={(event) => updateTier(index, { threshold: event.target.value })}
                      placeholder="79,00"
                    />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor={`tier-fixed-${index}`}>
                      {t("settings.channels.tierFixed")}
                    </FieldLabel>
                    <Input
                      id={`tier-fixed-${index}`}
                      inputMode="decimal"
                      value={tier.fixedFee}
                      onChange={(event) => updateTier(index, { fixedFee: event.target.value })}
                      placeholder="0,00"
                    />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor={`tier-freight-${index}`}>
                      {t("settings.channels.tierFreight")}
                    </FieldLabel>
                    <Input
                      id={`tier-freight-${index}`}
                      inputMode="decimal"
                      value={tier.freight}
                      onChange={(event) => updateTier(index, { freight: event.target.value })}
                      placeholder="0,00"
                    />
                  </Field>
                  <IconButton
                    type="button"
                    variant="destructive"
                    size="icon-lg"
                    label={t("settings.channels.removeTier")}
                    onClick={() =>
                      setForm((current) =>
                        current
                          ? {
                              ...current,
                              tiers: current.tiers.filter((_, i) => i !== index),
                            }
                          : current,
                      )
                    }
                  >
                    <X aria-hidden="true" />
                  </IconButton>
                </div>
              ))}
              <Button
                type="button"
                variant="outline"
                size="lg"
                className="w-full sm:w-auto"
                onClick={() =>
                  setForm((current) =>
                    current ? { ...current, tiers: [...current.tiers, { ...emptyTier }] } : current,
                  )
                }
              >
                <Plus data-icon="inline-start" aria-hidden="true" />
                {t("settings.channels.addTier")}
              </Button>
            </div>

            {err ? <FieldError>{err}</FieldError> : null}
            <DialogFooter>
              <Button type="button" variant="outline" size="lg" onClick={closeForm} disabled={busy}>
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
        open={pendingDelete !== null}
        name={pendingDelete?.name ?? ""}
        busy={busy}
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => void remove()}
      />
    </>
  );
}
