/**
 * ZATCA (Saudi Arabia) FATOORA e-invoicing adapter.
 *
 *  - KSA UBL 2.1 profile (standard 0100000 / simplified 0200000 invoices,
 *    credit 381 / debit 383 notes).
 *  - Invoice chaining: ICV (counter) + PIH (previous invoice hash).
 *  - Phase 1 QR (TLV tags 1-5) when no cryptographic keys are configured.
 *  - Phase 2: ECDSA secp256k1 signature, XAdES signed properties, QR tags 6-9.
 *  - API: compliance checks, clearance (B2B) and reporting (B2C).
 *
 * Onboarding (CSR -> compliance CSID -> compliance invoices -> production CSID)
 * is described in docs/tax-engine.md. Each EGS unit keeps its own chain.
 */
import { createHash, createPrivateKey, createSign, X509Certificate } from "node:crypto";
import { formatAmount } from "../../tax/money";
import type { TaxLineResult, TaxSummaryRow } from "../../tax/types";
import { addressXml, taxCategoryCode, UBL_NS, unitPrice } from "../ubl";
import {
  AdapterConfigError,
  classifyHttp,
  requireSecret,
  type AdapterContext,
  type EInvoiceAdapter,
  type EInvoiceDocument,
  type EInvoiceParty,
  type PreparedEInvoice,
  type SubmissionResult,
} from "../types";
import { el, opt, serialize, type XmlNode } from "../xml";

export const ZATCA_BASE_URLS = {
  sandbox: "https://gw-fatoora.zatca.gov.sa/e-invoicing/developer-portal",
  simulation: "https://gw-fatoora.zatca.gov.sa/e-invoicing/simulation",
  production: "https://gw-fatoora.zatca.gov.sa/e-invoicing/core",
} as const;

/** Hash of "0" used as PIH for the very first invoice of an EGS unit. */
export const ZATCA_FIRST_PIH = "NWZlY2ViNjZmZmM4NmYzOGQ5NTI3ODZjNmQ2OTZjNzljMmRiYzIzOWRkNGU5MWI0NjcyOWQ3M2EyN2ZiNTdlOQ==";

const NS_SIG = "urn:oasis:names:specification:ubl:schema:xsd:CommonSignatureComponents-2";
const NS_SAC = "urn:oasis:names:specification:ubl:schema:xsd:SignatureAggregateComponents-2";
const NS_SBC = "urn:oasis:names:specification:ubl:schema:xsd:SignatureBasicComponents-2";
const NS_DS = "http://www.w3.org/2000/09/xmldsig#";
const NS_XADES = "http://uri.etsi.org/01903/v1.3.2#";

// ---------------------------------------------------------------------------
// TLV QR
// ---------------------------------------------------------------------------
export function tlv(values: Array<string | Buffer>): string {
  const parts = values.map((v, i) => {
    const buf = Buffer.isBuffer(v) ? v : Buffer.from(v, "utf8");
    if (buf.length > 255) throw new Error(`ZATCA QR tag ${i + 1} too long (${buf.length} bytes)`);
    return Buffer.concat([Buffer.from([i + 1, buf.length]), buf]);
  });
  return Buffer.concat(parts).toString("base64");
}

