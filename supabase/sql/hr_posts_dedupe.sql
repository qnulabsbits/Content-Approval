-- HR job postings: one row per Webflow job.
-- 1) Rows linked to the same Webflow item are duplicates: keep the row created in One View (else the oldest) and remove the
--    extra rows from One View only. Webflow is not touched. Applications are matched by Webflow item / title, so none are lost.
-- 2) Work Mode and Employment Type imported from Webflow as option codes are turned into their names.
-- 3) A unique index stops the same Webflow job being added twice again.
-- Safe to run twice.
with ranked as (
  select id, title, row_number() over (partition by webflow_item_id
           order by (coalesce(submitted_by_name, '') = 'Imported from Webflow'), created_at, id) as rn
  from public.hr_posts
  where coalesce(webflow_item_id, '') <> ''
), removed as (
  delete from public.hr_posts h using ranked r where h.id = r.id and r.rn > 1
  returning h.title
)
select 'removed duplicate' as what, title, count(*) from removed group by title;

update public.hr_posts set work_mode = case work_mode
    when '790e2423f9b608de39dd9e713fadc31f' then 'Onsite' when '2a32715329676fd10e5bc1ff0d72f39e' then 'Hybrid'
    when '4b10b82fd5cd649b4b3ab836784eb26b' then 'Remote' else work_mode end
  where work_mode in ('790e2423f9b608de39dd9e713fadc31f', '2a32715329676fd10e5bc1ff0d72f39e', '4b10b82fd5cd649b4b3ab836784eb26b');
update public.hr_posts set employment_type = case employment_type
    when 'b06fb6b01a9ebe4500032563b7efe2af' then 'Full-time' when 'efdeb734c8630c1fdb63f08a627e943d' then 'Part-time'
    when 'aaeeed9e897a46860e6fa6c60d3339f9' then 'Contract' when 'd813e4f44adb4a55eb1eca259480d2f4' then 'Internship' else employment_type end
  where employment_type in ('b06fb6b01a9ebe4500032563b7efe2af', 'efdeb734c8630c1fdb63f08a627e943d', 'aaeeed9e897a46860e6fa6c60d3339f9', 'd813e4f44adb4a55eb1eca259480d2f4');

create unique index if not exists hr_posts_webflow_item_uniq on public.hr_posts (webflow_item_id)
  where webflow_item_id is not null and webflow_item_id <> '';

select 'rows now' as what, count(*) as total, count(distinct webflow_item_id) as linked_jobs from public.hr_posts;
