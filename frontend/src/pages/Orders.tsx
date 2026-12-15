import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Eye, Pencil, Plus, Search, ShoppingCart, Trash2 } from "lucide-react";
import { LedgerService } from "../../bindings/ledger";
import type { Order } from "../../bindings/ledger/internal/domain/models";
import { ConfirmDialog } from "../components/confirm-dialog";
import { EmptyState } from "../components/empty-state";
import { ErrorBanner } from "../components/error-banner";
import { OrderStatusBadge } from "../components/order-status-badge";
import { ListToolbar, Page } from "../components/page";
import { PageHeader } from "../components/page-header";
import { RowActions } from "../components/row-actions";
import { StatePanel } from "../components/state-panel";
import { TableSurface } from "../components/table-surface";
import { Button } from "../components/ui/button";
import { Field, FieldLabel } from "../components/ui/field";
import { Input } from "../components/ui/input";
import { NativeSelect } from "../components/ui/native-select";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "../components/ui/table";
import { brl } from "../lib/format";
import { useActionError, useAsync, useSubmission } from "../lib/hooks";
import {
  filterOrders,
  formatOrderDate,
  orderListDate,
  orderStatuses,
} from "../lib/orders";

export default function Orders({
  onNew,
  onOpen,
}: {
  onNew: () => void;
  onOpen: (id: number) => void;
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage ?? i18n.language;
  const orders = useAsync(async () => (await LedgerService.ListOrders()) ?? [], []);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [pendingDelete, setPendingDelete] = useState<Order | null>(null);
  const [actionError, setActionError, clearActionError] = useActionError();
  const { busy, run } = useSubmission();

  const list = orders.data ?? [];
  const filtered = filterOrders(list, { query, status, from, to });

  async function remove() {
    const order = pendingDelete;
    if (!order) return;
    setPendingDelete(null);
    await run(async () => {
      clearActionError();
      try {
        await LedgerService.DeleteOrder(order.id);
        orders.reload();
      } catch (e) {
        setActionError(e);
      }
    });
  }

  return (
    <Page>
      <PageHeader
        title={t("orders.title")}
        description={t("orders.description")}
        actions={
          <Button type="button" variant="cta" size="lg" onClick={onNew}>
            <Plus data-icon="inline-start" aria-hidden="true" />
            {t("orders.create")}
          </Button>
        }
      />

      <ListToolbar>
        <Field className="w-full sm:max-w-xs">
          <FieldLabel htmlFor="orders-search">{t("orders.searchLabel")}</FieldLabel>
          <Input
            id="orders-search"
            name="orders-search"
            type="search"
            autoComplete="off"
            placeholder={t("orders.searchPlaceholder")}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </Field>
        <Field className="w-full sm:w-44">
          <FieldLabel htmlFor="orders-status">{t("orders.filterStatus")}</FieldLabel>
          <NativeSelect
            id="orders-status"
            name="orders-status"
            value={status}
            onChange={(event) => setStatus(event.target.value)}
          >
            <option value="all">{t("orders.filterAllStatuses")}</option>
            {orderStatuses.map((item) => (
              <option key={item} value={item}>
                {t(`orders.status.${item}`)}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field className="w-full sm:w-40">
          <FieldLabel htmlFor="orders-from">{t("orders.filterFrom")}</FieldLabel>
          <Input
            id="orders-from"
            name="orders-from"
            type="date"
            value={from}
            onChange={(event) => setFrom(event.target.value)}
          />
        </Field>
        <Field className="w-full sm:w-40">
          <FieldLabel htmlFor="orders-to">{t("orders.filterTo")}</FieldLabel>
          <Input
            id="orders-to"
            name="orders-to"
            type="date"
            value={to}
            onChange={(event) => setTo(event.target.value)}
          />
        </Field>
      </ListToolbar>

      {orders.error ? <ErrorBanner>{orders.error}</ErrorBanner> : null}
      {actionError ? <ErrorBanner>{actionError}</ErrorBanner> : null}

      {orders.loading && !orders.data ? (
        <StatePanel message={t("orders.loading")} busy />
      ) : list.length === 0 ? (
        <EmptyState
          icon={ShoppingCart}
          title={t("orders.emptyTitle")}
          description={t("orders.empty")}
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={Search}
          title={t("orders.noResultsTitle")}
          description={t("orders.noResults")}
        />
      ) : (
        <TableSurface className="overflow-hidden">
          <Table className="min-w-[52rem]">
            <TableCaption className="sr-only">{t("orders.title")}</TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead className="w-28">{t("orders.table.code")}</TableHead>
                <TableHead>{t("orders.table.client")}</TableHead>
                <TableHead className="w-32">{t("orders.table.status")}</TableHead>
                <TableHead className="w-32">{t("orders.table.date")}</TableHead>
                <TableHead className="w-36 text-right">{t("orders.table.total")}</TableHead>
                <TableHead className="w-36 text-right">{t("orders.table.profit")}</TableHead>
                <TableHead className="w-14" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((order) => (
                <TableRow key={order.id}>
                  <TableCell className="font-medium tabular-nums">
                    {order.code || `#${order.id}`}
                  </TableCell>
                  <TableCell className="max-w-0">
                    <span className="block truncate font-medium">{order.clientName}</span>
                  </TableCell>
                  <TableCell>
                    <OrderStatusBadge status={order.status} />
                  </TableCell>
                  <TableCell className="tabular-nums text-muted-foreground">
                    {formatOrderDate(orderListDate(order), locale) || "—"}
                  </TableCell>
                  <TableCell className="text-right font-semibold tabular-nums">
                    {brl(order.totalPaidByCustomer, locale)}
                  </TableCell>
                  <TableCell
                    className={`text-right tabular-nums ${
                      order.netProfit < 0 ? "text-destructive" : ""
                    }`}
                  >
                    {brl(order.netProfit, locale)}
                  </TableCell>
                  <TableCell>
                    <div className="flex justify-end">
                      <RowActions
                        label={t("settings.rowActions", {
                          item: order.code || order.clientName,
                        })}
                        actions={[
                          {
                            label:
                              order.status === "draft" ? t("orders.editDraft") : t("orders.open"),
                            icon: order.status === "draft" ? Pencil : Eye,
                            onSelect: () => onOpen(order.id),
                          },
                          ...(order.status === "draft"
                            ? [
                                {
                                  label: t("orders.deleteDraft"),
                                  icon: Trash2,
                                  onSelect: () => setPendingDelete(order),
                                  destructive: true,
                                },
                              ]
                            : []),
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

      <ConfirmDialog
        open={pendingDelete !== null}
        title={t("orders.deleteConfirmTitle", {
          code: pendingDelete?.code ?? "",
        })}
        description={t("orders.deleteConfirmDescription")}
        confirmLabel={t("common.delete")}
        busy={busy}
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => void remove()}
      />
    </Page>
  );
}
