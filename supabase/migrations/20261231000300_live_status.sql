-- Live status: "closed", "out of order", "no toilet paper", "long line".
--
-- Each person has one say about each problem at each place: it's like this, or it's fine
-- now. A warning is worked out from those, and there's nothing else to keep in step:
--
--   Shows    from the first person who says so, for the kind's lifetime (private.status_life).
--            Anyone saying "still like this" starts that time again.
--   Clears   at once when everyone who said so has taken it back, so one person can clear
--            their own. Also when two of the newest three people to speak say it's fine, so
--            clearing someone else's takes two.
--   Fades    sooner when only one other person says it's fine: a quarter of the lifetime
--            later. One person can't wipe a real warning, and in a quiet town a stale one
--            doesn't sit there waiting for a second.
--   Returns  as a new warning when somebody new says so. People who already had their say
--            can't put back one that two others cleared until their own say runs out.
--
-- Who said what never leaves this table, whoever asks. Warnings from people you've blocked
-- show too: leaving them out would tell you which were theirs.

create table public.status_votes (
  bathroom_id uuid not null references public.bathrooms on delete cascade,
  kind text not null check (kind in ('closed','broken','paper','line')),
  user_id uuid not null references public.profiles on delete cascade,
  -- false: it's fine now.
  still boolean not null,
  at timestamptz not null default now(),
  primary key (bathroom_id, kind, user_id)
);
create index status_votes_user_idx on public.status_votes (user_id, at);
create index status_votes_at_idx on public.status_votes (at);

-- No policies on purpose: the app only gets here through the functions below.
alter table public.status_votes enable row level security;
revoke all on public.status_votes from anon, authenticated;

/* How long one lasts unless someone says it's still like this. lib/status.ts has the same numbers. */
create function private.status_life(p_kind text) returns interval
language sql immutable set search_path = '' as $$
  select case p_kind when 'line' then interval '45 minutes' when 'paper' then interval '3 hours' else interval '12 hours' end;
$$;
revoke execute on function private.status_life(text) from public;

/*
 * The warnings showing now for some places, 300 at most. Times are whole minutes from now,
 * so a phone with the wrong clock still fades them on time.
 *   mine     what I said, or null
 *   doubted  someone has said it's fine since
 *   settles  it would clear if I said it's fine
 */
create function public.status_for(p_ids uuid[]) returns jsonb
language sql stable security definer set search_path = '' as $$
  with said as (
    select v.bathroom_id, v.kind, v.still, v.at, private.status_life(v.kind) as life,
      v.user_id is not distinct from (select auth.uid()) as me,
      row_number() over (partition by v.bathroom_id, v.kind order by v.at desc, v.user_id) as nth,
      row_number() over (partition by v.bathroom_id, v.kind, v.user_id is not distinct from (select auth.uid()) order by v.at desc, v.user_id) as nth_other,
      max(v.at) filter (where v.still) over (partition by v.bathroom_id, v.kind) as last_said
    from public.status_votes v
    where v.bathroom_id = any(p_ids[1:300]) and v.at > now() - private.status_life(v.kind)
  ), live as (
    select bathroom_id, kind, last_said,
      least(last_said + life, min(at) filter (where not still and at > last_said) + life / 4) as ends_at,
      count(*) filter (where still) as people,
      bool_or(still) filter (where me) as mine,
      coalesce(bool_or(not still and at > last_said), false) as doubted,
      count(*) filter (where still and not me) = 0 or count(*) filter (where not still and not me and nth_other <= 2) > 0 as settles
    from said
    where last_said is not null
    group by bathroom_id, kind, last_said, life
    having count(*) filter (where not still and nth <= 3) < 2
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'bathroom_id', bathroom_id, 'kind', kind, 'people', people, 'mine', mine, 'doubted', doubted,
    'settles', settles and (select auth.uid()) is not null,
    'minutes_ago', greatest(0, floor(extract(epoch from now() - last_said) / 60))::int,
    -- Less a second, or one made a moment ago in this same call rounds up to an extra minute.
    'minutes_left', greatest(1, ceil((extract(epoch from ends_at - now()) - 1) / 60))::int
  )), '[]')
  from live where ends_at > now();
$$;

/* Says what a place is like right now, or that it's fine again. Answers with what shows after. */
create function public.set_status(p_bathroom_id uuid, p_kind text, p_still boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.require_user();
  showing boolean;
begin
  perform pg_advisory_xact_lock(hashtextextended(uid::text, 0));
  if not exists (select 1 from public.bathrooms where id = p_bathroom_id) then
    raise exception 'That is already gone' using errcode = 'P0002';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('status' || p_bathroom_id::text, 0));

  showing := exists (
    select 1 from jsonb_array_elements(public.status_for(array[p_bathroom_id])) s where s ->> 'kind' = p_kind);
  -- Nothing to clear, or I've already said so since anyone last disagreed.
  if not p_still and (not showing or exists (
    select 1 from public.status_votes v
    where bathroom_id = p_bathroom_id and kind = p_kind and user_id = uid and not still
      and at > (select max(at) from public.status_votes w where w.bathroom_id = p_bathroom_id and w.kind = p_kind and w.still)
  )) then
    return public.status_for(array[p_bathroom_id]);
  end if;

  -- Changing your mind about one is always allowed.
  if (select count(*) from public.status_votes
      where user_id = uid and at > now() - interval '12 hours' and (bathroom_id, kind) <> (p_bathroom_id, p_kind)) >= 15 then
    raise exception 'Too many reports today' using errcode = 'PT429';
  end if;

  -- Nothing lasts longer than 12 hours. A few at a time is plenty: this runs on every report.
  delete from public.status_votes v using (
    select bathroom_id, kind, user_id from public.status_votes
    where at < now() - interval '12 hours' order by at limit 200 for update skip locked
  ) old where (v.bathroom_id, v.kind, v.user_id) = (old.bathroom_id, old.kind, old.user_id);

  if not showing and not exists (
    select 1 from public.status_votes
    where bathroom_id = p_bathroom_id and kind = p_kind and user_id = uid and at > now() - private.status_life(kind)
  ) then
    delete from public.status_votes where bathroom_id = p_bathroom_id and kind = p_kind;
  end if;

  insert into public.status_votes (bathroom_id, kind, user_id, still, at)
    values (p_bathroom_id, p_kind, uid, p_still, clock_timestamp())
    on conflict (bathroom_id, kind, user_id) do update set still = excluded.still, at = excluded.at;

  -- The app adds a map place as its first user's. Members can read that, and here it would
  -- say who made the report. Nobody owns a map place, so nothing is lost.
  update public.bathrooms b set created_by = null
    where b.id = p_bathroom_id and b.created_by = uid
      and (b.unconfirmed or b.id::text like '05300000-000_-8000-8000-%' or exists (select 1 from public.places p where p.id = b.id));

  if p_still and not exists (
    select 1 from jsonb_array_elements(public.status_for(array[p_bathroom_id])) s where s ->> 'kind' = p_kind
  ) then
    raise exception 'Others said it is fine' using errcode = 'PT409';
  end if;
  return public.status_for(array[p_bathroom_id]);
end $$;

revoke execute on function public.status_for(uuid[]), public.set_status(uuid, text, boolean) from public, anon, authenticated;
grant execute on function public.status_for(uuid[]) to anon, authenticated;
grant execute on function public.set_status(uuid, text, boolean) to authenticated;
