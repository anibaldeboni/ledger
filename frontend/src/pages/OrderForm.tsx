import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ArrowLeft, CircleAlert } from "lucide-react";
import { LedgerService } from "../../bindings/ledger";
import {
  OrderStatus,
  type Client,
  type Marketplace,
  type Order,
  type ProductSummary,
  type SalesChannel,
} from "../../bindings/ledger/internal/domain/models";
import { ClientFormDialog } from "../components/client-form-dialog";
import { ConfirmDialog } from "../components/confirm-dialog";
import { CurrencyInput } from "../components/currency-input";
import { ErrorBanner } from "../components/error-banner";
import { OrderStatusBadge } from "../components/order-status-badge";
import { Page } from "../components/page";
import { PageHeader } from "../components/page-header";
import { PercentInput } from "../components/percent-input";
import { StatePanel } from "../components/state-panel";
import { StatusText } from "../components/status-text";
import { TableSurface } from "../components/table-surface";
import { Alert, AlertDescription } from "../components/ui/alert";
import { Button } from "../components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/card";
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "../components/ui/field";
import { Input } from "../components/ui/input";
import { NativeSelect } from "../components/ui/native-select";
import { Switch } from "../components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "../components/ui/table";
import { Textarea } from "../components/ui/textarea";
import { formatAddress, formatDocument, formatPhone } from "../lib/clients";
import { brl, pct } from "../lib/format";
import type { BasisPoints, Cents } from "../lib/money";
import {
  errText,
  useActionError,
  useAsync,
  useSubmission,
} from "../lib/hooks";
import {
  asOrderStatus,
  channelTypeKey,
  discountPercentFromAmount,
  effectiveDiscountAmount,
  formatOrderDate,
  isMarketplaceChannel,
  itemsSubtotal,
  localISODate,
  parseQuantity,
  unfinishedTicketsForSalesOrder,
  cancellableStages,
} from "../lib/orders";
import {
  OrderClientPicker,
} from "./OrderClientPicker";
import { OrderCancelDialog, type CancelOrderMove } from "./OrderCancelDialog";
import { OrderItemsEditor, type OrderItemForm } from "./OrderItemsEditor";
import { OrderSummaryCard } from "./OrderSummaryCard";

function localizedOrderError(t: (key: string) => string, e: unknown): string {
  const message = errText(e);
  const map: Record<string, string> = {
    "O nome do cliente é obrigatório.": "orders.errors.clientRequired",
    "Selecione um canal de venda.": "orders.errors.channelRequired",
    "Informe ao menos um item no pedido.": "orders.errors.itemsRequired",
    "Selecione um produto para cada item do pedido.": "orders.errors.productRequired",
    "A quantidade do item deve ser maior que zero.": "orders.errors.quantityInvalid",
    "O preço unitário do item não pode ser negativo.": "orders.errors.unitPriceInvalid",
    "O desconto do pedido não pode ser negativo.": "orders.errors.discountNegative",
    "O desconto do pedido não pode ser maior que o subtotal dos itens.":
      "orders.errors.discountAboveSubtotal",
    "Os valores de frete não podem ser negativos.": "orders.errors.shippingNegative",
    "O subsídio de frete não pode ser negativo.": "orders.errors.subsidyNegative",
    "O canal de marketplace não tem uma versão ativa.": "orders.errors.marketplaceMissing",
    "Não é possível voltar para rascunho: a produção já saiu da etapa de entrada.":
      "orders.errors.revertProductionStarted",
  };
  const key = map[message];
  return key ? t(key) : message;
}

