/**
 * Mojou global tax jurisdiction data.
 *
 * Coverage: 157 countries (EU-27, wider Europe, GCC/Middle East, South and
 * East Asia, Oceania, the Americas and Africa). Comprehensively sanctioned
 * jurisdictions (CU, IR, KP, SY) and RU/BY are intentionally excluded.
 *
 * IMPORTANT: tax rates change. Every entry carries `reviewedAt`. Rates can be
 * corrected at runtime without a deploy through the `tax_rate_overrides`
 * table (see `overrides.ts`), and a review of this file is due at least each
 * quarter and whenever a budget/finance act is published.
 */
import type {
  EInvoiceRegime,
  ExtraLevy,
  Jurisdiction,
  RateBand,
  SubdivisionTax,
  SupplyCategory,
} from "./types";

const REVIEWED = "2026-12-01";

const NONE: EInvoiceRegime = { model: "none", adapter: "pdf_only" };
const agg = (model: EInvoiceRegime["model"], authority: string, scope: EInvoiceRegime["scope"], note?: string): EInvoiceRegime => ({
  model,
  authority,
  scope,
  adapter: "aggregator",
  note,
});
const peppol = (authority: string, scope: EInvoiceRegime["scope"], note?: string): EInvoiceRegime => ({
  model: "peppol",
  authority,
  scope,
  adapter: "peppol",
  note,
});

/** Common exemptions found in most VAT/GST systems. */
const COMMON_EXEMPT: Partial<Record<SupplyCategory, RateBand>> = {
  financial_services: "exempt",
  medical_services: "exempt",
  education: "exempt",
};

/** Typical EU mapping of the reduced-rate annex (Directive 2006/112/EC, Annex III). */
const EU_DEFAULT_BANDS: Partial<Record<SupplyCategory, RateBand>> = {
  ...COMMON_EXEMPT,
  food: "reduced",
  books: "reduced",
  medicine: "reduced",
  passenger_transport: "reduced",
  accommodation: "reduced",
  restaurant: "reduced",
};

interface Opts extends Partial<Omit<Jurisdiction, "country" | "name" | "currency" | "taxName" | "rates" | "reviewedAt">> {
  bands?: Partial<Record<SupplyCategory, RateBand>>;
}

function j(
  country: string,
  name: string,
  currency: string,
  taxName: string,
  rates: Partial<Record<RateBand, number>>,
  einvoice: EInvoiceRegime,
  opts: Opts = {},
): Jurisdiction {
  const { bands, ...rest } = opts;
  return {
    country,
    name,
    currency,
    taxName,
    rates: { zero: 0, exempt: 0, ...rates },
    categoryBands: bands ?? (rest.eu ? EU_DEFAULT_BANDS : COMMON_EXEMPT),
    einvoice,
    reviewedAt: REVIEWED,
    rounding: "invoice",
    ...rest,
  };
}

const eu = (
  country: string,
  name: string,
  rates: Partial<Record<RateBand, number>>,
  einvoice: EInvoiceRegime = { ...NONE, note: "B2G e-invoicing via Peppol; B2B under ViDA from 2030." },
  opts: Opts = {},
) =>
  j(country, name, "EUR", "VAT", rates, einvoice, {
    eu: true,
    digitalServicesB2CTax: true,
    b2cPricesInclusive: true,
    taxIdLabel: country === "GR" ? "EL" : country,
    ...opts,
  });

// ---------------------------------------------------------------------------
// United States: state-level base rates. Local (county/city/district) rates
// stack on top and require an external rate provider for precision.
// `taxesDigitalServices` marks states that generally tax SaaS / digital services.
// ---------------------------------------------------------------------------
const US_STATES: SubdivisionTax[] = (
  [
    ["AL", "Alabama", 4, false],
    ["AK", "Alaska", 0, false],
    ["AZ", "Arizona", 5.6, true],
    ["AR", "Arkansas", 6.5, false],
    ["CA", "California", 7.25, false],
    ["CO", "Colorado", 2.9, false],
    ["CT", "Connecticut", 6.35, true],
    ["DE", "Delaware", 0, false],
    ["DC", "District of Columbia", 6, true],
    ["FL", "Florida", 6, false],
    ["GA", "Georgia", 4, false],
    ["HI", "Hawaii", 4, true],
    ["ID", "Idaho", 6, false],
    ["IL", "Illinois", 6.25, false],
    ["IN", "Indiana", 7, false],
    ["IA", "Iowa", 6, true],
    ["KS", "Kansas", 6.5, false],
    ["KY", "Kentucky", 6, true],
    ["LA", "Louisiana", 5, true],
    ["ME", "Maine", 5.5, false],
    ["MD", "Maryland", 6, true],
    ["MA", "Massachusetts", 6.25, true],
    ["MI", "Michigan", 6, false],
    ["MN", "Minnesota", 6.875, false],
    ["MS", "Mississippi", 7, true],
    ["MO", "Missouri", 4.225, false],
    ["MT", "Montana", 0, false],
    ["NE", "Nebraska", 5.5, false],
    ["NV", "Nevada", 6.85, false],
    ["NH", "New Hampshire", 0, false],
    ["NJ", "New Jersey", 6.625, false],
    ["NM", "New Mexico", 4.875, true],
    ["NY", "New York", 4, true],
    ["NC", "North Carolina", 4.75, false],
    ["ND", "North Dakota", 5, false],
    ["OH", "Ohio", 5.75, true],
    ["OK", "Oklahoma", 4.5, false],
    ["OR", "Oregon", 0, false],
    ["PA", "Pennsylvania", 6, true],
    ["RI", "Rhode Island", 7, true],
    ["SC", "South Carolina", 6, true],
    ["SD", "South Dakota", 4.2, true],
    ["TN", "Tennessee", 7, true],
    ["TX", "Texas", 6.25, true],
    ["UT", "Utah", 6.1, true],
    ["VT", "Vermont", 6, false],
    ["VA", "Virginia", 5.3, false],
    ["WA", "Washington", 6.5, true],
    ["WV", "West Virginia", 6, true],
    ["WI", "Wisconsin", 5, false],
    ["WY", "Wyoming", 4, false],
  ] as const
).map(([code, name, rate, saas]) => ({
  code,
  name,
  rate,
  kind: "state" as const,
  taxName: "State sales tax",
  taxesDigitalServices: saas,
}));

