-- Reporting, blocking and moderation.
--
-- Blocking works both ways and is enforced here, so neither person can see the
-- other however they ask. The person blocked is never told.

create table public.blocks (
  blocker_id uuid not null references public.profiles on delete cascade,
  blocked_id uuid not null references public.profiles on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);
create index on public.blocks (blocked_id);

-- A copy of what was reported is kept, so editing or deleting it hides nothing.
create table public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid references public.profiles on delete set null,
  target_type text not null check (target_type in ('rating','comment','guide','profile','bathroom')),
  target_id uuid not null,
  -- Not a foreign key: a report should outlast the account it's about.
  author_id uuid,
  reason text not null check (reason in
    ('privacy','harassment','sexual','hate','spam','wrong','other')),
  note text check (char_length(note) <= 500),
  copy text not null,
  photo_path text,
  status text not null default 'open' check (status in ('open','dismissed','removed','suspended')),
  resolved_by uuid references public.profiles on delete set null,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  unique (reporter_id, target_type, target_id)
);
create index on public.reports (status, created_at);
create index on public.reports (resolved_by);

-- People who can act on reports. Add yourself from the dashboard.
create table public.moderators (
  user_id uuid primary key references public.profiles on delete cascade
);

create table public.suspensions (
  user_id uuid primary key references auth.users on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.blocks enable row level security;
alter table public.reports enable row level security;
alter table public.moderators enable row level security;
alter table public.suspensions enable row level security;

grant select, delete on public.blocks to authenticated;
create policy "read own blocks" on public.blocks for select to authenticated using (blocker_id = (select auth.uid()));
create policy "unblock" on public.blocks for delete to authenticated using (blocker_id = (select auth.uid()));

-- You can see what you've reported, so the app can hide it from you. Not what became of it.
grant select (reporter_id, target_type, target_id) on public.reports to authenticated;
create policy "read own reports" on public.reports for select to authenticated using (reporter_id = (select auth.uid()));

grant select on public.moderators to authenticated;
create policy "read own moderator row" on public.moderators for select to authenticated using (user_id = (select auth.uid()));

-- Helpers the policies use. In a schema the API doesn't serve, because an answer
-- like "who has blocked me" must never reach the app.
create schema private;
grant usage on schema private to authenticated;

/* Everyone I've blocked and everyone who has blocked me. */
create function private.hidden_users() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select blocked_id from public.blocks where blocker_id = auth.uid()
  union
  select blocker_id from public.blocks where blocked_id = auth.uid();
$$;

create function private.is_moderator() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.moderators where user_id = auth.uid());
$$;

create function private.is_suspended(uid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.suspensions where user_id = uid);
$$;

revoke execute on all functions in schema private from public;
grant execute on all functions in schema private to authenticated;

alter policy "members read profiles" on public.profiles using (id not in (select private.hidden_users()));
alter policy "members read ratings" on public.ratings using (user_id not in (select private.hidden_users()));
alter policy "members read likes" on public.likes using (user_id not in (select private.hidden_users()));
alter policy "members read comments" on public.comments using (user_id not in (select private.hidden_users()));
alter policy "members read guides" on public.guides using (owner_id not in (select private.hidden_users()));
alter policy "members read follows" on public.follows using (
  follower_id not in (select private.hidden_users()) and followee_id not in (select private.hidden_users()));

-- The subqueries below only find what you're allowed to read, so knowing the id of
-- something hidden from you is no help.
alter policy "follow as yourself" on public.follows
  with check (follower_id = (select auth.uid()) and exists (select 1 from public.profiles p where p.id = followee_id));
alter policy "like as yourself" on public.likes
  with check (user_id = (select auth.uid()) and exists (select 1 from public.ratings r where r.id = rating_id));
alter policy "comment as yourself" on public.comments
  with check (user_id = (select auth.uid()) and exists (select 1 from public.ratings r where r.id = rating_id));
alter policy "create own profile" on public.profiles
  with check (id = (select auth.uid()) and not private.is_suspended(id));

-- Moderators can clear away reported photos.
create policy "moderators read photos" on storage.objects for select to authenticated
  using (bucket_id = 'photos' and (select private.is_moderator()));
