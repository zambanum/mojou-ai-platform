import { execFileSync } from "node:child_process";
import { createHash, createVerify, X509Certificate } from "node:crypto";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { calculateTax } from "../../tax";
import {
  buildFbrDiPayload,
  buildIrpPayload,
  buildUblInvoice,
  buildZatcaXml,
  decodeTlv,
  issueEInvoice,
  MemoryOutboxStore,
  processOutbox,
  ZATCA_FIRST_PIH,
  zatcaInvoiceHash,
  type EInvoiceDocument,
} from "..";

const hasBin = (b: string) => {
  try {
    execFileSync("which", [b], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
};

function wellFormed(xml: string) {
  if (!hasBin("xmllint")) return;
  const dir = mkdtempSync(join(tmpdir(), "ubl-"));
  const f = join(dir, "doc.xml");
  writeFileSync(f, xml);
  execFileSync("xmllint", ["--noout", f]);
}

function saDoc(kind: "standard" | "simplified" = "simplified"): EInvoiceDocument {
  const tax = calculateTax({
    seller: { country: "SA", taxId: "300000000000003" },
    buyer: { country: "SA", taxId: kind === "standard" ? "311111111111113" : undefined },
    currency: "SAR",
    lines: [
      { description: "Mojou Pro subscription", quantity: 1, unitPrice: 100 },
      { description: "Onboarding", quantity: 2, unitPrice: 50.5 },
    ],
  });
  return {
    sourceId: "11111111-1111-1111-1111-111111111111",
    sourceTable: "invoices",
    orgId: "org-1",
    number: "INV-0001",
    uuid: "8d487816-70b8-4ade-a618-9d620b73814a",
    type: "invoice",
    kind,
    issueDateTime: "2026-12-05T10:15:00Z",
    currency: "SAR",
    seller: { name: "Mojou Arabia LLC", taxId: "300000000000003", registrationId: "1010010000", address: { street: "King Fahd Rd", buildingNumber: "1234", district: "Al Olaya", city: "Riyadh", postalCode: "12211", country: "SA" } },
    buyer: { name: kind === "standard" ? "Buyer Co" : "", taxId: kind === "standard" ? "311111111111113" : undefined, address: { street: "Tahlia St", buildingNumber: "5678", district: "Al Rawdah", city: "Jeddah", postalCode: "23435", country: "SA" } },
    tax,
  };
}

describe("ZATCA", () => {
  it("uses the documented first PIH (base64 of hex SHA-256 of '0')", () => {
    const hex = createHash("sha256").update("0").digest("hex");
    expect(Buffer.from(hex).toString("base64")).toBe(ZATCA_FIRST_PIH);
  });

  it("issues a phase-1 invoice with a decodable TLV QR and chains the next one", async () => {
    const store = new MemoryOutboxStore();
    const doc = saDoc();
    const row = await issueEInvoice(store, doc, { now: () => new Date("2026-12-05T10:15:00Z") });
    const tags = decodeTlv(row.qrCode!).map((b) => b.toString("utf8"));
    expect(tags).toEqual(["Mojou Arabia LLC", "300000000000003", "2026-12-05T10:15:00", "231.15", "30.15"]);
    expect(row.prepared.counter).toBe(1);
    expect(row.prepared.previousHash).toBe(ZATCA_FIRST_PIH);
    wellFormed(row.prepared.payload);

    const second = await issueEInvoice(store, { ...doc, number: "INV-0002", uuid: "9d487816-70b8-4ade-a618-9d620b73814b" });
    expect(second.prepared.counter).toBe(2);
    expect(second.prepared.previousHash).toBe(row.prepared.hash);
  });

  it("hash excludes the QR and signature but covers ICV/PIH", () => {
    const doc = saDoc("standard");
    const forHash = buildZatcaXml(doc, { icv: 1, pih: ZATCA_FIRST_PIH }, { forHash: true });
    expect(forHash).not.toContain("<cbc:ID>QR</cbc:ID>");
    expect(forHash).toContain("<cbc:UUID>1</cbc:UUID>");
    expect(forHash).toContain('<cbc:InvoiceTypeCode name="0100000">388</cbc:InvoiceTypeCode>');
    expect(zatcaInvoiceHash(doc, { icv: 1, pih: ZATCA_FIRST_PIH })).not.toBe(zatcaInvoiceHash(doc, { icv: 2, pih: ZATCA_FIRST_PIH }));
  });

  it.skipIf(!hasBin("openssl"))("signs phase-2 invoices with secp256k1 and submits for clearance", async () => {
    const dir = mkdtempSync(join(tmpdir(), "zatca-"));
    execFileSync("openssl", ["ecparam", "-name", "secp256k1", "-genkey", "-noout", "-out", join(dir, "key.pem")]);
    execFileSync("openssl", ["req", "-new", "-x509", "-key", join(dir, "key.pem"), "-subj", "/CN=TST-886431145-300000000000003/O=Mojou/C=SA", "-days", "1", "-out", join(dir, "cert.pem")]);
    const privateKey = readFileSync(join(dir, "key.pem"), "utf8");
    const certB64 = readFileSync(join(dir, "cert.pem"), "utf8").replace(/-----[^-]+-----|\s/g, "");

    let sent: any;
    const fetchMock = (async (url: string, init: any) => {
      sent = { url, init, body: JSON.parse(init.body) };
      return new Response(JSON.stringify({ clearanceStatus: "CLEARED", clearedInvoice: Buffer.from("<Invoice/>").toString("base64"), validationResults: { status: "PASS", warningMessages: [], errorMessages: [] } }), { status: 200 });
    }) as unknown as typeof fetch;

    const store = new MemoryOutboxStore([
      { orgId: "org-1", country: "SA", adapter: "zatca", environment: "simulation", config: {}, secrets: { privateKey, certificate: certB64, binarySecurityToken: "dG9rZW4=", secret: "s3cret" } },
    ]);
    const doc = saDoc("standard");
    const row = await issueEInvoice(store, doc, { fetch: fetchMock });

    expect(row.status).toBe("accepted");
    expect(sent.url).toBe("https://gw-fatoora.zatca.gov.sa/e-invoicing/simulation/invoices/clearance/single");
    expect(sent.init.headers["Clearance-Status"]).toBe("1");
    expect(sent.body.invoiceHash).toBe(row.prepared.hash);
    expect(row.prepared.payload).toContain("<ds:SignatureValue>");
    wellFormed(row.prepared.payload);

    // QR tag 7 is a valid ECDSA signature over the invoice hash, tag 8 the public key.
    const tags = decodeTlv(row.prepared.qrCode!);
    expect(tags[5].toString()).toBe(row.prepared.hash);
    const pub = new X509Certificate(Buffer.from(certB64, "base64")).publicKey;
    const v = createVerify("sha256");
    v.update(Buffer.from(row.prepared.hash!, "base64"));
    expect(v.verify(pub, tags[6].toString(), "base64")).toBe(true);
  });
});

describe("FBR Digital Invoicing", () => {
  it("maps lines, further tax and provinces", () => {
    const tax = calculateTax({ seller: { country: "PK", region: "PB" }, buyer: { country: "PK", region: "SD" }, currency: "PKR", lines: [{ description: "Steel bar", quantity: 10, unitPrice: 100, category: "goods", itemCode: "7214.2000" }] });
    const p = buildFbrDiPayload({
      sourceId: "x",
      sourceTable: "invoices",
      orgId: "o",
      number: "INV-1",
      uuid: "u",
      type: "invoice",
      kind: "standard",
      issueDateTime: "2026-12-05T09:00:00Z",
      currency: "PKR",
      seller: { name: "Seller", taxId: "1234567", address: { country: "PK", region: "PB", city: "Lahore" } },
      buyer: { name: "Buyer", address: { country: "PK", region: "SD", city: "Karachi" } },
      tax,
    }, { scenarioId: "SN002" });
    expect(p.sellerProvince).toBe("PUNJAB");
    expect(p.buyerRegistrationType).toBe("Unregistered");
    expect(p.items[0]).toMatchObject({ hsCode: "7214.2000", rate: "18%", valueSalesExcludingST: 1000, salesTaxApplicable: 180, furtherTax: 40, totalValues: 1220 });
  });

  it("submits through the outbox and records the FBR invoice number", async () => {
    const tax = calculateTax({ seller: { country: "PK", region: "PB" }, buyer: { country: "PK", region: "PB", taxId: "7654321" }, currency: "PKR", lines: [{ quantity: 1, unitPrice: 500, category: "goods" }] });
    const fetchMock = (async () =>
      new Response(JSON.stringify({ invoiceNumber: "7000007DI1747119701593", dated: "2026-12-05", validationResponse: { statusCode: "00", status: "Valid", error: "" } }), { status: 200 })) as unknown as typeof fetch;
    const store = new MemoryOutboxStore([{ orgId: "o", country: "PK", adapter: "fbr_di", environment: "sandbox", config: {}, secrets: { token: "t" } }]);
    const row = await issueEInvoice(store, {
      sourceId: "x", sourceTable: "invoices", orgId: "o", number: "INV-1", uuid: "u1", type: "invoice", kind: "standard", issueDateTime: "2026-12-05T09:00:00Z", currency: "PKR",
      seller: { name: "S", taxId: "1234567", address: { country: "PK", region: "PB" } }, buyer: { name: "B", taxId: "7654321", address: { country: "PK", region: "PB" } }, tax,
    }, { fetch: fetchMock, submitNow: true });
    expect(row.status).toBe("accepted");
    expect(row.authorityReference).toBe("7000007DI1747119701593");
    expect(row.qrCode).toBe("7000007DI1747119701593");
  });
});

describe("India IRP payload", () => {
  it("builds schema 1.1 with GST state codes", () => {
    const tax = calculateTax({ seller: { country: "IN", region: "MH", taxId: "27AAPFU0939F1ZV" }, buyer: { country: "IN", region: "KA", taxId: "29AAGCB7383J1Z4" }, currency: "INR", lines: [{ quantity: 1, unitPrice: 1000, itemCode: "998314" }] });
    const p = buildIrpPayload({
      sourceId: "x", sourceTable: "invoices", orgId: "o", number: "MJ/26/001", uuid: "u", type: "invoice", kind: "standard", issueDateTime: "2026-12-05T09:00:00Z", currency: "INR",
      seller: { name: "S", taxId: "27AAPFU0939F1ZV", address: { country: "IN", region: "MH", postalCode: "400001" } },
      buyer: { name: "B", taxId: "29AAGCB7383J1Z4", address: { country: "IN", region: "KA", postalCode: "560001" } },
      tax,
    });
    expect(p.DocDtls).toEqual({ Typ: "INV", No: "MJ/26/001", Dt: "05/12/2026" });
    expect(p.SellerDtls.Stcd).toBe("27");
    expect(p.BuyerDtls.Pos).toBe("29");
    expect(p.ValDtls).toMatchObject({ AssVal: 1000, IgstVal: 180, TotInvVal: 1180 });
  });
});

describe("Peppol UBL", () => {
  it("produces well-formed EN 16931 UBL with reverse-charge category", () => {
    const tax = calculateTax({ seller: { country: "BE", taxId: "BE0123456789" }, buyer: { country: "NL", taxId: "NL123456789B01", isBusiness: true }, currency: "EUR", lines: [{ description: "Consulting & setup", quantity: 3, unitPrice: 120 }] });
    const xml = buildUblInvoice({
      sourceId: "x", sourceTable: "invoices", orgId: "o", number: "2026-001", uuid: "u", type: "invoice", kind: "standard", issueDateTime: "2026-12-05T09:00:00Z", currency: "EUR",
      seller: { name: "Mojou BV", taxId: "BE0123456789", peppolId: "0208:0123456789", address: { country: "BE", city: "Brussels" } },
      buyer: { name: "Klant BV", taxId: "NL123456789B01", peppolId: "9944:NL123456789B01", address: { country: "NL", city: "Amsterdam" } },
      tax,
    });
    expect(xml).toContain("<cbc:ID>AE</cbc:ID>");
    expect(xml).toContain("Consulting &amp; setup");
    expect(xml).toContain('<cbc:PayableAmount currencyID="EUR">360.00</cbc:PayableAmount>');
    wellFormed(xml);
  });
});

describe("outbox", () => {
  it("retries transient failures with backoff and gives up after the limit", async () => {
    let calls = 0;
    const fetchMock = (async () => {
      calls++;
      return new Response("{}", { status: 503 });
    }) as unknown as typeof fetch;
    const store = new MemoryOutboxStore([{ orgId: "o", country: "IT", adapter: "aggregator", environment: "sandbox", config: { apiUrl: "https://provider.example/einvoices" }, secrets: { apiKey: "k" } }]);
    const tax = calculateTax({ seller: { country: "IT" }, buyer: { country: "IT", taxId: "IT12345678901" }, currency: "EUR", lines: [{ quantity: 1, unitPrice: 100 }] });
    let t = new Date("2026-12-05T00:00:00Z").getTime();
    const now = () => new Date(t);
    const row = await issueEInvoice(store, {
      sourceId: "x", sourceTable: "invoices", orgId: "o", number: "1", uuid: "u", type: "invoice", kind: "standard", issueDateTime: now().toISOString(), currency: "EUR",
      seller: { name: "S", address: { country: "IT" } }, buyer: { name: "B", address: { country: "IT" } }, tax,
    }, { fetch: fetchMock, now });
    expect(row.status).toBe("retryable_error");
    for (let i = 0; i < 12; i++) {
      t += 7 * 3600_000;
      await processOutbox(store, { fetch: fetchMock, now });
    }
    expect([...store.rows.values()][0].status).toBe("failed");
    expect(calls).toBe(10);
  });

  it("marks countries without a mandate as not required", async () => {
    const store = new MemoryOutboxStore();
    const tax = calculateTax({ seller: { country: "GB" }, buyer: { country: "GB" }, currency: "GBP", lines: [{ quantity: 1, unitPrice: 10 }] });
    const row = await issueEInvoice(store, {
      sourceId: "x", sourceTable: "invoices", orgId: "o", number: "1", uuid: "u", type: "invoice", kind: "standard", issueDateTime: "2026-12-05T00:00:00Z", currency: "GBP",
      seller: { name: "S", address: { country: "GB" } }, buyer: { name: "B", address: { country: "GB" } }, tax,
    });
    expect(row.status).toBe("not_required");
  });
});