export default function OrderForm({
  orderId,
  onBack,
}: {
  orderId?: number;
  onBack: () => void;
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage ?? i18n.language;
  const lists = useAsync(async () => {
    const [products, channels, marketplaces, defaultChannel] = await Promise.all([
      LedgerService.ListProducts(),
      LedgerService.ListSalesChannels(),
      LedgerService.ListMarketplaces(),
      (async () => {
        try {
          return await LedgerService.GetDefaultSalesChannel();
        } catch {
          return null;
        }
      })(),
    ] as const);
    return {
      products: products ?? [],
      channels: channels ?? [],
      marketplaces: marketplaces ?? [],
      defaultChannel,
    };
  }, []);
  const editing = useAsync(
    async () => (orderId ? LedgerService.GetOrder(orderId) : null),
    [orderId],
  );
  const products: ProductSummary[] = lists.data?.products ?? [];
  const channels: SalesChannel[] = lists.data?.channels ?? [];
  const marketplaces: Marketplace[] = lists.data?.marketplaces ?? [];
  const marketplaceById = new Map(marketplaces.map((item) => [item.id, item]));

  const [order, setOrder] = useState<Order | null>(null);
  const [clientMode, setClientMode] = useState<"registered" | "quick">("registered");
  const [clientId, setClientId] = useState(0);
  const [clientQuery, setClientQuery] = useState("");
  const [selectedClient, setSelectedClient] = useState<Client | null>(null);
  const [quickName, setQuickName] = useState("");
  const [clientDialogOpen, setClientDialogOpen] = useState(false);
  const [editingClient, setEditingClient] = useState<Client | null>(null);
  const [salesChannelId, setSalesChannelId] = useState(0);
  const [items, setItems] = useState<OrderItemForm[]>([]);
  const [discountMode, setDiscountMode] = useState<"amount" | "percent">("amount");
  const [discountAmount, setDiscountAmount] = useState<Cents>(0);
  const [discountPercent, setDiscountPercent] = useState<BasisPoints>(0);
  const [customerShippingPaid, setCustomerShippingPaid] = useState<Cents>(0);
  const [shippingCostPaidBySeller, setShippingCostPaidBySeller] = useState<Cents>(0);
  const [subsidyOverride, setSubsidyOverride] = useState(false);
  const [sellerShippingSubsidy, setSellerShippingSubsidy] = useState<Cents>(0);
  const [notes, setNotes] = useState("");
  const [orderDate, setOrderDate] = useState(() => localISODate());
  const [calcResult, setCalcResult] = useState<Order | null>(null);
  const [calculating, setCalculating] = useState(false);
  const [calcError, setCalcError, clearCalcError] = useActionError();
  const [actionError, setActionError, clearActionError] = useActionError();
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [pendingAction, setPendingAction] = useState<"revert" | "complete" | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  const { busy, run } = useSubmission();
  const itemKeyRef = useRef(0);
  const hydratedRef = useRef<number | null>(null);

  const hydrateFromOrder = useCallback((loaded: Order) => {
    setOrder(loaded);
    setClientMode(loaded.clientId > 0 ? "registered" : "quick");
    setClientId(loaded.clientId || 0);
    setClientQuery(loaded.clientId > 0 ? loaded.clientName : "");
    setSelectedClient(null);
    setQuickName(loaded.clientId > 0 ? "" : loaded.clientName || "");
    setSalesChannelId(loaded.salesChannelId || 0);
    const loadedItems = loaded.items ?? [];
    setItems(
      loadedItems.map((item, index) => ({
        key: `saved-${loaded.id}-${item.id || index}-${index}`,
        productId: item.productId,
        productName: item.productName,
        quantity: String(item.quantity),
        unitPrice: item.unitPrice,
      })),
    );
    const loadedSubtotal = itemsSubtotal(loadedItems);
    setDiscountMode("amount");
    setDiscountAmount(loaded.discountAmount || 0);
    setDiscountPercent(
      loadedSubtotal > 0
        ? discountPercentFromAmount(loadedSubtotal, loaded.discountAmount || 0)
        : 0,
    );
    setCustomerShippingPaid(loaded.customerShippingPaid || 0);
    setShippingCostPaidBySeller(loaded.shippingCostPaidBySeller || 0);
    setSubsidyOverride(loaded.sellerShippingSubsidyOverride);
    setSellerShippingSubsidy(loaded.sellerShippingSubsidy || 0);
    setNotes(loaded.notes || "");
    setOrderDate((loaded.orderDate || localISODate()).slice(0, 10));
    setCalcResult(loaded.status === "draft" ? null : loaded);
    setCalcError(null);
    setActionError(null);
    setStatusMessage(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!orderId || !editing.data) return;
    if (hydratedRef.current === editing.data.id) return;
    hydratedRef.current = editing.data.id;
    hydrateFromOrder(editing.data);
  }, [orderId, editing.data, hydrateFromOrder]);

  useEffect(() => {
    if (orderId || !lists.data || salesChannelId !== 0) return;
    const fallback = lists.data.defaultChannel ?? lists.data.channels[0] ?? null;
    if (fallback) setSalesChannelId(fallback.id);
  }, [orderId, lists.data, salesChannelId]);

  const status = asOrderStatus(order?.status ?? "draft");
  const readOnly = status !== "draft";
  const subtotal = itemsSubtotal(
    items.map((item) => ({
      unitPrice: item.unitPrice,
      quantity: parseQuantity(item.quantity),
    })),
  );
  const discount = effectiveDiscountAmount(
    subtotal,
    discountMode,
    discountAmount,
    discountPercent,
  );
  const resolvedClientName =
    clientMode === "quick"
      ? quickName.trim()
      : (selectedClient?.name ??
        (order?.clientId === clientId ? order.clientName : clientQuery.trim()));
  const hasClient = clientMode === "quick" ? quickName.trim().length > 0 : clientId > 0;
  const itemsReady =
    items.length > 0 &&
    items.every(
      (item) =>
        item.productId > 0 &&
        parseQuantity(item.quantity) > 0 &&
        item.unitPrice >= 0,
    );
  const calcReady = !readOnly && hasClient && salesChannelId > 0 && itemsReady;
  const selectedChannel = channels.find((channel) => channel.id === salesChannelId) ?? null;
  const snapshotChannel = order?.salesChannelSnapshot?.channel ?? null;
  const displayChannel = readOnly ? snapshotChannel ?? selectedChannel : selectedChannel;
  const validationHint = !hasClient
    ? t("orders.errors.clientRequired")
    : salesChannelId <= 0
      ? t("orders.errors.channelRequired")
      : items.length === 0
        ? t("orders.errors.itemsRequired")
        : items.some((item) => item.productId <= 0)
          ? t("orders.errors.productRequired")
          : items.some((item) => parseQuantity(item.quantity) <= 0)
            ? t("orders.errors.quantityInvalid")
            : null;
  const canSubmit = calcReady && calcError === null;

  const searchClients = useCallback(
    async (query: string): Promise<Client[]> =>
      (await LedgerService.SearchClients(query, 15)) ?? [],
    [],
  );

  function buildPayload(): Order {
    return {
      id: order?.id ?? 0,
      code: order?.code ?? "",
      status: OrderStatus.OrderStatusDraft,
      clientId: clientMode === "registered" ? clientId : 0,
      clientName: resolvedClientName,
      clientDocument:
        clientMode === "registered"
          ? (selectedClient?.document ?? order?.clientDocument ?? "")
          : "",
      clientPhone:
        clientMode === "registered"
          ? (selectedClient?.phone ?? order?.clientPhone ?? "")
          : "",
      clientAddressSnapshot: {
        zipCode: "",
        street: "",
        number: "",
        complement: "",
        neighborhood: "",
        city: "",
        state: "",
      },
      salesChannelId,
      itemsSubtotal: 0,
      discountAmount: discount,
      customerShippingPaid,
      shippingCostPaidBySeller,
      sellerShippingSubsidyOverride: subsidyOverride,
      sellerShippingSubsidy,
      totalPaidByCustomer: 0,
      totalProductionCost: 0,
      totalTaxAmount: 0,
      totalFeesAmount: 0,
      netProfit: 0,
      commissionRateSnapshot: 0,
      fixedFeeSnapshot: 0,
      paymentGatewayRateSnapshot: 0,
      anticipationFeeSnapshot: 0,
      salesChannelSnapshot: null,
      notes,
      orderDate,
      confirmedAt: "",
      createdAt: "",
      updatedAt: "",
      items: items.map((item) => ({
        id: 0,
        orderId: order?.id ?? 0,
        productId: item.productId,
        productName: item.productName,
        quantity: parseQuantity(item.quantity),
        unitPrice: item.unitPrice,
        discountAllocated: 0,
        productionCostSnapshot: 0,
        taxRateSnapshot: 0,
        taxAmount: 0,
        dasAmount: 0,
        cbsAmount: 0,
        ibsAmount: 0,
        taxSnapshot: null,
        createdAt: "",
        updatedAt: "",
      })),
    };
  }

  useEffect(() => {
    if (readOnly || !calcReady) {
      setCalcResult(null);
      setCalculating(false);
      clearCalcError();
      return;
    }
    setCalculating(true);
    let cancelled = false;
    const timer = setTimeout(() => {
      void (async () => {
        try {
          const calculated = await LedgerService.CalculateOrder(buildPayload());
          if (cancelled) return;
          setCalcResult(calculated);
          clearCalcError();
        } catch (e) {
          if (cancelled) return;
          setCalcResult(null);
          setCalcError(localizedOrderError(t, e));
        } finally {
          if (!cancelled) setCalculating(false);
        }
      })();
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    readOnly,
    calcReady,
    clientMode,
    clientId,
    quickName,
    selectedClient,
    clientQuery,
    salesChannelId,
    items,
    discountMode,
    discountAmount,
    discountPercent,
    customerShippingPaid,
    shippingCostPaidBySeller,
    subsidyOverride,
    sellerShippingSubsidy,
    order?.clientDocument,
    order?.clientPhone,
  ]);

  function addItem() {
    itemKeyRef.current += 1;
    setItems((current) => [
      ...current,
      {
        key: `item-${itemKeyRef.current}`,
        productId: 0,
        productName: "",
        quantity: "1",
        unitPrice: 0,
      },
    ]);
  }

  function changeItem(key: string, patch: Partial<OrderItemForm>) {
    setItems((current) =>
      current.map((item) => (item.key === key ? { ...item, ...patch } : item)),
    );
  }

  function removeItem(key: string) {
    setItems((current) => current.filter((item) => item.key !== key));
  }

  function changeDiscountMode(next: "amount" | "percent") {
    if (next === discountMode) return;
    if (next === "percent") {
      setDiscountPercent(discountPercentFromAmount(subtotal, discountAmount));
    } else {
      setDiscountAmount(
        effectiveDiscountAmount(subtotal, "percent", discountAmount, discountPercent),
      );
    }
    setDiscountMode(next);
  }

  function openNewClient() {
    setEditingClient(null);
    setClientDialogOpen(true);
  }

  async function openEditClient() {
    if (clientId <= 0) return;
    if (selectedClient?.id === clientId) {
      setEditingClient(selectedClient);
      setClientDialogOpen(true);
      return;
    }
    try {
      const loaded = await LedgerService.GetClient(clientId);
      setEditingClient(loaded);
      setClientDialogOpen(true);
    } catch (e) {
      setActionError(localizedOrderError(t, e));
    }
  }

  function handleClientSaved(saved: Client) {
    setSelectedClient(saved);
    setClientId(saved.id);
    setClientMode("registered");
    setClientQuery(saved.name);
    setQuickName("");
  }

  function changeClientMode(mode: "registered" | "quick") {
    setClientMode(mode);
    if (mode === "quick" && !quickName.trim()) {
      setQuickName(t("orders.client.quickNamePlaceholder"));
    }
  }

  async function saveDraft(): Promise<Order | undefined> {
    const saved = await run(async () => {
      clearActionError();
      clearCalcError();
      try {
        const result = await LedgerService.SaveOrder(buildPayload());
        setOrder(result);
        setCalcResult(result);
        setStatusMessage(t("orders.savedDraft"));
        return result;
      } catch (e) {
        setActionError(localizedOrderError(t, e));
        return undefined;
      }
    });
    return saved as Order | undefined;
  }

  async function confirmOrder() {
    await run(async () => {
      clearActionError();
      clearCalcError();
      try {
        const saved = await LedgerService.SaveOrder(buildPayload());
        const confirmed = await LedgerService.ConfirmOrder(saved.id);
        setOrder(confirmed);
        setCalcResult(confirmed);
        setStatusMessage(null);
      } catch (e) {
        setActionError(localizedOrderError(t, e));
      }
    });
  }

  async function revertOrder() {
    const current = order;
    if (!current) return;
    setPendingAction(null);
    await run(async () => {
      clearActionError();
      clearCalcError();
      try {
        const reverted = await LedgerService.RevertOrderToDraft(current.id);
        hydrateFromOrder(reverted);
      } catch (e) {
        setActionError(localizedOrderError(t, e));
      }
    });
  }

  async function completeOrder() {
    const current = order;
    if (!current) return;
    setPendingAction(null);
    await run(async () => {
      clearActionError();
      clearCalcError();
      try {
        const completed = await LedgerService.CompleteOrder(current.id);
        setOrder(completed);
        setCalcResult(completed);
      } catch (e) {
        setActionError(localizedOrderError(t, e));
      }
    });
  }

  async function confirmCancel(action: "keep" | "cancel", move: CancelOrderMove) {
    const current = order;
    if (!current) return;
    setCancelOpen(false);
    await run(async () => {
      clearActionError();
      clearCalcError();
      try {
        const canceled = await LedgerService.CancelOrder(current.id, action);
        let moved = 0;
        let moveError: unknown = null;
        if (move.enabled && action === "keep" && move.columnId > 0) {
          try {
            const [columns, productionOrders] = await Promise.all([
              LedgerService.ListProductionColumns(),
              LedgerService.ListProductionOrders(),
            ]);
            const tickets = unfinishedTicketsForSalesOrder(
              current.id,
              productionOrders ?? [],
              columns ?? [],
            );
            const stage = cancellableStages(columns ?? []).find(
              (column) => column.id === move.columnId,
            );
            for (const ticket of tickets) {
              await LedgerService.MoveProductionTicket(
                ticket.id,
                move.columnId,
                move.note,
              );
              moved += 1;
            }
            if (moved > 0 && stage) {
              setStatusMessage(
                t("orders.cancelDialog.movedTickets", {
                  count: moved,
                  stage: stage.name,
                }),
              );
            }
          } catch (e) {
            moveError = e;
          }
        }
        setOrder(canceled);
        setCalcResult(canceled);
        if (moveError) setActionError(localizedOrderError(t, moveError));
      } catch (e) {
        setActionError(localizedOrderError(t, e));
      }
    });
  }

  const loading =
    (lists.loading && !lists.data) ||
    (orderId !== undefined && editing.loading && !order && !editing.error);

  if (loading) {
    return (
      <Page>
        <StatePanel message={t("orders.loading")} busy />
      </Page>
    );
  }

  const summaryOrder = readOnly ? order : calcResult;
  const orderItems = order?.items ?? [];
  const clientSnapshotAddress = order ? formatAddress(order.clientAddressSnapshot) : "";

  return (
    <Page>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="-ml-2 w-fit"
        onClick={onBack}
      >
        <ArrowLeft data-icon="inline-start" aria-hidden="true" />
        {t("orders.back")}
      </Button>

      <PageHeader
        title={
          <span className="flex flex-wrap items-center gap-2.5">
            {order?.code ? t("orders.form.editTitle", { code: order.code }) : t("orders.form.newTitle")}
            <OrderStatusBadge status={status} />
          </span>
        }
        description={t("orders.form.description")}
      />

      {lists.error ? <ErrorBanner>{lists.error}</ErrorBanner> : null}
      {editing.error ? <ErrorBanner>{editing.error}</ErrorBanner> : null}
      {actionError ? <ErrorBanner>{actionError}</ErrorBanner> : null}
      {calcError ? <ErrorBanner>{calcError}</ErrorBanner> : null}

      {status === "confirmed" ? (
        <Alert>
          <CircleAlert aria-hidden="true" />
          <AlertDescription>{t("orders.form.confirmedBanner")}</AlertDescription>
        </Alert>
      ) : status === "completed" ? (
        <Alert>
          <CircleAlert aria-hidden="true" />
          <AlertDescription>{t("orders.form.completedBanner")}</AlertDescription>
        </Alert>
      ) : status === "canceled" ? (
        <Alert>
          <CircleAlert aria-hidden="true" />
          <AlertDescription>{t("orders.form.canceledBanner")}</AlertDescription>
        </Alert>
      ) : null}

      {statusMessage ? <StatusText>{statusMessage}</StatusText> : null}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_22rem] xl:items-start">
        <div className="flex min-w-0 flex-col gap-5">
          <Card>
            <CardHeader>
              <CardTitle>{t("orders.form.sections.client")}</CardTitle>
            </CardHeader>
            <CardContent>
              {readOnly ? (
                <dl className="grid gap-2 text-sm sm:grid-cols-2">
                  <div>
                    <dt className="text-muted-foreground">{t("orders.client.selectedLabel")}</dt>
                    <dd className="m-0 font-medium">{order?.clientName || "—"}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">{t("clients.table.document")}</dt>
                    <dd className="m-0 tabular-nums">
                      {order?.clientDocument ? formatDocument(order.clientDocument) : "—"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">{t("clients.table.phone")}</dt>
                    <dd className="m-0 tabular-nums">
                      {order?.clientPhone ? formatPhone(order.clientPhone) : "—"}
                    </dd>
                  </div>
                  <div className="sm:col-span-2">
                    <dt className="text-muted-foreground">{t("clients.table.address")}</dt>
                    <dd className="m-0">{clientSnapshotAddress || "—"}</dd>
                  </div>
                </dl>
              ) : (
                <OrderClientPicker
                  mode={clientMode}
                  onModeChange={changeClientMode}
                  disabled={busy}
                  clientId={clientId}
                  clientQuery={clientQuery}
                  onQueryChange={setClientQuery}
                  onClearClient={() => {
                    setSelectedClient(null);
                    setClientId(0);
                    setClientQuery("");
                  }}
                  onSelectClient={(client) => {
                    setSelectedClient(client);
                    setClientId(client.id);
                    setClientQuery(client.name);
                  }}
                  selectedClient={selectedClient}
                  snapshot={
                    order
                      ? {
                          name: order.clientName,
                          document: order.clientDocument,
                          phone: order.clientPhone,
                          address: order.clientAddressSnapshot,
                        }
                      : null
                  }
                  quickName={quickName}
                  onQuickNameChange={setQuickName}
                  onNewClient={openNewClient}
                  onEditClient={() => void openEditClient()}
                  searchClients={searchClients}
                />
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{t("orders.form.sections.items")}</CardTitle>
            </CardHeader>
            <CardContent>
              {readOnly ? (
                orderItems.length === 0 ? (
                  <p className="text-sm text-muted-foreground">{t("orders.items.empty")}</p>
                ) : (
                  <div className="flex flex-col gap-3">
                    <TableSurface className="overflow-hidden">
                      <Table className="min-w-[52rem]">
                        <TableHeader>
                          <TableRow>
                            <TableHead>{t("orders.items.product")}</TableHead>
                            <TableHead className="w-20 text-right">
                              {t("orders.items.quantity")}
                            </TableHead>
                            <TableHead className="w-32 text-right">
                              {t("orders.items.unitPrice")}
                            </TableHead>
                            <TableHead className="w-32 text-right">
                              {t("orders.items.discountAllocated")}
                            </TableHead>
                            <TableHead className="w-32 text-right">
                              {t("orders.items.productionCost")}
                            </TableHead>
                            <TableHead className="w-32 text-right">
                              {t("orders.items.tax")}
                            </TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {orderItems.map((item) => (
                            <TableRow key={item.id || `${item.productId}-${item.productName}`}>
                              <TableCell className="font-medium">{item.productName}</TableCell>
                              <TableCell className="text-right tabular-nums">
                                {item.quantity}
                              </TableCell>
                              <TableCell className="text-right tabular-nums">
                                {brl(item.unitPrice, locale)}
                              </TableCell>
                              <TableCell className="text-right tabular-nums">
                                {brl(item.discountAllocated, locale)}
                              </TableCell>
                              <TableCell className="text-right tabular-nums">
                                {brl(item.productionCostSnapshot, locale)}
                              </TableCell>
                              <TableCell className="text-right tabular-nums">
                                {brl(item.taxAmount, locale)}
                                {item.taxRateSnapshot > 0 ? (
                                  <span className="block text-xs text-muted-foreground">
                                    {pct(item.taxRateSnapshot, locale)}
                                  </span>
                                ) : null}
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </TableSurface>
                    <p className="text-xs text-muted-foreground">{t("orders.items.snapshotsNote")}</p>
                  </div>
                )
              ) : (
                <OrderItemsEditor
                  products={products}
                  items={items}
                  locale={locale}
                  onChange={changeItem}
                  onAdd={addItem}
                  onRemove={removeItem}
                />
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{t("orders.form.sections.channelAndValues")}</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-5">
              <FieldGroup className="grid gap-4 sm:grid-cols-2">
                <Field className="sm:col-span-2">
                  <FieldLabel htmlFor="order-channel">{t("orders.channel.label")}</FieldLabel>
                  {readOnly ? (
                    <p className="text-sm">
                      {displayChannel?.name ?? "—"}
                      {displayChannel ? (
                        <span className="text-muted-foreground">
                          {" "}
                          · {t(channelTypeKey(displayChannel.channelType))}
                        </span>
                      ) : null}
                    </p>
                  ) : (
                    <NativeSelect
                      id="order-channel"
                      name="order-channel"
                      disabled={busy}
                      value={salesChannelId}
                      onChange={(event) => setSalesChannelId(Number(event.target.value))}
                    >
                      <option value={0}>{t("orders.channel.choose")}</option>
                      {channels.map((channel) => (
                        <option key={channel.id} value={channel.id}>
                          {channel.name}
                          {isMarketplaceChannel(channel)
                            ? ` · ${marketplaceById.get(channel.marketplaceId)?.name ?? "Marketplace"}`
                            : ` · ${t(channelTypeKey(channel.channelType))}`}
                        </option>
                      ))}
                    </NativeSelect>
                  )}
                  {displayChannel ? (
                    <FieldDescription>
                      {isMarketplaceChannel(displayChannel)
                        ? t("orders.channel.marketplaceInfo", {
                            name:
                              order?.salesChannelSnapshot?.marketplace?.marketplaceName ??
                              marketplaceById.get(displayChannel.marketplaceId)?.name ??
                              `#${displayChannel.marketplaceId}`,
                          })
                        : `${t("orders.channel.directInfo")} · ${directFeeSummary(displayChannel, t, locale)}`}
                    </FieldDescription>
                  ) : null}
                </Field>

                <Field>
                  <FieldLabel htmlFor="order-date">{t("orders.fields.orderDate")}</FieldLabel>
                  {readOnly ? (
                    <p className="text-sm tabular-nums">
                      {order?.orderDate ? formatOrderDate(order.orderDate, locale) : "—"}
                    </p>
                  ) : (
                    <Input
                      id="order-date"
                      name="order-date"
                      type="date"
                      value={orderDate}
                      onChange={(event) => setOrderDate(event.target.value)}
                    />
                  )}
                </Field>

                <Field>
                  <FieldLabel htmlFor="order-discount-mode">
                    {t("orders.fields.discountMode")}
                  </FieldLabel>
                  {readOnly ? (
                    <p className="text-sm tabular-nums">
                      {brl(order?.discountAmount ?? 0, locale)}
                    </p>
                  ) : (
                    <NativeSelect
                      id="order-discount-mode"
                      name="order-discount-mode"
                      value={discountMode}
                      onChange={(event) =>
                        changeDiscountMode(event.target.value as "amount" | "percent")
                      }
                    >
                      <option value="amount">{t("orders.fields.discountAmount")}</option>
                      <option value="percent">{t("orders.fields.discountPercent")}</option>
                    </NativeSelect>
                  )}
                </Field>

                {!readOnly ? (
                  <Field>
                    <FieldLabel htmlFor="order-discount-value">
                      {discountMode === "percent"
                        ? t("orders.fields.discountPercent")
                        : t("orders.fields.discountAmount")}
                    </FieldLabel>
                    {discountMode === "percent" ? (
                      <PercentInput
                        id="order-discount-value"
                        name="order-discount-value"
                        value={discountPercent}
                        onValueChange={setDiscountPercent}
                      />
                    ) : (
                      <CurrencyInput
                        id="order-discount-value"
                        name="order-discount-value"
                        value={discountAmount}
                        onValueChange={setDiscountAmount}
                      />
                    )}
                  </Field>
                ) : null}

                <Field>
                  <FieldLabel htmlFor="order-customer-shipping">
                    {t("orders.fields.customerShippingPaid")}
                  </FieldLabel>
                  <CurrencyInput
                    id="order-customer-shipping"
                    name="order-customer-shipping"
                    disabled={readOnly || busy}
                    value={readOnly ? (order?.customerShippingPaid ?? 0) : customerShippingPaid}
                    onValueChange={setCustomerShippingPaid}
                  />
                </Field>

                <Field>
                  <FieldLabel htmlFor="order-seller-shipping">
                    {t("orders.fields.shippingCostPaidBySeller")}
                  </FieldLabel>
                  <CurrencyInput
                    id="order-seller-shipping"
                    name="order-seller-shipping"
                    disabled={readOnly || busy}
                    value={
                      readOnly ? (order?.shippingCostPaidBySeller ?? 0) : shippingCostPaidBySeller
                    }
                    onValueChange={setShippingCostPaidBySeller}
                  />
                </Field>

                <Field orientation="horizontal" className="sm:col-span-2">
                  <Switch
                    id="order-subsidy-override"
                    checked={readOnly ? (order?.sellerShippingSubsidyOverride ?? false) : subsidyOverride}
                    disabled={readOnly || busy}
                    onCheckedChange={setSubsidyOverride}
                  />
                  <FieldLabel htmlFor="order-subsidy-override">
                    {t("orders.fields.subsidyOverride")}
                  </FieldLabel>
                </Field>

                {(readOnly ? order?.sellerShippingSubsidyOverride : subsidyOverride) ? (
                  <Field>
                    <FieldLabel htmlFor="order-subsidy">
                      {t("orders.fields.sellerShippingSubsidy")}
                    </FieldLabel>
                    <CurrencyInput
                      id="order-subsidy"
                      name="order-subsidy"
                      disabled={readOnly || busy}
                      value={
                        readOnly ? (order?.sellerShippingSubsidy ?? 0) : sellerShippingSubsidy
                      }
                      onValueChange={setSellerShippingSubsidy}
                    />
                  </Field>
                ) : (
                  <div className="sm:col-span-2">
                    <p className="text-sm text-muted-foreground">
                      {t("orders.fields.subsidyAutoHint")}
                      {summaryOrder
                        ? ` · ${t("orders.fields.subsidyAutoValue", {
                            value: brl(summaryOrder.sellerShippingSubsidy, locale),
                          })}`
                        : ""}
                    </p>
                  </div>
                )}

                <Field className="sm:col-span-2">
                  <FieldLabel htmlFor="order-notes">{t("orders.fields.notes")}</FieldLabel>
                  {readOnly ? (
                    <p className="whitespace-pre-wrap text-sm">{order?.notes || "—"}</p>
                  ) : (
                    <Textarea
                      id="order-notes"
                      name="order-notes"
                      value={notes}
                      placeholder={t("orders.fields.notesPlaceholder")}
                      onChange={(event) => setNotes(event.target.value)}
                    />
                  )}
                </Field>
              </FieldGroup>
            </CardContent>
          </Card>
        </div>

        <aside className="min-w-0 xl:sticky xl:top-6">
          <Card>
            <CardHeader>
              <CardTitle>{t("orders.form.sections.summary")}</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              <OrderSummaryCard
                order={summaryOrder}
                locale={locale}
                pending={t("orders.summary.pending")}
                calculating={!readOnly && calculating}
              />

              {!readOnly ? (
                <>
                  {validationHint ? (
                    <p className="text-sm text-muted-foreground" role="status">
                      {validationHint}
                    </p>
                  ) : null}
                  <div className="flex flex-col gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="lg"
                      disabled={!canSubmit || busy}
                      onClick={() => void saveDraft()}
                    >
                      {busy ? t("common.saving") : t("orders.actions.saveDraft")}
                    </Button>
                    <Button
                      type="button"
                      variant="cta"
                      size="lg"
                      disabled={!canSubmit || busy}
                      onClick={() => void confirmOrder()}
                    >
                      {t("orders.actions.confirm")}
                    </Button>
                  </div>
                </>
              ) : status === "confirmed" ? (
                <div className="flex flex-col gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="lg"
                    disabled={busy}
                    onClick={() => setPendingAction("revert")}
                  >
                    {t("orders.actions.revert")}
                  </Button>
                  <Button
                    type="button"
                    size="lg"
                    disabled={busy}
                    onClick={() => setPendingAction("complete")}
                  >
                    {t("orders.actions.complete")}
                  </Button>
                  <Button
                    type="button"
                    variant="destructive"
                    size="lg"
                    disabled={busy}
                    onClick={() => setCancelOpen(true)}
                  >
                    {t("orders.actions.cancel")}
                  </Button>
                </div>
              ) : null}
            </CardContent>
          </Card>
        </aside>
      </div>

      <ClientFormDialog
        open={clientDialogOpen}
        client={editingClient}
        onClose={() => setClientDialogOpen(false)}
        onSaved={handleClientSaved}
      />

      <ConfirmDialog
        open={pendingAction !== null}
        title={
          pendingAction === "revert"
            ? t("orders.actions.confirmRevertTitle", { code: order?.code ?? "" })
            : t("orders.actions.confirmCompleteTitle", { code: order?.code ?? "" })
        }
        description={
          pendingAction === "revert"
            ? t("orders.actions.confirmRevertDescription")
            : t("orders.actions.confirmCompleteDescription")
        }
        confirmLabel={
          pendingAction === "revert"
            ? t("orders.actions.revert")
            : t("orders.actions.complete")
        }
        destructive={pendingAction === "revert"}
        busy={busy}
        onCancel={() => setPendingAction(null)}
        onConfirm={() =>
          pendingAction === "revert" ? void revertOrder() : void completeOrder()
        }
      />

      {order ? (
        <OrderCancelDialog
          open={cancelOpen}
          order={order}
          busy={busy}
          onClose={() => setCancelOpen(false)}
          onConfirm={(action, move) => void confirmCancel(action, move)}
        />
      ) : null}
    </Page>
  );
}

function directFeeSummary(
  channel: SalesChannel,
  t: (key: string) => string,
  locale: string,
): string {
  const parts = [
    `${t("orders.channel.feeFixed")}: ${brl(channel.fixedFeePerOrder, locale)}`,
  ];
  if (channel.channelType === "DIRECT_CARD_LINK") {
    parts.push(
      `${t("orders.channel.feeGateway")}: ${pct(channel.paymentGatewayRate, locale)}`,
      `${t("orders.channel.feeAnticipation")}: ${brl(channel.anticipationFee, locale)}`,
    );
  }
  return parts.join(" · ");
}
