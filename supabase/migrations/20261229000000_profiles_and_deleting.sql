-- Profiles people can make their own, and deleting a place you added.

alter table public.profiles
  add column avatar_path text,
  -- A name from theme/profile.ts, so the app can add colors without a migration.
  add column color text check (color ~ '^[a-z]{1,20}$'),
  -- Up to three bathrooms shown first on the profile, in order.
  add column favorite_ids uuid[] not null default '{}' check (cardinality(favorite_ids) <= 3),
  add constraint profiles_avatar_is_own check (
    char_length(avatar_path) <= 200 and split_part(avatar_path, '/', 1) = id::text);

grant update (avatar_path, color, favorite_ids) on public.profiles to authenticated;

/*
 * Deletes a place, with every ranking of it. Moderators can delete any. Everyone else can
 * delete one they added themselves, as long as nobody else has used it: their rankings
 * aren't yours to erase. Places from the map list were never yours, even if you were the
 * first to rank one.
 */
create function public.delete_bathroom(p_id uuid) returns void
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

  if place.created_by is distinct from uid or place.unconfirmed
    or p_id::text like '05300000-000_-8000-8000-%'
    or exists (select 1 from public.places where id = p_id) then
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
grant execute on function public.delete_bathroom(uuid) to authenticated;

-- A reported profile now includes its photo, and moderators can clear a profile without
-- suspending the person. Otherwise these two are unchanged.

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
      select user_id, coalesce(caption, ''), photo_path into author, content, photo from public.ratings where id = p_id;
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
      when 'rating' then delete from public.ratings where id = p_id;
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
