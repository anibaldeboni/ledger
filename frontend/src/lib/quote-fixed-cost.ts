import type { CostCategory } from "../../bindings/ledger/internal/domain/models";
import type { Cents } from "./money";

// Valor da linha após trocar a categoria: o padrão da categoria escolhida;
// sem categoria, mantém o valor digitado.
export function fixedCostValue(
  categoryId: number,
  categories: CostCategory[],
  currentValue: Cents,
): Cents {
  const category = categories.find((c) => c.id === categoryId);
  return category ? category.defaultValue : currentValue;
}
