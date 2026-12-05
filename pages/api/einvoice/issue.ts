/**
 * POST /api/einvoice/issue
 * Issues an invoice's e-invoice: recomputes tax server-side (never trusts client
 * totals), prepares/signs the national format, stores it in the outbox and, for
 * clearance countries, submits straight away.
 *
 * Body: { orgId, sourceTable, sourceId, number, uuid?, type?, kind?, issueDateTime?, dueDate?, supplyDate?,
 *         seller: EInvoiceParty, buyer: EInvoiceParty, billingReference?, note?, purchaseOrderRef?,
 *         taxInput: TaxCalculationInput }
 */
import type { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import { issueEInvoice, type EInvoiceDocument, type EInvoiceParty } from "../../../src/lib/einvoice";
import { SupabaseOutboxStore } from "../../../src/lib/einvoice/supabase-store";
import { HttpError, requireOrgMember, userClient } from "../../../src/lib/server/auth";
import { calculateTax, TaxEngineError, type TaxCalculationInput } from "../../../src/lib/tax";
import { taxInputSchema } from "../../../src/lib/tax/schema";

const address = z.object({
  street: z.string().max(300).optional(),
  additionalStreet: z.string().max(300).optional(),
  buildingNumber: z.string().max(20).optional(),
  district: z.string().max(120).optional(),
  city: z.string().max(120).optional(),
  postalCode: z.string().max(20).optional(),
  region: z.string().max(10).optional(),
  country: z.string().length(2).transform((s) => s.toUpperCase()),
});
const party = z.object({
  name: z.string().max(300),
  taxId: z.string().max(40).optional(),
  registrationId: z.string().max(40).optional(),
  registrationScheme: z.string().max(10).optional(),
  address,
  email: z.string().email().optional(),
  phone: z.string().max(40).optional(),
  peppolId: z.string().max(80).optional(),
});
const body = z.object({
  orgId: z.string().uuid(),
  sourceTable: z.enum(["invoices", "billify_invoices", "shop_orders"]),
  sourceId: z.string().uuid(),
  number: z.string().min(1).max(64),
  uuid: z.string().uuid().optional(),
  type: z.enum(["invoice", "credit_note", "debit_note"]).default("invoice"),
  kind: z.enum(["standard", "simplified"]).optional(),
  issueDateTime: z.string().optional(),
  dueDate: z.string().optional(),
  supplyDate: z.string().optional(),
  seller: party,
  buyer: party,
  billingReference: z.object({ number: z.string(), issueDate: z.string().optional(), reason: z.string().optional() }).optional(),
  note: z.string().max(2000).optional(),
  purchaseOrderRef: z.string().max(100).optional(),
  paymentMeansCode: z.string().max(4).optional(),
  taxInput: taxInputSchema,
});

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });
  const parsed = body.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid input", issues: parsed.error.issues });
  // Validated by zod above (casts needed because tsconfig has strict mode off).
  const b = parsed.data;
  const taxInput = b.taxInput as TaxCalculationInput;
  try {
    await requireOrgMember(userClient(req), b.orgId);
    const store = new SupabaseOutboxStore();
    const [registrations, overrides] = await Promise.all([store.registrations(b.orgId), store.rateOverrides(b.orgId)]);
    const issueDateTime = b.issueDateTime ?? new Date().toISOString();
    const tax = calculateTax(
      { ...taxInput, date: issueDateTime, seller: { ...taxInput.seller, registrations: [...(taxInput.seller.registrations ?? []), ...registrations] } },
      { overrides, orgId: b.orgId },
    );
    const row = await issueEInvoice(store, {
      sourceId: b.sourceId,
      sourceTable: b.sourceTable,
      orgId: b.orgId,
      number: b.number,
      uuid: b.uuid ?? globalThis.crypto.randomUUID(),
      type: b.type,
      kind: b.kind ?? (b.buyer.taxId ? "standard" : "simplified"),
      issueDateTime,
      dueDate: b.dueDate,
      supplyDate: b.supplyDate,
      currency: tax.currency,
      seller: b.seller as EInvoiceParty,
      buyer: b.buyer as EInvoiceParty,
      tax,
      billingReference: b.billingReference as EInvoiceDocument["billingReference"],
      note: b.note,
      purchaseOrderRef: b.purchaseOrderRef,
      paymentMeansCode: b.paymentMeansCode,
    });
    const { document, prepared, ...summary } = row;
    return res.status(200).json({ ...summary, tax, format: prepared.format, hash: prepared.hash, counter: prepared.counter });
  } catch (e: any) {
    if (e instanceof TaxEngineError) return res.status(422).json({ error: e.message, code: e.code });
    if (e instanceof HttpError) return res.status(e.status).json({ error: e.message });
    console.error("einvoice/issue failed", e);
    return res.status(500).json({ error: "E-invoice issue failed" });
  }
}
