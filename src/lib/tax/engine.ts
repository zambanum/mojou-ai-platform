/**
 * Mojou global tax engine.
 *
 *   calculateTax(input) -> lines, per-rate summary, totals, legal notes,
 *                          warnings and the e-invoicing obligation.
 *
 * Pipeline per line:
 *   1. place of supply + treatment (domestic, EU intra-community, export,
 *      B2B reverse charge, B2C digital services, domestic reverse charge)
 *   2. registration / nexus check in the place of supply
 *   3. rate band -> rate (with runtime overrides)
 *   4. tax components (VAT, CGST/SGST/IGST, GST+PST/HST/QST, state sales tax,
 *      provincial sales tax on services, extra levies)
 *   5. amounts (exclusive or inclusive pricing) and rounding
 */
import { BLOCKED_COUNTRIES, getJurisdiction, OUTSIDE_SCOPE_SERVICE_EXPORTERS } from "./jurisdictions";
import { roundMoney } from "./money";
import { findOverride, type RateOverride } from "./overrides";
import type {
  Jurisdiction,
  Party,
  RateBand,
  SellerProfile,
  SupplyCategory,
  TaxCalculationInput,
  TaxCalculationResult,
  TaxComponent,
  TaxLineInput,
  TaxLineResult,
  TaxSummaryRow,
  TaxTreatment,
} from "./types";
import { validateTaxIdFormat } from "./validators";

export const ENGINE_VERSION = "1.0.0";

export class TaxEngineError extends Error {
  constructor(message: string, public code: string) {
    super(message);
    this.name = "TaxEngineError";
  }
}

export interface CalculateOptions {
  overrides?: RateOverride[];
  orgId?: string;
}

const GOODS_LIKE = new Set<SupplyCategory>(["goods", "food", "books", "medicine"]);

interface Decision {
  country: string;
  region?: string;
  treatment: TaxTreatment;
  note?: string;
  warning?: string;
}

const up = (s?: string) => (s ? s.toUpperCase() : s);

function isB2B(buyer: Party): boolean {
  return buyer.isBusiness ?? Boolean(buyer.taxId);
}

/** Is the seller registered to collect tax in country (and region, where that matters)? */
export function isRegistered(seller: SellerProfile, country: string, region?: string): boolean {
  const j = getJurisdiction(country);
  const regionMatters = j?.subdivisionMode === "us_sales_tax";
  if (country === up(seller.country) && !seller.smallBusinessExempt) {
    if (!regionMatters) return true;
    if (!region || up(seller.region) === region) return true;
  }
  if (j?.eu && seller.euOss) return true;
  return (seller.registrations ?? []).some(
    (r) => up(r.country) === country && (!regionMatters || !r.region || up(r.region) === region),
  );
}

