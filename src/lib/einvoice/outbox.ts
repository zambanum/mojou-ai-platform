/**
 * E-invoice outbox: the mechanism that makes submission reliable for every
 * country.
 *
 *   issueEInvoice()  - at invoice issue: picks the adapter, prepares (and for
 *                      ZATCA signs + chains) the document, stores it in
 *                      `einvoice_submissions`, and for clearance countries
 *                      tries to submit straight away so the cleared invoice /
 *                      QR can be shown to the customer.
 *   processOutbox()  - run by cron every minute: submits due rows, polls
 *                      pending ones, retries transient failures with
 *                      exponential backoff, and flags rows whose legal
 *                      deadline is near (e.g. ZATCA reporting within 24h).
 *
 * Storage is abstracted (`OutboxStore`) so it runs against Supabase in
 * production and an in-memory store in tests.
 */
import type { EInvoiceAdapterId } from "../tax/types";
import { resolveAdapter } from "./registry";
import type { ChainState, EInvoiceConnection, EInvoiceDocument, PreparedEInvoice, SubmissionResult, SubmissionStatus } from "./types";
import { AdapterConfigError } from "./types";

export type OutboxStatus = "queued" | "submitting" | SubmissionStatus | "failed";

export interface OutboxRow {
  id: string;
  orgId: string;
  country: string;
  adapter: EInvoiceAdapterId;
  sourceTable: EInvoiceDocument["sourceTable"];
  sourceId: string;
  document: EInvoiceDocument;
  prepared: PreparedEInvoice;
  status: OutboxStatus;
  attempts: number;
  nextAttemptAt: string;
  /** Legal deadline for submission (ZATCA simplified: issue + 24h). */
  deadlineAt?: string;
  lastResult?: SubmissionResult;
  authorityReference?: string;
  qrCode?: string;
  clearedDocument?: string;
  createdAt: string;
  updatedAt: string;
}

export interface OutboxStore {
  getConnection(orgId: string, country: string): Promise<EInvoiceConnection | null>;
  /** Atomically reserve the next counter and previous hash for a chained adapter. */
  nextChain(orgId: string, adapter: EInvoiceAdapterId): Promise<ChainState>;
  commitChain(orgId: string, adapter: EInvoiceAdapterId, state: ChainState): Promise<void>;
  insert(row: OutboxRow): Promise<void>;
  update(id: string, patch: Partial<OutboxRow>): Promise<void>;
  /** Claim rows due for (re)submission, marking them `submitting` (FOR UPDATE SKIP LOCKED). */
  claimDue(limit: number, now: Date): Promise<OutboxRow[]>;
}

export const MAX_ATTEMPTS = 10;

export function backoffMs(attempt: number, status: OutboxStatus): number {
  if (status === "pending") return Math.min(15 * 60_000, 30_000 * 2 ** Math.min(attempt, 5));
  return Math.min(6 * 3600_000, 60_000 * 2 ** Math.min(attempt, 8));
}

const FINAL: OutboxStatus[] = ["accepted", "accepted_with_warnings", "rejected", "not_required", "failed"];

export interface IssueOptions {
  fetch?: typeof fetch;
  now?: () => Date;
  /** Submit immediately (default: true for clearance models). */
  submitNow?: boolean;
  id?: () => string;
}

export async function issueEInvoice(store: OutboxStore, doc: EInvoiceDocument, opts: IssueOptions = {}): Promise<OutboxRow> {
  const now = opts.now ?? (() => new Date());
  const country = doc.seller.address.country;
  const configured = await store.getConnection(doc.orgId, country);
  const connection: EInvoiceConnection = configured ?? { orgId: doc.orgId, country, adapter: doc.tax.einvoice.adapter, environment: "sandbox", config: {}, secrets: {} };
  const adapter = resolveAdapter(country, configured?.adapter);

  // Chained adapters (ZATCA) can race when two invoices are issued at once: the
  // store rejects a stale counter, and we simply rebuild on the new chain head.
  let prepared: PreparedEInvoice | undefined;
  for (let attempt = 0; !prepared; attempt++) {
    try {
      prepared = await adapter.prepare(doc, {
        connection,
        fetch: opts.fetch ?? fetch,
        now,
        nextChain: adapter.requiresChain ? () => store.nextChain(doc.orgId, adapter.id) : undefined,
        commitChain: adapter.requiresChain ? (s) => store.commitChain(doc.orgId, adapter.id, s) : undefined,
      });
    } catch (e: any) {
      if (!String(e?.message ?? "").includes("chain conflict") || attempt >= 4) throw e;
    }
  }

  const t = now();
  const deadline = adapter.id === "zatca" && doc.kind === "simplified" ? new Date(t.getTime() + 24 * 3600_000).toISOString() : undefined;
  const row: OutboxRow = {
    id: opts.id?.() ?? globalThis.crypto.randomUUID(),
    orgId: doc.orgId,
    country,
    adapter: adapter.id,
    sourceTable: doc.sourceTable,
    sourceId: doc.sourceId,
    document: doc,
    prepared,
    status: adapter.id === "pdf_only" || adapter.id === "uk_mtd" ? "not_required" : "queued",
    attempts: 0,
    nextAttemptAt: t.toISOString(),
    deadlineAt: deadline,
    qrCode: prepared.qrCode,
    createdAt: t.toISOString(),
    updatedAt: t.toISOString(),
  };
  await store.insert(row);
  if (row.status === "not_required") return row;

  const clearance = doc.tax.einvoice.model === "clearance" && doc.kind === "standard";
  if (configured && (opts.submitNow ?? clearance)) {
    return submitRow(store, row, connection, opts);
  }
  if (!configured && doc.tax.einvoice.required) {
    const msg = `No e-invoicing connection for ${country}. Add an einvoice_connections row for ${adapter.name}; the invoice is queued until then.`;
    await store.update(row.id, { lastResult: { status: "retryable_error", messages: [msg] } });
    row.lastResult = { status: "retryable_error", messages: [msg] };
  }
  return row;
}

