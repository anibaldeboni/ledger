// Valor do input de preço: duas casas, vazio quando não há preço calculado.
export function priceInput(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return "";
  return String(Math.round(value * 100) / 100);
}
