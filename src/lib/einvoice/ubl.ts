/**
 * UBL 2.1 invoice / credit note generator, Peppol BIS Billing 3.0 (EN 16931)
 * profile by default. Used directly for Peppol countries (BE, DE, AU, NZ, SG,
 * JP PINT, AE ...) and as the structured payload handed to aggregators for
 * clearance countries Mojou does not connect to natively.
 */
import { formatAmount, roundTo } from "../tax/money";
import type { TaxLineResult, TaxTreatment } from "../tax/types";
import type { EInvoiceDocument, EInvoiceParty } from "./types";
import { el, opt, xmlDocument, type XmlNode } from "./xml";

export const UBL_NS = {
  invoice: "urn:oasis:names:specification:ubl:schema:xsd:Invoice-2",
  creditNote: "urn:oasis:names:specification:ubl:schema:xsd:CreditNote-2",
  cac: "urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2",
  cbc: "urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2",
  ext: "urn:oasis:names:specification:ubl:schema:xsd:CommonExtensionComponents-2",
};

/** UNCL5305 tax category code for a treatment. */
export function taxCategoryCode(treatment: TaxTreatment, rate: number, isIntraEuGoods = false): string {
  switch (treatment) {
    case "taxable":
      return rate > 0 ? "S" : "Z";
    case "zero_rated":
      return isIntraEuGoods ? "K" : "Z";
    case "exempt":
      return "E";
    case "reverse_charge":
      return isIntraEuGoods ? "K" : "AE";
    default:
      return "O";
  }
}

const isIntraEuGoodsLine = (l: TaxLineResult) => l.treatment === "reverse_charge" && (l.legalNote ?? "").includes("Article 138");

export function partyXml(p: EInvoiceParty, opts: { endpoint?: boolean; taxScheme?: string; registrationScheme?: string } = {}): XmlNode {
  const [scheme, ...rest] = (p.peppolId ?? "").split(":");
  return el(
    "cac:Party",
    opts.endpoint && p.peppolId ? el("cbc:EndpointID", { schemeID: scheme }, rest.join(":")) : undefined,
    p.registrationId && opts.registrationScheme
      ? el("cac:PartyIdentification", el("cbc:ID", { schemeID: opts.registrationScheme }, p.registrationId))
      : undefined,
    addressXml(p),
    p.taxId ? el("cac:PartyTaxScheme", el("cbc:CompanyID", p.taxId), el("cac:TaxScheme", el("cbc:ID", opts.taxScheme ?? "VAT"))) : undefined,
    el("cac:PartyLegalEntity", el("cbc:RegistrationName", p.name), opts.endpoint ? opt("cbc:CompanyID", p.registrationId) : undefined),
    p.email || p.phone ? el("cac:Contact", opt("cbc:Telephone", p.phone), opt("cbc:ElectronicMail", p.email)) : undefined,
  );
}

export function addressXml(p: EInvoiceParty): XmlNode {
  const a = p.address;
  return el(
    "cac:PostalAddress",
    opt("cbc:StreetName", a.street),
    opt("cbc:AdditionalStreetName", a.additionalStreet),
    opt("cbc:BuildingNumber", a.buildingNumber),
    opt("cbc:CitySubdivisionName", a.district),
    opt("cbc:CityName", a.city),
    opt("cbc:PostalZone", a.postalCode),
    opt("cbc:CountrySubentity", a.region),
    el("cac:Country", el("cbc:IdentificationCode", a.country)),
  );
}

export function unitPrice(line: TaxLineResult): string {
  const q = line.quantity || 1;
  const p = roundTo(line.netAmount / q, 6);
  return p.toFixed(Math.max(2, Math.min(6, (String(p).split(".")[1] ?? "").length)));
}

