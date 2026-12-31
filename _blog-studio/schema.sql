-- Apply only to a NEW isolated Blog Studio project, not CourseStudio.
create table public.blog_drafts (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
 document jsonb not null,
 updated_at timestamptz not null default now(),
 constraint document_is_object check (jsonb_typeof(document) = 'object')
);
alter table public.blog_drafts enable row level security;
revoke all on public.blog_drafts from anon, public;
grant select, insert, update, delete on public.blog_drafts to authenticated;
create policy "own drafts read" on public.blog_drafts for select to authenticated using ((select auth.uid()) = owner_id);
create policy "own drafts insert" on public.blog_drafts for insert to authenticated with check ((select auth.uid()) = owner_id);
create policy "own drafts update" on public.blog_drafts for update to authenticated using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
create policy "own drafts delete" on public.blog_drafts for delete to authenticated using ((select auth.uid()) = owner_id);