function decide(input: TaxCalculationInput, line: TaxLineInput, category: SupplyCategory, sellerJ: Jurisdiction, buyerJ: Jurisdiction | undefined): Decision {
  const seller = input.seller;
  const buyer = input.buyer;
  const sc = up(seller.country)!;
  const bc = up(buyer.country)!;
  const b2b = isB2B(buyer);
  const goods = GOODS_LIKE.has(category);
  const digital = category === "digital_services";

  // Domestic sale.
  if (sc === bc) {
    if (line.domesticReverseCharge && b2b) {
      return { country: sc, region: up(buyer.region), treatment: "reverse_charge", note: domesticReverseChargeNote(sellerJ) };
    }
    return { country: sc, region: up(buyer.region) ?? up(seller.region), treatment: "taxable" };
  }

  // EU <-> EU.
  if (sellerJ.eu && buyerJ?.eu) {
    if (b2b && buyer.taxId) {
      return goods
        ? { country: bc, treatment: "reverse_charge", note: "Intra-Community supply of goods exempt under Article 138(1) of Council Directive 2006/112/EC. Acquisition VAT due by the customer." }
        : { country: bc, treatment: "reverse_charge", note: "Reverse charge: VAT to be accounted for by the recipient under Article 196 of Council Directive 2006/112/EC." };
    }
    if (b2b && !buyer.taxId) {
      return { country: sc, treatment: "taxable", warning: "Business customer in another EU state without a VAT number: charging seller-country VAT. Collect and verify (VIES) the customer's VAT number to apply the reverse charge." };
    }
    // B2C distance sales of goods and digital services: destination rules above the EUR 10,000 EU-wide threshold.
    if (goods || digital) {
      if (seller.euOss || isRegistered(seller, bc)) return { country: bc, treatment: "taxable", note: seller.euOss ? "VAT charged at the customer's country rate and declared via the EU One-Stop-Shop (OSS)." : undefined };
      return { country: sc, treatment: "taxable", warning: "EU B2C distance sale taxed in the seller's country. This is only correct while EU-wide cross-border B2C sales stay below EUR 10,000 a year; register for OSS above that." };
    }
    return { country: sc, treatment: "taxable" };
  }

  // Goods leaving the seller's country: export.
  if (goods) {
    if (isRegistered(seller, bc) && !input.isExport && buyerJ && !buyerJ.noIndirectTax) {
      // Seller is registered and delivers locally in the buyer's country (e.g. from local stock, or IOSS/UK low-value import).
      return { country: bc, region: up(buyer.region), treatment: "taxable" };
    }
    return { country: sc, treatment: sellerJ.noIndirectTax ? "out_of_scope" : "zero_rated", note: sellerJ.noIndirectTax ? undefined : "Zero-rated export of goods. Proof of export must be retained." };
  }

  // Cross-border services.
  const exportTreatment = (): Decision => {
    if (sellerJ.noIndirectTax) return { country: sc, treatment: "out_of_scope" };
    const outside = sellerJ.eu || OUTSIDE_SCOPE_SERVICE_EXPORTERS.has(sc);
    return outside
      ? { country: sc, treatment: "out_of_scope", note: `Outside the scope of ${sellerJ.name} ${sellerJ.taxName}: place of supply is ${buyerJ?.name ?? bc}. ${b2b ? "Reverse charge: the customer accounts for any tax due." : ""}`.trim() }
      : { country: sc, treatment: "zero_rated", note: `Zero-rated export of services (${sellerJ.taxName}).${b2b ? " The customer accounts for any import tax under the reverse charge." : ""}` };
  };

  if (b2b) {
    // Where the seller is registered in the buyer's country and the buyer is not tax-registered there, some countries
    // still require the supplier to charge (e.g. Canada, Australia for unregistered businesses). Keep it simple: B2B
    // with a tax ID reverse-charges; B2B without a tax ID is treated like B2C below.
    if (buyer.taxId) return exportTreatment();
  }

  // B2C (or B2B without tax ID) cross-border services.
  const destinationTaxesDigital =
    buyerJ &&
    !buyerJ.noIndirectTax &&
    (buyerJ.digitalServicesB2CTax || buyerJ.subdivisionMode === "us_sales_tax");
  if (digital && destinationTaxesDigital) {
    if (isRegistered(seller, bc, up(buyer.region))) {
      return { country: bc, region: up(buyer.region), treatment: "taxable", note: buyerJ!.eu ? "VAT charged at the customer's country rate under the EU (non-Union) One-Stop-Shop." : undefined };
    }
    return {
      country: bc,
      region: up(buyer.region),
      treatment: "not_registered",
      warning: `${buyerJ!.name} taxes digital services sold to consumers by foreign suppliers. Mojou has no ${buyerJ!.taxName} registration for this seller there, so no tax was charged. Register (or confirm you are under the local threshold).`,
    };
  }
  if (!b2b) {
    // General B2C rule: taxed where the supplier belongs.
    if (sellerJ.noIndirectTax) return { country: sc, treatment: "out_of_scope" };
    if (digital) return exportTreatment();
    return { country: sc, region: up(seller.region), treatment: "taxable" };
  }
  return exportTreatment();
}

