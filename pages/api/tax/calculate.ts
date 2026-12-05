/**
 * POST /api/tax/calculate
 * Body: TaxCalculationInput (+ optional orgId).
 * With orgId and a user bearer token, the org's registrations and rate overrides are applied.
 */
import type { NextApiRequest, NextApiResponse } from "next";
import { calculateTax, TaxEngineError, type RateOverride, type TaxCalculationInput } from "../../../src/lib/tax";
import { taxInputSchema } from "../../../src/lib/tax/schema";
import { HttpError, requireOrgMember, userClient } from "../../../src/lib/server/auth";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });
  const parsed = taxInputSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid input", issues: parsed.error.issues });
  // Validated by zod above (cast needed because tsconfig has strict mode off).
  const input = parsed.data as TaxCalculationInput;
  const orgId: string | undefined = req.body?.orgId;
  try {
    let overrides: RateOverride[] = [];
    if (orgId) {
      const db = userClient(req);
      await requireOrgMember(db, orgId);
      const [{ data: regs }, { data: ovs }] = await Promise.all([
        db.from("tax_registrations").select("country, region, tax_id, scheme").eq("org_id", orgId),
        db.from("tax_rate_overrides").select("*").or(`org_id.is.null,org_id.eq.${orgId}`),
      ]);
      input.seller.registrations = [
        ...(input.seller.registrations ?? []),
        ...(regs ?? []).map((r: any) => ({ country: r.country, region: r.region ?? undefined, taxId: r.tax_id ?? undefined, scheme: r.scheme })),
      ];
      overrides = (ovs ?? []).map((o: any) => ({ orgId: o.org_id, country: o.country, region: o.region, band: o.band, category: o.category, rate: Number(o.rate), validFrom: o.valid_from, validTo: o.valid_to }));
    }
    return res.status(200).json(calculateTax(input, { overrides, orgId }));
  } catch (e: any) {
    if (e instanceof TaxEngineError) return res.status(422).json({ error: e.message, code: e.code });
    if (e instanceof HttpError) return res.status(e.status).json({ error: e.message });
    console.error("tax/calculate failed", e);
    return res.status(500).json({ error: "Tax calculation failed" });
  }
}
