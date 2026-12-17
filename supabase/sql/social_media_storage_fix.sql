-- Uploads use "upsert", which Supabase Storage allows only with SELECT + INSERT + UPDATE rights. Add the missing SELECT. Safe to run twice.
drop policy if exists social_media_read on storage.objects;
create policy social_media_read on storage.objects for select to authenticated using (bucket_id = 'social-media');
drop policy if exists social_media_upload on storage.objects;
create policy social_media_upload on storage.objects for insert to authenticated with check (bucket_id = 'social-media');
drop policy if exists social_media_update on storage.objects;
create policy social_media_update on storage.objects for update to authenticated using (bucket_id = 'social-media') with check (bucket_id = 'social-media');
