import { useTranslation } from "react-i18next";
import type { OrderStatus } from "../../bindings/ledger/internal/domain/models";
import { Badge } from "./ui/badge";

export function OrderStatusBadge({ status }: { status: OrderStatus | string }) {
  const { t } = useTranslation();
  const variant =
    status === "confirmed"
      ? "default"
      : status === "canceled"
        ? "destructive"
        : status === "completed"
          ? "secondary"
          : "outline";
  return <Badge variant={variant}>{t(`orders.status.${String(status)}`)}</Badge>;
}
