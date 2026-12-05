import type { EInvoiceAdapterId, TaxCalculationResult } from "../tax/types";

export interface Address {
  street?: string;
  additionalStreet?: string;
  buildingNumber?: string;
  /** District / neighbourhood (required by ZATCA as CitySubdivisionName). */
  district?: string;
  city?: string;
  postalCode?: string;
  /** State / province code (ISO 3166-2 suffix). */
  region?: string;
  country: string;
}

export interface EInvoiceParty {
  name: string;
  taxId?: string;
  /** Commercial registration / company number / NTN / CNIC etc. */
  registrationId?: string;
  registrationScheme?: string;
  address: Address;
  email?: string;
  phone?: string;
  /** Peppol participant ID, e.g. "0208:0123456789". */
  peppolId?: string;
}

export type DocumentType = "invoice" | "credit_note" | "debit_note";

/** Canonical, country-neutral invoice that every adapter maps from. */
export interface EInvoiceDocument {
  /** Mojou record id (invoices.id / billify_invoices.id). */
  sourceId: string;
  sourceTable: "invoices" | "billify_invoices" | "shop_orders";
  orgId: string;
  number: string;
  uuid: string;
  type: DocumentType;
  /** "standard" = B2B/B2G tax invoice; "simplified" = B2C receipt-style invoice. */
  kind: "standard" | "simplified";
  issueDateTime: string;
  supplyDate?: string;
  dueDate?: string;
  currency: string;
  seller: EInvoiceParty;
  buyer: EInvoiceParty;
  tax: TaxCalculationResult;
  /** Original invoice for credit/debit notes. */
  billingReference?: { number: string; issueDate?: string; reason?: string };
  paymentMeansCode?: string;
  paymentTerms?: string;
  note?: string;
  purchaseOrderRef?: string;
}

/** Output of the "prepare" step: the payload that will be (or was) sent. */
export interface PreparedEInvoice {
  adapter: EInvoiceAdapterId;
  format: "ubl-xml" | "zatca-ubl-xml" | "fbr-di-json" | "fbr-pos-json" | "irp-json" | "canonical-json" | "pdf";
  payload: string;
  contentType: string;
  /** Hash of the document (ZATCA: base64 SHA-256 invoice hash). */
  hash?: string;
  /** QR content to print on the invoice (base64 TLV for ZATCA, invoice number for FBR, signed QR for IRP). */
  qrCode?: string;
  /** Sequential counter where the authority requires one (ZATCA ICV). */
  counter?: number;
  previousHash?: string;
  meta?: Record<string, unknown>;
}

/**
 * accepted / accepted_with_warnings: final, authority accepted (cleared, reported, IRN issued ...)
 * pending:        provider/authority still processing (async clearance); poll again
 * retryable_error: network/5xx/429; retry with backoff
 * rejected:        final, fix the invoice (credit note + reissue where needed)
 * not_required:    nothing to submit for this country/configuration
 */
export type SubmissionStatus = "accepted" | "accepted_with_warnings" | "pending" | "rejected" | "retryable_error" | "not_required";

export interface SubmissionResult {
  status: SubmissionStatus;
  /** IRN, FBR invoice number, ZATCA clearance, SDI id, CFDI UUID ... */
  authorityReference?: string;
  /** Document as returned/stamped by the authority (ZATCA cleared XML, IRP signed invoice). */
  clearedDocument?: string;
  qrCode?: string;
  messages: string[];
  httpStatus?: number;
  raw?: unknown;
}

export type Environment = "sandbox" | "simulation" | "production";

/** Per-org, per-country connection. Secrets are resolved from Supabase Vault at runtime, never stored in config. */
export interface EInvoiceConnection {
  orgId: string;
  country: string;
  adapter: EInvoiceAdapterId;
  environment: Environment;
  config: Record<string, any>;
  secrets: Record<string, string>;
}

/** Chain state for authorities that require sequencing (ZATCA ICV + previous invoice hash). */
export interface ChainState {
  counter: number;
  previousHash: string;
}

export interface AdapterContext {
  connection: EInvoiceConnection;
  fetch: typeof fetch;
  /** Reserve the next counter / previous hash atomically (only adapters with `requiresChain`). */
  nextChain?: () => Promise<ChainState>;
  /** Persist the hash of the document just produced so the next invoice can chain to it. */
  commitChain?: (state: ChainState) => Promise<void>;
  now?: () => Date;
}

export interface EInvoiceAdapter {
  id: EInvoiceAdapterId;
  name: string;
  /** True when documents must be chained/sequenced at issue time. */
  requiresChain?: boolean;
  /** Build (and sign, where needed) the payload. Called at invoice issue. */
  prepare(doc: EInvoiceDocument, ctx: AdapterContext): Promise<PreparedEInvoice>;
  /** Send to the authority / network. Called by the outbox, with retries. */
  submit(doc: EInvoiceDocument, prepared: PreparedEInvoice, ctx: AdapterContext): Promise<SubmissionResult>;
}

export class AdapterConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AdapterConfigError";
  }
}

export function requireSecret(conn: EInvoiceConnection, key: string): string {
  const v = conn.secrets[key];
  if (!v) throw new AdapterConfigError(`Missing secret '${key}' for ${conn.adapter} (${conn.country}). Add it to the einvoice_connections secrets.`);
  return v;
}

export function requireConfig<T = string>(conn: EInvoiceConnection, key: string): T {
  const v = conn.config[key];
  if (v === undefined || v === null || v === "") throw new AdapterConfigError(`Missing setting '${key}' for ${conn.adapter} (${conn.country}).`);
  return v as T;
}

/** Map an HTTP status to a submission status. */
export function classifyHttp(status: number): SubmissionStatus {
  if (status >= 200 && status < 300) return "accepted";
  if (status === 408 || status === 429 || status >= 500) return "retryable_error";
  return "rejected";
}
