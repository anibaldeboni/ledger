import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { ProductionColumn } from "../../bindings/ledger/internal/domain/models";
import { LedgerService } from "../../bindings/ledger";
import { ConfirmDialog } from "../components/confirm-dialog";
import { ErrorBanner } from "../components/error-banner";
import { Page } from "../components/page";
import { PageHeader } from "../components/page-header";
import { StatePanel } from "../components/state-panel";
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
    <Page>
      <PageHeader
        title={t("production.columns.title")}
        description={t("production.columns.hint")}
      />

      {columns.error ? <ErrorBanner>{columns.error}</ErrorBanner> : null}
      {actionError ? <ErrorBanner>{actionError}</ErrorBanner> : null}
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

      <ConfirmDialog
        open={pendingDelete !== null}
        title={t("production.columns.confirmDeleteTitle", { name: pendingDelete?.name ?? "" })}
        description={t("production.columns.confirmDeleteDescription")}
        confirmLabel={t("production.columns.delete")}
        busy={busy}
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => void confirmDelete()}
      />
    </Page>
  );
}
