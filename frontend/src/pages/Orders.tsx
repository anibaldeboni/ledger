import { useState } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "cn";
import { Plus, Search, ShoppingCart } from "lucide-react";
import { LedgerService } from "../../bindings/ledger";
import type { Order } from "../../bindings/ledger/internal/domain/models";
import { DataTable, type DataTableColumn } from "../components/data-table";
import { EmptyState } from "../components/empty-state";
import { ErrorBanner } from "../components/error-banner";
import { OrderStatusBadge } from "../components/order-status-badge";
import { ListToolbar, Page } from "../components/page";
import { PageHeader } from "../components/page-header";
import { StatePanel } from "../components/state-panel";
import { Button } from "../components/ui/button";
import { Field, FieldLabel } from "../components/ui/field";
import { Input } from "../components/ui/input";
import { NativeSelect } from "../components/ui/native-select";
import { brl } from "../lib/format";
import { useAsync } from "../lib/hooks";
import { prefKeys } from "../lib/prefs";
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

  const list = orders.data ?? [];
  const filtered = filterOrders(list, { query, status, from, to });

  const columns: DataTableColumn<Order>[] = [
    {
      id: "code",
      header: t("orders.table.code"),
      text: (order) => order.code || `#${order.id}`,
      headClassName: "w-28",
      cellClassName: "font-medium tabular-nums",
    },
    {
      id: "client",
      header: t("orders.table.client"),
      text: (order) => order.clientName,
      cellClassName: "font-medium",
    },
    {
      id: "status",
      header: t("orders.table.status"),
      cell: (order) => <OrderStatusBadge status={order.status} />,
      headClassName: "w-32",
    },
    {
      id: "date",
      header: t("orders.table.date"),
      text: (order) =>
        formatOrderDate(orderListDate(order), locale) || "—",
      headClassName: "w-32",
      cellClassName: "tabular-nums text-muted-foreground",
    },
    {
      id: "total",
      header: t("orders.table.total"),
      text: (order) => brl(order.totalPaidByCustomer, locale),
      headClassName: "w-36 text-right",
      cellClassName: "text-right font-semibold tabular-nums",
    },
    {
      id: "profit",
      header: t("orders.table.profit"),
      text: (order) => brl(order.netProfit, locale),
      headClassName: "w-36 text-right",
      cellClassName: (order) =>
        cn(
          "text-right tabular-nums",
          order.netProfit < 0 && "text-destructive",
        ),
    },
  ];

  return (
    <Page className="md:h-full md:min-h-0">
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
        <DataTable
          columns={columns}
          rows={filtered}
          rowKey={(order) => order.id}
          rowProps={(order) => ({
            className:
              "cursor-pointer focus-visible:bg-muted/50 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring focus-visible:outline-none",
            tabIndex: 0,
            "aria-label": t("orders.openLabel", {
              code: order.code || `#${order.id}`,
            }),
            onClick: () => onOpen(order.id),
            onKeyDown: (event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                onOpen(order.id);
              }
            },
          })}
          caption={t("orders.title")}
          pageSizeStorageKey={prefKeys.ordersTablePageSize}
          minWidthClassName="min-w-[48rem]"
          resetPageKey={`${query}|${status}|${from}|${to}`}
          pagination={{
            label: t("orders.pagination.label"),
            range: (start, end, total) =>
              t("orders.pagination.range", { start, end, total }),
            page: (page, pages) =>
              t("orders.pagination.page", { page, pages }),
            previous: t("orders.pagination.previous"),
            next: t("orders.pagination.next"),
            pageSizeLabel: t("orders.pagination.pageSize"),
            autoPageSizeLabel: t("orders.pagination.autoSize"),
          }}
        />
      )}
    </Page>
  );
}
