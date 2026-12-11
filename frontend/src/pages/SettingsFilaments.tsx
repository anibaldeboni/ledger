import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pencil, Plus, Spool, Trash2 } from "lucide-react";
import { LedgerService } from "../../bindings/ledger";
import type { Filament } from "../../bindings/ledger/internal/domain/models";
import { ColorSwatch } from "../components/color-swatch";
import { ErrorBanner } from "../components/error-banner";
import { PageHeader } from "../components/page-header";
import { StatePanel } from "../components/state-panel";
import { Badge } from "../components/ui/badge";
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

type FilamentForm = { id: number; name: string; material: string; color: string; price: string };

const defaultColor = "#8b93a9";

const emptyForm: FilamentForm = {
  id: 0,
  name: "",
  material: "",
  color: defaultColor,
  price: "",
};

export function FilamentsSection({ list }: { list: Async<Filament[]> }) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage ?? i18n.language;
  const rows = list.data ?? [];
  const [form, setForm] = useState<FilamentForm | null>(null);
  const [nameError, setNameError] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<Filament | null>(null);
  const [err, setErr, clearErr] = useActionError();
  const { busy, run } = useSubmission();

  function openCreate() {
    clearErr();
    setNameError(false);
    setForm(emptyForm);
  }

  function openEdit(filament: Filament) {
    clearErr();
    setNameError(false);
    setForm({
      id: filament.id,
      name: filament.name,
      material: filament.material,
      color: filament.color || defaultColor,
      price: String(filament.pricePerKg),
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
        await LedgerService.SaveFilament({
          id: form.id,
          name: form.name.trim(),
          material: form.material.trim(),
          color: form.color,
          pricePerKg: parseNum(form.price) ?? 0,
          source: "manual",
          spoolmanId: null,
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
        await LedgerService.DeleteFilament(item.id);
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
            <Spool aria-hidden="true" className="size-6 text-muted-foreground" />
            {t("settings.filaments.title")}
          </span>
        }
        description={t("settings.filaments.description")}
        actions={
          <Button type="button" size="lg" onClick={openCreate}>
            <Plus data-icon="inline-start" aria-hidden="true" />
            {t("settings.filaments.add")}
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
            icon={Spool}
            title={t("settings.filaments.empty")}
            description={t("settings.filaments.emptyHint")}
          />
        ) : (
          <TableSurface className="overflow-hidden">
            <Table className="min-w-[48rem]">
              <TableHeader>
                <TableRow>
                  <TableHead className="w-10" />
                  <TableHead>{t("settings.filaments.name")}</TableHead>
                  <TableHead>{t("settings.filaments.material")}</TableHead>
                  <TableHead className="text-right">{t("settings.filaments.pricePerKg")}</TableHead>
                  <TableHead>{t("settings.filaments.source")}</TableHead>
                  <TableHead className="w-14" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((filament) => (
                  <TableRow key={filament.id}>
                    <TableCell>
                      <ColorSwatch color={filament.color} />
                    </TableCell>
                    <TableCell className="font-medium">{filament.name}</TableCell>
                    <TableCell className="text-muted-foreground">{filament.material || "—"}</TableCell>
                    <TableCell className="text-right tabular-nums">{brl(filament.pricePerKg, locale)}</TableCell>
                    <TableCell>
                      {filament.source === "spoolman" ? (
                        <Badge variant="secondary">Spoolman</Badge>
                      ) : (
                        <Badge variant="outline">{t("settings.filaments.manual")}</Badge>
                      )}
                    </TableCell>
                    <TableCell>
                      <div className="flex justify-end">
                        <RowActions
                          label={t("settings.rowActions", { item: filament.name })}
                          actions={[
                            { label: t("common.edit"), icon: Pencil, onSelect: () => openEdit(filament) },
                            {
                              label: t("common.delete"),
                              icon: Trash2,
                              onSelect: () => setPendingDelete(filament),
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
              {form?.id ? t("settings.filaments.editTitle") : t("settings.filaments.newTitle")}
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
              <FieldGroup className="grid gap-4 sm:grid-cols-2">
                <Field data-invalid={nameError}>
                  <FieldLabel htmlFor="settings-filament-name">{t("settings.filaments.name")}</FieldLabel>
                  <Input
                    id="settings-filament-name"
                    name="filament-name"
                    autoComplete="off"
                    aria-invalid={nameError || undefined}
                    value={form?.name ?? ""}
                    onChange={(event) => {
                      setNameError(false);
                      setForm((current) => (current ? { ...current, name: event.target.value } : current));
                    }}
                    placeholder={t("settings.filaments.namePlaceholder")}
                  />
                  {nameError ? <FieldError>{t("settings.nameRequired")}</FieldError> : null}
                </Field>
                <Field>
                  <FieldLabel htmlFor="settings-filament-material">
                    {t("settings.filaments.material")}
                  </FieldLabel>
                  <Input
                    id="settings-filament-material"
                    name="filament-material"
                    autoComplete="off"
                    value={form?.material ?? ""}
                    onChange={(event) => setForm((current) => (current ? { ...current, material: event.target.value } : current))}
                    placeholder={t("settings.filaments.materialPlaceholder")}
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="settings-filament-color">{t("settings.filaments.color")}</FieldLabel>
                  <Input
                    id="settings-filament-color"
                    name="filament-color"
                    className="w-full cursor-pointer p-1"
                    type="color"
                    value={form?.color ?? defaultColor}
                    onChange={(event) => setForm((current) => (current ? { ...current, color: event.target.value } : current))}
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="settings-filament-price">{t("settings.filaments.price")}</FieldLabel>
                  <Input
                    id="settings-filament-price"
                    name="filament-price"
                    autoComplete="off"
                    inputMode="decimal"
                    value={form?.price ?? ""}
                    onChange={(event) => setForm((current) => (current ? { ...current, price: event.target.value } : current))}
                    placeholder="99"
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
