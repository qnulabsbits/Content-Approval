-- Social Media module: drafts and posts, a per-channel log, settings, the Instagram connection, and a public bucket for media.
-- Safe to run twice. Needs public.is_oneview_admin() (admin and cmo).

create table if not exists public.social_posts (
  id bigserial primary key,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by text default '',
  title text default '',
  base_text text default '',
  link text default '',
  hashtags text default '',
  media_url text default '',
  media_type text default '',          -- image | video
  channels jsonb default '{}'::jsonb,  -- {"linkedin":true,"x":true,"ig_post":true,"ig_story":false}
  texts jsonb default '{}'::jsonb,     -- per-channel text after editing
  status text default 'draft'          -- draft | published | partly published
);
create table if not exists public.social_post_log (
  id bigserial primary key,
  at timestamptz not null default now(),
  post_id bigint,
  channel text,                        -- linkedin | x | ig_post | ig_story
  status text,                         -- posted | opened | failed
  by_email text default '',
  permalink text default '',
  message text default ''
);
create table if not exists public.social_settings (key text primary key, value text default '');
insert into public.social_settings (key, value) values ('linkedin_page_url', 'https://www.linkedin.com/company/qunu-labs-pvt-ltd/admin/page-posts/published/') on conflict (key) do nothing;
-- Instagram token: no policies, so only the server function (service role) can read or write it.
create table if not exists public.social_accounts (
  channel text primary key, account_id text, username text, token text, token_set_at timestamptz, expires_at timestamptz
);

alter table public.social_posts enable row level security;
alter table public.social_post_log enable row level security;
alter table public.social_settings enable row level security;
alter table public.social_accounts enable row level security;
drop policy if exists social_posts_all on public.social_posts;
create policy social_posts_all on public.social_posts for all to authenticated using (true) with check (true);
drop policy if exists social_post_log_read on public.social_post_log;
create policy social_post_log_read on public.social_post_log for select to authenticated using (true);
drop policy if exists social_post_log_insert on public.social_post_log;
create policy social_post_log_insert on public.social_post_log for insert to authenticated with check (true);
drop policy if exists social_settings_read on public.social_settings;
create policy social_settings_read on public.social_settings for select to authenticated using (true);
drop policy if exists social_settings_write on public.social_settings;
create policy social_settings_write on public.social_settings for all to authenticated using (public.is_oneview_admin()) with check (public.is_oneview_admin());

-- Public bucket: Instagram fetches the image or video from a public link
insert into storage.buckets (id, name, public) values ('social-media', 'social-media', true) on conflict (id) do update set public = true;
drop policy if exists social_media_upload on storage.objects;
create policy social_media_upload on storage.objects for insert to authenticated with check (bucket_id = 'social-media');
drop policy if exists social_media_update on storage.objects;
create policy social_media_update on storage.objects for update to authenticated using (bucket_id = 'social-media');
