-- Lets the app load one screen at a time instead of everything at once.
--
-- 1. Each rating keeps its score, and each bathroom keeps running totals, so nobody has
--    to download every ranking to show a place's average.
-- 2. Each screen has one function that returns just what it shows.
--
-- Everything here is added to what was there, so older copies of the app keep working.

-- Scores and totals ----------------------------------------------------------

-- Worked out from bucket and position. private.rescore keeps it right.
alter table public.ratings add column score numeric(3,1);

alter table public.bathrooms
  -- How many people have ranked it, and what their scores add up to.
  add column raters integer not null default 0,
  add column score_sum numeric not null default 0,
  -- How many of them ticked each amenity: { "baby": 3 }.
  add column tags jsonb not null default '{}';

alter table public.profiles add column ranked integer not null default 0;

/*
 * The same sum as scoreAt in lib/ranking.ts, step for step, so a phone and the server
 * always round the same way.
 */
create function private.score_at(p_bucket text, p_position integer, p_total bigint) returns numeric
language sql immutable set search_path = '' as $$
  select (floor((high - ((high - low) * (p_position + 0.5::float8)) / p_total) * 10 + 0.5) / 10)::numeric(3,1)
  from (values ('liked', 6.7::float8, 10::float8), ('fine', 3.4, 6.6), ('disliked', 0, 3.3)) as r(bucket, low, high)
  where r.bucket = p_bucket;
$$;

/* One new ranking moves the score of everything else in its bucket. */
create function private.rescore(p_user uuid) returns void
language sql set search_path = '' as $$
  update public.ratings r set score = s.score
  from (
    select id, private.score_at(bucket, position, count(*) over (partition by bucket)) as score
    from public.ratings where user_id = p_user
  ) s
  where r.id = s.id and r.score is distinct from s.score;
$$;

/* Two people whose lists overlap would otherwise wait on each other's bathrooms forever. */
create function private.lock_bathrooms(p_user uuid, p_also uuid) returns void
language plpgsql set search_path = '' as $$
begin
  perform 1 from public.bathrooms
    where id = p_also or id in (select bathroom_id from public.ratings where user_id = p_user)
    order by id for no key update;
end $$;

create function private.tag_counts(p_bathroom uuid) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_object_agg(tag, n), '{}') from (
    select tag, count(*) as n from public.ratings r, unnest(r.amenities) as tag
    where r.bathroom_id = p_bathroom group by tag
  ) t;
$$;

create function private.count_rating() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  was numeric := case when tg_op <> 'INSERT' then old.score end;
  is_now numeric := case when tg_op <> 'DELETE' then new.score end;
  place uuid := case when tg_op = 'DELETE' then old.bathroom_id else new.bathroom_id end;
  retag boolean := case tg_op when 'INSERT' then new.amenities <> '{}' when 'DELETE' then old.amenities <> '{}'
    else new.amenities <> old.amenities end;
begin
  if retag or was is distinct from is_now then
    -- Taking the lock on its own first means the tags are counted after anyone ahead of us.
    if retag then perform 1 from public.bathrooms where id = place for no key update; end if;
    update public.bathrooms set
      raters = raters + (is_now is not null)::int - (was is not null)::int,
      score_sum = score_sum + coalesce(is_now, 0) - coalesce(was, 0),
      tags = case when retag then private.tag_counts(place) else tags end
    where id = place;
  end if;
  if tg_op = 'INSERT' then
    update public.profiles set ranked = ranked + 1 where id = new.user_id;
  elsif tg_op = 'DELETE' then
    update public.profiles set ranked = ranked - 1 where id = old.user_id;
  end if;
  return null;
end $$;

create trigger count_new_rating after insert or delete on public.ratings
  for each row execute function private.count_rating();
create trigger count_changed_rating after update on public.ratings
  for each row when (old.score is distinct from new.score or old.amenities is distinct from new.amenities)
  execute function private.count_rating();

create or replace function private.close_gap() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.ratings set position = position - 1
    where user_id = old.user_id and bucket = old.bucket and position > old.position;
  perform private.rescore(old.user_id);
  return null;
end $$;

