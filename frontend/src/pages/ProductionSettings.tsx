import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { ProductionColumn } from "../../bindings/ledger/internal/domain/models";
import { LedgerService } from "../../bindings/ledger";
import { PageHeader } from "../components/page-header";
import { StatePanel } from "../components/state-panel";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "../components/ui/alert-dialog";
import { FieldError } from "../components/ui/field";
import { useActionError, useAsync, useSubmission } from "../lib/hooks";
import ProductionStageManager from "./ProductionStageManager";

export default function ProductionSettings() {
  const { t } = useTranslation();
  const columns = useAsync(() => LedgerService.ListProductionColumns(), []);
  const stages = columns.data ?? [];
  const [pendingDelete, setPendingDelete] = useState<ProductionColumn | null>(null);
  const [actionError, setActionError, clearActionError] = useActionError();
  const { busy, run } = useSubmission();

  async function perform(action: () => Promise<unknown>): Promise<boolean> {
    clearActionError();
    try {
      const succeeded = await run(async () => {
        await action();
        columns.reload();
        return true;
      });
      return succeeded === true;
    } catch (error) {
      // Backend messages are wire-format strings; map them to localized copy.
      const message = error instanceof Error ? error.message : String(error);
      if (message === "Não é possível excluir esta coluna porque ela contém tickets.") {
        setActionError(t("production.columns.occupiedError"));
      } else if (message === "A coluna de entrada é obrigatória e não pode ser excluída.") {
        setActionError(t("production.columns.entryProtected"));
      } else if (message === "O quadro precisa de uma coluna de entrada.") {
        setActionError(t("production.columns.entryRequired"));
      } else if (message === "O nome da coluna é obrigatório.") {
        setActionError(t("production.columns.nameRequired"));
      } else {
        setActionError(error);
      }
      return false;
    }
  }

  async function confirmDelete() {
    const column = pendingDelete;
    if (!column) return;
    setPendingDelete(null);
    await perform(() => LedgerService.DeleteProductionColumn(column.id));
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title={t("production.columns.title")}
        description={t("production.columns.hint")}
      />

      {columns.error ? <FieldError>{columns.error}</FieldError> : null}
      {actionError ? <FieldError>{actionError}</FieldError> : null}
      {columns.loading && !columns.data ? (
        <StatePanel message={t("production.loading")} busy />
      ) : columns.data ? (
        <ProductionStageManager
          columns={stages}
          busy={busy}
          error={actionError}
          onAdd={(name) => perform(() => LedgerService.SaveProductionColumn({ id: 0, name, position: stages.length, isEntry: false, countsAsCancelled: false, marksFilamentsPrinted: false, completesOrder: false }))}
          onSave={(column) => perform(() => LedgerService.SaveProductionColumn(column))}
          onReorder={(ids) => perform(() => LedgerService.ReorderProductionColumns(ids))}
          onDelete={setPendingDelete}
        />
      ) : null}

      <AlertDialog open={pendingDelete !== null} onOpenChange={(open) => { if (!open) setPendingDelete(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t("production.columns.confirmDeleteTitle", { name: pendingDelete?.name ?? "" })}
            </AlertDialogTitle>
            <AlertDialogDescription>{t("production.columns.confirmDeleteDescription")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>{t("common.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={busy || !pendingDelete}
              onClick={() => void confirmDelete()}
            >
              {t("production.columns.delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
