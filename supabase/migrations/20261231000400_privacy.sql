-- Private profiles, private visits, and closing the ways someone could be followed around.
--
-- People I've blocked, or who blocked me, are hidden: neither exists for the other. Someone
-- with a private profile I don't follow is locked: I get a name and a photo, and nothing
-- about where they go.
--
-- The policies compare each row with two short lists that are read once per query: who is
-- hidden, and who I follow. Whether a row's owner is private is written on the row, because
-- a list of everyone private would grow with the app and be read again for every table.
-- Only the triggers and set_private below write that flag.
--
-- Comes after 20261231000100, which keeps ratings and totals clear of only_me visits.

alter table public.profiles add column private boolean not null default false;
-- The owner's profile is private.
alter table public.visits add column locked boolean not null default false;
alter table public.ratings add column locked boolean not null default false;
alter table public.guides add column locked boolean not null default false;
alter table public.follows
  add column follower_locked boolean not null default false,
  add column followee_locked boolean not null default false;

create table public.follow_requests (
  requester_id uuid not null references public.profiles on delete cascade,
  target_id uuid not null references public.profiles on delete cascade,
  created_at timestamptz not null default now(),
  primary key (requester_id, target_id),
  check (requester_id <> target_id)
);
create index on public.follow_requests (target_id, created_at desc, requester_id);

-- Apart from profiles, because other people can read those and this would tell them
-- there are visits they aren't seeing.
create table public.privacy_settings (
  user_id uuid primary key references public.profiles on delete cascade,
  -- What the "Only me" switch starts as for a new visit.
  only_me boolean not null default false
);

-- Who added a place by hand, so they can delete it. bathrooms.created_by used to say, to
-- anyone, signed out included. For a place from the map that was whoever went there first.
create table public.added_places (
  bathroom_id uuid primary key references public.bathrooms on delete cascade,
  user_id uuid not null references public.profiles on delete cascade
);
create index on public.added_places (user_id);

alter table public.follow_requests enable row level security;
alter table public.privacy_settings enable row level security;
alter table public.added_places enable row level security;
revoke all on public.follow_requests, public.privacy_settings, public.added_places from anon, authenticated;

-- Who can see whom -----------------------------------------------------------

/* Me and everyone I follow: whose private things I can see. */
create function private.known_users() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select auth.uid() union all select followee_id from public.follows where follower_id = auth.uid();
$$;
revoke execute on function private.known_users() from public;
grant execute on function private.known_users() to authenticated;

-- A locked person's row is closed whole, since it says their city, favorites and how much
-- they've ranked. private.people hands out the few parts anyone may have.
alter policy "members read profiles" on public.profiles using (
  (not private or id in (select private.known_users())) and id not in (select private.hidden_users()));
alter policy "members read guides" on public.guides using (
  (not locked or owner_id in (select private.known_users())) and owner_id not in (select private.hidden_users()));
alter policy "members read ratings" on public.ratings using (
  (not locked or user_id in (select private.known_users())) and user_id not in (select private.hidden_users())
  and (not only_me or user_id = (select auth.uid())));
alter policy "members read visits" on public.visits using (
  (not locked or user_id in (select private.known_users())) and user_id not in (select private.hidden_users())
  and (not only_me or user_id = (select auth.uid())));

-- Likes and comments are only as open as the visit they're on. I can always find my own, to
-- take them back.
alter policy "members read likes" on public.likes using (user_id = (select auth.uid()) or (
  user_id not in (select private.hidden_users()) and exists (select 1 from public.visits v where v.id = rating_id)));
alter policy "members read comments" on public.comments using (user_id = (select auth.uid()) or (
  user_id not in (select private.hidden_users()) and exists (select 1 from public.visits v where v.id = rating_id)));

