/**
 * India GST e-invoicing: Invoice Registration Portal (IRP).
 *
 * Builds the e-invoice JSON (schema v1.1) and registers it with the IRP to
 * obtain the IRN, acknowledgement number, signed invoice and signed QR code.
 * Works against the NIC IRP direct API (or a GSP exposing the same contract):
 * auth payload RSA-encrypted with the IRP public key, invoice payload
 * AES-256-ECB encrypted with the session key (SEK).
 */
import { createCipheriv, createDecipheriv, publicEncrypt, randomBytes, constants } from "node:crypto";
import { formatAmount } from "../../tax/money";
import { requireConfig, requireSecret, type EInvoiceAdapter, type EInvoiceDocument, type SubmissionResult } from "../types";

/** ISO 3166-2:IN subdivision -> GST state code. */
export const IN_GST_STATE_CODES: Record<string, string> = {
  JK: "01", HP: "02", PB: "03", CH: "04", UK: "05", UT: "05", HR: "06", DL: "07", RJ: "08", UP: "09",
  BR: "10", SK: "11", AR: "12", NL: "13", MN: "14", MZ: "15", TR: "16", ML: "17", AS: "18", WB: "19",
  JH: "20", OR: "21", OD: "21", CT: "22", CG: "22", MP: "23", GJ: "24", DH: "26", DN: "26", DD: "26",
  MH: "27", KA: "29", GA: "30", LD: "31", KL: "32", TN: "33", PY: "34", AN: "35", TG: "36", TS: "36",
  AP: "37", LA: "38",
};

export const IRP_SANDBOX = "https://einv-apisandbox.nic.in";

function stateCode(region?: string, gstin?: string): string {
  if (gstin && /^\d{2}/.test(gstin)) return gstin.slice(0, 2);
  return (region && IN_GST_STATE_CODES[region.toUpperCase()]) || "96";
}

