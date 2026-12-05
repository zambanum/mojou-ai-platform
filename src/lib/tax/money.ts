/** Currency-aware rounding helpers. */

const MINOR_UNIT_OVERRIDES: Record<string, number> = {
  // Currencies whose invoices are issued without decimals in practice.
  IDR: 0,
  VND: 0,
  KRW: 0,
  JPY: 0,
  CLP: 0,
  PYG: 0,
  UGX: 0,
  RWF: 0,
  XOF: 0,
  XAF: 0,
  ISK: 0,
  BIF: 0,
  GNF: 0,
  DJF: 0,
  // Three-decimal currencies.
  BHD: 3,
  KWD: 3,
  OMR: 3,
  JOD: 3,
  TND: 3,
  IQD: 3,
  LYD: 3,
};

const cache = new Map<string, number>();

/** Number of decimals used for amounts in `currency`. */
export function minorUnits(currency: string): number {
  const c = (currency || "").toUpperCase();
  if (c in MINOR_UNIT_OVERRIDES) return MINOR_UNIT_OVERRIDES[c];
  const hit = cache.get(c);
  if (hit !== undefined) return hit;
  let digits = 2;
  try {
    digits = new Intl.NumberFormat("en", { style: "currency", currency: c }).resolvedOptions().maximumFractionDigits ?? 2;
  } catch {
    digits = 2;
  }
  cache.set(c, digits);
  return digits;
}

/** Commercial rounding (half away from zero), as required by most tax authorities. */
export function roundMoney(value: number, currency: string): number {
  return roundTo(value, minorUnits(currency));
}

export function roundTo(value: number, decimals: number): number {
  const f = 10 ** decimals;
  const sign = value < 0 ? -1 : 1;
  // Scale through a string-free epsilon correction to avoid 1.005 -> 1.00 issues.
  const scaled = Math.abs(value) * f;
  const rounded = Math.round(scaled + 1e-9 * Math.max(1, scaled));
  return (sign * rounded) / f || 0;
}

/** Fixed-decimal string for XML/JSON payloads. */
export function formatAmount(value: number, currency: string): string {
  return roundMoney(value, currency).toFixed(minorUnits(currency));
}
