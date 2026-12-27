-- Places that probably have a bathroom: restaurants, gas stations, libraries and so on
-- in several hundred cities. Loaded by scripts/places/load.mjs, never written by the app.
--
-- They are kept apart from bathrooms because nobody has confirmed them. The app copies
-- one into bathrooms, under the same id, the first time someone ranks, saves or lists it.

create extension if not exists pg_trgm with schema extensions;

create table public.places (
  id uuid primary key,
  name text not null check (char_length(btrim(name)) between 1 and 100),
  -- The name in lowercase without accents, so "cafe" finds "Café". Set by the loader.
  search text not null,
  kind text not null check (kind in ('library','gas','restaurant','cafe','shop','transit','hotel','venue')),
  access text not null check (access in ('public','customers')),
  street text not null default '' check (char_length(street) <= 100),
  city text not null check (char_length(btrim(city)) between 1 and 80),
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180)
);
create index on public.places (lat, lng);
create index on public.places using gin (search extensions.gin_trgm_ops);

alter table public.places enable row level security;
grant select on public.places to anon, authenticated;
create policy "anyone reads places" on public.places for select to anon, authenticated using (true);

-- Bathrooms a moderator took down. The maps they came from still list them, so the app
-- has to be told to leave them out.
create table public.removed_places (
  id uuid primary key,
  removed_at timestamptz not null default now()
);
alter table public.removed_places enable row level security;
grant select on public.removed_places to anon, authenticated;
create policy "anyone reads removed places" on public.removed_places for select to anon, authenticated using (true);

/* The nearest places of each kind within about 15 km, so restaurants don't crowd out gas stations. */
create function public.places_near(p_lat double precision, p_lng double precision) returns setof public.places
language sql stable set search_path = '' as $$
  with box as (
    select p, power(p.lat - p_lat, 2) + power((p.lng - p_lng) * cos(radians(p_lat)), 2) as away
    from public.places p
    where p.lat between p_lat - 0.135 and p_lat + 0.135
      and p.lng between p_lng - 0.135 / greatest(cos(radians(p_lat)), 0.05)
                    and p_lng + 0.135 / greatest(cos(radians(p_lat)), 0.05)
  ), nearest as (
    select p, away, row_number() over (partition by (p).kind order by away) as n from box
  )
  select (p).* from nearest where n <= case when (p).kind = 'restaurant' then 80 else 40 end order by away;
$$;

/* Places anywhere by name, closest first. The app sends the query folded like the search column. */
create function public.search_places(p_query text, p_lat double precision, p_lng double precision)
returns setof public.places
language sql stable set search_path = '' as $$
  select p.* from public.places p
  where char_length(btrim(p_query)) >= 3
    and p.search like '%' || replace(replace(replace(btrim(p_query), '\', '\\'), '%', '\%'), '_', '\_') || '%'
  order by power(p.lat - p_lat, 2) + power((p.lng - p_lng) * cos(radians(p_lat)), 2)
  limit 30;
$$;

grant execute on function
  public.places_near(double precision, double precision),
  public.search_places(text, double precision, double precision)
to anon, authenticated;

/* A bathroom that's taken down should stay down. */
create function private.remember_removed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.removed_places (id) values (old.id) on conflict do nothing;
  delete from public.places where id = old.id;
  return null;
end $$;
create trigger remember_removed after delete on public.bathrooms
  for each row execute function private.remember_removed();

-- Copied from a map and not ranked yet, so the app can say so.
alter table public.bathrooms add column unconfirmed boolean not null default false;
grant insert (unconfirmed) on public.bathrooms to authenticated;

alter policy "members add bathrooms" on public.bathrooms
  with check (created_by = (select auth.uid())
    and not exists (select 1 from public.removed_places r where r.id = bathrooms.id));
