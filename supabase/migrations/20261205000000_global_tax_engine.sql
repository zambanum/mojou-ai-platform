-- Mojou global tax engine & e-invoicing
-- Safe to run more than once.
-- Adds: tax registrations, runtime rate overrides, e-invoicing connections,
-- chain state (ZATCA ICV/PIH), the submission outbox, and tax snapshot columns
-- on existing invoice tables.

-- ---------------------------------------------------------------------------
-- Tax registrations: where an org is registered to collect tax
-- (home country, EU OSS, US states with nexus, CA provinces, KSA non-resident VAT ...)
-- ---------------------------------------------------------------------------
create table if not exists public.tax_registrations (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  country char(2) not null,
  region text,
  tax_id text,
  scheme text not null default 'standard' check (scheme in ('standard','oss','ioss','simplified','vat_on_e_services')),
  is_home boolean not null default false,
  valid_from date,
  valid_to date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (org_id, country, region, scheme)
);
create index if not exists tax_registrations_org_idx on public.tax_registrations(org_id);

-- ---------------------------------------------------------------------------
-- Rate overrides: correct a rate without a deploy. org_id null = platform-wide
-- (only platform admins). For US states the rate is the combined local rate.
-- ---------------------------------------------------------------------------
create table if not exists public.tax_rate_overrides (
  id uuid primary key default gen_random_uuid(),
  org_id uuid references public.organizations(id) on delete cascade,
  country char(2) not null,
  region text,
  band text check (band in ('standard','reduced','reduced2','super_reduced','parking','zero','exempt')),
  category text,
  rate numeric(7,4) not null check (rate >= 0 and rate < 100),
  valid_from date,
  valid_to date,
  reason text,
  created_by uuid,
  created_at timestamptz not null default now()
);
create index if not exists tax_rate_overrides_country_idx on public.tax_rate_overrides(country, region);

-- ---------------------------------------------------------------------------
-- E-invoicing connections. Secrets live in Supabase Vault; only their ids here.
-- ---------------------------------------------------------------------------
create table if not exists public.einvoice_connections (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  country char(2) not null,
  adapter text not null check (adapter in ('zatca','fbr_di','fbr_pos','india_irp','peppol','uk_mtd','aggregator','pdf_only')),
  environment text not null default 'sandbox' check (environment in ('sandbox','simulation','production')),
  config jsonb not null default '{}'::jsonb,
  -- { "privateKey": "<vault secret uuid>", "token": "<vault secret uuid>", ... }
  secret_ids jsonb not null default '{}'::jsonb,
  status text not null default 'draft' check (status in ('draft','onboarding','active','disabled','error')),
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (org_id, country)
);

-- ---------------------------------------------------------------------------
-- Chain state for sequenced documents (ZATCA ICV + previous invoice hash).
-- ---------------------------------------------------------------------------
create table if not exists public.einvoice_chain_state (
  org_id uuid not null references public.organizations(id) on delete cascade,
  adapter text not null,
  counter bigint not null default 0,
  previous_hash text not null default '',
  updated_at timestamptz not null default now(),
  primary key (org_id, adapter)
);

-- Reserve the next counter; the row stays locked until the calling transaction ends.
create or replace function public.einvoice_next_chain(_org_id uuid, _adapter text)
returns table(counter bigint, previous_hash text)
language plpgsql security definer set search_path = public as $$
begin
  insert into public.einvoice_chain_state(org_id, adapter) values (_org_id, _adapter)
  on conflict (org_id, adapter) do nothing;
  return query
    select s.counter + 1, s.previous_hash
    from public.einvoice_chain_state s
    where s.org_id = _org_id and s.adapter = _adapter
    for update;
end $$;

create or replace function public.einvoice_commit_chain(_org_id uuid, _adapter text, _counter bigint, _hash text)
returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.einvoice_chain_state
     set counter = _counter, previous_hash = _hash, updated_at = now()
   where org_id = _org_id and adapter = _adapter and counter = _counter - 1;
  if not found then
    raise exception 'einvoice chain conflict for % / % (counter %)', _org_id, _adapter, _counter;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Submission outbox
