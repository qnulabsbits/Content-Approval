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
Channel stats and the latest videos only need an API key. Daily views and watch time need one extra approval from a person who manages the channel.
1. Same Google Cloud project: enable **YouTube Data API v3**, then Credentials, Create credentials, API key. Restrict the key to that API.
2. Channel id: YouTube Studio, Settings, Channel, Advanced settings (starts with `UC`).
3. Secrets: `YT_API_KEY`, `YT_CHANNEL_ID`.
4. Optional, for daily analytics: enable **YouTube Analytics API**, create an OAuth client (Web), and get a refresh token for the manager account with the scope `https://www.googleapis.com/auth/yt-analytics.readonly` (Google OAuth Playground works). Secrets: `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, `YT_REFRESH_TOKEN`.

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
