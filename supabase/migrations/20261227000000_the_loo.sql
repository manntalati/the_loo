-- The Loo: accounts, rankings, friends, guides, door codes and promotions.
--
-- The app talks to this directly with a public key, so every rule that matters is
-- enforced here. Tables are closed by default. Simple rows are opened up with
-- policies; anything with a rule a policy can't express goes through a function.

-- Supabase may open new tables and functions to the API by default. Undo that so
-- each grant below is deliberate.
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;

-- Tables ---------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  handle text not null unique check (handle ~ '^[a-z0-9_.]{3,20}$'),
  city text not null check (char_length(btrim(city)) between 1 and 80),
  bio text check (char_length(bio) <= 120),
  created_at timestamptz not null default now()
);

create table public.bathrooms (
  id uuid primary key default gen_random_uuid(),
  venue text not null check (char_length(btrim(venue)) between 1 and 100),
  name text not null check (char_length(btrim(name)) between 1 and 100),
  place_type text not null check (place_type in
    ('library','gas','restaurant','cafe','shop','transit','park','hotel','venue','campus')),
  city text not null check (char_length(btrim(city)) between 1 and 80),
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  access text not null default 'public' check (access in ('public','customers','code')),
  access_note text check (char_length(access_note) <= 200),
  directions_note text check (char_length(directions_note) <= 200),
  code_opt_out boolean not null default false,
  created_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now()
);

-- One row per person per bathroom. position is 0-based within the bucket, best
-- first, with no gaps. Scores are worked out from it in lib/ranking.ts.
create table public.ratings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles on delete cascade,
  bathroom_id uuid not null references public.bathrooms on delete cascade,
  bucket text not null check (bucket in ('liked','fine','disliked')),
  position integer not null check (position >= 0),
  amenities text[] not null default '{}' check (cardinality(amenities) <= 20),
  conditions text[] not null default '{}' check (cardinality(conditions) <= 20),
  caption text check (char_length(caption) <= 500),
  photo_path text check (char_length(photo_path) <= 200),
  with_user_ids uuid[] not null default '{}' check (cardinality(with_user_ids) <= 20),
  created_at timestamptz not null default now(),
  unique (user_id, bathroom_id),
  constraint ratings_order unique (user_id, bucket, position) deferrable initially deferred
);
create index on public.ratings (bathroom_id);

create table public.follows (
  follower_id uuid not null references public.profiles on delete cascade,
  followee_id uuid not null references public.profiles on delete cascade,
  created_at timestamptz not null default now(),
  primary key (follower_id, followee_id),
  check (follower_id <> followee_id)
);
create index on public.follows (followee_id);

create table public.likes (
  rating_id uuid not null references public.ratings on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  created_at timestamptz not null default now(),
  primary key (rating_id, user_id)
);
create index on public.likes (user_id);

create table public.comments (
  id uuid primary key default gen_random_uuid(),
  rating_id uuid not null references public.ratings on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  text text not null check (char_length(btrim(text)) between 1 and 500),
  created_at timestamptz not null default now()
);
create index on public.comments (rating_id);
create index on public.comments (user_id);

create table public.want_to_go (
  user_id uuid not null references public.profiles on delete cascade,
  bathroom_id uuid not null references public.bathrooms on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, bathroom_id)
);
create index on public.want_to_go (bathroom_id);

create table public.guides (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 60),
  area text not null check (char_length(btrim(area)) between 1 and 80),
  description text check (char_length(description) <= 280),
  -- [{ "bathroomId": uuid, "note"?: text }], in order. Saved as a whole.
  stops jsonb not null default '[]'
    check (jsonb_typeof(stops) = 'array' and jsonb_array_length(stops) <= 50 and pg_column_size(stops) < 20000),
  created_at timestamptz not null default now()
);
create index on public.guides (owner_id);

create table public.saved_guides (
  user_id uuid not null references public.profiles on delete cascade,
  guide_id uuid not null references public.guides on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, guide_id)
);
create index on public.saved_guides (guide_id);

create table public.door_codes (
  id uuid primary key default gen_random_uuid(),
  bathroom_id uuid not null references public.bathrooms on delete cascade,
  code text not null check (code ~ '^[0-9A-Z*#]{2,10}$'),
  submitted_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  unique (bathroom_id, submitted_by)
);

