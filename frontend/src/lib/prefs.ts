// Preferências de UI ficam no localStorage: por máquina, descartáveis e lidas
// antes do primeiro render. Dados de domínio pertencem ao banco (ADR 0004).
export const prefKeys = {
  theme: "ledger-theme",
  language: "ledger-language",
  productSort: "ledger-products-sort",
  productionOrderSort: "ledger-production-order-sort",
  productsTablePageSize: "ledger-products-table-page-size",
  clientsTablePageSize: "ledger-clients-table-page-size",
  ordersTablePageSize: "ledger-orders-table-page-size",
} as const;

// Ponto único de resolução do storage: até o getter de window.localStorage pode
// lançar, e essa falha não deve chegar às páginas.
export function prefStorage(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function readPref<T>(
  storage: Pick<Storage, "getItem"> | null,
  key: string,
  parse: (raw: string | null) => T,
  fallback: T,
): T {
  if (!storage) return fallback;
  try {
    return parse(storage.getItem(key));
  } catch {
    return fallback;
  }
}

export function writePref(
  storage: Pick<Storage, "setItem"> | null,
  key: string,
  value: string,
): void {
  if (!storage) return;
  try {
    storage.setItem(key, value);
  } catch {
    // Keep the session's selection when storage is unavailable.
  }
}
