/**
 * Generic adapters:
 *
 *  - peppol     : sends UBL (Peppol BIS Billing 3.0) through a certified Peppol
 *                 Access Point provider. Used for BE, DE, AU, NZ, SG, JP, AE ...
 *  - aggregator : the fallback mechanism for every country Mojou does not
 *                 connect to natively (IT SDI, PL KSeF, MX CFDI, TR e-Fatura,
 *                 EG ETA, CO DIAN, MY MyInvois, ...). Mojou sends the canonical
 *                 invoice + UBL to a global e-invoicing provider, which maps it
 *                 to the national format, submits it, and returns the authority
 *                 reference / QR / stamped document.
 *  - pdf_only   : countries without an e-invoicing mandate.
 *
 * Both HTTP adapters are idempotent: the invoice UUID is sent as the
 * Idempotency-Key, so the outbox can safely re-send to poll async results.
 */
import { buildUblInvoice } from "../ubl";
import {
  classifyHttp,
  requireConfig,
  requireSecret,
  type EInvoiceAdapter,
  type SubmissionResult,
  type SubmissionStatus,
} from "../types";

function normaliseStatus(s: unknown, http: number): SubmissionStatus {
  const v = String(s ?? "").toLowerCase();
  if (["accepted", "cleared", "reported", "delivered", "sent", "valid", "registered"].includes(v)) return "accepted";
  if (["accepted_with_warnings", "warning"].includes(v)) return "accepted_with_warnings";
  if (["pending", "processing", "queued", "submitted", "in_progress"].includes(v)) return "pending";
  if (["rejected", "invalid", "refused", "failed", "error"].includes(v)) return "rejected";
  return classifyHttp(http);
}

function authHeaders(conn: { config: Record<string, any>; secrets: Record<string, string> }): Record<string, string> {
  const header: string = conn.config.authHeader ?? "Authorization";
  const scheme: string = conn.config.authScheme ?? "Bearer";
  const key = requireSecret(conn as any, "apiKey");
  return { [header]: scheme ? `${scheme} ${key}` : key };
}

export const peppolAdapter: EInvoiceAdapter = {
  id: "peppol",
  name: "Peppol network (via access point)",

  async prepare(doc) {
    return { adapter: "peppol", format: "ubl-xml", payload: buildUblInvoice(doc), contentType: "application/xml" };
  },

  async submit(doc, prepared, ctx): Promise<SubmissionResult> {
    const conn = ctx.connection;
    if (!doc.buyer.peppolId) {
      return { status: "rejected", messages: ["Buyer has no Peppol participant ID (e.g. 0208:0123456789). Add it to the customer record or look it up in the Peppol directory."] };
    }
    const apiUrl: string = requireConfig(conn, "apiUrl");
    const style: "envelope" | "raw" = conn.config.requestStyle ?? "envelope";
    const credit = doc.type === "credit_note";
    const documentTypeId = credit
      ? "urn:oasis:names:specification:ubl:schema:xsd:CreditNote-2::CreditNote##urn:cen.eu:en16931:2017#compliant#urn:fdc:peppol.eu:2017:poacc:billing:3.0::2.1"
      : "urn:oasis:names:specification:ubl:schema:xsd:Invoice-2::Invoice##urn:cen.eu:en16931:2017#compliant#urn:fdc:peppol.eu:2017:poacc:billing:3.0::2.1";
    const sender = doc.seller.peppolId ?? conn.config.senderId;
    const headers: Record<string, string> = { ...authHeaders(conn), "Idempotency-Key": doc.uuid };
    const res =
      style === "raw"
        ? await ctx.fetch(apiUrl, {
            method: "POST",
            headers: { ...headers, "Content-Type": "application/xml", "X-Peppol-Sender": sender, "X-Peppol-Receiver": doc.buyer.peppolId, "X-Peppol-Document-Type": documentTypeId },
            body: prepared.payload,
          })
        : await ctx.fetch(apiUrl, {
            method: "POST",
            headers: { ...headers, "Content-Type": "application/json" },
            body: JSON.stringify({
              sender,
              receiver: doc.buyer.peppolId,
              documentTypeId,
              processId: "urn:fdc:peppol.eu:2017:poacc:billing:01:1.0",
              format: "ubl",
              document: Buffer.from(prepared.payload).toString("base64"),
              reference: doc.number,
            }),
          });
    const body: any = await res.json().catch(() => ({}));
    return {
      status: normaliseStatus(body?.status, res.status),
      httpStatus: res.status,
      authorityReference: body?.id ?? body?.guid ?? body?.transmissionId,
      messages: [].concat(body?.errors ?? body?.messages ?? []).map((m: any) => (typeof m === "string" ? m : JSON.stringify(m))),
      raw: body,
    };
  },
};

export const aggregatorAdapter: EInvoiceAdapter = {
  id: "aggregator",
  name: "E-invoicing provider (all other countries)",

  async prepare(doc) {
    let ubl: string | undefined;
    try {
      ubl = buildUblInvoice(doc);
    } catch {
      ubl = undefined;
    }
    const payload = { country: doc.seller.address.country, environment: undefined, document: doc, ubl: ubl ? Buffer.from(ubl).toString("base64") : undefined };
    return { adapter: "aggregator", format: "canonical-json", payload: JSON.stringify(payload), contentType: "application/json" };
  },

  async submit(doc, prepared, ctx): Promise<SubmissionResult> {
    const conn = ctx.connection;
    const apiUrl: string = requireConfig(conn, "apiUrl");
    const payload = JSON.parse(prepared.payload);
    payload.environment = conn.environment;
    payload.countryProfile = conn.config.countryProfile ?? doc.seller.address.country;
    const res = await ctx.fetch(apiUrl, {
      method: "POST",
      headers: { ...authHeaders(conn), "Content-Type": "application/json", "Idempotency-Key": doc.uuid },
      body: JSON.stringify(payload),
    });
    const body: any = await res.json().catch(() => ({}));
    return {
      status: normaliseStatus(body?.status, res.status),
      httpStatus: res.status,
      authorityReference: body?.authorityReference ?? body?.id,
      clearedDocument: body?.document,
      qrCode: body?.qrCode,
      messages: [].concat(body?.messages ?? body?.errors ?? []).map((m: any) => (typeof m === "string" ? m : JSON.stringify(m))),
      raw: body,
    };
  },
};

export const pdfOnlyAdapter: EInvoiceAdapter = {
  id: "pdf_only",
  name: "No e-invoicing mandate (PDF invoice)",
  async prepare(doc) {
    return { adapter: "pdf_only", format: "pdf", payload: JSON.stringify({ number: doc.number }), contentType: "application/json" };
  },
  async submit() {
    return { status: "not_required", messages: [] };
  },
};

export const ukMtdInvoiceAdapter: EInvoiceAdapter = {
  ...pdfOnlyAdapter,
  id: "uk_mtd",
  name: "UK (no invoice clearance; VAT returns via MTD)",
};
