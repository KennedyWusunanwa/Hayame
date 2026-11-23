-- Hosts choose the shortest trip they accept on each listing (1 to 30 days).
-- Until now the only choice was `allow_one_day_booking` (1 day) or the 2-day
-- default; some hosts want 3 days or more.
--
-- Apply this before deploying the matching server release: the booking routes
-- and the mobile list endpoint read the new column.
--
-- `allow_one_day_booking` stays, kept equal to (min_trip_days = 1) by a trigger,
-- so app builds that only know the 1-day switch keep working:
--   * an old build turning the switch on sets the minimum to 1 day;
--   * turning it off from 1 day sets the minimum back to 2 days;
--   * saving a listing without touching the switch leaves the minimum alone.

alter table public.cars
  add column if not exists min_trip_days smallint;

update public.cars
set min_trip_days = case when allow_one_day_booking then 1 else 2 end
where min_trip_days is null;

alter table public.cars
  alter column min_trip_days set default 2,
  alter column min_trip_days set not null;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'cars_min_trip_days_range'
  ) then
    alter table public.cars
      add constraint cars_min_trip_days_range check (min_trip_days between 1 and 30);
  end if;
end $$;

create or replace function public.cars_sync_min_trip_days()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'INSERT' then
    -- An older app sends only the switch; a newer one sends the minimum.
    if coalesce(new.allow_one_day_booking, false) or new.min_trip_days = 1 then
      new.min_trip_days := 1;
    end if;
  elsif new.min_trip_days is distinct from old.min_trip_days then
    null; -- The minimum was set directly: it wins.
  elsif new.allow_one_day_booking is distinct from old.allow_one_day_booking then
    if coalesce(new.allow_one_day_booking, false) then
      new.min_trip_days := 1;
    elsif old.min_trip_days = 1 then
      new.min_trip_days := 2;
    end if;
  end if;
  new.min_trip_days := coalesce(new.min_trip_days, 2);
  new.allow_one_day_booking := new.min_trip_days = 1;
  return new;
end $$;

drop trigger if exists cars_sync_min_trip_days on public.cars;
create trigger cars_sync_min_trip_days
  before insert or update on public.cars
  for each row execute function public.cars_sync_min_trip_days();

-- car_search_view lists its columns explicitly; append the new one to whatever
-- definition is live (see db/patch_cars_allow_one_day_booking.sql for why).
do $$
declare
  current_def text;
begin
  if not exists (
    select 1 from pg_views
    where schemaname = 'public' and viewname = 'car_search_view'
  ) then
    return;
  end if;

  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'car_search_view'
      and column_name = 'min_trip_days'
  ) then
    return;
  end if;

  current_def := rtrim(pg_get_viewdef('public.car_search_view'::regclass, true), E'; \n');
  execute format(
    'create or replace view public.car_search_view as '
    || 'select v.*, coalesce(c.min_trip_days, 2)::int as min_trip_days '
    || 'from (%s) v left join public.cars c on c.id = v.id',
    current_def
  );
end $$;

grant select on public.car_search_view to anon, authenticated;