create table public.code_votes (
  code_id uuid not null references public.door_codes on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  worked boolean not null,
  voted_at timestamptz not null default now(),
  primary key (code_id, user_id)
);
create index on public.code_votes (user_id);

-- Who has Plus. The app can read its own row and never write one: a payment
-- webhook will, using the service key.
create table public.subscriptions (
  user_id uuid primary key references public.profiles on delete cascade,
  source text not null,
  started_at timestamptz not null default now(),
  active_until timestamptz not null
);

-- Claims start as pending. You approve one by changing status in the dashboard.
create table public.business_claims (
  user_id uuid not null references public.profiles on delete cascade,
  bathroom_id uuid not null references public.bathrooms on delete cascade,
  status text not null default 'pending' check (status in ('pending','approved')),
  created_at timestamptz not null default now(),
  primary key (user_id, bathroom_id)
);
create index on public.business_claims (bathroom_id);

create table public.promotions (
  id uuid primary key default gen_random_uuid(),
  bathroom_id uuid not null unique references public.bathrooms on delete cascade,
  headline text not null check (char_length(btrim(headline)) between 1 and 50),
  offer text not null check (char_length(btrim(offer)) between 1 and 40),
  created_by uuid not null references public.profiles on delete cascade,
  starts_at timestamptz not null default now(),
  ends_at timestamptz not null,
  views integer not null default 0,
  directions integer not null default 0,
  offers_shown integer not null default 0
);
create index on public.promotions (created_by);

-- Launch switches, changed from the dashboard. Not readable through the API.
create table public.app_settings (
  only_row boolean primary key default true check (only_row),
  -- Lets anyone turn on Plus for free while there is no payment provider.
  -- Turn this off before you start charging.
  free_plus_preview boolean not null default true
);
insert into public.app_settings default values;

-- Row-level security ---------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.bathrooms enable row level security;
alter table public.ratings enable row level security;
alter table public.follows enable row level security;
alter table public.likes enable row level security;
alter table public.comments enable row level security;
alter table public.want_to_go enable row level security;
alter table public.guides enable row level security;
alter table public.saved_guides enable row level security;
alter table public.door_codes enable row level security;
alter table public.code_votes enable row level security;
alter table public.subscriptions enable row level security;
alter table public.business_claims enable row level security;
alter table public.promotions enable row level security;
alter table public.app_settings enable row level security;

-- Signed-out people can find a bathroom. Nothing about who goes where.
grant select on public.bathrooms, public.promotions to anon, authenticated;
create policy "anyone reads bathrooms" on public.bathrooms for select to anon, authenticated using (true);
create policy "anyone reads promotions" on public.promotions for select to anon, authenticated using (true);

grant select on public.profiles to authenticated;
grant insert (id, name, handle, city, bio), update (name, handle, city, bio) on public.profiles to authenticated;
create policy "members read profiles" on public.profiles for select to authenticated using (true);
create policy "create own profile" on public.profiles for insert to authenticated with check (id = (select auth.uid()));
create policy "edit own profile" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

grant insert (id, venue, name, place_type, city, lat, lng, access, access_note, directions_note, created_by)
  on public.bathrooms to authenticated;
create policy "members add bathrooms" on public.bathrooms for insert to authenticated
  with check (created_by = (select auth.uid()));

-- Written only by rank_bathroom and unrank_bathroom, which keep positions tidy.
grant select on public.ratings to authenticated;
create policy "members read ratings" on public.ratings for select to authenticated using (true);

grant select, delete on public.follows to authenticated;
grant insert (follower_id, followee_id) on public.follows to authenticated;
create policy "members read follows" on public.follows for select to authenticated using (true);
create policy "follow as yourself" on public.follows for insert to authenticated with check (follower_id = (select auth.uid()));
create policy "unfollow as yourself" on public.follows for delete to authenticated using (follower_id = (select auth.uid()));

grant select, delete on public.likes to authenticated;
grant insert (rating_id, user_id) on public.likes to authenticated;
create policy "members read likes" on public.likes for select to authenticated using (true);
create policy "like as yourself" on public.likes for insert to authenticated with check (user_id = (select auth.uid()));
create policy "unlike as yourself" on public.likes for delete to authenticated using (user_id = (select auth.uid()));

