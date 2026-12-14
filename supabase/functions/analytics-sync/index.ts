// analytics-sync: pulls GA4, Search Console, LinkedIn, YouTube and X numbers into Supabase tables.
//
// POST body: { action: "sync", source?: "all|ga4|gsc|linkedin|youtube|x", days?: 35 }
//   service role (daily cron) or a signed-in admin / cmo ("Sync now" button).
//
// Secrets (Supabase, Edge Functions, Secrets):
//   GOOGLE_SA_JSON       whole service-account key file (JSON)        -> GA4 + Search Console
//   GA4_PROPERTY_ID      numeric GA4 property id, e.g. 123456789
//   GSC_REFRESH_TOKEN, GOOGLE_OAUTH_CLIENT_ID, GOOGLE_OAUTH_CLIENT_SECRET  (optional: Search Console via your own sign-in)
//   GSC_SITE_URL         exactly as listed in Search Console, e.g. sc-domain:qnulabs.com
//   LINKEDIN_ACCESS_TOKEN, LINKEDIN_ORG_ID, (optional LINKEDIN_API_VERSION, default 202511)
//   YT_API_KEY, YT_CHANNEL_ID  (YouTube Data API key + channel id UC...: subscribers, total views, recent videos)
//   YT_REFRESH_TOKEN (optional, plus the GOOGLE_OAUTH_CLIENT_ID/SECRET above): daily views, watch time, likes, comments from YouTube Analytics
//   X_ACCESS_TOKEN, X_USER_ID

const SUPA_URL = Deno.env.get("SUPABASE_URL") || "";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });

async function rest(path, opts = {}) {
  return await fetch(`${SUPA_URL}/rest/v1/${path}`, {
    ...opts,
    headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}`, "Content-Type": "application/json", Prefer: "return=minimal", ...(opts.headers || {}) },
  });
}
async function isServiceRoleToken(token) {
  if (!token || !SUPA_URL) return false;
  try {
    const r = await fetch(`${SUPA_URL}/auth/v1/admin/users?per_page=1`, { headers: { apikey: token, Authorization: `Bearer ${token}` } });
    return r.ok;
  } catch (_) { return false; }
}
async function isAdmin(token) {
  if (!token) return false;
  try {
    const r = await fetch(`${SUPA_URL}/auth/v1/user`, { headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${token}` } });
    if (!r.ok) return false;
    const u = await r.json();
    if (!u || !u.id) return false;
    const rows = await (await rest(`user_profiles?id=eq.${encodeURIComponent(u.id)}&select=role&limit=1`, { headers: { Prefer: "return=representation" } })).json();
    const role = Array.isArray(rows) && rows[0] ? rows[0].role : "";
    return role === "admin" || role === "cmo";
  } catch (_) { return false; }
}

// ── helpers ──
const ymd = (d) => d.toISOString().slice(0, 10);
const daysAgo = (n) => new Date(Date.now() - n * 86400e3);
async function log(source, status, message) {
  await rest("analytics_sync_log", { method: "POST", body: JSON.stringify({ source, status, message: String(message || "").slice(0, 500) }) });
}
async function saveDaily(source, rows) {
  // rows: [{ metric_date, metric, value }], upsert in chunks
  for (let i = 0; i < rows.length; i += 500) {
    const chunk = rows.slice(i, i + 500).map((r) => ({ source, ...r }));
    const r = await rest("analytics_daily?on_conflict=source,metric_date,metric", {
      method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify(chunk),
    });
    if (!r.ok) throw new Error("save daily failed: " + (await r.text()).slice(0, 200));
  }
}
async function saveTop(source, kinds, rows) {
  // replace the snapshot for these kinds
  for (const k of kinds) await rest(`analytics_top?source=eq.${source}&kind=eq.${k}`, { method: "DELETE" });
  for (let i = 0; i < rows.length; i += 500) {
    const r = await rest("analytics_top", { method: "POST", body: JSON.stringify(rows.slice(i, i + 500).map((x) => ({ source, ...x }))) });
    if (!r.ok) throw new Error("save top failed: " + (await r.text()).slice(0, 200));
  }
}

