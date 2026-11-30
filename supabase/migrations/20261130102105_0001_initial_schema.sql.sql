/*
# Storyline initial schema

1. Purpose
- Creates the full Storyline platform schema: profiles, roles, stories, versions, taxonomy, library, reader progress, community, notifications, moderation, audit, and a private storage bucket.

2. New Tables
- profiles: public profile metadata keyed to auth.users (username, display_name, bio, avatar_path).
- user_roles: one platform role per user (reader/creator/moderator/administrator), default reader.
- categories: discovery taxonomy (name, slug).
- stories: story metadata with status (draft/published/archived), format, cover, search_document tsvector.
- story_versions: immutable published narrative snapshots; draft versions editable; format/adapter/capabilities/narrative_document.
- story_categories: many-to-many story <-> category.
- story_tags: per-story tags.
- user_library: saved stories per user.
- reader_progress: one resumable runtime state per user/story bound to a version.
- comments: threaded story comments with visibility status.
- reviews: one rating+body per user per story.
- notifications: in-app notification inbox.
- reports: moderation queue.
- follows: follower -> creator relationships.
- audit_logs: administrative activity record.

3. Security (RLS + policies)
- profiles: public read; owner update.
- user_roles: self read or admin; admin manage all.
- categories: public read; admin manage.
- stories: published public read; creator/admin insert; owner/admin update/delete drafts.
- story_versions: visible with story; owner manages draft versions.
- story_categories/story_tags: public read with story visibility; owner manage.
- user_library: owner all.
- reader_progress: owner all.
- comments: visible read; active user insert; owner/moderator update/delete.
- reviews: public read; owner write.
- notifications: owner read/update.
- reports: reporter read; reporter insert; moderator/admin update.
- follows: public read; follower manage own.
- audit_logs: admin read; authenticated insert.
- Storage bucket story-assets (private, 10MiB, jpeg/png/webp) with owner-scoped policies.

4. Grants
- EXECUTE on current_app_role() and is_admin() to authenticated.

5. Notes
- A trigger on auth.users creates a profiles row + reader role on signup.
- An immutability trigger prevents update/delete of published/superseded story versions.
- Security definer helpers current_app_role() and is_admin() use a pinned search_path.
*/

create extension if not exists pgcrypto;
create extension if not exists pg_trgm;

create type public.app_role as enum ('reader','creator','moderator','administrator');
create type public.story_status as enum ('draft','published','archived');
create type public.version_status as enum ('draft','published','superseded');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text unique not null check (char_length(username) between 3 and 32),
  display_name text not null default '',
  bio text not null default '' check (char_length(bio) <= 1000),
  avatar_path text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.user_roles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role public.app_role not null default 'reader',
  updated_at timestamptz not null default now()
);

create or replace function public.current_app_role()
returns public.app_role language sql stable security definer
set search_path = public
as $$ select coalesce((select role from public.user_roles where user_id = auth.uid()), 'reader'::public.app_role) $$;

create or replace function public.is_admin()
returns boolean language sql stable security definer
set search_path = public
as $$ select public.current_app_role() = 'administrator' $$;

grant execute on function public.current_app_role() to authenticated;
grant execute on function public.is_admin() to authenticated;

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  slug text not null unique,
  created_at timestamptz not null default now()
);

