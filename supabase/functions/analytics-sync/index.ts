// analytics-sync: pulls GA4, Search Console, LinkedIn, YouTube and X numbers into Supabase tables.
//
// POST body: { action: "sync", source?: "all|ga4|gsc|linkedin|instagram|youtube|x|brevo", days?: 35 }
//   service role (daily cron) or a signed-in admin / cmo ("Sync now" button).
//
// Secrets (Supabase, Edge Functions, Secrets):
//   GOOGLE_SA_JSON       whole service-account key file (JSON)        -> GA4 + Search Console
//   GA4_PROPERTY_ID      numeric GA4 property id, e.g. 123456789
//   GSC_REFRESH_TOKEN, GOOGLE_OAUTH_CLIENT_ID, GOOGLE_OAUTH_CLIENT_SECRET  (optional: Search Console via your own sign-in)
//   GSC_SITE_URL         exactly as listed in Search Console, e.g. sc-domain:qnulabs.com
//   LINKEDIN_ACCESS_TOKEN, LINKEDIN_ORG_ID, (optional LINKEDIN_API_VERSION, default 202610)
//   YT_API_KEY, YT_CHANNEL_ID  (YouTube Data API key + channel id UC...: subscribers, total views, recent videos)
//   YT_REFRESH_TOKEN (optional, plus the GOOGLE_OAUTH_CLIENT_ID/SECRET above): daily views, watch time, likes, comments from YouTube Analytics
//   X_ACCESS_TOKEN, X_USER_ID
//   PSI_API_KEY (optional): Google PageSpeed Insights key for the speed part of the SEO site check (works without, with a lower daily quota)
//   SEO_SITE_URL (optional): website for the SEO site check, default https://www.qnulabs.com
//
// Also: { action: "seo_report", from, to }  and  { action: "seo_audit", max? }  for any signed-in user (SEO & AI search tab).

import { seoReport, seoAudit } from "./seo.ts";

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

// Any signed-in One View user (for read-only live reports)
async function isUser(token) {
  if (!token) return false;
  try { const r = await fetch(`${SUPA_URL}/auth/v1/user`, { headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${token}` } }); if (!r.ok) return false; const u = await r.json(); return !!(u && u.id); } catch (_) { return false; }
}

async function userId(token) {
  if (!token) return "";
  try { const r = await fetch(`${SUPA_URL}/auth/v1/user`, { headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${token}` } }); if (!r.ok) return ""; const u = await r.json(); return (u && u.id) || ""; } catch (_) { return ""; }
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

