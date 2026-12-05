/** GET /api/tax/jurisdictions[?country=GB] - supported countries, rates and e-invoicing regimes. */
import type { NextApiRequest, NextApiResponse } from "next";
import { getJurisdiction, listJurisdictions } from "../../../src/lib/tax";

export default function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "GET") return res.status(405).json({ error: "Method not allowed" });
  res.setHeader("Cache-Control", "public, max-age=3600");
  const country = typeof req.query.country === "string" ? req.query.country : undefined;
  if (country) {
    const j = getJurisdiction(country);
    return j ? res.status(200).json(j) : res.status(404).json({ error: "Not supported" });
  }
  return res.status(200).json(
    listJurisdictions().map((j) => ({
      country: j.country,
      name: j.name,
      currency: j.currency,
      taxName: j.taxName,
      standardRate: j.rates.standard,
      noIndirectTax: Boolean(j.noIndirectTax),
      subdivisions: Boolean(j.subdivisions?.length),
      einvoice: j.einvoice,
      reviewedAt: j.reviewedAt,
    })),
  );
}
