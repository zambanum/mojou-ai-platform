import { describe, expect, it } from "vitest";
import { calculateTax, getJurisdiction, JURISDICTIONS, TaxEngineError } from "..";
import { validateTaxIdFormat } from "../validators";
import { computeVatReturn } from "../uk-mtd";

const line = (unitPrice: number, extra: Record<string, unknown> = {}) => ({ quantity: 1, unitPrice, ...extra });

describe("jurisdiction table", () => {
  it("covers at least 150 countries with unique ISO codes and sane rates", () => {
    expect(JURISDICTIONS.length).toBeGreaterThanOrEqual(150);
    const codes = new Set(JURISDICTIONS.map((j) => j.country));
    expect(codes.size).toBe(JURISDICTIONS.length);
    for (const j of JURISDICTIONS) {
      expect(j.country).toMatch(/^[A-Z]{2}$/);
      expect(j.currency).toMatch(/^[A-Z]{3}$/);
      for (const r of Object.values(j.rates)) expect(r).toBeGreaterThanOrEqual(0);
      expect(j.rates.standard! < 50).toBe(true);
    }
  });
  it("has all EU-27 members flagged", () => {
    expect(JURISDICTIONS.filter((j) => j.eu)).toHaveLength(27);
  });
});

describe("United Kingdom", () => {
  const seller = { country: "GB", taxId: "GB123456789" };
  it("charges 20% domestic VAT", () => {
    const r = calculateTax({ seller, buyer: { country: "GB" }, currency: "GBP", lines: [line(100, { category: "digital_services" })] });
    expect(r.totalTax).toBe(20);
    expect(r.total).toBe(120);
    expect(r.taxName).toBe("VAT");
  });
  it("zero-rates food and books, exempts financial services", () => {
    const r = calculateTax({
      seller,
      buyer: { country: "GB" },
      currency: "GBP",
      lines: [line(10, { category: "food" }), line(10, { category: "books" }), line(10, { category: "financial_services" }), line(10, { rateBand: "reduced" })],
    });
    expect(r.lines.map((l) => l.taxAmount)).toEqual([0, 0, 0, 0.5]);
    expect(r.lines[2].treatment).toBe("exempt");
  });
  it("handles VAT-inclusive pricing without changing the gross", () => {
    const r = calculateTax({ seller, buyer: { country: "GB" }, currency: "GBP", pricesIncludeTax: true, lines: [line(9.99), line(19.99)] });
    expect(r.total).toBe(29.98);
    expect(r.subtotal + r.totalTax).toBeCloseTo(29.98, 2);
  });
  it("treats B2B services to the US as outside the scope", () => {
    const r = calculateTax({ seller, buyer: { country: "US", region: "NY", taxId: "12-3456789", isBusiness: true }, currency: "GBP", lines: [line(1000)] });
    expect(r.totalTax).toBe(0);
    expect(r.lines[0].treatment).toBe("out_of_scope");
  });
  it("zero-rates exported goods", () => {
    const r = calculateTax({ seller, buyer: { country: "AU" }, currency: "GBP", lines: [line(50, { category: "goods" })] });
    expect(r.lines[0].treatment).toBe("zero_rated");
  });
  it("applies the CIS domestic reverse charge", () => {
    const r = calculateTax({ seller, buyer: { country: "GB", taxId: "GB987654321" }, currency: "GBP", lines: [line(1000, { category: "construction", domesticReverseCharge: true })] });
    expect(r.totalTax).toBe(0);
    expect(r.legalNotes[0]).toMatch(/HMRC/);
  });
  it("builds an MTD nine-box return", () => {
    const sale = calculateTax({ seller, buyer: { country: "GB" }, currency: "GBP", lines: [line(1000)] });
    const ret = computeVatReturn("26A1", [sale], [{ net: 300, vat: 60 }, { net: 100, vat: 0, reverseChargeVat: 20 }]);
    expect(ret.vatDueSales).toBe(220);
    expect(ret.vatReclaimedCurrPeriod).toBe(80);
    expect(ret.netVatDue).toBe(140);
    expect(ret.totalValueSalesExVAT).toBe(1000);
  });
});

