-- Exact location of each car (the pin the host drops on the map).
--
-- The `cars` table is readable by anyone, so the pin cannot live there.
-- This table has row level security switched on and NO policies, which means
-- only the server (service role) can read or write it. The website and apps
-- never query it directly: they call /api/cars/<id>/location, which gives
-- the exact pin to Hayame admins and the car's own host, and only a blurred
-- area (a circle that contains the car, with its centre moved) to everyone
-- else.
--
-- Safe to run more than once. Run it in the Supabase SQL editor before
-- deploying the code that reads it: until the table exists the maps simply
-- do not appear and saving a pin answers "not ready yet".

create table if not exists public.car_locations (
  car_id uuid primary key references public.cars(id) on delete cascade,
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  -- What the host searched for, or the address Google gave for the pin.
  label text,
  -- Who placed the pin: a host's user id, or "admin:<email>".
  set_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.car_locations enable row level security;

-- No policies on purpose. Make sure the public roles hold no grants either.
revoke all on public.car_locations from anon, authenticated;

notify pgrst, 'reload schema';
