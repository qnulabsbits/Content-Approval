-- Read-only: lists HR job rows that share one Webflow job (run just before hr_posts_dedupe.sql).
select webflow_item_id, string_agg(title || ' [' || coalesce(submitted_by_name, '') || ', ' || to_char(created_at, 'DD Mon HH24:MI') || ']', ' | ' order by created_at) as rows, count(*) as n
from public.hr_posts where coalesce(webflow_item_id, '') <> '' group by webflow_item_id having count(*) > 1;