-- I see who follows me even if their profile is locked. "follow as yourself" needs no change:
-- it asks for a profile you can read, so nobody can follow a private one directly.
alter policy "members read follows" on public.follows using (
  follower_id not in (select private.hidden_users()) and followee_id not in (select private.hidden_users())
  and (followee_id = (select auth.uid()) or (
    (not follower_locked or follower_id in (select private.known_users()))
    and (not followee_locked or followee_id in (select private.known_users())))));
create policy "remove a follower" on public.follows for delete to authenticated using (followee_id = (select auth.uid()));

grant select, delete on public.follow_requests to authenticated;
create policy "read requests to or from me" on public.follow_requests for select to authenticated using (
  requester_id = (select auth.uid())
  or (target_id = (select auth.uid()) and requester_id not in (select private.hidden_users())));
create policy "take back or decline" on public.follow_requests for delete to authenticated
  using (requester_id = (select auth.uid()) or target_id = (select auth.uid()));

grant select, insert, update on public.privacy_settings to authenticated;
create policy "own privacy settings" on public.privacy_settings for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

grant select on public.added_places to authenticated;
create policy "read places I added" on public.added_places for select to authenticated using (user_id = (select auth.uid()));

-- What a visit gives away ----------------------------------------------------

/*
 * The names someone may put on their visit. Each has to follow them back, so nobody can be
 * placed somewhere by a stranger. Not private profiles: everyone who sees the visit sees the
 * name, and that isn't the group they approved.
 */
create function private.nameable(p_author uuid, p_ids uuid[]) returns uuid[]
language plpgsql security definer set search_path = '' as $$
begin
  -- Someone turning private right now is left out, rather than waited for: they may be
  -- waiting for this author's list. Once we're past here, set_private waits for us.
  p_ids := array(select id from unnest(p_ids) with ordinality u(id, n)
    where pg_try_advisory_xact_lock_shared(hashtextextended('private/' || id, 0)) order by n);
  return array(
    select p.id from public.profiles p
    where p.id = any(p_ids) and not p.private
      and exists (select 1 from public.follows f where f.follower_id = p.id and f.followee_id = p_author)
      and not exists (select 1 from public.blocks b
        where (b.blocker_id = p.id and b.blocked_id = p_author) or (b.blocker_id = p_author and b.blocked_id = p.id))
    order by array_position(p_ids, p.id));
end $$;

/*
 * Only the day of a visit is kept, never the time. Nobody else needs to know when someone
 * was in a bathroom, and what isn't stored can't leak through a new screen, a sort order or
 * a filter. Midnight UTC on the day it was where they were.
 */
create function private.tidy_visit() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    -- set_private waits for the author's list, so this can't be out of date by the time it's saved.
    -- With the account just deleted there's no answer, and saving it fails on the missing owner.
    new.locked := coalesce((select private from public.profiles where id = new.user_id), true);
  end if;
  new.created_at := new.day::timestamp at time zone 'utc';
  if new.with_user_ids <> '{}' then
    new.with_user_ids := private.nameable(new.user_id, new.with_user_ids);
  end if;
  return new;
end $$;
create trigger tidy_visit before insert or update on public.visits for each row execute function private.tidy_visit();

create function private.lock_rating() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.locked := coalesce((select private from public.profiles where id = new.user_id), true);
  return new;
end $$;
create trigger lock_rating before insert on public.ratings for each row execute function private.lock_rating();

/* Guides and follows can be added directly, so these take turns with set_private themselves. */
create function private.lock_guide() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock_shared(hashtextextended('private/' || new.owner_id, 0));
  new.locked := coalesce((select private from public.profiles where id = new.owner_id), true);
  return new;
end $$;
create trigger lock_guide before insert on public.guides for each row execute function private.lock_guide();

create function private.lock_follow() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock_shared(hashtextextended('private/' || id, 0)) from unnest(array[new.follower_id, new.followee_id]) id;
  new.follower_locked := coalesce((select private from public.profiles where id = new.follower_id), true);
  new.followee_locked := coalesce((select private from public.profiles where id = new.followee_id), true);
  return new;
