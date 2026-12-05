/**
 * Pakistan FBR adapters.
 *
 *  - fbr_di  : FBR Digital Invoicing (DI) API for sales-tax registered persons.
 *              Returns an FBR invoice number that must be printed with a QR
 *              code and the DI logo on the invoice.
 *  - fbr_pos : FBR POS integration (Tier-1 retailers), via the cloud endpoint
 *              or the locally installed IMS fiscal component.
 */
import { formatAmount } from "../../tax/money";
import {
  classifyHttp,
  requireSecret,
  type EInvoiceAdapter,
  type EInvoiceDocument,
  type SubmissionResult,
} from "../types";

export const FBR_DI_URLS = {
  sandbox: { post: "https://gw.fbr.gov.pk/di_data/v1/di/postinvoicedata_sb", validate: "https://gw.fbr.gov.pk/di_data/v1/di/validateinvoicedata_sb" },
  production: { post: "https://gw.fbr.gov.pk/di_data/v1/di/postinvoicedata", validate: "https://gw.fbr.gov.pk/di_data/v1/di/validateinvoicedata" },
};

export const FBR_POS_URLS = {
  sandbox: "https://esp.fbr.gov.pk:8244/FBR/v1/api/Live/PostData",
  production: "https://gw.fbr.gov.pk/imsp/v1/api/Live/PostData",
  local: "http://localhost:8524/api/IMSFiscal/GetInvoiceNumberByModel",
};

const PROVINCE_NAMES: Record<string, string> = {
  PB: "PUNJAB",
  SD: "SINDH",
  KP: "KHYBER PAKHTUNKHWA",
  BA: "BALOCHISTAN",
  IS: "CAPITAL TERRITORY",
  GB: "GILGIT BALTISTAN",
  AJK: "AZAD JAMMU AND KASHMIR",
};

const province = (code?: string) => (code ? PROVINCE_NAMES[code.toUpperCase()] ?? code.toUpperCase() : "");

/** FBR "saleType" for a line, from the engine's band/treatment. */
function saleType(line: EInvoiceDocument["tax"]["lines"][number]): string {
  if (line.treatment === "exempt") return "Exempt goods";
  if (line.treatment === "zero_rated") return "Goods at zero-rate";
  if (!["goods", "food", "books", "medicine"].includes(line.category)) return "Services";
  return "Goods at standard rate (default)";
}

export function buildFbrDiPayload(doc: EInvoiceDocument, opts: { scenarioId?: string } = {}) {
  const cur = doc.currency;
  const f = (v: number) => Number(formatAmount(v, cur));
  return {
    invoiceType: doc.type === "debit_note" ? "Debit Note" : "Sale Invoice",
    invoiceDate: doc.issueDateTime.slice(0, 10),
    sellerNTNCNIC: (doc.seller.taxId ?? doc.seller.registrationId ?? "").replace(/\D/g, ""),
    sellerBusinessName: doc.seller.name,
    sellerProvince: province(doc.seller.address.region),
    sellerAddress: [doc.seller.address.street, doc.seller.address.city].filter(Boolean).join(", "),
    buyerNTNCNIC: (doc.buyer.taxId ?? doc.buyer.registrationId ?? "").replace(/\D/g, ""),
    buyerBusinessName: doc.buyer.name,
    buyerProvince: province(doc.buyer.address.region),
    buyerAddress: [doc.buyer.address.street, doc.buyer.address.city].filter(Boolean).join(", "),
    buyerRegistrationType: doc.buyer.taxId ? "Registered" : "Unregistered",
    invoiceRefNo: doc.billingReference?.number ?? "",
    ...(opts.scenarioId ? { scenarioId: opts.scenarioId } : {}),
    items: doc.tax.lines.map((l) => {
      const main = l.components.filter((c) => c.code !== "FURTHER_TAX");
      const further = l.components.find((c) => c.code === "FURTHER_TAX");
      const mainRate = main.reduce((s, c) => s + c.rate, 0);
      return {
        hsCode: l.itemCode ?? "",
        productDescription: l.description ?? "",
        rate: l.treatment === "exempt" ? "Exempt" : `${mainRate}%`,
        uoM: l.unitOfMeasure ?? "Numbers, pieces, units",
        quantity: l.quantity,
        totalValues: f(l.grossAmount),
        valueSalesExcludingST: f(l.netAmount),
        fixedNotifiedValueOrRetailPrice: 0,
        salesTaxApplicable: f(main.reduce((s, c) => s + c.amount, 0)),
        salesTaxWithheldAtSource: 0,
        extraTax: "",
        furtherTax: f(further?.amount ?? 0),
        sroScheduleNo: "",
        fedPayable: 0,
        discount: 0,
        saleType: saleType(l),
        sroItemSerialNo: "",
      };
    }),
  };
}