// ── Google auth (service account, no libraries) ──
const b64url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const b64urlStr = (s) => b64url(new TextEncoder().encode(s));
// Search Console: prefers a one-time authorised sign-in (refresh token); falls back to the service account.
async function gscToken() {
  const rt = Deno.env.get("GSC_REFRESH_TOKEN"), cid = Deno.env.get("GOOGLE_OAUTH_CLIENT_ID"), cs = Deno.env.get("GOOGLE_OAUTH_CLIENT_SECRET");
  if (!rt || !cid || !cs) return await googleToken();
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: cid, client_secret: cs, refresh_token: rt, grant_type: "refresh_token" })
  });
  const j = await r.json();
  if (!j.access_token) throw new Error("Search Console sign-in failed: " + (j.error_description || j.error || r.status));
  return j.access_token;
}


async function googleToken() {
  const raw = Deno.env.get("GOOGLE_SA_JSON");
  if (!raw) throw new Error("NOT_CONFIGURED: GOOGLE_SA_JSON is not set");
  let sa;
  try { sa = JSON.parse(raw); } catch (_) { throw new Error("GOOGLE_SA_JSON is not valid JSON"); }
  const now = Math.floor(Date.now() / 1000);
  const head = b64urlStr(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claim = b64urlStr(JSON.stringify({
    iss: sa.client_email, sub: sa.client_email,
    scope: "https://www.googleapis.com/auth/analytics.readonly https://www.googleapis.com/auth/webmasters.readonly",
    aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3300,
  }));
  const pem = String(sa.private_key).replace(/-----[A-Z ]+-----/g, "").replace(/\s+/g, "");
  const der = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("pkcs8", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(head + "." + claim));
  const jwt = head + "." + claim + "." + b64url(sig);
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: jwt }),
  });
  const d = await r.json();
  if (!d.access_token) throw new Error("Google token failed: " + JSON.stringify(d).slice(0, 200));
  return d.access_token;
}

