import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ArrowLeft, CircleAlert, Trash2 } from "lucide-react";
import { LedgerService } from "../../bindings/ledger";
import {
  OrderStatus,
  SalesChannelType,
  type Client,
  type CostCategory,
  type Order,
  type PaymentMethod,
  type ProductSummary,
  type SalesChannel,
} from "../../bindings/ledger/internal/domain/models";
import { ConfirmDialog } from "../components/confirm-dialog";
import { CurrencyInput } from "../components/currency-input";
import { ErrorBanner } from "../components/error-banner";
import { HelpTooltip } from "../components/help-tooltip";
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
import {
  emptyClientAddress,
  formatAddress,
  formatDocument,
  formatPhone,
  matchesClientDocumentOrPhone,
} from "../lib/clients";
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
  discountPercentFromAmount,
  effectiveDiscountAmount,
  effectiveItemUnitPrice,
  formatOrderDate,
  itemsSubtotal,
  localISODate,
  matchingItemFixedCosts,
  orderFixedCostsTotal,
  parseQuantity,
  parseSalesChannelValue,
  salesChannelValue,
  unfinishedTicketsForSalesOrder,
  cancellableStages,
} from "../lib/orders";
import {
  OrderClientPicker,
} from "./OrderClientPicker";
import { OrderCancelDialog, type CancelOrderMove } from "./OrderCancelDialog";
import {
  OrderFixedCostsEditor,
  type OrderFixedCostForm,
} from "./OrderFixedCostsEditor";
import { OrderItemsEditor, type OrderItemForm } from "./OrderItemsEditor";
import { OrderSummaryCard } from "./OrderSummaryCard";

function normalizeClientName(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
}