create or replace function public.rank_bathroom(
  p_id uuid, p_bathroom_id uuid, p_bucket text, p_index integer,
  p_amenities text[], p_conditions text[], p_caption text, p_photo_path text, p_with_user_ids uuid[]
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.require_user();
  old public.ratings;
  total integer;
  slot integer;
begin
  if p_photo_path is not null and split_part(p_photo_path, '/', 1) <> uid::text then
    raise exception 'Not your photo' using errcode = '42501';
  end if;
  -- Two phones ranking at once for one person would otherwise collide.
  perform pg_advisory_xact_lock(hashtextextended(uid::text, 0));
  perform private.lock_bathrooms(uid, p_bathroom_id);

  select * into old from public.ratings where user_id = uid and bathroom_id = p_bathroom_id;
  select count(*) into total from public.ratings
    where user_id = uid and bucket = p_bucket and bathroom_id <> p_bathroom_id;
  slot := greatest(0, least(coalesce(p_index, 0), total));

  if old.id is not null then
    update public.ratings set position = position - 1
      where user_id = uid and bucket = old.bucket and position > old.position;
  end if;
  update public.ratings set position = position + 1
    where user_id = uid and bucket = p_bucket and position >= slot and bathroom_id <> p_bathroom_id;

  insert into public.ratings as r
    (id, user_id, bathroom_id, bucket, position, amenities, conditions, caption, photo_path, with_user_ids)
  values (p_id, uid, p_bathroom_id, p_bucket, slot, coalesce(p_amenities, '{}'), coalesce(p_conditions, '{}'),
    p_caption, p_photo_path, coalesce(p_with_user_ids, '{}'))
  on conflict (user_id, bathroom_id) do update set
    bucket = excluded.bucket, position = excluded.position, amenities = excluded.amenities,
    conditions = excluded.conditions, caption = excluded.caption, photo_path = excluded.photo_path,
    with_user_ids = excluded.with_user_ids, created_at = now();
  perform private.rescore(uid);

  delete from public.want_to_go where user_id = uid and bathroom_id = p_bathroom_id;
end $$;

create or replace function public.unrank_bathroom(p_bathroom_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.require_user();
begin
  perform pg_advisory_xact_lock(hashtextextended(uid::text, 0));
  perform private.lock_bathrooms(uid, p_bathroom_id);
  -- close_gap tidies the rest of the list.
  delete from public.ratings where user_id = uid and bathroom_id = p_bathroom_id;
end $$;

-- What's already there. The triggers count tags from here on, so fill those in by hand.
update public.profiles p set ranked = (select count(*) from public.ratings r where r.user_id = p.id);
update public.bathrooms b set tags = private.tag_counts(b.id)
  where exists (select 1 from public.ratings r where r.bathroom_id = b.id and r.amenities <> '{}');
update public.ratings r set score = s.score
from (
  select id, private.score_at(bucket, position, count(*) over (partition by user_id, bucket)) as score from public.ratings
) s
where r.id = s.id;

-- Finding things quickly -----------------------------------------------------

/* The same as fold in lib/cities.ts: no accents, quotes, dots or capitals. */
create function private.fold(p_text text) returns text
language sql immutable set search_path = '' as $$
  select btrim(lower(regexp_replace(normalize(p_text, NFD), '[\u0300-\u036f''’‘`.]', '', 'g')));
$$;

alter table public.bathrooms add column search text
  generated always as (private.fold(venue || ' ' || city || ' ' || name)) stored;
create index bathrooms_search_idx on public.bathrooms using gin (search extensions.gin_trgm_ops);
create index bathrooms_lat_lng_idx on public.bathrooms (lat, lng);

alter table public.profiles add column search text
  generated always as (private.fold(name || ' ' || handle || ' ' || city)) stored;
create index profiles_search_idx on public.profiles using gin (search extensions.gin_trgm_ops);
create index profiles_ranked_idx on public.profiles (ranked desc);
create index profiles_city_idx on public.profiles (city, ranked desc);

create index ratings_newest_idx on public.ratings (created_at desc, id desc);
create index ratings_user_newest_idx on public.ratings (user_id, created_at desc, id desc);
create index ratings_bathroom_newest_idx on public.ratings (bathroom_id, created_at desc, id desc);
-- The one above does its job.
drop index public.ratings_bathroom_id_idx;

create index guides_newest_idx on public.guides (created_at desc, id desc);
create index guides_area_idx on public.guides (area, created_at desc, id desc);
create index guides_stops_idx on public.guides using gin (stops jsonb_path_ops);

-- Pieces every screen is made of ---------------------------------------------
--
-- These run as whoever is asking, so the row-level rules decide what comes back: a
-- blocked person's visits are missing here for the same reason they are everywhere else.
-- Signed-out people can't read ratings or profiles at all, so those parts are skipped.

grant usage on schema private to anon;

/*
 * Bathrooms with their totals. The totals leave out the person asking: their phone adds
 * its own score, which changes as they rank without waiting for us.
 */
create function private.cards(p_ids uuid[]) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    return (
      select coalesce(jsonb_agg(jsonb_strip_nulls(to_jsonb(b) - 'search' - 'created_by' || jsonb_build_object('promotion', to_jsonb(p)))), '[]')
      from public.bathrooms b
      left join public.promotions p on p.bathroom_id = b.id and p.ends_at > now()
      where b.id = any(p_ids)
    );
  end if;
  return (
    with friends as (
      select r.bathroom_id, jsonb_agg(jsonb_build_object('id', r.user_id, 'score', r.score)) as list
      from public.follows f join public.ratings r on r.user_id = f.followee_id
      where f.follower_id = uid and r.bathroom_id = any(p_ids)
      group by r.bathroom_id
    )
    select coalesce(jsonb_agg(jsonb_strip_nulls(to_jsonb(b) - 'search' || jsonb_build_object(
      'raters', b.raters - (mine.id is not null)::int,
      'score_sum', b.score_sum - coalesce(mine.score, 0),
      'tags', case when mine.amenities <> '{}' then (
          select coalesce(jsonb_object_agg(t.key, t.value::int - (t.key = any(mine.amenities))::int), '{}')
          from jsonb_each_text(b.tags) t
        ) else b.tags end,
      'friends', friends.list,
      'promotion', to_jsonb(p)
    ))), '[]')
    from public.bathrooms b
    left join public.ratings mine on mine.bathroom_id = b.id and mine.user_id = uid
    left join friends on friends.bathroom_id = b.id
    left join public.promotions p on p.bathroom_id = b.id and p.ends_at > now()
    where b.id = any(p_ids)
  );
end $$;

create function private.people(p_ids uuid[]) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_strip_nulls(to_jsonb(p) - 'search' - 'created_at') || jsonb_build_object(
    'follows_me', exists (select 1 from public.follows f where f.follower_id = p.id and f.followee_id = auth.uid())
  )), '[]')
  from public.profiles p where p.id = any(p_ids);