// ---------------------------------------------------------------------------
// Canada: GST 5% federally; HST provinces replace GST with a single rate;
// PST/RST/QST provinces add a provincial tax on top of GST.
// ---------------------------------------------------------------------------
const CA_PROVINCES: SubdivisionTax[] = [
  { code: "AB", name: "Alberta", rate: 0, kind: "none" },
  { code: "BC", name: "British Columbia", rate: 7, kind: "pst", taxName: "PST", taxesDigitalServices: true },
  { code: "MB", name: "Manitoba", rate: 7, kind: "pst", taxName: "RST", taxesDigitalServices: true },
  { code: "NB", name: "New Brunswick", rate: 15, kind: "hst", taxName: "HST", taxesDigitalServices: true },
  { code: "NL", name: "Newfoundland and Labrador", rate: 15, kind: "hst", taxName: "HST", taxesDigitalServices: true },
  { code: "NS", name: "Nova Scotia", rate: 14, kind: "hst", taxName: "HST", taxesDigitalServices: true },
  { code: "ON", name: "Ontario", rate: 13, kind: "hst", taxName: "HST", taxesDigitalServices: true },
  { code: "PE", name: "Prince Edward Island", rate: 15, kind: "hst", taxName: "HST", taxesDigitalServices: true },
  { code: "QC", name: "Quebec", rate: 9.975, kind: "qst", taxName: "QST", taxesDigitalServices: true },
  { code: "SK", name: "Saskatchewan", rate: 6, kind: "pst", taxName: "PST", taxesDigitalServices: true },
  { code: "NT", name: "Northwest Territories", rate: 0, kind: "none" },
  { code: "NU", name: "Nunavut", rate: 0, kind: "none" },
  { code: "YT", name: "Yukon", rate: 0, kind: "none" },
];

// Pakistan: goods are taxed federally (FBR); services are taxed by provinces.
const PK_PROVINCES: SubdivisionTax[] = [
  { code: "PB", name: "Punjab", rate: 16, taxName: "Punjab Sales Tax on Services (PRA)" },
  { code: "SD", name: "Sindh", rate: 15, taxName: "Sindh Sales Tax on Services (SRB)" },
  { code: "KP", name: "Khyber Pakhtunkhwa", rate: 15, taxName: "KP Sales Tax on Services (KPRA)" },
  { code: "BA", name: "Balochistan", rate: 15, taxName: "Balochistan Sales Tax on Services (BRA)" },
  { code: "IS", name: "Islamabad Capital Territory", rate: 15, taxName: "ICT Sales Tax on Services (FBR)" },
];

const GHANA_LEVIES: ExtraLevy[] = [
  { code: "NHIL", name: "National Health Insurance Levy", rate: 2.5 },
  { code: "GETFUND", name: "GETFund Levy", rate: 2.5 },
];

const PK_LEVIES: ExtraLevy[] = [
  { code: "FURTHER_TAX", name: "Further tax (unregistered buyer)", rate: 4, appliesTo: ["goods"], unregisteredBuyerOnly: true },
];