grant select, delete on public.comments to authenticated;
grant insert (id, rating_id, user_id, text) on public.comments to authenticated;
create policy "members read comments" on public.comments for select to authenticated using (true);
create policy "comment as yourself" on public.comments for insert to authenticated with check (user_id = (select auth.uid()));
create policy "delete own comments" on public.comments for delete to authenticated using (user_id = (select auth.uid()));

grant select, delete on public.want_to_go to authenticated;
grant insert (user_id, bathroom_id) on public.want_to_go to authenticated;
create policy "own want to go" on public.want_to_go for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

grant select, delete on public.guides to authenticated;
grant insert (id, owner_id, title, area, description, stops), update (title, area, description, stops)
  on public.guides to authenticated;
create policy "members read guides" on public.guides for select to authenticated using (true);
create policy "create own guides" on public.guides for insert to authenticated with check (owner_id = (select auth.uid()));
create policy "edit own guides" on public.guides for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy "delete own guides" on public.guides for delete to authenticated using (owner_id = (select auth.uid()));

grant select, delete on public.saved_guides to authenticated;
grant insert (user_id, guide_id) on public.saved_guides to authenticated;
create policy "own saved guides" on public.saved_guides for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

grant select on public.subscriptions to authenticated;
create policy "read own subscription" on public.subscriptions for select to authenticated using (user_id = (select auth.uid()));

grant select, delete on public.business_claims to authenticated;
grant insert (user_id, bathroom_id) on public.business_claims to authenticated;
create policy "read own claims" on public.business_claims for select to authenticated using (user_id = (select auth.uid()));
create policy "claim as yourself" on public.business_claims for insert to authenticated with check (user_id = (select auth.uid()));
create policy "drop own claims" on public.business_claims for delete to authenticated using (user_id = (select auth.uid()));

-- door_codes, code_votes and app_settings have no policies on purpose: the API
-- cannot touch them except through the functions below.

-- Functions ------------------------------------------------------------------

create function public.require_user() returns uuid
language plpgsql stable set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception 'Sign in first' using errcode = '42501';
  end if;
  return auth.uid();
end $$;

create function public.has_plus(uid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.subscriptions where user_id = uid and active_until > now());
$$;

create function public.manages(uid uuid, bathroom uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.business_claims
    where user_id = uid and bathroom_id = bathroom and status = 'approved'
  );
$$;