const ddmmyyyy = (iso: string) => {
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}/${y}`;
};

export function buildIrpPayload(doc: EInvoiceDocument) {
  const cur = doc.currency;
  const n = (v: number) => Number(formatAmount(v, cur));
  const exportSale = doc.buyer.address.country !== "IN";
  const anyTax = doc.tax.totalTax > 0;
  const comp = (l: (typeof doc.tax.lines)[number], code: string) => l.components.find((c) => c.code === code)?.amount ?? 0;
  const sum = (code: string) => doc.tax.lines.reduce((s, l) => s + comp(l, code), 0);
  const sellerStcd = stateCode(doc.seller.address.region, doc.seller.taxId);
  const buyerStcd = exportSale ? "96" : stateCode(doc.buyer.address.region, doc.buyer.taxId);

  return {
    Version: "1.1",
    TranDtls: {
      TaxSch: "GST",
      SupTyp: exportSale ? (anyTax ? "EXPWP" : "EXPWOP") : "B2B",
      RegRev: doc.tax.lines.some((l) => l.treatment === "reverse_charge") ? "Y" : "N",
      IgstOnIntra: "N",
    },
    DocDtls: { Typ: doc.type === "credit_note" ? "CRN" : doc.type === "debit_note" ? "DBN" : "INV", No: doc.number, Dt: ddmmyyyy(doc.issueDateTime) },
    SellerDtls: {
      Gstin: doc.seller.taxId,
      LglNm: doc.seller.name,
      Addr1: doc.seller.address.street ?? "",
      Loc: doc.seller.address.city ?? "",
      Pin: Number(doc.seller.address.postalCode ?? 0),
      Stcd: sellerStcd,
      Em: doc.seller.email,
    },
    BuyerDtls: {
      Gstin: exportSale ? "URP" : doc.buyer.taxId,
      LglNm: doc.buyer.name,
      Pos: buyerStcd,
      Addr1: doc.buyer.address.street ?? "",
      Loc: doc.buyer.address.city ?? "",
      Pin: exportSale ? 999999 : Number(doc.buyer.address.postalCode ?? 0),
      Stcd: buyerStcd,
      Em: doc.buyer.email,
    },
    ItemList: doc.tax.lines.map((l, i) => ({
      SlNo: String(i + 1),
      PrdDesc: l.description ?? "",
      IsServc: ["goods", "food", "books", "medicine"].includes(l.category) ? "N" : "Y",
      HsnCd: l.itemCode ?? "",
      Qty: l.quantity,
      Unit: l.unitOfMeasure ?? "NOS",
      UnitPrice: n(l.netAmount / (l.quantity || 1)),
      TotAmt: n(l.netAmount),
      Discount: 0,
      AssAmt: n(l.netAmount),
      GstRt: l.rate,
      IgstAmt: n(comp(l, "IGST")),
      CgstAmt: n(comp(l, "CGST")),
      SgstAmt: n(comp(l, "SGST")),
      CesRt: 0,
      CesAmt: 0,
      TotItemVal: n(l.grossAmount),
    })),
    ValDtls: {
      AssVal: n(doc.tax.subtotal),
      CgstVal: n(sum("CGST")),
      SgstVal: n(sum("SGST")),
      IgstVal: n(sum("IGST")),
      CesVal: 0,
      Discount: 0,
      OthChrg: 0,
      RndOffAmt: 0,
      TotInvVal: n(doc.tax.total),
    },
    ...(exportSale ? { ExpDtls: { CntCode: doc.buyer.address.country, ForCur: cur === "INR" ? undefined : cur } } : {}),
    ...(doc.billingReference ? { RefDtls: { PrecDocDtls: [{ InvNo: doc.billingReference.number, InvDt: ddmmyyyy(doc.billingReference.issueDate ?? doc.issueDateTime) }] } } : {}),
  };
}

const aesEcb = (key: Buffer, data: Buffer, decrypt = false) => {
  const c = decrypt ? createDecipheriv("aes-256-ecb", key, null) : createCipheriv("aes-256-ecb", key, null);
  return Buffer.concat([c.update(data), c.final()]);
};

export const indiaIrpAdapter: EInvoiceAdapter = {
  id: "india_irp",
  name: "India GST e-invoice (IRP)",

  async prepare(doc) {
    return { adapter: "india_irp", format: "irp-json", payload: JSON.stringify(buildIrpPayload(doc)), contentType: "application/json" };
  },

  async submit(doc, prepared, ctx): Promise<SubmissionResult> {
    const conn = ctx.connection;
    const base: string = conn.config.baseUrl ?? (conn.environment === "production" ? requireConfig(conn, "baseUrl") : IRP_SANDBOX);
    const clientId = requireSecret(conn, "clientId");
    const clientSecret = requireSecret(conn, "clientSecret");
    const userName = requireSecret(conn, "userName");
    const password = requireSecret(conn, "password");
    const irpPublicKey = requireSecret(conn, "irpPublicKey");
    const gstin = doc.seller.taxId ?? "";

    // 1. Authenticate
    const appKey = randomBytes(32);
    const authPlain = JSON.stringify({ UserName: userName, Password: password, AppKey: appKey.toString("base64"), ForceRefreshAccessToken: false });
    const authData = publicEncrypt({ key: irpPublicKey, padding: constants.RSA_PKCS1_PADDING }, Buffer.from(authPlain)).toString("base64");
    const authRes = await ctx.fetch(`${base}/eivital/v1.04/auth`, {
      method: "POST",
      headers: { "Content-Type": "application/json", client_id: clientId, client_secret: clientSecret, gstin },
      body: JSON.stringify({ Data: authData }),
    });
    const auth: any = await authRes.json().catch(() => ({}));
    if (auth?.Status !== 1 && auth?.Status !== "1") {
      return { status: authRes.status >= 500 ? "retryable_error" : "rejected", httpStatus: authRes.status, messages: ["IRP authentication failed", JSON.stringify(auth?.ErrorDetails ?? auth)], raw: auth };
    }
    const sek = aesEcb(appKey, Buffer.from(auth.Data.Sek, "base64"), true);

    // 2. Generate IRN
    const res = await ctx.fetch(`${base}/eicore/v1.03/Invoice`, {
      method: "POST",
      headers: { "Content-Type": "application/json", client_id: clientId, client_secret: clientSecret, Gstin: gstin, user_name: userName, AuthToken: auth.Data.AuthToken },
      body: JSON.stringify({ Data: aesEcb(sek, Buffer.from(prepared.payload)).toString("base64") }),
    });
    const body: any = await res.json().catch(() => ({}));
    if (body?.Status === 1 || body?.Status === "1") {
      const data = JSON.parse(aesEcb(sek, Buffer.from(body.Data, "base64"), true).toString("utf8"));
      return { status: "accepted", httpStatus: res.status, authorityReference: data.Irn, clearedDocument: data.SignedInvoice, qrCode: data.SignedQRCode, messages: [`Ack ${data.AckNo} at ${data.AckDt}`], raw: { ...body, Data: data } };
    }
    const errors: any[] = body?.ErrorDetails ?? [];
    const duplicate = errors.find((e) => String(e.ErrorCode) === "2150");
    return {
      status: duplicate ? "accepted_with_warnings" : res.status >= 500 ? "retryable_error" : "rejected",
      httpStatus: res.status,
      authorityReference: duplicate ? body?.InfoDtls?.[0]?.Desc?.Irn : undefined,
      messages: errors.map((e) => `${e.ErrorCode}: ${e.ErrorMessage}`),
      raw: body,
    };
  },
};
