/**
 * Mojou global tax engine: shared types.
 *
 * The engine covers indirect taxes on sales (VAT, GST, sales tax, consumption
 * tax, SST, IVA, IGV, ...) for the countries listed in `jurisdictions.ts`,
 * plus country-specific extra levies and e-invoicing obligations.
 */

/** ISO 3166-1 alpha-2 country code, upper case (e.g. "GB", "SA", "PK"). */
export type CountryCode = string;

/** ISO 4217 currency code (e.g. "GBP", "SAR", "PKR"). */
export type CurrencyCode = string;

/** The rate band a line falls into. Each jurisdiction maps bands to rates. */
export type RateBand =
  | "standard"
  | "reduced"
  | "reduced2"
  | "super_reduced"
  | "parking"
  | "zero"
  | "exempt";

/** What is being sold. Drives place-of-supply rules and default rate bands. */
export type SupplyCategory =
  | "goods"
  | "services"
  /** Electronically supplied services / SaaS / digital content (Mojou subscriptions). */
  | "digital_services"
  | "food"
  | "books"
  | "medicine"
  | "medical_services"
  | "education"
  | "financial_services"
  | "passenger_transport"
  | "accommodation"
  | "restaurant"
  | "construction";

/** How tax applies to a line, after place-of-supply rules have run. */
export type TaxTreatment =
  /** Seller charges local tax at the applicable rate. */
  | "taxable"
  /** Zero-rated (taxable at 0%, input tax still recoverable), e.g. exports. */
  | "zero_rated"
  /** Exempt supply, no tax charged. */
  | "exempt"
  /** Buyer self-accounts for tax (B2B cross-border, domestic reverse charge). */
  | "reverse_charge"
  /** Outside the scope of the seller's tax system (e.g. B2B services abroad). */
  | "out_of_scope"
  /** Seller is not registered for tax in the place of supply (below threshold, no nexus). */
  | "not_registered";

export type EInvoiceModel =
  /** No e-invoicing obligation; a PDF/paper invoice is fine. */
  | "none"
  /** Invoice must be cleared by the tax authority before or at issue (ZATCA standard, IT SDI, IN IRP, MX CFDI, TR, EG ...). */
  | "clearance"
  /** Invoice must be reported to the authority near real time after issue (ZATCA simplified, HU RTIR, ES SII ...). */
  | "real_time_reporting"
  /** E-invoices are exchanged through the Peppol network (BE, SG, AU, NZ ...). */
  | "peppol"
  /** Structured e-invoices are mandatory but exchanged directly / via a provider without clearance (DE XRechnung/ZUGFeRD ...). */
  | "post_audit"
  /** Fiscal device / POS integration (PK FBR POS, some LatAm/Africa ETR regimes). */
  | "fiscal_device";

/** Identifier of a built-in e-invoicing adapter. See `src/lib/einvoice/registry.ts`. */
export type EInvoiceAdapterId =
  | "zatca"
  | "fbr_di"
  | "fbr_pos"
  | "india_irp"
  | "peppol"
  | "uk_mtd"
  | "aggregator"
  | "pdf_only";

export interface EInvoiceRegime {
  model: EInvoiceModel;
  /** Name of the tax authority / platform the invoice goes to. */
  authority?: string;
  /** Who is in scope. */
  scope?: "b2b" | "b2c" | "b2b_b2c" | "b2g";
  /** Built-in adapter, if Mojou has one; otherwise the aggregator fallback is used. */
  adapter: EInvoiceAdapterId;
  /** Free-text note shown to admins (dates, phase-ins, thresholds). */
  note?: string;
}

/** A tax or levy charged on top of (or alongside) the main VAT/GST. */
export interface ExtraLevy {
  code: string;
  name: string;
  /** Percent, e.g. 2.5 means 2.5%. */
  rate: number;
  /** Which supplies it applies to. Defaults to all taxable supplies. */
  appliesTo?: SupplyCategory[];
  /** "base": computed on the net amount; "compound": computed on net + main tax. */
  basis?: "base" | "compound";
  /** Only applies when the buyer is not tax-registered (e.g. PK further tax). */
  unregisteredBuyerOnly?: boolean;
}

/** A sub-national jurisdiction (US state, Canadian province, Indian state ...). */
export interface SubdivisionTax {
  /** ISO 3166-2 suffix, e.g. "CA" for US-CA, "ON" for CA-ON, "MH" for IN-MH. */
  code: string;
  name: string;
  /** Rate for the subdivision component. Meaning depends on the country's `subdivisionMode`. */
  rate: number;
  /** Tax name for the component (e.g. "HST", "PST", "QST", "State sales tax"). */
  taxName?: string;
  /** For CA: "hst" replaces GST; "pst" is charged in addition to GST. */
  kind?: "hst" | "pst" | "qst" | "state" | "none";
  /** True if goods/services are generally taxed (US states differ on SaaS). */
  taxesDigitalServices?: boolean;
}