end $$;
create trigger lock_follow before insert on public.follows for each row execute function private.lock_follow();

/* Always in the same order: two people who follow each other share two of these. */
create function private.lock_follows(p_user uuid) returns void
language sql set search_path = '' as $$
  select 1 from public.follows where follower_id = p_user or followee_id = p_user
    order by follower_id, followee_id for update;
$$;

/* Takes someone's name off visits: one person's, or everyone's. */
create function private.unname(p_user uuid, p_author uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  -- Changing a visit settles its author's list again, so take turns with them. In order,
  -- so two people doing this to each other don't end up waiting forever.
  perform pg_advisory_xact_lock(hashtextextended(a.id::text, 0)) from (
    select p_user as id union select p_author where p_author is not null union
    select user_id from public.visits
      where p_author is null and with_user_ids <> '{}' and with_user_ids @> array[p_user] order by id) a;
  update public.visits set with_user_ids = array_remove(with_user_ids, p_user)
    where with_user_ids <> '{}' and with_user_ids @> array[p_user] and (p_author is null or user_id = p_author);
end $$;
create index visits_with_idx on public.visits using gin (with_user_ids) where with_user_ids <> '{}';

/* A favorite is on show to everyone, so it can't be somewhere kept private. */
create function private.tidy_favorites() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.favorite_ids := array(
    select f from unnest(new.favorite_ids) with ordinality u(f, n)
    where not exists (select 1 from public.ratings r where r.user_id = new.id and r.bathroom_id = f and r.only_me)
    order by n);
  return new;
end $$;
create trigger tidy_favorites before update of favorite_ids on public.profiles
  for each row execute function private.tidy_favorites();
create function private.unfavorite() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles set favorite_ids = array_remove(favorite_ids, new.bathroom_id)
    where id = new.user_id and new.bathroom_id = any(favorite_ids);
  return null;
end $$;
create trigger unfavorite after insert or update of only_me on public.ratings
  for each row when (new.only_me) execute function private.unfavorite();

/* An account that's gone shouldn't stay on other people's visits. */
create function private.forget_person() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- As in set_private, so nobody can put the name back meanwhile.
  perform pg_advisory_xact_lock(hashtextextended('private/' || old.id, 0));
  perform private.unname(old.id);
  perform private.lock_follows(old.id);
  return old;
end $$;
-- Runs before lock_leaving, so lists are locked before bathrooms, as they are everywhere else.
create trigger forget_person before delete on public.profiles for each row execute function private.forget_person();

/* Saves who added a place where only they can read it, and the day rather than the time. */
create function private.tidy_bathroom() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and new.created_by <> auth.uid() then
    raise exception 'Add it as yourself' using errcode = '42501';
  end if;
  new.created_by := null;
  new.created_at := date_trunc('day', new.created_at, 'utc');
  return new;
end $$;
create trigger tidy_bathroom before insert on public.bathrooms for each row execute function private.tidy_bathroom();

create function private.from_map(p_id uuid, p_unconfirmed boolean) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_unconfirmed or p_id::text like '05300000-000_-8000-8000-%' or exists (select 1 from public.places where id = p_id);
$$;

create function private.remember_added() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and not private.from_map(new.id, new.unconfirmed) then
    insert into public.added_places (bathroom_id, user_id) values (new.id, auth.uid());
  end if;
  return null;
end $$;
create trigger remember_added after insert on public.bathrooms for each row execute function private.remember_added();

-- The trigger checks who is adding it, and by now has taken the name off.
alter policy "members add bathrooms" on public.bathrooms
  with check (created_by is null and not exists (select 1 from public.removed_places r where r.id = bathrooms.id));

-- What's already there.
insert into public.added_places (bathroom_id, user_id)
  select id, created_by from public.bathrooms where created_by is not null and not private.from_map(id, unconfirmed);
update public.bathrooms set created_by = null, created_at = date_trunc('day', created_at, 'utc');
-- Settling each list again brings the ratings' dates along.
update public.visits set day = day;

-- Following ------------------------------------------------------------------

/* Follows someone, or asks to if their profile is private. Says which: 'following' or 'requested'. */
create function public.request_follow(p_user_id uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.require_user();
  v_private boolean;
begin
  perform pg_advisory_xact_lock_shared(hashtextextended('private/' || p_user_id, 0));
  select private into v_private from public.profiles
    where id = p_user_id and id <> uid and id not in (select private.hidden_users());
  if not found then
    raise exception 'That account is not available' using errcode = '42501';
  end if;
  if v_private and not exists (select 1 from public.follows where follower_id = uid and followee_id = p_user_id) then
    insert into public.follow_requests (requester_id, target_id) values (uid, p_user_id) on conflict do nothing;
    return 'requested';
  end if;
  insert into public.follows (follower_id, followee_id) values (uid, p_user_id) on conflict do nothing;
  return 'following';
end $$;

/*
 * The only way a request is approved. The follow is added before the request goes, so when a
 * request is deleted, whether there's a follow says if it was approved. Declining and taking
 * it back are just deleting it. They aren't told.
 */
create function public.approve_follow(p_user_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.require_user();
begin
  -- Before the request, the same order as set_private.
  perform pg_advisory_xact_lock_shared(hashtextextended('private/' || uid, 0));
  perform 1 from public.follow_requests where requester_id = p_user_id and target_id = uid
    and requester_id not in (select private.hidden_users()) for update;
  if not found then
    raise exception 'That request is gone' using errcode = 'P0002';
  end if;
  insert into public.follows (follower_id, followee_id) values (p_user_id, uid) on conflict do nothing;
  delete from public.follow_requests where requester_id = p_user_id and target_id = uid;
end $$;

/*
 * Turning it on keeps the followers you have and takes your name off other people's visits.
 * Turning it off drops the requests still waiting. Approving them would hand you followers
 * you never looked at, who would stay if you turned it back on.
 */
create function public.set_private(p_on boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.require_user();
begin
  -- First, before any list. From here on nobody can name me, follow me or ask to until this
  -- is done, and anyone who was halfway through has finished.
  perform pg_advisory_xact_lock(hashtextextended('private/' || uid, 0));
  -- Then my list, with those of friends who named me. Also waits for any visit of mine being saved.
  if p_on then perform private.unname(uid); else perform pg_advisory_xact_lock(hashtextextended(uid::text, 0)); end if;
  perform private.lock_follows(uid);
  update public.profiles set private = p_on where id = uid;
  update public.visits set locked = p_on where user_id = uid and locked <> p_on;
  update public.ratings set locked = p_on where user_id = uid and locked <> p_on;
  update public.guides set locked = p_on where owner_id = uid and locked <> p_on;
  update public.follows set follower_locked = p_on where follower_id = uid and follower_locked <> p_on;
  update public.follows set followee_locked = p_on where followee_id = uid and followee_locked <> p_on;
  if not p_on then
    delete from public.follow_requests where target_id = uid;
  end if;
end $$;

create or replace function public.block_user(p_user_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.require_user();
begin
  -- Our lists first, as everywhere else. A block also clears follows and notifications.
  perform private.unname(uid, p_user_id);
  perform private.unname(p_user_id, uid);
  insert into public.blocks (blocker_id, blocked_id) values (uid, p_user_id) on conflict do nothing;
  delete from public.follows
    where (follower_id = uid and followee_id = p_user_id) or (follower_id = p_user_id and followee_id = uid);
  delete from public.follow_requests
    where (requester_id = uid and target_id = p_user_id) or (requester_id = p_user_id and target_id = uid);
end $$;

/* Shows or hides one of my visits. A place is private once every visit to it is. */
create function public.set_visit_only_me(p_visit_id uuid, p_only_me boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.require_user();
  v_place uuid := (select bathroom_id from public.visits where id = p_visit_id and user_id = uid);
begin
  if v_place is null then
    raise exception 'That is already gone' using errcode = 'P0002';
  end if;
  perform private.lock_list(uid, v_place);
  update public.visits set only_me = p_only_me where id = p_visit_id and only_me <> p_only_me;
end $$;

/* What the app needs at the start, beside home(). */
create function public.my_privacy() returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  uid uuid := public.require_user();
begin
  return jsonb_build_object(
    'only_me', coalesce((select only_me from public.privacy_settings where user_id = uid), false),
    'requested', (select coalesce(jsonb_agg(target_id), '[]') from public.follow_requests where requester_id = uid),
    'waiting', (select coalesce(jsonb_agg(requester_id), '[]') from (
      select requester_id from public.follow_requests where target_id = uid order by created_at desc, requester_id desc limit 100) r),
    'added', (select coalesce(jsonb_agg(bathroom_id), '[]') from public.added_places where user_id = uid));
end $$;

create function public.requests_page(p_after jsonb default null) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  uid uuid := public.require_user();
  v_ids uuid[];
  v_last timestamptz;
begin
  select coalesce(array_agg(requester_id order by created_at desc, requester_id desc), '{}'), min(created_at) into v_ids, v_last from (
    select requester_id, created_at from public.follow_requests
    where target_id = uid and (created_at, requester_id) < (coalesce((p_after->>'at')::timestamptz, 'infinity'),
      coalesce((p_after->>'id')::uuid, 'ffffffff-ffff-ffff-ffff-ffffffffffff'))
    order by created_at desc, requester_id desc limit 50) r;
  return jsonb_build_object('ids', to_jsonb(v_ids), 'people', private.people(v_ids),
    'next', private.next_page(v_last, v_ids[cardinality(v_ids)], cardinality(v_ids), 50));
end $$;

-- People ---------------------------------------------------------------------

/*
 * People as the person asking may see them. Someone locked is a name, username and photo.
 * No counts: how many they've ranked goes up at the same moment a place's score does.
 */
create or replace function private.people(p_ids uuid[]) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_strip_nulls(case
      when p.private and p.id not in (select private.known_users()) then jsonb_build_object(
        'id', p.id, 'name', p.name, 'handle', p.handle, 'avatar_path', p.avatar_path, 'color', p.color, 'private', true)
      else to_jsonb(p) - 'search' - 'created_at' end) || jsonb_build_object(
    'follows_me', exists (select 1 from public.follows f where f.follower_id = p.id and f.followee_id = auth.uid())
  )), '[]')
  from public.profiles p where p.id = any(p_ids) and p.id not in (select private.hidden_users());
$$;

/* Who a search finds. Someone locked is found by name or username, never by their city. */
create function private.matching_people(p_like text) returns uuid[]
language sql stable security definer set search_path = '' as $$
  select array(
    select id from (
      select *, private and id not in (select private.known_users()) as locked from public.profiles
      where search like '%' || p_like || '%' and id <> auth.uid() and id not in (select private.hidden_users()) limit 2000
    ) p
    where not locked or private.fold(name) like '%' || p_like || '%' or handle like '%' || p_like || '%'
    order by handle like p_like || '%' desc, search like p_like || '%' desc, case when locked then 0 else ranked end desc, id
    limit 30);
$$;

create or replace function public.find_people(p_query text) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  v_query text := replace(replace(replace(private.fold(ltrim(btrim(p_query), '@')), '\', '\\'), '%', '\%'), '_', '\_');
  v_ids uuid[];
begin
  perform public.require_user();
  if v_query = '' then return '{"ids": []}'; end if;
  v_ids := private.matching_people(v_query);
  return jsonb_build_object('ids', to_jsonb(v_ids), 'people', private.people(v_ids), 'facts', private.facts(v_ids));
end $$;

/* As before, without the city of someone private: blocking them would have told you. */
create or replace function public.list_blocked() returns table (id uuid, name text, handle text, city text)
language sql stable security definer set search_path = '' as $$
  select p.id, p.name, p.handle, case when p.private then '' else p.city end
  from public.blocks b join public.profiles p on p.id = b.blocked_id
  where b.blocker_id = auth.uid()
  order by b.created_at desc;
$$;

-- Two that asked bathrooms.created_by, now asking added_places --------------------

create or replace function public.delete_bathroom(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.require_user();
  place public.bathrooms;
begin
  -- The lock makes anyone ranking it right now wait, so the checks below stay true.
  select * into place from public.bathrooms where id = p_id for update;
  if place.id is null then
    raise exception 'That is already gone' using errcode = 'P0002';
  end if;
  if private.is_moderator() then
    delete from public.bathrooms where id = p_id;
    return;
  end if;

  if not exists (select 1 from public.added_places where bathroom_id = p_id and user_id = uid)
    or private.from_map(p_id, place.unconfirmed) then
    raise exception 'Not a place you added' using errcode = '42501';
  end if;
  if exists (select 1 from public.ratings where bathroom_id = p_id and user_id <> uid)
    or exists (select 1 from public.door_codes where bathroom_id = p_id and submitted_by is distinct from uid)
    or exists (select 1 from public.business_claims where bathroom_id = p_id and user_id <> uid)
    or exists (select 1 from public.guides where owner_id <> uid
      and stops @> jsonb_build_array(jsonb_build_object('bathroomId', p_id))) then
    raise exception 'Other people use this place' using errcode = '55006';
  end if;
  delete from public.bathrooms where id = p_id;
  -- The list of removed places is for map places. This one isn't coming back by itself.
  delete from public.removed_places where id = p_id;
end $$;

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
      select a.user_id, concat_ws(E'\n', venue, name, city, access_note, directions_note,
          (select 'Hours: ' || h.hours from public.hours_for(array[p_id]) h)) into author, content
        from public.bathrooms b left join public.added_places a on a.bathroom_id = b.id where b.id = p_id;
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

-- Photos ---------------------------------------------------------------------

-- Anyone with a link used to be able to open a photo, for as long as it existed. Now the app
-- asks for links that last an hour, and gets one only for a photo it's allowed to show.
update storage.buckets set public = false where id = 'photos';
create index visits_photo_idx on public.visits (photo_path) where photo_path is not null;

-- The visit is looked up as whoever is asking, so the rules for visits decide.
create policy "see photos of visits you can see" on storage.objects for select to authenticated
  using (bucket_id = 'photos' and exists (select 1 from public.visits v where v.photo_path = name));
create policy "see profile photos" on storage.objects for select to authenticated
  using (bucket_id = 'photos' and storage.filename(name) like 'avatar-%'
    and (storage.foldername(name))[1] not in (select id::text from private.hidden_users() id));

-- Who may call what ----------------------------------------------------------

-- It gave anyone, signed out included, every person's whole list of places under a code
-- that lasted a day. The app hasn't used it since each screen got its own call.
do $$ begin
  if to_regprocedure('public.guest_ratings()') is not null then
    revoke execute on function public.guest_ratings() from public, anon, authenticated;
  end if;
end $$;

revoke execute on function
  private.nameable(uuid, uuid[]), private.tidy_visit(), private.lock_rating(), private.lock_guide(), private.lock_follow(), private.lock_follows(uuid), private.unname(uuid, uuid),
  private.tidy_favorites(), private.unfavorite(), private.forget_person(), private.tidy_bathroom(),
  private.from_map(uuid, boolean), private.remember_added(), private.matching_people(text)
from public;
grant execute on function private.matching_people(text) to authenticated;
grant execute on function
  public.request_follow(uuid),
  public.approve_follow(uuid),
  public.set_private(boolean),
  public.set_visit_only_me(uuid, boolean),
  public.my_privacy(),
  public.requests_page(jsonb)
to authenticated;