function domesticReverseChargeNote(j: Jurisdiction): string {
  if (j.country === "GB") return "Reverse charge: customer to account for VAT to HMRC (VAT Act 1994 Section 55A).";
  return `Domestic reverse charge: the customer accounts for ${j.taxName}.`;
}

interface ComponentSpec {
  code: string;
  name: string;
  rate: number;
  jurisdiction: string;
  compound?: boolean;
}

interface RateResolution {
  band: RateBand;
  treatment: TaxTreatment;
  components: ComponentSpec[];
  note?: string;
  warnings: string[];
}

function resolveRates(
  input: TaxCalculationInput,
  line: TaxLineInput,
  category: SupplyCategory,
  d: Decision,
  date: string,
  opts: CalculateOptions,
): RateResolution {
  const j = getJurisdiction(d.country)!;
  const warnings: string[] = [];
  let band: RateBand = line.rateBand ?? j.categoryBands?.[category] ?? "standard";
  if (j.rates[band] === undefined) {
    warnings.push(`${j.name} has no '${band}' rate; standard rate used.`);
    band = "standard";
  }

  if (j.noIndirectTax) {
    return { band: "zero", treatment: "out_of_scope", components: [], note: `${j.name} does not levy a general sales tax/VAT.`, warnings };
  }
  if (line.exemptionReason || band === "exempt") {
    return { band: "exempt", treatment: "exempt", components: [], note: line.exemptionReason ?? `Exempt from ${j.taxName}.`, warnings };
  }

  const ov = findOverride(opts.overrides, { orgId: opts.orgId, country: j.country, region: d.region, band, category, date });
  let rate = line.rateOverride ?? ov?.rate ?? j.rates[band] ?? 0;
  const comps: ComponentSpec[] = [];
  const region = d.region;
  const sub = region ? j.subdivisions?.find((s) => s.code === region) : undefined;

  switch (j.subdivisionMode) {
    case "us_sales_tax": {
      if (!sub) {
        warnings.push("US sale without a valid state: no sales tax computed. Provide the customer's state (and ZIP for local rates).");
        return { band, treatment: "not_registered", components: [], warnings };
      }
      if (category === "digital_services" && !sub.taxesDigitalServices && line.rateOverride === undefined && !ov) {
        return { band: "exempt", treatment: "exempt", components: [], note: `SaaS/digital services are generally not taxable in ${sub.name}.`, warnings };
      }
      const stateRate = line.rateOverride ?? ov?.rate ?? sub.rate;
      if (stateRate === 0) return { band: "zero", treatment: "out_of_scope", components: [], note: `${sub.name} has no state sales tax.`, warnings };
      if (!ov && line.rateOverride === undefined) warnings.push(`Only the ${sub.name} state rate (${sub.rate}%) is applied. Local rates need a rate provider or an override for ${region}.`);
      comps.push({ code: `US-${region}`, name: ov ? `${sub.name} sales tax (combined)` : `${sub.name} state sales tax`, rate: stateRate, jurisdiction: `US-${region}` });
      break;
    }
    case "ca_gst_pst": {
      const zeroOrExempt = band === "zero";
      if (sub?.kind === "hst") {
        comps.push({ code: "HST", name: `HST (${sub.name})`, rate: zeroOrExempt ? 0 : (line.rateOverride ?? ov?.rate ?? sub.rate), jurisdiction: `CA-${region}` });
        break;
      }
      comps.push({ code: "GST", name: "GST", rate: zeroOrExempt ? 0 : rate, jurisdiction: "CA" });
      if (sub && (sub.kind === "pst" || sub.kind === "qst") && !zeroOrExempt) {
        const provinceRegistered =
          up(input.seller.country) === "CA" && up(input.seller.region) === region
            ? true
            : (input.seller.registrations ?? []).some((r) => up(r.country) === "CA" && up(r.region) === region);
        const applies = category !== "digital_services" || sub.taxesDigitalServices;
        if (provinceRegistered && applies) {
          comps.push({ code: sub.kind.toUpperCase() === "QST" ? "QST" : sub.taxName ?? "PST", name: `${sub.taxName} (${sub.name})`, rate: sub.rate, jurisdiction: `CA-${region}` });
        } else if (applies) {
          warnings.push(`${sub.taxName} of ${sub.rate}% may be due in ${sub.name}; seller is not registered there.`);
        }
      }
      if (!region) warnings.push("Canadian sale without a province: only GST applied. HST/PST depend on the customer's province.");
      break;
    }
    case "in_gst": {
      const sellerState = up(input.seller.region);
      const buyerState = up(input.buyer.region) ?? sellerState;
      const intra = up(input.seller.country) === "IN" && up(input.buyer.country) === "IN" && sellerState && buyerState === sellerState;
      if (intra) {
        comps.push({ code: "CGST", name: "Central GST", rate: rate / 2, jurisdiction: "IN" });
        comps.push({ code: "SGST", name: "State GST", rate: rate / 2, jurisdiction: `IN-${sellerState}` });
      } else {
        comps.push({ code: "IGST", name: "Integrated GST", rate, jurisdiction: "IN" });
      }
      break;
    }
    case "pk_provincial": {
      const services = !GOODS_LIKE.has(category);
      if (services) {
        const prov = j.subdivisions?.find((s) => s.code === (region ?? up(input.seller.region)));
        if (!prov) {
          warnings.push("Pakistan service sale without a province: federal 18% used. Set the customer's province (PB, SD, KP, BA, IS) for provincial sales tax on services.");
          comps.push({ code: "ST", name: "Sales Tax", rate, jurisdiction: "PK" });
        } else {
          comps.push({ code: `PST-${prov.code}`, name: prov.taxName ?? "Provincial sales tax", rate: line.rateOverride ?? ov?.rate ?? prov.rate, jurisdiction: `PK-${prov.code}` });
        }
      } else {
        comps.push({ code: "ST", name: "Sales Tax (FBR)", rate, jurisdiction: "PK" });
      }
      break;
    }
    case "my_sst": {
      const isService = !GOODS_LIKE.has(category);
      comps.push({ code: isService ? "SERVICE_TAX" : "SALES_TAX", name: isService ? "Service Tax" : "Sales Tax", rate, jurisdiction: "MY" });
      break;
    }
    case "br_complex": {
      warnings.push("Brazil: approximate ICMS/ISS only. Connect a Brazil tax provider for exact state/municipal rates, PIS/COFINS and the CBS/IBS transition.");
      comps.push({ code: GOODS_LIKE.has(category) ? "ICMS" : "ISS", name: GOODS_LIKE.has(category) ? "ICMS" : "ISS", rate, jurisdiction: "BR" });
      break;
    }
    default:
      comps.push({ code: j.taxName.toUpperCase().replace(/[^A-Z0-9]/g, "_"), name: j.taxName, rate, jurisdiction: j.country });
  }

  // Extra levies (on taxable, non-zero supplies only).
  const mainRate = comps.reduce((s, c) => s + c.rate, 0);
  if (mainRate > 0) {
    for (const levy of j.extraLevies ?? []) {
      if (levy.appliesTo && !levy.appliesTo.includes(category)) continue;
      if (levy.unregisteredBuyerOnly && input.buyer.taxId) continue;
      comps.push({ code: levy.code, name: levy.name, rate: levy.rate, jurisdiction: j.country, compound: levy.basis === "compound" });
    }
  }

  return { band, treatment: mainRate === 0 && band === "zero" ? "zero_rated" : "taxable", components: comps, warnings };
}