// ── Live reports for any date range (Analytics page date filter) ──
const okDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ""));
function prevRange(from, to) {
  const f = new Date(from + "T00:00:00Z"), t = new Date(to + "T00:00:00Z"), n = Math.round((t.getTime() - f.getTime()) / 86400e3) + 1;
  return { pfrom: ymd(new Date(f.getTime() - n * 86400e3)), pto: ymd(new Date(f.getTime() - 86400e3)), n };
}
async function reportGA4(from, to) {
  const prop = Deno.env.get("GA4_PROPERTY_ID"); if (!prop) throw new Error("NOT_CONFIGURED: GA4_PROPERTY_ID is not set");
  const token = await googleToken(), { pfrom } = prevRange(from, to);
  let ke = "keyEvents";
  const names = ["sessions", "totalUsers", "newUsers", "screenPageViews", "engagedSessions", ke, "averageSessionDuration"];
  const run = (body) => ga4Report(token, prop, body);
  let rows;
  try { rows = await run({ dateRanges: [{ startDate: pfrom, endDate: to }], dimensions: [{ name: "date" }], metrics: names.map((name) => ({ name })), limit: 2000 }); }
  catch (_) { ke = "conversions"; names[5] = ke; rows = await run({ dateRanges: [{ startDate: pfrom, endDate: to }], dimensions: [{ name: "date" }], metrics: names.map((name) => ({ name })), limit: 2000 }); }
  const keys = ["sessions", "users", "new_users", "pageviews", "engaged_sessions", "key_events", "avg_session_seconds"], daily = [];
  rows.forEach((r) => { const d = r.dimensionValues[0].value, date = `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`; r.metricValues.forEach((m, i) => daily.push({ metric_date: date, metric: keys[i], value: num(m.value) })); });
  // period totals exactly as GA4 shows them (users are not additive day by day)
  const { pto } = prevRange(from, to), totals = { cur: {}, prv: {} };
  const tr = await run({ dateRanges: [{ startDate: from, endDate: to, name: "cur" }, { startDate: pfrom, endDate: pto, name: "prv" }], metrics: names.map((name) => ({ name })) });
  tr.forEach((r) => { const k = r.dimensionValues && r.dimensionValues[0] ? r.dimensionValues[0].value : "cur"; if (totals[k]) r.metricValues.forEach((m, i) => totals[k][keys[i]] = num(m.value)); });
  const range = [{ startDate: from, endDate: to }], tops = [];
  const pull = async (kind, dims, metrics, limit, fmtLabel) => {
    const rs = await run({ dateRanges: range, dimensions: dims.map((name) => ({ name })), metrics: metrics.map((name) => ({ name })), orderBys: [{ metric: { metricName: metrics[0] }, desc: true }], limit });
    rs.forEach((r, i) => { const lab = r.dimensionValues.map((x) => x.value || "(not set)").join(" / ");
      tops.push({ kind, rank: i + 1, label: fmtLabel ? fmtLabel(lab) : lab, url: kind === "page" ? "https://www.qnulabs.com" + r.dimensionValues[0].value : "",
        v1: num(r.metricValues[0].value), v2: num((r.metricValues[1] || {}).value), v3: num((r.metricValues[2] || {}).value), v4: num((r.metricValues[3] || {}).value) }); });
  };
  await Promise.all([
    pull("sourcemedium", ["sessionSourceMedium"], ["sessions", "engagedSessions", "engagementRate", ke], 50),
    pull("campaign", ["sessionCampaignName"], ["sessions", "engagedSessions", "engagementRate", ke], 50),
    pull("channel", ["sessionDefaultChannelGroup"], ["sessions", "totalUsers", ke], 15),
    pull("page", ["pagePath"], ["screenPageViews", "totalUsers", "sessions"], 50),
    pull("country", ["country"], ["sessions", "totalUsers"], 20),
    pull("keyevent", ["eventName"], [ke], 20).catch(() => {}),
  ]);
  return { daily, tops, totals };
}
async function realtimeGA4() {
  const prop = Deno.env.get("GA4_PROPERTY_ID"); if (!prop) throw new Error("NOT_CONFIGURED: GA4_PROPERTY_ID is not set");
  const token = await googleToken();
  const rt = async (body) => {
    const r = await fetch(`https://analyticsdata.googleapis.com/v1beta/properties/${prop}:runRealtimeReport`, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const d = await r.json(); if (!r.ok) throw new Error("GA4 real time: " + ((d.error && d.error.message) || r.status)); return d;
  };
  const [tot, pages, countries, devices, mins] = await Promise.all([
    rt({ metrics: [{ name: "activeUsers" }] }),
    rt({ dimensions: [{ name: "unifiedScreenName" }], metrics: [{ name: "activeUsers" }], limit: 10 }),
    rt({ dimensions: [{ name: "country" }], metrics: [{ name: "activeUsers" }], limit: 10 }),
    rt({ dimensions: [{ name: "deviceCategory" }], metrics: [{ name: "activeUsers" }], limit: 5 }),
    rt({ dimensions: [{ name: "minutesAgo" }], metrics: [{ name: "activeUsers" }], limit: 30 }),
  ]);
  const list = (d) => (d.rows || []).map((r) => ({ label: r.dimensionValues[0].value || "(not set)", v: num(r.metricValues[0].value) }));
  return { active: num((((tot.rows || [])[0] || {}).metricValues || [{}])[0].value), pages: list(pages), countries: list(countries), devices: list(devices),
    minutes: list(mins).map((x) => ({ m: parseInt(x.label, 10), v: x.v })), at: new Date().toISOString() };
}
async function reportGSC(from, to, pageFilter) {
  const site = Deno.env.get("GSC_SITE_URL"); if (!site) throw new Error("NOT_CONFIGURED: GSC_SITE_URL is not set");
  const token = await gscToken(), { pfrom } = prevRange(from, to);
  const filt = pageFilter ? { dimensionFilterGroups: [{ filters: [{ dimension: "page", operator: "contains", expression: pageFilter }] }] } : {};
  const rows = await gscQuery(token, site, { startDate: pfrom, endDate: to, dimensions: ["date"], rowLimit: 1000, ...filt });
  const daily = [];
  rows.forEach((r) => daily.push({ metric_date: r.keys[0], metric: "clicks", value: r.clicks }, { metric_date: r.keys[0], metric: "impressions", value: r.impressions },
    { metric_date: r.keys[0], metric: "ctr", value: r.ctr }, { metric_date: r.keys[0], metric: "position", value: r.position }));
  const { pto } = prevRange(from, to), totals = { cur: {}, prv: {} };
  const tot = async (k, a, b) => { const r = (await gscQuery(token, site, { startDate: a, endDate: b, ...filt }))[0]; if (r) totals[k] = { clicks: r.clicks, impressions: r.impressions, ctr: r.ctr, position: r.position }; };
  const tops = [];
  const pull = async (kind, dim, limit) => {
    const rs = await gscQuery(token, site, { startDate: from, endDate: to, dimensions: [dim], rowLimit: limit, ...filt });
    rs.forEach((r, i) => tops.push({ kind, rank: i + 1, label: r.keys[0], url: kind === "page" ? r.keys[0] : "", v1: r.clicks, v2: r.impressions, v3: r.ctr, v4: r.position }));
  };
  await Promise.all([pull("query", "query", 100), pull("page", "page", 100), pull("country", "country", 20), pull("device", "device", 5), tot("cur", from, to), tot("prv", pfrom, pto)]);
  return { daily, tops, totals };
}

// ── LinkedIn (needs an approved Community Management API app) ──
async function syncLinkedIn(days) {
  let token = Deno.env.get("LINKEDIN_ACCESS_TOKEN"), org = Deno.env.get("LINKEDIN_ORG_ID");
  if (!token || !org) {   // use the company-page connection made in Social Media → Connections
    const a = await socialAccount("linkedin");
    if (a && a.token) { token = a.token; org = a.account_id; }
  }
  if (!token || !org) throw new Error("NOT_CONFIGURED: connect LinkedIn under Social Media → Connections (waiting for LinkedIn's approval)");
  const ver = Deno.env.get("LINKEDIN_API_VERSION") || Deno.env.get("LINKEDIN_VERSION") || "202610";   // same version as Social Media; LinkedIn retires each version after about a year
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

// Connections saved by the Social Media module (public.social_accounts; only the server can read them)
async function socialAccount(channel) {
  const r = await rest(`social_accounts?channel=eq.${channel}&select=*`);
  const rows = r.ok ? await r.json() : [];
  return Array.isArray(rows) && rows[0] ? rows[0] : null;
}

// ── Instagram (uses the connection from Social Media → Connections) ──
// Instagram-login tokens last 60 days: refresh them during the daily sync so they never lapse
async function refreshIgTokens() {
  for (const ch of ["instagram", "instagram_dm"]) {
    const a = await socialAccount(ch);
    if (!a || !a.token || String(a.account_id || "").startsWith("fb|")) continue;
    if (Date.now() - new Date(a.token_set_at || 0).getTime() < 20 * 86400e3) continue;
    try {
      const d = await (await fetch(`https://graph.instagram.com/refresh_access_token?grant_type=ig_refresh_token&access_token=${encodeURIComponent(a.token)}`)).json();
      if (d.access_token) await rest("social_accounts", { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify([{ channel: ch, account_id: a.account_id, username: a.username,
        token: d.access_token, token_set_at: new Date().toISOString(), expires_at: new Date(Date.now() + (Number(d.expires_in) || 5184000) * 1000).toISOString() }]) });
    } catch (_) { /* try again tomorrow */ }
  }
}
async function syncInstagram(days) {
  await refreshIgTokens();
  const a = await socialAccount("instagram");
  if (!a || !a.token) throw new Error("NOT_CONFIGURED: connect Instagram under Social Media → Connections");
  const fb = String(a.account_id || "").startsWith("fb|"), id = String(a.account_id).replace(/^fb\|/, "");
  const base = fb ? "https://graph.facebook.com/v23.0" : "https://graph.instagram.com/v23.0";
  const get = async (path) => {
    const r = await fetch(`${base}/${path}${path.includes("?") ? "&" : "?"}access_token=${encodeURIComponent(a.token)}`);
    const d = await r.json(); if (!r.ok || d.error) throw new Error("Instagram: " + ((d.error && d.error.message) || r.status)); return d;
  };
  const today = ymd(new Date());
  const me = await get(`${id}?fields=username,followers_count,follows_count,media_count`);
  const daily = [{ metric_date: today, metric: "followers", value: num(me.followers_count) }, { metric_date: today, metric: "posts_total", value: num(me.media_count) }];
  // posts in the window: likes and comments counted on the day each post was published
  const since = daysAgo(days).getTime(), media = [];
  let url = `${id}/media?fields=id,caption,media_type,timestamp,like_count,comments_count,permalink&limit=50`;
  for (let page = 0; page < 6 && url; page++) {
    const d = await get(url);
    (d.data || []).forEach((m) => media.push(m));
    const last = (d.data || []).slice(-1)[0];
    url = d.paging && d.paging.next && last && new Date(last.timestamp).getTime() > since ? d.paging.next.replace(/^https:\/\/graph\.[a-z]+\.com\/v[\d.]+\//, "").replace(/[&?]access_token=[^&]+/, "") : "";
  }
  const byDay = {};
  media.filter((m) => new Date(m.timestamp).getTime() >= since).forEach((m) => {
    const dte = ymd(new Date(m.timestamp)), x = byDay[dte] = byDay[dte] || { posts: 0, likes: 0, comments: 0 };
    x.posts++; x.likes += num(m.like_count); x.comments += num(m.comments_count);
  });
  Object.entries(byDay).forEach(([dte, x]) => ["posts", "likes", "comments"].forEach((k) => daily.push({ metric_date: dte, metric: k, value: x[k] })));
  // reach and views need the insights permission: added when the token has it
  let note = "";
  try {
    const until = Math.floor(Date.now() / 1000), from = Math.max(until - Math.min(days, 30) * 86400, until - 30 * 86400);
    const ins = await get(`${id}/insights?metric=reach&period=day&since=${from}&until=${until}`);
    ((ins.data || [])[0] || { values: [] }).values.forEach((v) => daily.push({ metric_date: ymd(new Date(v.end_time)), metric: "reach", value: num(v.value) }));
  } catch (_) { note = " (reach needs the instagram_manage_insights permission)"; }
  await saveDaily("instagram", daily);
  const top = media.slice().sort((x, y) => (num(y.like_count) + num(y.comments_count)) - (num(x.like_count) + num(x.comments_count))).slice(0, 15)
    .map((m, i) => ({ kind: "post", rank: i + 1, label: String(m.caption || m.media_type || "Post").replace(/\s+/g, " ").slice(0, 140), v1: num(m.like_count), v2: num(m.comments_count), v3: 0, v4: 0, url: m.permalink || "", period_end: today }));
  await saveTop("instagram", ["post"], top);
  return `Instagram ok: ${media.length} posts read${note}`;
}

// ── Brevo email campaigns ── secret BREVO_API_KEY
async function syncBrevo(days) {
  const key = Deno.env.get("BREVO_API_KEY");
  if (!key) throw new Error("NOT_CONFIGURED: BREVO_API_KEY not set");
  const H = { "api-key": key, accept: "application/json" };
  const bget = async (path) => { const r = await fetch("https://api.brevo.com/v3/" + path, { headers: H }); const d = await r.json(); if (!r.ok) throw new Error("Brevo: " + (d.message || r.status)); return d; };
  const end = new Date(), start = daysAgo(days), camps = [];
  for (let off = 0; off < 1000; off += 100) {
    const d = await bget(`emailCampaigns?status=sent&limit=100&offset=${off}&statistics=globalStats&startDate=${start.toISOString()}&endDate=${end.toISOString()}`);
    (d.campaigns || []).forEach((c) => camps.push(c));
    if (!d.campaigns || d.campaigns.length < 100) break;
  }
  const byDay = {}, today = ymd(new Date());
  const st = (c) => (c.statistics && c.statistics.globalStats) || {};
  camps.forEach((c) => {
    const dte = ymd(new Date(c.sentDate || c.scheduledAt || c.modifiedAt)), g = st(c);
    const x = byDay[dte] = byDay[dte] || { campaigns: 0, sent: 0, delivered: 0, opens: 0, clicks: 0, unsubscribes: 0, bounces: 0 };
    x.campaigns++; x.sent += num(g.sent); x.delivered += num(g.delivered); x.opens += num(g.uniqueViews); x.clicks += num(g.uniqueClicks);
    x.unsubscribes += num(g.unsubscriptions); x.bounces += num(g.hardBounces) + num(g.softBounces);
  });
  const daily = [];
  Object.entries(byDay).forEach(([dte, x]) => Object.keys(x).forEach((k) => daily.push({ metric_date: dte, metric: k, value: x[k] })));
  try { const c = await bget("contacts?limit=1"); daily.push({ metric_date: today, metric: "contacts", value: num(c.count) }); } catch (_) { /* optional */ }
  await saveDaily("brevo", daily);
  const top = camps.slice().sort((x, y) => new Date(y.sentDate || 0).getTime() - new Date(x.sentDate || 0).getTime()).slice(0, 25).map((c, i) => {
    const g = st(c), del = num(g.delivered) || num(g.sent);
    return { kind: "campaign", rank: i + 1, label: `${String(c.sentDate || "").slice(0, 10)} · ${String(c.name || c.subject || "Campaign").slice(0, 120)}`,
      v1: num(g.sent), v2: del ? num(g.uniqueViews) / del : 0, v3: del ? num(g.uniqueClicks) / del : 0, v4: num(g.unsubscriptions), url: "", period_end: today };
  });
  await saveTop("brevo", ["campaign"], top);
  return `Brevo ok: ${camps.length} campaigns`;
}

// ── YouTube API Services: storage and deletion rules (YouTube Developer Policies III.D.2, III.E.4) ──
// • The sign-in is re-checked with Google every day; if it was removed (Google security settings), all stored
//   YouTube data is deleted at that check.
// • Statistics read WITH the channel's sign-in may be kept while it stays authorised; read WITHOUT it (API key only), 30 days at most.
// • Other YouTube data (top-video list, comment status, the YouTube activity log) is refreshed or deleted within 30 days.
const daysAgoIso = (n: number) => new Date(Date.now() - n * 86400e3).toISOString();
async function ytPurge() {
  const out: Record<string, boolean> = {};
  for (const [k, path] of [
    ["sign_in", "social_accounts?channel=eq.youtube"],
    ["figures", "analytics_daily?source=eq.youtube"],
    ["top_videos", "analytics_top?source=eq.youtube"],
    ["comment_status", "social_comment_state?channel=eq.youtube"],
    ["activity_log", "social_post_log?channel=in.(youtube,yt_reply)"],
  ]) { const r = await rest(path, { method: "DELETE" }); out[k] = r.ok; }
  return out;
}
async function ytHousekeeping() {
  const notes: string[] = [];
  await rest(`social_comment_state?channel=eq.youtube&at=lt.${encodeURIComponent(daysAgoIso(30))}`, { method: "DELETE" });
  await rest(`social_post_log?channel=in.(youtube,yt_reply)&at=lt.${encodeURIComponent(daysAgoIso(30))}`, { method: "DELETE" });
  await rest(`analytics_top?source=eq.youtube&synced_at=lt.${encodeURIComponent(daysAgoIso(30))}`, { method: "DELETE" });
  const a = await socialAccount("youtube");
  if (a && a.refresh_token) {
    const { cid, cs } = ytClient();
    const tr = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: cid, client_secret: cs, refresh_token: a.refresh_token, grant_type: "refresh_token" }) });
    const tj = await tr.json().catch(() => ({}));
    if (tj.access_token) {
      await rest("social_accounts?channel=eq.youtube", { method: "PATCH", headers: { Prefer: "return=minimal" },
        body: JSON.stringify({ extra: { ...(a.extra || {}), auth_checked_at: new Date().toISOString() } }) });
      return { authorised: true, token: tj.access_token as string, ch: a.account_id as string, notes };
    }
    if (tj.error === "invalid_grant") {           // access removed in Google's security settings (or the sign-in lapsed): delete everything
      await ytPurge(); notes.push("YouTube access was removed in Google, so its stored data was deleted");
      return { authorised: false, notes };
    }
    notes.push("could not re-check the YouTube sign-in today (" + (tj.error_description || tj.error || tr.status) + ")");
    return { authorised: false, unknown: true, notes };
  }
  // no channel sign-in: figures read with the API key alone are kept for 30 days at most
  await rest(`analytics_daily?source=eq.youtube&metric_date=lt.${ymd(daysAgo(30))}`, { method: "DELETE" });
  return { authorised: false, notes };
}

