import { prefKeys, prefStorage, readPref, writePref } from "./prefs.ts";
import type { QuoteSort } from "./search.ts";

// Preferências da listagem de orçamentos: tamanho da página e ordenação
// sobrevivem à reabertura; ambas são por máquina e descartáveis.
export const quotePageSizes = [10, 25, 50, 100] as const;

export type QuotePageSize = (typeof quotePageSizes)[number];

export const quotePageSizeStorageKey = prefKeys.quotePageSize;

export const defaultQuotePageSize: QuotePageSize = 25;

export function parseQuotePageSize(
  value: string | null | undefined,
): QuotePageSize {
  const size = Number(value);
  return quotePageSizes.includes(size as QuotePageSize)
    ? (size as QuotePageSize)
    : defaultQuotePageSize;
}

export function readQuotePageSize(
  storage: Pick<Storage, "getItem"> | null = prefStorage(),
): QuotePageSize {
  return readPref(
    storage,
    quotePageSizeStorageKey,
    parseQuotePageSize,
    defaultQuotePageSize,
  );
}

export function saveQuotePageSize(
  size: QuotePageSize,
  storage: Pick<Storage, "setItem"> | null = prefStorage(),
): void {
  writePref(storage, quotePageSizeStorageKey, String(size));
}

export const quoteSortStorageKey = prefKeys.quoteSort;

export const defaultQuoteSort: QuoteSort = { key: "updated", dir: "desc" };

export function parseQuoteSort(value: string | null | undefined): QuoteSort {
  const [key, dir] = (value ?? "").split(":");
  if (
    (key !== "name" && key !== "updated") ||
    (dir !== "asc" && dir !== "desc")
  ) {
    return { ...defaultQuoteSort };
  }
  return { key, dir };
}

export function readQuoteSort(
  storage: Pick<Storage, "getItem"> | null = prefStorage(),
): QuoteSort {
  return readPref(storage, quoteSortStorageKey, parseQuoteSort, {
    ...defaultQuoteSort,
  });
}

export function saveQuoteSort(
  sort: QuoteSort,
  storage: Pick<Storage, "setItem"> | null = prefStorage(),
): void {
  writePref(storage, quoteSortStorageKey, `${sort.key}:${sort.dir}`);
}

/** Faixa visível; clampa a página pedida para a última existente. */
export function quoteRange(
  page: number,
  pageSize: number,
  total: number,
): { page: number; pages: number; start: number; end: number } {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const current = Math.min(Math.max(1, Math.trunc(page) || 1), pages);
  return {
    page: current,
    pages,
    start: total === 0 ? 0 : (current - 1) * pageSize + 1,
    end: Math.min(current * pageSize, total),
  };
}

export function sliceQuotePage<T>(
  items: T[],
  page: number,
  pageSize: number,
): T[] {
  const { page: current } = quoteRange(page, pageSize, items.length);
  return items.slice((current - 1) * pageSize, current * pageSize);
}
