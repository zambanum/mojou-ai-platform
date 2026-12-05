/**
 * Tax identification number checks.
 *
 * `validateTaxIdFormat` is an offline format/checksum check. Before applying a
 * reverse charge, verify the number with the authority: `checkEuVat` (VIES)
 * or `checkUkVat` (HMRC).
 */

export interface TaxIdCheck {
  valid: boolean;
  normalized: string;
  reason?: string;
}

const EU_VAT_PATTERNS: Record<string, RegExp> = {
  AT: /^ATU\d{8}$/,
  BE: /^BE[01]\d{9}$/,
  BG: /^BG\d{9,10}$/,
  CY: /^CY\d{8}[A-Z]$/,
  CZ: /^CZ\d{8,10}$/,
  DE: /^DE\d{9}$/,
  DK: /^DK\d{8}$/,
  EE: /^EE\d{9}$/,
  EL: /^EL\d{9}$/,
  ES: /^ES[A-Z0-9]\d{7}[A-Z0-9]$/,
  FI: /^FI\d{8}$/,
  FR: /^FR[A-HJ-NP-Z0-9]{2}\d{9}$/,
  HR: /^HR\d{11}$/,
  HU: /^HU\d{8}$/,
  IE: /^IE\d{7}[A-W][A-I]?$|^IE\d[A-Z+*]\d{5}[A-W]$/,
  IT: /^IT\d{11}$/,
  LT: /^LT(\d{9}|\d{12})$/,
  LU: /^LU\d{8}$/,
  LV: /^LV\d{11}$/,
  MT: /^MT\d{8}$/,
  NL: /^NL\d{9}B\d{2}$/,
  PL: /^PL\d{10}$/,
  PT: /^PT\d{9}$/,
  RO: /^RO\d{2,10}$/,
  SE: /^SE\d{12}$/,
  SI: /^SI\d{8}$/,
  SK: /^SK\d{10}$/,
  XI: /^XI(\d{9}|\d{12}|GD\d{3}|HA\d{3})$/,
};

const OTHER_PATTERNS: Record<string, RegExp> = {
  GB: /^GB(\d{9}|\d{12}|GD\d{3}|HA\d{3})$/,
  // ZATCA VAT number: 15 digits, starts and ends with 3.
  SA: /^3\d{13}3$/,
  // UAE / Bahrain / Oman TRN: 15 digits.
  AE: /^\d{15}$/,
  BH: /^\d{15}$/,
  OM: /^OM\d{10}$|^\d{15}$/,
  // Pakistan: NTN 7 digits (+ optional check digit), STRN 13 digits, or CNIC 13 digits.
  PK: /^\d{7}(-?\d)?$|^\d{13}$/,
  // India GSTIN: 2-digit state + PAN + entity + Z + checksum.
  IN: /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/,
  CH: /^CHE\d{9}(MWST|TVA|IVA)?$/,
  NO: /^NO\d{9}(MVA)?$/,
  AU: /^\d{11}$/,
  NZ: /^\d{8,9}$/,
  SG: /^[A-Z0-9]{9,10}$/,
  CA: /^\d{9}(RT\d{4})?$/,
  JP: /^T\d{13}$/,
  ZA: /^4\d{9}$/,
  MX: /^[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}$/,
  TR: /^\d{10,11}$/,
};

export function normalizeTaxId(raw: string): string {
  return (raw || "").toUpperCase().replace(/[\s.\-/]/g, "");
}

function abnChecksum(abn: string): boolean {
  const weights = [10, 1, 3, 5, 7, 9, 11, 13, 15, 17, 19];
  const digits = abn.split("").map(Number);
  digits[0] -= 1;
  return digits.reduce((s, d, i) => s + d * weights[i], 0) % 89 === 0;
}

function gstinChecksum(gstin: string): boolean {
  const chars = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const v = chars.indexOf(gstin[i]) * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(v / 36) + (v % 36);
  }
  const check = chars[(36 - (sum % 36)) % 36];
  return check === gstin[14];
}

/** Offline format (and where cheap, checksum) validation of a tax ID for `country`. */
export function validateTaxIdFormat(country: string, raw: string): TaxIdCheck {
  const cc = (country || "").toUpperCase();
  let id = normalizeTaxId(raw);
  if (!id) return { valid: false, normalized: id, reason: "empty" };

  const euKey = cc === "GR" ? "EL" : cc;
  if (EU_VAT_PATTERNS[euKey]) {
    if (!id.startsWith(euKey)) id = euKey + id;
    const ok = EU_VAT_PATTERNS[euKey].test(id);
    return { valid: ok, normalized: id, reason: ok ? undefined : `not a valid ${euKey} VAT number format` };
  }
  if (cc === "GB" && !id.startsWith("GB")) id = "GB" + id;
  const pattern = OTHER_PATTERNS[cc];
  if (!pattern) return { valid: true, normalized: id, reason: "no offline rule for this country" };
  let ok = pattern.test(id);
  if (ok && cc === "AU") ok = abnChecksum(id);
  if (ok && cc === "IN") ok = gstinChecksum(id);
  return { valid: ok, normalized: id, reason: ok ? undefined : `not a valid ${cc} tax ID format` };
}

export interface OnlineTaxIdResult {
  valid: boolean;
  name?: string;
  address?: string;
  consultationNumber?: string;
  checkedAt: string;
  source: "VIES" | "HMRC";
}

/** EU VIES check (official EC REST API). */
export async function checkEuVat(vatNumber: string, fetchImpl: typeof fetch = fetch): Promise<OnlineTaxIdResult> {
  const id = normalizeTaxId(vatNumber);
  const countryCode = id.slice(0, 2);
  const res = await fetchImpl("https://ec.europa.eu/taxation_customs/vies/rest-api/check-vat-number", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ countryCode, vatNumber: id.slice(2) }),
  });
  if (!res.ok) throw new Error(`VIES request failed: ${res.status}`);
  const data: any = await res.json();
  return {
    valid: Boolean(data.valid),
    name: data.name,
    address: data.address,
    consultationNumber: data.requestIdentifier,
    checkedAt: new Date().toISOString(),
    source: "VIES",
  };
}

/** UK VAT number check (HMRC Check a UK VAT number API v2, application-restricted). */
export async function checkUkVat(vatNumber: string, accessToken: string, fetchImpl: typeof fetch = fetch): Promise<OnlineTaxIdResult> {
  const vrn = normalizeTaxId(vatNumber).replace(/^GB/, "");
  const res = await fetchImpl(`https://api.service.hmrc.gov.uk/organisations/vat/check-vat-number/lookup/${vrn}`, {
    headers: { Accept: "application/vnd.hmrc.2.0+json", Authorization: `Bearer ${accessToken}` },
  });
  if (res.status === 404) return { valid: false, checkedAt: new Date().toISOString(), source: "HMRC" };
  if (!res.ok) throw new Error(`HMRC VAT check failed: ${res.status}`);
  const data: any = await res.json();
  return {
    valid: true,
    name: data?.target?.name,
    address: data?.target?.address ? Object.values(data.target.address).join(", ") : undefined,
    consultationNumber: data?.consultationNumber,
    checkedAt: data?.processingDate ?? new Date().toISOString(),
    source: "HMRC",
  };
}
