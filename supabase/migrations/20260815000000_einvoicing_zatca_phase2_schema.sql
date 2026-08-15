-- ZATCA Phase 2 (Integration Phase) e-invoicing schema.
-- Deliberately a separate module from the existing `invoices` / `billify_invoices`
-- tables, which are generic app billing and have no fiscal/compliance semantics.
--
-- NOT YET APPLIED. Draft for review before running against any environment.
-- After applying, regenerate src/integrations/supabase/types.ts from the live schema.

-- ---------------------------------------------------------------------------
-- Branches: multi-branch invoicing under a single org's VAT registration.
-- ZATCA requires the seller address (building number, additional number,
-- street, city, postal code) per invoice; branches carry that address.
-- ---------------------------------------------------------------------------
create table einvoicing_branches (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  branch_name text not null,
  vat_registration_number text not null,
  street text not null,
  building_number text not null,
  additional_number text not null,
  city text not null,
  postal_code text not null,
  district text,
  country_code text not null default 'SA',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index einvoicing_branches_org_id_idx on einvoicing_branches(org_id);

-- ---------------------------------------------------------------------------
-- CSID lifecycle: CSR -> Compliance CSID -> 6-sample check -> Production CSID.
-- Private keys are NEVER stored in this table -- only references into a
-- secrets manager (e.g. Supabase Vault / KMS). Storing raw key material in
-- a normal Postgres table would itself be a compliance and security failure.
-- ---------------------------------------------------------------------------
create type einvoicing_csid_status as enum (
  'csr_generated',
  'compliance_requested',
  'compliance_issued',
  'compliance_check_passed',
  'production_requested',
  'production_issued',
  'revoked'
);

create table einvoicing_csids (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references einvoicing_branches(id),
  status einvoicing_csid_status not null default 'csr_generated',
  csr_pem text not null,
  private_key_secret_ref text not null,
  compliance_csid_secret_ref text,
  compliance_request_id text,
  production_csid_secret_ref text,
  production_request_id text,
  binary_security_token text,
  issued_at timestamptz,
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index einvoicing_csids_branch_id_idx on einvoicing_csids(branch_id);

-- Only one active (non-revoked) production CSID per branch at a time.
create unique index einvoicing_csids_one_active_production_per_branch
  on einvoicing_csids(branch_id)
  where status = 'production_issued';

-- ---------------------------------------------------------------------------
-- Per-branch ICV counter. Incremented atomically via
-- `update ... set last_icv = last_icv + 1 returning last_icv`
-- inside the same transaction that inserts the einvoice row, so a rolled
-- back invoice never leaves a gap (no invoice = no number was ever issued).
-- ---------------------------------------------------------------------------
create table einvoicing_branch_counters (
  branch_id uuid primary key references einvoicing_branches(id),
  last_icv bigint not null default 0
);

-- ---------------------------------------------------------------------------
-- Core invoice record.
-- ---------------------------------------------------------------------------
create type einvoicing_invoice_type as enum ('standard', 'simplified');
create type einvoicing_invoice_subtype as enum ('invoice', 'credit_note', 'debit_note');

create type einvoicing_submission_status as enum (
  'draft',
  'signed',
  'queued',
  'submitted',
  'cleared',
  'reported',
  'rejected',
  'failed'
);

create table einvoices (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id),
  branch_id uuid not null references einvoicing_branches(id),

  -- ZATCA-mandated identifiers
  uuid uuid not null default gen_random_uuid(),
  icv bigint not null,
  invoice_number text not null,
  invoice_type einvoicing_invoice_type not null,
  invoice_subtype einvoicing_invoice_subtype not null default 'invoice',

  -- Hash chain
  previous_invoice_hash text not null,
  invoice_hash text,

  -- Credit/debit note linkage (required when invoice_subtype <> 'invoice')
  original_invoice_id uuid references einvoices(id),

  -- Document artifacts
  xml_content text,
  signature text,
  qr_code text,
  csid_id uuid references einvoicing_csids(id),

  -- Submission lifecycle
  submission_status einvoicing_submission_status not null default 'draft',
  zatca_response jsonb,
  cleared_at timestamptz,
  reported_at timestamptz,

  -- Commercial fields
  customer_name text not null,
  customer_vat_number text,
  currency text not null default 'SAR',
  total_excl_vat numeric(18,2) not null,
  vat_amount numeric(18,2) not null,
  total_incl_vat numeric(18,2) not null,
  issue_date date not null,
  issue_time time not null,

  -- Retention: ZATCA requires 6-year archival.
  retain_until date not null generated always as (issue_date + interval '6 years') stored,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint einvoices_credit_debit_requires_original
    check (invoice_subtype = 'invoice' or original_invoice_id is not null)
);

-- Gapless enforcement: exactly one invoice per (branch, icv).
create unique index einvoices_branch_icv_unique on einvoices(branch_id, icv);
create index einvoices_org_id_idx on einvoices(org_id);
create index einvoices_branch_id_idx on einvoices(branch_id);
create index einvoices_submission_status_idx on einvoices(submission_status);
create index einvoices_original_invoice_id_idx on einvoices(original_invoice_id);

create table einvoice_lines (
  id uuid primary key default gen_random_uuid(),
  einvoice_id uuid not null references einvoices(id) on delete cascade,
  line_number integer not null,
  description text not null,
  quantity numeric(18,4) not null,
  unit_price numeric(18,4) not null,
  vat_rate numeric(5,2) not null,
  vat_amount numeric(18,2) not null,
  line_total numeric(18,2) not null,
  created_at timestamptz not null default now(),
  unique (einvoice_id, line_number)
);

-- ---------------------------------------------------------------------------
-- Offline submission queue: invoice creation must never block on ZATCA
-- being reachable. Workers poll this table and retry with backoff.
-- ---------------------------------------------------------------------------
create type einvoicing_queue_status as enum ('pending', 'in_progress', 'succeeded', 'failed');

create table einvoicing_submission_queue (
  id uuid primary key default gen_random_uuid(),
  einvoice_id uuid not null references einvoices(id) on delete cascade,
  flow einvoicing_invoice_type not null, -- standard -> clearance, simplified -> reporting
  status einvoicing_queue_status not null default 'pending',
  attempt_count integer not null default 0,
  last_attempt_at timestamptz,
  next_retry_at timestamptz not null default now(),
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index einvoicing_submission_queue_status_idx
  on einvoicing_submission_queue(status, next_retry_at);

-- ---------------------------------------------------------------------------
-- updated_at maintenance
-- ---------------------------------------------------------------------------
create or replace function einvoicing_set_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

create trigger einvoicing_branches_set_updated_at
  before update on einvoicing_branches
  for each row execute function einvoicing_set_updated_at();

create trigger einvoicing_csids_set_updated_at
  before update on einvoicing_csids
  for each row execute function einvoicing_set_updated_at();

create trigger einvoices_set_updated_at
  before update on einvoices
  for each row execute function einvoicing_set_updated_at();

create trigger einvoicing_submission_queue_set_updated_at
  before update on einvoicing_submission_queue
  for each row execute function einvoicing_set_updated_at();
