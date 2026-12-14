// Exact money/rate helpers. Values are integers: cents (1 BRL = 100) and
// basis points (1% = 100 bp). Formatting divides only to produce a string.
export type Cents = number;
export type BasisPoints = number;

export const CENTS_PER_BRL = 100;
export const BASIS_POINTS_PER_PERCENT = 100;
export const BASIS_POINTS_SCALE = 10000;

export function formatCents(cents: Cents, locale = "pt-BR"): string {
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency: "BRL",
    currencyDisplay: "narrowSymbol",
  }).format(cents / CENTS_PER_BRL);
}

export function formatBasisPoints(bp: BasisPoints, locale = "pt-BR"): string {
  return new Intl.NumberFormat(locale, {
    style: "percent",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(bp / BASIS_POINTS_SCALE);
}

/** Digits-only currency mask: "R$ 1.234,56" and "123456" both become 123456. */
export function parseCurrencyDigits(raw: string): Cents {
  const digits = raw.replace(/\D/g, "");
  if (!digits) return 0;
  const value = Number.parseInt(digits, 10);
  return Number.isSafeInteger(value) ? value : 0;
}

/** Parses a decimal percentage string into basis points without floating money. */
export function parseBasisPoints(raw: string): BasisPoints {
  const trimmed = raw.trim();
  if (!trimmed) return 0;
  const negative = trimmed.startsWith("-");
  const cleaned = trimmed.replace(/[^\d,.-]/g, "").replace(/\./g, "").replace(",", ".");
  if (!cleaned || cleaned === "." || cleaned === "-") return 0;
  const [integerPart, fractionPart = ""] = cleaned.replace(/^-/, "").split(".");
  const integer = Number.parseInt(integerPart || "0", 10);
  const fraction = `${fractionPart}00`.slice(0, 2);
  const bp = integer * BASIS_POINTS_PER_PERCENT + Number.parseInt(fraction, 10);
  return negative ? -bp : bp;
}

/** Formats basis points as an editable percentage without the percent sign. */
export function basisPointsInput(bp: BasisPoints): string {
  if (!Number.isFinite(bp) || bp === 0) return "";
  const sign = bp < 0 ? "-" : "";
  const abs = Math.abs(bp);
  const integer = Math.floor(abs / BASIS_POINTS_PER_PERCENT);
  const fraction = abs % BASIS_POINTS_PER_PERCENT;
  return `${sign}${integer},${String(fraction).padStart(2, "0")}`;
}

/** Formats cents as an editable currency mask without the currency symbol. */
export function centsInput(cents: Cents, locale = "pt-BR"): string {
  if (!Number.isFinite(cents) || cents === 0) return "";
  return new Intl.NumberFormat(locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(cents / CENTS_PER_BRL);
}

/** Formats cents as an editable decimal string (CSV/legacy text), not a mask. */
export function centsToDecimalString(cents: Cents): string {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents);
  return `${sign}${Math.floor(abs / CENTS_PER_BRL)}.${String(abs % CENTS_PER_BRL).padStart(2, "0")}`;
}

/** Decimal BRL value for charts or third-party APIs; never used for arithmetic. */
export function centsToNumber(cents: Cents): number {
  return cents / CENTS_PER_BRL;
}

/** Applies a basis-point rate to cents with half-up rounding. */
export function applyBasisPoints(amount: Cents, rate: BasisPoints): Cents {
  const scaled = amount * rate;
  return scaled >= 0
    ? Math.floor((scaled + BASIS_POINTS_SCALE / 2) / BASIS_POINTS_SCALE)
    : -Math.floor((-scaled + BASIS_POINTS_SCALE / 2) / BASIS_POINTS_SCALE);
}

/** Weighted material cost in cents; weight is grams, price is cents per kg. */
export function materialCostCents(pricePerKg: Cents, weightG: number): Cents {
  const milligrams = Math.round(weightG * 1000);
  if (milligrams <= 0 || pricePerKg <= 0) return 0;
  return Math.round((pricePerKg * milligrams) / 1_000_000);
}
