-- More kinds of place, and search that handles many more of them.

-- The list is replaced whole: run `npm run places:load` after this. Bathrooms people have
-- ranked, saved or added live in their own table and aren't touched.
truncate public.places;

alter table public.places drop constraint places_kind_check,
  add constraint places_kind_check check (kind in (
    'restaurant', 'fastfood', 'cafe', 'dessert', 'bar', 'pub', 'brewery', 'club', 'gas',
    'reststop', 'convenience', 'mall', 'department', 'grocery', 'market', 'pharmacy',
    'shop', 'transit', 'airport', 'hotel', 'campground', 'museum', 'cinema', 'theater',
    'music', 'stadium', 'arcade', 'casino', 'attraction', 'venue', 'park', 'beach',
    'gym', 'sports', 'spa', 'public', 'library', 'community', 'government', 'hospital',
    'campus', 'worship'));
alter table public.bathrooms drop constraint bathrooms_place_type_check,
  add constraint bathrooms_place_type_check check (place_type in (
    'restaurant', 'fastfood', 'cafe', 'dessert', 'bar', 'pub', 'brewery', 'club', 'gas',
    'reststop', 'convenience', 'mall', 'department', 'grocery', 'market', 'pharmacy',
    'shop', 'transit', 'airport', 'hotel', 'campground', 'museum', 'cinema', 'theater',
    'music', 'stadium', 'arcade', 'casino', 'attraction', 'venue', 'park', 'beach',
    'gym', 'sports', 'spa', 'public', 'library', 'community', 'government', 'hospital',
    'campus', 'worship'));

/*
 * The nearest places of each kind within about 15 km, so restaurants don't crowd out
 * gas stations. Asking for particular kinds gets more of them.
 */
drop function public.places_near(double precision, double precision);
create function public.places_near(p_lat double precision, p_lng double precision, p_kinds text[] default null)
returns setof public.places
language sql stable set search_path = '' as $$
  with box as (
    select p, power(p.lat - p_lat, 2) + power((p.lng - p_lng) * cos(radians(p_lat)), 2) as away
    from public.places p
    where p.lat between p_lat - 0.135 and p_lat + 0.135
      and p.lng between p_lng - 0.135 / greatest(cos(radians(p_lat)), 0.05)
                    and p_lng + 0.135 / greatest(cos(radians(p_lat)), 0.05)
      and (p_kinds is null or p.kind = any(p_kinds))
  ), nearest as (
    select p, away, row_number() over (partition by (p).kind order by away) as n from box
  )
  select (p).* from nearest
  where n <= case when p_kinds is not null then 150 when (p).kind in ('restaurant', 'bar', 'cafe', 'gas') then 40 else 15 end
  order by away
  limit 700;
$$;

/*
 * Places whose name and city contain every word typed, in any order. Names that start
 * with it come first, then the closest. Only looks further than about 50 km when there
 * isn't much nearby. The app sends the query folded like the search column.
 */
create or replace function public.search_places(p_query text, p_lat double precision, p_lng double precision)
returns setof public.places
language plpgsql stable set search_path = '' as $$
declare
  v_query text := replace(replace(replace(btrim(p_query), '\', '\\'), '%', '\%'), '_', '\_');
  v_words text[];
begin
  select array_agg('%' || w || '%' order by char_length(w) desc) into v_words
    from regexp_split_to_table(v_query, '\s+') w where w <> '';
  if char_length(btrim(p_query)) < 3 or char_length(v_words[1]) < 5 then return; end if;

  return query
    select p.* from public.places p
    where p.lat between p_lat - 0.45 and p_lat + 0.45
      and p.lng between p_lng - 0.45 / greatest(cos(radians(p_lat)), 0.05)
                    and p_lng + 0.45 / greatest(cos(radians(p_lat)), 0.05)
      and p.search like all (v_words)
    order by p.search like v_query || '%' desc, power(p.lat - p_lat, 2) + power((p.lng - p_lng) * cos(radians(p_lat)), 2)
    limit 30;
  if (select count(*) from (
    select 1 from public.places p
    where p.lat between p_lat - 0.45 and p_lat + 0.45
      and p.lng between p_lng - 0.45 / greatest(cos(radians(p_lat)), 0.05)
                    and p_lng + 0.45 / greatest(cos(radians(p_lat)), 0.05)
      and p.search like all (v_words) limit 10) near) < 10 then
    return query
      select p.* from (
        -- Naming the longest words one by one lets the index narrow by all of them. The cap
        -- keeps a vague word, with thousands of matches, from reading every one.
        select * from public.places
        where search like v_words[1]
          and search like coalesce(v_words[2], v_words[1])
          and search like coalesce(v_words[3], v_words[1])
          and search like all (v_words)
        limit 1000
      ) p
      where not (p.lat between p_lat - 0.45 and p_lat + 0.45
          and p.lng between p_lng - 0.45 / greatest(cos(radians(p_lat)), 0.05)
                        and p_lng + 0.45 / greatest(cos(radians(p_lat)), 0.05))
      order by p.search like v_query || '%' desc, power(p.lat - p_lat, 2) + power((p.lng - p_lng) * cos(radians(p_lat)), 2)
      limit 30;
  end if;
end $$;

grant execute on function public.places_near(double precision, double precision, text[]) to anon, authenticated;
