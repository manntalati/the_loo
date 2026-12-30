-- Scores come from visits: four taps each time, averaged.
--
-- log_visit, delete_visit and unrank_bathroom change visits, and nothing else. A trigger
-- then works out that person's rating of that place: its score, and where it goes in
-- their list. Changing visits any other way keeps ratings right too.
--
-- A visit only its owner can see never counts toward a score other people see. So when
-- someone has both kinds at a place, their score there comes from the shared ones.

-- What was said each time lives in visits now.
alter table public.ratings
  -- Every visit to it is only_me, so the rating is too.
  add column only_me boolean not null default false,
  alter column score set not null,
  drop column conditions,
  drop column caption,
  drop column photo_path,
  drop column with_user_ids;

-- These served the feed and bathroom pages, which read visits now.
drop index public.ratings_newest_idx, public.ratings_user_newest_idx, public.ratings_bathroom_newest_idx;
create index ratings_bathroom_id_idx on public.ratings (bathroom_id);

alter policy "members read ratings" on public.ratings
  using (user_id not in (select private.hidden_users()) and (not only_me or user_id = (select auth.uid())));

-- Likes and comments belong to visits. Only ones you can see.
alter policy "like as yourself" on public.likes
  with check (user_id = (select auth.uid()) and exists (select 1 from public.visits v where v.id = rating_id));
alter policy "comment as yourself" on public.comments
  with check (user_id = (select auth.uid()) and exists (select 1 from public.visits v where v.id = rating_id));

-- Scores ---------------------------------------------------------------------
--
-- lib/ranking.ts does the same sums, so the phone can show a score before we answer.
-- supabase/tests/scores.test.mjs checks that they agree.

/* Four taps from 1 to 5, as a score out of 10. */
create function private.visit_score(p_clean integer, p_supplies integer, p_smell integer, p_privacy integer) returns numeric
language sql immutable set search_path = '' as $$
  select (floor((p_clean + p_supplies + p_smell + p_privacy - 4) * 6.25 + 0.5) / 10)::numeric(3,1);
$$;

/* The nudge keeps an exact half from rounding down when the sums come out a hair short. */
create function private.average(p_total double precision, p_weight double precision) returns numeric
language sql immutable set search_path = '' as $$
  select (floor(p_total / p_weight * 10 + 0.5 + 1e-6) / 10)::numeric(3,1);
$$;

/*
 * What each person's score for each place is made of. A visit's weight doubles every 182
 * days. Only the proportions matter, so counting from a fixed day gives the same average
 * as counting back from the newest visit.
 */
create view private.tallies with (security_invoker = true) as
  select user_id, bathroom_id,
    count(*)::integer as visits,
    bool_and(only_me) as only_me,
    max(day) as last_day,
    sum(score::double precision * weight) filter (where counts) as total,
    sum(weight) filter (where counts) as weight
  from (
    select user_id, bathroom_id, day, only_me, score,
      power(2::double precision, (day - date '2026-01-01') / 182::double precision) as weight,
      only_me = bool_and(only_me) over (partition by user_id, bathroom_id) as counts
    from public.visits
  ) v
  group by user_id, bathroom_id;
revoke all on private.tallies from public, anon;
grant select on private.tallies to authenticated;

/*
 * Works out a rating from its visits. The list is in order of score, then position. A
 * place whose score changes goes below any others with the same one, unless settle_tie
 * says otherwise. Ratings only their owner can see are numbered apart, from a million, so
 * that a gap in the ones everyone can see never gives one away.
 */
