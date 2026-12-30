-- Every visit is kept, instead of the latest one replacing the last.
--
-- A rating is still one person's opinion of one bathroom, and still holds its place in
-- their list. What they said each time they went now lives here, and the rating's score
-- is an average of these. Likes and comments belong to a visit.

create table public.visits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles on delete cascade,
  bathroom_id uuid not null references public.bathrooms on delete cascade,
  -- The day it was where they were. One visit a day counts; a second one that day edits it.
  day date not null default current_date,
  -- 1 to 5. Empty for visits from before these were asked for.
  clean smallint check (clean between 1 and 5),
  supplies smallint check (supplies between 1 and 5),
  smell smallint check (smell between 1 and 5),
  privacy smallint check (privacy between 1 and 5),
  score numeric(3,1) not null check (score between 0 and 10),
  amenities text[] not null default '{}' check (cardinality(amenities) <= 20),
  conditions text[] not null default '{}' check (cardinality(conditions) <= 20),
  caption text check (char_length(caption) <= 500),
  photo_path text check (char_length(photo_path) <= 200),
  with_user_ids uuid[] not null default '{}' check (cardinality(with_user_ids) <= 20),
  -- Only the person who made it can see it.
  only_me boolean not null default false,
  created_at timestamptz not null default now(),
  unique (user_id, bathroom_id, day)
);
create index visits_newest_idx on public.visits (created_at desc, id desc);
create index visits_user_newest_idx on public.visits (user_id, created_at desc, id desc);
create index visits_bathroom_newest_idx on public.visits (bathroom_id, created_at desc, id desc);

-- A rating's id becomes its first visit's id, so likes, comments and reports still fit.
insert into public.visits (id, user_id, bathroom_id, day, score, amenities, conditions, caption, photo_path, with_user_ids, created_at)
  select id, user_id, bathroom_id, created_at::date, score, amenities, conditions, caption, photo_path, with_user_ids, created_at
  from public.ratings;

alter table public.likes drop constraint likes_rating_id_fkey,
  add constraint likes_rating_id_fkey foreign key (rating_id) references public.visits on delete cascade;
alter table public.comments drop constraint comments_rating_id_fkey,
  add constraint comments_rating_id_fkey foreign key (rating_id) references public.visits on delete cascade;

alter table public.visits enable row level security;
revoke all on public.visits from anon, authenticated;
grant select on public.visits to authenticated;
create policy "members read visits" on public.visits for select to authenticated
  using (user_id not in (select private.hidden_users()) and (not only_me or user_id = (select auth.uid())));

-- Until rank_bathroom writes visits itself (20261231000100), copy what it writes to ratings.
create function private.copy_visit() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.visits (id, user_id, bathroom_id, score, amenities, conditions, caption, photo_path, with_user_ids, created_at)
  select r.id, r.user_id, r.bathroom_id, coalesce(r.score, 0), r.amenities, r.conditions, r.caption, r.photo_path, r.with_user_ids, r.created_at
  from public.ratings r where r.id = new.id
  on conflict (id) do update set score = excluded.score, amenities = excluded.amenities, conditions = excluded.conditions,
    caption = excluded.caption, photo_path = excluded.photo_path, with_user_ids = excluded.with_user_ids, created_at = excluded.created_at;
  return null;
end $$;
revoke execute on function private.copy_visit() from public;
create trigger copy_visit after insert or update on public.ratings for each row execute function private.copy_visit();
create function private.drop_visits() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.visits where user_id = old.user_id and bathroom_id = old.bathroom_id;
  return null;
end $$;
revoke execute on function private.drop_visits() from public;
create trigger drop_visits after delete on public.ratings for each row execute function private.drop_visits();