export const fbrDiAdapter: EInvoiceAdapter = {
  id: "fbr_di",
  name: "FBR Digital Invoicing (Pakistan)",

  async prepare(doc, ctx) {
    const payload = buildFbrDiPayload(doc, { scenarioId: ctx.connection.environment === "production" ? undefined : ctx.connection.config.scenarioId ?? "SN001" });
    return { adapter: "fbr_di", format: "fbr-di-json", payload: JSON.stringify(payload), contentType: "application/json" };
  },

  async submit(doc, prepared, ctx): Promise<SubmissionResult> {
    const token = requireSecret(ctx.connection, "token");
    const urls = ctx.connection.environment === "production" ? FBR_DI_URLS.production : FBR_DI_URLS.sandbox;
    const res = await ctx.fetch(ctx.connection.config.url ?? urls.post, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: prepared.payload,
    });
    const body: any = await res.json().catch(() => ({}));
    const vr = body?.validationResponse ?? {};
    const itemErrors: string[] = (vr.invoiceStatuses ?? []).filter((s: any) => s.statusCode !== "00").map((s: any) => `Item ${s.itemSNo}: ${s.error}`);
    let status = classifyHttp(res.status);
    if (status === "accepted" && vr.statusCode && vr.statusCode !== "00") status = "rejected";
    const fbrNumber: string | undefined = body?.invoiceNumber || undefined;
    return {
      status,
      httpStatus: res.status,
      authorityReference: fbrNumber,
      // FBR requires the FBR invoice number encoded as a QR code (v2.0, 25x25) printed with the DI logo.
      qrCode: fbrNumber,
      messages: [vr.error, ...itemErrors].filter(Boolean),
      raw: body,
    };
  },
};

export function buildFbrPosPayload(doc: EInvoiceDocument, posId: number) {
  const cur = doc.currency;
  const f = (v: number) => Number(formatAmount(v, cur));
  const furtherTotal = doc.tax.lines.reduce((s, l) => s + (l.components.find((c) => c.code === "FURTHER_TAX")?.amount ?? 0), 0);
  return {
    InvoiceNumber: "",
    POSID: posId,
    USIN: doc.number,
    DateTime: doc.issueDateTime.replace("T", " ").slice(0, 19),
    BuyerNTN: doc.buyer.taxId ?? "",
    BuyerCNIC: doc.buyer.registrationScheme === "CNIC" ? doc.buyer.registrationId ?? "" : "",
    BuyerName: doc.buyer.name ?? "",
    BuyerPhoneNumber: doc.buyer.phone ?? "",
    TotalBillAmount: f(doc.tax.total),
    TotalQuantity: doc.tax.lines.reduce((s, l) => s + l.quantity, 0),
    TotalSaleValue: f(doc.tax.subtotal),
    TotalTaxCharged: f(doc.tax.totalTax),
    Discount: 0,
    FurtherTax: f(furtherTotal),
    PaymentMode: Number(doc.paymentMeansCode ?? 1),
    RefUSIN: doc.billingReference?.number ?? null,
    InvoiceType: doc.type === "credit_note" ? 3 : doc.type === "debit_note" ? 2 : 1,
    Items: doc.tax.lines.map((l, i) => ({
      ItemCode: l.id ?? String(i + 1),
      ItemName: l.description ?? "",
      Quantity: l.quantity,
      PCTCode: l.itemCode ?? "",
      TaxRate: l.rate,
      SaleValue: f(l.netAmount),
      TotalAmount: f(l.grossAmount),
      TaxCharged: f(l.taxAmount),
      Discount: 0,
      FurtherTax: f(l.components.find((c) => c.code === "FURTHER_TAX")?.amount ?? 0),
      InvoiceType: doc.type === "credit_note" ? 3 : doc.type === "debit_note" ? 2 : 1,
      RefUSIN: doc.billingReference?.number ?? null,
    })),
  };
}

export const fbrPosAdapter: EInvoiceAdapter = {
  id: "fbr_pos",
  name: "FBR POS Integration (Pakistan, Tier-1 retail)",

  async prepare(doc, ctx) {
    const posId = Number(ctx.connection.config.posId ?? 0);
    return { adapter: "fbr_pos", format: "fbr-pos-json", payload: JSON.stringify(buildFbrPosPayload(doc, posId)), contentType: "application/json" };
  },

  async submit(_doc, prepared, ctx): Promise<SubmissionResult> {
    const env = ctx.connection.config.useLocalFiscalComponent ? "local" : ctx.connection.environment === "production" ? "production" : "sandbox";
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (env !== "local") headers.Authorization = `Bearer ${requireSecret(ctx.connection, "token")}`;
    const res = await ctx.fetch(ctx.connection.config.url ?? FBR_POS_URLS[env], { method: "POST", headers, body: prepared.payload });
    const body: any = await res.json().catch(() => ({}));
    let status = classifyHttp(res.status);
    if (status === "accepted" && body?.Code && String(body.Code) !== "100") status = "rejected";
    return {
      status,
      httpStatus: res.status,
      authorityReference: body?.InvoiceNumber,
      qrCode: body?.InvoiceNumber,
      messages: [body?.Response, body?.Errors].filter(Boolean).map(String),
      raw: body,
    };
  },
};