-- ---------------------------------------------------------------------------
create table if not exists public.einvoice_submissions (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  country char(2) not null,
  adapter text not null,
  source_table text not null check (source_table in ('invoices','billify_invoices','shop_orders')),
  source_id uuid not null,
  document jsonb not null,
  prepared jsonb not null,
  status text not null default 'queued'
    check (status in ('queued','submitting','pending','accepted','accepted_with_warnings','rejected','retryable_error','not_required','failed')),
  attempts int not null default 0,
  next_attempt_at timestamptz not null default now(),
  deadline_at timestamptz,
  last_result jsonb,
  authority_reference text,
  qr_code text,
  cleared_document text,
  invoice_hash text generated always as (prepared->>'hash') stored,
  counter bigint generated always as ((prepared->>'counter')::bigint) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists einvoice_submissions_due_idx on public.einvoice_submissions(next_attempt_at)
  where status in ('queued','pending','retryable_error');
create index if not exists einvoice_submissions_source_idx on public.einvoice_submissions(source_table, source_id);
create unique index if not exists einvoice_submissions_chain_idx on public.einvoice_submissions(org_id, adapter, counter) where counter is not null;

create or replace function public.claim_einvoice_submissions(_limit int)
returns setof public.einvoice_submissions
language plpgsql security definer set search_path = public as $$
begin
  return query
  update public.einvoice_submissions s
     set status = 'submitting', updated_at = now()
   where s.id in (
     select id from public.einvoice_submissions
      where status in ('queued','pending','retryable_error') and next_attempt_at <= now()
      order by org_id, counter nulls last, created_at
      limit _limit
      for update skip locked)
  returning s.*;
end $$;

-- Rows stuck in 'submitting' (worker crashed) go back to the queue after 10 minutes.
create or replace function public.requeue_stale_einvoice_submissions()
returns int language sql security definer set search_path = public as $$
  with r as (
    update public.einvoice_submissions set status = 'retryable_error', next_attempt_at = now()
     where status = 'submitting' and updated_at < now() - interval '10 minutes'
    returning 1)
  select count(*)::int from r;
$$;

-- ---------------------------------------------------------------------------
-- Tax snapshot on existing documents
-- ---------------------------------------------------------------------------
alter table public.invoices
  add column if not exists currency char(3),
  add column if not exists tax_calculation jsonb,
  add column if not exists place_of_supply char(2),
  add column if not exists einvoice_status text,
  add column if not exists einvoice_reference text,
  add column if not exists einvoice_qr text;

alter table public.billify_invoices
  add column if not exists tax_calculation jsonb,
  add column if not exists place_of_supply char(2),
  add column if not exists einvoice_status text,
  add column if not exists einvoice_reference text,
  add column if not exists einvoice_qr text;

alter table public.shop_orders
  add column if not exists tax_calculation jsonb,
  add column if not exists place_of_supply char(2);

alter table public.customers
  add column if not exists is_business boolean,
  add column if not exists peppol_id text,
  add column if not exists tax_id_verified_at timestamptz,
  add column if not exists tax_id_verification jsonb;

alter table public.org_settings
  add column if not exists region text,
  add column if not exists prices_include_tax boolean not null default false,
  add column if not exists eu_oss boolean not null default false,
  add column if not exists small_business_exempt boolean not null default false;

-- Mirror the outbox status onto the source document.
create or replace function public.sync_einvoice_status()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.source_table = 'invoices' then
    update public.invoices set einvoice_status = new.status, einvoice_reference = coalesce(new.authority_reference, einvoice_reference), einvoice_qr = coalesce(new.qr_code, einvoice_qr) where id = new.source_id;
  elsif new.source_table = 'billify_invoices' then
    update public.billify_invoices set einvoice_status = new.status, einvoice_reference = coalesce(new.authority_reference, einvoice_reference), einvoice_qr = coalesce(new.qr_code, einvoice_qr) where id = new.source_id;
  end if;
  return new;
end $$;
drop trigger if exists einvoice_submissions_sync on public.einvoice_submissions;
create trigger einvoice_submissions_sync after insert or update of status, authority_reference, qr_code
  on public.einvoice_submissions for each row execute function public.sync_einvoice_status();

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------
alter table public.tax_registrations enable row level security;
alter table public.tax_rate_overrides enable row level security;
alter table public.einvoice_connections enable row level security;
alter table public.einvoice_chain_state enable row level security;
alter table public.einvoice_submissions enable row level security;

drop policy if exists "members read tax registrations" on public.tax_registrations;
create policy "members read tax registrations" on public.tax_registrations for select using (public.is_org_member(org_id));
drop policy if exists "admins manage tax registrations" on public.tax_registrations;
create policy "admins manage tax registrations" on public.tax_registrations for all
  using (public.is_org_member(org_id) and public.has_role(auth.uid(), 'admin'::app_role))
  with check (public.is_org_member(org_id) and public.has_role(auth.uid(), 'admin'::app_role));

drop policy if exists "read platform and own overrides" on public.tax_rate_overrides;
create policy "read platform and own overrides" on public.tax_rate_overrides for select
  using (org_id is null or public.is_org_member(org_id));
drop policy if exists "admins manage own overrides" on public.tax_rate_overrides;
create policy "admins manage own overrides" on public.tax_rate_overrides for all
  using (org_id is not null and public.is_org_member(org_id) and public.has_role(auth.uid(), 'admin'::app_role))
  with check (org_id is not null and public.is_org_member(org_id) and public.has_role(auth.uid(), 'admin'::app_role));
-- Platform-wide overrides (org_id null) are written by the service role only.

drop policy if exists "members read connections" on public.einvoice_connections;
create policy "members read connections" on public.einvoice_connections for select using (public.is_org_member(org_id));
drop policy if exists "admins manage connections" on public.einvoice_connections;
create policy "admins manage connections" on public.einvoice_connections for all
  using (public.is_org_member(org_id) and public.has_role(auth.uid(), 'admin'::app_role))
  with check (public.is_org_member(org_id) and public.has_role(auth.uid(), 'admin'::app_role));

drop policy if exists "members read submissions" on public.einvoice_submissions;
create policy "members read submissions" on public.einvoice_submissions for select using (public.is_org_member(org_id));
-- Inserts/updates to submissions and chain state go through the service role (server) only.

revoke execute on function public.einvoice_next_chain(uuid, text) from public, anon, authenticated;
revoke execute on function public.einvoice_commit_chain(uuid, text, bigint, text) from public, anon, authenticated;
revoke execute on function public.claim_einvoice_submissions(int) from public, anon, authenticated;
revoke execute on function public.requeue_stale_einvoice_submissions() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Secrets: resolve Vault secret ids for a connection (service role only).
-- Store secrets with: select vault.create_secret('<value>', 'einvoice:<org>:<country>:<key>');
-- ---------------------------------------------------------------------------
create or replace function public.get_einvoice_secrets(_org_id uuid, _country char(2))
returns jsonb
language plpgsql security definer set search_path = public, vault as $$
declare
  ids jsonb;
  result jsonb := '{}'::jsonb;
  k text;
  v text;
begin
  select secret_ids into ids from public.einvoice_connections where org_id = _org_id and country = _country;
  if ids is null then return result; end if;
  for k, v in select key, value #>> '{}' from jsonb_each(ids) loop
    select result || jsonb_build_object(k, ds.decrypted_secret) into result
      from vault.decrypted_secrets ds where ds.id = v::uuid;
  end loop;
  return result;
end $$;
revoke execute on function public.get_einvoice_secrets(uuid, char) from public, anon, authenticated;