create function private.settle(p_user uuid, p_bathroom uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  was public.ratings;
  tally private.tallies;
  newest public.visits;
  v_score numeric;
  v_bucket text;
  v_slot integer;
begin
  select * into tally from private.tallies where user_id = p_user and bathroom_id = p_bathroom;
  if tally.visits is null then
    -- close_gap tidies the rest of the list.
    delete from public.ratings where user_id = p_user and bathroom_id = p_bathroom;
    return;
  end if;
  select * into newest from public.visits
    where user_id = p_user and bathroom_id = p_bathroom and only_me = tally.only_me order by day desc limit 1;
  select * into was from public.ratings where user_id = p_user and bathroom_id = p_bathroom;
  v_score := private.average(tally.total, tally.weight);
  v_bucket := case when v_score >= 6.7 then 'liked' when v_score >= 3.4 then 'fine' else 'disliked' end;

  if was.score = v_score and was.only_me = tally.only_me then
    v_slot := was.position;
  else
    if was.id is not null then
      update public.ratings set position = position - 1
        where user_id = p_user and bucket = was.bucket and only_me = was.only_me and position > was.position;
    end if;
    select count(*) + case when tally.only_me then 1000000 else 0 end into v_slot from public.ratings
      where user_id = p_user and bucket = v_bucket and only_me = tally.only_me and score >= v_score and bathroom_id <> p_bathroom;
    update public.ratings set position = position + 1
      where user_id = p_user and bucket = v_bucket and only_me = tally.only_me and position >= v_slot and bathroom_id <> p_bathroom;
  end if;

  insert into public.ratings (id, user_id, bathroom_id, bucket, position, score, only_me, amenities, created_at)
  values (
    coalesce(was.id, (select id from public.visits where user_id = p_user and bathroom_id = p_bathroom order by day limit 1)),
    p_user, p_bathroom, v_bucket, v_slot, v_score, tally.only_me, newest.amenities, newest.created_at)
  on conflict (user_id, bathroom_id) do update set
    bucket = excluded.bucket, position = excluded.position, score = excluded.score,
    only_me = excluded.only_me, amenities = excluded.amenities, created_at = excluded.created_at;
end $$;

/* Puts a place at p_index, best first, among the ones numbered with it that have the same score. */
create function private.settle_tie(p_user uuid, p_bathroom uuid, p_index integer) returns void
language plpgsql security definer set search_path = '' as $$
declare
  it public.ratings;
  v_first integer;
  v_count integer;
  v_slot integer;
begin
  select * into it from public.ratings where user_id = p_user and bathroom_id = p_bathroom;
  select min(position), count(*) into v_first, v_count from public.ratings
    where user_id = p_user and bucket = it.bucket and only_me = it.only_me and score = it.score;
  v_slot := v_first + greatest(0, least(p_index, v_count - 1));
  if v_slot = it.position then return; end if;
  update public.ratings set position = case when id = it.id then v_slot else position + sign(it.position - v_slot)::integer end
    where user_id = p_user and bucket = it.bucket
      and position between least(v_slot, it.position) and greatest(v_slot, it.position);
end $$;

create function private.visits_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  it record;
begin
  -- In order, so two people's changes can't end up waiting on each other's bathrooms.
  for it in select distinct bathroom_id, user_id from changed order by bathroom_id, user_id loop
    perform private.settle(it.user_id, it.bathroom_id);
  end loop;
  return null;
end $$;
create trigger visits_added after insert on public.visits
  referencing new table as changed for each statement execute function private.visits_changed();
create trigger visits_edited after update on public.visits
  referencing new table as changed for each statement execute function private.visits_changed();
create trigger visits_deleted after delete on public.visits
  referencing old table as changed for each statement execute function private.visits_changed();

/* Taking a place off a list no longer changes the scores of the rest. */
create or replace function private.close_gap() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.ratings set position = position - 1
    where user_id = old.user_id and bucket = old.bucket and only_me = old.only_me and position > old.position;
  return null;
end $$;
drop function private.rescore(uuid);
drop function private.score_at(text, integer, bigint);

-- A bathroom's totals --------------------------------------------------------
--
-- One score per person, however often they go. Ratings nobody else can see are left out,
-- since even a count would say someone had been.

create or replace function private.tag_counts(p_bathroom uuid) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_object_agg(tag, n), '{}') from (
    select tag, count(*) as n from public.ratings r, unnest(r.amenities) as tag
    where r.bathroom_id = p_bathroom and not r.only_me group by tag
  ) t;
$$;

create or replace function private.count_rating() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  was numeric := case when tg_op <> 'INSERT' and not old.only_me then old.score end;
  is_now numeric := case when tg_op <> 'DELETE' and not new.only_me then new.score end;
  had text[] := case when was is null then '{}' else old.amenities end;
  has text[] := case when is_now is null then '{}' else new.amenities end;
  place uuid := case when tg_op = 'DELETE' then old.bathroom_id else new.bathroom_id end;
  person uuid := case when tg_op = 'DELETE' then old.user_id else new.user_id end;
  more integer := (is_now is not null)::int - (was is not null)::int;