$$;

/* The numbers shown beside a person. Counting cities is slower, so it's only done when asked. */
create function private.facts(p_ids uuid[], p_cities boolean default false) returns jsonb
language sql stable set search_path = '' as $$
  with mutual as (
    select followee_id as id, count(*) as n from public.follows
    where followee_id = any(p_ids)
      and follower_id = any(array(select followee_id from public.follows where follower_id = (select auth.uid())))
    group by followee_id
  ), followers as (
    select followee_id as id, count(*) as n from public.follows where followee_id = any(p_ids) group by followee_id
  ), following as (
    select follower_id as id, count(*) as n from public.follows where follower_id = any(p_ids) group by follower_id
  ), cities as (
    select r.user_id as id, count(distinct b.city) as n
    from public.ratings r join public.bathrooms b on b.id = r.bathroom_id
    where p_cities and r.user_id = any(p_ids) group by r.user_id
  )
  select coalesce(jsonb_object_agg(p.id, jsonb_build_object(
    'ranked', p.ranked, 'cities', coalesce(cities.n, 0), 'mutual', coalesce(mutual.n, 0),
    'followers', coalesce(followers.n, 0), 'following', coalesce(following.n, 0)
  ) - case when p_cities then '' else 'cities' end), '{}')
  from public.profiles p
  left join mutual using (id) left join followers using (id) left join following using (id) left join cities using (id)
  where p.id = any(p_ids);
$$;

/* Visits, with the places and people they mention, plus any others asked for. */
create function private.bundle(p_visits uuid[], p_places uuid[] default '{}', p_people uuid[] default '{}', p_guides uuid[] default '{}')
returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  v_places uuid[] := p_places;
  v_people uuid[] := p_people;
  v_visits jsonb := '[]';
  v_guides jsonb := '[]';
