export function filterByName<T>(items: T[], term: string, getName: (item: T) => string): T[] {
  const needle = normalize(term.trim());
  if (needle.length < 3) return items;
  return items.filter((item) => normalize(getName(item)).includes(needle));
}

export function filterProductsByName<T extends { name: string }>(products: T[], term: string): T[] {
  return filterByName(products, term, (product) => product.name);
}

export function filterSearchOptions<T>(
  items: T[],
  term: string,
  getName: (item: T) => string,
): T[] {
  const needle = normalize(term.trim());
  if (!needle) return items;
  return items.filter((item) => normalize(getName(item)).includes(needle));
}

export type ProductSort = { key: "name" | "updated"; dir: "asc" | "desc" };

const collator = new Intl.Collator("pt-BR", { sensitivity: "base" });

// Ordena sem alterar a lista original; nome segue o alfabeto pt-BR.
export function sortProducts<T extends { name: string; updatedAt: string }>(products: T[], sort: ProductSort): T[] {
  const dir = sort.dir === "asc" ? 1 : -1;
  return [...products].sort((a, b) =>
    sort.key === "name"
      ? dir * collator.compare(a.name, b.name)
      : dir * (Date.parse(a.updatedAt) - Date.parse(b.updatedAt)),
  );
}

function normalize(s: string): string {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}
