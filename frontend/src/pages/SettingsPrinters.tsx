import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pencil, Plus, Printer as PrinterIcon, Trash2 } from "lucide-react";
import { LedgerService } from "../../bindings/ledger";
import type { Printer } from "../../bindings/ledger/internal/domain/models";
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

type PrinterForm = {
  id: number;
  name: string;
  purchase: string;
  resale: string;
  lifespan: string;
  watts: string;
  maintenance: string;
};

const emptyForm: PrinterForm = {
  id: 0,
  name: "",
  purchase: "",
  resale: "",
  lifespan: "",
  watts: "",
  maintenance: "",
};

export function PrintersSection({ list }: { list: Async<Printer[]> }) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage ?? i18n.language;
  const rows = list.data ?? [];
  const [form, setForm] = useState<PrinterForm | null>(null);
  const [nameError, setNameError] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<Printer | null>(null);
  const [err, setErr, clearErr] = useActionError();
  const { busy, run } = useSubmission();

  function openCreate() {
    clearErr();
    setNameError(false);
    setForm(emptyForm);
  }

  function openEdit(printer: Printer) {
    clearErr();
    setNameError(false);
    setForm({
      id: printer.id,
      name: printer.name,
      purchase: String(printer.purchasePrice),
      resale: String(printer.resalePrice),
      lifespan: String(printer.lifespanHours),
      watts: String(printer.powerWatts),
      maintenance: String(printer.maintenancePerHour),
    });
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
        await LedgerService.SavePrinter({
          id: form.id,
          name: form.name.trim(),
          purchasePrice: parseNum(form.purchase) ?? 0,
          resalePrice: parseNum(form.resale) ?? 0,
          lifespanHours: parseNum(form.lifespan) ?? 0,
          powerWatts: parseNum(form.watts) ?? 0,
          maintenancePerHour: parseNum(form.maintenance) ?? 0,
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
        await LedgerService.DeletePrinter(item.id);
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
            <PrinterIcon aria-hidden="true" className="size-6 text-muted-foreground" />
            {t("settings.printers.title")}
          </span>
        }
        description={t("settings.printers.description")}
        actions={
          <Button type="button" size="lg" onClick={openCreate}>
            <Plus data-icon="inline-start" aria-hidden="true" />
            {t("settings.printers.add")}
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
            icon={PrinterIcon}
            title={t("settings.printers.empty")}
            description={t("settings.printers.emptyHint")}
          />
        ) : (
          <TableSurface className="overflow-hidden">
            <Table className="min-w-[64rem]">
              <TableHeader>
                <TableRow>
                  <TableHead>{t("settings.printers.table.name")}</TableHead>
                  <TableHead className="text-right">{t("settings.printers.table.purchase")}</TableHead>
                  <TableHead className="text-right">{t("settings.printers.table.resale")}</TableHead>
                  <TableHead className="text-right">{t("settings.printers.table.lifespan")}</TableHead>
                  <TableHead className="text-right">{t("settings.printers.table.power")}</TableHead>
                  <TableHead className="text-right">{t("settings.printers.table.maintenance")}</TableHead>
                  <TableHead className="w-14" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((printer) => (
                  <TableRow key={printer.id}>
                    <TableCell className="font-medium">{printer.name}</TableCell>
                    <TableCell className="text-right tabular-nums">{brl(printer.purchasePrice, locale)}</TableCell>
                    <TableCell className="text-right tabular-nums">{brl(printer.resalePrice, locale)}</TableCell>
                    <TableCell className="text-right tabular-nums">{printer.lifespanHours.toLocaleString(locale)}</TableCell>
                    <TableCell className="text-right tabular-nums">{printer.powerWatts.toLocaleString(locale)}</TableCell>
                    <TableCell className="text-right tabular-nums">{brl(printer.maintenancePerHour, locale)}</TableCell>
                    <TableCell>
                      <div className="flex justify-end">
                        <RowActions
                          label={t("settings.rowActions", { item: printer.name })}
                          actions={[
                            { label: t("common.edit"), icon: Pencil, onSelect: () => openEdit(printer) },
                            {
                              label: t("common.delete"),
                              icon: Trash2,
                              onSelect: () => setPendingDelete(printer),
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
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>
              {form?.id ? t("settings.printers.editTitle") : t("settings.printers.newTitle")}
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
                <FieldLabel htmlFor="settings-printer-name">
                  {t("settings.printers.fields.name")}
                </FieldLabel>
                <Input
                  id="settings-printer-name"
                  name="printer-name"
                  autoComplete="off"
                  aria-invalid={nameError || undefined}
                  value={form?.name ?? ""}
                  onChange={(event) => {
                    setNameError(false);
                    setForm((current) => (current ? { ...current, name: event.target.value } : current));
                  }}
                  placeholder={t("settings.printers.namePlaceholder")}
                />
                {nameError ? <FieldError>{t("settings.nameRequired")}</FieldError> : null}
              </Field>
              <FieldGroup className="grid gap-4 sm:grid-cols-2">
                <Field>
                  <FieldLabel htmlFor="settings-printer-purchase">
                    {t("settings.printers.fields.purchase")}
                  </FieldLabel>
                  <Input
                    id="settings-printer-purchase"
                    name="printer-purchase"
                    autoComplete="off"
                    inputMode="decimal"
                    value={form?.purchase ?? ""}
                    onChange={(event) => setForm((current) => (current ? { ...current, purchase: event.target.value } : current))}
                    placeholder="4500"
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="settings-printer-resale">
                    {t("settings.printers.fields.resale")}
                  </FieldLabel>
                  <Input
                    id="settings-printer-resale"
                    name="printer-resale"
                    autoComplete="off"
                    inputMode="decimal"
                    value={form?.resale ?? ""}
                    onChange={(event) => setForm((current) => (current ? { ...current, resale: event.target.value } : current))}
                    placeholder="500"
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="settings-printer-lifespan">
                    {t("settings.printers.fields.lifespan")}
                  </FieldLabel>
                  <Input
                    id="settings-printer-lifespan"
                    name="printer-lifespan"
                    autoComplete="off"
                    inputMode="decimal"
                    value={form?.lifespan ?? ""}
                    onChange={(event) => setForm((current) => (current ? { ...current, lifespan: event.target.value } : current))}
                    placeholder="5000"
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="settings-printer-power">
                    {t("settings.printers.fields.power")}
                  </FieldLabel>
                  <Input
                    id="settings-printer-power"
                    name="printer-power"
                    autoComplete="off"
                    inputMode="decimal"
                    value={form?.watts ?? ""}
                    onChange={(event) => setForm((current) => (current ? { ...current, watts: event.target.value } : current))}
                    placeholder="250"
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="settings-printer-maintenance">
                    {t("settings.printers.fields.maintenance")}
                  </FieldLabel>
                  <Input
                    id="settings-printer-maintenance"
                    name="printer-maintenance"
                    autoComplete="off"
                    inputMode="decimal"
                    value={form?.maintenance ?? ""}
                    onChange={(event) => setForm((current) => (current ? { ...current, maintenance: event.target.value } : current))}
                    placeholder="1,20"
                  />
                </Field>
              </FieldGroup>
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