begin
  if auth.uid() is null then
    return jsonb_build_object('bathrooms', private.cards(p_places));
  end if;
  if cardinality(p_visits) > 0 then
    select coalesce(jsonb_agg(jsonb_strip_nulls(to_jsonb(r) || jsonb_build_object(
        'likes', (select count(*) from public.likes l where l.rating_id = r.id),
        'liked', exists (select 1 from public.likes l where l.rating_id = r.id and l.user_id = auth.uid()),
        'comments', (select count(*) from public.comments c where c.rating_id = r.id)
      ))), '[]'),
      v_places || array_agg(r.bathroom_id),
      v_people || array_agg(r.user_id)
      into v_visits, v_places, v_people
    from public.ratings r where r.id = any(p_visits);
    v_people := v_people || array(
      select distinct w from public.ratings r, unnest(r.with_user_ids) w where r.id = any(p_visits));
  end if;
  if cardinality(p_guides) > 0 then
    select coalesce(jsonb_agg(jsonb_strip_nulls(to_jsonb(g))), '[]'), v_people || array_agg(g.owner_id)
      into v_guides, v_people
    from public.guides g where g.id = any(p_guides);
  end if;
  return jsonb_build_object('visits', v_visits, 'guides', v_guides,
    'bathrooms', private.cards(v_places), 'people', private.people(v_people));
end $$;

/* Door codes for some bathrooms, by the same rules as list_codes. */
create function private.codes(p_ids uuid[]) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', c.id, 'bathroom_id', c.bathroom_id, 'created_at', c.created_at,
    'code', case when c.submitted_by = auth.uid() or public.has_plus(auth.uid()) or public.manages(auth.uid(), c.bathroom_id) then c.code end,
    'mine', coalesce(c.submitted_by = auth.uid(), false),
    'votes', coalesce((
      select jsonb_agg(jsonb_build_object('mine', coalesce(v.user_id = auth.uid(), false), 'worked', v.worked, 'at', v.voted_at))
      from public.code_votes v where v.code_id = c.id), '[]')
  )), '[]')
  from public.door_codes c join public.bathrooms b on b.id = c.bathroom_id
  where c.bathroom_id = any(p_ids) and not b.code_opt_out;
$$;

/* Bathrooms with a code, closest first, and how many there are in all. */
create function private.coded(p_lat double precision, p_lng double precision, p_limit integer)
returns table (ids uuid[], total bigint)
language sql stable security definer set search_path = '' as $$
  with coded as (
    select b.id, power(b.lat - p_lat, 2) + power((b.lng - p_lng) * cos(radians(p_lat)), 2) as away
    from public.bathrooms b
    where not b.code_opt_out and exists (select 1 from public.door_codes c where c.bathroom_id = b.id)
  )
  select array(select id from coded order by away limit p_limit), (select count(*) from coded);
$$;

/* Where the next page starts: after the last thing on this one, if this one was full. */
create function private.next_page(p_at timestamptz, p_id uuid, p_count integer, p_size integer) returns jsonb
language sql immutable set search_path = '' as $$
  select case when p_count = p_size then jsonb_build_object('at', p_at, 'id', p_id) end;
$$;

-- Screens --------------------------------------------------------------------
--
-- Each returns one object. `ids` is what the screen lists, in order; the rest is what
-- it needs to show them. p_after is the `next` from the page before.

/* What the app needs as soon as it opens: me, my list, and who I follow. */
create function public.home() returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  uid uuid := auth.uid();
  v_removed jsonb := (select coalesce(jsonb_agg(id), '[]') from public.removed_places);
  v_following uuid[];
  v_want uuid[];
  v_saved uuid[];
begin
  if uid is null then return jsonb_build_object('removed', v_removed); end if;
  v_following := array(select followee_id from public.follows where follower_id = uid order by created_at desc, followee_id);
  v_want := array(select bathroom_id from public.want_to_go where user_id = uid order by created_at desc, bathroom_id);
  v_saved := array(select guide_id from public.saved_guides where user_id = uid order by created_at desc, guide_id);
  return private.bundle(
    array(select id from public.ratings where user_id = uid),
    v_want || array(select bathroom_id from public.business_claims where user_id = uid),
    v_following || uid,
    v_saved || array(select id from public.guides where owner_id = uid)
  ) || jsonb_build_object(
    'removed', v_removed,
    'following', to_jsonb(v_following),
    'want', to_jsonb(v_want),
    'saved', to_jsonb(v_saved),
    'facts', private.facts(array[uid]),
    'plus_since', (select started_at from public.subscriptions where user_id = uid and active_until > now()),
    'claims', (select coalesce(jsonb_agg(jsonb_build_object('id', bathroom_id, 'status', status) order by bathroom_id), '[]')
      from public.business_claims where user_id = uid),
    'reported', (select coalesce(jsonb_agg(target_id), '[]') from public.reports where reporter_id = uid),
    'moderator', exists (select 1 from public.moderators where user_id = uid)
  );
