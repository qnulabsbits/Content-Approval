-- Read-only: is LinkedIn connected in One View, and what has One View posted or tried to post to LinkedIn? (no tokens shown)
select jsonb_build_object(
  'connection', (select jsonb_agg(jsonb_build_object(
      'page_id', a.account_id, 'page', a.username, 'has_token', a.token is not null and a.token <> '',
      'has_refresh_token', a.refresh_token is not null and a.refresh_token <> '',
      'connected_at', a.token_set_at, 'token_expires', a.expires_at, 'refresh_expires', a.refresh_expires_at))
    from public.social_accounts a where a.channel = 'linkedin'),
  'secrets_note', 'LINKEDIN_CLIENT_ID / SECRET cannot be read from SQL',
  'recent_linkedin_log', (select jsonb_agg(x) from (
      select l.at, l.channel, l.status, l.by_email, l.permalink, left(l.message, 200) as message, l.post_id
      from public.social_post_log l where l.channel ilike 'linkedin%' or l.channel in ('li_reply','li_comment')
      order by l.at desc limit 15) x),
  'drafts_with_linkedin', (select jsonb_agg(x) from (
      select p.id, p.updated_at, p.status, left(p.title, 60) as title, p.media_type
      from public.social_posts p where (p.channels->>'linkedin')::boolean is true
      order by p.updated_at desc limit 8) x),
  'analytics_linkedin_last', (select max(metric_date) from public.analytics_daily where source = 'linkedin')
) as linkedin_status;
