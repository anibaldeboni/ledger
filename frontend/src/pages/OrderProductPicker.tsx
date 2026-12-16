import { useTranslation } from "react-i18next";
import type { ProductSummary } from "../../bindings/ledger/internal/domain/models";
import { SearchCombobox } from "../components/search-combobox";
import { brl } from "../lib/format";

export function OrderProductPicker({
  id,
  label,
  disabled = false,
  invalid = false,
  productId,
  productName,
  products,
  locale,
  onSelect,
}: {
  id: string;
  label: string;
  disabled?: boolean;
  invalid?: boolean;
  productId: number;
  productName: string;
  products: ProductSummary[];
  locale: string;
  onSelect: (productId: number) => void;
}) {
  const { t } = useTranslation();
  return (
    <SearchCombobox
      id={id}
      label={label}
      disabled={disabled}
      invalid={invalid}
      selectedId={productId}
      selectedLabel={productName}
      options={products.map((product) => ({
        id: product.id,
        label: product.name,
        description: brl(product.finalPrice, locale),
      }))}
      placeholder={t("orders.items.productSearchPlaceholder")}
      emptyLabel={t("orders.items.noProductsFound")}
      onSelect={onSelect}
    />
  );
}
