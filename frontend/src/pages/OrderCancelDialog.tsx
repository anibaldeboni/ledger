import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { LedgerService } from "../../bindings/ledger";
import type {
  Order,
  ProductionColumn,
  ProductionOrder,
} from "../../bindings/ledger/internal/domain/models";
import { ErrorBanner } from "../components/error-banner";
import { Button } from "../components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../components/ui/dialog";
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "../components/ui/field";
import { NativeSelect } from "../components/ui/native-select";
import { Switch } from "../components/ui/switch";
import { Textarea } from "../components/ui/textarea";
import { useAsync } from "../lib/hooks";
import {
  cancellableStages,
  unfinishedTicketsForSalesOrder,
} from "../lib/orders";

export type CancelOrderMove = {
  enabled: boolean;
  columnId: number;
  note: string;
};

export function OrderCancelDialog({
  open,
  order,
  busy,
  onClose,
  onConfirm,
}: {
  open: boolean;
  order: Order;
  busy: boolean;
  onClose: () => void;
  onConfirm: (action: "keep" | "cancel", move: CancelOrderMove) => void;
}) {
  const { t } = useTranslation();
  const lists = useAsync(
    async () => {
      if (!open) {
        return {
          columns: [] as ProductionColumn[],
          orders: [] as ProductionOrder[],
        };
      }
      const [columns, orders] = await Promise.all([
        LedgerService.ListProductionColumns(),
        LedgerService.ListProductionOrders(),
      ]);
      return {
        columns: columns ?? [],
        orders: orders ?? [],
      };
    },
    [open, order.id],
  );
  const columns = lists.data?.columns ?? [];
  const productionOrders = lists.data?.orders ?? [];
  const cancellable = cancellableStages(columns);
  const unfinished = unfinishedTicketsForSalesOrder(
    order.id,
    productionOrders,
    columns,
  );
  const [action, setAction] = useState<"keep" | "cancel">("keep");
  const [moveEnabled, setMoveEnabled] = useState(false);
  const [columnId, setColumnId] = useState(0);
  const [note, setNote] = useState("");

  useEffect(() => {
    if (!open) return;
    setAction("keep");
    setMoveEnabled(false);
    setColumnId(0);
    setNote("");
  }, [open, order.id]);

  useEffect(() => {
    if (columnId !== 0) return;
    if (cancellable.length > 0) setColumnId(cancellable[0].id);
  }, [cancellable, columnId]);

  const canOfferMove =
    action === "keep" && unfinished.length > 0 && cancellable.length > 0;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <DialogContent className="max-h-[min(90vh,42rem)] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {t("orders.cancelDialog.title", { code: order.code })}
          </DialogTitle>
          <DialogDescription>{t("orders.cancelDialog.description")}</DialogDescription>
        </DialogHeader>

        {lists.error ? <ErrorBanner>{lists.error}</ErrorBanner> : null}

        <FieldGroup className="gap-4">
          <Field>
            <FieldLabel htmlFor="order-cancel-production-action">
              {t("orders.cancelDialog.productionAction")}
            </FieldLabel>
            <NativeSelect
              id="order-cancel-production-action"
              name="order-cancel-production-action"
              value={action}
              disabled={busy}
              onChange={(event) => {
                const next = event.target.value as "keep" | "cancel";
                setAction(next);
                if (next !== "keep") setMoveEnabled(false);
              }}
            >
              <option value="keep">{t("orders.cancelDialog.actionKeep")}</option>
              <option value="cancel">{t("orders.cancelDialog.actionCancel")}</option>
            </NativeSelect>
            <FieldDescription>
              {action === "keep"
                ? t("orders.cancelDialog.actionKeepHint")
                : t("orders.cancelDialog.actionCancelHint")}
            </FieldDescription>
          </Field>

          {action === "keep" && unfinished.length > 0 && cancellable.length === 0 ? (
            <FieldDescription>{t("orders.cancelDialog.noStage")}</FieldDescription>
          ) : null}

          {canOfferMove ? (
            <>
              <Field orientation="horizontal">
                <Switch
                  id="order-cancel-move-tickets"
                  checked={moveEnabled}
                  disabled={busy}
                  onCheckedChange={setMoveEnabled}
                />
                <FieldLabel htmlFor="order-cancel-move-tickets">
                  {t("orders.cancelDialog.moveTickets", {
                    count: unfinished.length,
                  })}
                </FieldLabel>
              </Field>
              {moveEnabled ? (
                <>
                  <Field>
                    <FieldLabel htmlFor="order-cancel-stage">
                      {t("orders.cancelDialog.stage")}
                    </FieldLabel>
                    <NativeSelect
                      id="order-cancel-stage"
                      name="order-cancel-stage"
                      value={columnId}
                      disabled={busy}
                      onChange={(event) => setColumnId(Number(event.target.value))}
                    >
                      {cancellable.map((column) => (
                        <option key={column.id} value={column.id}>
                          {column.name}
                        </option>
                      ))}
                    </NativeSelect>
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="order-cancel-note">
                      {t("orders.cancelDialog.noteLabel")}
                    </FieldLabel>
                    <Textarea
                      id="order-cancel-note"
                      name="order-cancel-note"
                      value={note}
                      maxLength={500}
                      disabled={busy}
                      placeholder={t("orders.cancelDialog.notePlaceholder")}
                      onChange={(event) => setNote(event.target.value)}
                    />
                  </Field>
                </>
              ) : null}
            </>
          ) : null}
        </FieldGroup>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            size="lg"
            disabled={busy}
            onClick={onClose}
          >
            {t("orders.cancelDialog.dismiss")}
          </Button>
          <Button
            type="button"
            variant="destructive"
            size="lg"
            disabled={busy}
            onClick={() =>
              onConfirm(action, {
                enabled: canOfferMove && moveEnabled && columnId > 0,
                columnId,
                note: note.trim(),
              })
            }
          >
            {t("orders.cancelDialog.confirm")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
