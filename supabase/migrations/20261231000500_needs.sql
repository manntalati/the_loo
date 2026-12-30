-- My needs: what someone has to have in a bathroom, and people's answers to "does it have this?"

-- What somebody needs can say something about their health. It gets a table of its own,
-- which nothing else reads, and no row at all for someone who hasn't picked anything.
create table public.my_needs (
  user_id uuid primary key references public.profiles on delete cascade,
  needs text[] not null check (cardinality(needs) between 1 and 5 and needs <@
    array['accessible', 'changing-table', 'gender-neutral', 'single-occupancy', 'period-products'])
);
alter table public.my_needs enable row level security;
revoke all on public.my_needs from anon, authenticated;
grant select, insert, update, delete on public.my_needs to authenticated;
create policy "only mine" on public.my_needs for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Answers. Who gave one is as private as what they need, since people get asked about
-- their own needs. Only the counts are for everyone.
create table public.amenity_answers (
  bathroom_id uuid not null references public.bathrooms on delete cascade,
  amenity text not null check (amenity in
    ('accessible', 'changing-table', 'gender-neutral', 'single-occupancy', 'period-products')),
  user_id uuid not null references public.profiles on delete cascade,
  has boolean not null,
  primary key (bathroom_id, amenity, user_id)
);
create index on public.amenity_answers (user_id);
alter table public.amenity_answers enable row level security;
revoke all on public.amenity_answers from anon, authenticated;
grant select on public.amenity_answers to authenticated;
create policy "read own answers" on public.amenity_answers for select to authenticated using (user_id = (select auth.uid()));

alter table public.bathrooms
  -- How many said yes and no to each: { "accessible": [3, 1] }. private.cards sends it along.
  add column answers jsonb not null default '{}',
  -- What the map says it doesn't have. The other half of `amenities`.
  add column lacks text[] not null default '{}' check (cardinality(lacks) <= 20);
grant insert (lacks) on public.bathrooms to authenticated;

create function private.count_answers() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  place uuid := coalesce(new.bathroom_id, old.bathroom_id);
begin
  -- Taking the lock on its own first means the count includes anyone ahead of us.
  perform 1 from public.bathrooms where id = place for no key update;
  update public.bathrooms set answers = (
    select coalesce(jsonb_object_agg(amenity, jsonb_build_array(yes, no)), '{}') from (
      select amenity, count(*) filter (where has) as yes, count(*) filter (where not has) as no
      from public.amenity_answers where bathroom_id = place group by amenity
    ) a
  ) where id = place;
  return null;
end $$;
revoke execute on function private.count_answers() from public;
create trigger count_answers after insert or update or delete on public.amenity_answers
  for each row execute function private.count_answers();

/*
 * Says whether a bathroom has something. null takes the answer back.
 *
 * A map place nobody has used yet gets its row in bathrooms here, not from the app, so
 * that created_by stays empty. Members can read created_by, and next to a count of one
 * it would say who answered. `p_place` is the phone's copy, for places we don't list.
 */
create function public.answer_amenity(p_bathroom_id uuid, p_amenity text, p_has boolean, p_place jsonb default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.require_user();
begin
  if p_has is null then
    delete from public.amenity_answers where bathroom_id = p_bathroom_id and amenity = p_amenity and user_id = uid;
    return;
  end if;
  if not exists (select 1 from public.bathrooms where id = p_bathroom_id)
    and not exists (select 1 from public.removed_places where id = p_bathroom_id) then
    insert into public.bathrooms (id, venue, name, place_type, city, lat, lng, access, unconfirmed)
      select id, name, coalesce(nullif(street, ''), 'Main bathroom'), kind, city, lat, lng, access, true
      from public.places where id = p_bathroom_id
    on conflict (id) do nothing;
    if not found and p_bathroom_id::text ~ '^05300000-000[123]-8000-8000-' and p_place is not null then
      insert into public.bathrooms
        (id, venue, name, place_type, city, lat, lng, access, access_note, directions_note, amenities, lacks, unconfirmed)
      values (p_bathroom_id, p_place->>'venue', p_place->>'name', p_place->>'placeType', p_place->>'city',
        (p_place->>'lat')::float8, (p_place->>'lng')::float8, p_place->>'access', p_place->>'accessNote', p_place->>'directionsNote',
        array(select jsonb_array_elements_text(p_place->'amenities')), array(select jsonb_array_elements_text(p_place->'lacks')),
        coalesce((p_place->>'unconfirmed')::boolean, false))
      on conflict (id) do nothing;
    end if;
  end if;
  if not exists (select 1 from public.bathrooms where id = p_bathroom_id) then
    raise exception 'That is already gone' using errcode = 'P0002';
  end if;
  insert into public.amenity_answers (bathroom_id, amenity, user_id, has) values (p_bathroom_id, p_amenity, uid, p_has)
  on conflict (bathroom_id, amenity, user_id) do update set has = excluded.has;
end $$;

/*
 * The closest bathrooms known to have each thing people can need, within about 40 km.
 * In a busy city the few hundred that bathrooms_near sends may hold hardly any. It sends
 * them for every need and the phone picks, so asking doesn't say which ones someone has.
 */
create function public.known_near(p_lat double precision, p_lng double precision) returns jsonb
language sql stable set search_path = '' as $$
  with needs as (
    select array['accessible', 'changing-table', 'gender-neutral', 'single-occupancy', 'period-products'] as ids
  ), told as (
    select b.id, b.raters, b.tags, b.amenities, b.answers,
      power(b.lat - p_lat, 2) + power((b.lng - p_lng) * cos(radians(p_lat)), 2) as away
    from public.bathrooms b, needs
    where b.lat between p_lat - 0.36 and p_lat + 0.36
      and b.lng between p_lng - 0.36 / greatest(cos(radians(p_lat)), 0.05) and p_lng + 0.36 / greatest(cos(radians(p_lat)), 0.05)
      and (b.tags ?| needs.ids or b.amenities && needs.ids or b.answers ?| needs.ids)
  ), closest as (
    select told.id, row_number() over (partition by need order by away) as n
    from told, needs, unnest(needs.ids) need
    -- About what settle in lib/needs.ts does. The phone has the last word.
    where need = any(told.amenities) or (told.answers->need->>0)::int >= 2
      or ((told.tags->>need)::int > 0 and (told.tags->>need)::int * 2 >= told.raters)
  )
  select jsonb_build_object('bathrooms', private.cards(array(select distinct id from closest where n <= 40)));
$$;

grant execute on function public.answer_amenity(uuid, text, boolean, jsonb) to authenticated;
grant execute on function public.known_near(double precision, double precision) to anon, authenticated;