describe("European Union", () => {
  it("reverse-charges B2B services between member states", () => {
    const r = calculateTax({ seller: { country: "DE", taxId: "DE123456789" }, buyer: { country: "FR", taxId: "FR12345678901", isBusiness: true }, currency: "EUR", lines: [line(500)] });
    expect(r.totalTax).toBe(0);
    expect(r.lines[0].treatment).toBe("reverse_charge");
    expect(r.legalNotes[0]).toMatch(/Article 196/);
  });
  it("charges the customer's rate for B2C digital services under OSS", () => {
    const r = calculateTax({ seller: { country: "DE", euOss: true }, buyer: { country: "HU" }, currency: "EUR", lines: [line(100, { category: "digital_services" })] });
    expect(r.placeOfSupply).toBe("HU");
    expect(r.totalTax).toBe(27);
  });
  it("uses current reduced rates (FI 25.5%, RO 21%)", () => {
    expect(calculateTax({ seller: { country: "FI" }, buyer: { country: "FI" }, currency: "EUR", lines: [line(100)] }).totalTax).toBe(25.5);
    expect(calculateTax({ seller: { country: "RO" }, buyer: { country: "RO" }, currency: "RON", lines: [line(100)] }).totalTax).toBe(21);
  });
});

describe("Gulf", () => {
  it("charges 15% VAT in Saudi Arabia and flags ZATCA clearance", () => {
    const r = calculateTax({ seller: { country: "SA", taxId: "300000000000003" }, buyer: { country: "SA", taxId: "311111111111113" }, currency: "SAR", lines: [line(200)] });
    expect(r.totalTax).toBe(30);
    expect(r.einvoice.adapter).toBe("zatca");
    expect(r.einvoice.required).toBe(true);
  });
  it("charges 5% in the UAE and nothing in Qatar", () => {
    expect(calculateTax({ seller: { country: "AE" }, buyer: { country: "AE" }, currency: "AED", lines: [line(100)] }).totalTax).toBe(5);
    const qa = calculateTax({ seller: { country: "QA" }, buyer: { country: "QA" }, currency: "QAR", lines: [line(100)] });
    expect(qa.totalTax).toBe(0);
    expect(qa.lines[0].treatment).toBe("out_of_scope");
  });
  it("uses 3-decimal rounding for BHD", () => {
    const r = calculateTax({ seller: { country: "BH" }, buyer: { country: "BH" }, currency: "BHD", lines: [line(1.2345)] });
    expect(r.totalTax).toBe(0.123);
  });
});

describe("Pakistan", () => {
  it("charges 18% on goods plus 4% further tax to unregistered buyers", () => {
    const r = calculateTax({ seller: { country: "PK", region: "PB", taxId: "1234567" }, buyer: { country: "PK", region: "SD" }, currency: "PKR", lines: [line(1000, { category: "goods" })] });
    expect(r.lines[0].components.map((c) => [c.code, c.amount])).toEqual([["ST", 180], ["FURTHER_TAX", 40]]);
    expect(r.einvoice.adapter).toBe("fbr_di");
  });
  it("applies provincial sales tax on services by customer province", () => {
    const r = calculateTax({ seller: { country: "PK", region: "PB" }, buyer: { country: "PK", region: "SD", taxId: "7654321" }, currency: "PKR", lines: [line(1000, { category: "services" })] });
    expect(r.lines[0].components[0].code).toBe("PST-SD");
    expect(r.totalTax).toBe(150);
  });
});

describe("India", () => {
  const seller = { country: "IN", region: "MH", taxId: "27AAPFU0939F1ZV" };
  it("splits CGST/SGST intra-state", () => {
    const r = calculateTax({ seller, buyer: { country: "IN", region: "MH" }, currency: "INR", lines: [line(1000)] });
    expect(r.lines[0].components.map((c) => c.code)).toEqual(["CGST", "SGST"]);
    expect(r.totalTax).toBe(180);
  });
  it("charges IGST inter-state", () => {
    const r = calculateTax({ seller, buyer: { country: "IN", region: "KA" }, currency: "INR", lines: [line(1000)] });
    expect(r.lines[0].components.map((c) => c.code)).toEqual(["IGST"]);
  });
  it("zero-rates exports of services", () => {
    const r = calculateTax({ seller, buyer: { country: "GB", taxId: "GB123456789", isBusiness: true }, currency: "INR", lines: [line(1000)] });
    expect(r.lines[0].treatment).toBe("zero_rated");
  });
});

