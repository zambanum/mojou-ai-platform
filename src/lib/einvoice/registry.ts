import { getJurisdiction } from "../tax/jurisdictions";
import type { EInvoiceAdapterId } from "../tax/types";
import { fbrDiAdapter, fbrPosAdapter } from "./adapters/fbr";
import { aggregatorAdapter, pdfOnlyAdapter, peppolAdapter, ukMtdInvoiceAdapter } from "./adapters/generic";
import { indiaIrpAdapter } from "./adapters/india-irp";
import { zatcaAdapter } from "./adapters/zatca";
import type { EInvoiceAdapter } from "./types";

export const ADAPTERS: Record<EInvoiceAdapterId, EInvoiceAdapter> = {
  zatca: zatcaAdapter,
  fbr_di: fbrDiAdapter,
  fbr_pos: fbrPosAdapter,
  india_irp: indiaIrpAdapter,
  peppol: peppolAdapter,
  uk_mtd: ukMtdInvoiceAdapter,
  aggregator: aggregatorAdapter,
  pdf_only: pdfOnlyAdapter,
};

/**
 * Pick the adapter for a seller country. An org's configured connection wins
 * (e.g. an Italian org that connected its SDI intermediary, or a Pakistani
 * retailer on FBR POS instead of DI); otherwise the country default applies.
 */
export function resolveAdapter(country: string, configured?: EInvoiceAdapterId): EInvoiceAdapter {
  if (configured) return ADAPTERS[configured];
  const j = getJurisdiction(country);
  return ADAPTERS[j?.einvoice.adapter ?? "pdf_only"];
}

/** Coverage summary for admin screens: what Mojou does natively vs via a provider. */
export function coverage() {
  return ["zatca", "fbr_di", "fbr_pos", "india_irp", "peppol", "uk_mtd", "aggregator", "pdf_only"].map((id) => ({ id, name: ADAPTERS[id as EInvoiceAdapterId].name }));
}
