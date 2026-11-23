-- Hosts can keep a listing within Greater Accra. On (the default) the car can
-- be taken anywhere, with the listing's outside-region fee; off, the booking
-- routes refuse a trip area outside Greater Accra Region.
--
-- Apply this before deploying the matching server release: the booking routes
-- and the mobile list endpoint read the new column.

alter table public.cars
  add column if not exists allow_outside_accra boolean not null default true;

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
      and column_name = 'allow_outside_accra'
  ) then
    return;
  end if;

  current_def := rtrim(pg_get_viewdef('public.car_search_view'::regclass, true), E'; \n');
  execute format(
    'create or replace view public.car_search_view as '
    || 'select v.*, coalesce(c.allow_outside_accra, true) as allow_outside_accra '
    || 'from (%s) v left join public.cars c on c.id = v.id',
    current_def
  );
end $$;

grant select on public.car_search_view to anon, authenticated;
