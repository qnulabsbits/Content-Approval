-- LinkedIn comments that need a person: emailed to 2-3 reviewers, each with a one-time "Review and post" link.
-- Only server functions (service role) read or write this table: no policies on purpose.
create table if not exists public.social_reply_requests (
  id bigserial primary key,
  token_hash text unique not null,          -- SHA-256 of the link's secret; the secret itself is only in the email
  channel text not null default 'linkedin',
  comment_id text not null,
  post_id text, object text, post_link text, post_text text,
  comment_text text, comment_type text, suggested text, options jsonb default '[]'::jsonb,
  recipient text not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at timestamptz, used_by text, result text
);
create index if not exists social_reply_requests_comment on public.social_reply_requests (comment_id);
alter table public.social_reply_requests enable row level security;
insert into public.social_settings (key, value) values ('reply_email_to', '') on conflict (key) do nothing;
select 'social_reply_requests ready' as result;
