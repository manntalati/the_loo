-- When a bathroom's place is open.
--
-- Everyone has one answer per bathroom and the latest one shows. If the person who gave
-- it goes, or a moderator takes it away, the answer before it shows again.

create table public.opening_hours (
  bathroom_id uuid not null references public.bathrooms on delete cascade,
  -- A suspended account takes its answers with it.
  set_by uuid not null references public.profiles on delete cascade,
  -- What formatHours in lib/hours.ts writes, and nothing else, so nobody can post words here.
  hours text not null check (char_length(hours) <= 250 and hours ~ '^(24/7|(?=.*:)(Mo|Tu|We|Th|Fr|Sa|Su)(-(Mo|Tu|We|Th|Fr|Sa|Su))? (off|([01][0-9]|2[0-3]):[0-5][0-9]-([01][0-9]|2[0-4]):[0-5][0-9](,([01][0-9]|2[0-3]):[0-5][0-9]-([01][0-9]|2[0-4]):[0-5][0-9])*)(; (Mo|Tu|We|Th|Fr|Sa|Su)(-(Mo|Tu|We|Th|Fr|Sa|Su))? (off|([01][0-9]|2[0-3]):[0-5][0-9]-([01][0-9]|2[0-4]):[0-5][0-9](,([01][0-9]|2[0-3]):[0-5][0-9]-([01][0-9]|2[0-4]):[0-5][0-9])*))*)$'),
  set_at timestamptz not null default now(),
  primary key (bathroom_id, set_by)
);
-- For the daily limit, and for closing an account.
create index opening_hours_person_idx on public.opening_hours (set_by, set_at);

-- No grants: an answer says where someone has been, so the app only ever learns whether
-- it was its own. The functions below are the way in.
alter table public.opening_hours enable row level security;
revoke all on public.opening_hours from anon, authenticated;

/* The current answer for each of these bathrooms that has one. */
create function public.hours_for(p_ids uuid[])
returns table (bathroom_id uuid, hours text, set_at timestamptz, mine boolean)
language sql stable security definer set search_path = '' as $$
  select distinct on (h.bathroom_id) h.bathroom_id, h.hours, h.set_at, h.set_by is not distinct from auth.uid()
  from public.opening_hours h
  where h.bathroom_id = any (p_ids[1:500])
  order by h.bathroom_id, h.set_at desc, h.set_by;
$$;

/*
 * Two limits, both an account at a time: 20 places a day, and once somebody else has
 * changed yours, a day's wait before changing it back. Fixing your own is always fine.
 */
create function public.set_hours(p_bathroom_id uuid, p_hours text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.require_user();
  mine timestamptz;
begin
  if not exists (select 1 from public.bathrooms where id = p_bathroom_id) then
    raise exception 'That is already gone' using errcode = 'P0002';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(uid::text, 2));

  select set_at into mine from public.opening_hours where bathroom_id = p_bathroom_id and set_by = uid;
  if mine > now() - interval '1 day' then
    if exists (select 1 from public.opening_hours where bathroom_id = p_bathroom_id and set_by <> uid and set_at > mine) then
      raise exception 'Someone has changed this since' using errcode = '54000';
    end if;
  elsif (select count(*) from public.opening_hours where set_by = uid and set_at > now() - interval '1 day') >= 20 then
    raise exception 'That is enough for one day' using errcode = '54000';
  end if;

  insert into public.opening_hours (bathroom_id, set_by, hours, set_at) values (p_bathroom_id, uid, p_hours, now())
  on conflict (bathroom_id, set_by) do update set hours = excluded.hours, set_at = excluded.set_at;
end $$;

/*
 * Takes away the answer that's showing, so the one before it shows again. Yours, or as a
 * moderator anybody's. One that isn't showing stays, or removing it would be a way
 * around the wait above.
 */
create function public.remove_hours(p_bathroom_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.require_user();
begin
  delete from public.opening_hours h
  where h.bathroom_id = p_bathroom_id and (h.set_by = uid or private.is_moderator())
    and h.set_by = (select x.set_by from public.opening_hours x where x.bathroom_id = p_bathroom_id order by x.set_at desc, x.set_by limit 1);
  if not found then
    raise exception 'That is already gone' using errcode = 'P0002';
  end if;
end $$;

revoke execute on function public.hours_for(uuid[]), public.set_hours(uuid, text), public.remove_hours(uuid) from public, anon, authenticated;
grant execute on function public.hours_for(uuid[]) to anon, authenticated;
grant execute on function public.set_hours(uuid, text), public.remove_hours(uuid) to authenticated;
