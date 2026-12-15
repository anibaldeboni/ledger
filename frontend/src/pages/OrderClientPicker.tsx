import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { useTranslation } from "react-i18next";
import type { Client } from "../../bindings/ledger/internal/domain/models";
import { Field, FieldDescription, FieldLabel } from "../components/ui/field";
import { Input } from "../components/ui/input";
import { formatDocument, formatPhone } from "../lib/clients";

export function OrderClientPicker({
  disabled,
  clientName,
  onNameChange,
  onSelectClient,
  searchClients,
}: {
  disabled: boolean;
  clientName: string;
  onNameChange: (value: string) => void;
  onSelectClient: (client: Client) => void;
  searchClients: (query: string) => Promise<Client[]>;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [results, setResults] = useState<Client[]>([]);
  const [loading, setLoading] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const blurTimer = useRef<number | null>(null);
  const listId = "order-client-results";

  useEffect(() => {
    if (!open || disabled) return;
    let cancelled = false;
    setLoading(true);
    const timer = setTimeout(() => {
      void (async () => {
        try {
          const found = await searchClients(clientName);
          if (!cancelled) {
            setResults(found);
            setActiveIndex(found.length > 0 ? 0 : -1);
          }
        } catch {
          if (!cancelled) {
            setResults([]);
            setActiveIndex(-1);
          }
        } finally {
          if (!cancelled) setLoading(false);
        }
      })();
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [open, disabled, clientName, searchClients]);

  useEffect(() => {
    return () => {
      if (blurTimer.current !== null) window.clearTimeout(blurTimer.current);
    };
  }, []);

  function choose(client: Client) {
    onSelectClient(client);
    setOpen(false);
    setResults([]);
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
    }
  }

  return (
    <Field>
      <FieldLabel htmlFor="order-client-search">{t("orders.client.searchLabel")}</FieldLabel>
      <div className="relative">
        <Input
          id="order-client-search"
          name="order-client-search"
          type="search"
          autoComplete="off"
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={
            open && activeIndex >= 0 && results[activeIndex]
              ? `order-client-option-${results[activeIndex].id}`
              : undefined
          }
          disabled={disabled}
          value={clientName}
          placeholder={t("orders.client.searchPlaceholder")}
          onFocus={() => setOpen(true)}
          onBlur={() => {
            blurTimer.current = window.setTimeout(() => setOpen(false), 150);
          }}
          onKeyDown={onInputKeyDown}
          onChange={(event) => {
            onNameChange(event.target.value);
            setOpen(true);
          }}
        />
        {open ? (
          <div
            id={listId}
            role="listbox"
            aria-label={t("orders.client.searchLabel")}
            className="absolute z-20 mt-1 max-h-72 w-full overflow-y-auto rounded-lg border border-border bg-popover p-1 text-popover-foreground shadow-md"
            onMouseDown={(event) => event.preventDefault()}
          >
            {loading ? (
              <p className="px-2 py-1.5 text-sm text-muted-foreground">
                {t("orders.client.searching")}
              </p>
            ) : results.length === 0 ? (
              <p className="px-2 py-1.5 text-sm text-muted-foreground">
                {t("orders.client.noResults")}
              </p>
            ) : (
              results.map((client, index) => (
                <button
                  key={client.id}
                  id={`order-client-option-${client.id}`}
                  type="button"
                  role="option"
                  aria-selected={index === activeIndex}
                  className={`flex min-h-11 w-full flex-col items-start rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent focus-visible:bg-accent focus-visible:outline-none ${
                    index === activeIndex ? "bg-accent" : ""
                  }`}
                  onMouseEnter={() => setActiveIndex(index)}
                  onClick={() => choose(client)}
                >
                  <span className="font-medium">{client.name}</span>
                  <span className="text-xs tabular-nums text-muted-foreground">
                    {[formatDocument(client.document), formatPhone(client.phone)]
                      .filter(Boolean)
                      .join(" · ") || "—"}
                  </span>
                </button>
              ))
            )}
          </div>
        ) : null}
      </div>
      <FieldDescription>{t("orders.client.searchHint")}</FieldDescription>
    </Field>
  );
}
