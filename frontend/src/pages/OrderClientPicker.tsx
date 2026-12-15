import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { useTranslation } from "react-i18next";
import type {
  Client,
  ClientAddress,
} from "../../bindings/ledger/internal/domain/models";
import { Button } from "../components/ui/button";
import {
  Field,
  FieldDescription,
  FieldLabel,
} from "../components/ui/field";
import { Input } from "../components/ui/input";
import { formatDocument, formatPhone } from "../lib/clients";

type ClientSnapshot = {
  name: string;
  document: string;
  phone: string;
  address?: ClientAddress | null;
};

export function OrderClientPicker({
  mode,
  onModeChange,
  disabled,
  clientId,
  clientQuery,
  onQueryChange,
  onClearClient,
  onSelectClient,
  selectedClient,
  snapshot,
  quickName,
  onQuickNameChange,
  onNewClient,
  onEditClient,
  searchClients,
}: {
  mode: "registered" | "quick";
  onModeChange: (mode: "registered" | "quick") => void;
  disabled: boolean;
  clientId: number;
  clientQuery: string;
  onQueryChange: (value: string) => void;
  onClearClient: () => void;
  onSelectClient: (client: Client) => void;
  selectedClient: Client | null;
  snapshot?: ClientSnapshot | null;
  quickName: string;
  onQuickNameChange: (value: string) => void;
  onNewClient: () => void;
  onEditClient: () => void;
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
    if (!open || mode !== "registered" || disabled) return;
    let cancelled = false;
    setLoading(true);
    const timer = setTimeout(() => {
      void (async () => {
        try {
          const found = await searchClients(clientQuery);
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
  }, [open, mode, disabled, clientQuery, searchClients]);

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

  const displayName = selectedClient?.name ?? snapshot?.name ?? clientQuery;
  const document = selectedClient?.document ?? snapshot?.document ?? "";
  const phone = selectedClient?.phone ?? snapshot?.phone ?? "";

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-2" role="group" aria-label={t("orders.client.modeLabel")}>
        <Button
          type="button"
          size="lg"
          variant={mode === "registered" ? "default" : "outline"}
          aria-pressed={mode === "registered"}
          disabled={disabled}
          onClick={() => onModeChange("registered")}
        >
          {t("orders.client.modeRegistered")}
        </Button>
        <Button
          type="button"
          size="lg"
          variant={mode === "quick" ? "default" : "outline"}
          aria-pressed={mode === "quick"}
          disabled={disabled}
          onClick={() => onModeChange("quick")}
        >
          {t("orders.client.modeQuick")}
        </Button>
      </div>

      {mode === "quick" ? (
        <Field>
          <FieldLabel htmlFor="order-quick-client-name">
            {t("orders.client.quickNameLabel")}
          </FieldLabel>
          <Input
            id="order-quick-client-name"
            name="order-quick-client-name"
            autoComplete="off"
            disabled={disabled}
            value={quickName}
            placeholder={t("orders.client.quickNamePlaceholder")}
            onChange={(event) => onQuickNameChange(event.target.value)}
          />
          <FieldDescription>{t("orders.client.quickHint")}</FieldDescription>
        </Field>
      ) : clientId > 0 ? (
        <div className="flex flex-col gap-3 rounded-lg bg-muted/30 p-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="font-medium">{displayName}</p>
            <p className="text-sm tabular-nums text-muted-foreground">
              {[formatDocument(document), formatPhone(phone)].filter(Boolean).join(" · ") || "—"}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              size="lg"
              disabled={disabled}
              onClick={onEditClient}
            >
              {t("orders.client.editClient")}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="lg"
              disabled={disabled}
              onClick={onClearClient}
            >
              {t("orders.client.changeClient")}
            </Button>
          </div>
        </div>
      ) : (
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
              value={clientQuery}
              placeholder={t("orders.client.searchPlaceholder")}
              onFocus={() => setOpen(true)}
              onBlur={() => {
                blurTimer.current = window.setTimeout(() => setOpen(false), 150);
              }}
              onKeyDown={onInputKeyDown}
              onChange={(event) => {
                onQueryChange(event.target.value);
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
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="lg"
              disabled={disabled}
              onClick={onNewClient}
            >
              {t("orders.client.newClient")}
            </Button>
          </div>
          <FieldDescription>{t("orders.client.searchHint")}</FieldDescription>
        </Field>
      )}
    </div>
  );
}