create table public.stories (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid not null references auth.users(id) on delete restrict,
  title text not null check (char_length(title) between 1 and 160),
  synopsis text not null default '',
  language text not null default 'id',
  format text not null,
  cover_path text,
  status public.story_status not null default 'draft',
  published_version_id uuid,
  search_document tsvector generated always as (
    to_tsvector('simple', coalesce(title,'') || ' ' || coalesce(synopsis,''))
  ) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index stories_published_updated_idx on public.stories(status, updated_at desc);
create index stories_search_idx on public.stories using gin(search_document);
create index stories_creator_idx on public.stories(creator_id, updated_at desc);

create table public.story_versions (
  id uuid primary key default gen_random_uuid(),
  story_id uuid not null references public.stories(id) on delete cascade,
  version_number integer not null check (version_number > 0),
  format text not null,
  adapter_id text not null,
  adapter_version text not null,
  capabilities text[] not null default '{}',
  narrative_document jsonb not null,
  status public.version_status not null default 'draft',
  published_at timestamptz,
  created_at timestamptz not null default now(),
  unique(story_id, version_number),
  unique(id, story_id)
);
create index story_versions_story_idx on public.story_versions(story_id, version_number desc);
alter table public.stories add constraint stories_published_version_fk
  foreign key (published_version_id) references public.story_versions(id) on delete set null;

create table public.story_categories (
  story_id uuid not null references public.stories(id) on delete cascade,
  category_id uuid not null references public.categories(id) on delete restrict,
  primary key(story_id, category_id)
);
create table public.story_tags (
  story_id uuid not null references public.stories(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  primary key(story_id, name)
);

create table public.user_library (
  user_id uuid not null references auth.users(id) on delete cascade,
  story_id uuid not null references public.stories(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key(user_id, story_id)
);
create table public.reader_progress (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  story_id uuid not null references public.stories(id) on delete cascade,
  version_id uuid not null,
  runtime_state jsonb not null default '{}',
  position text not null,
  completed boolean not null default false,
  last_read_at timestamptz not null default now(),
  unique(user_id, story_id),
  foreign key(version_id, story_id) references public.story_versions(id, story_id) on delete cascade
);
create index reader_progress_user_idx on public.reader_progress(user_id, last_read_at desc);

create table public.comments (
  id uuid primary key default gen_random_uuid(),
  story_id uuid not null references public.stories(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  parent_id uuid references public.comments(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 3000),
  status text not null default 'visible' check (status in ('visible','hidden','removed')),
  created_at timestamptz not null default now()
);
create index comments_story_created_idx on public.comments(story_id, created_at);

create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  story_id uuid not null references public.stories(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  rating integer not null check (rating between 1 and 5),
  body text not null default '' check (char_length(body) <= 3000),
  created_at timestamptz not null default now(),
  unique(story_id, user_id)
);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  type text not null,
  title text not null,
  body text not null default '',
  payload jsonb not null default '{}',
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user_created_idx on public.notifications(user_id, created_at desc);

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references auth.users(id) on delete cascade,
  entity_type text not null check (entity_type in ('story','comment','user')),
  entity_id uuid not null,
  reason text not null check (char_length(reason) between 3 and 1000),
  status text not null default 'open' check (status in ('open','reviewing','resolved','dismissed')),
  handled_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

create table public.follows (
  follower_id uuid not null references auth.users(id) on delete cascade,
  creator_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key(follower_id, creator_id),
  check (follower_id <> creator_id)
);

create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references auth.users(id) on delete set null,
  action text not null,
  entity_type text not null,
  entity_id uuid not null,
  metadata jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index audit_logs_created_idx on public.audit_logs(created_at desc);

create or replace function public.prevent_published_version_mutation()
returns trigger language plpgsql as $$
begin
  if old.status = 'published'
     and new.status = 'superseded'
     and new.id = old.id
     and new.story_id = old.story_id
     and new.version_number = old.version_number
     and new.format = old.format
     and new.adapter_id = old.adapter_id
     and new.adapter_version = old.adapter_version
     and new.capabilities = old.capabilities
     and new.narrative_document = old.narrative_document
     and new.published_at = old.published_at
     and new.created_at = old.created_at then
    return new;
  end if;
  if old.status in ('published','superseded') then
    raise exception 'Published story versions are immutable';
  end if;
  return new;
end;
$$;
create trigger story_version_immutable
before update or delete on public.story_versions
for each row execute function public.prevent_published_version_mutation();

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public
as $$
declare uname text;
begin
  uname := coalesce(new.raw_user_meta_data->>'username', 'reader_' || substr(new.id::text,1,8));
  insert into public.profiles(id, username, display_name)
  values(new.id, uname, coalesce(new.raw_user_meta_data->>'display_name',''));
  insert into public.user_roles(user_id, role) values(new.id, 'reader');
  return new;
end;
$$;
create trigger on_auth_user_created after insert on auth.users
for each row execute procedure public.handle_new_user();

alter table public.profiles enable row level security;
alter table public.user_roles enable row level security;
alter table public.categories enable row level security;
alter table public.stories enable row level security;
alter table public.story_versions enable row level security;
alter table public.story_categories enable row level security;
alter table public.story_tags enable row level security;
alter table public.user_library enable row level security;
alter table public.reader_progress enable row level security;
alter table public.comments enable row level security;
alter table public.reviews enable row level security;
alter table public.notifications enable row level security;
alter table public.reports enable row level security;
alter table public.follows enable row level security;
alter table public.audit_logs enable row level security;

create policy "profiles readable" on public.profiles for select using (true);
create policy "profile owner update" on public.profiles for update using (id = auth.uid()) with check (id = auth.uid());
create policy "roles self read" on public.user_roles for select using (user_id = auth.uid() or public.is_admin());
create policy "roles admin manage" on public.user_roles for all using (public.is_admin()) with check (public.is_admin());
create policy "categories public read" on public.categories for select using (true);
create policy "categories admin manage" on public.categories for all using (public.is_admin()) with check (public.is_admin());

create policy "published stories public read" on public.stories for select using (status = 'published' or creator_id = auth.uid() or public.is_admin());
create policy "creator creates story" on public.stories for insert with check (creator_id = auth.uid() and public.current_app_role() in ('creator','administrator'));
create policy "owner updates draft" on public.stories for update using ((creator_id = auth.uid() and status = 'draft') or public.is_admin())
  with check ((creator_id = auth.uid() and status in ('draft','published','archived')) or public.is_admin());
create policy "owner deletes draft" on public.stories for delete using ((creator_id = auth.uid() and status = 'draft') or public.is_admin());

create policy "versions visible with story" on public.story_versions for select using (
  exists(select 1 from public.stories s where s.id = story_id and (s.status = 'published' or s.creator_id = auth.uid() or public.is_admin()))
);
create policy "owner manages draft versions" on public.story_versions for insert with check (
  exists(select 1 from public.stories s where s.id = story_id and s.creator_id = auth.uid() and s.status = 'draft')
);
create policy "owner updates draft versions" on public.story_versions for update using (
  status = 'draft' and exists(select 1 from public.stories s where s.id = story_id and s.creator_id = auth.uid())
) with check (status = 'draft' and exists(select 1 from public.stories s where s.id = story_id and s.creator_id = auth.uid()));

create policy "story categories public" on public.story_categories for select using (
  exists(select 1 from public.stories s where s.id = story_id and (s.status = 'published' or s.creator_id = auth.uid()))
);
create policy "story categories owner" on public.story_categories for all using (
  exists(select 1 from public.stories s where s.id = story_id and s.creator_id = auth.uid())
) with check (
  exists(select 1 from public.stories s where s.id = story_id and s.creator_id = auth.uid())
);
create policy "story tags public" on public.story_tags for select using (
  exists(select 1 from public.stories s where s.id = story_id and (s.status = 'published' or s.creator_id = auth.uid()))
);
create policy "story tags owner" on public.story_tags for all using (
  exists(select 1 from public.stories s where s.id = story_id and s.creator_id = auth.uid())
) with check (
  exists(select 1 from public.stories s where s.id = story_id and s.creator_id = auth.uid())
);

create policy "library owner all" on public.user_library for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "progress owner all" on public.reader_progress for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "comments visible" on public.comments for select using (status = 'visible' or user_id = auth.uid() or public.current_app_role() in ('moderator','administrator'));
create policy "active user comment" on public.comments for insert with check (user_id = auth.uid());
create policy "comment owner or moderator update" on public.comments for update using (user_id = auth.uid() or public.current_app_role() in ('moderator','administrator'))
  with check (user_id = auth.uid() or public.current_app_role() in ('moderator','administrator'));
create policy "comment owner or moderator delete" on public.comments for delete using (user_id = auth.uid() or public.current_app_role() in ('moderator','administrator'));
create policy "reviews public read" on public.reviews for select using (true);
create policy "review owner write" on public.reviews for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "notification owner read" on public.notifications for select using (user_id = auth.uid());
create policy "notification owner update" on public.notifications for update using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "report owner create/read" on public.reports for select using (reporter_id = auth.uid() or public.current_app_role() in ('moderator','administrator'));
create policy "report owner insert" on public.reports for insert with check (reporter_id = auth.uid());
create policy "moderator handles reports" on public.reports for update using (public.current_app_role() in ('moderator','administrator')) with check (public.current_app_role() in ('moderator','administrator'));
create policy "follows readable" on public.follows for select using (true);
create policy "follower manages own follows" on public.follows for all using (follower_id = auth.uid()) with check (follower_id = auth.uid());
create policy "audit admin read" on public.audit_logs for select using (public.is_admin());
create policy "audit authenticated insert" on public.audit_logs for insert with check (actor_id = auth.uid() or public.is_admin());

insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('story-assets','story-assets',false,10485760,array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;
create policy "story asset owner read" on storage.objects for select to authenticated using (
  bucket_id = 'story-assets' and (owner_id = auth.uid()::text or public.is_admin())
);
create policy "story asset owner upload" on storage.objects for insert to authenticated with check (
  bucket_id = 'story-assets' and (storage.foldername(name))[1] = auth.uid()::text
);
create policy "story asset owner update" on storage.objects for update to authenticated using (
  bucket_id = 'story-assets' and owner_id = auth.uid()::text
) with check (bucket_id = 'story-assets' and owner_id = auth.uid()::text);
create policy "story asset owner delete" on storage.objects for delete to authenticated using (
  bucket_id = 'story-assets' and owner_id = auth.uid()::text
);
