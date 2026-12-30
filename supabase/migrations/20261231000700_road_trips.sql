-- Road trips: bathrooms along a route.

/*
 * Bathrooms people have used and likely places near a route, with how far along it they are
 * and how far off it, in meters. The route is a line of at most 400 points, thinned by the app.
 * Nothing about it is stored.
 *
 * Long routes are cut into stretches, each giving its best few, so the answer stays small.
 * `gaps` counts everything found, not just what's returned: 40 miles or more with nothing.
 * A route that comes back the way it went lists a place once each way.
 */
create function public.route_stops(p_lats double precision[], p_lngs double precision[], p_reach double precision default 3200)
returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  -- Meters in a degree of latitude.
  c_degree constant double precision := 111195;
  c_gap constant double precision := 64000;
  -- Likely places worth pulling over for, best first. Matches ROADSIDE in lib/trips.ts.
  c_kinds constant text[] := '{reststop,public,gas,fastfood,convenience,grocery,cafe,department,mall}';
  v_reach double precision := least(greatest(coalesce(p_reach, 3200), 500), 16000);
  v_cell double precision := greatest(v_reach, 3300) / c_degree;
  v_piece double precision := greatest(v_reach * 2, 6000);
  v_points integer := cardinality(p_lats);
  v_length double precision;
  v_stops jsonb;
  v_gaps jsonb;