describe("North America", () => {
  it("only charges US sales tax where the seller has nexus", () => {
    const seller = { country: "US", region: "TX", registrations: [{ country: "US", region: "NY" }] };
    const ny = calculateTax({ seller, buyer: { country: "US", region: "NY" }, currency: "USD", lines: [line(100, { category: "digital_services" })] });
    expect(ny.totalTax).toBe(4);
    const ca = calculateTax({ seller, buyer: { country: "US", region: "CA" }, currency: "USD", lines: [line(100, { category: "goods" })] });
    expect(ca.totalTax).toBe(0);
    expect(ca.lines[0].treatment).toBe("not_registered");
  });
  it("does not tax SaaS in states that exempt it", () => {
    const r = calculateTax({ seller: { country: "US", region: "CA" }, buyer: { country: "US", region: "CA" }, currency: "USD", lines: [line(100, { category: "digital_services" })] });
    expect(r.totalTax).toBe(0);
    expect(r.lines[0].treatment).toBe("exempt");
  });
  it("uses a combined local rate override when configured", () => {
    const r = calculateTax(
      { seller: { country: "US", region: "WA" }, buyer: { country: "US", region: "WA" }, currency: "USD", lines: [line(100)] },
      { overrides: [{ country: "US", region: "WA", rate: 10.35 }] },
    );
    expect(r.totalTax).toBe(10.35);
  });
  it("applies Canadian HST and GST+QST", () => {
    const seller = { country: "CA", region: "QC" };
    expect(calculateTax({ seller, buyer: { country: "CA", region: "ON" }, currency: "CAD", lines: [line(100)] }).totalTax).toBe(13);
    const qc = calculateTax({ seller, buyer: { country: "CA", region: "QC" }, currency: "CAD", lines: [line(100)] });
    expect(qc.lines[0].components.map((c) => c.code)).toEqual(["GST", "QST"]);
    expect(qc.totalTax).toBe(14.98);
  });
});

describe("cross-border digital services to consumers", () => {
  it("warns when the seller must register abroad", () => {
    const r = calculateTax({ seller: { country: "GB" }, buyer: { country: "AU" }, currency: "GBP", lines: [line(100, { category: "digital_services" })] });
    expect(r.lines[0].treatment).toBe("not_registered");
    expect(r.warnings.join(" ")).toMatch(/Australia/);
  });
  it("charges destination GST when registered there", () => {
    const r = calculateTax({ seller: { country: "GB", registrations: [{ country: "AU", scheme: "simplified" }] }, buyer: { country: "AU" }, currency: "AUD", lines: [line(100, { category: "digital_services" })] });
    expect(r.placeOfSupply).toBe("AU");
    expect(r.totalTax).toBe(10);
  });
});

describe("rounding and guards", () => {
  it("rounds JPY to whole yen", () => {
    const r = calculateTax({ seller: { country: "JP" }, buyer: { country: "JP" }, currency: "JPY", lines: [line(999)] });
    expect(r.totalTax).toBe(100);
  });
  it("rounds per rate at invoice level (EN 16931)", () => {
    const r = calculateTax({ seller: { country: "DE" }, buyer: { country: "DE" }, currency: "EUR", lines: [line(0.02), line(0.02), line(0.02)] });
    // Each line: 0.0038 -> 0.00. Invoice level: 0.06 * 19% = 0.0114 -> 0.01.
    expect(r.lines.map((l) => l.taxAmount)).toEqual([0, 0, 0]);
    expect(r.totalTax).toBe(0.01);
  });
  it("refuses sanctioned countries", () => {
    expect(() => calculateTax({ seller: { country: "GB" }, buyer: { country: "IR" }, currency: "GBP", lines: [line(1)] })).toThrow(TaxEngineError);
  });
  it("small businesses below the threshold charge nothing", () => {
    const r = calculateTax({ seller: { country: "GB", smallBusinessExempt: true }, buyer: { country: "GB" }, currency: "GBP", lines: [line(100)] });
    expect(r.totalTax).toBe(0);
  });
});

describe("tax ID validation", () => {
  it("accepts and rejects known formats", () => {
    expect(validateTaxIdFormat("SA", "300000000000003").valid).toBe(true);
    expect(validateTaxIdFormat("SA", "100000000000003").valid).toBe(false);
    expect(validateTaxIdFormat("GB", "123456789").normalized).toBe("GB123456789");
    expect(validateTaxIdFormat("IN", "27AAPFU0939F1ZV").valid).toBe(true);
    expect(validateTaxIdFormat("AU", "51824753556").valid).toBe(true);
    expect(validateTaxIdFormat("DE", "DE12345678").valid).toBe(false);
  });
  it("has jurisdiction lookups", () => {
    expect(getJurisdiction("gb")?.name).toBe("United Kingdom");
  });
});
