-- LinkedIn connection for the Social Media module: refresh token columns. Safe to run twice.
alter table public.social_accounts add column if not exists refresh_token text;
alter table public.social_accounts add column if not exists refresh_expires_at timestamptz;
alter table public.social_accounts add column if not exists extra jsonb default '{}'::jsonb;