// ── GA4 ──
async function ga4Report(token, prop, body) {
  const r = await fetch(`https://analyticsdata.googleapis.com/v1beta/properties/${prop}:runReport`, {
    method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  const d = await r.json();
  if (!r.ok) throw new Error("GA4: " + (d.error && d.error.message || r.status));
  return d.rows || [];
}
const num = (v) => { const n = parseFloat(v); return Number.isFinite(n) ? n : 0; };
async function syncGA4(days) {
  const prop = Deno.env.get("GA4_PROPERTY_ID");
  if (!prop) throw new Error("NOT_CONFIGURED: GA4_PROPERTY_ID is not set");
  const token = await googleToken();
  const dateRanges = [{ startDate: ymd(daysAgo(days)), endDate: ymd(daysAgo(0)) }];
  const metricNames = ["sessions", "totalUsers", "newUsers", "screenPageViews", "engagedSessions", "keyEvents", "averageSessionDuration"];
  let rows;
  try {
    rows = await ga4Report(token, prop, { dateRanges, dimensions: [{ name: "date" }], metrics: metricNames.map((name) => ({ name })), limit: 1000 });
  } catch (e) {
    // older properties call key events "conversions"
    metricNames[5] = "conversions";
    rows = await ga4Report(token, prop, { dateRanges, dimensions: [{ name: "date" }], metrics: metricNames.map((name) => ({ name })), limit: 1000 });
  }
  const keys = ["sessions", "users", "new_users", "pageviews", "engaged_sessions", "key_events", "avg_session_seconds"];
  const daily = [];
  for (const r of rows) {
    const d = r.dimensionValues[0].value; const date = `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`;
    r.metricValues.forEach((m, i) => daily.push({ metric_date: date, metric: keys[i], value: num(m.value) }));
  }
  await saveDaily("ga4", daily);

  const range28 = [{ startDate: ymd(daysAgo(28)), endDate: ymd(daysAgo(0)) }];
  const top = [];
  const pull = async (kind, dim, metrics, limit) => {
    const rs = await ga4Report(token, prop, { dateRanges: range28, dimensions: [{ name: dim }], metrics: metrics.map((name) => ({ name })), orderBys: [{ metric: { metricName: metrics[0] }, desc: true }], limit });
    rs.forEach((r, i) => top.push({ kind, rank: i + 1, label: r.dimensionValues[0].value || "(not set)", v1: num(r.metricValues[0].value), v2: num((r.metricValues[1] || {}).value), v3: num((r.metricValues[2] || {}).value), period_end: ymd(daysAgo(0)) }));
  };
  await pull("page", "pagePath", ["screenPageViews", "totalUsers", "sessions"], 20);
  await pull("channel", "sessionDefaultChannelGroup", ["sessions", "totalUsers", metricNames[5]], 10);
  await pull("country", "country", ["sessions", "totalUsers"], 10);
  await pull("keyevent", "eventName", [metricNames[5]], 15).catch(() => {});
  await saveTop("ga4", ["page", "channel", "country", "keyevent"], top);
  return `GA4 ok: ${daily.length} daily values`;
}

// ── Search Console ──
async function gscQuery(token, site, body) {
  const r = await fetch(`https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(site)}/searchAnalytics/query`, {
    method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  const d = await r.json();
  if (!r.ok) throw new Error("Search Console: " + (d.error && d.error.message || r.status));
  return d.rows || [];
}
async function syncGSC(days) {
  const site = Deno.env.get("GSC_SITE_URL");
  if (!site) throw new Error("NOT_CONFIGURED: GSC_SITE_URL is not set");
  const token = await gscToken();
  const end = ymd(daysAgo(2)); // Search Console data runs about 2 days behind
  const start = ymd(daysAgo(days));
  const rows = await gscQuery(token, site, { startDate: start, endDate: end, dimensions: ["date"], rowLimit: 1000 });
  const daily = [];
  rows.forEach((r) => {
    const date = r.keys[0];
    daily.push({ metric_date: date, metric: "clicks", value: r.clicks }, { metric_date: date, metric: "impressions", value: r.impressions },
      { metric_date: date, metric: "ctr", value: r.ctr }, { metric_date: date, metric: "position", value: r.position });
  });
  await saveDaily("gsc", daily);
  const s28 = ymd(daysAgo(30)), top = [];
  const pull = async (kind, dim, limit) => {
    const rs = await gscQuery(token, site, { startDate: s28, endDate: end, dimensions: [dim], rowLimit: limit });
    rs.forEach((r, i) => top.push({ kind, rank: i + 1, label: r.keys[0], v1: r.clicks, v2: r.impressions, v3: r.ctr, v4: r.position, period_end: end }));
  };
  await pull("query", "query", 25); await pull("page", "page", 25); await pull("country", "country", 10); await pull("device", "device", 5);
  await saveTop("gsc", ["query", "page", "country", "device"], top);
  return `Search Console ok: ${rows.length} days`;
}

// ── LinkedIn (needs an approved Community Management API app) ──
async function syncLinkedIn(days) {
  const token = Deno.env.get("LINKEDIN_ACCESS_TOKEN"), org = Deno.env.get("LINKEDIN_ORG_ID");
  if (!token || !org) throw new Error("NOT_CONFIGURED: LINKEDIN_ACCESS_TOKEN / LINKEDIN_ORG_ID not set");
  const ver = Deno.env.get("LINKEDIN_API_VERSION") || "202511";
  const H = { Authorization: `Bearer ${token}`, "LinkedIn-Version": ver, "X-Restli-Protocol-Version": "2.0.0" };
  const urn = `urn:li:organization:${org}`;
  const start = daysAgo(days).getTime(), end = Date.now();
  const url = `https://api.linkedin.com/rest/organizationalEntityShareStatistics?q=organizationalEntity&organizationalEntity=${encodeURIComponent(urn)}` +
    `&timeIntervals=(timeGranularityType:DAY,timeRange:(start:${start},end:${end}))`;
  const r = await fetch(url, { headers: H });
  const d = await r.json();
  if (!r.ok) throw new Error("LinkedIn: " + (d.message || r.status));
  const daily = [];
  (d.elements || []).forEach((e) => {
    const date = ymd(new Date(e.timeRange.start)); const s = e.totalShareStatistics || {};
    daily.push({ metric_date: date, metric: "impressions", value: num(s.impressionCount) }, { metric_date: date, metric: "clicks", value: num(s.clickCount) },
      { metric_date: date, metric: "reactions", value: num(s.likeCount) }, { metric_date: date, metric: "comments", value: num(s.commentCount) },
      { metric_date: date, metric: "shares", value: num(s.shareCount) });
  });
  await saveDaily("linkedin", daily);
  // follower total (best effort)
  try {
    const f = await fetch(`https://api.linkedin.com/rest/networkSizes/${encodeURIComponent(urn)}?edgeType=COMPANY_FOLLOWED_BY_MEMBER`, { headers: H });
    const fd = await f.json();
    if (f.ok && fd.firstDegreeSize != null) await saveDaily("linkedin", [{ metric_date: ymd(new Date()), metric: "followers", value: num(fd.firstDegreeSize) }]);
  } catch (_) { /* optional */ }
  return `LinkedIn ok: ${(d.elements || []).length} days`;
}

// ── YouTube ──
// Part 1 (API key, public data): subscribers, total views, video count and the latest videos.
// Part 2 (optional, needs YT_REFRESH_TOKEN from an account that manages the channel): daily views, watch time, likes, comments, new subscribers.
async function syncYouTube(days) {
  const key = Deno.env.get("YT_API_KEY"), ch = Deno.env.get("YT_CHANNEL_ID");
  if (!key || !ch) throw new Error("NOT_CONFIGURED: YT_API_KEY / YT_CHANNEL_ID not set");
  const cr = await fetch(`https://www.googleapis.com/youtube/v3/channels?part=statistics,contentDetails&id=${encodeURIComponent(ch)}&key=${encodeURIComponent(key)}`);
  const c = await cr.json();
  if (!cr.ok) throw new Error("YouTube: " + ((c.error && c.error.message) || cr.status));
  if (!c.items || !c.items.length) throw new Error("YouTube: channel id not found");
  const st = c.items[0].statistics || {}, today = ymd(new Date());
  const daily = [{ metric_date: today, metric: "views_total", value: num(st.viewCount) }, { metric_date: today, metric: "videos", value: num(st.videoCount) }];
  if (!st.hiddenSubscriberCount) daily.push({ metric_date: today, metric: "subscribers", value: num(st.subscriberCount) });
  // latest uploads
  const up = c.items[0].contentDetails && c.items[0].contentDetails.relatedPlaylists && c.items[0].contentDetails.relatedPlaylists.uploads;
  let top = [], vids = 0;
  if (up) {
    const pr = await fetch(`https://www.googleapis.com/youtube/v3/playlistItems?part=contentDetails&maxResults=50&playlistId=${up}&key=${encodeURIComponent(key)}`);
    const pd = await pr.json();
    const ids = (pd.items || []).map((i) => i.contentDetails.videoId).filter(Boolean);
    vids = ids.length;
    if (ids.length) {
      const vr = await fetch(`https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics&id=${ids.join(",")}&key=${encodeURIComponent(key)}`);
      const vd = await vr.json();
      top = (vd.items || []).map((v) => ({ v, views: num((v.statistics || {}).viewCount) })).sort((a, b) => b.views - a.views).slice(0, 10)
        .map((x, i) => ({ kind: "video", rank: i + 1, label: String(x.v.snippet.title || "").slice(0, 140), v1: x.views, v2: num(x.v.statistics.likeCount), v3: num(x.v.statistics.commentCount), v4: 0, url: `https://youtu.be/${x.v.id}`, period_end: today }));
    }
  }
  let note = "";
  // optional daily analytics
  const rt = Deno.env.get("YT_REFRESH_TOKEN"), cid = Deno.env.get("GOOGLE_OAUTH_CLIENT_ID"), cs = Deno.env.get("GOOGLE_OAUTH_CLIENT_SECRET");
  if (rt && cid && cs) {
    try {
      const tr = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ client_id: cid, client_secret: cs, refresh_token: rt, grant_type: "refresh_token" }) });
      const tj = await tr.json();
      if (!tj.access_token) throw new Error(tj.error_description || tj.error || tr.status);
      const q = new URLSearchParams({ ids: `channel==${ch}`, startDate: ymd(daysAgo(days)), endDate: ymd(new Date()), dimensions: "day", sort: "day",
        metrics: "views,estimatedMinutesWatched,likes,comments,subscribersGained" });
      const ar = await fetch(`https://youtubeanalytics.googleapis.com/v2/reports?${q}`, { headers: { Authorization: `Bearer ${tj.access_token}` } });
      const ad = await ar.json();
      if (!ar.ok) throw new Error((ad.error && ad.error.message) || ar.status);
      const names = ["views", "watch_minutes", "likes", "comments", "subs_gained"];
      (ad.rows || []).forEach((r) => names.forEach((m, i) => daily.push({ metric_date: r[0], metric: m, value: num(r[i + 1]) })));
      note = `, ${(ad.rows || []).length} days of analytics`;
    } catch (e) { note = ", daily analytics skipped (" + String(e.message || e).slice(0, 120) + ")"; }
  } else note = ", daily analytics not set up (needs YT_REFRESH_TOKEN)";
  await saveDaily("youtube", daily);
  await saveTop("youtube", ["video"], top);
  return `YouTube ok: ${vids} recent videos${note}`;
}

