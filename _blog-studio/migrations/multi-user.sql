-- Apply after review, only in the isolated BlogStudio Supabase project.
begin;
create table public.blog_members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  active boolean not null default true
);
alter table public.blog_members enable row level security;
revoke all on public.blog_members from public, anon, authenticated;
grant select on public.blog_members to authenticated;
grant all on public.blog_members to service_role;
create policy "read own membership" on public.blog_members for select to authenticated using (user_id = (select auth.uid()));
-- Add the owner's existing Auth UUID as an active member in the same transaction
-- when applying this migration to the actual BlogStudio project (see README).
create policy "active member required" on public.blog_drafts as restrictive for all to authenticated
using (exists(select 1 from public.blog_members where user_id = (select auth.uid()) and active))
with check (exists(select 1 from public.blog_members where user_id = (select auth.uid()) and active));

-- Only server-side functions can alter publishing routes and credentials.
create table public.blog_sites (
 owner_id uuid primary key references auth.users(id) on delete cascade,
 handle text not null unique check (handle ~ '^[a-z0-9]([a-z0-9-]{1,38}[a-z0-9])$'),
 name text not null check (char_length(name) between 1 and 100),
 author text not null check (char_length(author) between 1 and 100),
 description text not null default '' check (char_length(description)<=500),
 accent text not null default '#6b3e91' check(accent ~ '^#[0-9a-fA-F]{6}$'),
 mode text not null check(mode in ('hosted','github')),
 repo text unique,
 branch text,
 check ((mode='hosted' and repo is null and branch is null) or
        (mode='github' and repo is not null and branch is not null))
);
create table public.blog_github_sessions (
 owner_id uuid primary key references auth.users(id) on delete cascade,
 ciphertext text not null,
 expires_at timestamptz not null
);
-- A published snapshot is distinct from its editable private draft. It stays
-- unchanged when the author edits or autosaves a draft.
create table public.blog_publications (
 owner_id uuid not null references public.blog_sites(owner_id) on delete cascade,
 draft_id uuid not null references public.blog_drafts(id) on delete restrict,
 slug text not null check(slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
 document jsonb not null check(jsonb_typeof(document)='object'),
 date timestamptz not null default now(),
 revision timestamptz not null,
 primary key(owner_id,draft_id),
 unique(owner_id,slug)
);
alter table public.blog_sites enable row level security;
alter table public.blog_github_sessions enable row level security;
alter table public.blog_publications enable row level security;
revoke all on public.blog_sites,public.blog_github_sessions,public.blog_publications from public,anon,authenticated;
grant all on public.blog_sites,public.blog_github_sessions,public.blog_publications to service_role;
create index blog_publications_draft_idx on public.blog_publications(draft_id);
commit;
