import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { useTranslation } from "react-i18next";
import { ChevronDown } from "lucide-react";
import type { ProductSummary } from "../../bindings/ledger/internal/domain/models";
import { Input } from "../components/ui/input";
import { Popover, PopoverAnchor, PopoverContent } from "../components/ui/popover";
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
  // null means the input shows the selected product name and the list is unfiltered.
  const [query, setQuery] = useState<string | null>(null);
  const [activeIndex, setActiveIndex] = useState(-1);
  const blurTimer = useRef<number | null>(null);
  const listId = `${id}-results`;

  useEffect(() => {
    return () => {
      if (blurTimer.current !== null) window.clearTimeout(blurTimer.current);
    };
  }, []);

  const results = filterOrderProducts(products, query ?? "");
  const inputValue = query ?? productName;

  function close() {
    setOpen(false);
    setQuery(null);
    setActiveIndex(-1);
  }

  function choose(product: ProductSummary) {
    onSelect(product.id);
    close();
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
      setOpen(true);
      setActiveIndex((current) =>
        results.length === 0
          ? -1
          : (current - 1 + results.length) % results.length,
      );
    } else if (event.key === "Enter" && open && activeIndex >= 0 && results[activeIndex]) {
      event.preventDefault();
      choose(results[activeIndex]);
    } else if (event.key === "Escape") {
      close();
    }
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (!next) close();
      }}
    >
      <PopoverAnchor className="relative">
        <Input
          id={id}
          name={id}
          type="text"
          autoComplete="off"
          className="pr-9"
          disabled={disabled}
          aria-label={label}
          aria-invalid={invalid || undefined}
          role="combobox"
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={
            open && activeIndex >= 0 && results[activeIndex]
              ? `${id}-option-${results[activeIndex].id}`
              : undefined
          }
          value={inputValue}
          placeholder={t("orders.items.productSearchPlaceholder")}
          onFocus={(event) => {
            setOpen(true);
            setQuery(null);
            event.currentTarget.select();
          }}
          onClick={() => setOpen(true)}
          onBlur={() => {
            blurTimer.current = window.setTimeout(() => {
              close();
            }, 150);
          }}
          onKeyDown={onInputKeyDown}
          onChange={(event) => {
            setQuery(event.target.value);
            setOpen(true);
            setActiveIndex(0);
          }}
        />
        <ChevronDown
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground"
        />
      </PopoverAnchor>
      {open ? (
        <PopoverContent
          align="start"
          sideOffset={4}
          className="w-80 max-w-[calc(100vw-2rem)] p-1"
          onOpenAutoFocus={(event) => event.preventDefault()}
          onMouseDown={(event) => event.preventDefault()}
        >
          <div
            id={listId}
            role="listbox"
            aria-label={label}
            className="max-h-72 overflow-y-auto"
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
        </PopoverContent>
      ) : null}
    </Popover>
  );
}