// ── X (needs a user-context token on a paid plan) ──
async function syncX(days) {
  const token = Deno.env.get("X_ACCESS_TOKEN"), uid = Deno.env.get("X_USER_ID");
  if (!token || !uid) throw new Error("NOT_CONFIGURED: X_ACCESS_TOKEN / X_USER_ID not set");
  const H = { Authorization: `Bearer ${token}` };
  const startTime = daysAgo(days).toISOString();
  let tweets = [], next = "";
  for (let i = 0; i < 5; i++) {
    const r = await fetch(`https://api.x.com/2/users/${uid}/tweets?max_results=100&tweet.fields=created_at,public_metrics&exclude=retweets&start_time=${encodeURIComponent(startTime)}${next ? "&pagination_token=" + next : ""}`, { headers: H });
    const d = await r.json();
    if (!r.ok) throw new Error("X: " + (d.detail || d.title || r.status));
    tweets = tweets.concat(d.data || []);
    next = d.meta && d.meta.next_token; if (!next) break;
  }
  const by = {};
  tweets.forEach((t) => {
    const date = t.created_at.slice(0, 10), m = t.public_metrics || {}; const o = (by[date] = by[date] || { posts: 0, impressions: 0, likes: 0, replies: 0, reposts: 0 });
    o.posts += 1; o.impressions += num(m.impression_count); o.likes += num(m.like_count); o.replies += num(m.reply_count); o.reposts += num(m.retweet_count) + num(m.quote_count);
  });
  const daily = [];
  Object.entries(by).forEach(([date, o]) => Object.entries(o).forEach(([metric, value]) => daily.push({ metric_date: date, metric, value })));
  try {
    const u = await fetch(`https://api.x.com/2/users/${uid}?user.fields=public_metrics`, { headers: H });
    const ud = await u.json();
    if (u.ok && ud.data) daily.push({ metric_date: ymd(new Date()), metric: "followers", value: num(ud.data.public_metrics.followers_count) });
  } catch (_) { /* optional */ }
  await saveDaily("x", daily);
  const top = tweets.map((t) => ({ t, imp: num((t.public_metrics || {}).impression_count) })).sort((a, b) => b.imp - a.imp).slice(0, 10)
    .map((x, i) => ({ kind: "post", rank: i + 1, label: x.t.text.slice(0, 140), v1: x.imp, v2: num(x.t.public_metrics.like_count), v3: num(x.t.public_metrics.reply_count), v4: num(x.t.public_metrics.retweet_count), url: `https://x.com/i/status/${x.t.id}`, period_end: ymd(new Date()) }));
  await saveTop("x", ["post"], top);
  return `X ok: ${tweets.length} posts`;
}