// ── YouTube ──
// Part 1 (API key, public data): subscribers, total views, video count and the latest videos.
// Part 2 (optional, needs YT_REFRESH_TOKEN from an account that manages the channel): daily views, watch time, likes, comments, new subscribers.
async function syncYouTube(days) {
  const hk = await ytHousekeeping().catch((e) => ({ authorised: false, notes: ["housekeeping: " + String(e.message || e).slice(0, 120)] }) as any);
  const key = Deno.env.get("YT_API_KEY"), raw = String(Deno.env.get("YT_CHANNEL_ID") || "").trim();
  const auth = hk.authorised ? hk.token as string : "";
  if (!auth && (!key || !raw)) throw new Error("NOT_CONFIGURED: connect YouTube, or set YT_API_KEY / YT_CHANNEL_ID" + (hk.notes.length ? " (" + hk.notes.join("; ") + ")" : ""));
  // With the channel's sign-in every read uses it (Authorized Data); otherwise the API key (public data, kept 30 days)
  const q = (u: string) => auth ? u : `${u}&key=${encodeURIComponent(key || "")}`;
  const hdr = auth ? { headers: { Authorization: `Bearer ${auth}` } } : {};
  // YT_CHANNEL_ID can be the UC… id, the @handle, or the channel link
  const idm = raw.match(/(UC[\w-]{22})/), hm = raw.match(/@([\w.\-]+)/);
  const sel = auth && hk.ch ? `id=${hk.ch}` : idm ? `id=${idm[1]}` : `forHandle=${encodeURIComponent("@" + (hm ? hm[1] : raw.replace(/^.*\//, "")))}`;
  const cr = await fetch(q(`https://www.googleapis.com/youtube/v3/channels?part=statistics,contentDetails,snippet&${sel}`), hdr);
  const c = await cr.json();
  if (!cr.ok) throw new Error("YouTube: " + ((c.error && c.error.message) || cr.status));
  if (!c.items || !c.items.length) throw new Error("YouTube: channel not found for " + raw);
  const ch = c.items[0].id;
  const st = c.items[0].statistics || {}, today = ymd(new Date());
  const daily = [{ metric_date: today, metric: "views_total", value: num(st.viewCount) }, { metric_date: today, metric: "videos", value: num(st.videoCount) }];
  if (!st.hiddenSubscriberCount) daily.push({ metric_date: today, metric: "subscribers", value: num(st.subscriberCount) });
  // latest uploads
  const up = c.items[0].contentDetails && c.items[0].contentDetails.relatedPlaylists && c.items[0].contentDetails.relatedPlaylists.uploads;
  let top = [], vids = 0;
  if (up) {
    const pr = await fetch(q(`https://www.googleapis.com/youtube/v3/playlistItems?part=contentDetails&maxResults=50&playlistId=${up}`), hdr);
    const pd = await pr.json();
    const ids = (pd.items || []).map((i) => i.contentDetails.videoId).filter(Boolean);
    vids = ids.length;
    if (ids.length) {
      const vr = await fetch(q(`https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics&id=${ids.join(",")}`), hdr);
      const vd = await vr.json();
      top = (vd.items || []).map((v) => ({ v, views: num((v.statistics || {}).viewCount) })).sort((a, b) => b.views - a.views).slice(0, 10)
        .map((x, i) => ({ kind: "video", rank: i + 1, label: String(x.v.snippet.title || "").slice(0, 140), v1: x.views, v2: num(x.v.statistics.likeCount), v3: num(x.v.statistics.commentCount), v4: 0, url: `https://youtu.be/${x.v.id}`, period_end: today }));
    }
  }
  let note = hk.notes.length ? ", " + hk.notes.join("; ") : "";
  // daily analytics (needs the channel's sign-in)
  if (auth || Deno.env.get("YT_REFRESH_TOKEN")) {
    try {
      const at = auth || (await ytAccess()).token;
      const ad = await ytQuery(at, { ids: `channel==${ch}`, startDate: ymd(daysAgo(days)), endDate: ymd(new Date()), dimensions: "day", sort: "day", metrics: YT_M });
      (ad.rows || []).forEach((r) => YT_K.forEach((m, i) => daily.push({ metric_date: r[0], metric: m, value: num(r[i + 1]) })));
      note += `, ${(ad.rows || []).length} days of analytics`;
    } catch (e) { note += ", daily analytics skipped (" + String(e.message || e).slice(0, 160) + ")"; }
  } else {
    // No channel sign-in: only YouTube's own channel totals are saved (no figures worked out by One View), and only for 30 days
    note += ", connect YouTube for daily views, watch time and history";
  }
  await saveDaily("youtube", daily);
  await saveTop("youtube", ["video"], top);
  return `YouTube ok: ${(c.items[0].snippet || {}).title || ch}, ${vids} recent videos${note}`;
}

