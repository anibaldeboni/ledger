export function marginPercentFromPrice(
  totalCost: number,
  salePrice: number,
): number | null {
  if (
    !Number.isFinite(totalCost) ||
    !Number.isFinite(salePrice) ||
    salePrice <= 0
  ) {
    return null;
  }
  return ((salePrice - totalCost) / salePrice) * 100;
}

// Valor do input de preço: duas casas, vazio quando não há preço calculado.
export function priceInput(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return "";
  return String(Math.round(value * 100) / 100);
}