const SOURCES = { ga4: syncGA4, gsc: syncGSC, linkedin: syncLinkedIn, youtube: syncYouTube, x: syncX };
async function runSources(list, days) {
  const out = {};
  for (const s of list) {
    try { const msg = await SOURCES[s](days); await log(s, "ok", msg); out[s] = { status: "ok", message: msg }; }
    catch (e) {
      const m = String(e.message || e); const nc = m.startsWith("NOT_CONFIGURED");
      await log(s, nc ? "not_configured" : "error", m.replace("NOT_CONFIGURED: ", ""));
      out[s] = { status: nc ? "not_configured" : "error", message: m.replace("NOT_CONFIGURED: ", "") };
    }
  }
  return out;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  const service = !!token && ((SERVICE_KEY && token === SERVICE_KEY) || (await isServiceRoleToken(token)));
  if (!service && !(await isAdmin(token))) return json({ error: "Unauthorized" }, 401);
  let body = {};
  try { body = await req.json(); } catch (_) { /* empty */ }
  if (String(body.action || "") !== "sync") return json({ error: "Unknown action" }, 400);
  const src = String(body.source || "all");
  const list = src === "all" ? Object.keys(SOURCES) : SOURCES[src] ? [src] : [];
  if (!list.length) return json({ error: "Unknown source" }, 400);
  const days = Math.min(Math.max(parseInt(body.days, 10) || 35, 7), 120);
  return json({ ok: true, results: await runSources(list, days) });
});