/* Files a rating and slots it into the caller's list. Ranking a place twice moves it. */
create function public.rank_bathroom(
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

  delete from public.want_to_go where user_id = uid and bathroom_id = p_bathroom_id;
end $$;

create function public.unrank_bathroom(p_bathroom_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.require_user();
  old public.ratings;
begin
  perform pg_advisory_xact_lock(hashtextextended(uid::text, 0));
  delete from public.ratings where user_id = uid and bathroom_id = p_bathroom_id returning * into old;
  if old.id is not null then
    update public.ratings set position = position - 1
      where user_id = uid and bucket = old.bucket and position > old.position;
  end if;
end $$;

/* Enough to score the map for signed-out people, with nothing that says who or when. */
create function public.guest_ratings()
returns table (rater bigint, bathroom_id uuid, bucket text, "position" integer, amenities text[])
language sql stable security definer set search_path = '' as $$
  select dense_rank() over (order by md5(r.user_id::text || current_date::text)),
         r.bathroom_id, r.bucket, r.position, r.amenities
  from public.ratings r
  order by r.id;
$$;

/* Every known code. The digits are only filled in for people allowed to see them. */
create function public.list_codes()
returns table (id uuid, bathroom_id uuid, code text, mine boolean, created_at timestamptz, votes jsonb)
language sql stable security definer set search_path = '' as $$
  select c.id, c.bathroom_id,
    case when c.submitted_by = auth.uid()
           or public.has_plus(auth.uid())
           or public.manages(auth.uid(), c.bathroom_id)
         then c.code end,
    coalesce(c.submitted_by = auth.uid(), false),
    c.created_at,
    coalesce((
      select jsonb_agg(jsonb_build_object('mine', coalesce(v.user_id = auth.uid(), false), 'worked', v.worked, 'at', v.voted_at))
      from public.code_votes v where v.code_id = c.id
    ), '[]')
  from public.door_codes c
  join public.bathrooms b on b.id = c.bathroom_id
  where not b.code_opt_out
  order by c.id;
$$;

create function public.add_code(p_bathroom_id uuid, p_code text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.require_user();
  new_id uuid;
begin
  if exists (select 1 from public.bathrooms where id = p_bathroom_id and code_opt_out) then
    raise exception 'This place asked us not to share its code' using errcode = '42501';
  end if;
  delete from public.door_codes where bathroom_id = p_bathroom_id and submitted_by = uid;
  insert into public.door_codes (bathroom_id, code, submitted_by)
    values (p_bathroom_id, p_code, uid) returning id into new_id;
  insert into public.code_votes (code_id, user_id, worked) values (new_id, uid, true);
  update public.bathrooms set access = 'code' where id = p_bathroom_id;
end $$;

/* Only people who can see a code can say whether it worked. */
create function public.vote_code(p_code_id uuid, p_worked boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.require_user();
begin
  if not exists (
    select 1 from public.door_codes c where c.id = p_code_id
      and (c.submitted_by = uid or public.has_plus(uid) or public.manages(uid, c.bathroom_id))
  ) then
    raise exception 'You cannot see that code' using errcode = '42501';
  end if;
  insert into public.code_votes (code_id, user_id, worked) values (p_code_id, uid, p_worked)
  on conflict (code_id, user_id) do update set worked = excluded.worked, voted_at = now();
end $$;

/* Stands in for a purchase until payments exist. */
create function public.set_plus_preview(p_active boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.require_user();
begin
  if not p_active then
    delete from public.subscriptions where user_id = uid and source = 'preview';
    return;
  end if;
  if not (select free_plus_preview from public.app_settings) then
    raise exception 'Plus is not free' using errcode = '42501';
  end if;
  insert into public.subscriptions (user_id, source, active_until) values (uid, 'preview', now() + interval '1 month')
  on conflict (user_id) do nothing;
end $$;

create function public.set_code_opt_out(p_bathroom_id uuid, p_opt_out boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.manages(public.require_user(), p_bathroom_id) then
    raise exception 'You do not manage this place' using errcode = '42501';
  end if;
  update public.bathrooms set code_opt_out = p_opt_out where id = p_bathroom_id;
end $$;

create function public.start_promotion(p_id uuid, p_bathroom_id uuid, p_headline text, p_offer text, p_ends_at timestamptz)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.require_user();
begin
  if not public.manages(uid, p_bathroom_id) then
    raise exception 'You do not manage this place' using errcode = '42501';
  end if;
  if p_ends_at not between now() and now() + interval '31 days' then
    raise exception 'Promotions run for up to 30 days' using errcode = '22023';
  end if;
  delete from public.promotions where bathroom_id = p_bathroom_id;
  insert into public.promotions (id, bathroom_id, headline, offer, created_by, ends_at)
    values (p_id, p_bathroom_id, p_headline, p_offer, uid, p_ends_at);
end $$;

create function public.end_promotion(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.require_user();
begin
  delete from public.promotions where id = p_id and public.manages(uid, bathroom_id);
end $$;

create function public.count_promotion(p_id uuid, p_event text) returns void
language sql security definer set search_path = '' as $$
  update public.promotions set
    views = views + (p_event = 'views')::int,
    directions = directions + (p_event = 'directions')::int,
    offers_shown = offers_shown + (p_event = 'offersShown')::int
  where id = p_id;
$$;

/* Erases the login and everything attached to it. The app clears photos first. */
create function public.delete_account() returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from auth.users where id = public.require_user();
end $$;

grant execute on function public.guest_ratings(), public.count_promotion(uuid, text), public.list_codes() to anon, authenticated;
grant execute on function
  public.rank_bathroom(uuid, uuid, text, integer, text[], text[], text, text, uuid[]),
  public.unrank_bathroom(uuid),
  public.add_code(uuid, text),
  public.vote_code(uuid, boolean),
  public.set_plus_preview(boolean),
  public.set_code_opt_out(uuid, boolean),
  public.start_promotion(uuid, uuid, text, text, timestamptz),
  public.end_promotion(uuid),
  public.delete_account()
to authenticated;

-- Photos ---------------------------------------------------------------------

-- Anyone with a photo's link can open it. Only you can add to your own folder.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', true, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'image/heic']);

create policy "read own photos" on storage.objects for select to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "add own photos" on storage.objects for insert to authenticated
  with check (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "delete own photos" on storage.objects for delete to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
