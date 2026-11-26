-- Handover: the renter's confirmation that they have received the car.
--
-- Hayame holds what the renter paid until this is recorded. The confirmation
-- alerts the office, an admin approves the release, and the host is paid.
--
-- Run once in the Supabase SQL editor. Safe to run again.
--
-- Security model: row level security is ON with NO policies, so the browser and
-- the apps can never read or write this table directly. Everything goes through
-- the server (service role), which checks who is asking first.

create table if not exists public.booking_handovers (
  booking_id uuid primary key references public.bookings(id) on delete cascade,
  renter_id uuid references public.profiles(id) on delete set null,
  -- When the renter was reminded, on pick-up day, to confirm.
  reminded_at timestamptz,
  -- When the office was told the renter had still not confirmed.
  office_chased_at timestamptz,
  -- Set once, when the car is confirmed as received. Never cleared.
  confirmed_at timestamptz,
  -- 'renter': the renter pressed the button. 'admin': the office confirmed it
  -- for them after checking (the note says how).
  confirmed_by text check (confirmed_by in ('renter', 'admin')),
  confirmed_by_name text,
  note text,
  ip text,
  user_agent text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists booking_handovers_confirmed_idx
  on public.booking_handovers (confirmed_at desc);

alter table public.booking_handovers enable row level security;
revoke all on public.booking_handovers from anon, authenticated;
