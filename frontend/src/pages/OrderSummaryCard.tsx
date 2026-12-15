import { useTranslation } from "react-i18next";
import type { Order } from "../../bindings/ledger/internal/domain/models";
import { brl, pct } from "../lib/format";
import {
  channelFeesExcludingSubsidy,
  netMarginBasisPoints,
  paymentMethodFees,
} from "../lib/orders";

function Row({
  label,
  value,
  strong = false,
  negative = false,
}: {
  label: string;
  value: string;
  strong?: boolean;
  negative?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-4 text-sm">
      <dt className={strong ? "font-medium" : "text-muted-foreground"}>{label}</dt>
      <dd
        className={`m-0 tabular-nums${strong ? " font-medium" : ""}${
          negative ? " text-destructive" : ""
        }`}
      >
        {value}
      </dd>
    </div>
  );
}

export function OrderSummaryCard({
  order,
  locale,
  pending,
  calculating = false,
}: {
  order: Order | null;
  locale: string;
  pending: string;
  calculating?: boolean;
}) {
  const { t } = useTranslation();

  if (calculating) {
    return <p className="text-sm text-muted-foreground">{t("orders.summary.calculating")}</p>;
  }
  if (!order) {
    return <p className="text-sm text-muted-foreground">{pending}</p>;
  }

  const margin = netMarginBasisPoints(order.netProfit, order.totalPaidByCustomer);
  const paymentFees = paymentMethodFees(
    order.totalPaidByCustomer,
    order.paymentFixedFeeSnapshot,
    order.paymentGatewayRateSnapshot,
    order.anticipationFeeSnapshot,
  );
  const channelFees = channelFeesExcludingSubsidy(
    order.totalFeesAmount,
    order.sellerShippingSubsidy,
    paymentFees,
  );
  const hasFeeDetail =
    order.commissionRateSnapshot > 0 ||
    order.fixedFeeSnapshot > 0 ||
    order.paymentFixedFeeSnapshot > 0 ||
    order.paymentGatewayRateSnapshot > 0 ||
    order.anticipationFeeSnapshot > 0;

  return (
    <div className="flex flex-col gap-4">
      <dl className="flex flex-col gap-2">
        <Row
          label={t("orders.summary.itemsSubtotal")}
          value={brl(order.itemsSubtotal, locale)}
        />
        <Row
          label={t("orders.summary.discount")}
          value={
            order.discountAmount > 0
              ? `- ${brl(order.discountAmount, locale)}`
              : brl(0, locale)
          }
        />
        <Row
          label={t("orders.summary.customerShipping")}
          value={brl(order.customerShippingPaid, locale)}
        />
        <Row
          label={t("orders.summary.orderFixedCosts")}
          value={brl(order.fixedCostsTotal ?? 0, locale)}
        />
        <div className="border-t border-border pt-2">
          <Row
            label={t("orders.summary.totalPaid")}
            value={brl(order.totalPaidByCustomer, locale)}
            strong
          />
        </div>
        <Row
          label={t("orders.summary.productionCost")}
          value={brl(order.totalProductionCost, locale)}
        />
        <Row
          label={t("orders.summary.taxes")}
          value={brl(order.totalTaxAmount, locale)}
        />
        <Row
          label={t("orders.summary.channelFees")}
          value={brl(channelFees, locale)}
        />
        <Row
          label={t("orders.summary.paymentFees")}
          value={brl(paymentFees, locale)}
        />
        <Row
          label={t("orders.summary.subsidy")}
          value={brl(order.sellerShippingSubsidy, locale)}
        />
        <Row
          label={t("orders.summary.sellerShipping")}
          value={brl(order.shippingCostPaidBySeller, locale)}
        />
        <div className="border-t border-border pt-2">
          <Row
            label={t("orders.summary.netProfit")}
            value={brl(order.netProfit, locale)}
            strong
            negative={order.netProfit < 0}
          />
          {margin !== null ? (
            <Row
              label={t("orders.summary.margin")}
              value={pct(margin, locale)}
              negative={margin < 0}
            />
          ) : null}
        </div>
      </dl>

      {hasFeeDetail ? (
        <div className="rounded-lg bg-muted/30 p-3 text-xs text-muted-foreground">
          <p className="mb-1 font-medium text-foreground">{t("orders.summary.channelBreakdown")}</p>
          <dl className="grid gap-1">
            {order.commissionRateSnapshot > 0 ? (
              <div className="flex justify-between gap-3">
                <dt>{t("orders.summary.commission")}</dt>
                <dd className="m-0 tabular-nums">
                  {pct(order.commissionRateSnapshot, locale)}
                </dd>
              </div>
            ) : null}
            {order.fixedFeeSnapshot > 0 ? (
              <div className="flex justify-between gap-3">
                <dt>{t("orders.summary.fixedFee")}</dt>
                <dd className="m-0 tabular-nums">{brl(order.fixedFeeSnapshot, locale)}</dd>
              </div>
            ) : null}
            {order.paymentFixedFeeSnapshot > 0 ? (
              <div className="flex justify-between gap-3">
                <dt>{t("orders.summary.paymentFixedFee")}</dt>
                <dd className="m-0 tabular-nums">
                  {brl(order.paymentFixedFeeSnapshot, locale)}
                </dd>
              </div>
            ) : null}
            {order.paymentGatewayRateSnapshot > 0 ? (
              <div className="flex justify-between gap-3">
                <dt>{t("orders.summary.gateway")}</dt>
                <dd className="m-0 tabular-nums">
                  {pct(order.paymentGatewayRateSnapshot, locale)}
                </dd>
              </div>
            ) : null}
            {order.anticipationFeeSnapshot > 0 ? (
              <div className="flex justify-between gap-3">
                <dt>{t("orders.summary.anticipation")}</dt>
                <dd className="m-0 tabular-nums">
                  {brl(order.anticipationFeeSnapshot, locale)}
                </dd>
              </div>
            ) : null}
          </dl>
        </div>
      ) : null}
    </div>
  );
}
