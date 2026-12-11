import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pencil, Plus, Tags, Trash2 } from "lucide-react";
import { LedgerService } from "../../bindings/ledger";
import type { CostCategory } from "../../bindings/ledger/internal/domain/models";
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

type CategoryForm = { id: number; name: string; value: string };

const emptyForm: CategoryForm = { id: 0, name: "", value: "" };

export function CostCategoriesSection({ list }: { list: Async<CostCategory[]> }) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage ?? i18n.language;
  const rows = list.data ?? [];
  const [form, setForm] = useState<CategoryForm | null>(null);
  const [nameError, setNameError] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<CostCategory | null>(null);
  const [err, setErr, clearErr] = useActionError();
  const { busy, run } = useSubmission();

  function openCreate() {
    clearErr();
    setNameError(false);
    setForm(emptyForm);
  }

  function openEdit(category: CostCategory) {
    clearErr();
    setNameError(false);
    setForm({ id: category.id, name: category.name, value: String(category.defaultValue) });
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
        await LedgerService.SaveCostCategory({
          id: form.id,
          name: form.name.trim(),
          defaultValue: parseNum(form.value) ?? 0,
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
        await LedgerService.DeleteCostCategory(item.id);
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
            <Tags aria-hidden="true" className="size-6 text-muted-foreground" />
            {t("settings.categories.title")}
          </span>
        }
        description={t("settings.categories.description")}
        actions={
          <Button type="button" size="lg" onClick={openCreate}>
            <Plus data-icon="inline-start" aria-hidden="true" />
            {t("settings.categories.add")}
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
            icon={Tags}
            title={t("settings.categories.empty")}
            description={t("settings.categories.emptyHint")}
          />
        ) : (
          <TableSurface className="overflow-hidden">
            <Table className="min-w-[28rem]">
              <TableHeader>
                <TableRow>
                  <TableHead>{t("settings.categories.name")}</TableHead>
                  <TableHead className="text-right">{t("settings.categories.defaultValue")}</TableHead>
                  <TableHead className="w-14" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((category) => (
                  <TableRow key={category.id}>
                    <TableCell className="font-medium">{category.name}</TableCell>
                    <TableCell className="text-right tabular-nums">{brl(category.defaultValue, locale)}</TableCell>
                    <TableCell>
                      <div className="flex justify-end">
                        <RowActions
                          label={t("settings.rowActions", { item: category.name })}
                          actions={[
                            { label: t("common.edit"), icon: Pencil, onSelect: () => openEdit(category) },
                            {
                              label: t("common.delete"),
                              icon: Trash2,
                              onSelect: () => setPendingDelete(category),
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
              {form?.id ? t("settings.categories.editTitle") : t("settings.categories.newTitle")}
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
                <FieldLabel htmlFor="settings-category-name">{t("settings.categories.name")}</FieldLabel>
                <Input
                  id="settings-category-name"
                  name="category-name"
                  autoComplete="off"
                  aria-invalid={nameError || undefined}
                  value={form?.name ?? ""}
                  onChange={(event) => {
                    setNameError(false);
                    setForm((current) => (current ? { ...current, name: event.target.value } : current));
                  }}
                  placeholder={t("settings.categories.namePlaceholder")}
                />
                {nameError ? <FieldError>{t("settings.nameRequired")}</FieldError> : null}
              </Field>
              <Field>
                <FieldLabel htmlFor="settings-category-value">{t("settings.categories.value")}</FieldLabel>
                <Input
                  id="settings-category-value"
                  name="category-value"
                  autoComplete="off"
                  inputMode="decimal"
                  value={form?.value ?? ""}
                  onChange={(event) => setForm((current) => (current ? { ...current, value: event.target.value } : current))}
                  placeholder="0"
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