export function buildUblInvoice(doc: EInvoiceDocument): string {
  const credit = doc.type === "credit_note";
  const cur = doc.currency;
  const amt = (v: number) => formatAmount(v, cur);
  const money = (name: string, v: number) => el(name, { currencyID: cur }, amt(v));
  const tax = doc.tax;

  const subtotals = tax.summary.map((row) => {
    const sample = tax.lines.find((l) => l.treatment === row.treatment);
    const code = taxCategoryCode(row.treatment, row.rate, sample ? isIntraEuGoodsLine(sample) : false);
    return el(
      "cac:TaxSubtotal",
      money("cbc:TaxableAmount", row.taxableAmount),
      money("cbc:TaxAmount", row.taxAmount),
      el(
        "cac:TaxCategory",
        el("cbc:ID", code),
        code === "O" ? undefined : el("cbc:Percent", String(row.rate)),
        ["E", "AE", "K", "G", "O", "Z"].includes(code) && sample?.legalNote ? el("cbc:TaxExemptionReason", sample.legalNote) : undefined,
        el("cac:TaxScheme", el("cbc:ID", "VAT")),
      ),
    );
  });

  const lines = tax.lines.map((l, i) => {
    const code = taxCategoryCode(l.treatment, l.rate, isIntraEuGoodsLine(l));
    return el(
      credit ? "cac:CreditNoteLine" : "cac:InvoiceLine",
      el("cbc:ID", l.id ?? String(i + 1)),
      el(credit ? "cbc:CreditedQuantity" : "cbc:InvoicedQuantity", { unitCode: l.unitOfMeasure ?? "C62" }, String(l.quantity)),
      money("cbc:LineExtensionAmount", l.netAmount),
      el(
        "cac:Item",
        el("cbc:Name", l.description ?? "Item"),
        l.itemCode ? el("cac:CommodityClassification", el("cbc:ItemClassificationCode", { listID: "HS" }, l.itemCode)) : undefined,
        el(
          "cac:ClassifiedTaxCategory",
          el("cbc:ID", code),
          code === "O" ? undefined : el("cbc:Percent", String(l.rate)),
          el("cac:TaxScheme", el("cbc:ID", "VAT")),
        ),
      ),
      el("cac:Price", el("cbc:PriceAmount", { currencyID: cur }, unitPrice(l))),
    );
  });

  const root = el(
    credit ? "CreditNote" : "Invoice",
    { xmlns: credit ? UBL_NS.creditNote : UBL_NS.invoice, "xmlns:cac": UBL_NS.cac, "xmlns:cbc": UBL_NS.cbc },
    el("cbc:CustomizationID", "urn:cen.eu:en16931:2017#compliant#urn:fdc:peppol.eu:2017:poacc:billing:3.0"),
    el("cbc:ProfileID", "urn:fdc:peppol.eu:2017:poacc:billing:01:1.0"),
    el("cbc:ID", doc.number),
    el("cbc:IssueDate", doc.issueDateTime.slice(0, 10)),
    credit ? undefined : opt("cbc:DueDate", doc.dueDate?.slice(0, 10)),
    el(credit ? "cbc:CreditNoteTypeCode" : "cbc:InvoiceTypeCode", credit ? "381" : doc.type === "debit_note" ? "383" : "380"),
    ...[doc.note, ...tax.legalNotes].filter(Boolean).map((n) => el("cbc:Note", n as string)),
    el("cbc:DocumentCurrencyCode", cur),
    el("cbc:BuyerReference", doc.purchaseOrderRef ?? doc.buyer.registrationId ?? doc.number),
    doc.purchaseOrderRef ? el("cac:OrderReference", el("cbc:ID", doc.purchaseOrderRef)) : undefined,
    doc.billingReference
      ? el("cac:BillingReference", el("cac:InvoiceDocumentReference", el("cbc:ID", doc.billingReference.number), opt("cbc:IssueDate", doc.billingReference.issueDate?.slice(0, 10))))
      : undefined,
    el("cac:AccountingSupplierParty", partyXml(doc.seller, { endpoint: true })),
    el("cac:AccountingCustomerParty", partyXml(doc.buyer, { endpoint: true })),
    doc.supplyDate ? el("cac:Delivery", el("cbc:ActualDeliveryDate", doc.supplyDate.slice(0, 10))) : undefined,
    el("cac:PaymentMeans", el("cbc:PaymentMeansCode", doc.paymentMeansCode ?? "30")),
    doc.paymentTerms ? el("cac:PaymentTerms", el("cbc:Note", doc.paymentTerms)) : undefined,
    el("cac:TaxTotal", money("cbc:TaxAmount", tax.totalTax), ...subtotals),
    el(
      "cac:LegalMonetaryTotal",
      money("cbc:LineExtensionAmount", tax.subtotal),
      money("cbc:TaxExclusiveAmount", tax.subtotal),
      money("cbc:TaxInclusiveAmount", tax.total),
      money("cbc:PayableAmount", tax.total),
    ),
    ...lines,
  );
  return xmlDocument(root);
}
