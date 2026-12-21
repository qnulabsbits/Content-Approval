# One View Analytics: connecting each source

Put every secret in Supabase: Project, Edge Functions, Secrets. Never paste keys in chat or commit them.
After adding secrets, open One View, Analytics, pick the tab and press **Sync now** (Admin / CMO). The tab shows the exact error if something is missing.

## 1. Website (GA4) and Search Console: one Google service account
1. Google Cloud Console: create a project (or use one), then enable **Google Analytics Data API** and **Google Search Console API**.
2. IAM and Admin, Service accounts: create one (for example `oneview-analytics`), then Keys, Add key, JSON. Download the file.
3. GA4: Admin, Property access management, add the service account's email as **Viewer**. Note the numeric **Property ID** (Admin, Property details).
4. Search Console: Settings, Users and permissions, add the same email as a user (Restricted is enough) on the qnulabs.com property.
5. Secrets: `GOOGLE_SA_JSON` (the whole JSON file contents), `GA4_PROPERTY_ID` (digits only), `GSC_SITE_URL` (exactly as shown in Search Console, for example `sc-domain:qnulabs.com`).

## 2. YouTube
Free. Subscribers, total views, video count and the latest videos need only an API key; One View works out daily new views and subscribers from the change in totals between daily syncs.
1. Google Cloud project qnu-labs-1732255683345: APIs & Services → Library → enable **YouTube Data API v3**. Then Credentials → Create credentials → API key → Edit → API restrictions → YouTube Data API v3 → Save.
2. Secrets in Supabase (Edge Functions → Secrets): `YT_API_KEY` = the key, `YT_CHANNEL_ID` = the channel link, @handle or UC… id.
3. Past months, watch time, traffic sources and countries: **Connect YouTube** in Analytics → YouTube (Admin / CMO). One-time setup first:
   - OAuth client "OneView analytics" → Authorized redirect URIs → add `https://oneview.qnulabs.in/youtube-callback.html`.
   - Secrets `GOOGLE_OAUTH_CLIENT_ID` and `GOOGLE_OAUTH_CLIENT_SECRET` from that client.
   - OAuth consent screen → Audience: Publish app (In production), otherwise Google ends the sign-in after 7 days.
   - The person who presses Connect YouTube signs in with the account that owns or manages the QNu Labs channel and picks that channel when Google asks.

## 3. Instagram
Nothing extra: once Instagram is connected under Social Media → Connections, Sync now also reads followers, posts, likes and comments.
Reach needs the extra permission instagram_manage_insights on the system-user token (Business Settings → System users → Generate new token).

## 4. Brevo (email campaigns)
Brevo → Settings (top right) → SMTP & API → API keys → Generate a new API key. Save it as the Supabase secret `BREVO_API_KEY`.
Sync reads sent campaigns (sent, delivered, opens, clicks, unsubscribes, bounces) and the contact count.

## 5. LinkedIn (company page)
1. LinkedIn Developers: create an app linked to the QNu Labs page and request the **Community Management API** (page statistics). LinkedIn must approve this, which can take days or weeks.
2. After approval, create an access token with `r_organization_social` and `rw_organization_admin` for a page admin. LinkedIn tokens expire (about 60 days), so renewal is a recurring job.
3. Once approved, connect it under Social Media → Connections: Analytics uses the same connection (no extra secrets).

## 6. X
1. developer.x.com: create a project and app. Reading posts needs a paid plan or credits.
2. Authorize the account with OAuth 2.0 (scopes `tweet.read users.read offline.access`) and get the user access token.
3. Secrets: `X_ACCESS_TOKEN`, `X_USER_ID`.

The daily sync runs at 06:30 IST (`analytics_cron.sql`). Numbers are read-only copies in One View; nothing is written back to any platform.

## 7. SEO & AI search (Analytics → SEO & AI search)
Uses the same Google secrets as GA4 and Search Console; nothing new is required.
- **AI search**: Google AI Overviews / AI Mode impressions, clicks, countries and pages (Search Console API `scope: generativeAi`, data from 18 May 2026) and GA4 visits from AI assistants (ChatGPT, Gemini, Perplexity, Claude, Copilot…).
- **Google search**: clicks, impressions, CTR, position, brand vs non-brand, ranking spread, search terms that improved / declined / are new, pages, countries, devices.
- **Website check**: reads qnulabs.com (robots.txt, sitemap, llms.txt, AI crawler access, titles, descriptions, H1, canonical, schema, alt text, content) and mobile speed from PageSpeed Insights. Optional secret `PSI_API_KEY` (a free Google API key with "PageSpeed Insights API" enabled) makes the speed part reliable. Optional `SEO_SITE_URL` (default https://www.qnulabs.com).
- **Reports**: monthly slide reports saved in `seo_reports`; screenshots go to the public `seo-reports` bucket. Open a report and press "Save as PDF / Print" (Chrome: Destination → Save as PDF, Background graphics on).
- **AI mentions**: monthly check of what ChatGPT, Google AI Overview, Google AI Mode and Gemini answer to buyer questions in chosen countries (mentions of QNu Labs, qnulabs.com pages cited, competitors named). Needs the secret `BRIGHTDATA_API_KEY` (free Bright Data account: 5,000 answers a month). Runs on the 1st of each month (job `oneview-ai-visibility`, every 30 minutes, also collects answers) or with "Run check now" (Admin / CMO). Tables: `ai_vis_settings`, `ai_vis_runs`, `ai_vis_results`.
