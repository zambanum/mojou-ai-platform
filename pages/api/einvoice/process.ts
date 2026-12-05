/**
 * POST /api/einvoice/process - outbox worker. Call every minute from a scheduler
 * (Supabase pg_cron + pg_net, Vercel Cron, GitHub Actions ...) with
 * `Authorization: Bearer $CRON_SECRET`.
 */
import { timingSafeEqual } from "node:crypto";
import type { NextApiRequest, NextApiResponse } from "next";
import { processOutbox } from "../../../src/lib/einvoice";
import { SupabaseOutboxStore } from "../../../src/lib/einvoice/supabase-store";

function authorized(req: NextApiRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const given = Buffer.from((req.headers.authorization ?? "").replace(/^Bearer\s+/i, ""));
  const want = Buffer.from(secret);
  return given.length === want.length && timingSafeEqual(given, want);
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });
  if (!authorized(req)) return res.status(401).json({ error: "Unauthorized" });
  try {
    const report = await processOutbox(new SupabaseOutboxStore(), { limit: 100 });
    if (report.nearDeadline.length) console.warn("e-invoices close to their legal submission deadline", report.nearDeadline);
    return res.status(200).json(report);
  } catch (e) {
    console.error("einvoice/process failed", e);
    return res.status(500).json({ error: "Processing failed" });
  }
}