begin
  if v_points is null or v_points not between 2 and 400 or cardinality(p_lngs) is distinct from v_points
    or exists (select 1 from unnest(p_lats, p_lngs) p(lat, lng)
      where (p.lat between -85 and 85 and p.lng between -180 and 180) is not true)
  then
    raise exception 'Not a route' using errcode = '22023';
  end if;
  -- A step this long goes across the 180th meridian, where these sums stop working.
  if exists (select 1 from generate_series(1, v_points - 1) i where abs(p_lngs[i + 1] - p_lngs[i]) > 180) then
    raise exception 'Routes across the date line are not supported' using errcode = '22023';
  end if;
  select sum(sqrt(power(p_lats[i + 1] - p_lats[i], 2)
      + power((p_lngs[i + 1] - p_lngs[i]) * cos(radians((p_lats[i] + p_lats[i + 1]) / 2)), 2))) * c_degree
    into v_length from generate_series(1, v_points - 1) i;
  if v_length > 7000000 then
    raise exception 'That route is too long' using errcode = '22023';
  end if;

  with legs as (
    select i, p_lats[i] as lat, p_lngs[i] as lng, p_lats[i + 1] - p_lats[i] as up, p_lngs[i + 1] - p_lngs[i] as across,
      c_degree * sqrt(power(p_lats[i + 1] - p_lats[i], 2)
        + power((p_lngs[i + 1] - p_lngs[i]) * cos(radians((p_lats[i] + p_lats[i + 1]) / 2)), 2)) as length
    from generate_series(1, v_points - 1) i
  ), placed as (
    select *, sum(length) over (order by i) - length as start from legs
  ), pieces as materialized (
    -- Short enough that the box around one is mostly route.
    select l.lat + l.up * n / parts as lat, l.lng + l.across * n / parts as lng, l.up / parts as up, l.across / parts as across,
      l.length / parts as length, l.start + l.length * n / parts as start,
      cos(radians(l.lat + l.up * (n + 0.5) / parts)) as shrink
    from (select *, greatest(ceil(length / v_piece), 1)::int as parts from placed where length > 0) l,
      generate_series(0, l.parts - 1) n
  ), cells as materialized (
    -- The squares of a grid that each piece could reach.
    select p.*, y, x from pieces p,
      generate_series(floor((least(lat, lat + up) - v_reach / c_degree) / v_cell)::int,
        floor((greatest(lat, lat + up) + v_reach / c_degree) / v_cell)::int) y,
      generate_series(floor((least(lng, lng + across) - v_reach / c_degree / shrink) / v_cell)::int,
        floor((greatest(lng, lng + across) + v_reach / c_degree / shrink) / v_cell)::int) x
  ), runs as materialized (
    -- The index reads a whole band of latitude however narrow the search, so read each band
    -- once for each part of it the route goes through, not once for each piece.
    select y, min(x) as west, max(x) as east from (
      select y, x, count(*) filter (where step > 20) over (partition by y order by x) as run from (
        select y, x, x - lag(x) over (partition by y order by x) as step from (select distinct y, x from cells) c
      ) s
    ) r group by y, run
  ), near as materialized (
    select b.id, b.lat, b.lng, true as used,
      case when b.raters = 0 then case when b.unconfirmed then 2 else 1 end when b.score_sum / b.raters >= 5 then 0 else 3 end as tier,
      case when b.raters > 0 then 10 - b.score_sum / b.raters
        when b.unconfirmed then coalesce(array_position(c_kinds, b.place_type), 10) else 0 end as worse,
      exists (select 1 from public.promotions p where p.bathroom_id = b.id and p.ends_at > now()) as promoted
    from runs r cross join lateral (
      select * from public.bathrooms b
      where b.lat >= r.y * v_cell and b.lat < (r.y + 1) * v_cell and b.lng >= r.west * v_cell and b.lng < (r.east + 1) * v_cell
      offset 0
    ) b
    union all
    select p.id, p.lat, p.lng, false, 2, array_position(c_kinds, p.kind), false
    from runs r cross join lateral (
      select * from public.places p
      where p.lat >= r.y * v_cell and p.lat < (r.y + 1) * v_cell and p.lng >= r.west * v_cell and p.lng < (r.east + 1) * v_cell
        and p.kind = any(c_kinds)
      offset 0
    ) p
  ), hits as (
    select n.*, c.start + t.t * c.length as along,
      c_degree * sqrt(power(c.lat + t.t * c.up - n.lat, 2) + power((c.lng + t.t * c.across - n.lng) * c.shrink, 2)) as off
    from near n
    join cells c on c.y = floor(n.lat / v_cell)::int and c.x = floor(n.lng / v_cell)::int
    cross join lateral (
      -- How far along the piece the closest point is, from 0 to 1.
      select least(greatest(((n.lat - c.lat) * c.up + (n.lng - c.lng) * c.across * c.shrink * c.shrink)
        / (c.up * c.up + power(c.across * c.shrink, 2)), 0), 1) as t
    ) t
  ), passes as (
    select *, count(*) filter (where step > 2 * (v_reach + v_piece)) over (partition by id order by along) as pass from (
      select *, along - lag(along) over (partition by id order by along) as step from hits where off <= v_reach
    ) h
  ), stops as materialized (
    select distinct on (id, pass) id, along, off, used, tier, worse, promoted from passes
    -- Once someone uses a place it's in both lists.
    where used or not exists (select 1 from public.bathrooms b where b.id = passes.id)
    order by id, pass, off
  ), ordered as (
    select *, row_number() over (partition by stretch, promoted order by tier, worse + 0.3 * off / 1609) as place_in_kind,
      row_number() over (partition by stretch order by tier, worse + 0.3 * off / 1609) as place
    from (select *, floor(along / greatest(8000, v_length / 120)) as stretch from stops) s
  )
  select
    (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'along', round(along), 'off', round(off), 'used', used) order by along, id), '[]')
      from ordered where place <= 4 or (promoted and place_in_kind = 1)),
    (select coalesce(jsonb_agg(jsonb_build_object('from', round(from_m), 'to', round(to_m)) order by from_m), '[]') from (
      select lag(at, 1, 0::double precision) over (order by at) as from_m, at as to_m
      from (select along as at from stops union all select v_length) a
    ) g where to_m - from_m >= c_gap)
    into v_stops, v_gaps;

  return jsonb_build_object('length', round(v_length), 'stops', v_stops, 'gaps', v_gaps,
    'bathrooms', private.cards(array(select distinct (s->>'id')::uuid from jsonb_array_elements(v_stops) s where (s->>'used')::boolean)),
    'places', (select coalesce(jsonb_agg(to_jsonb(p) - 'search'), '[]') from public.places p
      where p.id in (select (s->>'id')::uuid from jsonb_array_elements(v_stops) s where not (s->>'used')::boolean)));
end $$;

revoke execute on function public.route_stops(double precision[], double precision[], double precision) from public;
grant execute on function public.route_stops(double precision[], double precision[], double precision) to anon, authenticated;
