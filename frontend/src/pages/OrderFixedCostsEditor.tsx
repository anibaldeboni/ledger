import { useTranslation } from "react-i18next";
import { Plus, Trash2 } from "lucide-react";
import type { CostCategory, ProductSummary } from "../../bindings/ledger/internal/domain/models";
import { Checkbox } from "../components/ui/checkbox";
import { CurrencyInput } from "../components/currency-input";
import { IconButton } from "../components/icon-button";
import { Button } from "../components/ui/button";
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
import { matchingItemFixedCosts } from "../lib/orders";
import { fixedCostValue } from "../lib/product-fixed-cost";
import type { OrderItemForm } from "./OrderItemsEditor";

export type OrderFixedCostForm = {
  key: string;
  categoryId: number;
  value: Cents;
};

export function OrderFixedCostsEditor({
  categories,
  products,
  fixedCosts,
  items,
  locale,
  onChangeFixedCost,
  onAddFixedCost,
  onRemoveFixedCost,
  onToggleKept,
}: {
  categories: CostCategory[];
  products: ProductSummary[];
  fixedCosts: OrderFixedCostForm[];
  items: OrderItemForm[];
  locale: string;
  onChangeFixedCost: (key: string, patch: Partial<OrderFixedCostForm>) => void;
  onAddFixedCost: () => void;
  onRemoveFixedCost: (key: string) => void;
  onToggleKept: (itemKey: string, categoryId: number, kept: boolean) => void;
}) {
  const { t } = useTranslation();
  const productById = new Map(products.map((product) => [product.id, product]));
  const activeFixedCosts = fixedCosts.filter((fixedCost) => fixedCost.categoryId > 0);
  const itemAdjustments = items
    .map((item) => ({
      item,
      productName:
        item.productName || productById.get(item.productId)?.name || t("orders.items.product"),
      fixedCosts: matchingItemFixedCosts(
        productById.get(item.productId)?.fixedCosts,
        activeFixedCosts,
        categories,
        item.keptFixedCostCategoryIds,
      ),
    }))
    .filter((entry) => entry.fixedCosts.length > 0);

  return (
    <div className="flex flex-col gap-5">
      <p className="text-sm text-muted-foreground">{t("orders.fixedCosts.hint")}</p>

      {fixedCosts.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("orders.fixedCosts.empty")}</p>
      ) : (
        <TableSurface className="overflow-hidden">
          <Table className="w-full table-fixed">
            <TableHeader>
              <TableRow>
                <TableHead>{t("orders.fixedCosts.category")}</TableHead>
                <TableHead className="w-32 whitespace-normal leading-tight">
                  {t("orders.fixedCosts.value")}
                </TableHead>
                <TableHead className="w-16" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {fixedCosts.map((fixedCost, index) => (
                <TableRow key={fixedCost.key}>
                  <TableCell className="whitespace-normal">
                    <NativeSelect
                      id={`order-fixed-cost-category-${index}`}
                      aria-label={`${t("orders.fixedCosts.category")} ${index + 1}`}
                      value={fixedCost.categoryId}
                      onChange={(event) => {
                        const categoryId = Number(event.target.value);
                        onChangeFixedCost(fixedCost.key, {
                          categoryId,
                          value: fixedCostValue(categoryId, categories, fixedCost.value),
                        });
                      }}
                    >
                      <option value={0}>{t("orders.fixedCosts.chooseCategory")}</option>
                      {categories.map((category) => (
                        <option key={category.id} value={category.id}>
                          {category.name}
                        </option>
                      ))}
                    </NativeSelect>
                  </TableCell>
                  <TableCell>
                    <CurrencyInput
                      id={`order-fixed-cost-value-${index}`}
                      aria-label={`${t("orders.fixedCosts.value")} ${index + 1}`}
                      value={fixedCost.value}
                      onValueChange={(value) =>
                        onChangeFixedCost(fixedCost.key, { value })
                      }
                    />
                  </TableCell>
                  <TableCell>
                    <div className="flex justify-end">
                      <IconButton
                        type="button"
                        variant="destructive"
                        size="icon-lg"
                        label={t("orders.fixedCosts.remove", { index: index + 1 })}
                        onClick={() => onRemoveFixedCost(fixedCost.key)}
                      >
                        <Trash2 aria-hidden="true" />
                      </IconButton>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={3} className="p-3">
                  <Button
                    type="button"
                    variant="outline"
                    size="lg"
                    className="w-full"
                    onClick={onAddFixedCost}
                  >
                    <Plus data-icon="inline-start" aria-hidden="true" />
                    {t("orders.fixedCosts.add")}
                  </Button>
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </TableSurface>
      )}

      {fixedCosts.length === 0 ? (
        <Button
          type="button"
          variant="outline"
          size="lg"
          className="w-full"
          onClick={onAddFixedCost}
        >
          <Plus data-icon="inline-start" aria-hidden="true" />
          {t("orders.fixedCosts.add")}
        </Button>
      ) : null}

      {activeFixedCosts.length > 0 ? (
        <div className="flex flex-col gap-3 border-t border-border pt-4">
          <div>
            <p className="text-sm font-medium">{t("orders.fixedCosts.itemAdjustments")}</p>
            <p className="text-sm text-muted-foreground">
              {t("orders.fixedCosts.itemAdjustmentsHint")}
            </p>
          </div>
          {items.length === 0 || itemAdjustments.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {t("orders.fixedCosts.noMatchingItems")}
            </p>
          ) : (
            <div className="flex flex-col gap-3">
              {itemAdjustments.map(({ item, productName, fixedCosts: matches }) => (
                <div
                  key={item.key}
                  className="flex flex-col gap-2 rounded-lg border border-border p-3"
                >
                  <p className="text-sm font-medium">{productName}</p>
                  {matches.map((fixedCost) => {
                    const checkboxId = `order-item-keep-${item.key}-${fixedCost.categoryId}`;
                    return (
                      <div
                        key={fixedCost.categoryId}
                        className="flex flex-wrap items-center justify-between gap-2"
                      >
                        <div className="flex items-center gap-2">
                          <Checkbox
                            id={checkboxId}
                            checked={fixedCost.kept}
                            onCheckedChange={(checked) =>
                              onToggleKept(item.key, fixedCost.categoryId, checked === true)
                            }
                          />
                          <label htmlFor={checkboxId} className="text-sm">
                            {t("orders.fixedCosts.keepInItemPrice")} · {fixedCost.categoryName}
                          </label>
                        </div>
                        <span className="text-xs tabular-nums text-muted-foreground">
                          {fixedCost.kept
                            ? brl(fixedCost.value, locale)
                            : t("orders.fixedCosts.deductedSummary", {
                                value: brl(fixedCost.value, locale),
                              })}
                        </span>
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}
