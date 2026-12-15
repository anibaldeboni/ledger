import { useRef, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Check, Columns3Cog, Factory, Plus, Search } from "lucide-react";
import {
  DndContext,
  DragOverlay,
  MouseSensor,
  TouchSensor,
  pointerWithin,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { LedgerService } from "../../bindings/ledger";
import type { ProductionTicket } from "../../bindings/ledger/internal/domain/models";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import { ConfirmDialog } from "../components/confirm-dialog";
import { EmptyState } from "../components/empty-state";
import { ErrorBanner } from "../components/error-banner";
import { Field, FieldGroup, FieldLabel } from "../components/ui/field";
import { Input } from "../components/ui/input";
import { ListToolbar, Page } from "../components/page";
import { PageHeader } from "../components/page-header";
import { TableSurface } from "../components/table-surface";
import { Textarea } from "../components/ui/textarea";
import { NativeSelect } from "../components/ui/native-select";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "../components/ui/popover";
import {
  Table,
  TableBody,
  TableHead,
  TableHeader,
  TableRow,
} from "../components/ui/table";
import { StatePanel } from "../components/state-panel";
import { useActionError, useAsync, useSubmission } from "../lib/hooks";
import {
  filterAndSortProductionOrders,
  productionColumnCapabilities,
  capabilityBadgeKeys,
  readProductionOrderSort,
  saveProductionOrderSort,
  shouldPromptToCompleteOrderAfterMove,
  type ProductionOrderSort,
} from "../lib/production-board";
import ProductionLane from "./ProductionLane";

const sortOptions = [
  {
    value: "createdAt:desc",
    key: "createdAt",
    direction: "desc",
    label: "production.sort.createdNewest",
  },
  {
    value: "createdAt:asc",
    key: "createdAt",
    direction: "asc",
    label: "production.sort.createdOldest",
  },
  {
    value: "updatedAt:desc",
    key: "updatedAt",
    direction: "desc",
    label: "production.sort.updatedNewest",
  },
  {
    value: "updatedAt:asc",
    key: "updatedAt",
    direction: "asc",
    label: "production.sort.updatedOldest",
  },
  {
    value: "title:asc",
    key: "title",
    direction: "asc",
    label: "production.sort.titleAscending",
  },
  {
    value: "title:desc",
    key: "title",
    direction: "desc",
    label: "production.sort.titleDescending",
  },
  {
    value: "ticketCount:desc",
    key: "ticketCount",
    direction: "desc",
    label: "production.sort.ticketsMost",
  },
  {
    value: "ticketCount:asc",
    key: "ticketCount",
    direction: "asc",
    label: "production.sort.ticketsFewest",
  },
] satisfies Array<ProductionOrderSort & { value: string; label: string }>;

type PendingAction =
  | { kind: "deleteOrder"; orderId: number; orderTitle: string }
  | {
      kind: "completeOrder";
      orderId: number;
      orderTitle: string;
      automatic: boolean;
    }
  | { kind: "archiveOrder"; orderId: number; orderTitle: string };

type PendingCancellation = {
  orderId: number;
  orderTitle: string;
  ticketId: number;
  columnId: number;
  askToComplete: boolean;
};

export default function ProductionBoard({ onOpenSettings }: { onOpenSettings: () => void }) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage ?? i18n.language;
  const lists = useAsync(
    () =>
      Promise.all([
        LedgerService.ListProductionColumns(),
        LedgerService.ListProductionOrders(),
        LedgerService.ListProductOptions(),
      ] as const),
    [],
  );
  const columns = lists.data?.[0] ?? [];
  const orders = lists.data?.[1] ?? [];
  const products = lists.data?.[2] ?? [];
  const [newOrderTitle, setNewOrderTitle] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const orderTitleRef = useRef<HTMLInputElement>(null);
  const [sort, setSort] = useState<ProductionOrderSort>(() =>
    readProductionOrderSort(),
  );
  const [search, setSearch] = useState("");
  const [addingTicketOrderId, setAddingTicketOrderId] = useState<number | null>(
    null,
  );
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(
    null,
  );
  const [pendingCancellation, setPendingCancellation] =
    useState<PendingCancellation | null>(null);
  const [cancellationNote, setCancellationNote] = useState("");
  const [capabilitiesColumnId, setCapabilitiesColumnId] = useState<
    number | null
  >(null);
  const [activeTicket, setActiveTicket] = useState<ProductionTicket | null>(
    null,
  );
  const [actionError, setActionError, clearActionError] = useActionError();
  const { busy, run } = useSubmission();
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 200, tolerance: 8 },
    }),
  );
  const visibleOrders = filterAndSortProductionOrders(
    orders,
    search,
    sort,
    locale,
  );

  async function perform(
    action: () => Promise<unknown>,
    afterSuccess?: () => void,
  ): Promise<boolean> {
    clearActionError();
    try {
      const succeeded = await run(async () => {
        await action();
        afterSuccess?.();
        lists.reload();
        return true;
      });
      return succeeded === true;
    } catch (error) {
      setActionError(error);
      return false;
    }
  }

  async function createOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const title = newOrderTitle.trim();
    if (!title) return;
    const created = await perform(
      () => LedgerService.CreateProductionOrder(title),
      () => {
        setNewOrderTitle("");
        setCreateOpen(false);
      },
    );
    if (!created) orderTitleRef.current?.focus();
  }

  function moveTicket(
    orderId: number,
    ticketId: number,
    columnId: number,
  ): Promise<boolean> {
    const order = orders.find((candidate) => candidate.id === orderId);
    const ticket = order?.tickets?.find(
      (candidate) => candidate.id === ticketId,
    );
    if (!order || !ticket || ticket.columnId === columnId)
      return Promise.resolve(false);

    const askToComplete = shouldPromptToCompleteOrderAfterMove(
      order,
      ticketId,
      columnId,
      columns,
    );
    const destination = columns.find((column) => column.id === columnId);
    const source = columns.find((column) => column.id === ticket.columnId);
    if (destination?.countsAsCancelled && !source?.countsAsCancelled) {
      setCancellationNote(ticket.cancellationNote ?? "");
      setPendingCancellation({
        orderId: order.id,
        orderTitle: order.title,
        ticketId,
        columnId,
        askToComplete,
      });
      return Promise.resolve(true);
    }
    const note = destination?.countsAsCancelled
      ? (ticket.cancellationNote ?? "")
      : "";
    return perform(
      () => LedgerService.MoveProductionTicket(ticketId, columnId, note),
      askToComplete
        ? () =>
            setPendingAction({
              kind: "completeOrder",
              orderId: order.id,
              orderTitle: order.title,
              automatic: true,
            })
        : undefined,
    );
  }

  async function confirmCancellation() {
    const pending = pendingCancellation;
    if (!pending) return;
    setPendingCancellation(null);
    await perform(
      () =>
        LedgerService.MoveProductionTicket(
          pending.ticketId,
          pending.columnId,
          cancellationNote.trim(),
        ),
      pending.askToComplete
        ? () =>
            setPendingAction({
              kind: "completeOrder",
              orderId: pending.orderId,
              orderTitle: pending.orderTitle,
              automatic: true,
            })
        : undefined,
    );
  }

  async function confirmPendingAction() {
    const action = pendingAction;
    if (!action) return;
    setPendingAction(null);

    const operation =
      action.kind === "deleteOrder"
        ? () => LedgerService.DeleteProductionOrder(action.orderId)
        : action.kind === "archiveOrder"
          ? () => LedgerService.ArchiveProductionOrder(action.orderId)
          : () => LedgerService.CompleteProductionOrder(action.orderId);
    await perform(operation);
  }

  function handleDragStart({ active }: DragStartEvent) {
    const data = active.data.current as
      | { ticket?: ProductionTicket }
      | undefined;
    setActiveTicket(data?.ticket ?? null);
  }

  function handleDragEnd({ active, over }: DragEndEvent) {
    setActiveTicket(null);
    if (!over) return;
    const activeData = active.data.current as
      | { ticketId?: number; orderId?: number }
      | undefined;
    const overData = over.data.current as
      | { orderId?: number; columnId?: number }
      | undefined;
    if (
      activeData?.ticketId == null ||
      activeData.orderId == null ||
      overData?.columnId == null ||
      activeData.orderId !== overData.orderId
    ) {
      return;
    }
    void moveTicket(activeData.orderId, activeData.ticketId, overData.columnId);
  }

  const sortValue = `${sort.key}:${sort.direction}`;
  const loading = lists.loading && !lists.data;

  return (
    <Page>
      <PageHeader
        title={t("production.title")}
        description={t("production.description")}
        actions={
          <Popover open={createOpen} onOpenChange={setCreateOpen}>
            <PopoverTrigger asChild>
              <Button variant="cta" size="lg">
                <Plus data-icon="inline-start" aria-hidden="true" />
                {t("production.createOrder")}
              </Button>
            </PopoverTrigger>
            <PopoverContent
              align="start"
              className="w-[min(20rem,calc(100vw-2rem))] p-4"
              onOpenAutoFocus={(event) => {
                event.preventDefault();
                orderTitleRef.current?.focus();
              }}
            >
              <form className="grid gap-3" onSubmit={createOrder}>
                <FieldGroup className="w-full">
                  <Field>
                    <FieldLabel htmlFor="production-order-title">
                      {t("production.orderName")}
                    </FieldLabel>
                    <Input
                      ref={orderTitleRef}
                      id="production-order-title"
                      name="production-order-title"
                      autoComplete="off"
                      value={newOrderTitle}
                      onChange={(event) => setNewOrderTitle(event.target.value)}
                      placeholder={t("production.orderNamePlaceholder")}
                      disabled={busy || loading}
                      required
                    />
                  </Field>
                </FieldGroup>
                <div className="flex justify-end">
                  <Button
                    type="submit"
                    variant="cta"
                    size="icon-lg"
                    aria-label={t("production.createOrder")}
                    disabled={busy || loading || !newOrderTitle.trim()}
                  >
                    <Check aria-hidden="true" />
                  </Button>
                </div>
              </form>
            </PopoverContent>
          </Popover>
        }
      />

      {lists.error ? <ErrorBanner>{lists.error}</ErrorBanner> : null}
      {actionError ? <ErrorBanner>{actionError}</ErrorBanner> : null}

      <ListToolbar>
        <FieldGroup className="w-full sm:max-w-xs">
          <Field>
            <FieldLabel htmlFor="production-order-search">
              {t("production.searchLabel")}
            </FieldLabel>
            <Input
              id="production-order-search"
              name="production-order-search"
              type="search"
              autoComplete="off"
              placeholder={t("production.searchPlaceholder")}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              disabled={busy}
            />
          </Field>
        </FieldGroup>
        <FieldGroup className="w-full sm:max-w-xs">
          <Field>
            <FieldLabel htmlFor="production-order-sort">
              {t("production.sortOrders")}
            </FieldLabel>
            <NativeSelect
              id="production-order-sort"
              name="production-order-sort"
              value={sortValue}
              disabled={busy}
              onChange={(event) => {
                const option = sortOptions.find(
                  (candidate) => candidate.value === event.target.value,
                );
                if (!option) return;
                const nextSort: ProductionOrderSort = {
                  key: option.key,
                  direction: option.direction,
                };
                setSort(nextSort);
                saveProductionOrderSort(nextSort);
              }}
            >
              {sortOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {t(option.label)}
                </option>
              ))}
            </NativeSelect>
          </Field>
        </FieldGroup>
      </ListToolbar>

      {loading ? (
        <StatePanel message={t("production.loading")} busy />
      ) : lists.data && columns.length === 0 ? (
        <EmptyState
          icon={Columns3Cog}
          title={t("production.noStagesTitle")}
          description={t("production.noStages")}
        />
      ) : lists.data && orders.length === 0 ? (
        <EmptyState
          icon={Factory}
          title={t("production.emptyOrdersTitle")}
          description={t("production.emptyOrders")}
        />
      ) : lists.data && visibleOrders.length === 0 ? (
        <EmptyState
          icon={Search}
          title={t("production.noSearchResultsTitle")}
          description={t("production.noSearchResults")}
        />
      ) : lists.data ? (
        <DndContext
          sensors={sensors}
          collisionDetection={pointerWithin}
          onDragStart={handleDragStart}
          onDragEnd={handleDragEnd}
          onDragCancel={() => setActiveTicket(null)}
        >
        <TableSurface
          className="max-w-full overflow-auto overscroll-x-contain focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [&>[data-slot=table-container]]:overflow-visible"
          role="region"
          aria-label={t("production.boardLabel")}
          tabIndex={0}
        >
          <Table className="w-max min-w-full table-fixed border-separate border-spacing-0 text-base">
            <TableHeader className="[&_tr]:border-0">
              <TableRow className="border-0 hover:bg-transparent">
                <TableHead scope="col" className="sticky left-0 top-0 z-30 h-auto w-64 min-w-64 border-r border-b border-border bg-muted px-4 py-3 text-left text-sm font-semibold text-foreground">
                  {t("production.order")}
                </TableHead>
                {columns.map((column) => {
                  const capabilities = productionColumnCapabilities(column);
                  return (
                    <TableHead scope="col" className="sticky top-0 z-20 h-auto min-w-56 border-r border-b border-border bg-muted px-4 py-3 text-left text-sm font-semibold text-foreground" key={column.id}>
                      <div className="flex items-center justify-between gap-2">
                        <span className="min-w-0 break-words">{column.name}</span>
                        {capabilities.length ? (
                          <Popover
                            open={capabilitiesColumnId === column.id}
                            onOpenChange={(open) =>
                              setCapabilitiesColumnId(open ? column.id : null)
                            }
                          >
                            <PopoverTrigger asChild>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className="shrink-0"
                                aria-label={t("production.columns.capabilities.show", { name: column.name })}
                              >
                                <Columns3Cog aria-hidden="true" />
                              </Button>
                            </PopoverTrigger>
                            <PopoverContent align="end" className="w-64 p-3">
                              <p className="text-sm font-semibold">{t("production.columns.capabilities.popoverTitle")}</p>
                              <div className="mt-2 flex flex-wrap gap-1">
                                {capabilities.map((capability) => (
                                  <Badge key={capability} variant="outline">
                                    {t(capabilityBadgeKeys[capability])}
                                  </Badge>
                                ))}
                              </div>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="mt-1 w-full"
                                onClick={() => {
                                  setCapabilitiesColumnId(null);
                                  onOpenSettings();
                                }}
                              >
                                {t("production.columns.capabilities.configure")}
                              </Button>
                            </PopoverContent>
                          </Popover>
                        ) : null}
                      </div>
                    </TableHead>
                  );
                })}
              </TableRow>
            </TableHeader>
            <TableBody>
              {visibleOrders.map((order) => (
                <ProductionLane
                  key={order.id}
                  order={order}
                  columns={columns}
                  products={products}
                  locale={locale}
                  busy={busy}
                  addingTicket={addingTicketOrderId === order.id}
                  onToggleAddTicket={(id) =>
                    setAddingTicketOrderId((current) =>
                      current === id ? null : id,
                    )
                  }
                  onAddTicket={(orderId, productId) =>
                    perform(() =>
                      LedgerService.AddProductionTicket(orderId, productId),
                    )
                  }
                  onMoveTicket={moveTicket}
                  onToggleFilament={(ticketId, filamentId, printed) =>
                    perform(() =>
                      LedgerService.SetProductionFilamentPrinted(
                        ticketId,
                        filamentId,
                        printed,
                      ),
                    )
                  }
                  onDeleteOrder={(selected) =>
                    setPendingAction({
                      kind: "deleteOrder",
                      orderId: selected.id,
                      orderTitle: selected.title,
                    })
                  }
                  onCompleteOrder={(selected) =>
                    setPendingAction({
                      kind: "completeOrder",
                      orderId: selected.id,
                      orderTitle: selected.title,
                      automatic: false,
                    })
                  }
                  onArchiveOrder={(selected) =>
                    setPendingAction({
                      kind: "archiveOrder",
                      orderId: selected.id,
                      orderTitle: selected.title,
                    })
                  }
                />
              ))}
            </TableBody>
          </Table>
        </TableSurface>
        <DragOverlay>
          {activeTicket ? (
            <div
              aria-hidden="true"
              className="w-56 rounded-xl bg-card p-3 text-sm text-card-foreground shadow-lg ring-1 ring-foreground/10"
            >
              <p className="truncate font-medium">{activeTicket.productName}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                #{activeTicket.productId}
              </p>
            </div>
          ) : null}
        </DragOverlay>
        </DndContext>
      ) : null}

      <ConfirmDialog
        open={pendingAction !== null}
        title={
          pendingAction?.kind === "deleteOrder"
            ? t("production.confirmDeleteTitle", { title: pendingAction.orderTitle })
            : pendingAction?.kind === "archiveOrder"
              ? t("production.archive.confirmTitle")
              : t("production.confirmCompleteTitle", { title: pendingAction?.orderTitle ?? "" })
        }
        description={
          pendingAction?.kind === "deleteOrder"
            ? t("production.confirmDeleteDescription")
            : pendingAction?.kind === "archiveOrder"
              ? t("production.archive.confirmDescription")
              : pendingAction?.automatic
                ? t("production.confirmCompleteAutomaticDescription", {
                    title: pendingAction.orderTitle,
                  })
                : t("production.confirmCompleteDescription", {
                    title: pendingAction?.orderTitle ?? "",
                  })
        }
        confirmLabel={
          pendingAction?.kind === "deleteOrder"
            ? t("production.deleteOrder")
            : pendingAction?.kind === "archiveOrder"
              ? t("production.archiveOrder")
              : t("production.confirmComplete")
        }
        cancelLabel={
          pendingAction?.kind === "completeOrder"
            ? t("production.keepOrderOpen")
            : t("common.cancel")
        }
        destructive={pendingAction?.kind === "deleteOrder"}
        busy={busy}
        onCancel={() => setPendingAction(null)}
        onConfirm={() => void confirmPendingAction()}
      />

      <ConfirmDialog
        open={pendingCancellation !== null}
        title={t("production.cancelDialog.title")}
        description={t("production.cancelDialog.description")}
        confirmLabel={t("production.cancelDialog.confirm")}
        cancelLabel={t("production.cancelDialog.dismiss")}
        destructive={false}
        busy={busy}
        onCancel={() => setPendingCancellation(null)}
        onConfirm={() => void confirmCancellation()}
      >
        <FieldGroup>
          <Field>
            <FieldLabel htmlFor="production-cancel-note">
              {t("production.cancelDialog.noteLabel")}
            </FieldLabel>
            <Textarea
              id="production-cancel-note"
              name="production-cancel-note"
              value={cancellationNote}
              onChange={(event) => setCancellationNote(event.target.value)}
              maxLength={500}
              placeholder={t("production.cancelDialog.notePlaceholder")}
              disabled={busy}
            />
          </Field>
        </FieldGroup>
      </ConfirmDialog>
    </Page>
  );
}
