-- A look back at one person's own year, and how many weeks in a row they've kept it up.
--
-- Both are worked out from visits when asked for. A stored count would drift as soon as a
-- visit is deleted or moved to another day. Nobody can ask for anyone else's.
-- lib/recap.ts does the same sums for the demo, and supabase/tests/recap.test.mjs compares them.

/* Each run of weeks with a visit in every one, by the week it ended. Weeks start on Monday, and are counted from 1970. */
create function private.week_runs(p_days date[]) returns table (weeks integer, last_week integer)
language sql immutable set search_path = '' as $$
  select count(*)::integer, max(week) from (
    select week, week - row_number() over (order by week) as run
    from (select distinct (day - date '1970-01-05') / 7 as week from unnest(p_days) as day) w
  ) r
  group by run;
$$;

/* One year of the person asking. p_open leaves out the visits only they can see. */
create function private.recap_of(p_year integer, p_open boolean) returns jsonb
language sql stable set search_path = '' as $$
  with v as materialized (
    select v.id, v.bathroom_id, v.day, v.score, v.clean, v.supplies, v.smell, v.privacy, v.only_me, v.created_at,
      b.place_type, b.city, jsonb_build_object('bathroom_id', b.id, 'venue', b.venue, 'city', b.city) as place
    from public.visits v join public.bathrooms b on b.id = v.bathroom_id
    where v.user_id = (select auth.uid())
      and v.day >= make_date(p_year, 1, 1) and v.day < make_date(p_year + 1, 1, 1)
      and not (p_open and v.only_me)
  ), visit as (
    select id, day, score, created_at,
      place || jsonb_build_object('id', id, 'day', day, 'score', score, 'only_me', only_me) as card
    from v
  ), places as (
    select bathroom_id, place, count(*) as n, max(day) as last_day, avg(score) as score,
      (array_agg(score order by day))[1] as first_score, (array_agg(score order by day desc))[1] as last_score
    from v group by bathroom_id, place
  ), everyone as (
    -- cards already leaves the person asking out of a place's totals.
    select (c ->> 'id')::uuid as bathroom_id, (c ->> 'score_sum')::numeric / (c ->> 'raters')::integer as score
    from jsonb_array_elements(private.cards(array(select bathroom_id from places))) c
    where (c ->> 'raters')::integer > 0
  )
  select jsonb_build_object(
    'year', p_year,
    'visits', (select count(*) from v),
    'places', (select count(*) from places),
    'city_count', (select count(distinct city) from v),
    'cities', (select coalesce(jsonb_agg(jsonb_build_object('name', city, 'visits', n) order by n desc, city collate "C"), '[]')
      from (select city, count(*) as n from v group by city order by n desc, city collate "C" limit 6) c),
    'first', (select card from visit order by day, created_at, id limit 1),
    'best', (select card from visit order by score desc, day desc, id limit 1),
    'worst', (select card from visit order by score, day desc, id limit 1),
    'regular', (select place || jsonb_build_object('visits', n) from places order by n desc, last_day desc, bathroom_id limit 1),
    'kind', (select jsonb_build_object('type', place_type, 'visits', count(*)) from v
      group by place_type order by count(*) desc, place_type collate "C" limit 1),
    'taps', (select jsonb_strip_nulls(jsonb_build_object('clean', round(avg(clean), 1), 'supplies', round(avg(supplies), 1),
      'smell', round(avg(smell), 1), 'privacy', round(avg(privacy), 1))) from v),
    -- January first.
    'months', (select jsonb_agg((select count(*) from v where extract(month from day) = m) order by m) from generate_series(1, 12) m),
    'taste', (select case when count(*) > 0 then jsonb_build_object('diff', round(avg(p.score - e.score), 1), 'places', count(*)) end
      from places p join everyone e using (bathroom_id)),
    'change', (select place || jsonb_build_object('from', first_score, 'to', last_score, 'visits', n) from places
      where first_score <> last_score order by abs(last_score - first_score) desc, bathroom_id limit 1),
    'streak', (select coalesce(max(weeks), 0) from private.week_runs(array(select day from v)))
  );
$$;

/*
 * The person asking, their year. If some of it was visits only they can see, `open` is the
 * same thing without those, and is all that anything they share is made from.
 */
create function public.recap(p_year integer) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  uid uuid := public.require_user();
begin
  if p_year is null or p_year not between 2000 and 2200 then
    raise exception 'Not a year' using errcode = '22023';
  end if;
  return private.recap_of(p_year, false) || jsonb_build_object('open', case when exists (
    select 1 from public.visits where user_id = uid and only_me
      and day >= make_date(p_year, 1, 1) and day < make_date(p_year + 1, 1, 1)
  ) then private.recap_of(p_year, true) end);
end $$;

/*
 * Weeks in a row with a visit, now and at best, and which years have a recap. This week
 * doesn't count against anyone until it's over. p_today is the date on their phone, which
 * may be a day either side of ours.
 */
create function public.my_streak(p_today date default null) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  uid uuid := public.require_user();
  today date := least(greatest(coalesce(p_today, current_date), current_date - 1), current_date + 1);
  days date[] := array(select day from public.visits where user_id = uid);
begin
  return (
    select jsonb_build_object(
      'current', coalesce(max(weeks) filter (where last_week >= (today - date '1970-01-05') / 7 - 1), 0),
      'longest', coalesce(max(weeks), 0),
      'years', (select coalesce(jsonb_agg(jsonb_build_object('year', year, 'visits', n) order by year desc), '[]')
        from (select extract(year from day)::integer as year, count(*) as n from unnest(days) as day group by 1) y)
    )
    from private.week_runs(days)
  );
end $$;

revoke execute on function private.week_runs(date[]), private.recap_of(integer, boolean) from public;
grant execute on function private.week_runs(date[]), private.recap_of(integer, boolean) to authenticated;
revoke execute on function public.recap(integer), public.my_streak(date) from public, anon;
grant execute on function public.recap(integer), public.my_streak(date) to authenticated;
