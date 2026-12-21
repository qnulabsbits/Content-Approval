-- Email (Brevo) → CRM leads: remembers, per lead email and date window, which campaign emails the person got, opened or clicked
-- before becoming a lead. The past does not change, so later checks only ask Brevo about new leads. Server-only (no client access).
create table if not exists public.brevo_contact_stats_cache (
  k text primary key,              -- email|from|to
  result jsonb not null,
  checked_at timestamptz not null default now()
);
alter table public.brevo_contact_stats_cache enable row level security;
