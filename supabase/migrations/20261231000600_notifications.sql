-- Notifications inside the app: who followed you, liked or commented on your visits,
-- said they went with you, or saved a guide you made.
--
-- Triggers write these, so it doesn't matter how a like or a visit gets made. Nobody can
-- add one from the app. Whatever the app reads passes the row-level rules at the time of
-- reading as well, so a block or a visit made private hides one even if it slipped in.

create table public.notifications (
  id uuid not null default gen_random_uuid(),
  user_id uuid not null references public.profiles on delete cascade,
  kind text not null check (kind in ('follow','request','accepted','like','comment','tag','guide')),
  actor_id uuid not null references public.profiles on delete cascade,
  -- The visit for a like or tag, the comment for a comment, the guide for a guide.
  subject_id uuid,
  created_at timestamptz not null default now(),
  seen_at timestamptz,
  -- They took the like back. Kept, so liking again brings this one back instead of
  -- telling you twice.
  withdrawn_at timestamptz,
  check (user_id <> actor_id),
  -- Also lists someone's newest first. One index instead of two: space is short.
  primary key (user_id, created_at, id)
);
-- Starts with the actor because everything that takes one away knows who did it.
create unique index notifications_once_idx on public.notifications (actor_id, subject_id, kind, user_id) nulls not distinct;
-- For clearing out old ones. A few kB whatever the size of the table.
create index notifications_age_idx on public.notifications using brin (created_at);

/* Kinds someone has turned off. */
create table public.muted_notifications (
  user_id uuid not null references public.profiles on delete cascade,
  kind text not null check (kind in ('follow','request','accepted','like','comment','tag','guide')),
  primary key (user_id, kind)
);

alter table public.notifications enable row level security;
alter table public.muted_notifications enable row level security;
revoke all on public.notifications, public.muted_notifications from anon, authenticated;

grant select, update (seen_at) on public.notifications to authenticated;
create policy "read own notifications" on public.notifications for select to authenticated using (
  user_id = (select auth.uid())
  and withdrawn_at is null
  -- Not whether I can read their profile: a request often comes from someone private.
  and actor_id not in (select private.hidden_users())
  -- Someone else's visit, which they may since have hidden from you.
  and (kind <> 'tag' or exists (select 1 from public.visits v where v.id = subject_id)));
create policy "mark own notifications seen" on public.notifications for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

grant select, insert, delete on public.muted_notifications to authenticated;
create policy "own muted notifications" on public.muted_notifications for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Writing them ---------------------------------------------------------------

/*
 * Tells p_user that p_actor did something. Safe to call for anything: it leaves out what
 * you did yourself, people who blocked each other and kinds you've turned off, and says
 * each thing once. For triggers and other functions, never the app.
 *
 * To also send these to a phone's lock screen, watch for inserts on the table: something
 * brought back is an update, so it can't buzz twice.
 */
