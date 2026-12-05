/**
 * Supabase implementation of the e-invoice outbox store. Server-side only:
 * uses the service-role key (never ship it to the browser).
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { EInvoiceAdapterId } from "../tax/types";
import type { OutboxRow, OutboxStore } from "./outbox";
import type { ChainState, EInvoiceConnection } from "./types";

export function serviceClient(): SupabaseClient {
  const url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set on the server.");
  return createClient(url, key, { auth: { persistSession: false } });
}

const toRow = (r: any): OutboxRow => ({
  id: r.id,
  orgId: r.org_id,
  country: r.country,
  adapter: r.adapter,
  sourceTable: r.source_table,
  sourceId: r.source_id,
  document: r.document,
  prepared: r.prepared,
  status: r.status,
  attempts: r.attempts,
  nextAttemptAt: r.next_attempt_at,
  deadlineAt: r.deadline_at ?? undefined,
  lastResult: r.last_result ?? undefined,
  authorityReference: r.authority_reference ?? undefined,
  qrCode: r.qr_code ?? undefined,
  clearedDocument: r.cleared_document ?? undefined,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

const fromPatch = (p: Partial<OutboxRow>) => {
  const m: Record<string, unknown> = {};
  if (p.status !== undefined) m.status = p.status;
  if (p.attempts !== undefined) m.attempts = p.attempts;
  if (p.nextAttemptAt !== undefined) m.next_attempt_at = p.nextAttemptAt;
  if (p.lastResult !== undefined) m.last_result = p.lastResult;
  if (p.authorityReference !== undefined) m.authority_reference = p.authorityReference;
  if (p.qrCode !== undefined) m.qr_code = p.qrCode;
  if (p.clearedDocument !== undefined) m.cleared_document = p.clearedDocument;
  m.updated_at = p.updatedAt ?? new Date().toISOString();
  return m;
};

export class SupabaseOutboxStore implements OutboxStore {
  constructor(private db: SupabaseClient = serviceClient()) {}

  async getConnection(orgId: string, country: string): Promise<EInvoiceConnection | null> {
    const { data, error } = await this.db.from("einvoice_connections").select("*").eq("org_id", orgId).eq("country", country).eq("status", "active").maybeSingle();
    if (error) throw error;
    if (!data) return null;
    const { data: secrets, error: sErr } = await this.db.rpc("get_einvoice_secrets", { _org_id: orgId, _country: country });
    if (sErr) throw sErr;
    return { orgId, country, adapter: data.adapter, environment: data.environment, config: data.config ?? {}, secrets: (secrets as Record<string, string>) ?? {} };
  }

  async nextChain(orgId: string, adapter: EInvoiceAdapterId): Promise<ChainState> {
    const { data, error } = await this.db.rpc("einvoice_next_chain", { _org_id: orgId, _adapter: adapter });
    if (error) throw error;
    const row = Array.isArray(data) ? data[0] : data;
    return { counter: Number(row.counter), previousHash: row.previous_hash ?? "" };
  }

  async commitChain(orgId: string, adapter: EInvoiceAdapterId, s: ChainState): Promise<void> {
    const { error } = await this.db.rpc("einvoice_commit_chain", { _org_id: orgId, _adapter: adapter, _counter: s.counter, _hash: s.previousHash });
    if (error) throw new Error(error.message);
  }

  async insert(row: OutboxRow): Promise<void> {
    const { error } = await this.db.from("einvoice_submissions").insert({
      id: row.id,
      org_id: row.orgId,
      country: row.country,
      adapter: row.adapter,
      source_table: row.sourceTable,
      source_id: row.sourceId,
      document: row.document,
      prepared: row.prepared,
      status: row.status,
      attempts: row.attempts,
      next_attempt_at: row.nextAttemptAt,
      deadline_at: row.deadlineAt ?? null,
      qr_code: row.qrCode ?? null,
    });
    if (error) throw error;
  }

  async update(id: string, patch: Partial<OutboxRow>): Promise<void> {
    const { error } = await this.db.from("einvoice_submissions").update(fromPatch(patch)).eq("id", id);
    if (error) throw error;
  }

  async claimDue(limit: number): Promise<OutboxRow[]> {
    await this.db.rpc("requeue_stale_einvoice_submissions");
    const { data, error } = await this.db.rpc("claim_einvoice_submissions", { _limit: limit });
    if (error) throw error;
    return (data ?? []).map(toRow);
  }

  /** Platform + org rate overrides, for calculateTax(). */
  async rateOverrides(orgId?: string) {
    let q = this.db.from("tax_rate_overrides").select("*");
    q = orgId ? q.or(`org_id.is.null,org_id.eq.${orgId}`) : q.is("org_id", null);
    const { data, error } = await q;
    if (error) throw error;
    return (data ?? []).map((o: any) => ({ orgId: o.org_id, country: o.country, region: o.region, band: o.band, category: o.category, rate: Number(o.rate), validFrom: o.valid_from, validTo: o.valid_to, reason: o.reason }));
  }

  async registrations(orgId: string) {
    const { data, error } = await this.db.from("tax_registrations").select("*").eq("org_id", orgId);
    if (error) throw error;
    return (data ?? []).map((r: any) => ({ country: r.country, region: r.region ?? undefined, taxId: r.tax_id ?? undefined, scheme: r.scheme }));
  }
}