export function decodeTlv(b64: string): Array<Buffer> {
  const buf = Buffer.from(b64, "base64");
  const out: Buffer[] = [];
  let i = 0;
  while (i < buf.length) {
    const tag = buf[i];
    const len = buf[i + 1];
    out[tag - 1] = buf.subarray(i + 2, i + 2 + len);
    i += 2 + len;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Exemption codes
// ---------------------------------------------------------------------------
function exemption(line: TaxLineResult | undefined, code: string): { code: string; reason: string } | undefined {
  if (code === "S") return undefined;
  const cat = line?.category;
  if (code === "Z") {
    if (line?.treatment === "zero_rated" && ["goods", "food", "books", "medicine"].includes(cat ?? "") && (line.legalNote ?? "").includes("export")) return { code: "VATEX-SA-32", reason: "Export of goods" };
    if (line?.treatment === "zero_rated") return { code: "VATEX-SA-33", reason: "Export of services" };
    if (cat === "medicine") return { code: "VATEX-SA-35", reason: "Medicines and medical equipment" };
    if (cat === "education") return { code: "VATEX-SA-EDU", reason: "Private education to citizen" };
    if (cat === "medical_services") return { code: "VATEX-SA-HEA", reason: "Private healthcare to citizen" };
    return { code: "VATEX-SA-33", reason: "Export of services" };
  }
  if (code === "E") return cat === "financial_services" ? { code: "VATEX-SA-29", reason: "Financial services mentioned in Article 29 of the VAT Regulations" } : { code: "VATEX-SA-30", reason: "Real estate transactions mentioned in Article 30 of the VAT Regulations" };
  return { code: "VATEX-SA-OOS", reason: line?.legalNote ?? "Not subject to VAT" };
}

// ---------------------------------------------------------------------------
// XML
// ---------------------------------------------------------------------------
const cat5305 = (id: string) => el("cbc:ID", { schemeAgencyID: "6", schemeID: "UN/ECE 5305" }, id);
const scheme5153 = () => el("cac:TaxScheme", el("cbc:ID", { schemeAgencyID: "6", schemeID: "UN/ECE 5153" }, "VAT"));

function zParty(p: EInvoiceParty, isSeller: boolean): XmlNode {
  return el(
    "cac:Party",
    p.registrationId ? el("cac:PartyIdentification", el("cbc:ID", { schemeID: p.registrationScheme ?? (isSeller ? "CRN" : "NAT") }, p.registrationId)) : undefined,
    addressXml(p),
    p.taxId ? el("cac:PartyTaxScheme", el("cbc:CompanyID", p.taxId), el("cac:TaxScheme", el("cbc:ID", "VAT"))) : el("cac:PartyTaxScheme", el("cac:TaxScheme", el("cbc:ID", "VAT"))),
    el("cac:PartyLegalEntity", el("cbc:RegistrationName", p.name)),
  );
}

export interface ZatcaBuildParts {
  icv: number;
  pih: string;
  qr?: string;
  signature?: XmlNode;
}

export function invoiceTypeName(doc: EInvoiceDocument): string {
  const kind = doc.kind === "simplified" ? "02" : "01";
  const exports = doc.kind === "standard" && doc.tax.lines.every((l) => l.treatment === "zero_rated" || l.treatment === "out_of_scope") && doc.buyer.address.country !== "SA" ? "1" : "0";
  return `${kind}00${exports}00`;
}

export function buildZatcaXml(doc: EInvoiceDocument, parts: ZatcaBuildParts, opts: { forHash?: boolean } = {}): string {
  if (doc.currency !== "SAR") throw new AdapterConfigError("ZATCA adapter currently issues invoices in SAR. Convert the invoice to SAR before issuing.");
  const tax = doc.tax;
  const cur = doc.currency;
  const amt = (v: number) => formatAmount(v, cur);
  const money = (name: string, v: number) => el(name, { currencyID: cur }, amt(v));
  const dt = new Date(doc.issueDateTime);
  const issueDate = dt.toISOString().slice(0, 10);
  const issueTime = dt.toISOString().slice(11, 19);
  const typeCode = doc.type === "credit_note" ? "381" : doc.type === "debit_note" ? "383" : "388";

  const subtotal = (row: TaxSummaryRow) => {
    const sample = tax.lines.find((l) => l.treatment === row.treatment);
    const code = taxCategoryCode(row.treatment, row.rate);
    const ex = exemption(sample, code);
    return el(
      "cac:TaxSubtotal",
      money("cbc:TaxableAmount", row.taxableAmount),
      money("cbc:TaxAmount", row.taxAmount),
      el("cac:TaxCategory", cat5305(code), el("cbc:Percent", row.rate.toFixed(2)), ex ? el("cbc:TaxExemptionReasonCode", ex.code) : undefined, ex ? el("cbc:TaxExemptionReason", ex.reason) : undefined, scheme5153()),
    );
  };

  const lines = tax.lines.map((l, i) => {
    const code = taxCategoryCode(l.treatment, l.rate);
    return el(
      "cac:InvoiceLine",
      el("cbc:ID", String(i + 1)),
      el("cbc:InvoicedQuantity", { unitCode: l.unitOfMeasure ?? "PCE" }, String(l.quantity)),
      money("cbc:LineExtensionAmount", l.netAmount),
      el("cac:TaxTotal", money("cbc:TaxAmount", l.taxAmount), money("cbc:RoundingAmount", l.grossAmount)),
      el("cac:Item", el("cbc:Name", l.description ?? "Item"), el("cac:ClassifiedTaxCategory", el("cbc:ID", code), el("cbc:Percent", l.rate.toFixed(2)), el("cac:TaxScheme", el("cbc:ID", "VAT")))),
      el("cac:Price", el("cbc:PriceAmount", { currencyID: cur }, unitPrice(l))),
    );
  });

  const embedded = (id: string, value: string) =>
    el("cac:AdditionalDocumentReference", el("cbc:ID", id), el("cac:Attachment", el("cbc:EmbeddedDocumentBinaryObject", { mimeCode: "text/plain" }, value)));

  const root = el(
    "Invoice",
    { xmlns: UBL_NS.invoice, "xmlns:cac": UBL_NS.cac, "xmlns:cbc": UBL_NS.cbc, "xmlns:ext": UBL_NS.ext },
    opts.forHash ? undefined : parts.signature,
    el("cbc:ProfileID", "reporting:1.0"),
    el("cbc:ID", doc.number),
    el("cbc:UUID", doc.uuid),
    el("cbc:IssueDate", issueDate),
    el("cbc:IssueTime", issueTime),
    el("cbc:InvoiceTypeCode", { name: invoiceTypeName(doc) }, typeCode),
    opt("cbc:Note", doc.note, { languageID: "en" }),
    el("cbc:DocumentCurrencyCode", cur),
    el("cbc:TaxCurrencyCode", "SAR"),
    doc.billingReference ? el("cac:BillingReference", el("cac:InvoiceDocumentReference", el("cbc:ID", doc.billingReference.number))) : undefined,
    el("cac:AdditionalDocumentReference", el("cbc:ID", "ICV"), el("cbc:UUID", String(parts.icv))),
    embedded("PIH", parts.pih),
    !opts.forHash && parts.qr ? embedded("QR", parts.qr) : undefined,
    opts.forHash || !parts.signature
      ? undefined
      : el("cac:Signature", el("cbc:ID", "urn:oasis:names:specification:ubl:signature:Invoice"), el("cbc:SignatureMethod", "urn:oasis:names:specification:ubl:dsig:enveloped:xades")),
    el("cac:AccountingSupplierParty", zParty(doc.seller, true)),
    el("cac:AccountingCustomerParty", doc.kind === "simplified" && !doc.buyer.name ? el("cac:Party") : zParty(doc.buyer, false)),
    el("cac:Delivery", el("cbc:ActualDeliveryDate", (doc.supplyDate ?? doc.issueDateTime).slice(0, 10))),
    el(
      "cac:PaymentMeans",
      el("cbc:PaymentMeansCode", doc.paymentMeansCode ?? "10"),
      doc.type !== "invoice" ? el("cbc:InstructionNote", doc.billingReference?.reason ?? "Adjustment") : undefined,
    ),
    el("cac:TaxTotal", money("cbc:TaxAmount", tax.totalTax)),
    el("cac:TaxTotal", money("cbc:TaxAmount", tax.totalTax), ...tax.summary.map(subtotal)),
    el(
      "cac:LegalMonetaryTotal",
      money("cbc:LineExtensionAmount", tax.subtotal),
      money("cbc:TaxExclusiveAmount", tax.subtotal),
      money("cbc:TaxInclusiveAmount", tax.total),
      money("cbc:AllowanceTotalAmount", 0),
      money("cbc:PrepaidAmount", 0),
      money("cbc:PayableAmount", tax.total),
    ),
    ...lines,
  );
  return opts.forHash ? serialize(root) : `<?xml version="1.0" encoding="UTF-8"?>\n${serialize(root)}`;
}

/** base64(SHA-256(canonical invoice without UBLExtensions, Signature and QR)). */
export function zatcaInvoiceHash(doc: EInvoiceDocument, parts: Pick<ZatcaBuildParts, "icv" | "pih">): string {
  return createHash("sha256").update(buildZatcaXml(doc, parts, { forHash: true }), "utf8").digest("base64");
}

// ---------------------------------------------------------------------------
// Phase 2 signing
// ---------------------------------------------------------------------------
function derSequenceChildren(der: Buffer): Buffer[] {
  // Minimal DER walker for the outer Certificate SEQUENCE.
  const readLen = (b: Buffer, o: number): [number, number] => {
    const first = b[o];
    if (first < 0x80) return [first, 1];
    const n = first & 0x7f;
    let len = 0;
    for (let i = 0; i < n; i++) len = (len << 8) | b[o + 1 + i];
    return [len, 1 + n];
  };
  const [outerLen, outerLenBytes] = readLen(der, 1);
  let off = 1 + outerLenBytes;
  const end = off + outerLen;
  const out: Buffer[] = [];
  while (off < end) {
    const [len, lb] = readLen(der, off + 1);
    out.push(der.subarray(off, off + 1 + lb + len));
    off += 1 + lb + len;
  }
  return out;
}

export interface ZatcaKeys {
  privateKeyPem: string;
  /** Base64 DER body of the CSID certificate (decoded binarySecurityToken). */
  certificateB64: string;
}

export function signZatca(invoiceHash: string, keys: ZatcaKeys, signingTime: Date) {
  const key = createPrivateKey(keys.privateKeyPem);
  const signer = createSign("sha256");
  signer.update(Buffer.from(invoiceHash, "base64"));
  const signatureValue = signer.sign(key, "base64");

  const certDer = Buffer.from(keys.certificateB64, "base64");
  const cert = new X509Certificate(certDer);
  const certHash = Buffer.from(createHash("sha256").update(keys.certificateB64).digest("hex")).toString("base64");
  const issuer = cert.issuer.split("\n").reverse().join(", ");
  const serial = BigInt("0x" + cert.serialNumber).toString(10);
  const publicKeyDer = cert.publicKey.export({ type: "spki", format: "der" }) as Buffer;
  const sigBitString = derSequenceChildren(certDer)[2];
  // BIT STRING: tag, length, unused-bits byte, then the signature.
  const lenByte = sigBitString[1];
  const header = lenByte < 0x80 ? 2 : 2 + (lenByte & 0x7f);
  const certificateSignature = sigBitString.subarray(header + 1);

  const ts = signingTime.toISOString().slice(0, 19);
  const dsAttr = { "xmlns:ds": NS_DS };
  const signedProps = el(
    "xades:SignedProperties",
    { "xmlns:xades": NS_XADES, Id: "xadesSignedProperties" },
    el(
      "xades:SignedSignatureProperties",
      el("xades:SigningTime", ts),
      el(
        "xades:SigningCertificate",
        el(
          "xades:Cert",
          el("xades:CertDigest", el("ds:DigestMethod", { ...dsAttr, Algorithm: "http://www.w3.org/2001/04/xmlenc#sha256" }), el("ds:DigestValue", dsAttr, certHash)),
          el("xades:IssuerSerial", el("ds:X509IssuerName", dsAttr, issuer), el("ds:X509SerialNumber", dsAttr, serial)),
        ),
      ),
    ),
  );
  const signedPropsHash = Buffer.from(createHash("sha256").update(serialize(signedProps)).digest("hex")).toString("base64");

  const xpath = (x: string) => el("ds:Transform", { Algorithm: "http://www.w3.org/TR/1999/REC-xpath-19991116" }, el("ds:XPath", x));
  const signature = el(
    "ext:UBLExtensions",
    el(
      "ext:UBLExtension",
      el("ext:ExtensionURI", "urn:oasis:names:specification:ubl:dsig:enveloped:xades"),
      el(
        "ext:ExtensionContent",
        el(
          "sig:UBLDocumentSignatures",
          { "xmlns:sig": NS_SIG, "xmlns:sac": NS_SAC, "xmlns:sbc": NS_SBC },
          el(
            "sac:SignatureInformation",
            el("cbc:ID", "urn:oasis:names:specification:ubl:signature:1"),
            el("sbc:ReferencedSignatureID", "urn:oasis:names:specification:ubl:signature:Invoice"),
            el(
              "ds:Signature",
              { "xmlns:ds": NS_DS, Id: "signature" },
              el(
                "ds:SignedInfo",
                el("ds:CanonicalizationMethod", { Algorithm: "http://www.w3.org/2006/12/xml-c14n11" }),
                el("ds:SignatureMethod", { Algorithm: "http://www.w3.org/2001/04/xmldsig-more#ecdsa-sha256" }),
                el(
                  "ds:Reference",
                  { Id: "invoiceSignedData", URI: "" },
                  el(
                    "ds:Transforms",
                    xpath("not(//ancestor-or-self::ext:UBLExtensions)"),
                    xpath("not(//ancestor-or-self::cac:Signature)"),
                    xpath("not(//ancestor-or-self::cac:AdditionalDocumentReference[cbc:ID='QR'])"),
                    el("ds:Transform", { Algorithm: "http://www.w3.org/2006/12/xml-c14n11" }),
                  ),
                  el("ds:DigestMethod", { Algorithm: "http://www.w3.org/2001/04/xmlenc#sha256" }),
                  el("ds:DigestValue", invoiceHash),
                ),
                el(
                  "ds:Reference",
                  { Type: "http://www.w3.org/2000/09/xmldsig#SignatureProperties", URI: "#xadesSignedProperties" },
                  el("ds:DigestMethod", { Algorithm: "http://www.w3.org/2001/04/xmlenc#sha256" }),
                  el("ds:DigestValue", signedPropsHash),
                ),
              ),
              el("ds:SignatureValue", signatureValue),
              el("ds:KeyInfo", el("ds:X509Data", el("ds:X509Certificate", keys.certificateB64))),
              el("ds:Object", el("xades:QualifyingProperties", { "xmlns:xades": NS_XADES, Target: "signature" }, signedProps)),
            ),
          ),
        ),
      ),
    ),
  );
  return { signature, signatureValue, publicKeyDer, certificateSignature };
}

// ---------------------------------------------------------------------------
// Adapter
// ---------------------------------------------------------------------------
export function buildZatcaQr(doc: EInvoiceDocument, extra?: { hash: string; signatureValue: string; publicKeyDer: Buffer; certificateSignature: Buffer }): string {
  const ts = new Date(doc.issueDateTime).toISOString().slice(0, 19);
  const base: Array<string | Buffer> = [doc.seller.name, doc.seller.taxId ?? "", ts, formatAmount(doc.tax.total, "SAR"), formatAmount(doc.tax.totalTax, "SAR")];
  if (!extra) return tlv(base);
  const tags: Array<string | Buffer> = [...base, extra.hash, extra.signatureValue, extra.publicKeyDer];
  if (doc.kind === "simplified") tags.push(extra.certificateSignature);
  return tlv(tags);
}

export const zatcaAdapter: EInvoiceAdapter = {
  id: "zatca",
  name: "ZATCA FATOORA (Saudi Arabia)",
  requiresChain: true,

  async prepare(doc, ctx) {
    if (!ctx.nextChain || !ctx.commitChain) throw new AdapterConfigError("ZATCA requires invoice chaining (ICV/PIH) state.");
    const chain = await ctx.nextChain();
    const icv = chain.counter;
    const pih = chain.previousHash || ZATCA_FIRST_PIH;
    const hash = zatcaInvoiceHash(doc, { icv, pih });

    const privateKeyPem = ctx.connection.secrets.privateKey;
    const certificateB64 = ctx.connection.secrets.certificate;
    let xml: string;
    let qr: string;
    if (privateKeyPem && certificateB64) {
      const signed = signZatca(hash, { privateKeyPem, certificateB64 }, ctx.now?.() ?? new Date());
      qr = buildZatcaQr(doc, { hash, ...signed });
      xml = buildZatcaXml(doc, { icv, pih, qr, signature: signed.signature });
    } else {
      // Phase 1 (generation only): TLV QR with tags 1-5, no cryptographic stamp.
      qr = buildZatcaQr(doc);
      xml = buildZatcaXml(doc, { icv, pih, qr });
    }
    await ctx.commitChain({ counter: icv, previousHash: hash });
    return {
      adapter: "zatca",
      format: "zatca-ubl-xml",
      payload: xml,
      contentType: "application/xml",
      hash,
      qrCode: qr,
      counter: icv,
      previousHash: pih,
      meta: { phase: privateKeyPem ? 2 : 1, invoiceType: invoiceTypeName(doc) },
    } satisfies PreparedEInvoice;
  },

  async submit(doc, prepared, ctx): Promise<SubmissionResult> {
    const conn = ctx.connection;
    if (!conn.secrets.privateKey) {
      return { status: "not_required", messages: ["Phase 1 only: invoice generated with QR; no submission to ZATCA."] };
    }
    const token = requireSecret(conn, "binarySecurityToken");
    const secret = requireSecret(conn, "secret");
    const base = conn.config.baseUrl ?? ZATCA_BASE_URLS[conn.environment] ?? ZATCA_BASE_URLS.sandbox;
    const compliance = conn.config.mode === "compliance";
    const clearance = doc.kind === "standard";
    const path = compliance ? "/compliance/invoices" : clearance ? "/invoices/clearance/single" : "/invoices/reporting/single";

    const send = (p: string, clearanceStatus: "0" | "1") =>
      ctx.fetch(base + p, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          "Accept-Language": "en",
          "Accept-Version": "V2",
          ...(compliance ? {} : { "Clearance-Status": clearanceStatus }),
          Authorization: "Basic " + Buffer.from(`${token}:${secret}`).toString("base64"),
        },
        body: JSON.stringify({ invoiceHash: prepared.hash, uuid: doc.uuid, invoice: Buffer.from(prepared.payload, "utf8").toString("base64") }),
      });

    let res = await send(path, clearance ? "1" : "0");
    // 303: clearance is switched off by ZATCA, report instead.
    if (res.status === 303 && clearance) res = await send("/invoices/reporting/single", "0");

    const body: any = await res.json().catch(() => ({}));
    const v = body?.validationResults ?? {};
    const messages: string[] = [
      ...(v.errorMessages ?? []).map((m: any) => `ERROR ${m.code}: ${m.message}`),
      ...(v.warningMessages ?? []).map((m: any) => `WARNING ${m.code}: ${m.message}`),
    ];
    let status = classifyHttp(res.status);
    if (res.status === 202) status = "accepted_with_warnings";
    if (res.status === 401) {
      status = "rejected";
      messages.push("ZATCA rejected the CSID credentials (401). Renew the CSID and update the connection secrets.");
    }
    const cleared = body?.clearedInvoice ? Buffer.from(body.clearedInvoice, "base64").toString("utf8") : undefined;
    const clearedQr = cleared?.match(/<cbc:ID>QR<\/cbc:ID>[\s\S]*?<cbc:EmbeddedDocumentBinaryObject[^>]*>([^<]+)</)?.[1];
    return {
      status,
      httpStatus: res.status,
      authorityReference: body?.clearanceStatus ?? body?.reportingStatus ?? v.status,
      clearedDocument: cleared,
      qrCode: clearedQr ?? prepared.qrCode,
      messages,
      raw: body,
    };
  },
};
