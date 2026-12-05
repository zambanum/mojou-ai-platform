/** Zod schemas for tax API input. */
import { z } from "zod";

const country = z.string().trim().length(2).transform((s) => s.toUpperCase());
const band = z.enum(["standard", "reduced", "reduced2", "super_reduced", "parking", "zero", "exempt"]);
const category = z.enum([
  "goods", "services", "digital_services", "food", "books", "medicine", "medical_services", "education",
  "financial_services", "passenger_transport", "accommodation", "restaurant", "construction",
]);

export const partySchema = z.object({
  country,
  region: z.string().trim().max(5).optional(),
  postalCode: z.string().max(16).optional(),
  taxId: z.string().max(40).optional(),
  isBusiness: z.boolean().optional(),
  name: z.string().max(300).optional(),
});

export const taxInputSchema = z.object({
  seller: partySchema.extend({
    registrations: z.array(z.object({ country, region: z.string().max(5).optional(), taxId: z.string().max(40).optional(), scheme: z.enum(["standard", "oss", "ioss", "simplified", "vat_on_e_services"]).optional() })).max(200).optional(),
    euOss: z.boolean().optional(),
    smallBusinessExempt: z.boolean().optional(),
  }),
  buyer: partySchema,
  currency: z.string().trim().length(3).transform((s) => s.toUpperCase()),
  pricesIncludeTax: z.boolean().optional(),
  date: z.string().optional(),
  isExport: z.boolean().optional(),
  lines: z
    .array(
      z.object({
        id: z.string().max(64).optional(),
        description: z.string().max(1000).optional(),
        quantity: z.number().finite(),
        unitPrice: z.number().finite(),
        discount: z.number().finite().optional(),
        category: category.optional(),
        rateBand: band.optional(),
        rateOverride: z.number().min(0).max(100).optional(),
        exemptionReason: z.string().max(500).optional(),
        domesticReverseCharge: z.boolean().optional(),
        itemCode: z.string().max(32).optional(),
        unitOfMeasure: z.string().max(32).optional(),
      }),
    )
    .min(1)
    .max(1000),
});
