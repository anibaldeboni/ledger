import { prefStorage, readPref, writePref } from "./prefs.ts";

export const fallbackRowsPerPage = 25;

export const tablePageSizes = [10, 25, 50, 100] as const;

export type TablePageSize = "auto" | (typeof tablePageSizes)[number];

export const defaultTablePageSize: TablePageSize = "auto";

export function parseTablePageSize(
  value: string | null | undefined,
): TablePageSize {
  if (value === "auto") return "auto";
  const size = Number(value);
  return tablePageSizes.includes(size as (typeof tablePageSizes)[number])
    ? (size as (typeof tablePageSizes)[number])
    : defaultTablePageSize;
}

export function readTablePageSize(
  storageKey: string,
  storage: Pick<Storage, "getItem"> | null = prefStorage(),
): TablePageSize {
  return readPref(storage, storageKey, parseTablePageSize, defaultTablePageSize);
}

export function saveTablePageSize(
  storageKey: string,
  size: TablePageSize,
  storage: Pick<Storage, "setItem"> | null = prefStorage(),
): void {
  writePref(storage, storageKey, String(size));
}

/** Quantas linhas cabem na altura visível, descontando o cabeçalho. */
export function rowsPerPageForHeight(
  viewportHeight: number,
  headerHeight: number,
  rowHeight: number,
): number {
  if (!(viewportHeight > 0) || !(headerHeight >= 0) || !(rowHeight > 0)) {
    return fallbackRowsPerPage;
  }
  return Math.max(1, Math.floor((viewportHeight - headerHeight) / rowHeight));
}

/** Faixa visível; clampa a página pedida para a última existente. */
export function pageRange(
  page: number,
  pageSize: number,
  total: number,
): { page: number; pages: number; start: number; end: number } {
  const size = Math.max(1, Math.trunc(pageSize) || 1);
  const pages = Math.max(1, Math.ceil(total / size));
  const current = Math.min(Math.max(1, Math.trunc(page) || 1), pages);
  return {
    page: current,
    pages,
    start: total === 0 ? 0 : (current - 1) * size + 1,
    end: Math.min(current * size, total),
  };
}

export function slicePage<T>(
  items: T[],
  page: number,
  pageSize: number,
): T[] {
  const size = Math.max(1, Math.trunc(pageSize) || 1);
  const { page: current } = pageRange(page, size, items.length);
  return items.slice((current - 1) * size, current * size);
}