begin
  if had <> has or was is distinct from is_now then
    -- Taking the lock on its own first means the tags are counted after anyone ahead of us.
    if had <> has then perform 1 from public.bathrooms where id = place for no key update; end if;
    update public.bathrooms set
      raters = raters + more,
      score_sum = score_sum + coalesce(is_now, 0) - coalesce(was, 0),
      tags = case when had <> has then private.tag_counts(place) else tags end
    where id = place;
  end if;
  if more <> 0 then
    update public.profiles set ranked = ranked + more where id = person;
  end if;
  return null;
end $$;
drop trigger count_changed_rating on public.ratings;
create trigger count_changed_rating after update on public.ratings
  for each row when (old.score is distinct from new.score or old.amenities is distinct from new.amenities or old.only_me <> new.only_me)
  execute function private.count_rating();

/*
 * The first person to use a place from the map is the one who puts it here. That says
 * where they've been, so it isn't kept. It never made the place theirs anyway: see
 * delete_bathroom.
 */
create function private.forget_first() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.bathrooms set created_by = null where id = new.id;
  return null;
end $$;
create trigger forget_first after insert on public.bathrooms
  for each row when (new.unconfirmed or new.id::text like '05300000-000_-8000-8000-%') execute function private.forget_first();
update public.bathrooms set created_by = null
  where created_by is not null and (unconfirmed or id::text like '05300000-000_-8000-8000-%');

-- Taking turns ---------------------------------------------------------------

/*
 * p_also is the bathroom whose totals are about to change. The rest of the list only has
 * to stay put: one being deleted would move everything below it.
 */
create or replace function private.lock_bathrooms(p_user uuid, p_also uuid) returns void
language plpgsql set search_path = '' as $$
begin
  perform 1 from public.bathrooms where id in (select bathroom_id from public.ratings where user_id = p_user)
    order by id for key share;
  perform 1 from public.bathrooms where id = p_also for no key update;
end $$;

/* Everything that changes someone's list waits its turn here first. */
create function private.lock_list(p_user uuid, p_bathroom uuid) returns void
language plpgsql set search_path = '' as $$
begin
  -- The profile comes first because deleting an account starts there.
  perform 1 from public.profiles where id = p_user for key share;
  perform pg_advisory_xact_lock(hashtextextended(p_user::text, 0));
  perform private.lock_bathrooms(p_user, p_bathroom);
end $$;

/* Leaving changes the totals of every place on the list at once. */
create function private.lock_leaving() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.bathrooms where id in (select bathroom_id from public.ratings where user_id = old.id)
    order by id for no key update;
  return old;
end $$;
create trigger lock_leaving before delete on public.profiles for each row execute function private.lock_leaving();

-- Changing visits ------------------------------------------------------------

/* Files a visit. A second one to the same place on the same day replaces the first. */
create function private.save_visit(v public.visits, p_index integer) returns uuid
language plpgsql security definer set search_path = '' as $$
begin
  if v.photo_path is not null and split_part(v.photo_path, '/', 1) <> v.user_id::text then
    raise exception 'Not your photo' using errcode = '42501';
  end if;
  insert into public.visits as was
    (id, user_id, bathroom_id, day, clean, supplies, smell, privacy, score, amenities, conditions, caption, photo_path, with_user_ids, only_me)
  values (v.id, v.user_id, v.bathroom_id, v.day, v.clean, v.supplies, v.smell, v.privacy, v.score,
    coalesce(v.amenities, '{}'), coalesce(v.conditions, '{}'), v.caption, v.photo_path, coalesce(v.with_user_ids, '{}'), coalesce(v.only_me, false))
  on conflict (user_id, bathroom_id, day) do update set
    clean = excluded.clean, supplies = excluded.supplies, smell = excluded.smell, privacy = excluded.privacy,
    score = excluded.score, amenities = excluded.amenities, conditions = excluded.conditions, caption = excluded.caption,
    photo_path = excluded.photo_path, with_user_ids = excluded.with_user_ids, only_me = excluded.only_me
  returning id into v.id;
  if p_index is not null then perform private.settle_tie(v.user_id, v.bathroom_id, p_index); end if;
  delete from public.want_to_go where user_id = v.user_id and bathroom_id = v.bathroom_id;
  return v.id;
