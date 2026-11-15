-- Host payouts: where each host is paid, and a ledger of every payment made to them.
--
-- Run once in the Supabase SQL editor. Safe to run again.
--
-- Security model: row level security is ON with NO policies, so the browser and
-- the apps can never read or write these tables directly. Everything goes
-- through the server (service role), which checks who is asking first.

create extension if not exists pgcrypto;

-- One payout destination per host: a bank account or a mobile money wallet.
create table if not exists public.host_payout_methods (
  id uuid primary key default gen_random_uuid(),
  host_id uuid not null unique references public.profiles(id) on delete cascade,
  method text not null check (method in ('bank', 'mobile_money')),
  provider_code text not null,
  provider_name text not null,
  account_number text not null,
  account_name text not null,
  -- The name the bank or network returned for this number, when it could be checked.
  resolved_name text,
  name_verified boolean not null default false,
  paystack_recipient_code text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Every time a host sets or changes where they are paid. Never edited or deleted:
-- it is the trail used to investigate a hijacked account.
create table if not exists public.host_payout_method_changes (
  id uuid primary key default gen_random_uuid(),
  host_id uuid not null references public.profiles(id) on delete cascade,
  action text not null check (action in ('set', 'changed', 'removed')),
  method text,
  provider_name text,
  account_number_last4 text,
  account_name text,
  ip text,
  user_agent text,
  created_at timestamptz not null default now()
);
create index if not exists host_payout_method_changes_host_idx
  on public.host_payout_method_changes (host_id, created_at desc);

-- One row per payment to a host. Rows are never deleted; a payment that did not
-- go through is marked failed or reversed instead.
create table if not exists public.host_payouts (
  id uuid primary key default gen_random_uuid(),
  host_id uuid not null references public.profiles(id) on delete restrict,
  amount numeric(12, 2) not null check (amount > 0),
  transfer_fee numeric(12, 2) not null default 0 check (transfer_fee >= 0),
  currency text not null default 'GHS',
  channel text not null check (channel in ('manual', 'paystack')),
  status text not null check (status in ('processing', 'paid', 'failed', 'reversed')),
  -- Our own reference; unique, so the same payment can never be recorded twice.
  reference text not null unique,
  -- The bank's or network's reference for a payment made by hand.
  external_reference text,
  paystack_transfer_code text,
  -- Where the money went, copied at the time of payment (the host may change it later).
  method text not null,
  provider_code text,
  provider_name text not null,
  account_number text not null,
  account_name text not null,
  note text,
  failure_reason text,
  created_by text not null,
  created_by_name text,
  created_at timestamptz not null default now(),
  paid_at timestamptz,
  updated_at timestamptz not null default now()
);
create index if not exists host_payouts_host_idx on public.host_payouts (host_id, created_at desc);
create index if not exists host_payouts_status_idx on public.host_payouts (status, created_at desc);

-- Which bookings each payout covers. booking_id is UNIQUE: the database itself
-- refuses to pay the same booking twice, whatever the application does.
-- When a payout fails or is reversed its rows here are removed, which makes
-- those bookings payable again.
create table if not exists public.host_payout_items (
  payout_id uuid not null references public.host_payouts(id) on delete cascade,
  booking_id uuid not null unique references public.bookings(id) on delete restrict,
  amount numeric(12, 2) not null check (amount >= 0),
  created_at timestamptz not null default now(),
  primary key (payout_id, booking_id)
);
create index if not exists host_payout_items_payout_idx on public.host_payout_items (payout_id);

alter table public.host_payout_methods enable row level security;
alter table public.host_payout_method_changes enable row level security;
alter table public.host_payouts enable row level security;
alter table public.host_payout_items enable row level security;

revoke all on public.host_payout_methods from anon, authenticated;
revoke all on public.host_payout_method_changes from anon, authenticated;
revoke all on public.host_payouts from anon, authenticated;
revoke all on public.host_payout_items from anon, authenticated;

-- Records a payout and the bookings it covers in ONE transaction: either the
-- whole payout is written or none of it is. If any booking has already been
-- paid, the unique index stops everything and nothing is saved.
create or replace function public.record_host_payout(
  p_host_id uuid,
  p_amount numeric,
  p_transfer_fee numeric,
  p_channel text,
  p_status text,
  p_reference text,
  p_external_reference text,
  p_method text,
  p_provider_code text,
  p_provider_name text,
  p_account_number text,
  p_account_name text,
  p_note text,
  p_created_by text,
  p_created_by_name text,
  p_items jsonb
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_sum numeric;
begin
  select coalesce(sum((item->>'amount')::numeric), 0) into v_sum
  from jsonb_array_elements(p_items) as item;
  if round(v_sum, 2) <> round(p_amount, 2) then
    raise exception 'payout amount % does not match its bookings %', p_amount, v_sum;
  end if;

  insert into public.host_payouts (
    host_id, amount, transfer_fee, channel, status, reference, external_reference,
    method, provider_code, provider_name, account_number, account_name, note,
    created_by, created_by_name, paid_at
  ) values (
    p_host_id, p_amount, coalesce(p_transfer_fee, 0), p_channel, p_status, p_reference, nullif(p_external_reference, ''),
    p_method, p_provider_code, p_provider_name, p_account_number, p_account_name, nullif(p_note, ''),
    p_created_by, p_created_by_name, case when p_status = 'paid' then now() else null end
  ) returning id into v_id;

  insert into public.host_payout_items (payout_id, booking_id, amount)
  select v_id, (item->>'booking_id')::uuid, (item->>'amount')::numeric
  from jsonb_array_elements(p_items) as item;

  return v_id;
end;
$$;

revoke all on function public.record_host_payout(
  uuid, numeric, numeric, text, text, text, text, text, text, text, text, text, text, text, text, jsonb
) from public, anon, authenticated;
