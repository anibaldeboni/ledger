import { formatBasisPoints, formatCents, type BasisPoints, type Cents } from "./money.ts";

// Parse para quantidades físicas (horas, watts, peso). Dinheiro usa os
// componentes CurrencyInput/PercentInput e o estado inteiro de money.ts.
export function parseNum(s: string): number | null {
  const t = s.trim().replace(",", ".");
  if (t === "" || isNaN(Number(t))) return null;
  return Number(t);
}

export function brl(cents: Cents, locale = "pt-BR"): string {
  return formatCents(cents, locale);
}

/** Percentual a partir de basis points (2500 → "25,00%"). */
export function pct(bp: BasisPoints, locale = "pt-BR"): string {
  return formatBasisPoints(bp, locale);
}

export function num(n: number, digits = 2): string {
  return n.toLocaleString("pt-BR", { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

// "2026-11-06T14:30:00Z" → "06/11/2026 14:30"
export function dt(iso: string, locale = "pt-BR"): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleString(locale, { dateStyle: "short", timeStyle: "short" });
}