end $$;

/*
 * p_day is the date where the person is. p_index is their answer to "which was better?":
 * how many of the places in their list with the same score (and the same only_me) are
 * better than this one. Leave it out if nobody asked. Says what the visit and the place ended up as.
 */
create function public.log_visit(
  p_id uuid, p_bathroom_id uuid, p_day date, p_clean integer, p_supplies integer, p_smell integer, p_privacy integer,
  p_index integer default null, p_amenities text[] default '{}', p_conditions text[] default '{}', p_caption text default null,
  p_photo_path text default null, p_with_user_ids uuid[] default '{}', p_only_me boolean default false
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.require_user();
  v public.visits;
begin
  -- Anywhere on earth it's within a day of the date here.
  if p_day is null or abs(p_day - current_date) > 1 then
    raise exception 'Visits are logged the day they happen' using errcode = '22023';
  end if;
  if p_clean is null or p_supplies is null or p_smell is null or p_privacy is null then
    raise exception 'All four are needed' using errcode = '22023';
  end if;
  v.id := p_id;
  v.user_id := uid;
  v.bathroom_id := p_bathroom_id;
  v.day := p_day;
  v.clean := p_clean;
  v.supplies := p_supplies;
  v.smell := p_smell;
  v.privacy := p_privacy;
  v.score := private.visit_score(p_clean, p_supplies, p_smell, p_privacy);
  v.amenities := p_amenities;
  v.conditions := p_conditions;
  v.caption := p_caption;
  v.photo_path := p_photo_path;
  v.with_user_ids := p_with_user_ids;
  v.only_me := p_only_me;
  perform private.lock_list(uid, p_bathroom_id);
  v.id := private.save_visit(v, p_index);
  return (
    select jsonb_build_object('id', v.id, 'score', v.score, 'average', r.score, 'visits', t.visits)
    from public.ratings r join private.tallies t using (user_id, bathroom_id)
    where r.user_id = uid and r.bathroom_id = p_bathroom_id);
end $$;

/* The last one at a place takes the place off the list. */
create function public.delete_visit(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.require_user();
  place uuid := (select bathroom_id from public.visits where id = p_id and user_id = uid);
begin
  if place is null then
    raise exception 'That is already gone' using errcode = 'P0002';
  end if;
  perform private.lock_list(uid, place);
  delete from public.visits where id = p_id;
end $$;

create or replace function public.unrank_bathroom(p_bathroom_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.require_user();
begin
  perform private.lock_list(uid, p_bathroom_id);
  delete from public.visits where user_id = uid and bathroom_id = p_bathroom_id;
end $$;

/*
 * For copies of the app from before visits had taps. What used to be a bucket is a visit
 * scored in the middle of it. Their place in the order still counts, but only among
 * places with the same score.
 */
create or replace function public.rank_bathroom(
  p_id uuid, p_bathroom_id uuid, p_bucket text, p_index integer,
  p_amenities text[], p_conditions text[], p_caption text, p_photo_path text, p_with_user_ids uuid[]
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.require_user();
  v public.visits;
  today public.visits;
  it public.ratings;
  v_index integer;
begin
  v.score := case p_bucket when 'liked' then 8.4 when 'fine' then 5.0 when 'disliked' then 1.7 end;
  if v.score is null then
    raise exception 'Unknown bucket' using errcode = '22023';
  end if;
  perform private.lock_list(uid, p_bathroom_id);
  select * into today from public.visits where user_id = uid and bathroom_id = p_bathroom_id and day = current_date;
  -- They send the same id each time they rank a place, which was once enough.
  v.id := case when exists (select 1 from public.visits where id = p_id) then gen_random_uuid() else p_id end;
  v.user_id := uid;
  v.bathroom_id := p_bathroom_id;
  v.day := current_date;
  v.amenities := p_amenities;
  v.conditions := p_conditions;
  v.caption := p_caption;
  v.photo_path := p_photo_path;
  v.with_user_ids := p_with_user_ids;
  -- They can't show this, so they mustn't undo it.
  v.only_me := today.only_me;
  perform private.save_visit(v, null);

  select * into it from public.ratings where user_id = uid and bathroom_id = p_bathroom_id;
  if it.bucket = p_bucket then
    select count(*) into v_index from (
      select score, only_me, row_number() over (order by position) as n from public.ratings
      where user_id = uid and bucket = p_bucket and bathroom_id <> p_bathroom_id
    ) others
    where n <= coalesce(p_index, 0) and score = it.score and only_me = it.only_me;
    perform private.settle_tie(uid, p_bathroom_id, v_index);
  end if;
end $$;

-- What screens load ----------------------------------------------------------
--
-- `visits` is what someone said on one day, with that day's score. `ratings` is what they
-- make of a place overall. As before, these run as whoever is asking.

create or replace function private.cards(p_ids uuid[]) returns jsonb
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
    -- If only I can see mine, the totals never had it.
    left join public.ratings mine on mine.bathroom_id = b.id and mine.user_id = uid and not mine.only_me
    left join friends on friends.bathroom_id = b.id
    left join public.promotions p on p.bathroom_id = b.id and p.ends_at > now()
    where b.id = any(p_ids)
  );
end $$;

drop function private.bundle(uuid[], uuid[], uuid[], uuid[]);
/*
 * Visits, with the places and people they mention, plus any others asked for. The rules
 * already hide other people's only_me visits. Saying so again keeps them hidden if
 * something that runs with more rights ever calls this.
 */
create function private.bundle(
  p_visits uuid[], p_places uuid[] default '{}', p_people uuid[] default '{}', p_guides uuid[] default '{}', p_ratings uuid[] default '{}'
) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  uid uuid := auth.uid();
  v_places uuid[] := p_places;
  v_people uuid[] := p_people;
  v_visits jsonb := '[]';
  v_ratings jsonb := '[]';
  v_guides jsonb := '[]';
begin
  if uid is null then
    return jsonb_build_object('bathrooms', private.cards(p_places));
  end if;
  if cardinality(p_visits) > 0 then
    select coalesce(jsonb_agg(jsonb_strip_nulls(to_jsonb(r) || jsonb_build_object(
        -- Which time this was, counting only the ones you can see.
        'nth', (select count(*) from public.visits e where e.user_id = r.user_id and e.bathroom_id = r.bathroom_id
          and e.day <= r.day and (not e.only_me or e.user_id = uid)),
        'likes', (select count(*) from public.likes l where l.rating_id = r.id),
        'liked', exists (select 1 from public.likes l where l.rating_id = r.id and l.user_id = uid),
        'comments', (select count(*) from public.comments c where c.rating_id = r.id)
      ))), '[]'),
      v_places || array_agg(r.bathroom_id),
      v_people || array_agg(r.user_id)
      into v_visits, v_places, v_people
    from public.visits r where r.id = any(p_visits) and (not r.only_me or r.user_id = uid);
    v_people := v_people || array(
      select distinct w from public.visits r, unnest(r.with_user_ids) w
      where r.id = any(p_visits) and (not r.only_me or r.user_id = uid));
  end if;
  if cardinality(p_ratings) > 0 then
    select coalesce(jsonb_agg(jsonb_build_object('user_id', r.user_id, 'bathroom_id', r.bathroom_id, 'score', r.score)), '[]'),
      v_places || array_agg(r.bathroom_id)
      into v_ratings, v_places
    from public.ratings r where r.id = any(p_ratings) and (not r.only_me or r.user_id = uid);
  end if;
  if cardinality(p_guides) > 0 then
    select coalesce(jsonb_agg(jsonb_strip_nulls(to_jsonb(g))), '[]'), v_people || array_agg(g.owner_id)
      into v_guides, v_people
    from public.guides g where g.id = any(p_guides);
  end if;
  return jsonb_build_object('visits', v_visits, 'ratings', v_ratings, 'guides', v_guides,
    'bathrooms', private.cards(v_places), 'people', private.people(v_people));
end $$;

/*
 * What the app needs as soon as it opens: me, my list, and who I follow. Here `visits` has
 * one row for each place in my list, not each time I went: older copies of the app read
 * their list from it. `total` and `weight` are what the score is made of, so the phone can
 * add a visit without having the rest.
 */
create or replace function public.home() returns jsonb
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
    '{}',
    v_want || array(select bathroom_id from public.business_claims where user_id = uid)
      || array(select bathroom_id from public.ratings where user_id = uid),
    v_following || uid,
    v_saved || array(select id from public.guides where owner_id = uid)
  ) || jsonb_build_object(
    'visits', (select coalesce(jsonb_agg(to_jsonb(r) || jsonb_build_object(
        'visits', t.visits, 'last_day', t.last_day, 'total', t.total, 'weight', t.weight, 'conditions', '{}'::text[], 'with_user_ids', '{}'::uuid[])), '[]')
      from public.ratings r join private.tallies t on t.user_id = r.user_id and t.bathroom_id = r.bathroom_id where r.user_id = uid),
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

create or replace function public.feed(p_everyone boolean, p_after jsonb default null) returns jsonb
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
      select id, created_at from public.visits where (created_at, id) < (v_at, v_id)
      order by created_at desc, id desc limit 20) r;
  else
    -- The newest few from each person, so it doesn't read years of everyone's visits.
    select array_agg(id order by created_at desc, id desc), min(created_at) into v_ids, v_last from (
      select r.id, r.created_at
      from (select uid as id union all select followee_id from public.follows where follower_id = uid) who
      cross join lateral (
        select id, created_at from public.visits where user_id = who.id and (created_at, id) < (v_at, v_id)
        order by created_at desc, id desc limit 20) r
      order by r.created_at desc, r.id desc limit 20) r;
  end if;
  v_ids := coalesce(v_ids, '{}');
  return private.bundle(v_ids) || jsonb_build_object('ids', to_jsonb(v_ids),
    'next', private.next_page(v_last, v_ids[cardinality(v_ids)], cardinality(v_ids), 20));
end $$;

/*
 * One bathroom. My newest visits, a few from each friend, then everyone else's a page at a
 * time. mine_for says that every visit of mine there is included, or the newest 100.
 */
create or replace function public.bathroom_page(p_id uuid, p_after jsonb default null) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  uid uuid := auth.uid();
  v_mine uuid[] := '{}';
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
      v_mine := array(select id from public.visits where user_id = uid and bathroom_id = p_id order by day desc limit 100);
      v_friends := array(
        select r.id from public.follows f
        cross join lateral (
          select id, created_at from public.visits where user_id = f.followee_id and bathroom_id = p_id order by day desc limit 5) r
        where f.follower_id = uid
        order by r.created_at desc, r.id desc limit 100);
      v_guides := array(
        select id from public.guides where stops @> jsonb_build_array(jsonb_build_object('bathroomId', p_id))
        order by created_at desc, id desc limit 10);
    end if;
    select coalesce(array_agg(id order by created_at desc, id desc), '{}'), min(created_at) into v_others, v_last from (
      select r.id, r.created_at from public.visits r
      where r.bathroom_id = p_id and r.user_id <> uid
        and r.user_id not in (select followee_id from public.follows where follower_id = uid)
        and (r.created_at, r.id) < (coalesce((p_after->>'at')::timestamptz, 'infinity'),
          coalesce((p_after->>'id')::uuid, 'ffffffff-ffff-ffff-ffff-ffffffffffff'))
      order by r.created_at desc, r.id desc limit 20) o;
  end if;
  return private.bundle(v_mine || v_friends || v_others, array[p_id], '{}', v_guides) || jsonb_build_object(
    'ids', to_jsonb(v_mine || v_friends || v_others), 'guide_ids', to_jsonb(v_guides),
    'mine_for', case when uid is not null and p_after is null then p_id end,
    'codes_for', jsonb_build_array(p_id), 'codes', private.codes(array[p_id]),
    'next', private.next_page(v_last, v_others[cardinality(v_others)], cardinality(v_others), 20));
end $$;

create or replace function public.visit_page(p_id uuid) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  v_comments uuid[];
begin
  perform public.require_user();
  -- Nothing about a visit you can't see, comments included.
  if not exists (select 1 from public.visits where id = p_id) then
    return jsonb_build_object('ids', '[]'::jsonb, 'comments_for', p_id, 'comments', '[]'::jsonb);
  end if;
  v_comments := array(select id from public.comments where rating_id = p_id order by created_at desc, id limit 200);
  return private.bundle(array[p_id], '{}', array(select user_id from public.comments where id = any(v_comments))) || jsonb_build_object(
    'ids', jsonb_build_array(p_id),
    'comments_for', p_id,
    'comments', (select coalesce(jsonb_agg(to_jsonb(c) order by c.created_at, c.id), '[]') from public.comments c where c.id = any(v_comments)));
end $$;

/*
 * How often two people put the same pairs in the same order, by their scores. Giving both
 * the same score is agreeing too, if both do. See tasteMatch in lib/ranking.ts.
 */
create or replace function private.taste_match(p_them uuid) returns integer
language sql stable set search_path = '' as $$
  with shared as (
    select a.score as a, b.score as b, row_number() over (order by b.created_at desc, b.id) as n
    from public.ratings a join public.ratings b using (bathroom_id)
    where a.user_id = auth.uid() and b.user_id = p_them
    limit 200
  )
  select case when (select count(*) from shared) >= 3 then
    floor(100 * avg(case sign(x.a - y.a) * sign(x.b - y.b) when 1 then 1 when -1 then 0 else (sign(x.a - y.a) = sign(x.b - y.b))::int / 2.0 + 0.5 end) + 0.5)::int end
  from shared x join shared y on x.n < y.n;
$$;

/* Someone's list, best first, with the rest of their page the first time. `ids` are bathrooms. */
create or replace function public.person_page(p_id uuid, p_city text default null, p_after jsonb default null) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  v_from integer := coalesce((p_after->>'from')::integer, 0);
  v_ids uuid[];
  v_ratings uuid[];
  v_guides uuid[] := '{}';
  v_extra jsonb := '{}';
begin
  perform public.require_user();
  select coalesce(array_agg(bathroom_id order by score desc, position), '{}'), array_agg(id) into v_ids, v_ratings from (
    select r.id, r.bathroom_id, r.score, r.position from public.ratings r join public.bathrooms b on b.id = r.bathroom_id
    where r.user_id = p_id and (p_city is null or b.city = p_city)
    order by r.score desc, r.position
    limit 30 offset v_from) r;
  if p_after is null then
    v_guides := array(select id from public.guides where owner_id = p_id order by created_at desc, id desc limit 50);
    v_ratings := v_ratings || array(
      select r.id from public.ratings r join public.profiles p on p.id = r.user_id
      where r.user_id = p_id and r.bathroom_id = any(p.favorite_ids));
    v_extra := jsonb_build_object(
      'facts', private.facts(array[p_id], true), 'match', private.taste_match(p_id), 'guide_ids', to_jsonb(v_guides),
      'areas', (select coalesce(jsonb_agg(city order by n desc, city), '[]') from (
        select b.city, count(*) as n from public.ratings r join public.bathrooms b on b.id = r.bathroom_id
        where r.user_id = p_id group by b.city order by n desc, b.city limit 30) c));
  end if;
  return private.bundle('{}', '{}', array[p_id], v_guides, v_ratings) || v_extra || jsonb_build_object('ids', to_jsonb(v_ids),
    'next', case when cardinality(v_ids) = 30 then jsonb_build_object('from', v_from + 30) end);
end $$;

/* A guide with its stops and what its author makes of each of them. */
create or replace function public.guide_page(p_id uuid) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  v_guide public.guides;
  v_stops uuid[];
begin
  perform public.require_user();
  select * into v_guide from public.guides where id = p_id;
  if v_guide.id is null then return '{"ids": []}'; end if;
  v_stops := array(select (s->>'bathroomId')::uuid from jsonb_array_elements(v_guide.stops) s);
  return private.bundle('{}', v_stops, '{}', array[p_id],
    array(select id from public.ratings where user_id = v_guide.owner_id and bathroom_id = any(v_stops))) || jsonb_build_object('ids', jsonb_build_array(p_id));
end $$;

/* For copies of the app from before each screen loaded its own part. */
create or replace function public.guest_ratings()
returns table (rater bigint, bathroom_id uuid, bucket text, "position" integer, amenities text[])
language sql stable security definer set search_path = '' as $$
  select dense_rank() over (order by md5(r.user_id::text || current_date::text)),
         r.bathroom_id, r.bucket, r.position, r.amenities
  from public.ratings r
  where not r.only_me
  order by r.id;
$$;

-- Reports --------------------------------------------------------------------

/* The same as before, except that a rating is now one visit. */
create or replace function public.report_content(p_type text, p_id uuid, p_reason text, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.require_user();
  author uuid;
  content text;
  photo text;
begin
  case p_type
    when 'rating' then
      select user_id, coalesce(caption, ''), photo_path into author, content, photo from public.visits
        where id = p_id and (not only_me or user_id = uid);
    when 'comment' then
      select user_id, text into author, content from public.comments where id = p_id;
    when 'guide' then
      select owner_id, concat_ws(E'\n', title, area, description,
          (select string_agg(s ->> 'note', E'\n') from jsonb_array_elements(stops) s))
        into author, content from public.guides where id = p_id;
    when 'profile' then
      select id, concat_ws(E'\n', name, '@' || handle, bio), avatar_path into author, content, photo from public.profiles where id = p_id;
    when 'bathroom' then
      select created_by, concat_ws(E'\n', venue, name, city, access_note, directions_note)
        into author, content from public.bathrooms where id = p_id;
    else
      raise exception 'Unknown kind of report' using errcode = '22023';
  end case;
  if content is null then
    raise exception 'That is already gone' using errcode = 'P0002';
  end if;
  if author = uid and p_type <> 'bathroom' then
    raise exception 'That is yours' using errcode = '22023';
  end if;
  insert into public.reports (reporter_id, target_type, target_id, author_id, reason, note, copy, photo_path)
    values (uid, p_type, p_id, author, p_reason, p_note, content, photo)
  on conflict (reporter_id, target_type, target_id) do nothing;
end $$;

/* The same as before, except that removing a rating removes that one visit. */
create or replace function public.resolve_report(p_type text, p_id uuid, p_outcome text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  author uuid;
begin
  if not private.is_moderator() then
    raise exception 'Moderators only' using errcode = '42501';
  end if;
  select r.author_id into author from public.reports r
    where r.target_type = p_type and r.target_id = p_id and r.status = 'open' limit 1;
  if not found then
    raise exception 'Already handled' using errcode = 'P0002';
  end if;

  if p_outcome = 'removed' then
    case p_type
      when 'rating' then
        perform private.lock_list(user_id, bathroom_id) from public.visits where id = p_id;
        delete from public.visits where id = p_id;
      when 'comment' then delete from public.comments where id = p_id;
      when 'guide' then delete from public.guides where id = p_id;
      when 'bathroom' then delete from public.bathrooms where id = p_id;
      when 'profile' then update public.profiles set avatar_path = null, bio = null where id = p_id;
      else raise exception 'Unknown kind of report' using errcode = '22023';
    end case;
  elsif p_outcome = 'suspended' then
    if author is null or exists (select 1 from public.moderators where user_id = author) then
      raise exception 'That account cannot be suspended' using errcode = '22023';
    end if;
    insert into public.suspensions (user_id) values (author) on conflict do nothing;
    update auth.users set banned_until = now() + interval '100 years' where id = author;
    delete from public.profiles where id = author;
  elsif p_outcome <> 'dismissed' then
    raise exception 'Unknown outcome' using errcode = '22023';
  end if;

  update public.reports set status = p_outcome, resolved_by = auth.uid(), resolved_at = now()
    where status = 'open' and (
      (target_type = p_type and target_id = p_id) or (p_outcome = 'suspended' and author_id = author));
end $$;

-- Who may call what ----------------------------------------------------------

revoke execute on all functions in schema private from public;
grant execute on function private.bundle(uuid[], uuid[], uuid[], uuid[], uuid[]) to anon, authenticated;
grant execute on function
  public.log_visit(uuid, uuid, date, integer, integer, integer, integer, integer, text[], text[], text, text, uuid[], boolean),
  public.delete_visit(uuid)
to authenticated;
