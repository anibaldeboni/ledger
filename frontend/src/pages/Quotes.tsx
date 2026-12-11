import { useRef, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import {
  ArrowDown,
  ArrowUp,
  BetweenHorizontalStart,
  Calculator,
  ChevronLeft,
  ChevronRight,
  Minus,
  Pencil,
  Plus,
  Search,
  Send,
  Trash2,
} from "lucide-react";
import { LedgerService } from "../../bindings/ledger";
import type {
  ProductionOrderQuoteUsage,
  QuoteSummary,
} from "../../bindings/ledger/internal/domain/models";
import { ConfirmDialog } from "../components/confirm-dialog";
import { EmptyState } from "../components/empty-state";
import { ErrorBanner } from "../components/error-banner";
import { FilamentColors } from "../components/filament-colors";
import { IconButton } from "../components/icon-button";
import { MarqueeText } from "../components/marquee-text";
import { ListToolbar, Page } from "../components/page";
import { PageHeader } from "../components/page-header";
import { RowActions } from "../components/row-actions";
import { StatusText } from "../components/status-text";
import { TableSurface } from "../components/table-surface";
import { Button } from "../components/ui/button";
import {
  Field,
  FieldGroup,
  FieldLabel,
  FieldSet,
} from "../components/ui/field";
import { Input } from "../components/ui/input";
import { NativeSelect } from "../components/ui/native-select";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "../components/ui/popover";
import { Separator } from "../components/ui/separator";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "../components/ui/table";
import { brl, dt } from "../lib/format";
import { useActionError, useAsync, useSubmission, errText } from "../lib/hooks";
import {
  filterByName,
  filterQuotesByName,
  sortQuotes,
  type QuoteSort,
} from "../lib/search";
import {
  parseQuotePageSize,
  quotePageSizes,
  quoteRange,
  readQuotePageSize,
  readQuoteSort,
  saveQuotePageSize,
  saveQuoteSort,
  sliceQuotePage,
  type QuotePageSize,
} from "../lib/quotes-pagination";

function SortButton(props: {
  label: string;
  active: boolean;
  dir: QuoteSort["dir"];
  align?: "left" | "right" | "center";
  onClick: () => void;
}) {
  const { label, active, dir, align = "left", onClick } = props;
  const { t } = useTranslation();

  const alignText = (a: String) => {
    switch (a) {
      case "right":
        return "justify-end";
      case "center":
        return "justify-center";
      default:
        return "justify-start";
    }
  };

  return (
    <Button
      type="button"
      variant="ghost"
      size="default"
      className={`min-w-0 gap-1 px-0 text-left text-sm font-medium text-foreground hover:bg-transparent hover:text-primary ${alignText(align)}`}
      onClick={onClick}
      aria-label={
        active
          ? t("quotes.sort.active", {
              label,
              direction: t(
                dir === "asc"
                  ? "quotes.sort.ascending"
                  : "quotes.sort.descending",
              ),
            })
          : t("quotes.sort.by", { label })
      }
    >
      {label}
      {active &&
        (dir === "asc" ? (
          <ArrowUp aria-hidden="true" />
        ) : (
          <ArrowDown aria-hidden="true" />
        ))}
    </Button>
  );
}

export default function Quotes({
  onNew,
  onEdit,
}: {
  onNew: () => void;
  onEdit: (id: number) => void;
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage ?? i18n.language;
  const quotes = useAsync(() => LedgerService.ListQuotes(), []);
  const [pendingDelete, setPendingDelete] = useState<QuoteSummary | null>(null);
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<QuoteSort>(() => readQuoteSort());
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(() => readQuotePageSize());
  const listRef = useRef<HTMLDivElement>(null);
  const [actionError, setActionError, clearActionError] = useActionError();

  function toggleSort(key: QuoteSort["key"]) {
    setPage(1);
    const next: QuoteSort =
      sort.key === key
        ? { key, dir: sort.dir === "asc" ? "desc" : "asc" }
        : { key, dir: key === "name" ? "asc" : "desc" };
    setSort(next);
    saveQuoteSort(next);
  }

  function changePageSize(next: QuotePageSize) {
    setPageSize(next);
    setPage(1);
    saveQuotePageSize(next);
  }

  function goToPage(next: number) {
    setPage(next);
    listRef.current?.scrollIntoView({ block: "start" });
  }

  async function remove() {
    const quote = pendingDelete;
    if (!quote) return;
    setPendingDelete(null);
    clearActionError();
    try {
      await LedgerService.DeleteQuote(quote.id);
      quotes.reload();
    } catch (e) {
      setActionError(e);
    }
  }

  const list = quotes.data ?? [];
  const filtered = filterQuotesByName(list, search);
  const rows = sortQuotes(filtered, sort);
  const range = quoteRange(page, pageSize, rows.length);
  const visible = sliceQuotePage(rows, range.page, pageSize);

  const visibleIds = visible.map((quote) => quote.id);
  const colors = useAsync(async () => {
    if (visibleIds.length === 0) return [];
    return (await LedgerService.ListQuoteFilaments(visibleIds)) ?? [];
  }, [visibleIds.join(",")]);
  const colorsByQuote = new Map(
    (colors.data ?? []).map((entry) => [entry.quoteId, entry.filaments] as const),
  );

  return (
    <Page>
      <PageHeader
        title={t("quotes.title")}
        description={t("quotes.description")}
        actions={
          <Button
            type="button"
            variant="cta"
            size="lg"
            aria-label={t("quotes.create")}
            onClick={onNew}
          >
            <Plus data-icon="inline-start" aria-hidden="true" />
            {t("quotes.create")}
          </Button>
        }
      />

      <ListToolbar>
        <Field className="w-full sm:max-w-sm">
          <FieldLabel htmlFor="quotes-search">{t("quotes.searchLabel")}</FieldLabel>
          <Input
            id="quotes-search"
            type="search"
            placeholder={t("quotes.searchPlaceholder")}
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
        </Field>
      </ListToolbar>

      {quotes.error ? <ErrorBanner>{quotes.error}</ErrorBanner> : null}
      {actionError ? <ErrorBanner>{actionError}</ErrorBanner> : null}

      {list.length === 0 ? (
        <EmptyState
          icon={Calculator}
          title={t("quotes.emptyTitle")}
          description={t("quotes.empty")}
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={Search}
          title={t("quotes.noResultsTitle")}
          description={t("quotes.noResults", { term: search.trim() })}
        />
      ) : (
        <TableSurface ref={listRef} className="overflow-hidden">
          <Table className="min-w-[50rem]">
            <TableCaption className="sr-only">{t("quotes.title")}</TableCaption>
            <TableHeader>
              <TableRow className="bg-muted/50 hover:bg-muted/50">
                <TableHead className="w-[40%]">
                  <SortButton
                    label={t("quotes.table.name")}
                    active={sort.key === "name"}
                    dir={sort.dir}
                    onClick={() => toggleSort("name")}
                  />
                </TableHead>
                <TableHead className="w-28 text-right">
                  {t("quotes.table.colors")}
                </TableHead>
                <TableHead className="w-28 text-right">
                  {t("quotes.table.margin")}
                </TableHead>
                <TableHead className="w-36 text-right">
                  {t("quotes.table.finalPrice")}
                </TableHead>
                <TableHead className="w-40 text-right">
                  <SortButton
                    label={t("quotes.table.updated")}
                    active={sort.key === "updated"}
                    dir={sort.dir}
                    align="right"
                    onClick={() => toggleSort("updated")}
                  />
                </TableHead>
                <TableHead className="w-32 text-right" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {visible.map((q) => (
                <TableRow key={q.id}>
                  <TableCell className="max-w-0 font-medium">
                    <MarqueeText text={q.name} />
                  </TableCell>
                  <TableCell className="text-right">
                    <FilamentColors filaments={colorsByQuote.get(q.id) ?? null} />
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {q.marginPercent.toLocaleString(locale)}%
                  </TableCell>
                  <TableCell className="text-right font-semibold tabular-nums text-cta">
                    {brl(q.finalPrice, locale)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums text-muted-foreground">
                    {dt(q.updatedAt, locale)}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex items-center justify-end gap-1">
                      <QuoteOrderPopover quote={q} />
                      <RowActions
                        label={t("settings.rowActions", { item: q.name })}
                        actions={[
                          {
                            label: t("common.edit"),
                            icon: Pencil,
                            onSelect: () => onEdit(q.id),
                          },
                          {
                            label: t("common.delete"),
                            icon: Trash2,
                            onSelect: () => setPendingDelete(q),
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
          <div className="flex flex-col gap-3 border-t border-border px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
            <p
              className="text-sm tabular-nums text-muted-foreground"
              aria-live="polite"
            >
              {t("quotes.pagination.range", {
                start: range.start,
                end: range.end,
                total: rows.length,
              })}
            </p>
            <nav
              aria-label={t("quotes.pagination.label")}
              className="flex flex-wrap items-center gap-x-4 gap-y-2"
            >
              <div className="flex items-center gap-2">
                <label
                  htmlFor="quotes-page-size"
                  className="text-sm text-muted-foreground"
                >
                  {t("quotes.pagination.pageSize")}
                </label>
                <NativeSelect
                  id="quotes-page-size"
                  className="w-20 text-sm!"
                  value={pageSize}
                  onChange={(e) =>
                    changePageSize(parseQuotePageSize(e.target.value))
                  }
                >
                  {quotePageSizes.map((size) => (
                    <option key={size} value={size}>
                      {size}
                    </option>
                  ))}
                </NativeSelect>
              </div>
              {range.pages > 1 && (
                <div className="flex items-center gap-1">
                  <IconButton
                    type="button"
                    variant="outline"
                    size="icon-lg"
                    label={t("quotes.pagination.previous")}
                    disabled={range.page === 1}
                    onClick={() => goToPage(range.page - 1)}
                  >
                    <ChevronLeft aria-hidden="true" />
                  </IconButton>
                  <span className="min-w-24 text-center text-sm tabular-nums text-muted-foreground">
                    {t("quotes.pagination.page", {
                      page: range.page,
                      pages: range.pages,
                    })}
                  </span>
                  <IconButton
                    type="button"
                    variant="outline"
                    size="icon-lg"
                    label={t("quotes.pagination.next")}
                    disabled={range.page === range.pages}
                    onClick={() => goToPage(range.page + 1)}
                  >
                    <ChevronRight aria-hidden="true" />
                  </IconButton>
                </div>
              )}
            </nav>
          </div>
        </TableSurface>
      )}

      <ConfirmDialog
        open={pendingDelete !== null}
        title={t("settings.deleteTitle", { name: pendingDelete?.name ?? "" })}
        description={t("settings.deleteDescription")}
        confirmLabel={t("common.delete")}
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => void remove()}
      />
    </Page>
  );
}

function QuoteOrderPopover({ quote }: { quote: QuoteSummary }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [countOverrides, setCountOverrides] = useState<Record<number, number>>(
    {},
  );
  const [usage, setUsage] = useState<ProductionOrderQuoteUsage[] | null>(null);
  const [usageLoading, setUsageLoading] = useState(false);
  const [usageError, setUsageError] = useState<string | null>(null);
  const [failure, setFailure] = useState<{
    action: "add" | "remove";
    order: ProductionOrderQuoteUsage;
  } | null>(null);
  const [newOrderName, setNewOrderName] = useState("");
  const [status, setStatus] = useState<string | null>(null);
  const [actionError, setActionError, clearActionError] = useActionError();
  const { busy, run: runExclusive } = useSubmission();
  const openOrders = usage ?? [];
  const filteredOrders = filterByName(
    openOrders,
    search,
    (order) => order.title,
  );

  async function loadUsage() {
    setUsageLoading(true);
    setUsageError(null);
    try {
      setUsage((await LedgerService.ListQuoteOrderUsage(quote.id)) ?? []);
    } catch (error) {
      setUsageError(errText(error));
    } finally {
      setUsageLoading(false);
    }
  }

  function changeOpen(nextOpen: boolean) {
    setOpen(nextOpen);
    if (!nextOpen) return;
    setSearch("");
    setCountOverrides({});
    setFailure(null);
    setNewOrderName("");
    setStatus(null);
    clearActionError();
    void loadUsage();
  }

  function countFor(order: ProductionOrderQuoteUsage) {
    return countOverrides[order.id] ?? order.count;
  }

  async function changeCount(
    order: ProductionOrderQuoteUsage,
    delta: 1 | -1,
  ) {
    const current = countFor(order);
    if (delta < 0 && current === 0) return;
    clearActionError();
    setFailure(null);
    setStatus(null);
    setCountOverrides((existing) => ({
      ...existing,
      [order.id]: current + delta,
    }));
    try {
      const done = await runExclusive(async () => {
        if (delta > 0) {
          await LedgerService.AddProductionTicket(order.id, quote.id);
        } else {
          await LedgerService.RemoveProductionQuoteFromOrder(
            order.id,
            quote.id,
          );
        }
        return true;
      });
      if (done) {
        void loadUsage();
        return;
      }
    } catch (error) {
      setFailure({ action: delta > 0 ? "add" : "remove", order });
      setActionError(error);
    }
    setCountOverrides((existing) => {
      const next = { ...existing };
      delete next[order.id];
      return next;
    });
  }

  async function createOrderAndAddQuote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const title = newOrderName.trim();
    if (!title) return;
    clearActionError();
    setFailure(null);
    setStatus(t("quotes.creatingOrder"));

    try {
      const result = await runExclusive(async () => {
        const order = await LedgerService.CreateProductionOrder(title);
        try {
          await LedgerService.AddProductionTicket(order.id, quote.id);
          return { order };
        } catch (error) {
          return { order, error };
        }
      });
      if (!result) {
        setStatus(null);
        return;
      }
      setNewOrderName("");
      void loadUsage();
      if ("error" in result) {
        setStatus(
          t("quotes.createdOrderButAddFailed", { name: result.order.title }),
        );
        setActionError(result.error);
        return;
      }
      setStatus(t("quotes.createdOrderAndAdded", { name: result.order.title }));
    } catch (error) {
      setStatus(null);
      setActionError(error);
    }
  }

  return (
    <Popover open={open} onOpenChange={changeOpen}>
      <IconButton
        asChild
        variant="outline"
        size="icon-lg"
        label={t("quotes.addToOrder", { quote: quote.name })}
        disabled={busy}
      >
        <PopoverTrigger type="button">
          <Send aria-hidden="true" />
        </PopoverTrigger>
      </IconButton>
      <PopoverContent
        className="max-h-[calc(100vh-2rem)] w-80 max-w-[calc(100vw-2rem)] gap-4 overflow-y-auto p-4"
        side="bottom"
        align="end"
        sideOffset={6}
      >
        <FieldLabel className="text-sm font-semibold">
          {t("quotes.sendItemToProduction")}
        </FieldLabel>
        <Separator />
        <FieldGroup className="gap-3">
          <Field>
            <Input
              id={`quote-order-search-${quote.id}`}
              name={`quote-order-search-${quote.id}`}
              type="search"
              autoComplete="off"
              placeholder={t("quotes.orderSearchPlaceholder")}
              value={search}
              disabled={busy || usageLoading}
              onChange={(event) => setSearch(event.target.value)}
            />
          </Field>
        </FieldGroup>

        <FieldSet className="gap-2">
          {/* <FieldLegend variant="label">{t("quotes.openOrders")}</FieldLegend> */}
          {usageLoading && openOrders.length === 0 ? (
            <p
              className="text-sm text-muted-foreground"
              role="status"
              aria-live="polite"
            >
              {t("quotes.loadingOrders")}
            </p>
          ) : usageError ? (
            <ErrorBanner>{usageError}</ErrorBanner>
          ) : openOrders.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {t("quotes.noOpenOrders")}
            </p>
          ) : filteredOrders.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {t("quotes.noMatchingOrders")}
            </p>
          ) : (
            <div className="max-h-48 overflow-y-auto pr-1">
              <FieldGroup className="gap-1">
                {filteredOrders.map((order) => {
                  const countId = `quote-${quote.id}-order-${order.id}-count`;
                  const count = countFor(order);
                  return (
                    <Field
                      key={order.id}
                      orientation="horizontal"
                      data-disabled={busy || usageLoading || undefined}
                      className="min-h-11 rounded-md px-2 hover:bg-accent/50"
                    >
                      <FieldLabel
                        htmlFor={countId}
                        className="min-h-11 min-w-0 flex-1 cursor-default items-center break-words"
                      >
                        {order.title}
                      </FieldLabel>
                      <div className="flex shrink-0 items-center gap-1">
                        <IconButton
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          className="size-6 hover:text-destructive disabled:text-foreground/50"
                          label={t("quotes.decreaseExecution", {
                            quote: quote.name,
                            order: order.title,
                          })}
                          disabled={busy || usageLoading || count === 0}
                          onClick={() => changeCount(order, -1)}
                        >
                          <Minus aria-hidden="true" />
                        </IconButton>
                        <Input
                          id={countId}
                          name={countId}
                          inputMode="numeric"
                          readOnly
                          value={count}
                          aria-label={t("quotes.executionCount", {
                            quote: quote.name,
                            order: order.title,
                          })}
                          className="h-10! w-10 shrink-0 px-0 text-center tabular-nums"
                          disabled={busy || usageLoading}
                        />
                        <IconButton
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          className="size-6 hover:text-primary disabled:text-foreground/50"
                          label={t("quotes.increaseExecution", {
                            quote: quote.name,
                            order: order.title,
                          })}
                          disabled={busy || usageLoading}
                          onClick={() => changeCount(order, 1)}
                        >
                          <Plus aria-hidden="true" />
                        </IconButton>
                      </div>
                    </Field>
                  );
                })}
              </FieldGroup>
            </div>
          )}
        </FieldSet>
        <Separator />
        <form onSubmit={createOrderAndAddQuote}>
          <FieldGroup className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2">
            <Field>
              <FieldLabel htmlFor={`quote-new-order-${quote.id}`}>
                {t("quotes.createOrderLabel")}
              </FieldLabel>
              <Input
                id={`quote-new-order-${quote.id}`}
                name={`quote-new-order-${quote.id}`}
                autoComplete="off"
                value={newOrderName}
                placeholder={t("quotes.createOrderPlaceholder")}
                disabled={busy}
                required
                onChange={(event) => {
                  setNewOrderName(event.target.value);
                  setStatus(null);
                  clearActionError();
                }}
              />
            </Field>
            <IconButton
              type="submit"
              variant="default"
              size="icon-lg"
              className="shrink-0"
              label={t("quotes.createOrderAndAddTooltip")}
              disabled={busy || !newOrderName.trim()}
            >
              <BetweenHorizontalStart aria-hidden="true" />
            </IconButton>
          </FieldGroup>
        </form>
        {status ? <StatusText code="info">{status}</StatusText> : null}
        {actionError ? (
          <ErrorBanner>
            {failure ? (
              <p className="font-medium">
                {t(
                  failure.action === "add"
                    ? "quotes.addToOrderFailed"
                    : "quotes.removeFromOrderFailed",
                  { quote: quote.name, order: failure.order.title },
                )}
              </p>
            ) : null}
            <p>{actionError}</p>
          </ErrorBanner>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}
