import { prefKeys, prefStorage, readPref, writePref } from "./prefs.ts";
import type { ProductSort } from "./search.ts";

// Preferência de ordenação da listagem de produtos: sobrevive à reabertura;
// é por máquina e descartável.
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
