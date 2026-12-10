import { useRef, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Check, Columns3Cog, Plus } from "lucide-react";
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
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "../components/ui/alert-dialog";
import { Alert, AlertDescription } from "../components/ui/alert";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import { Field, FieldGroup, FieldLabel } from "../components/ui/field";
import { Input } from "../components/ui/input";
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
import { PageHeader } from "../components/page-header";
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
    };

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
        LedgerService.ListQuotes(),
      ] as const),
    [],
  );
  const columns = lists.data?.[0] ?? [];
  const orders = lists.data?.[1] ?? [];
  const quotes = lists.data?.[2] ?? [];
  const [newOrderTitle, setNewOrderTitle] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const orderTitleRef = useRef<HTMLInputElement>(null);
  const [sort, setSort] = useState<ProductionOrderSort>(() =>
    readProductionOrderSort(window.localStorage),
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
    <div className="space-y-5">
      <PageHeader
        title={t("production.title")}
        description={t("production.description")}
        actions={
          <Popover open={createOpen} onOpenChange={setCreateOpen}>
            <PopoverTrigger asChild>
              <Button variant="cta" size="lg" className="min-h-11">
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
                      className="h-11"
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
                    className="size-11"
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

      {lists.error ? (
        <Alert variant="destructive">
          <AlertDescription>{lists.error}</AlertDescription>
        </Alert>
      ) : null}
      {actionError ? (
        <Alert variant="destructive">
          <AlertDescription>{actionError}</AlertDescription>
        </Alert>
      ) : null}

      <div className="flex flex-col gap-4 sm:flex-row">
        <FieldGroup className="w-full sm:max-w-xs">
          <Field>
            <FieldLabel htmlFor="production-order-search">
              {t("production.searchLabel")}
            </FieldLabel>
            <Input
              id="production-order-search"
              name="production-order-search"
              type="search"
              className="h-11"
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
                saveProductionOrderSort(window.localStorage, nextSort);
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
      </div>

      {loading ? (
        <StatePanel message={t("production.loading")} busy />
      ) : lists.data && columns.length === 0 ? (
        <StatePanel message={t("production.noStages")} />
      ) : lists.data && orders.length === 0 ? (
        <StatePanel message={t("production.emptyOrders")} />
      ) : lists.data && visibleOrders.length === 0 ? (
        <StatePanel message={t("production.noSearchResults")} />
      ) : lists.data ? (
        <DndContext
          sensors={sensors}
          collisionDetection={pointerWithin}
          onDragStart={handleDragStart}
          onDragEnd={handleDragEnd}
          onDragCancel={() => setActiveTicket(null)}
        >
        <div
          className="max-w-full overflow-auto overscroll-x-contain rounded-xl border border-border bg-card focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [&>[data-slot=table-container]]:overflow-visible"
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
                  quotes={quotes}
                  locale={locale}
                  busy={busy}
                  addingTicket={addingTicketOrderId === order.id}
                  onToggleAddTicket={(id) =>
                    setAddingTicketOrderId((current) =>
                      current === id ? null : id,
                    )
                  }
                  onAddTicket={(orderId, quoteId) =>
                    perform(() =>
                      LedgerService.AddProductionTicket(orderId, quoteId),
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
                    void perform(() =>
                      LedgerService.ArchiveProductionOrder(selected.id),
                    )
                  }
                />
              ))}
            </TableBody>
          </Table>
        </div>
        <DragOverlay>
          {activeTicket ? (
            <div
              aria-hidden="true"
              className="w-56 rounded-xl bg-card p-3 text-sm text-card-foreground shadow-lg ring-1 ring-foreground/10"
            >
              <p className="truncate font-medium">{activeTicket.quoteName}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                #{activeTicket.quoteId}
              </p>
            </div>
          ) : null}
        </DragOverlay>
        </DndContext>
      ) : null}

      <AlertDialog
        open={pendingAction !== null}
        onOpenChange={(open) => {
          if (!open) setPendingAction(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {pendingAction?.kind === "deleteOrder"
                ? t("production.confirmDeleteTitle", {
                    title: pendingAction.orderTitle,
                  })
                : t("production.confirmCompleteTitle", {
                    title: pendingAction?.orderTitle ?? "",
                  })}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {pendingAction?.kind === "deleteOrder"
                ? t("production.confirmDeleteDescription")
                : pendingAction?.automatic
                  ? t("production.confirmCompleteAutomaticDescription", {
                      title: pendingAction.orderTitle,
                    })
                  : t("production.confirmCompleteDescription", {
                      title: pendingAction?.orderTitle ?? "",
                    })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>
              {pendingAction?.kind === "completeOrder"
                ? t("production.keepOrderOpen")
                : t("common.cancel")}
            </AlertDialogCancel>
            <AlertDialogAction
              variant={
                pendingAction?.kind === "completeOrder"
                  ? "default"
                  : "destructive"
              }
              disabled={busy || !pendingAction}
              onClick={() => void confirmPendingAction()}
            >
              {pendingAction?.kind === "deleteOrder"
                ? t("production.deleteOrder")
                : t("production.confirmComplete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={pendingCancellation !== null}
        onOpenChange={(open) => {
          if (!open) setPendingCancellation(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("production.cancelDialog.title")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("production.cancelDialog.description")}
            </AlertDialogDescription>
          </AlertDialogHeader>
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
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>
              {t("production.cancelDialog.dismiss")}
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={busy || !pendingCancellation}
              onClick={() => void confirmCancellation()}
            >
              {t("production.cancelDialog.confirm")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