create function private.notify(p_user uuid, p_kind text, p_actor uuid, p_subject uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  -- The second part covers approving a follow request, which makes them follow you.
  if p_user is null or p_user = p_actor or p_user is not distinct from auth.uid() then return; end if;
  if exists (select 1 from public.blocks where (blocker_id, blocked_id) in ((p_user, p_actor), (p_actor, p_user)))
    or exists (select 1 from public.muted_notifications where user_id = p_user and kind = p_kind) then
    return;
  end if;

  insert into public.notifications as n (user_id, kind, actor_id, subject_id)
    select p_user, p_kind, p_actor, p_subject
    -- A visit can name someone who has left. That mustn't stop it saving.
    where (select count(*) from public.profiles where id in (p_user, p_actor)) = 2
  on conflict (actor_id, subject_id, kind, user_id) do update set
    withdrawn_at = null,
    -- Following again another day is news. Liking the same visit again never is.
    created_at = case when n.subject_id is null and n.withdrawn_at < now() - interval '1 day' then now() else n.created_at end,
    seen_at = case when n.subject_id is null and n.withdrawn_at < now() - interval '1 day' then null else n.seen_at end
    where n.withdrawn_at is not null;
  if not found then return; end if;

  -- The newest 200 each, for up to 90 days.
  delete from public.notifications where user_id = p_user and created_at < greatest(now() - interval '90 days',
    (select created_at from public.notifications where user_id = p_user order by created_at desc, id desc offset 199 limit 1));
  -- Now and then, the same for people who have stopped using the app.
  if random() < 0.01 then
    delete from public.notifications where ctid = any(array(
      select ctid from public.notifications where created_at < now() - interval '90 days' limit 500 for update skip locked));
  end if;
end $$;

/* Takes one back. For a thing that's gone for good, delete the row instead. */
create function private.unnotify(p_user uuid, p_kind text, p_actor uuid, p_subject uuid default null) returns void
language sql security definer set search_path = '' as $$
  update public.notifications set withdrawn_at = now()
  where actor_id = p_actor and subject_id is not distinct from p_subject and kind = p_kind and user_id = p_user
    and withdrawn_at is null;
$$;

create function private.notify_added() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  case tg_table_name
    when 'follows' then
      perform private.notify(new.followee_id, 'follow', new.follower_id);
    when 'likes' then
      perform private.notify(v.user_id, 'like', new.user_id, v.id) from public.visits v where v.id = new.rating_id and not v.only_me;
    when 'comments' then
      perform private.notify(v.user_id, 'comment', new.user_id, new.id) from public.visits v where v.id = new.rating_id and not v.only_me;
    when 'saved_guides' then
      perform private.notify(g.owner_id, 'guide', new.user_id, g.id) from public.guides g where g.id = new.guide_id;
  end case;
  return null;
end $$;

/* Also runs for everything on a visit, guide or account that's being deleted. */
create function private.notify_removed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  case tg_table_name
    when 'follows' then
      perform private.unnotify(old.followee_id, 'follow', old.follower_id);
    when 'likes' then
      perform private.unnotify(v.user_id, 'like', old.user_id, v.id) from public.visits v where v.id = old.rating_id;
      if not found then delete from public.notifications where actor_id = old.user_id and subject_id = old.rating_id and kind = 'like'; end if;
    when 'comments' then
      delete from public.notifications where actor_id = old.user_id and subject_id = old.id and kind = 'comment';
    when 'saved_guides' then
      perform private.unnotify(g.owner_id, 'guide', old.user_id, g.id) from public.guides g where g.id = old.guide_id;
      if not found then delete from public.notifications where actor_id = old.user_id and subject_id = old.guide_id and kind = 'guide'; end if;
  end case;
  return null;
end $$;

create trigger notify_added after insert on public.follows for each row execute function private.notify_added();
create trigger notify_added after insert on public.likes for each row execute function private.notify_added();
create trigger notify_added after insert on public.comments for each row execute function private.notify_added();
create trigger notify_added after insert on public.saved_guides for each row execute function private.notify_added();
create trigger notify_removed after delete on public.follows for each row execute function private.notify_removed();
create trigger notify_removed after delete on public.likes for each row execute function private.notify_removed();
create trigger notify_removed after delete on public.comments for each row execute function private.notify_removed();
create trigger notify_removed after delete on public.saved_guides for each row execute function private.notify_removed();

/* People named on a visit. A visit that's only for its owner names nobody. */
create function private.notify_tagged() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  was uuid[] := '{}';
  is_now uuid[] := '{}';
begin
  if tg_op <> 'INSERT' and not old.only_me then was := old.with_user_ids; end if;
  if tg_op = 'DELETE' then
    delete from public.notifications where actor_id = old.user_id and subject_id = old.id and kind = 'tag';
    return null;
  end if;
  if not new.only_me then is_now := new.with_user_ids; end if;
  perform private.unnotify(who, 'tag', new.user_id, new.id) from (select unnest(was) as who except select unnest(is_now)) gone;
  -- In order, so two visits naming the same people never wait on each other.
  perform private.notify(who, 'tag', new.user_id, new.id)
    from (select unnest(is_now) as who except select unnest(was) order by who) added;
  return null;
end $$;
create trigger notify_tagged after insert on public.visits for each row
  when (new.with_user_ids <> '{}' and not new.only_me) execute function private.notify_tagged();
create trigger notify_retagged after update on public.visits for each row
  when (old.with_user_ids is distinct from new.with_user_ids or old.only_me is distinct from new.only_me)
  execute function private.notify_tagged();
create trigger notify_untagged after delete on public.visits for each row
  when (old.with_user_ids <> '{}') execute function private.notify_tagged();

/* A block clears what was already there, both ways. */
create function private.forget_notifications() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.notifications
    where (actor_id, user_id) in ((new.blocker_id, new.blocked_id), (new.blocked_id, new.blocker_id));
  return null;
end $$;
create trigger forget_notifications after insert on public.blocks for each row execute function private.forget_notifications();

/*
 * Follow requests. approve_follow adds the follow before it takes the request away, so if
 * there's a follow by then it was approved. Declining tells nobody.
 */
create function private.notify_request() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    perform private.notify(new.target_id, 'request', new.requester_id);
  else
    perform private.unnotify(old.target_id, 'request', old.requester_id);
    if exists (select 1 from public.follows where follower_id = old.requester_id and followee_id = old.target_id) then
      perform private.notify(old.requester_id, 'accepted', old.target_id);
    end if;
  end if;
  return null;
end $$;
create trigger notify_request after insert or delete on public.follow_requests
  for each row execute function private.notify_request();

-- Reading them ---------------------------------------------------------------

/* Mine, with everyone who liked one visit or saved one guide on a single line. */
create function private.notification_lines()
returns table (key text, kind text, subject_id uuid, last_id uuid, at timestamptz, actors uuid[], people bigint, seen boolean)
language sql stable set search_path = '' as $$
  select l.key, l.kind, l.subject_id, (array_agg(l.id order by l.created_at desc, l.id desc))[1], max(l.created_at),
    (array_agg(l.actor_id order by l.created_at desc, l.id desc))[1:2], count(*), bool_and(l.seen_at is not null)
  from (
    select n.*, case when n.kind in ('like','guide') then n.kind || ':' || n.subject_id else n.id::text end as key
    from public.notifications n where n.user_id = (select auth.uid()) and n.created_at > now() - interval '90 days'
  ) l
  group by l.key, l.kind, l.subject_id;
$$;

create function public.notifications_unread() returns integer
language sql stable set search_path = '' as $$
  select count(*)::integer from private.notification_lines() where not seen;
$$;

/* Newest first, a page at a time, like the other screens. */
create function public.notifications_page(p_after jsonb default null) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  v_lines jsonb;
  v_ids jsonb;
  v_people uuid[];
  v_next jsonb;
begin
  perform public.require_user();
  with page as materialized (
    select * from private.notification_lines() l
    where (l.at, l.last_id) < (coalesce((p_after->>'at')::timestamptz, 'infinity'),
      coalesce((p_after->>'id')::uuid, 'ffffffff-ffff-ffff-ffff-ffffffffffff'))
    order by l.at desc, l.last_id desc limit 30
  )
  select
    coalesce(jsonb_agg(p.key order by p.at desc, p.last_id desc), '[]'),
    coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
      'id', p.key, 'last', p.last_id, 'kind', p.kind, 'at', p.at, 'actors', p.actors, 'people', p.people, 'seen', p.seen,
      'visit', v.id, 'place', b.venue, 'comment', c.id, 'text', left(c.text, 200), 'guide', g.id, 'title', g.title
    )) order by p.at desc, p.last_id desc), '[]'),
    coalesce((select array_agg(distinct who) from page, unnest(page.actors) who), '{}'),
    private.next_page(min(p.at), (array_agg(p.last_id order by p.at, p.last_id))[1], count(*)::integer, 30)
  into v_ids, v_lines, v_people, v_next
  from page p
  left join public.comments c on p.kind = 'comment' and c.id = p.subject_id
  left join public.visits v on v.id = case p.kind when 'comment' then c.rating_id when 'like' then p.subject_id when 'tag' then p.subject_id end
  left join public.bathrooms b on b.id = v.bathroom_id
  left join public.guides g on p.kind = 'guide' and g.id = p.subject_id;
  return jsonb_build_object('ids', v_ids, 'lines', v_lines, 'people', private.people(v_people), 'next', v_next);
end $$;

/* Marks lines as seen by their `last`, and says how many are left. Anything newer stays new. */
create function public.see_notifications(p_ids uuid[]) returns integer
language plpgsql set search_path = '' as $$
begin
  update public.notifications n set seen_at = now()
  from public.notifications shown
  where shown.id = any(p_ids[1:200]) and shown.user_id = (select auth.uid()) and n.user_id = (select auth.uid()) and n.seen_at is null
    and (n.id = shown.id or (n.kind in ('like','guide') and n.kind = shown.kind and n.subject_id = shown.subject_id
      and n.created_at <= shown.created_at));
  return public.notifications_unread();
end $$;

revoke execute on function
  private.notify(uuid, text, uuid, uuid), private.unnotify(uuid, text, uuid, uuid), private.notify_added(), private.notify_removed(),
  private.notify_tagged(), private.notify_request(), private.forget_notifications(), private.notification_lines()
from public;
revoke execute on function public.notifications_unread(), public.notifications_page(jsonb), public.see_notifications(uuid[]) from public, anon;
grant execute on function
  private.notification_lines(), public.notifications_unread(), public.notifications_page(jsonb), public.see_notifications(uuid[])
to authenticated;
