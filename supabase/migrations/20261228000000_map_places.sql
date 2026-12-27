-- Places from OpenStreetMap get a row the first time someone uses one. The app gives
-- each a fixed id worked out from its map id (lib/restrooms.ts), so there is only one.

alter table public.bathrooms
  add column amenities text[] not null default '{}' check (cardinality(amenities) <= 20),
  drop constraint bathrooms_place_type_check,
  add constraint bathrooms_place_type_check check (place_type in
    ('library','gas','restaurant','cafe','shop','transit','park','hotel','venue','campus','public'));

grant insert (amenities) on public.bathrooms to authenticated;