function localizedOrderError(t: (key: string) => string, e: unknown): string {
  const message = errText(e);
  const map: Record<string, string> = {
    "O nome do cliente é obrigatório.": "orders.errors.clientRequired",
    "Selecione um canal de venda.": "orders.errors.channelRequired",
    "Informe ao menos um item no pedido.": "orders.errors.itemsRequired",
    "Selecione um produto para cada item do pedido.": "orders.errors.productRequired",
    "A quantidade do item deve ser maior que zero.": "orders.errors.quantityInvalid",
    "O preço unitário do item não pode ser negativo.": "orders.errors.unitPriceInvalid",
    "Os custos fixos do pedido não podem ser negativos.": "orders.errors.fixedCostsNegative",
    "O desconto do pedido não pode ser negativo.": "orders.errors.discountNegative",
    "O desconto do pedido não pode ser maior que o subtotal dos itens.":
      "orders.errors.discountAboveSubtotal",
    "Os valores de frete não podem ser negativos.": "orders.errors.shippingNegative",
    "O subsídio de frete não pode ser negativo.": "orders.errors.subsidyNegative",
    "O canal de marketplace não tem uma versão ativa.": "orders.errors.marketplaceMissing",
    "Não é possível voltar para rascunho: a produção já saiu da etapa de entrada.":
      "orders.errors.revertProductionStarted",
    "Somente pedidos em rascunho podem ser excluídos.": "orders.errors.deleteOnlyDraft",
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
    const [products, channels, paymentMethods, categories, defaultPaymentMethod] = await Promise.all([
      LedgerService.ListProducts(),
      LedgerService.ListSalesChannels(),
      LedgerService.ListPaymentMethods(),
      LedgerService.ListCostCategories(),
      (async () => {
        try {
          return await LedgerService.GetDefaultPaymentMethod();
        } catch {
          return null;
        }
      })(),
    ] as const);
    return {
      products: products ?? [],
      channels: channels ?? [],
      paymentMethods: paymentMethods ?? [],
      categories: categories ?? [],
      defaultPaymentMethod,
    };
  }, []);
  const editing = useAsync(
    async () => (orderId ? LedgerService.GetOrder(orderId) : null),
    [orderId],
  );
  const products: ProductSummary[] = lists.data?.products ?? [];
  const channels: SalesChannel[] = lists.data?.channels ?? [];
  const paymentMethods: PaymentMethod[] = lists.data?.paymentMethods ?? [];
  const categories: CostCategory[] = lists.data?.categories ?? [];
  const productById = new Map(products.map((product) => [product.id, product]));

  const [order, setOrder] = useState<Order | null>(null);
  const [clientId, setClientId] = useState(0);
  const [clientName, setClientName] = useState("");
  const [selectedClient, setSelectedClient] = useState<Client | null>(null);
  const [channelValue, setChannelValue] = useState("DIRECT");
  const [paymentMethodId, setPaymentMethodId] = useState(0);
  const [items, setItems] = useState<OrderItemForm[]>([]);
  const [orderFixedCosts, setOrderFixedCosts] = useState<OrderFixedCostForm[]>([]);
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
  const [deleteOpen, setDeleteOpen] = useState(false);
  const { busy, run } = useSubmission();
  const itemKeyRef = useRef(0);
  const fixedCostKeyRef = useRef(0);
  const hydratedRef = useRef<number | null>(null);

  const hydrateFromOrder = useCallback((loaded: Order) => {
    setOrder(loaded);
    setClientId(loaded.clientId || 0);
    setClientName(loaded.clientName || "");
    setSelectedClient(null);
    setChannelValue(salesChannelValue(loaded.salesChannelType, loaded.marketplaceId));
    setPaymentMethodId(loaded.paymentMethodId || 0);
    setOrderFixedCosts(
      (loaded.fixedCosts ?? []).map((fixedCost, index) => ({
        key: `saved-fixed-${loaded.id}-${index}`,
        categoryId: fixedCost.categoryId,
        value: fixedCost.value,
      })),
    );
    const loadedItems = loaded.items ?? [];
    setItems(
      loadedItems.map((item, index) => ({
        key: `saved-${loaded.id}-${item.id || index}-${index}`,
        productId: item.productId,
        productName: item.productName,
        quantity: String(item.quantity),
        baseUnitPrice: item.baseUnitPrice || item.unitPrice,
        keptFixedCostCategoryIds: (item.fixedCosts ?? [])
          .filter((fixedCost) => fixedCost.kept)
          .map((fixedCost) => fixedCost.categoryId),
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
    clearCalcError();
    clearActionError();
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
    if (orderId || !lists.data || paymentMethodId !== 0) return;
    const fallback = lists.data.defaultPaymentMethod ?? lists.data.paymentMethods[0] ?? null;
    if (fallback) setPaymentMethodId(fallback.id);
  }, [orderId, lists.data, paymentMethodId]);

  function fixedCostsForItem(item: OrderItemForm) {
    return matchingItemFixedCosts(
      productById.get(item.productId)?.fixedCosts,
      orderFixedCosts,
      categories,
      item.keptFixedCostCategoryIds,
    );
  }

  function itemUnitPrice(item: OrderItemForm) {
    return effectiveItemUnitPrice(item.baseUnitPrice, fixedCostsForItem(item));
  }

  useEffect(() => {
    const active = new Set(
      orderFixedCosts
        .filter((fixedCost) => fixedCost.categoryId > 0)
        .map((fixedCost) => fixedCost.categoryId),
    );
    setItems((current) => {
      let changed = false;
      const next = current.map((item) => {
        const kept = item.keptFixedCostCategoryIds.filter((id) => active.has(id));
        if (kept.length === item.keptFixedCostCategoryIds.length) return item;
        changed = true;
        return { ...item, keptFixedCostCategoryIds: kept };
      });
      return changed ? next : current;
    });
  }, [orderFixedCosts]);

  const status = asOrderStatus(order?.status ?? "draft");
  const readOnly = status !== "draft";
  const subtotal = itemsSubtotal(
    items.map((item) => ({
      unitPrice: itemUnitPrice(item),
      quantity: parseQuantity(item.quantity),
    })),
  );
  const discount = effectiveDiscountAmount(
    subtotal,
    discountMode,
    discountAmount,
    discountPercent,
  );
  const resolvedClientName = clientName.trim();
  const hasClient = resolvedClientName.length > 0;
  const itemsReady =
    items.length > 0 &&
    items.every(
      (item) =>
        item.productId > 0 &&
        parseQuantity(item.quantity) > 0 &&
        item.baseUnitPrice >= 0,
    );
  const parsedChannel = parseSalesChannelValue(channelValue);
  const selectedChannel =
    channels.find((channel) =>
      parsedChannel.salesChannelType === "MARKETPLACE"
        ? channel.channelType === "MARKETPLACE" &&
          channel.marketplaceId === parsedChannel.marketplaceId
        : channel.channelType === "DIRECT",
    ) ?? null;
  const selectedPaymentMethod =
    paymentMethods.find((method) => method.id === paymentMethodId) ?? null;
  const calcReady =
    !readOnly && hasClient && paymentMethodId > 0 && selectedChannel !== null && itemsReady;
  const snapshotChannel = order?.salesChannelSnapshot?.channel ?? null;
  const displayChannel = readOnly ? snapshotChannel ?? selectedChannel : selectedChannel;
  const channelIsMarketplace = displayChannel?.channelType === "MARKETPLACE";
  const displayChannelName = channelIsMarketplace
    ? displayChannel?.name ?? t("orders.channel.choose")
    : t("fiscal.directChannel");
  const validationHint = !hasClient
    ? t("orders.errors.clientRequired")
    : selectedChannel === null
      ? t("orders.errors.channelRequired")
      : paymentMethodId <= 0
        ? t("orders.errors.paymentMethodRequired")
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

  function buildPayload(resolvedClientId?: number): Order {
    const payloadFixedCosts = orderFixedCosts
      .filter((fixedCost) => fixedCost.categoryId > 0)
      .map((fixedCost) => ({
        categoryId: fixedCost.categoryId,
        categoryName:
          categories.find((category) => category.id === fixedCost.categoryId)?.name ?? "",
        value: fixedCost.value,
      }));
    return {
      id: order?.id ?? 0,
      code: order?.code ?? "",
      status: OrderStatus.OrderStatusDraft,
      clientId: resolvedClientId ?? clientId,
      clientName: resolvedClientName,
      clientDocument: selectedClient?.document ?? "",
      clientPhone: selectedClient?.phone ?? "",
      clientAddressSnapshot: emptyClientAddress(),
      salesChannelType:
        parsedChannel.salesChannelType === "MARKETPLACE"
          ? SalesChannelType.SalesChannelMarketplace
          : SalesChannelType.SalesChannelDirect,
      marketplaceId: parsedChannel.marketplaceId,
      paymentMethodId,
      paymentMethodName: selectedPaymentMethod?.name ?? "",
      fixedCosts: payloadFixedCosts,
      fixedCostsTotal: orderFixedCostsTotal(payloadFixedCosts),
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
      paymentFixedFeeSnapshot: 0,
      paymentGatewayRateSnapshot: 0,
      anticipationFeeSnapshot: 0,
      salesChannelSnapshot: null,
      notes,
      orderDate,
      confirmedAt: "",
      createdAt: "",
      updatedAt: "",
      items: items.map((item) => {
        const fixedCosts = fixedCostsForItem(item);
        return {
          id: 0,
          orderId: order?.id ?? 0,
          productId: item.productId,
          productName: item.productName,
          quantity: parseQuantity(item.quantity),
          unitPrice: effectiveItemUnitPrice(item.baseUnitPrice, fixedCosts),
          baseUnitPrice: item.baseUnitPrice,
          fixedCosts,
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
        };
      }),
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
    clientId,
    clientName,
    selectedClient,
    channelValue,
    paymentMethodId,
    selectedPaymentMethod,
    items,
    orderFixedCosts,
    discountMode,
    discountAmount,
    discountPercent,
    customerShippingPaid,
    shippingCostPaidBySeller,
    subsidyOverride,
    sellerShippingSubsidy,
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
        baseUnitPrice: 0,
        keptFixedCostCategoryIds: [],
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

  function addOrderFixedCost() {
    fixedCostKeyRef.current += 1;
    setOrderFixedCosts((current) => [
      ...current,
      { key: `fixed-${fixedCostKeyRef.current}`, categoryId: 0, value: 0 },
    ]);
  }

  function changeOrderFixedCost(key: string, patch: Partial<OrderFixedCostForm>) {
    setOrderFixedCosts((current) =>
      current.map((fixedCost) =>
        fixedCost.key === key ? { ...fixedCost, ...patch } : fixedCost,
      ),
    );
  }

  function removeOrderFixedCost(key: string) {
    setOrderFixedCosts((current) =>
      current.filter((fixedCost) => fixedCost.key !== key),
    );
  }

  function toggleItemFixedCostKept(itemKey: string, categoryId: number, kept: boolean) {
    setItems((current) =>
      current.map((item) => {
        if (item.key !== itemKey) return item;
        const has = item.keptFixedCostCategoryIds.includes(categoryId);
        if (has === kept) return item;
        return {
          ...item,
          keptFixedCostCategoryIds: kept
            ? [...item.keptFixedCostCategoryIds, categoryId]
            : item.keptFixedCostCategoryIds.filter((id) => id !== categoryId),
        };
      }),
    );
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

  async function resolveClientId(): Promise<number> {
    const name = resolvedClientName;
    if (!name) throw new Error(t("orders.errors.clientRequired"));
    if (
      clientId > 0 &&
      selectedClient?.id === clientId &&
      normalizeClientName(selectedClient.name) === normalizeClientName(name)
    ) {
      return clientId;
    }
    if (
      clientId > 0 &&
      !selectedClient &&
      order?.clientId === clientId &&
      normalizeClientName(order.clientName) === normalizeClientName(name)
    ) {
      return clientId;
    }
    const found = (await LedgerService.SearchClients(name, 15)) ?? [];
    const exact = found.find(
      (client) => normalizeClientName(client.name) === normalizeClientName(name),
    );
    if (exact) {
      setClientId(exact.id);
      setSelectedClient(exact);
      return exact.id;
    }
    if (found.some((client) => matchesClientDocumentOrPhone(client, name))) {
      throw new Error(t("orders.errors.selectClientSuggestion"));
    }
    const created = await LedgerService.SaveClient({
      id: 0,
      name,
      document: "",
      phone: "",
      address: emptyClientAddress(),
      notes: "",
      createdAt: "",
      updatedAt: "",
    });
    setClientId(created.id);
    setSelectedClient(created);
    return created.id;
  }

  async function saveDraft(): Promise<Order | undefined> {
    const saved = await run(async () => {
      clearActionError();
      clearCalcError();
      try {
        const resolvedClientId = await resolveClientId();
        const result = await LedgerService.SaveOrder(buildPayload(resolvedClientId));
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

  async function deleteDraft() {
    const current = order;
    if (!current) return;
    setDeleteOpen(false);
    await run(async () => {
      clearActionError();
      clearCalcError();
      try {
        await LedgerService.DeleteOrder(current.id);
        onBack();
      } catch (e) {
        setActionError(localizedOrderError(t, e));
      }
    });
  }

  async function confirmOrder() {
    await run(async () => {
      clearActionError();
      clearCalcError();
      try {
        const resolvedClientId = await resolveClientId();
        const saved = await LedgerService.SaveOrder(buildPayload(resolvedClientId));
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
        <div className="@container min-w-0">
          <div className="grid grid-cols-1 items-start gap-5 @min-[960px]:grid-cols-2 @min-[1440px]:grid-cols-3">
          <Card className="@min-[960px]:order-1">
            <CardHeader>
              <CardTitle className="flex items-center gap-1.5">
                {t("orders.form.sections.client")}
                <HelpTooltip>{t("orders.client.searchHint")}</HelpTooltip>
              </CardTitle>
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
                  disabled={busy}
                  clientName={clientName}
                  onNameChange={(value) => {
                    setClientName(value);
                    setClientId(0);
                    setSelectedClient(null);
                  }}
                  onSelectClient={(client) => {
                    setSelectedClient(client);
                    setClientId(client.id);
                    setClientName(client.name);
                  }}
                  searchClients={searchClients}
                />
              )}
            </CardContent>
          </Card>

          <Card className="@min-[960px]:col-span-full @min-[960px]:order-3 @min-[1440px]:order-4">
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
                      <Table className="w-full table-fixed">
                        <TableHeader>
                          <TableRow>
                            <TableHead>{t("orders.items.product")}</TableHead>
                            <TableHead className="w-16 whitespace-normal text-right leading-tight">
                              {t("orders.items.quantity")}
                            </TableHead>
                            <TableHead className="w-28 whitespace-normal text-right leading-tight">
                              {t("orders.items.unitPrice")}
                            </TableHead>
                            <TableHead className="w-28 whitespace-normal text-right leading-tight">
                              {t("orders.items.discountAllocated")}
                            </TableHead>
                            <TableHead className="w-28 whitespace-normal text-right leading-tight">
                              {t("orders.items.productionCost")}
                            </TableHead>
                            <TableHead className="w-24 whitespace-normal text-right leading-tight">
                              {t("orders.items.tax")}
                            </TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {orderItems.map((item) => (
                            <TableRow key={item.id || `${item.productId}-${item.productName}`}>
                              <TableCell className="whitespace-normal break-words font-medium">
                                {item.productName}
                              </TableCell>
                              <TableCell className="text-right tabular-nums">
                                {item.quantity}
                              </TableCell>
                              <TableCell className="whitespace-normal text-right tabular-nums">
                                {brl(item.unitPrice, locale)}
                              </TableCell>
                              <TableCell className="whitespace-normal text-right tabular-nums">
                                {brl(item.discountAllocated, locale)}
                              </TableCell>
                              <TableCell className="whitespace-normal text-right tabular-nums">
                                {brl(item.productionCostSnapshot, locale)}
                              </TableCell>
                              <TableCell className="whitespace-normal text-right tabular-nums">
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
                  categories={categories}
                  fixedCosts={orderFixedCosts}
                  items={items}
                  locale={locale}
                  onChange={changeItem}
                  onAdd={addItem}
                  onRemove={removeItem}
                />
              )}
            </CardContent>
          </Card>

          <Card className="@min-[960px]:col-span-full @min-[960px]:order-4 @min-[1440px]:col-span-1 @min-[1440px]:order-3">
            <CardHeader>
              <CardTitle className="flex items-center gap-1.5">
                {t("orders.fixedCosts.title")}
                <HelpTooltip>{t("orders.fixedCosts.hint")}</HelpTooltip>
              </CardTitle>
            </CardHeader>
            <CardContent>
              {readOnly ? (
                <div className="flex flex-col gap-4">
                  {(order?.fixedCosts ?? []).length === 0 ? (
                    <p className="text-sm text-muted-foreground">
                      {t("orders.fixedCosts.empty")}
                    </p>
                  ) : (
                    <dl className="flex flex-col gap-2 text-sm">
                      {(order?.fixedCosts ?? []).map((fixedCost, index) => (
                        <div
                          key={`${fixedCost.categoryId}-${index}`}
                          className="flex items-center justify-between gap-4"
                        >
                          <dt className="text-muted-foreground">{fixedCost.categoryName}</dt>
                          <dd className="m-0 tabular-nums">
                            {brl(fixedCost.value, locale)}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  )}
                  {orderItems.some((item) => (item.fixedCosts ?? []).length > 0) ? (
                    <div className="flex flex-col gap-3 border-t border-border pt-4">
                      <p className="text-sm font-medium">
                        {t("orders.fixedCosts.itemAdjustments")}
                      </p>
                      {orderItems
                        .filter((item) => (item.fixedCosts ?? []).length > 0)
                        .map((item) => (
                          <div key={item.id || `${item.productId}-${item.productName}`}>
                            <p className="text-sm font-medium">{item.productName}</p>
                            {(item.fixedCosts ?? []).map((fixedCost) => (
                              <div
                                key={fixedCost.categoryId}
                                className="flex flex-wrap items-center justify-between gap-2 text-sm"
                              >
                                <span className="text-muted-foreground">
                                  {fixedCost.categoryName} ·{" "}
                                  {fixedCost.kept
                                    ? t("orders.fixedCosts.keepInItemPrice")
                                    : t("orders.fixedCosts.removedFromItemPrice")}
                                </span>
                                <span className="tabular-nums">
                                  {brl(fixedCost.value, locale)}
                                </span>
                              </div>
                            ))}
                          </div>
                        ))}
                    </div>
                  ) : null}
                </div>
              ) : (
                <OrderFixedCostsEditor
                  categories={categories}
                  products={products}
                  fixedCosts={orderFixedCosts}
                  items={items}
                  locale={locale}
                  onChangeFixedCost={changeOrderFixedCost}
                  onAddFixedCost={addOrderFixedCost}
                  onRemoveFixedCost={removeOrderFixedCost}
                  onToggleKept={toggleItemFixedCostKept}
                />
              )}
            </CardContent>
          </Card>

          <Card className="@min-[960px]:order-2">
            <CardHeader>
              <CardTitle>{t("orders.form.sections.channelAndValues")}</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-5">
              <FieldGroup className="grid gap-4 sm:grid-cols-2">
                <Field className="sm:col-span-2">
                  <FieldLabel htmlFor="order-channel">{t("orders.channel.label")}</FieldLabel>
                  {readOnly ? (
                    <p className="text-sm">{displayChannelName}</p>
                  ) : (
                    <NativeSelect
                      id="order-channel"
                      name="order-channel"
                      disabled={busy}
                      value={channelValue}
                      onChange={(event) => setChannelValue(event.target.value)}
                    >
                      <option value="DIRECT">{t("fiscal.directChannel")}</option>
                      {channels
                        .filter(
                          (channel) =>
                            channel.channelType === "MARKETPLACE" &&
                            channel.marketplaceId > 0,
                        )
                        .map((channel) => (
                          <option
                            key={channel.id}
                            value={`MARKETPLACE:${channel.marketplaceId}`}
                          >
                            {channel.name}
                          </option>
                        ))}
                    </NativeSelect>
                  )}
                  {displayChannel ? (
                    <FieldDescription>
                      {channelIsMarketplace
                        ? t("orders.channel.marketplaceInfo", {
                            name:
                              order?.salesChannelSnapshot?.marketplace?.marketplaceName ??
                              displayChannel.name,
                          })
                        : t("orders.channel.directInfo")}
                    </FieldDescription>
                  ) : null}
                </Field>

                <Field className="sm:col-span-2">
                  <div className="flex items-center gap-1.5">
                    <FieldLabel htmlFor="order-payment-method">
                      {t("orders.channel.paymentMethodLabel")}
                    </FieldLabel>
                    <HelpTooltip>{t("orders.channel.paymentMethodHint")}</HelpTooltip>
                  </div>
                  {readOnly ? (
                    <p className="text-sm">{order?.paymentMethodName || "—"}</p>
                  ) : (
                    <NativeSelect
                      id="order-payment-method"
                      name="order-payment-method"
                      disabled={busy}
                      value={paymentMethodId}
                      onChange={(event) => setPaymentMethodId(Number(event.target.value))}
                    >
                      <option value={0}>{t("orders.channel.choosePaymentMethod")}</option>
                      {paymentMethods.map((method) => (
                        <option key={method.id} value={method.id}>
                          {method.name}
                        </option>
                      ))}
                    </NativeSelect>
                  )}
                  {readOnly && order ? (
                    <FieldDescription>
                      {paymentSnapshotFeeSummary(order, t, locale)}
                    </FieldDescription>
                  ) : selectedPaymentMethod ? (
                    <FieldDescription>
                      {paymentMethodFeeSummary(selectedPaymentMethod, t, locale)}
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
                    {order ? (
                      <Button
                        type="button"
                        variant="destructive"
                        size="lg"
                        disabled={busy}
                        onClick={() => setDeleteOpen(true)}
                      >
                        <Trash2 data-icon="inline-start" aria-hidden="true" />
                        {t("orders.deleteDraft")}
                      </Button>
                    ) : null}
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
        <ConfirmDialog
          open={deleteOpen}
          title={t("orders.deleteConfirmTitle", { code: order.code })}
          description={t("orders.deleteConfirmDescription")}
          confirmLabel={t("orders.deleteDraft")}
          destructive
          busy={busy}
          onCancel={() => setDeleteOpen(false)}
          onConfirm={() => void deleteDraft()}
        />
      ) : null}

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

function paymentMethodFeeSummary(
  method: PaymentMethod,
  t: (key: string) => string,
  locale: string,
): string {
  return [
    `${t("orders.channel.feeFixed")}: ${brl(method.fixedFeePerOrder, locale)}`,
    `${t("orders.channel.feeGateway")}: ${pct(method.paymentGatewayRate, locale)}`,
    `${t("orders.channel.feeAnticipation")}: ${brl(method.anticipationFee, locale)}`,
  ].join(" · ");
}

function paymentSnapshotFeeSummary(
  order: Order,
  t: (key: string) => string,
  locale: string,
): string {
  return [
    `${t("orders.channel.feeFixed")}: ${brl(order.paymentFixedFeeSnapshot, locale)}`,
    `${t("orders.channel.feeGateway")}: ${pct(order.paymentGatewayRateSnapshot, locale)}`,
    `${t("orders.channel.feeAnticipation")}: ${brl(order.anticipationFeeSnapshot, locale)}`,
  ].join(" · ");
}
