import { useTranslation } from "react-i18next";
import { Plus, Trash2 } from "lucide-react";
import type {
  CostCategory,
  OrderFixedCost,
  ProductSummary,
} from "../../bindings/ledger/internal/domain/models";
import { CurrencyInput } from "../components/currency-input";
import { IconButton } from "../components/icon-button";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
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
import {
  effectiveItemUnitPrice,
  fixedCostDeduction,
  itemsSubtotal,
  matchingItemFixedCosts,
  parseQuantity,
} from "../lib/orders";
import { OrderProductPicker } from "./OrderProductPicker";

export type OrderItemForm = {
  key: string;
  productId: number;
  productName: string;
  quantity: string;
  baseUnitPrice: Cents;
  keptFixedCostCategoryIds: number[];
};

export function OrderItemsEditor({
  products,
  categories,
  fixedCosts,
  items,
  locale,
  onChange,
  onAdd,
  onRemove,
}: {
  products: ProductSummary[];
  categories: CostCategory[];
  fixedCosts: Array<Pick<OrderFixedCost, "categoryId">>;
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
      baseUnitPrice: product ? product.finalPrice : 0,
      keptFixedCostCategoryIds: [],
    });
  }

  return (
    <div className="flex flex-col gap-3">
      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("orders.items.empty")}</p>
      ) : (
        <TableSurface className="overflow-hidden">
          <Table className="w-full table-fixed">
            <TableHeader>
              <TableRow>
                <TableHead>{t("orders.items.product")}</TableHead>
                <TableHead className="w-20 whitespace-normal leading-tight">
                  {t("orders.items.quantity")}
                </TableHead>
                <TableHead className="w-32 whitespace-normal leading-tight">
                  {t("orders.items.unitPrice")}
                </TableHead>
                <TableHead className="w-28 whitespace-normal text-right leading-tight">
                  {t("orders.items.subtotal")}
                </TableHead>
                <TableHead className="w-16" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((item, index) => {
                const quantity = parseQuantity(item.quantity);
                const product = productById.get(item.productId);
                const itemFixedCosts = matchingItemFixedCosts(
                  product?.fixedCosts,
                  fixedCosts,
                  categories,
                  item.keptFixedCostCategoryIds,
                );
                const unitPrice = effectiveItemUnitPrice(item.baseUnitPrice, itemFixedCosts);
                const lineTotal = itemsSubtotal([{ unitPrice, quantity }]);
                return (
                  <TableRow key={item.key}>
                    <TableCell className="whitespace-normal">
                      <OrderProductPicker
                        id={`order-item-product-${index}`}
                        label={`${t("orders.items.product")} ${index + 1}`}
                        productId={item.productId}
                        productName={item.productName}
                        products={products}
                        locale={locale}
                        invalid={item.productId === 0}
                        onSelect={(productId) => selectProduct(item, productId)}
                      />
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
                        value={unitPrice}
                        onValueChange={(value) =>
                          onChange(item.key, {
                            baseUnitPrice: value + fixedCostDeduction(itemFixedCosts),
                          })
                        }
                      />
                    </TableCell>
                    <TableCell className="whitespace-normal text-right tabular-nums">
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
