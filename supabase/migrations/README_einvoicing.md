# ZATCA Phase 2 e-invoicing schema — draft

`20260815000000_einvoicing_zatca_phase2_schema.sql` is a **draft, not yet applied**
to any environment. Review before running.

## Why a separate schema, not the existing `invoices` table

The existing `invoices` / `billify_invoices` tables are generic app billing
(`amount_sar`, `customer`, `vat_percent`, status `draft|sent|paid|overdue|void`)
with no fiscal semantics. Retrofitting ZATCA fields onto them would couple
unrelated billing UI to compliance-critical, audited state. The `einvoic*`
tables are a dedicated module.

## Key design decisions (per Phase 0 answers)

- **Multi-branch**: `einvoicing_branches` holds one row per physical branch,
  each with its own ZATCA-required address fields and, in practice, its own
  CSID and ICV counter — ZATCA issues a device/branch its own certificate.
- **Both flows**: `einvoicing_submission_queue.flow` routes `standard`
  invoices to the B2B clearance path and `simplified` invoices to the B2C
  reporting path.
- **Gapless ICV**: `einvoicing_branch_counters` is incremented atomically
  (`update ... set last_icv = last_icv + 1 returning last_icv`) inside the
  same transaction that inserts the `einvoices` row. A rolled-back insert
  also rolls back the counter increment, so no invoice number is ever
  issued and then abandoned.
- **PIH chaining**: `previous_invoice_hash` must be populated by the
  application from the prior invoice's `invoice_hash` for that same
  `branch_id`/`icv - 1` *before* insert, inside the same transaction as the
  ICV allocation, to prevent a race between two invoices computing PIH from
  the same predecessor. The unique `(branch_id, icv)` index is the backstop
  that makes a broken chain fail loudly instead of silently.
- **No private key material in the DB**: `einvoicing_csids` stores only
  `*_secret_ref` columns pointing into a secrets manager (Supabase Vault or
  external KMS) — never raw PEM private keys.
- **Retention**: `einvoices.retain_until` is a generated column
  (`issue_date + 6 years`), so archival/deletion tooling has a single
  source of truth instead of recomputing it ad hoc.

## Not yet decided / open questions

- Whether CSID rotation is per-branch or per-device-within-branch (ZATCA
  allows multiple devices per branch in some setups) — current schema
  assumes one active production CSID per branch (see the partial unique
  index). Revisit once you confirm device-count assumptions with the
  ZATCA relationship owner.
- Storage location for `xml_content` — currently inline `text` on
  `einvoices`. At scale this likely wants to move to object storage with a
  reference column instead, once real invoice volume is known.

## Before applying

1. Confirm the `organizations(id)` FK target matches your actual org table
   (verified present in current `types.ts`).
2. Regenerate `src/integrations/supabase/types.ts` after applying, so the
   app has typed access to the new tables.
3. This has not been run against any database — nothing changes until it's
   applied via `supabase db push` or the SQL editor, with your review.
