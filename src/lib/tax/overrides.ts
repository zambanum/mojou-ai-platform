/**
 * Runtime rate overrides.
 *
 * Rates in `jurisdictions.ts` are the shipped defaults. Platform admins (or an
 * org, for its own invoices) can correct a rate without a deploy by inserting
 * a row in `tax_rate_overrides`. The most specific matching row wins:
 * org > platform, region > country, category > band > any.
 */
import type { RateBand, SupplyCategory } from "./types";

export interface RateOverride {
  /** null/undefined = platform-wide. */
  orgId?: string | null;
  country: string;
  region?: string | null;
  band?: RateBand | null;
  category?: SupplyCategory | null;
  /** Percent. For US states this is the full combined (state + local) rate. */
  rate: number;
  validFrom?: string | null;
  validTo?: string | null;
  reason?: string | null;
}

function score(o: RateOverride): number {
  return (o.orgId ? 8 : 0) + (o.region ? 4 : 0) + (o.category ? 2 : 0) + (o.band ? 1 : 0);
}

export function findOverride(
  overrides: RateOverride[] | undefined,
  q: { orgId?: string; country: string; region?: string; band: RateBand; category: SupplyCategory; date: string },
): RateOverride | undefined {
  if (!overrides?.length) return undefined;
  const day = q.date.slice(0, 10);
  const matches = overrides.filter(
    (o) =>
      o.country.toUpperCase() === q.country &&
      (!o.orgId || o.orgId === q.orgId) &&
      (!o.region || o.region.toUpperCase() === (q.region ?? "").toUpperCase()) &&
      (!o.band || o.band === q.band) &&
      (!o.category || o.category === q.category) &&
      (!o.validFrom || o.validFrom.slice(0, 10) <= day) &&
      (!o.validTo || o.validTo.slice(0, 10) >= day),
  );
  return matches.sort((a, b) => score(b) - score(a))[0];
}