/** Effective multiplier of each component on the net amount. */
function factors(comps: ComponentSpec[]): number[] {
  const base = comps.filter((c) => !c.compound).reduce((s, c) => s + c.rate, 0) / 100;
  return comps.map((c) => (c.compound ? (c.rate / 100) * (1 + base) : c.rate / 100));
}

/**
 * Calculate taxes for an invoice, quote, order or subscription charge.
 * Pure and synchronous: safe on server, client and in tests.
 */
export function calculateTax(input: TaxCalculationInput, opts: CalculateOptions = {}): TaxCalculationResult {
  const sc = up(input.seller?.country);
  const bc = up(input.buyer?.country);
  if (!sc || !bc) throw new TaxEngineError("Seller and buyer country are required", "missing_country");
  for (const c of [sc, bc]) {
    if (BLOCKED_COUNTRIES.has(c)) throw new TaxEngineError(`Mojou does not invoice parties in ${c} (sanctions).`, "blocked_country");
  }
  const sellerJ = getJurisdiction(sc);
  if (!sellerJ) throw new TaxEngineError(`Seller country ${sc} is not supported yet`, "unsupported_country");
  const buyerJ = getJurisdiction(bc);
  if (!input.lines?.length) throw new TaxEngineError("At least one line is required", "no_lines");

  const currency = up(input.currency) || sellerJ.currency;
  const date = input.date ?? new Date().toISOString();
  const inclusive = Boolean(input.pricesIncludeTax);
  const warnings: string[] = [];
  const notes: string[] = [];

  if (!buyerJ) warnings.push(`Buyer country ${bc} is not in the jurisdiction table; treated as an export.`);
  if (input.buyer.taxId) {
    const chk = validateTaxIdFormat(bc, input.buyer.taxId);
    if (!chk.valid) warnings.push(`Buyer tax ID '${input.buyer.taxId}': ${chk.reason}.`);
  }
  if (input.seller.taxId) {
    const chk = validateTaxIdFormat(sc, input.seller.taxId);
    if (!chk.valid) warnings.push(`Seller tax ID '${input.seller.taxId}': ${chk.reason}.`);
  }

  type Work = { res: TaxLineResult; raw: number[]; specs: ComponentSpec[]; rawNet: number };
  const work: Work[] = [];
  let pos: { country: string; region?: string } | undefined;

  for (const line of input.lines) {
    const category: SupplyCategory = line.category ?? "services";
    const qty = Number(line.quantity ?? 1);
    const gross = qty * Number(line.unitPrice) - Number(line.discount ?? 0);

    const d = buyerJ || sc === bc ? decide(input, line, category, sellerJ, buyerJ) : { country: sc, treatment: "zero_rated" as TaxTreatment, note: "Export." };
    if (d.warning) warnings.push(d.warning);
    pos ??= { country: d.country, region: d.region };

    let specs: ComponentSpec[] = [];
    let band: RateBand = "zero";
    let treatment = d.treatment;
    let note = d.note;

    if (treatment === "taxable") {
      if (d.country === sc && input.seller.smallBusinessExempt) {
        treatment = "not_registered";
        note = `Not registered for ${sellerJ.taxName} (below the registration threshold).`;
      } else if (!isRegistered(input.seller, d.country, d.region)) {
        treatment = "not_registered";
        const j = getJurisdiction(d.country)!;
        warnings.push(
          j.subdivisionMode === "us_sales_tax"
            ? `No sales tax registration (nexus) in US-${d.region ?? "?"}: no tax charged. Register once you pass the state's economic nexus threshold.`
            : `Seller is not registered for ${j.taxName} in ${j.name}: no tax charged.`,
        );
      } else {
        const r = resolveRates(input, line, category, d, date, opts);
        warnings.push(...r.warnings);
        specs = r.components;
        band = r.band;
        treatment = r.treatment;
        note = r.note ?? note;
      }
    } else if (treatment === "zero_rated") {
      band = "zero";
    } else if (treatment === "exempt") {
      band = "exempt";
    }

    const f = factors(specs);
    const totalFactor = f.reduce((s, x) => s + x, 0);
    const rawNet = inclusive ? gross / (1 + totalFactor) : gross;
    const raw = f.map((x) => rawNet * x);

    if (note) notes.push(note);
    work.push({
      rawNet,
      raw,
      specs,
      res: {
        id: line.id,
        description: line.description,
        quantity: qty,
        unitPrice: Number(line.unitPrice),
        category,
        itemCode: line.itemCode,
        unitOfMeasure: line.unitOfMeasure,
        netAmount: 0,
        taxAmount: 0,
        grossAmount: 0,
        rate: specs.reduce((s, c, i) => s + (c.compound ? f[i] * 100 : c.rate), 0),
        band,
        treatment,
        components: [],
        legalNote: note,
      },
    });
  }

  const jurisdictionForRounding = getJurisdiction(pos!.country) ?? sellerJ;
  const lineRounding = inclusive || jurisdictionForRounding.rounding === "line";

  // Per-line amounts.
  for (const w of work) {
    const net = roundMoney(w.rawNet, currency);
    let compAmounts = w.raw.map((x) => roundMoney(x, currency));
    if (inclusive && w.raw.length) {
      // Keep the customer-facing gross exactly as entered.
      const grossEntered = roundMoney(w.rawNet + w.raw.reduce((s, x) => s + x, 0), currency);
      const taxTotal = roundMoney(grossEntered - net, currency);
      const diff = roundMoney(taxTotal - compAmounts.reduce((s, x) => s + x, 0), currency);
      compAmounts[compAmounts.length - 1] = roundMoney(compAmounts[compAmounts.length - 1] + diff, currency);
    }
    w.res.netAmount = net;
    w.res.components = w.specs.map((s, i) => ({ code: s.code, name: s.name, rate: s.rate, amount: compAmounts[i], jurisdiction: s.jurisdiction }));
    w.res.taxAmount = roundMoney(compAmounts.reduce((s, x) => s + x, 0), currency);
    w.res.grossAmount = roundMoney(net + w.res.taxAmount, currency);
  }

  // Summary per (component, rate, treatment).
  const groups = new Map<string, TaxSummaryRow & { rawTax: number; rawNet: number }>();
  for (const w of work) {
    const keyBase = w.res.treatment;
    if (w.specs.length === 0) {
      const j = getJurisdiction(pos!.country) ?? sellerJ;
      const key = `${keyBase}|none`;
      const g = groups.get(key) ?? { code: j.taxName, name: j.taxName, rate: 0, treatment: w.res.treatment, taxableAmount: 0, taxAmount: 0, jurisdiction: j.country, rawTax: 0, rawNet: 0 };
      g.rawNet += w.rawNet;
      groups.set(key, g);
      continue;
    }
    w.specs.forEach((s, i) => {
      const key = `${keyBase}|${s.code}|${s.rate}|${s.jurisdiction}`;
      const g = groups.get(key) ?? { code: s.code, name: s.name, rate: s.rate, treatment: w.res.treatment, taxableAmount: 0, taxAmount: 0, jurisdiction: s.jurisdiction, rawTax: 0, rawNet: 0 };
      g.rawNet += w.rawNet;
      g.rawTax += lineRounding ? w.res.components[i].amount : w.raw[i];
      groups.set(key, g);
    });
  }
  const summary: TaxSummaryRow[] = [...groups.values()].map(({ rawTax, rawNet, ...g }) => ({
    ...g,
    taxableAmount: roundMoney(rawNet, currency),
    taxAmount: roundMoney(rawTax, currency),
  }));

  const subtotal = roundMoney(work.reduce((s, w) => s + w.res.netAmount, 0), currency);
  const totalTax = roundMoney(summary.reduce((s, r) => s + r.taxAmount, 0), currency);

  const regime = sellerJ.einvoice;
  const sellerRegisteredAtHome = !input.seller.smallBusinessExempt;
  const placeJ = getJurisdiction(pos!.country) ?? sellerJ;

  return {
    currency,
    placeOfSupply: pos!.country,
    placeOfSupplyRegion: pos!.region,
    taxName: placeJ.taxName,
    lines: work.map((w) => w.res),
    summary,
    subtotal,
    totalTax,
    total: roundMoney(subtotal + totalTax, currency),
    legalNotes: [...new Set(notes)],
    warnings: [...new Set(warnings)],
    einvoice: { ...regime, required: regime.model !== "none" && sellerRegisteredAtHome },
    ratesReviewedAt: placeJ.reviewedAt,
    engineVersion: ENGINE_VERSION,
  };
}

export type { TaxComponent };