// ---------------------------------------------------------------------------
// The table
// ---------------------------------------------------------------------------
export const JURISDICTIONS: Jurisdiction[] = [
  // ---------------- European Union (27) ----------------
  eu("AT", "Austria", { standard: 20, reduced: 10, reduced2: 13 }),
  eu("BE", "Belgium", { standard: 21, reduced: 6, reduced2: 12 }, peppol("FPS Finance (Peppol)", "b2b_b2c", "Structured B2B e-invoicing via Peppol mandatory from 1 Jan 2026.")),
  eu("BG", "Bulgaria", { standard: 20, reduced: 9 }),
  eu("HR", "Croatia", { standard: 25, reduced: 13, reduced2: 5 }, agg("real_time_reporting", "Porezna uprava (Fiscalisation 2.0)", "b2b", "B2B e-invoicing and fiscalisation from 1 Jan 2026.")),
  eu("CY", "Cyprus", { standard: 19, reduced: 9, reduced2: 5 }),
  eu("CZ", "Czech Republic", { standard: 21, reduced: 12 }),
  eu("DK", "Denmark", { standard: 25 }, undefined, { bands: COMMON_EXEMPT }),
  eu("EE", "Estonia", { standard: 24, reduced: 9, reduced2: 13 }, undefined, { bands: { ...EU_DEFAULT_BANDS, food: "standard", restaurant: "standard", accommodation: "reduced2" } }),
  eu("FI", "Finland", { standard: 25.5, reduced: 13.5, reduced2: 10 }, undefined, { bands: { ...EU_DEFAULT_BANDS, books: "reduced2", medicine: "reduced2", passenger_transport: "reduced2", accommodation: "reduced2" }, notes: "Food/restaurant reduced rate 13.5% from 1 Jan 2026." }),
  eu("FR", "France", { standard: 20, reduced: 10, reduced2: 5.5, super_reduced: 2.1 }, agg("post_audit", "DGFiP via certified platform (PA/PDP)", "b2b", "All businesses must receive e-invoices from Sep 2026; issuing phased Sep 2026 / Sep 2027; B2C e-reporting."), { bands: { ...EU_DEFAULT_BANDS, food: "reduced2", books: "reduced2" } }),
  eu("DE", "Germany", { standard: 19, reduced: 7 }, peppol("XRechnung / ZUGFeRD (EN 16931)", "b2b", "Receipt mandatory since 2025; issuance mandatory 2027 (>EUR 800k turnover) and 2028 (all)."), { notes: "Restaurant food reduced to 7% from 1 Jan 2026 (drinks remain 19%)." }),
  eu("GR", "Greece", { standard: 24, reduced: 13, reduced2: 6 }, agg("real_time_reporting", "AADE myDATA", "b2b", "myDATA reporting; B2B e-invoicing phased in from Feb 2026."), { bands: { ...EU_DEFAULT_BANDS, books: "reduced2", medicine: "reduced2" } }),
  eu("HU", "Hungary", { standard: 27, reduced: 18, reduced2: 5 }, agg("real_time_reporting", "NAV Online Számla", "b2b_b2c"), { bands: { ...EU_DEFAULT_BANDS, food: "reduced2", books: "reduced2", medicine: "reduced2" } }),
  eu("IE", "Ireland", { standard: 23, reduced: 13.5, reduced2: 9, super_reduced: 4.8 }, undefined, { bands: { ...EU_DEFAULT_BANDS, food: "zero", books: "zero", medicine: "zero", restaurant: "reduced", accommodation: "reduced2" } }),
  eu("IT", "Italy", { standard: 22, reduced: 10, reduced2: 5, super_reduced: 4 }, agg("clearance", "Agenzia delle Entrate SDI (FatturaPA)", "b2b_b2c"), { bands: { ...EU_DEFAULT_BANDS, food: "super_reduced", books: "super_reduced" } }),
  eu("LV", "Latvia", { standard: 21, reduced: 12, reduced2: 5 }),
  eu("LT", "Lithuania", { standard: 21, reduced: 9, reduced2: 5 }),
  eu("LU", "Luxembourg", { standard: 17, reduced: 14, reduced2: 8, super_reduced: 3 }, undefined, { bands: { ...EU_DEFAULT_BANDS, food: "super_reduced", books: "super_reduced", medicine: "super_reduced", accommodation: "super_reduced" } }),
  eu("MT", "Malta", { standard: 18, reduced: 7, reduced2: 5 }),
  eu("NL", "Netherlands", { standard: 21, reduced: 9 }),
  eu("PL", "Poland", { standard: 23, reduced: 8, reduced2: 5 }, agg("clearance", "KSeF (Krajowy System e-Faktur)", "b2b", "KSeF mandatory from 1 Feb 2026 (large) and 1 Apr 2026 (others)."), { bands: { ...EU_DEFAULT_BANDS, food: "reduced2", books: "reduced2" } }),
  eu("PT", "Portugal", { standard: 23, reduced: 13, reduced2: 6 }, agg("post_audit", "AT (certified software, ATCUD + QR, SAF-T)", "b2b_b2c"), { bands: { ...EU_DEFAULT_BANDS, food: "reduced2", books: "reduced2", medicine: "reduced2" } }),
  eu("RO", "Romania", { standard: 21, reduced: 11 }, agg("clearance", "ANAF RO e-Factura", "b2b_b2c", "B2B and B2C e-Factura mandatory.")),
  eu("SK", "Slovakia", { standard: 23, reduced: 19, reduced2: 5 }, undefined, { bands: { ...EU_DEFAULT_BANDS, food: "reduced2", books: "reduced2", medicine: "reduced2" } }),
  eu("SI", "Slovenia", { standard: 22, reduced: 9.5, reduced2: 5 }),
  eu("ES", "Spain", { standard: 21, reduced: 10, super_reduced: 4 }, agg("real_time_reporting", "AEAT (SII / VeriFactu)", "b2b_b2c", "SII for large taxpayers; VeriFactu certified invoicing software; B2B e-invoicing law pending regulation."), { bands: { ...EU_DEFAULT_BANDS, books: "super_reduced", medicine: "super_reduced" } }),
  eu("SE", "Sweden", { standard: 25, reduced: 12, reduced2: 6 }, undefined, { bands: { ...EU_DEFAULT_BANDS, books: "reduced2", passenger_transport: "reduced2" } }),

  // ---------------- Rest of Europe ----------------
  j("GB", "United Kingdom", "GBP", "VAT", { standard: 20, reduced: 5 }, { model: "none", authority: "HMRC (Making Tax Digital for VAT)", adapter: "uk_mtd", note: "No e-invoicing mandate yet (B2B planned 2029). VAT returns must be filed via MTD-compatible software." }, {
    bands: { ...COMMON_EXEMPT, food: "zero", books: "zero", medicine: "zero", passenger_transport: "zero" },
    digitalServicesB2CTax: true,
    registrationThreshold: 90000,
    b2cPricesInclusive: true,
    taxIdLabel: "GB",
    notes: "Northern Ireland (XI) follows EU VAT rules for goods.",
  }),
  j("CH", "Switzerland", "CHF", "MWST/TVA", { standard: 8.1, reduced: 2.6, reduced2: 3.8 }, NONE, { bands: { ...COMMON_EXEMPT, food: "reduced", books: "reduced", medicine: "reduced", accommodation: "reduced2" }, digitalServicesB2CTax: true, registrationThreshold: 100000, b2cPricesInclusive: true }),
  j("LI", "Liechtenstein", "CHF", "MWST", { standard: 8.1, reduced: 2.6, reduced2: 3.8 }, NONE, { bands: { ...COMMON_EXEMPT, food: "reduced", books: "reduced", accommodation: "reduced2" }, digitalServicesB2CTax: true }),
  j("NO", "Norway", "NOK", "MVA", { standard: 25, reduced: 15, reduced2: 12 }, NONE, { bands: { ...COMMON_EXEMPT, food: "reduced", books: "zero", passenger_transport: "reduced2", accommodation: "reduced2" }, digitalServicesB2CTax: true, b2cPricesInclusive: true }),
  j("IS", "Iceland", "ISK", "VSK", { standard: 24, reduced: 11 }, NONE, { bands: { ...COMMON_EXEMPT, food: "reduced", books: "reduced", accommodation: "reduced" }, digitalServicesB2CTax: true }),
  j("AD", "Andorra", "EUR", "IGI", { standard: 4.5, reduced: 1 }, NONE),
  j("MC", "Monaco", "EUR", "VAT", { standard: 20, reduced: 10, reduced2: 5.5 }, NONE, { notes: "Applies French VAT rules." }),
  j("RS", "Serbia", "RSD", "PDV", { standard: 20, reduced: 10 }, agg("clearance", "SEF (Sistem e-Faktura)", "b2b"), { digitalServicesB2CTax: true }),
  j("ME", "Montenegro", "EUR", "PDV", { standard: 21, reduced: 7, reduced2: 15 }, { model: "fiscal_device", authority: "Tax Administration fiscalisation", adapter: "aggregator" }),
  j("MK", "North Macedonia", "MKD", "DDV", { standard: 18, reduced: 5, reduced2: 10 }, NONE),
  j("AL", "Albania", "ALL", "TVSH", { standard: 20, reduced: 6, reduced2: 10 }, agg("clearance", "DPT fiscalisation (CIS)", "b2b_b2c"), { digitalServicesB2CTax: true }),
  j("BA", "Bosnia and Herzegovina", "BAM", "PDV", { standard: 17 }, NONE),
  j("MD", "Moldova", "MDL", "TVA", { standard: 20, reduced: 8, reduced2: 12 }, NONE),
  j("UA", "Ukraine", "UAH", "PDV", { standard: 20, reduced: 7, reduced2: 14 }, agg("clearance", "STS Unified Register of Tax Invoices", "b2b"), { digitalServicesB2CTax: true }),
  j("TR", "Türkiye", "TRY", "KDV", { standard: 20, reduced: 10, reduced2: 1 }, agg("clearance", "GİB e-Fatura / e-Arşiv", "b2b_b2c"), { digitalServicesB2CTax: true }),
  j("GE", "Georgia", "GEL", "VAT", { standard: 18 }, NONE, { digitalServicesB2CTax: true }),
  j("AM", "Armenia", "AMD", "VAT", { standard: 20 }, NONE, { digitalServicesB2CTax: true }),
  j("AZ", "Azerbaijan", "AZN", "ƏDV", { standard: 18 }, agg("clearance", "State Tax Service e-taxes", "b2b"), { digitalServicesB2CTax: true }),
  j("KZ", "Kazakhstan", "KZT", "VAT", { standard: 16 }, agg("clearance", "IS ESF (electronic invoices)", "b2b"), { digitalServicesB2CTax: true, notes: "Standard rate 16% under the new Tax Code from 1 Jan 2026." }),
  j("UZ", "Uzbekistan", "UZS", "VAT", { standard: 12 }, agg("clearance", "State Tax Committee e-invoicing", "b2b"), { digitalServicesB2CTax: true }),
  j("KG", "Kyrgyzstan", "KGS", "VAT", { standard: 12 }, agg("clearance", "STS e-invoicing", "b2b")),
  j("TJ", "Tajikistan", "TJS", "VAT", { standard: 14 }, NONE),
  j("MN", "Mongolia", "MNT", "VAT", { standard: 10 }, { model: "fiscal_device", authority: "Ebarimt", adapter: "aggregator", scope: "b2b_b2c" }),

  // ---------------- GCC & Middle East / North Africa ----------------
  j("SA", "Saudi Arabia", "SAR", "VAT", { standard: 15 }, { model: "clearance", authority: "ZATCA (FATOORA)", scope: "b2b_b2c", adapter: "zatca", note: "Phase 2: standard (B2B) invoices are cleared; simplified (B2C) invoices reported within 24h. Waves by turnover." }, {
    gcc: true,
    digitalServicesB2CTax: true,
    registrationThreshold: 375000,
    b2cPricesInclusive: true,
    bands: { financial_services: "exempt", medical_services: "zero", education: "zero", medicine: "zero" },
    rounding: "line",
  }),
  j("AE", "United Arab Emirates", "AED", "VAT", { standard: 5 }, peppol("FTA (DCTCE, Peppol 5-corner)", "b2b", "E-invoicing pilot from Jul 2026; mandatory for large businesses (>= AED 50m) from Jan 2027, others Jul 2027."), { gcc: true, digitalServicesB2CTax: true, registrationThreshold: 375000, bands: { financial_services: "exempt", education: "zero", medical_services: "zero" } }),
  j("BH", "Bahrain", "BHD", "VAT", { standard: 10 }, NONE, { gcc: true, digitalServicesB2CTax: true, bands: { financial_services: "exempt", education: "zero", medical_services: "zero", food: "zero" } }),
  j("OM", "Oman", "OMR", "VAT", { standard: 5 }, agg("clearance", "Oman Tax Authority (Fawtara)", "b2b", "Phased e-invoicing from 2026."), { gcc: true, digitalServicesB2CTax: true, bands: { financial_services: "exempt", education: "exempt", medical_services: "exempt", food: "zero", medicine: "zero" } }),
  j("QA", "Qatar", "QAR", "None", { standard: 0 }, NONE, { noIndirectTax: true, gcc: true }),
  j("KW", "Kuwait", "KWD", "None", { standard: 0 }, NONE, { noIndirectTax: true, gcc: true }),
  j("JO", "Jordan", "JOD", "GST", { standard: 16, reduced: 4 }, agg("clearance", "ISTD JoFotara", "b2b_b2c")),
  j("LB", "Lebanon", "LBP", "VAT", { standard: 11 }, NONE),
  j("IL", "Israel", "ILS", "VAT", { standard: 18 }, agg("clearance", "ITA invoice allocation numbers", "b2b", "Allocation number required for B2B invoices above the threshold (NIS 10,000 in 2026)."), { digitalServicesB2CTax: true }),
  j("EG", "Egypt", "EGP", "VAT", { standard: 14 }, agg("clearance", "ETA e-Invoice / e-Receipt", "b2b_b2c"), { digitalServicesB2CTax: true }),
  j("MA", "Morocco", "MAD", "TVA", { standard: 20, reduced: 10, reduced2: 14, super_reduced: 7 }, NONE),
  j("TN", "Tunisia", "TND", "TVA", { standard: 19, reduced: 7, reduced2: 13 }, agg("clearance", "TTN El Fatoora", "b2b")),
  j("DZ", "Algeria", "DZD", "TVA", { standard: 19, reduced: 9 }, NONE),

  // ---------------- South Asia ----------------
  j("PK", "Pakistan", "PKR", "Sales Tax", { standard: 18 }, { model: "clearance", authority: "FBR Digital Invoicing (and provincial authorities for services)", scope: "b2b_b2c", adapter: "fbr_di", note: "Sales-tax registered persons must issue invoices through FBR Digital Invoicing; Tier-1 retailers via FBR POS." }, {
    subdivisionMode: "pk_provincial",
    subdivisions: PK_PROVINCES,
    extraLevies: PK_LEVIES,
    taxIdLabel: "NTN/STRN",
    bands: { ...COMMON_EXEMPT, food: "exempt", medicine: "exempt", books: "exempt" },
  }),
  j("IN", "India", "INR", "GST", { standard: 18, reduced: 5, super_reduced: 0.25, parking: 40 }, { model: "clearance", authority: "GST Invoice Registration Portal (IRP)", scope: "b2b", adapter: "india_irp", note: "IRN + signed QR mandatory for B2B where aggregate turnover > INR 5 crore." }, {
    subdivisionMode: "in_gst",
    digitalServicesB2CTax: true,
    taxIdLabel: "GSTIN",
    bands: { ...COMMON_EXEMPT, food: "reduced", medicine: "reduced", books: "exempt", passenger_transport: "reduced", restaurant: "reduced" },
    notes: "GST 2.0 slabs (from 22 Sep 2025): 5% / 18% / 40% (demerit goods).",
  }),
  j("BD", "Bangladesh", "BDT", "VAT", { standard: 15, reduced: 10, reduced2: 7.5, super_reduced: 5 }, { model: "fiscal_device", authority: "NBR EFD/SDC", adapter: "aggregator", scope: "b2c" }, { digitalServicesB2CTax: true }),
  j("LK", "Sri Lanka", "LKR", "VAT", { standard: 18 }, NONE, { digitalServicesB2CTax: true }),
  j("NP", "Nepal", "NPR", "VAT", { standard: 13 }, NONE, { digitalServicesB2CTax: true }),
  j("MV", "Maldives", "MVR", "GST", { standard: 8, reduced2: 17 }, NONE, { bands: { ...COMMON_EXEMPT, accommodation: "reduced2" }, notes: "17% tourism GST rate stored as reduced2 (it is higher than the general rate)." }),

  // ---------------- East & South-East Asia ----------------
  j("CN", "China", "CNY", "VAT", { standard: 13, reduced: 9, reduced2: 6 }, agg("clearance", "STA fully digitalised e-fapiao", "b2b_b2c"), { bands: { ...COMMON_EXEMPT, services: "reduced2", digital_services: "reduced2", books: "reduced", food: "reduced", construction: "reduced", passenger_transport: "reduced" } }),
  j("JP", "Japan", "JPY", "Consumption Tax", { standard: 10, reduced: 8 }, { model: "none", authority: "NTA (Qualified Invoice System; JP PINT on Peppol optional)", adapter: "peppol" }, { bands: { ...COMMON_EXEMPT, food: "reduced" }, digitalServicesB2CTax: true, b2cPricesInclusive: true, taxIdLabel: "T-number" }),
  j("KR", "South Korea", "KRW", "VAT", { standard: 10 }, agg("real_time_reporting", "NTS e-Tax invoice (Hometax)", "b2b"), { digitalServicesB2CTax: true }),
  j("TW", "Taiwan", "TWD", "Business Tax (VAT)", { standard: 5 }, agg("clearance", "MOF eGUI", "b2b_b2c"), { digitalServicesB2CTax: true, b2cPricesInclusive: true }),
  j("HK", "Hong Kong", "HKD", "None", { standard: 0 }, NONE, { noIndirectTax: true }),
  j("MO", "Macau", "MOP", "None", { standard: 0 }, NONE, { noIndirectTax: true }),
  j("SG", "Singapore", "SGD", "GST", { standard: 9 }, peppol("IRAS InvoiceNow (Peppol)", "b2b", "InvoiceNow GST data transmission for new voluntary registrants from Apr 2026, phased to all GST-registered businesses."), { digitalServicesB2CTax: true, registrationThreshold: 1000000, taxIdLabel: "GST Reg No" }),
  j("MY", "Malaysia", "MYR", "SST", { standard: 10, reduced: 8, reduced2: 6, super_reduced: 5 }, agg("clearance", "LHDN MyInvois", "b2b_b2c", "MyInvois phased mandate 2024-2026."), {
    subdivisionMode: "my_sst",
    digitalServicesB2CTax: true,
    bands: { ...COMMON_EXEMPT, services: "reduced", digital_services: "reduced", restaurant: "reduced2", food: "exempt", accommodation: "reduced" },
    notes: "Sales tax 10%/5% on goods; service tax 8% (6% F&B, telecom, logistics).",
  }),
  j("TH", "Thailand", "THB", "VAT", { standard: 7 }, NONE, { digitalServicesB2CTax: true, b2cPricesInclusive: true }),
  j("VN", "Vietnam", "VND", "VAT", { standard: 10, reduced: 5, reduced2: 8 }, agg("clearance", "GDT e-invoices", "b2b_b2c"), { digitalServicesB2CTax: true, notes: "Temporary 8% rate for many goods/services through 2026." }),
  j("ID", "Indonesia", "IDR", "PPN", { standard: 12, reduced: 11 }, agg("clearance", "DJP e-Faktur / Coretax", "b2b"), {
    digitalServicesB2CTax: true,
    bands: { ...COMMON_EXEMPT, goods: "reduced", services: "reduced", digital_services: "reduced", food: "exempt" },
    notes: "Statutory 12%; non-luxury supplies use a DPP of 11/12, i.e. 11% effective (modelled as the 'reduced' band). Luxury goods use 'standard'.",
  }),
  j("PH", "Philippines", "PHP", "VAT", { standard: 12 }, agg("real_time_reporting", "BIR EIS", "b2b_b2c"), { digitalServicesB2CTax: true }),
  j("KH", "Cambodia", "KHR", "VAT", { standard: 10 }, NONE, { digitalServicesB2CTax: true }),
  j("LA", "Laos", "LAK", "VAT", { standard: 10 }, NONE),
  j("MM", "Myanmar", "MMK", "Commercial Tax", { standard: 5 }, NONE),
  j("BN", "Brunei", "BND", "None", { standard: 0 }, NONE, { noIndirectTax: true }),

  // ---------------- Oceania ----------------
  j("AU", "Australia", "AUD", "GST", { standard: 10 }, peppol("ATO (Peppol e-invoicing)", "b2b"), { bands: { ...COMMON_EXEMPT, food: "zero", medicine: "zero", medical_services: "zero", education: "zero" }, digitalServicesB2CTax: true, registrationThreshold: 75000, b2cPricesInclusive: true, taxIdLabel: "ABN" }),
  j("NZ", "New Zealand", "NZD", "GST", { standard: 15 }, peppol("IRD/MBIE (Peppol e-invoicing)", "b2b"), { digitalServicesB2CTax: true, registrationThreshold: 60000, b2cPricesInclusive: true, taxIdLabel: "GST No" }),
  j("FJ", "Fiji", "FJD", "VAT", { standard: 12.5 }, NONE, { notes: "Standard rate reduced from 15% to 12.5% from 1 Aug 2025." }),
  j("PG", "Papua New Guinea", "PGK", "GST", { standard: 10 }, NONE),
  j("WS", "Samoa", "WST", "VAGST", { standard: 15 }, NONE),
  j("TO", "Tonga", "TOP", "Consumption Tax", { standard: 15 }, NONE),
  j("VU", "Vanuatu", "VUV", "VAT", { standard: 15 }, NONE),

  // ---------------- Americas ----------------
  j("US", "United States", "USD", "Sales Tax", { standard: 0 }, NONE, {
    subdivisionMode: "us_sales_tax",
    subdivisions: US_STATES,
    requiresProviderForPrecision: true,
    bands: {},
    notes: "State base rates only. Local rates and product taxability require a rate provider (Avalara/Stripe Tax/TaxJar) for precision. Economic nexus usually USD 100k per state.",
  }),
  j("CA", "Canada", "CAD", "GST", { standard: 5 }, NONE, { subdivisionMode: "ca_gst_pst", subdivisions: CA_PROVINCES, digitalServicesB2CTax: true, registrationThreshold: 30000, taxIdLabel: "BN", bands: { ...COMMON_EXEMPT, food: "zero", medicine: "zero" } }),
  j("MX", "Mexico", "MXN", "IVA", { standard: 16, reduced: 8 }, agg("clearance", "SAT CFDI 4.0 (via PAC)", "b2b_b2c"), { digitalServicesB2CTax: true, bands: { ...COMMON_EXEMPT, food: "zero", medicine: "zero", books: "zero" }, notes: "8% reduced rate applies in the northern/southern border regions." }),
  j("GT", "Guatemala", "GTQ", "IVA", { standard: 12 }, agg("clearance", "SAT FEL", "b2b_b2c")),
  j("BZ", "Belize", "BZD", "GST", { standard: 12.5 }, NONE),
  j("SV", "El Salvador", "USD", "IVA", { standard: 13 }, agg("clearance", "MH DTE", "b2b_b2c")),
  j("HN", "Honduras", "HNL", "ISV", { standard: 15, reduced2: 18 }, NONE),
  j("NI", "Nicaragua", "NIO", "IVA", { standard: 15 }, NONE),
  j("CR", "Costa Rica", "CRC", "IVA", { standard: 13, reduced: 4, reduced2: 2, super_reduced: 1 }, agg("clearance", "Hacienda Comprobantes Electrónicos", "b2b_b2c"), { digitalServicesB2CTax: true }),
  j("PA", "Panama", "PAB", "ITBMS", { standard: 7 }, agg("clearance", "DGI Factura Electrónica", "b2b_b2c")),
  j("DO", "Dominican Republic", "DOP", "ITBIS", { standard: 18, reduced: 16 }, agg("clearance", "DGII e-CF", "b2b_b2c")),
  j("JM", "Jamaica", "JMD", "GCT", { standard: 15 }, NONE),
  j("TT", "Trinidad and Tobago", "TTD", "VAT", { standard: 12.5 }, NONE),
  j("BS", "Bahamas", "BSD", "VAT", { standard: 10 }, NONE, { digitalServicesB2CTax: true }),
  j("BB", "Barbados", "BBD", "VAT", { standard: 17.5 }, NONE),
  j("CO", "Colombia", "COP", "IVA", { standard: 19, reduced: 5 }, agg("clearance", "DIAN Factura Electrónica", "b2b_b2c"), { digitalServicesB2CTax: true }),
  j("EC", "Ecuador", "USD", "IVA", { standard: 15 }, agg("clearance", "SRI Comprobantes Electrónicos", "b2b_b2c"), { digitalServicesB2CTax: true }),
  j("PE", "Peru", "PEN", "IGV", { standard: 18 }, agg("clearance", "SUNAT CPE (via OSE/SEE)", "b2b_b2c"), { digitalServicesB2CTax: true, notes: "18% = 16% IGV + 2% IPM." }),
  j("BO", "Bolivia", "BOB", "IVA", { standard: 13 }, agg("clearance", "SIN SIAT", "b2b_b2c")),
  j("PY", "Paraguay", "PYG", "IVA", { standard: 10, reduced: 5 }, agg("clearance", "SET SIFEN", "b2b_b2c"), { digitalServicesB2CTax: true }),
  j("UY", "Uruguay", "UYU", "IVA", { standard: 22, reduced: 10 }, agg("clearance", "DGI CFE", "b2b_b2c"), { digitalServicesB2CTax: true }),
  j("AR", "Argentina", "ARS", "IVA", { standard: 21, reduced: 10.5, reduced2: 27 }, agg("clearance", "ARCA (ex-AFIP) Factura Electrónica (CAE)", "b2b_b2c"), { digitalServicesB2CTax: true, notes: "27% rate (stored as reduced2) applies to certain utilities/telecom to businesses." }),
  j("CL", "Chile", "CLP", "IVA", { standard: 19 }, agg("clearance", "SII DTE", "b2b_b2c"), { digitalServicesB2CTax: true }),
  j("BR", "Brazil", "BRL", "ICMS/ISS", { standard: 18, reduced: 5 }, agg("clearance", "SEFAZ NF-e / municipal NFS-e (national NFS-e)", "b2b_b2c"), {
    subdivisionMode: "br_complex",
    requiresProviderForPrecision: true,
    bands: { ...COMMON_EXEMPT, services: "reduced", digital_services: "reduced" },
    notes: "Approximation only: goods use 18% ICMS (state rates vary 17-23%), services use 5% ISS (municipal 2-5%). PIS/COFINS are embedded. 2026 is the CBS/IBS test year (0.9% + 0.1%). Use a Brazil tax provider for production.",
  }),
  j("GY", "Guyana", "GYD", "VAT", { standard: 14 }, NONE),
  j("SR", "Suriname", "SRD", "VAT", { standard: 10 }, NONE),

  // ---------------- Sub-Saharan Africa ----------------
  j("ZA", "South Africa", "ZAR", "VAT", { standard: 15 }, NONE, { digitalServicesB2CTax: true, registrationThreshold: 1000000, b2cPricesInclusive: true, bands: { ...COMMON_EXEMPT, food: "zero", passenger_transport: "exempt" } }),
  j("NG", "Nigeria", "NGN", "VAT", { standard: 7.5 }, agg("clearance", "FIRS/NRS Merchant-Buyer Solution (MBS)", "b2b", "E-invoicing phased from large taxpayers 2025-2026."), { digitalServicesB2CTax: true, bands: { ...COMMON_EXEMPT, food: "zero", medicine: "zero", books: "zero" } }),
  j("KE", "Kenya", "KES", "VAT", { standard: 16, reduced: 8 }, { model: "real_time_reporting", authority: "KRA eTIMS", adapter: "aggregator", scope: "b2b_b2c" }, { digitalServicesB2CTax: true }),
  j("GH", "Ghana", "GHS", "VAT", { standard: 15 }, agg("real_time_reporting", "GRA E-VAT", "b2b_b2c"), { extraLevies: GHANA_LEVIES, digitalServicesB2CTax: true, notes: "2026 VAT reform: NHIL and GETFund levies (2.5% each) charged on the same base; COVID-19 levy abolished." }),
  j("ET", "Ethiopia", "ETB", "VAT", { standard: 15 }, NONE),
  j("TZ", "Tanzania", "TZS", "VAT", { standard: 18 }, { model: "fiscal_device", authority: "TRA EFD/VFD", adapter: "aggregator", scope: "b2b_b2c" }, { digitalServicesB2CTax: true }),
  j("UG", "Uganda", "UGX", "VAT", { standard: 18 }, agg("clearance", "URA EFRIS", "b2b_b2c"), { digitalServicesB2CTax: true }),
  j("RW", "Rwanda", "RWF", "VAT", { standard: 18 }, { model: "fiscal_device", authority: "RRA EBM", adapter: "aggregator", scope: "b2b_b2c" }),
  j("ZM", "Zambia", "ZMW", "VAT", { standard: 16 }, agg("clearance", "ZRA Smart Invoice", "b2b_b2c"), { digitalServicesB2CTax: true }),
  j("ZW", "Zimbabwe", "ZWG", "VAT", { standard: 15.5 }, { model: "fiscal_device", authority: "ZIMRA FDMS", adapter: "aggregator", scope: "b2b_b2c" }, { digitalServicesB2CTax: true }),
  j("BW", "Botswana", "BWP", "VAT", { standard: 14 }, NONE),
  j("NA", "Namibia", "NAD", "VAT", { standard: 15 }, NONE),
  j("MZ", "Mozambique", "MZN", "IVA", { standard: 16 }, NONE),
  j("MW", "Malawi", "MWK", "VAT", { standard: 16.5 }, { model: "fiscal_device", authority: "MRA EIS", adapter: "aggregator", scope: "b2b_b2c" }),
  j("AO", "Angola", "AOA", "IVA", { standard: 14, reduced: 5 }, agg("clearance", "AGT Faturação Eletrónica", "b2b")),
  j("CM", "Cameroon", "XAF", "TVA", { standard: 19.25 }, NONE, { digitalServicesB2CTax: true, notes: "17.5% VAT + 10% council surcharge = 19.25%." }),
  j("CI", "Côte d'Ivoire", "XOF", "TVA", { standard: 18, reduced: 9 }, agg("clearance", "DGI FNE (normalised e-invoice)", "b2b_b2c")),
  j("SN", "Senegal", "XOF", "TVA", { standard: 18, reduced: 10 }, NONE),
  j("BJ", "Benin", "XOF", "TVA", { standard: 18 }, { model: "fiscal_device", authority: "DGI e-MECeF", adapter: "aggregator", scope: "b2b_b2c" }),
  j("BF", "Burkina Faso", "XOF", "TVA", { standard: 18 }, NONE),
  j("ML", "Mali", "XOF", "TVA", { standard: 18 }, NONE),
  j("NE", "Niger", "XOF", "TVA", { standard: 19 }, NONE),
  j("TG", "Togo", "XOF", "TVA", { standard: 18 }, NONE),
  j("GA", "Gabon", "XAF", "TVA", { standard: 18, reduced: 10 }, NONE),
  j("CG", "Republic of the Congo", "XAF", "TVA", { standard: 18 }, NONE, { extraLevies: [{ code: "CAC", name: "Centimes additionnels", rate: 5, basis: "compound" }] }),
  j("TD", "Chad", "XAF", "TVA", { standard: 18 }, NONE),
  j("CD", "DR Congo", "CDF", "TVA", { standard: 16 }, { model: "fiscal_device", authority: "DGI DEF (dispositifs électroniques fiscaux)", adapter: "aggregator", scope: "b2b_b2c" }),
  j("MG", "Madagascar", "MGA", "TVA", { standard: 20 }, NONE),
  j("MU", "Mauritius", "MUR", "VAT", { standard: 15 }, agg("real_time_reporting", "MRA e-Invoicing System", "b2b_b2c")),
  j("SC", "Seychelles", "SCR", "VAT", { standard: 15 }, NONE),
  j("LS", "Lesotho", "LSL", "VAT", { standard: 15 }, NONE),
  j("SZ", "Eswatini", "SZL", "VAT", { standard: 15 }, NONE),
  j("GM", "Gambia", "GMD", "VAT", { standard: 15 }, NONE),
  j("SL", "Sierra Leone", "SLE", "GST", { standard: 15 }, NONE),
  j("GN", "Guinea", "GNF", "TVA", { standard: 18 }, NONE),
  j("MR", "Mauritania", "MRU", "TVA", { standard: 16 }, NONE),
  j("CV", "Cabo Verde", "CVE", "IVA", { standard: 15 }, NONE),
  j("DJ", "Djibouti", "DJF", "TVA", { standard: 10 }, NONE),
  j("BI", "Burundi", "BIF", "TVA", { standard: 18 }, NONE),
];

const BY_CODE = new Map(JURISDICTIONS.map((x) => [x.country, x]));

/** Countries Mojou will not compute taxes or issue invoices for (sanctions). */
export const BLOCKED_COUNTRIES = new Set(["CU", "IR", "KP", "SY", "RU", "BY"]);

export function getJurisdiction(country: string): Jurisdiction | undefined {
  return BY_CODE.get(country?.toUpperCase());
}

export function listJurisdictions(): Jurisdiction[] {
  return JURISDICTIONS;
}

/** EU-style "outside the scope" for cross-border B2B services (vs. zero-rated export). */
export const OUTSIDE_SCOPE_SERVICE_EXPORTERS = new Set(["GB", "CH", "LI", "NO", "IS"]);