async function submitRow(store: OutboxStore, row: OutboxRow, connection: EInvoiceConnection, opts: IssueOptions): Promise<OutboxRow> {
  const now = opts.now ?? (() => new Date());
  const adapter = resolveAdapter(row.country, row.adapter);
  let result: SubmissionResult;
  try {
    result = await adapter.submit(row.document, row.prepared, { connection, fetch: opts.fetch ?? fetch, now });
  } catch (e: any) {
    result = { status: e instanceof AdapterConfigError ? "rejected" : "retryable_error", messages: [String(e?.message ?? e)] };
  }
  const attempts = row.attempts + 1;
  let status: OutboxStatus = result.status;
  if ((status === "retryable_error" || status === "pending") && attempts >= MAX_ATTEMPTS) status = "failed";
  const patch: Partial<OutboxRow> = {
    status,
    attempts,
    lastResult: { ...result, raw: undefined },
    authorityReference: result.authorityReference ?? row.authorityReference,
    qrCode: result.qrCode ?? row.qrCode,
    clearedDocument: result.clearedDocument ?? row.clearedDocument,
    nextAttemptAt: FINAL.includes(status) ? row.nextAttemptAt : new Date(now().getTime() + backoffMs(attempts, status)).toISOString(),
    updatedAt: now().toISOString(),
  };
  await store.update(row.id, patch);
  return { ...row, ...patch };
}

export interface ProcessReport {
  processed: number;
  accepted: number;
  rejected: number;
  retrying: number;
  failed: number;
  nearDeadline: string[];
}

export async function processOutbox(store: OutboxStore, opts: IssueOptions & { limit?: number } = {}): Promise<ProcessReport> {
  const now = opts.now ?? (() => new Date());
  const rows = await store.claimDue(opts.limit ?? 50, now());
  const report: ProcessReport = { processed: 0, accepted: 0, rejected: 0, retrying: 0, failed: 0, nearDeadline: [] };
  // Keep per-org order (chained documents must reach the authority in sequence).
  rows.sort((a, b) => (a.orgId === b.orgId ? (a.prepared.counter ?? 0) - (b.prepared.counter ?? 0) : a.createdAt.localeCompare(b.createdAt)));
  for (const row of rows) {
    const connection = await store.getConnection(row.orgId, row.country);
    if (!connection) {
      await store.update(row.id, { status: "queued", nextAttemptAt: new Date(now().getTime() + 3600_000).toISOString() });
      report.retrying++;
      continue;
    }
    const out = await submitRow(store, row, connection, opts);
    report.processed++;
    if (out.status === "accepted" || out.status === "accepted_with_warnings" || out.status === "not_required") report.accepted++;
    else if (out.status === "rejected") report.rejected++;
    else if (out.status === "failed") report.failed++;
    else report.retrying++;
    if (out.deadlineAt && !FINAL.includes(out.status) && new Date(out.deadlineAt).getTime() - now().getTime() < 6 * 3600_000) {
      report.nearDeadline.push(out.id);
    }
  }
  return report;
}

/** In-memory store for tests and local development. */
export class MemoryOutboxStore implements OutboxStore {
  rows = new Map<string, OutboxRow>();
  chains = new Map<string, ChainState>();
  constructor(public connections: EInvoiceConnection[] = []) {}
  async getConnection(orgId: string, country: string) {
    return this.connections.find((c) => c.orgId === orgId && c.country === country) ?? null;
  }
  async nextChain(orgId: string, adapter: string) {
    const s = this.chains.get(`${orgId}:${adapter}`) ?? { counter: 0, previousHash: "" };
    return { counter: s.counter + 1, previousHash: s.previousHash };
  }
  async commitChain(orgId: string, adapter: string, state: ChainState) {
    this.chains.set(`${orgId}:${adapter}`, state);
  }
  async insert(row: OutboxRow) {
    this.rows.set(row.id, structuredClone(row));
  }
  async update(id: string, patch: Partial<OutboxRow>) {
    const r = this.rows.get(id);
    if (r) this.rows.set(id, { ...r, ...structuredClone(patch) });
  }
  async claimDue(limit: number, now: Date) {
    const due = [...this.rows.values()].filter((r) => !FINAL.includes(r.status) && r.status !== "submitting" && r.nextAttemptAt <= now.toISOString()).slice(0, limit);
    due.forEach((r) => (r.status = "submitting"));
    return due.map((r) => structuredClone(r));
  }
}
