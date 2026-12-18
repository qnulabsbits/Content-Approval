-- Social Media comments: which comments were replied to, hidden or marked done from One View, plus reply guidelines for suggestions.
-- Safe to run twice. Written only by the social-publish function (service role); Admin / CMO can read.
create table if not exists public.social_comment_state (
  comment_id text primary key,
  channel text,                    -- instagram | linkedin
  post_ref text default '',
  status text default '',          -- replied | done | hidden | '' (needs reply)
  reply_text text default '',
  comment_text text default '',
  by_email text default '',
  at timestamptz not null default now()
);
alter table public.social_comment_state enable row level security;
drop policy if exists social_comment_state_read on public.social_comment_state;
create policy social_comment_state_read on public.social_comment_state for select to authenticated using (public.is_oneview_admin());
insert into public.social_settings (key, value) values ('reply_guidelines', '') on conflict (key) do nothing;