// ── YouTube Analytics: one-time sign-in by someone who manages the channel (Connect YouTube), then any date range, history included ──
const YT_REDIRECT = "https://oneview.qnulabs.in/youtube-callback.html";
// Analytics (read) plus managing videos, so Social Media can upload and edit videos and reply to comments with the same sign-in
const YT_SCOPES = "https://www.googleapis.com/auth/yt-analytics.readonly https://www.googleapis.com/auth/youtube.readonly https://www.googleapis.com/auth/youtube.force-ssl";
function ytClient() {
  const cid = Deno.env.get("GOOGLE_OAUTH_CLIENT_ID"), cs = Deno.env.get("GOOGLE_OAUTH_CLIENT_SECRET");
  if (!cid || !cs) throw new Error("NOT_CONFIGURED: add GOOGLE_OAUTH_CLIENT_ID and GOOGLE_OAUTH_CLIENT_SECRET (from the OneView analytics OAuth client) to the Supabase secrets");
  return { cid, cs };
}
async function ytRefresh(rt: string) {
  const { cid, cs } = ytClient();
  const tr = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: cid, client_secret: cs, refresh_token: rt, grant_type: "refresh_token" }) });
  const tj = await tr.json();
  if (!tj.access_token) throw new Error("The YouTube sign-in has expired or was removed: press Connect YouTube again (" + (tj.error_description || tj.error || tr.status) + ")");
  return tj.access_token as string;
}
async function ytAccess() {
  const a = await socialAccount("youtube");
  const rt = (a && a.refresh_token) || Deno.env.get("YT_REFRESH_TOKEN");
  if (!rt) throw new Error("NOT_CONFIGURED: YouTube Analytics is not connected");
  const ch = (a && a.account_id) || String(Deno.env.get("YT_CHANNEL_ID") || "").match(/UC[\w-]{22}/)?.[0] || "";
  if (!ch) throw new Error("NOT_CONFIGURED: YouTube channel unknown");
  return { token: await ytRefresh(rt), ch };
}
async function ytData(path: string, token: string) {
  const r = await fetch(`https://www.googleapis.com/youtube/v3/${path}`, { headers: { Authorization: `Bearer ${token}` } });
  const d = await r.json(); if (!r.ok) throw new Error("YouTube: " + ((d.error && d.error.message) || r.status)); return d;
}
async function ytQuery(token: string, params: Record<string, string>) {
  const r = await fetch(`https://youtubeanalytics.googleapis.com/v2/reports?${new URLSearchParams(params)}`, { headers: { Authorization: `Bearer ${token}` } });
  const d = await r.json(); if (!r.ok) throw new Error("YouTube Analytics: " + ((d.error && d.error.message) || r.status)); return d;
}
const YT_SOURCES: Record<string, string> = { YT_SEARCH: "YouTube search", SUBSCRIBER: "Subscribers / home feed", RELATED_VIDEO: "Suggested videos", EXT_URL: "External websites",
  NO_LINK_OTHER: "Direct or unknown", NO_LINK_EMBEDDED: "Embedded players", PLAYLIST: "Playlists", YT_CHANNEL: "Channel pages", YT_OTHER_PAGE: "Other YouTube pages",
  YT_PLAYLIST_PAGE: "Playlist pages", NOTIFICATION: "Notifications", SHORTS: "Shorts feed", SHORTS_CONTENT_LINKS: "Shorts links", END_SCREEN: "End screens",
  ANNOTATION: "Cards and annotations", CAMPAIGN_CARD: "Campaign cards", ADVERTISING: "YouTube ads", PROMOTED: "Promoted", HASHTAGS: "Hashtag pages",
  LIVE_REDIRECT: "Live redirects", SOUND_PAGE: "Sound pages", VIDEO_REMIXES: "Remixes", IMMERSIVE_LIVE: "Live feed", PRODUCT_PAGE: "Product pages" };