create policy "moderators delete photos" on storage.objects for delete to authenticated
  using (bucket_id = 'photos' and (select private.is_moderator()));

/* However a rating goes, the ones below it move up. Unranking used to do this itself. */
create function private.close_gap() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.ratings set position = position - 1
    where user_id = old.user_id and bucket = old.bucket and position > old.position;
  return null;
end $$;
create trigger close_gap after delete on public.ratings for each row execute function private.close_gap();

create or replace function public.unrank_bathroom(p_bathroom_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.require_user();
begin
  perform pg_advisory_xact_lock(hashtextextended(uid::text, 0));
  delete from public.ratings where user_id = uid and bathroom_id = p_bathroom_id;
end $$;

create function public.block_user(p_user_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.require_user();
begin
  insert into public.blocks (blocker_id, blocked_id) values (uid, p_user_id) on conflict do nothing;
  delete from public.follows
    where (follower_id = uid and followee_id = p_user_id) or (follower_id = p_user_id and followee_id = uid);
end $$;

/* Blocking hides a profile from you, so this is the only way to see the names to unblock. */
create function public.list_blocked() returns table (id uuid, name text, handle text, city text)
language sql stable security definer set search_path = '' as $$
  select p.id, p.name, p.handle, p.city
  from public.blocks b join public.profiles p on p.id = b.blocked_id
  where b.blocker_id = auth.uid()
  order by b.created_at desc;
$$;

create function public.report_content(p_type text, p_id uuid, p_reason text, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.require_user();
  author uuid;
  content text;
  photo text;
begin
  case p_type
    when 'rating' then
      select user_id, coalesce(caption, ''), photo_path into author, content, photo from public.ratings where id = p_id;
    when 'comment' then
      select user_id, text into author, content from public.comments where id = p_id;
    when 'guide' then
      select owner_id, concat_ws(E'\n', title, area, description,
          (select string_agg(s ->> 'note', E'\n') from jsonb_array_elements(stops) s))
        into author, content from public.guides where id = p_id;
    when 'profile' then
      select id, concat_ws(E'\n', name, '@' || handle, bio) into author, content from public.profiles where id = p_id;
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

/* Open reports for moderators, one row per thing reported, oldest first. */
create function public.list_reports()
returns table (target_type text, target_id uuid, author_id uuid, author_name text, author_handle text,
  copy text, photo_path text, reasons text[], notes text[], reports bigint, first_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_moderator() then
    raise exception 'Moderators only' using errcode = '42501';
  end if;
  return query
    select r.target_type, r.target_id, (array_agg(r.author_id))[1], max(p.name), max(p.handle),
      (array_agg(r.copy order by r.created_at))[1], (array_agg(r.photo_path order by r.created_at))[1],
      array_agg(distinct r.reason), array_remove(array_agg(r.note order by r.created_at), null),
      count(*), min(r.created_at)
    from public.reports r left join public.profiles p on p.id = r.author_id
    where r.status = 'open'
    group by r.target_type, r.target_id
    order by min(r.created_at);
end $$;

/*
 * dismissed: leave it up. removed: take down the one thing. suspended: take down the
 * account and everything on it, and stop it signing in again.
 */
create function public.resolve_report(p_type text, p_id uuid, p_outcome text) returns void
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
      when 'rating' then delete from public.ratings where id = p_id;
      when 'comment' then delete from public.comments where id = p_id;
      when 'guide' then delete from public.guides where id = p_id;
      when 'bathroom' then delete from public.bathrooms where id = p_id;
      else raise exception 'Suspend the account instead' using errcode = '22023';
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

/* Same as before, except that a suspended account can't erase itself and start over. */
create or replace function public.delete_account() returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.require_user();
begin
  if private.is_suspended(uid) then
    raise exception 'This account is suspended' using errcode = '42501';
  end if;
  delete from auth.users where id = uid;
end $$;

grant execute on function
  public.block_user(uuid),
  public.list_blocked(),
  public.report_content(text, uuid, text, text),
  public.list_reports(),
  public.resolve_report(text, uuid, text)
to authenticated;
