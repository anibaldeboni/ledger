import { useTranslation } from "react-i18next";
import { ConfirmDialog } from "../components/confirm-dialog";

export { TableSurface } from "../components/table-surface";
export { RowActions, type RowAction } from "../components/row-actions";
export { EmptyState as SectionEmpty } from "../components/empty-state";

/** Two-step delete confirmation shared by the table sections. */
export function ConfirmDelete({
  open,
  name,
  busy,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  name: string;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const { t } = useTranslation();
  return (
    <ConfirmDialog
      open={open}
      title={t("settings.deleteTitle", { name })}
      description={t("settings.deleteDescription")}
      confirmLabel={t("common.delete")}
      busy={busy}
      onCancel={onCancel}
      onConfirm={onConfirm}
    />
  );
}