const YT_M = "views,estimatedMinutesWatched,likes,comments,shares,subscribersGained,subscribersLost";
const YT_K = ["views", "watch_minutes", "likes", "comments", "shares", "subs_gained", "subs_lost"];
async function reportYouTube(from: string, to: string) {
  const { token, ch } = await ytAccess(), { pfrom, pto } = prevRange(from, to), ids = `channel==${ch}`;
  const [dd, tc, tp, tv, ts, tco, chs] = await Promise.all([
    ytQuery(token, { ids, startDate: pfrom, endDate: to, dimensions: "day", sort: "day", metrics: YT_M }),
    ytQuery(token, { ids, startDate: from, endDate: to, metrics: YT_M }),
    ytQuery(token, { ids, startDate: pfrom, endDate: pto, metrics: YT_M }),
    ytQuery(token, { ids, startDate: from, endDate: to, dimensions: "video", sort: "-views", maxResults: "25", metrics: "views,estimatedMinutesWatched,likes,comments" }),
    ytQuery(token, { ids, startDate: from, endDate: to, dimensions: "insightTrafficSourceType", sort: "-views", metrics: "views,estimatedMinutesWatched" }).catch(() => ({ rows: [] })),
    ytQuery(token, { ids, startDate: from, endDate: to, dimensions: "country", sort: "-views", maxResults: "20", metrics: "views,estimatedMinutesWatched" }).catch(() => ({ rows: [] })),
    ytData(`channels?part=statistics,snippet&id=${ch}`, token).catch(() => ({ items: [] })),
  ]);
  const daily: any[] = [];
  (dd.rows || []).forEach((r: any[]) => YT_K.forEach((k, i) => daily.push({ metric_date: r[0], metric: k, value: num(r[i + 1]) })));
  const tot = (d: any) => { const o: Record<string, number> = {}; const r = (d.rows || [])[0]; if (r) YT_K.forEach((k, i) => o[k] = num(r[i])); return o; };
  const totals: any = { cur: tot(tc), prv: tot(tp) };
  const st = ((chs.items || [])[0] || {}).statistics || {};
  if (st.viewCount != null) { totals.cur.views_total = num(st.viewCount); totals.cur.videos = num(st.videoCount); if (!st.hiddenSubscriberCount) totals.cur.subscribers = num(st.subscriberCount); }
  const vrows = tv.rows || [], titles: Record<string, string> = {};
  if (vrows.length) {
    const vd = await ytData(`videos?part=snippet&id=${vrows.map((r: any[]) => r[0]).join(",")}`, token).catch(() => ({ items: [] }));
    (vd.items || []).forEach((v: any) => titles[v.id] = (v.snippet && v.snippet.title) || v.id);
  }
  const names = (() => { try { return new Intl.DisplayNames(["en"], { type: "region" }); } catch (_) { return null; } })();
  const tops = [
    ...vrows.map((r: any[], i: number) => ({ kind: "video", rank: i + 1, label: String(titles[r[0]] || r[0]).slice(0, 140), url: `https://youtu.be/${r[0]}`, v1: num(r[1]), v2: num(r[2]), v3: num(r[3]), v4: num(r[4]) })),
    ...(ts.rows || []).map((r: any[], i: number) => ({ kind: "traffic", rank: i + 1, label: YT_SOURCES[r[0]] || String(r[0]).replace(/_/g, " ").toLowerCase(), url: "", v1: num(r[1]), v2: num(r[2]), v3: 0, v4: 0 })),
    ...(tco.rows || []).map((r: any[], i: number) => ({ kind: "country", rank: i + 1, label: (names && r[0] ? names.of(r[0]) : r[0]) || "Unknown", url: "", v1: num(r[1]), v2: num(r[2]), v3: 0, v4: 0 })),
  ];
  return { daily, tops, totals };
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

const SOURCES = { ga4: syncGA4, gsc: syncGSC, linkedin: syncLinkedIn, instagram: syncInstagram, youtube: syncYouTube, x: syncX, brevo: syncBrevo };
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
  let body = {};
  try { body = await req.json(); } catch (_) { /* empty */ }
  if (body.action === "yt_status") {                               // read-only: is YouTube Analytics connected
    if (!service && !(await isUser(token))) return json({ error: "Unauthorized" }, 401);
    const a = await socialAccount("youtube");
    let client = true; try { ytClient(); } catch (_) { client = false; }
    return json({ ok: true, connected: !!(a && a.refresh_token), channel: a ? a.username : "", channel_id: a ? a.account_id : "", since: a ? a.token_set_at : null, checked: a && a.extra ? a.extra.auth_checked_at || null : null, client });
  }
  if (body.action === "report" || body.action === "realtime") {     // read-only, live from Google
    if (!service && !(await isUser(token))) return json({ error: "Unauthorized" }, 401);
    try {
      if (body.action === "realtime") return json({ ok: true, ...(await realtimeGA4()) });
      const from = String(body.from || ""), to = String(body.to || "");
      if (!okDate(from) || !okDate(to) || from > to) return json({ error: "Pick a valid date range." }, 400);
      if (body.source === "ga4") return json({ ok: true, ...(await reportGA4(from, to)) });
      if (body.source === "gsc") return json({ ok: true, ...(await reportGSC(from, to, String(body.page || "").trim().slice(0, 300))) });
      if (body.source === "youtube") return json({ ok: true, ...(await reportYouTube(from, to)) });
      return json({ error: "Live reports are available for GA4, Search Console and YouTube." }, 400);
    } catch (e) { return json({ error: String((e && e.message) || e) }, 500); }
  }
  if (body.action === "seo_report" || body.action === "seo_audit") {  // read-only: SEO & AI search tab
    const uid = service ? "" : await userId(token);
    if (!service && !uid) return json({ error: "Unauthorized" }, 401);
    try {
      const site = Deno.env.get("GSC_SITE_URL");
      if (body.action === "seo_report") {
        const from = String(body.from || ""), to = String(body.to || "");
        if (!okDate(from) || !okDate(to) || from > to) return json({ error: "Pick a valid date range." }, 400);
        if (!site) return json({ error: "Search Console is not set up (GSC_SITE_URL)." }, 400);
        const gt = await gscToken(), prop = Deno.env.get("GA4_PROPERTY_ID");
        const at = prop ? await googleToken() : "";
        return json({ ok: true, ...(await seoReport((b) => gscQuery(gt, site, b), prop ? (b) => ga4Report(at, prop, b) : null, from, to)) });
      }
      const web = (Deno.env.get("SEO_SITE_URL") || "https://www.qnulabs.com").replace(/\/$/, "");
      const topPages = async () => {
        if (!site) return [];
        const rows = await gscQuery(await gscToken(), site, { startDate: ymd(daysAgo(30)), endDate: ymd(daysAgo(2)), dimensions: ["page"], rowLimit: 200 });
        return rows.sort((a, b) => b.impressions - a.impressions).map((r) => r.keys[0]);
      };
      const result = await seoAudit({ site: web, max: parseInt(body.max, 10) || 25, topPages, psiKey: Deno.env.get("PSI_API_KEY") || "" });
      const sr = await rest("seo_audits", { method: "POST", headers: { Prefer: "return=representation" }, body: JSON.stringify([{ site: web, score: result.score, data: result, run_by: uid || null }]) });
      const saved = sr.ok ? (await sr.json())[0] : null;
      return json({ ok: true, id: saved ? saved.id : null, saved: !!saved, ...result });
    } catch (e) { return json({ error: String((e && e.message) || e).replace(/^NOT_CONFIGURED: /, "") }, 500); }
  }
  if (!service && !(await isAdmin(token))) return json({ error: "Unauthorized" }, 401);
  // ── Connect YouTube (Admin / CMO) ──
  if (body.action === "yt_auth_url") {
    try {
      const { cid } = ytClient();
      const q = new URLSearchParams({ client_id: cid, redirect_uri: YT_REDIRECT, response_type: "code", scope: YT_SCOPES, access_type: "offline",
        prompt: "consent select_account", include_granted_scopes: "true", state: String(body.state || "") });
      return json({ ok: true, url: "https://accounts.google.com/o/oauth2/v2/auth?" + q });
    } catch (e) { return json({ error: String((e as Error).message || e).replace(/^NOT_CONFIGURED: /, "") }, 400); }
  }
  if (body.action === "yt_exchange") {
    try {
      const { cid, cs } = ytClient();
      const tr = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ code: String(body.code || ""), client_id: cid, client_secret: cs, redirect_uri: YT_REDIRECT, grant_type: "authorization_code" }) });
      const tj = await tr.json();
      if (!tj.access_token) return json({ error: "Google did not accept the sign-in: " + (tj.error_description || tj.error || tr.status) }, 400);
      if (!tj.refresh_token) return json({ error: "Google did not give a lasting sign-in. Remove One View under myaccount.google.com → Security → Third-party connections, then press Connect YouTube again." }, 400);
      // Which channel is this: the QNu Labs channel set in YT_CHANNEL_ID, checked against what this sign-in can read
      const want = String(Deno.env.get("YT_CHANNEL_ID") || "").trim();
      let target = want.match(/UC[\w-]{22}/)?.[0] || "";
      if (!target && want) {
        const hm = want.match(/@([\w.\-]+)/);
        const d = await ytData(`channels?part=id&forHandle=${encodeURIComponent("@" + (hm ? hm[1] : want.replace(/^.*\//, "")))}`, tj.access_token).catch(() => ({ items: [] }));
        target = ((d.items || [])[0] || {}).id || "";
      }
      const mine = await ytData("channels?part=snippet&mine=true", tj.access_token).catch(() => ({ items: [] }));
      const mineList = (mine.items || []).map((c: any) => ({ id: c.id, title: (c.snippet && c.snippet.title) || c.id }));
      const ch = target || (mineList[0] && mineList[0].id) || "";
      if (!ch) return json({ error: "This Google account has no YouTube channel. Sign in with the account that manages the QNu Labs channel and pick the QNu Labs channel when Google asks." }, 400);
      try { await ytQuery(tj.access_token, { ids: `channel==${ch}`, startDate: ymd(daysAgo(7)), endDate: ymd(new Date()), metrics: "views" }); }
      catch (e) {
        return json({ error: `This sign-in cannot read the analytics of the QNu Labs channel${mineList.length ? ` (it is the channel "${mineList.map((c: any) => c.title).join(", ")}")` : ""}. Press Connect YouTube again, sign in with the account that owns or manages QNu Labs, and pick the QNu Labs channel when Google asks. (${String((e as Error).message || e).slice(0, 160)})` }, 400);
      }
      const chInfo = await ytData(`channels?part=snippet&id=${ch}`, tj.access_token).catch(() => ({ items: [] }));
      const title = (((chInfo.items || [])[0] || {}).snippet || {}).title || ch;
      await rest("social_accounts", { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify([{ channel: "youtube",
        account_id: ch, username: title, token: null, refresh_token: tj.refresh_token, token_set_at: new Date().toISOString(), expires_at: null }]) });
      // fill the saved history too (up to about 3 years), so the daily figures are there even without the live report
      let note = ""; try { note = await syncYouTube(1100); await log("youtube", "ok", note); } catch (e) { note = String((e as Error).message || e); }
      return json({ ok: true, channel: title, note });
    } catch (e) { return json({ error: String((e as Error).message || e).replace(/^NOT_CONFIGURED: /, "") }, 500); }
  }
  if (body.action === "yt_disconnect") {
    // Revoke the Google token straight away, then delete every piece of stored YouTube data (Developer Policies III.D.2)
    const a = await socialAccount("youtube");
    let revoked = !a || !a.refresh_token;
    if (a && a.refresh_token) {
      try { const r = await fetch("https://oauth2.googleapis.com/revoke", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ token: a.refresh_token }) }); revoked = r.ok || r.status === 400; } catch (_) { revoked = false; }
    }
    const deleted = await ytPurge();
    await log("youtube", "ok", "YouTube disconnected; Google access " + (revoked ? "revoked" : "revoke request failed (remove it at myaccount.google.com/permissions)") + "; stored YouTube data deleted");
    return json({ ok: true, revoked, deleted });
  }
  if (String(body.action || "") !== "sync") return json({ error: "Unknown action" }, 400);
  const src = String(body.source || "all");
  const list = src === "all" ? Object.keys(SOURCES) : SOURCES[src] ? [src] : [];
  if (!list.length) return json({ error: "Unknown source" }, 400);
  const days = Math.min(Math.max(parseInt(body.days, 10) || 35, 7), 120);
  return json({ ok: true, results: await runSources(list, days) });
});
