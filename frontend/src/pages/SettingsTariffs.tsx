import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pencil, Plus, Trash2, Zap } from "lucide-react";
import { LedgerService } from "../../bindings/ledger";
import type { Tariff } from "../../bindings/ledger/internal/domain/models";
import { ErrorBanner } from "../components/error-banner";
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
import { brl, parseNum } from "../lib/format";
import { useActionError, useSubmission } from "../lib/hooks";
import type { Async } from "../lib/hooks";
import { ConfirmDelete, RowActions, SectionEmpty, TableSurface } from "./settings-shared";

type TariffForm = { id: number; name: string; kwh: string };

const emptyForm: TariffForm = { id: 0, name: "", kwh: "" };

export function TariffsSection({ list }: { list: Async<Tariff[]> }) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage ?? i18n.language;
  const rows = list.data ?? [];
  const [form, setForm] = useState<TariffForm | null>(null);
  const [nameError, setNameError] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<Tariff | null>(null);
  const [err, setErr, clearErr] = useActionError();
  const { busy, run } = useSubmission();

  function openCreate() {
    clearErr();
    setNameError(false);
    setForm(emptyForm);
  }

  function openEdit(tariff: Tariff) {
    clearErr();
    setNameError(false);
    setForm({ id: tariff.id, name: tariff.name, kwh: String(tariff.kwhPrice) });
  }

  function closeForm() {
    setForm(null);
    setNameError(false);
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
        await LedgerService.SaveTariff({
          id: form.id,
          name: form.name.trim(),
          kwhPrice: parseNum(form.kwh) ?? 0,
        });
        closeForm();
        list.reload();
      } catch (e) {
        setErr(e);
      }
    });
  }

  async function remove() {
    const item = pendingDelete;
    if (!item) return;
    setPendingDelete(null);
    await run(async () => {
      clearErr();
      try {
        await LedgerService.DeleteTariff(item.id);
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
            <Zap aria-hidden="true" className="size-6 text-muted-foreground" />
            {t("settings.tariffs.title")}
          </span>
        }
        description={t("settings.tariffs.description")}
        actions={
          <Button type="button" size="lg" onClick={openCreate}>
            <Plus data-icon="inline-start" aria-hidden="true" />
            {t("settings.tariffs.add")}
          </Button>
        }
      />

      <div className="flex flex-col gap-4">
        {err && !form ? <ErrorBanner>{err}</ErrorBanner> : null}
        {list.error ? <ErrorBanner>{list.error}</ErrorBanner> : null}
        {list.loading && !list.data ? (
          <StatePanel message={t("settings.loading")} busy />
        ) : rows.length === 0 ? (
          <SectionEmpty
            icon={Zap}
            title={t("settings.tariffs.empty")}
            description={t("settings.tariffs.emptyHint")}
          />
        ) : (
          <TableSurface className="overflow-hidden">
            <Table className="min-w-[28rem]">
              <TableHeader>
                <TableRow>
                  <TableHead>{t("settings.tariffs.name")}</TableHead>
                  <TableHead className="text-right">{t("settings.tariffs.kwh")}</TableHead>
                  <TableHead className="w-14" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((tariff) => (
                  <TableRow key={tariff.id}>
                    <TableCell className="font-medium">{tariff.name}</TableCell>
                    <TableCell className="text-right tabular-nums">{brl(tariff.kwhPrice, locale)}</TableCell>
                    <TableCell>
                      <div className="flex justify-end">
                        <RowActions
                          label={t("settings.rowActions", { item: tariff.name })}
                          actions={[
                            { label: t("common.edit"), icon: Pencil, onSelect: () => openEdit(tariff) },
                            {
                              label: t("common.delete"),
                              icon: Trash2,
                              onSelect: () => setPendingDelete(tariff),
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
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {form?.id ? t("settings.tariffs.editTitle") : t("settings.tariffs.newTitle")}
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
                <FieldLabel htmlFor="settings-tariff-name">{t("settings.tariffs.name")}</FieldLabel>
                <Input
                  id="settings-tariff-name"
                  name="tariff-name"
                  autoComplete="off"
                  aria-invalid={nameError || undefined}
                  value={form?.name ?? ""}
                  onChange={(event) => {
                    setNameError(false);
                    setForm((current) => (current ? { ...current, name: event.target.value } : current));
                  }}
                  placeholder={t("settings.tariffs.namePlaceholder")}
                />
                {nameError ? <FieldError>{t("settings.nameRequired")}</FieldError> : null}
              </Field>
              <Field>
                <FieldLabel htmlFor="settings-tariff-kwh">{t("settings.tariffs.pricePerKwh")}</FieldLabel>
                <Input
                  id="settings-tariff-kwh"
                  name="tariff-kwh"
                  autoComplete="off"
                  inputMode="decimal"
                  value={form?.kwh ?? ""}
                  onChange={(event) => setForm((current) => (current ? { ...current, kwh: event.target.value } : current))}
                  placeholder={t("settings.tariffs.pricePlaceholder")}
                />
              </Field>
            </FieldGroup>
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