end $$;

/*
 * Bathrooms people have used within about 40 km: the closest, plus the best. `reach` is
 * how far out (in degrees, squared) the list is complete, or null if that's all of them.
 */
create function public.bathrooms_near(p_lat double precision, p_lng double precision, p_kinds text[] default null) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  v_near uuid[];
  v_reach double precision;
  v_best uuid[];
begin
  select array_agg(id), max(away) into v_near, v_reach from (
    select b.id, power(b.lat - p_lat, 2) + power((b.lng - p_lng) * cos(radians(p_lat)), 2) as away
    from public.bathrooms b
    where b.lat between p_lat - 0.36 and p_lat + 0.36
      and b.lng between p_lng - 0.36 / greatest(cos(radians(p_lat)), 0.05) and p_lng + 0.36 / greatest(cos(radians(p_lat)), 0.05)
      and (p_kinds is null or b.place_type = any(p_kinds))
    order by away limit 250
  ) near;
  if cardinality(v_near) = 250 then
    v_best := array(
      select b.id from public.bathrooms b
      where b.lat between p_lat - 0.36 and p_lat + 0.36
        and b.lng between p_lng - 0.36 / greatest(cos(radians(p_lat)), 0.05) and p_lng + 0.36 / greatest(cos(radians(p_lat)), 0.05)
        and (p_kinds is null or b.place_type = any(p_kinds))
        and b.raters > 0
      order by b.score_sum / b.raters desc, b.raters desc limit 100);
  else
    v_reach := null;
  end if;
  return jsonb_build_object('bathrooms', private.cards(coalesce(v_near, '{}') || coalesce(v_best, '{}')), 'reach', v_reach);
end $$;

