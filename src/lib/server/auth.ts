import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { NextApiRequest } from "next";

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

/** Supabase client acting as the calling user (RLS applies). */
export function userClient(req: NextApiRequest): SupabaseClient {
  const url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const token = (req.headers.authorization ?? "").replace(/^Bearer\s+/i, "");
  if (!url || !anon) throw new HttpError(500, "Supabase is not configured");
  if (!token) throw new HttpError(401, "Missing bearer token");
  return createClient(url, anon, { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false } });
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function requireOrgMember(db: SupabaseClient, orgId: string): Promise<void> {
  if (!UUID.test(orgId)) throw new HttpError(400, "Invalid orgId");
  const { data, error } = await db.rpc("is_org_member", { _org_id: orgId });
  if (error) throw new HttpError(401, "Not authenticated");
  if (!data) throw new HttpError(403, "Not a member of this organization");
}
