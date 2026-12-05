/**
 * UK Making Tax Digital (MTD) for VAT.
 *
 * The UK has no invoice clearance, but VAT returns must be filed from
 * MTD-compatible software. This module builds the nine-box return from Mojou
 * sales (engine results) and purchases, and submits it to HMRC.
 */
import { roundTo } from "./money";
import type { TaxCalculationResult } from "./types";

export const HMRC_BASE = {
  sandbox: "https://test-api.service.hmrc.gov.uk",
  production: "https://api.service.hmrc.gov.uk",
};

export interface PurchaseEntry {
  net: number;
  vat: number;
  /** Services bought from abroad / domestic reverse charge: VAT the business self-accounts for. */
  reverseChargeVat?: number;
  /** Northern Ireland: goods acquired from the EU. */
  euAcquisition?: boolean;
}

export interface VatReturn {
  periodKey: string;
  vatDueSales: number;
  vatDueAcquisitions: number;
  totalVatDue: number;
  vatReclaimedCurrPeriod: number;
  netVatDue: number;
  totalValueSalesExVAT: number;
  totalValuePurchasesExVAT: number;
  totalValueGoodsSuppliedExVAT: number;
  totalAcquisitionsExVAT: number;
  finalised: boolean;
}

export function computeVatReturn(periodKey: string, sales: TaxCalculationResult[], purchases: PurchaseEntry[], opts: { northernIreland?: boolean } = {}): VatReturn {
  let box1 = 0;
  let box6 = 0;
  let box8 = 0;
  for (const s of sales) {
    if (s.currency !== "GBP") throw new Error("Convert sales to GBP before building the VAT return.");
    for (const row of s.summary) {
      if (row.jurisdiction === "GB" && row.treatment === "taxable") box1 += row.taxAmount;
    }
    box6 += s.subtotal;
    if (opts.northernIreland) {
      for (const l of s.lines) if (l.treatment === "reverse_charge" && (l.legalNote ?? "").includes("Article 138")) box8 += l.netAmount;
    }
  }
  let box2 = 0;
  let box4 = 0;
  let box7 = 0;
  let box9 = 0;
  for (const p of purchases) {
    box4 += p.vat + (p.reverseChargeVat ?? 0);
    box7 += p.net;
    if (p.reverseChargeVat) {
      if (p.euAcquisition && opts.northernIreland) box2 += p.reverseChargeVat;
      else box1 += p.reverseChargeVat;
    }
    if (p.euAcquisition && opts.northernIreland) box9 += p.net;
  }
  const box3 = box1 + box2;
  return {
    periodKey,
    vatDueSales: roundTo(box1, 2),
    vatDueAcquisitions: roundTo(box2, 2),
    totalVatDue: roundTo(box3, 2),
    vatReclaimedCurrPeriod: roundTo(box4, 2),
    netVatDue: roundTo(Math.abs(box3 - box4), 2),
    // Boxes 6-9 are whole pounds.
    totalValueSalesExVAT: Math.floor(box6),
    totalValuePurchasesExVAT: Math.floor(box7),
    totalValueGoodsSuppliedExVAT: Math.floor(box8),
    totalAcquisitionsExVAT: Math.floor(box9),
    finalised: true,
  };
}

export interface HmrcClientOptions {
  environment: "sandbox" | "production";
  /** User-restricted OAuth access token (scope write:vat read:vat). */
  accessToken: string;
  /** HMRC fraud-prevention headers (Gov-Client-*, Gov-Vendor-*), collected from the user's browser session. */
  fraudPreventionHeaders: Record<string, string>;
  fetch?: typeof fetch;
}

function hmrcHeaders(o: HmrcClientOptions) {
  return { Accept: "application/vnd.hmrc.1.0+json", Authorization: `Bearer ${o.accessToken}`, "Content-Type": "application/json", ...o.fraudPreventionHeaders };
}

export async function getVatObligations(vrn: string, o: HmrcClientOptions, query: { from?: string; to?: string; status?: "O" | "F" } = { status: "O" }) {
  const qs = new URLSearchParams(Object.entries(query).filter(([, v]) => v) as [string, string][]);
  const res = await (o.fetch ?? fetch)(`${HMRC_BASE[o.environment]}/organisations/vat/${vrn}/obligations?${qs}`, { headers: hmrcHeaders(o) });
  if (!res.ok) throw new Error(`HMRC obligations failed: ${res.status} ${await res.text()}`);
  return (await res.json()) as { obligations: Array<{ periodKey: string; start: string; end: string; due: string; status: string }> };
}

export async function submitVatReturn(vrn: string, ret: VatReturn, o: HmrcClientOptions) {
  const res = await (o.fetch ?? fetch)(`${HMRC_BASE[o.environment]}/organisations/vat/${vrn}/returns`, {
    method: "POST",
    headers: hmrcHeaders(o),
    body: JSON.stringify(ret),
  });
  const body: any = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`HMRC VAT return rejected: ${res.status} ${JSON.stringify(body)}`);
  return body as { processingDate: string; formBundleNumber: string; paymentIndicator?: string; chargeRefNumber?: string };
}