export interface Jurisdiction {
  country: CountryCode;
  name: string;
  currency: CurrencyCode;
  /** Name of the main indirect tax, e.g. "VAT", "GST", "Sales Tax", "IVA". */
  taxName: string;
  /** Percent rates by band. A missing band falls back to `standard`. 0 = no indirect tax. */
  rates: Partial<Record<RateBand, number>>;
  /** Which band each supply category falls into by default in this country. */
  categoryBands?: Partial<Record<SupplyCategory, RateBand>>;
  /** True when the country has no general indirect tax (e.g. QA, KW, HK). */
  noIndirectTax?: boolean;
  /** EU member state (intra-community and OSS rules apply). */
  eu?: boolean;
  /** GCC VAT member. */
  gcc?: boolean;
  /** Non-resident sellers of digital services to consumers must register and charge tax here. */
  digitalServicesB2CTax?: boolean;
  /** Local registration threshold in local currency (informational / for alerts). */
  registrationThreshold?: number;
  /** Sub-national handling. */
  subdivisionMode?: "us_sales_tax" | "ca_gst_pst" | "in_gst" | "my_sst" | "br_complex" | "pk_provincial";
  subdivisions?: SubdivisionTax[];
  extraLevies?: ExtraLevy[];
  /** Prefix used on tax IDs (e.g. "GB", "DE"); informational. */
  taxIdLabel?: string;
  /** Prices to consumers are normally shown tax-inclusive. */
  b2cPricesInclusive?: boolean;
  /** Rounding: per line or on invoice totals per rate. */
  rounding?: "line" | "invoice";
  einvoice: EInvoiceRegime;
  /** Set when rates need an external provider for precision (local US sales tax, Brazil). */
  requiresProviderForPrecision?: boolean;
  /** Date the data was last reviewed (ISO). */
  reviewedAt: string;
  notes?: string;
}

export interface Party {
  country: CountryCode;
  /** Subdivision code (state/province) for countries with sub-national taxes. */
  region?: string;
  /** Postal code, used by external providers for US local rates. */
  postalCode?: string;
  /** Tax registration number (VAT/GST/NTN/TRN/GSTIN ...). */
  taxId?: string;
  /** Business customer (B2B) vs consumer (B2C). Defaults to true when taxId is set. */
  isBusiness?: boolean;
  name?: string;
}

export interface SellerProfile extends Party {
  /** Countries/regions where the seller is registered to collect tax, beyond its home country. */
  registrations?: Array<{ country: CountryCode; region?: string; taxId?: string; scheme?: "standard" | "oss" | "ioss" | "simplified" | "vat_on_e_services" }>;
  /** Seller uses the EU One-Stop-Shop for B2C distance sales / digital services. */
  euOss?: boolean;
  /** Seller is below the domestic registration threshold and not registered. */
  smallBusinessExempt?: boolean;
}

export interface TaxLineInput {
  id?: string;
  description?: string;
  quantity: number;
  /** Unit price in invoice currency. Net or gross depending on `pricesIncludeTax`. */
  unitPrice: number;
  discount?: number;
  category?: SupplyCategory;
  /** Force a specific rate band for this line (e.g. "zero" for a zero-rated food item). */
  rateBand?: RateBand;
  /** Explicit rate override in percent; wins over everything except exempt/reverse charge. */
  rateOverride?: number;
  /** Explicitly mark as exempt with a legal reason. */
  exemptionReason?: string;
  /** Domestic reverse charge (e.g. UK CIS construction, some EU sectors). */
  domesticReverseCharge?: boolean;
  /** HS / SAC / product code, needed for FBR, IRP etc. */
  itemCode?: string;
  unitOfMeasure?: string;
}

export interface TaxCalculationInput {
  seller: SellerProfile;
  buyer: Party;
  lines: TaxLineInput[];
  currency: CurrencyCode;
  /** True if unit prices include tax (common for B2C in UK/EU/AU/SA). */
  pricesIncludeTax?: boolean;
  /** Invoice/tax point date, ISO. Defaults to today. */
  date?: string;
  /** Goods physically leave the seller's country (export). */
  isExport?: boolean;
}

export interface TaxComponent {
  code: string;
  name: string;
  rate: number;
  amount: number;
  jurisdiction: string;
}

export interface TaxLineResult {
  id?: string;
  description?: string;
  quantity: number;
  netAmount: number;
  taxAmount: number;
  grossAmount: number;
  rate: number;
  band: RateBand;
  treatment: TaxTreatment;
  components: TaxComponent[];
  /** Legal text to print on the invoice (reverse charge, export, exemption). */
  legalNote?: string;
  itemCode?: string;
  unitOfMeasure?: string;
  unitPrice: number;
  category: SupplyCategory;
}

export interface TaxSummaryRow {
  code: string;
  name: string;
  rate: number;
  treatment: TaxTreatment;
  taxableAmount: number;
  taxAmount: number;
  jurisdiction: string;
}

export interface TaxCalculationResult {
  currency: CurrencyCode;
  /** Country whose tax rules applied (place of supply). */
  placeOfSupply: CountryCode;
  placeOfSupplyRegion?: string;
  taxName: string;
  lines: TaxLineResult[];
  summary: TaxSummaryRow[];
  subtotal: number;
  totalTax: number;
  total: number;
  /** Invoice-level legal notes (deduplicated). */
  legalNotes: string[];
  /** Non-fatal issues an admin should look at. */
  warnings: string[];
  einvoice: EInvoiceRegime & { required: boolean };
  /** Jurisdiction data snapshot date, for audit. */
  ratesReviewedAt: string;
  engineVersion: string;
}
