-- SEO & AI search (Analytics → SEO & AI search): saved monthly reports, website check results, and a public bucket
-- for report screenshots (AI answer screenshots and similar). Safe to run twice.

create table if not exists public.seo_reports (
  id uuid primary key default gen_random_uuid(),
  title text not null default 'SEO & AI search report',
  period_from date not null,
  period_to date not null,
  data jsonb not null default '{}'::jsonb,      -- numbers saved when the report was built (Search Console, GA4, site check)
  extras jsonb not null default '{}'::jsonb,    -- highlights, screenshots, AI mentions, cited pages, work done, next steps, sections
  created_by uuid default auth.uid(),
  created_by_email text default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists seo_reports_period_idx on public.seo_reports (period_to desc);
alter table public.seo_reports enable row level security;
drop policy if exists seo_reports_read on public.seo_reports;
create policy seo_reports_read on public.seo_reports for select to authenticated using (true);
drop policy if exists seo_reports_insert on public.seo_reports;
create policy seo_reports_insert on public.seo_reports for insert to authenticated with check (true);
drop policy if exists seo_reports_update on public.seo_reports;
create policy seo_reports_update on public.seo_reports for update to authenticated using (true) with check (true);
drop policy if exists seo_reports_delete on public.seo_reports;
create policy seo_reports_delete on public.seo_reports for delete to authenticated using (created_by = auth.uid() or public.is_oneview_admin());

-- Website checks, written by the analytics-sync function (service role)
create table if not exists public.seo_audits (
  id bigserial primary key,
  run_at timestamptz not null default now(),
  site text default '',
  score int,
  data jsonb not null default '{}'::jsonb,
  run_by uuid
);
create index if not exists seo_audits_run_idx on public.seo_audits (run_at desc);
alter table public.seo_audits enable row level security;
drop policy if exists seo_audits_read on public.seo_audits;
create policy seo_audits_read on public.seo_audits for select to authenticated using (true);

-- Screenshots for reports (public links so the report and its PDF can show them)
insert into storage.buckets (id, name, public) values ('seo-reports', 'seo-reports', true) on conflict (id) do update set public = true;
drop policy if exists seo_reports_files_read on storage.objects;
create policy seo_reports_files_read on storage.objects for select to authenticated using (bucket_id = 'seo-reports');
drop policy if exists seo_reports_files_upload on storage.objects;
create policy seo_reports_files_upload on storage.objects for insert to authenticated with check (bucket_id = 'seo-reports');
drop policy if exists seo_reports_files_update on storage.objects;
create policy seo_reports_files_update on storage.objects for update to authenticated using (bucket_id = 'seo-reports') with check (bucket_id = 'seo-reports');
drop policy if exists seo_reports_files_delete on storage.objects;
create policy seo_reports_files_delete on storage.objects for delete to authenticated using (bucket_id = 'seo-reports');
