import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { useTranslation } from "react-i18next";
import type { ProductSummary } from "../../bindings/ledger/internal/domain/models";
import { Input } from "../components/ui/input";
import { brl } from "../lib/format";
import { filterOrderProducts } from "../lib/orders";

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
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState(productName);
  const [activeIndex, setActiveIndex] = useState(-1);
  const blurTimer = useRef<number | null>(null);
  const listId = `${id}-results`;

  useEffect(() => {
    if (!open) setSearch(productName);
  }, [productName, open]);

  useEffect(() => {
    return () => {
      if (blurTimer.current !== null) window.clearTimeout(blurTimer.current);
    };
  }, []);

  const results = filterOrderProducts(products, search);

  function choose(product: ProductSummary) {
    onSelect(product.id);
    setSearch(product.name);
    setOpen(false);
    setActiveIndex(-1);
  }

  function onInputKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setOpen(true);
      setActiveIndex((current) =>
        results.length === 0 ? -1 : (current + 1) % results.length,
      );
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((current) =>
        results.length === 0
          ? -1
          : (current - 1 + results.length) % results.length,
      );
    } else if (event.key === "Enter" && open && activeIndex >= 0 && results[activeIndex]) {
      event.preventDefault();
      choose(results[activeIndex]);
    } else if (event.key === "Escape") {
      setOpen(false);
      setSearch(productName);
      setActiveIndex(-1);
    }
  }

  return (
    <div className="relative">
      <Input
        id={id}
        name={id}
        type="search"
        autoComplete="off"
        disabled={disabled}
        aria-label={label}
        aria-invalid={invalid || undefined}
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={
          open && activeIndex >= 0 && results[activeIndex]
            ? `${id}-option-${results[activeIndex].id}`
            : undefined
        }
        value={search}
        placeholder={t("orders.items.productSearchPlaceholder")}
        onFocus={(event) => {
          setOpen(true);
          event.currentTarget.select();
        }}
        onBlur={() => {
          blurTimer.current = window.setTimeout(() => {
            setOpen(false);
            setSearch(productName);
          }, 150);
        }}
        onKeyDown={onInputKeyDown}
        onChange={(event) => {
          const value = event.target.value;
          setSearch(value);
          setOpen(true);
          setActiveIndex(0);
        }}
      />
      {open ? (
        <div
          id={listId}
          role="listbox"
          aria-label={label}
          className="absolute z-20 mt-1 max-h-72 w-full overflow-y-auto rounded-lg border border-border bg-popover p-1 text-popover-foreground shadow-md"
          onMouseDown={(event) => event.preventDefault()}
        >
          {results.length === 0 ? (
            <p className="px-2 py-1.5 text-sm text-muted-foreground">
              {t("orders.items.noProductsFound")}
            </p>
          ) : (
            results.map((product, index) => (
              <button
                key={product.id}
                id={`${id}-option-${product.id}`}
                type="button"
                role="option"
                aria-selected={product.id === productId || index === activeIndex}
                className={`flex min-h-11 w-full flex-col items-start rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent focus-visible:bg-accent focus-visible:outline-none ${
                  index === activeIndex ? "bg-accent" : ""
                }`}
                onMouseEnter={() => setActiveIndex(index)}
                onClick={() => choose(product)}
              >
                <span className="font-medium">{product.name}</span>
                <span className="text-xs tabular-nums text-muted-foreground">
                  {brl(product.finalPrice, locale)}
                </span>
              </button>
            ))
          )}
        </div>
      ) : null}
    </div>
  );
}
