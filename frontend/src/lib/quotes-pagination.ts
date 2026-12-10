// Paginação client-side da listagem de orçamentos: o tamanho da página é a
// única preferência persistida, para a próxima abertura manter a escolha.
export const quotePageSizes = [10, 25, 50, 100] as const;

export type QuotePageSize = (typeof quotePageSizes)[number];

export const quotePageSizeStorageKey = "ledger-quotes-page-size";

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
  storage: Pick<Storage, "getItem">,
): QuotePageSize {
  try {
    return parseQuotePageSize(storage.getItem(quotePageSizeStorageKey));
  } catch {
    return defaultQuotePageSize;
  }
}

export function saveQuotePageSize(
  storage: Pick<Storage, "setItem">,
  size: QuotePageSize,
): void {
  try {
    storage.setItem(quotePageSizeStorageKey, String(size));
  } catch {
    // Keep the session's selection when storage is unavailable.
  }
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