/* Like search_places, for bathrooms people have added or used. */
create function public.search_bathrooms(p_query text, p_lat double precision, p_lng double precision) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  v_query text := replace(replace(replace(private.fold(p_query), '\', '\\'), '%', '\%'), '_', '\_');
  v_words text[];
begin
  select array_agg('%' || w || '%' order by char_length(w) desc) into v_words
    from regexp_split_to_table(v_query, '\s+') w where w <> '';
  if v_words is null or char_length(v_words[1]) < 5 then return '{}'; end if;
  return jsonb_build_object('bathrooms', private.cards(array(
    select id from (
      -- The cap keeps a vague word, with thousands of matches, from sorting every one.
      select * from public.bathrooms where search like v_words[1] and search like all (v_words) limit 2000
    ) b
    order by b.search like v_query || '%' desc, power(b.lat - p_lat, 2) + power((b.lng - p_lng) * cos(radians(p_lat)), 2)
    limit 30)));
end $$;

/*
 * Bathrooms by id. Ones nobody has used come from the list of places instead, and
 * `missing` is any that aren't bathrooms (now), so the app can forget old copies.
 */
create function public.bathrooms_by_id(p_ids uuid[]) returns jsonb
language sql stable set search_path = '' as $$
  with missing as (
    select id from unnest(p_ids[1:100]) id where not exists (select 1 from public.bathrooms b where b.id = id)
  )
  select jsonb_build_object(
    'bathrooms', private.cards(p_ids[1:100]),
    'missing', (select coalesce(jsonb_agg(id), '[]') from missing),
    'places', (select coalesce(jsonb_agg(to_jsonb(p) - 'search'), '[]') from public.places p where p.id in (select id from missing)));
$$;

create function public.feed(p_everyone boolean, p_after jsonb default null) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  uid uuid := public.require_user();
  v_at timestamptz := coalesce((p_after->>'at')::timestamptz, 'infinity');
  v_id uuid := coalesce((p_after->>'id')::uuid, 'ffffffff-ffff-ffff-ffff-ffffffffffff');
  v_ids uuid[];
  v_last timestamptz;
begin
  if p_everyone then
    select array_agg(id order by created_at desc, id desc), min(created_at) into v_ids, v_last from (
      select id, created_at from public.ratings where (created_at, id) < (v_at, v_id)
      order by created_at desc, id desc limit 20) r;
  else
    -- The newest few from each person, so it doesn't read years of everyone's visits.
    select array_agg(id order by created_at desc, id desc), min(created_at) into v_ids, v_last from (
      select r.id, r.created_at
      from (select uid as id union all select followee_id from public.follows where follower_id = uid) who
      cross join lateral (
        select id, created_at from public.ratings where user_id = who.id and (created_at, id) < (v_at, v_id)
        order by created_at desc, id desc limit 20) r
      order by r.created_at desc, r.id desc limit 20) r;
  end if;
  v_ids := coalesce(v_ids, '{}');
  return private.bundle(v_ids) || jsonb_build_object('ids', to_jsonb(v_ids),
    'next', private.next_page(v_last, v_ids[cardinality(v_ids)], cardinality(v_ids), 20));
end $$;

/* One bathroom. Everything friends said, then everyone else's a page at a time. */
create function public.bathroom_page(p_id uuid, p_after jsonb default null) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  uid uuid := auth.uid();
  v_friends uuid[] := '{}';
  v_others uuid[] := '{}';
  v_guides uuid[] := '{}';
  v_last timestamptz;
begin
  if not exists (select 1 from public.bathrooms where id = p_id) then
    return public.bathrooms_by_id(array[p_id]) || '{"ids": []}';
  end if;
  if uid is not null then
    if p_after is null then
      v_friends := array(
        select r.id from public.ratings r
        where r.bathroom_id = p_id and (r.user_id = uid or r.user_id in (select followee_id from public.follows where follower_id = uid))
        order by r.created_at desc, r.id desc limit 100);
      v_guides := array(
        select id from public.guides where stops @> jsonb_build_array(jsonb_build_object('bathroomId', p_id))
        order by created_at desc, id desc limit 10);
    end if;
    select coalesce(array_agg(id order by created_at desc, id desc), '{}'), min(created_at) into v_others, v_last from (
      select r.id, r.created_at from public.ratings r
      where r.bathroom_id = p_id and r.user_id <> uid
        and r.user_id not in (select followee_id from public.follows where follower_id = uid)
        and (r.created_at, r.id) < (coalesce((p_after->>'at')::timestamptz, 'infinity'),
          coalesce((p_after->>'id')::uuid, 'ffffffff-ffff-ffff-ffff-ffffffffffff'))
      order by r.created_at desc, r.id desc limit 20) o;
  end if;
  return private.bundle(v_friends || v_others, array[p_id], '{}', v_guides) || jsonb_build_object(
    'ids', to_jsonb(v_friends || v_others), 'guide_ids', to_jsonb(v_guides),
    'codes_for', jsonb_build_array(p_id), 'codes', private.codes(array[p_id]),
    'next', private.next_page(v_last, v_others[cardinality(v_others)], cardinality(v_others), 20));
end $$;

create function public.visit_page(p_id uuid) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  v_comments uuid[];
begin
  perform public.require_user();
  v_comments := array(select id from public.comments where rating_id = p_id order by created_at desc, id limit 200);
  return private.bundle(array[p_id], '{}', array(select user_id from public.comments where id = any(v_comments))) || jsonb_build_object(
    'ids', (select coalesce(jsonb_agg(id), '[]') from public.ratings where id = p_id),
    'comments_for', p_id,
    'comments', (select coalesce(jsonb_agg(to_jsonb(c) order by c.created_at, c.id), '[]') from public.comments c where c.id = any(v_comments)));
end $$;

/* How often two people order the same pairs the same way. See tasteMatch in lib/ranking.ts. */
create function private.taste_match(p_them uuid) returns integer
language sql stable set search_path = '' as $$
  with shared as (
    select a.score as a, b.score as b, row_number() over (order by b.created_at desc, b.id) as n
    from public.ratings a join public.ratings b using (bathroom_id)
    where a.user_id = auth.uid() and b.user_id = p_them
    limit 200
  )
  select case when (select count(*) from shared) >= 3 then
    floor(100 * avg(case when (x.a - y.a) * (x.b - y.b) > 0 then 1 when (x.a - y.a) * (x.b - y.b) = 0 then 0.5 else 0 end) + 0.5)::int end
  from shared x join shared y on x.n < y.n;
$$;

/* Someone's list, best first, with the rest of their page the first time. */
create function public.person_page(p_id uuid, p_city text default null, p_after jsonb default null) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  v_from integer := coalesce((p_after->>'from')::integer, 0);
  v_ids uuid[];
  v_more uuid[] := '{}';
  v_guides uuid[] := '{}';
  v_extra jsonb := '{}';
begin
  perform public.require_user();
  v_ids := array(
    select r.id from public.ratings r join public.bathrooms b on b.id = r.bathroom_id
    where r.user_id = p_id and (p_city is null or b.city = p_city)
    order by array_position(array['liked', 'fine', 'disliked'], r.bucket), r.position
    limit 30 offset v_from);
  if p_after is null then
    v_guides := array(select id from public.guides where owner_id = p_id order by created_at desc, id desc limit 50);
    v_more := array(
      select r.id from public.ratings r join public.profiles p on p.id = r.user_id
      where r.user_id = p_id and r.bathroom_id = any(p.favorite_ids));
    v_extra := jsonb_build_object(
      'facts', private.facts(array[p_id], true), 'match', private.taste_match(p_id), 'guide_ids', to_jsonb(v_guides),
      'areas', (select coalesce(jsonb_agg(city order by n desc, city), '[]') from (
        select b.city, count(*) as n from public.ratings r join public.bathrooms b on b.id = r.bathroom_id
        where r.user_id = p_id group by b.city order by n desc, b.city limit 30) c));
  end if;
  return private.bundle(v_ids || v_more, '{}', array[p_id], v_guides) || v_extra || jsonb_build_object('ids', to_jsonb(v_ids),
    'next', case when cardinality(v_ids) = 30 then jsonb_build_object('from', v_from + 30) end);
end $$;

create function public.connections_page(p_id uuid, p_followers boolean, p_after jsonb default null) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  v_from integer := coalesce((p_after->>'from')::integer, 0);
  v_ids uuid[];
begin
  perform public.require_user();
  if p_followers then
    v_ids := array(select follower_id from public.follows where followee_id = p_id order by created_at desc, follower_id limit 50 offset v_from);
  else
    v_ids := array(select followee_id from public.follows where follower_id = p_id order by created_at desc, followee_id limit 50 offset v_from);
  end if;
  return jsonb_build_object('ids', to_jsonb(v_ids), 'people', private.people(v_ids || p_id),
    'next', case when cardinality(v_ids) = 50 then jsonb_build_object('from', v_from + 50) end);
end $$;

/* Who my friends follow, then people in my city, then whoever has ranked the most. */
create function public.people_to_follow() returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  uid uuid := public.require_user();
  v_known uuid[] := uid || array(select followee_id from public.follows where follower_id = uid);
  v_ids uuid[];
begin
  v_ids := array(
    select theirs.followee_id from public.follows mine join public.follows theirs on theirs.follower_id = mine.followee_id
    where mine.follower_id = uid and theirs.followee_id <> all (v_known)
    group by theirs.followee_id order by count(*) desc, theirs.followee_id limit 30);
  v_ids := v_ids || array(
    select id from public.profiles where city = (select city from public.profiles where id = uid) and id <> all (v_known || v_ids)
    order by ranked desc, id limit 30 - cardinality(v_ids));
  v_ids := v_ids || array(
    select id from public.profiles where id <> all (v_known || v_ids) order by ranked desc, id limit 30 - cardinality(v_ids));
  return jsonb_build_object('ids', to_jsonb(v_ids), 'people', private.people(v_ids), 'facts', private.facts(v_ids));
end $$;

create function public.find_people(p_query text) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  uid uuid := public.require_user();
  v_query text := replace(replace(replace(private.fold(ltrim(btrim(p_query), '@')), '\', '\\'), '%', '\%'), '_', '\_');
  v_ids uuid[];
begin
  if v_query = '' then return '{"ids": []}'; end if;
  v_ids := array(
    select id from (select * from public.profiles where search like '%' || v_query || '%' and id <> uid limit 2000) p
    order by p.handle like v_query || '%' desc, p.search like v_query || '%' desc, p.ranked desc, p.id limit 30);
  return jsonb_build_object('ids', to_jsonb(v_ids), 'people', private.people(v_ids), 'facts', private.facts(v_ids));
end $$;

create function public.leaderboard(p_everyone boolean) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  uid uuid := public.require_user();
  v_ids uuid[];
begin
  if p_everyone then
    v_ids := array(select id from public.profiles order by ranked desc, id limit 100);
  else
    v_ids := array(select id from public.profiles
      where id = uid or id in (select followee_id from public.follows where follower_id = uid)
      order by ranked desc, id limit 100);
  end if;
  return jsonb_build_object('ids', to_jsonb(v_ids), 'people', private.people(v_ids), 'facts', private.facts(v_ids, true));
end $$;

create function public.guides_page(p_area text default null, p_after jsonb default null) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  v_ids uuid[];
  v_last timestamptz;
  v_areas jsonb;
begin
  perform public.require_user();
  select coalesce(array_agg(id order by created_at desc, id desc), '{}'), min(created_at) into v_ids, v_last from (
    select id, created_at from public.guides
    where (p_area is null or area = p_area)
      and (created_at, id) < (coalesce((p_after->>'at')::timestamptz, 'infinity'),
        coalesce((p_after->>'id')::uuid, 'ffffffff-ffff-ffff-ffff-ffffffffffff'))
    order by created_at desc, id desc limit 20) g;
  if p_after is null then
    select coalesce(jsonb_agg(area order by area), '[]') into v_areas from (
      select area from public.guides group by area order by count(*) desc, area limit 40) a;
  end if;
  return private.bundle('{}', '{}', '{}', v_ids) || jsonb_build_object('ids', to_jsonb(v_ids), 'areas', v_areas,
    'next', private.next_page(v_last, v_ids[cardinality(v_ids)], cardinality(v_ids), 20));
end $$;

/* A guide with its stops and what its author gave each of them. */
create function public.guide_page(p_id uuid) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  v_guide public.guides;
  v_stops uuid[];
begin
  perform public.require_user();
  select * into v_guide from public.guides where id = p_id;
  if v_guide.id is null then return '{"ids": []}'; end if;
  v_stops := array(select (s->>'bathroomId')::uuid from jsonb_array_elements(v_guide.stops) s);
  return private.bundle(array(select id from public.ratings where user_id = v_guide.owner_id and bathroom_id = any(v_stops)),
    v_stops, '{}', array[p_id]) || jsonb_build_object('ids', jsonb_build_array(p_id));
end $$;

create function public.codes_near(p_lat double precision, p_lng double precision) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('ids', to_jsonb(ids), 'total', total, 'bathrooms', private.cards(ids),
    'codes_for', to_jsonb(ids), 'codes', private.codes(ids))
  from private.coded(p_lat, p_lng, 100);
$$;

/* Says only yes or no, and also for people you can't otherwise see: the name is still theirs. */
create function public.handle_taken(p_handle text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where handle = lower(btrim(p_handle)) and id <> public.require_user());
$$;

-- Who may call what ----------------------------------------------------------

revoke execute on all functions in schema private from public;
grant execute on function
  private.fold(text), private.cards(uuid[]), private.codes(uuid[]),
  private.bundle(uuid[], uuid[], uuid[], uuid[]), private.next_page(timestamptz, uuid, integer, integer),
  private.coded(double precision, double precision, integer)
to anon, authenticated;
grant execute on function
  private.hidden_users(), private.is_moderator(), private.is_suspended(uuid),
  private.people(uuid[]), private.facts(uuid[], boolean), private.taste_match(uuid)
to authenticated;

grant execute on function public.require_user() to authenticated;
grant execute on function
  public.home(),
  public.bathrooms_near(double precision, double precision, text[]),
  public.search_bathrooms(text, double precision, double precision),
  public.bathrooms_by_id(uuid[]),
  public.bathroom_page(uuid, jsonb),
  public.codes_near(double precision, double precision)
to anon, authenticated;
grant execute on function
  public.feed(boolean, jsonb),
  public.visit_page(uuid),
  public.person_page(uuid, text, jsonb),
  public.connections_page(uuid, boolean, jsonb),
  public.people_to_follow(),
  public.find_people(text),
  public.leaderboard(boolean),
  public.guides_page(text, jsonb),
  public.guide_page(uuid),
  public.handle_taken(text)
to authenticated;
