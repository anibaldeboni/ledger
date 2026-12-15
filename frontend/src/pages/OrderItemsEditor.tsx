import { useTranslation } from "react-i18next";
import { Plus, Trash2 } from "lucide-react";
import type { ProductSummary } from "../../bindings/ledger/internal/domain/models";
import { CurrencyInput } from "../components/currency-input";
import { IconButton } from "../components/icon-button";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { NativeSelect } from "../components/ui/native-select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "../components/ui/table";
import { TableSurface } from "../components/table-surface";
import { brl } from "../lib/format";
import type { Cents } from "../lib/money";
import { itemsSubtotal, parseQuantity } from "../lib/orders";

export type OrderItemForm = {
  key: string;
  productId: number;
  productName: string;
  quantity: string;
  unitPrice: Cents;
};

export function OrderItemsEditor({
  products,
  items,
  locale,
  onChange,
  onAdd,
  onRemove,
}: {
  products: ProductSummary[];
  items: OrderItemForm[];
  locale: string;
  onChange: (key: string, patch: Partial<OrderItemForm>) => void;
  onAdd: () => void;
  onRemove: (key: string) => void;
}) {
  const { t } = useTranslation();
  const productById = new Map(products.map((product) => [product.id, product]));

  function selectProduct(item: OrderItemForm, productId: number) {
    const product = productById.get(productId);
    onChange(item.key, {
      productId,
      productName: product?.name ?? "",
      unitPrice: product ? product.finalPrice : 0,
    });
  }

  return (
    <div className="flex flex-col gap-3">
      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("orders.items.empty")}</p>
      ) : (
        <TableSurface className="overflow-hidden">
          <Table className="min-w-[44rem]">
            <TableHeader>
              <TableRow>
                <TableHead>{t("orders.items.product")}</TableHead>
                <TableHead className="w-28">{t("orders.items.quantity")}</TableHead>
                <TableHead className="w-40">{t("orders.items.unitPrice")}</TableHead>
                <TableHead className="w-32 text-right">{t("orders.items.subtotal")}</TableHead>
                <TableHead className="w-14" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((item, index) => {
                const quantity = parseQuantity(item.quantity);
                const lineTotal = itemsSubtotal([
                  { unitPrice: item.unitPrice, quantity },
                ]);
                return (
                  <TableRow key={item.key}>
                    <TableCell className="whitespace-normal">
                      <NativeSelect
                        id={`order-item-product-${index}`}
                        aria-label={`${t("orders.items.product")} ${index + 1}`}
                        aria-invalid={item.productId === 0 || undefined}
                        value={item.productId}
                        onChange={(event) =>
                          selectProduct(item, Number(event.target.value))
                        }
                      >
                        <option value={0}>{t("orders.items.chooseProduct")}</option>
                        {products.map((product) => (
                          <option key={product.id} value={product.id}>
                            {product.name} · {brl(product.finalPrice, locale)}
                          </option>
                        ))}
                      </NativeSelect>
                    </TableCell>
                    <TableCell>
                      <Input
                        id={`order-item-quantity-${index}`}
                        aria-label={`${t("orders.items.quantity")} ${index + 1}`}
                        inputMode="numeric"
                        autoComplete="off"
                        aria-invalid={quantity <= 0 || undefined}
                        value={item.quantity}
                        onChange={(event) =>
                          onChange(item.key, { quantity: event.target.value })
                        }
                      />
                    </TableCell>
                    <TableCell>
                      <CurrencyInput
                        id={`order-item-price-${index}`}
                        aria-label={`${t("orders.items.unitPrice")} ${index + 1}`}
                        value={item.unitPrice}
                        onValueChange={(value) =>
                          onChange(item.key, { unitPrice: value })
                        }
                      />
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {brl(lineTotal, locale)}
                    </TableCell>
                    <TableCell>
                      <div className="flex justify-end">
                        <IconButton
                          type="button"
                          variant="destructive"
                          size="icon-lg"
                          label={t("orders.items.remove", { index: index + 1 })}
                          onClick={() => onRemove(item.key)}
                        >
                          <Trash2 aria-hidden="true" />
                        </IconButton>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={5} className="p-3">
                  <Button
                    type="button"
                    variant="outline"
                    size="lg"
                    className="w-full"
                    onClick={onAdd}
                  >
                    <Plus data-icon="inline-start" aria-hidden="true" />
                    {t("orders.items.add")}
                  </Button>
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </TableSurface>
      )}
      {items.length === 0 ? (
        <Button type="button" variant="outline" size="lg" className="w-full" onClick={onAdd}>
          <Plus data-icon="inline-start" aria-hidden="true" />
          {t("orders.items.add")}
        </Button>
      ) : null}
    </div>
  );
}
