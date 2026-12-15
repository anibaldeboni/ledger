import { prefKeys, prefStorage, readPref, writePref } from "./prefs.ts";
import type { ProductSort } from "./search.ts";

// Preferências da listagem de produtos: tamanho da página e ordenação
// sobrevivem à reabertura; ambas são por máquina e descartáveis.
export const productPageSizes = [10, 25, 50, 100] as const;

export type ProductPageSize = (typeof productPageSizes)[number];

export const productPageSizeStorageKey = prefKeys.productPageSize;

export const defaultProductPageSize: ProductPageSize = 25;

export function parseProductPageSize(
  value: string | null | undefined,
): ProductPageSize {
  const size = Number(value);
  return productPageSizes.includes(size as ProductPageSize)
    ? (size as ProductPageSize)
    : defaultProductPageSize;
}

export function readProductPageSize(
  storage: Pick<Storage, "getItem"> | null = prefStorage(),
): ProductPageSize {
  return readPref(
    storage,
    productPageSizeStorageKey,
    parseProductPageSize,
    defaultProductPageSize,
  );
}

export function saveProductPageSize(
  size: ProductPageSize,
  storage: Pick<Storage, "setItem"> | null = prefStorage(),
): void {
  writePref(storage, productPageSizeStorageKey, String(size));
}

export const productSortStorageKey = prefKeys.productSort;

export const defaultProductSort: ProductSort = { key: "updated", dir: "desc" };

export function parseProductSort(value: string | null | undefined): ProductSort {
  const [key, dir] = (value ?? "").split(":");
  if (
    (key !== "name" && key !== "updated") ||
    (dir !== "asc" && dir !== "desc")
  ) {
    return { ...defaultProductSort };
  }
  return { key, dir };
}

export function readProductSort(
  storage: Pick<Storage, "getItem"> | null = prefStorage(),
): ProductSort {
  return readPref(storage, productSortStorageKey, parseProductSort, {
    ...defaultProductSort,
  });
}

export function saveProductSort(
  sort: ProductSort,
  storage: Pick<Storage, "setItem"> | null = prefStorage(),
): void {
  writePref(storage, productSortStorageKey, `${sort.key}:${sort.dir}`);
}

/** Faixa visível; clampa a página pedida para a última existente. */
export function productRange(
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

export function sliceProductPage<T>(
  items: T[],
  page: number,
  pageSize: number,
): T[] {
  const { page: current } = productRange(page, pageSize, items.length);
  return items.slice((current - 1) * pageSize, current * pageSize);
}
