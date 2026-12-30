// social-publish: posts to Instagram for One View's Social Media module (Instagram API with Instagram Login, no Facebook Page needed).
// Comments: comments {channel}, reply, hide_comment, delete_reply, mark_comment, suggest_replies (Gemini when GEMINI_API_KEY is set, else templates;
// LinkedIn never uses AI: approved replies by type, see RULES_DEFAULT). auto_reply_tick (service only): approved automatic LinkedIn replies.
// Actions (Admin / CMO only): status, ig_connect {token}, ig_disconnect, ig_publish {kind: "post"|"story", media_url, media_type: "image"|"video", caption, post_id}
// Scheduled posts (table social_schedule, filled from Excel in Social Media → Scheduled): schedule_tick (service only, every 5 minutes)
// Videos for LinkedIn and X: li_video_upload / li_video_status {video}, x_video_upload / x_video_status {media_id}, then li_publish {video} / x_publish {media_id}
// The Instagram token is kept in public.social_accounts (no client access) and refreshed automatically after 30 days.
// YouTube (youtube.ts): yt_status, yt_meta, yt_videos, yt_upload_start, yt_after_upload, yt_update, yt_playlist_create, and
//   binary pieces sent with ?action=yt_chunk | yt_thumb | yt_caption. Comments: channel "youtube".
import * as Y from "./youtube.ts";
const SUPA_URL = Deno.env.get("SUPABASE_URL") || "";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const IGB = "https://graph.instagram.com/v23.0", FBB = "https://graph.facebook.com/v23.0";
// Two kinds of token work: an Instagram-login token (graph.instagram.com) or a Meta system-user token from a business
// portfolio (graph.facebook.com, never expires). The account row remembers which one (base).
let IG = IGB;
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-upload-url, x-start, x-total", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });

async function rest(path: string, opts: RequestInit = {}) {
  return await fetch(`${SUPA_URL}/rest/v1/${path}`, { ...opts, headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}`, "Content-Type": "application/json", Prefer: "return=representation", ...((opts.headers as Record<string, string>) || {}) } });
}
async function adminUser(token: string) {
  if (!token) return null;
  try {
    const r = await fetch(`${SUPA_URL}/auth/v1/user`, { headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${token}` } });
    if (!r.ok) return null;
    const u = await r.json(); if (!u || !u.id) return null;
    const rows = await (await rest(`user_profiles?id=eq.${encodeURIComponent(u.id)}&select=role&limit=1`)).json();
    const role = Array.isArray(rows) && rows[0] ? rows[0].role : "";
    return role === "admin" || role === "cmo" ? { id: u.id, email: String(u.email || "").toLowerCase() } : null;
  } catch (_) { return null; }
}
// Any signed-in One View user (post suggestions are for everyone who writes posts, not only Admin and CMO)
async function signedInUser(token: string) {
  if (!token) return null;
  try {
    const r = await fetch(`${SUPA_URL}/auth/v1/user`, { headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${token}` } });
    if (!r.ok) return null;
    const u = await r.json(); if (!u || !u.id) return null;
    const rows = await (await rest(`user_profiles?id=eq.${encodeURIComponent(u.id)}&select=role&limit=1`)).json();
    return Array.isArray(rows) && rows[0] ? { id: u.id, email: String(u.email || "").toLowerCase() } : null;
  } catch (_) { return null; }
}
// Meta error text plus its code numbers, so a block or missing access can be told apart
function metaErr(d: any, status: number) {
  const e = d && d.error; if (!e) return String(status);
  const codes = [e.code != null ? "code " + e.code : "", e.error_subcode ? "subcode " + e.error_subcode : "", e.type || ""].filter(Boolean).join(", ");
  return (e.error_user_msg || e.message || String(status)) + (codes ? ` [${codes}]` : "");
}
async function igGet(path: string, token: string) {
  const r = await fetch(`${IG}/${path}${path.includes("?") ? "&" : "?"}access_token=${encodeURIComponent(token)}`);
  const d = await r.json(); if (!r.ok || d.error) throw new Error("Instagram: " + metaErr(d, r.status)); return d;
}
async function igPost(path: string, params: Record<string, string>, token: string) {
  const r = await fetch(`${IG}/${path}`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ ...params, access_token: token }) });
  const d = await r.json(); if (!r.ok || d.error) throw new Error("Instagram: " + metaErr(d, r.status)); return d;
}
async function account() {
  const rows = await (await rest("social_accounts?channel=eq.instagram&select=*")).json();
  const a = Array.isArray(rows) && rows[0] ? rows[0] : null;
  if (a) IG = String(a.username || "").startsWith("fb:") || /^fb\|/.test(String(a.account_id || "")) ? FBB : IGB;
  return a;
}
async function save(a: Record<string, unknown>) {
  await rest("social_accounts", { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify([{ channel: "instagram", ...a }]) });
}
// Long-lived Instagram tokens last 60 days and can be refreshed once they are 24 hours old
async function freshToken(a: any) {
  if (String(a.account_id || "").startsWith("fb|")) return a.token;       // system-user tokens do not expire
  const age = Date.now() - new Date(a.token_set_at || 0).getTime();
  if (age < 30 * 86400e3) return a.token;
  try {
    const d = await (await fetch(`https://graph.instagram.com/refresh_access_token?grant_type=ig_refresh_token&access_token=${encodeURIComponent(a.token)}`)).json();
    if (d.access_token) {
      await save({ token: d.access_token, token_set_at: new Date().toISOString(), expires_at: new Date(Date.now() + (Number(d.expires_in) || 5184000) * 1000).toISOString() });
      return d.access_token;
    }
  } catch (_) { /* keep the old one */ }
  return a.token;
}
// ── X (official X API v2, pay-per-use credits bought in the X Developer Console) ──
// Secrets: X_CLIENT_ID, X_CLIENT_SECRET (OAuth 2.0 "Web App" client). Sign-in uses OAuth 2.0 with PKCE; the X password is never
// seen or stored, and tokens stay on the server. Access tokens last 2 hours and are renewed with the refresh token, which X
// replaces on every renewal, so the newest one is always saved.
const X_REDIRECT = Deno.env.get("X_REDIRECT_URL") || "https://oneview.qnulabs.in/x-callback.html";
const X_SCOPES = "tweet.read tweet.write users.read media.write offline.access dm.read dm.write";   // DMs: asked at sign-in so the Messages page can be added without reconnecting
async function xAccount() {
  const rows = await (await rest("social_accounts?channel=eq.x&select=*")).json();
  return Array.isArray(rows) && rows[0] ? rows[0] : null;
}
async function xSave(a: Record<string, unknown>) {
  await rest("social_accounts", { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify([{ channel: "x", ...a }]) });
}
function xBasic() { return "Basic " + btoa(`${Deno.env.get("X_CLIENT_ID") || ""}:${Deno.env.get("X_CLIENT_SECRET") || ""}`); }
async function xTokenCall(params: Record<string, string>) {
  const r = await fetch("https://api.x.com/2/oauth2/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", Authorization: xBasic() },
    body: new URLSearchParams({ ...params, client_id: Deno.env.get("X_CLIENT_ID") || "" }) });
  const d = await r.json().catch(() => ({}));
  if (!d.access_token) throw new Error("X: " + (d.error_description || d.error || r.status));
  return d;
}
function xExp(d: any) {
  const now = Date.now();
  return { token: d.access_token, token_set_at: new Date(now).toISOString(), expires_at: new Date(now + (Number(d.expires_in) || 7200) * 1000).toISOString(),
    ...(d.refresh_token ? { refresh_token: d.refresh_token } : {}) };
}
async function xToken(a: any) {
  if (a.expires_at && new Date(a.expires_at).getTime() - Date.now() > 5 * 60e3) return a.token;
  if (!a.refresh_token) throw new Error("X access has expired: reconnect X under Social Media → Connections.");
  let d: any;
  try { d = await xTokenCall({ grant_type: "refresh_token", refresh_token: a.refresh_token }); }
  catch (e) { throw new Error(String((e as Error).message) + ". Reconnect X under Social Media → Connections."); }
  const x = xExp(d); await xSave(x); return x.token;
}
async function xApi(path: string, token: string, init: RequestInit = {}) {
  return await fetch(`https://api.x.com/2/${path}`, { ...init, headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...((init.headers as Record<string, string>) || {}) } });
}
async function xJson(r: Response) {
  const t = await r.text(); let d: any = {}; try { d = JSON.parse(t); } catch (_) {}
  if (r.ok) return d;
  if (r.status === 402) throw new Error("X: no API credits left. Add credits in the X Developer Console (console.x.com → Billing), then publish again.");
  if (r.status === 429) throw new Error("X: too many requests right now. Wait 15 minutes and try again.");
  const msg = d.detail || d.title || (d.errors && d.errors[0] && (d.errors[0].message || d.errors[0].detail)) || t.slice(0, 200) || r.status;
  throw new Error("X: " + msg);
}
function b64(bytes: Uint8Array) {
  let s = ""; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
// Videos are uploaded to One View first (storage bucket social-media), then sent on in parts, read straight from there
// with byte ranges so a large video never has to sit in memory at once.
const MEDIA_BASE = `${SUPA_URL}/storage/v1/object/public/social-media/`;
async function mediaInfo(url: string) {
  if (!String(url || "").startsWith(MEDIA_BASE)) throw new Error("Upload the video in One View first.");
  const h = await fetch(url, { method: "HEAD" });
  const size = Number(h.headers.get("content-length") || 0);
  if (!h.ok || !size) throw new Error("Could not read the video (" + h.status + ").");
  return { size, type: String(h.headers.get("content-type") || "video/mp4").split(";")[0].trim().toLowerCase() };
}
async function mediaPart(url: string, first: number, last: number) {
  const r = await fetch(url, { headers: { Range: `bytes=${first}-${last}` } });
  if (r.status !== 206 && r.status !== 200) throw new Error("Could not read the video (" + r.status + ").");
  const b = new Uint8Array(await r.arrayBuffer());
  return r.status === 200 ? b.subarray(first, last + 1) : b;
}

// ── LinkedIn (Community Management API, company page) ──
// Secrets: LINKEDIN_CLIENT_ID, LINKEDIN_CLIENT_SECRET. Optional LINKEDIN_VERSION (YYYYMM).
const LI_REDIRECT = Deno.env.get("LINKEDIN_REDIRECT_URL") || "https://oneview.qnulabs.in/linkedin-callback.html";
const LI_VER = Deno.env.get("LINKEDIN_VERSION") || "202610";
// Posts need w/r_organization_social. Reading and replying to comments on the page's posts needs the *_feed
// permissions (LinkedIn split them out in June 2023). LINKEDIN_SCOPES can override the list if the app lacks one.
const LI_SCOPES = Deno.env.get("LINKEDIN_SCOPES") || "w_organization_social r_organization_social rw_organization_admin r_organization_social_feed w_organization_social_feed";
async function liAccount() {
  const rows = await (await rest("social_accounts?channel=eq.linkedin&select=*")).json();
  return Array.isArray(rows) && rows[0] ? rows[0] : null;
}
async function liSave(a: Record<string, unknown>) {
  await rest("social_accounts", { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify([{ channel: "linkedin", ...a }]) });
}
async function liTokenCall(params: Record<string, string>) {
  const r = await fetch("https://www.linkedin.com/oauth/v2/accessToken", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ ...params, client_id: Deno.env.get("LINKEDIN_CLIENT_ID") || "", client_secret: Deno.env.get("LINKEDIN_CLIENT_SECRET") || "" }) });
  const d = await r.json(); if (!d.access_token) throw new Error("LinkedIn: " + (d.error_description || d.error || r.status)); return d;
}
function liExp(d: any) {
  const now = Date.now();
  return { token: d.access_token, token_set_at: new Date(now).toISOString(), expires_at: new Date(now + (Number(d.expires_in) || 5184000) * 1000).toISOString(),
    ...(d.refresh_token ? { refresh_token: d.refresh_token, refresh_expires_at: new Date(now + (Number(d.refresh_token_expires_in) || 31536000) * 1000).toISOString() } : {}) };
}
async function liToken(a: any) {
  if (a.expires_at && new Date(a.expires_at).getTime() - Date.now() > 3 * 86400e3) return a.token;
  if (!a.refresh_token) { if (new Date(a.expires_at).getTime() > Date.now()) return a.token; throw new Error("LinkedIn access has expired: reconnect LinkedIn under Social Media → Connections."); }
  const d = await liTokenCall({ grant_type: "refresh_token", refresh_token: a.refresh_token });
  const x = liExp(d); await liSave(x); return x.token;
}
async function li(path: string, token: string, init: RequestInit = {}) {
  return await fetch(`https://api.linkedin.com/rest/${path}`, { ...init, headers: { Authorization: `Bearer ${token}`, "LinkedIn-Version": LI_VER, "X-Restli-Protocol-Version": "2.0.0", "Content-Type": "application/json", ...((init.headers as Record<string, string>) || {}) } });
}
async function liJson(r: Response) { const t = await r.text(); let d: any = {}; try { d = JSON.parse(t); } catch (_) {} if (!r.ok) throw new Error("LinkedIn: " + (d.message || t.slice(0, 200) || r.status)); return d; }
// LinkedIn post text treats some characters as markup: escape them, but keep #words as real hashtags
function liText(t: string) {
  return String(t || "").split(/(#[\p{L}\p{N}_]+)/u).map((part) => /^#[\p{L}\p{N}_]+$/u.test(part)
    ? `{hashtag|\\#|${part.slice(1)}}` : part.replace(/[\\|{}@\[\]()<>#*_~]/g, (c) => "\\" + c)).join("");
}

// ── Comments: read, reply, hide, and suggested replies ──
async function commentState(ids: string[]) {
  const out: Record<string, any> = {}; if (!ids.length) return out;
  for (let i = 0; i < ids.length; i += 80) {
    const q = ids.slice(i, i + 80).map((x) => `"${x.replace(/"/g, "")}"`).join(",");
    const rows = await (await rest(`social_comment_state?comment_id=in.(${encodeURIComponent(q)})&select=*`)).json();
    if (Array.isArray(rows)) rows.forEach((r: any) => out[r.comment_id] = r);
  }
  return out;
}
async function setState(row: Record<string, unknown>) {
  await rest("social_comment_state", { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify([{ at: new Date().toISOString(), ...row }]) });
}
const chOf = (c: unknown) => c === "linkedin" ? "linkedin" : c === "youtube" ? "youtube" : "instagram";
function permHelp(e: unknown, ch: string) {
  const m = String((e as Error).message || e);
  if (ch === "instagram" && /permission|not authorized|\(#10\)|\(#200\)|#3\b|capability/i.test(m))
    return "Instagram did not allow reading or replying to comments with the current key. Make a new token for the OneView Publisher system user with instagram_manage_comments ticked (see Connections), then press Update token. (" + m + ")";
  if (ch === "linkedin" && /403|permission|not enough|ACCESS_DENIED/i.test(m))
    return /not enough permissions/i.test(m)
      ? "LinkedIn did not allow One View to read or reply to comments: the LinkedIn connection was made without the comment permissions. Go to Social Media \u2192 Connections, press Reconnect under LinkedIn company page and sign in as a page admin; LinkedIn will ask to allow comments. (" + m + ")"
      : "LinkedIn did not allow reading comments yet. This works once the Community Management API is approved and LinkedIn is connected. (" + m + ")";
  return m;
}
// ── Approved replies by type of comment ──
// LinkedIn's AI policy allows sorting other members' comments into types, but not AI that writes replies from their text.
// So a person writes and approves one reply per type in advance; One View fills it in (or, for the types switched to
// automatic, posts it on a schedule). Negative comments, spam and anything unsorted are never answered automatically.
const NEVER_AUTO = new Set(["negative", "spam", "other"]);
const RULE_ORDER = ["negative", "spam", "careers", "partnership", "sales", "question", "praise"];
const RULES_DEFAULT: any[] = [
  { id: "negative", label: "Negative or complaint", keywords: ["scam", "fraud", "fake", "worst", "disappointed", "complaint", "not working", "useless", "misleading", "overhyped", "refund", "terrible", "waste", "poor service"],
    reply: "Thank you for raising this. We would like to understand more, so please write to us at info@qnulabs.com and our team will help.", auto: false },
  { id: "spam", label: "Spam or promotion", keywords: ["http", "www.", "check my", "follow me", "dm me", "whatsapp", "telegram", "crypto", "bitcoin", "forex", "earn money", "investment opportunity", "click here", "visit my"], reply: "", auto: false },
  { id: "careers", label: "Jobs and internships", keywords: ["job", "jobs", "hiring", "vacancy", "vacancies", "opening", "internship", "intern", "resume", "cv", "career", "fresher", "apply for"],
    reply: "Thank you for your interest in joining QNu Labs! Please keep an eye on our LinkedIn job posts and website for current openings.", auto: false },
  { id: "partnership", label: "Partnership or collaboration", keywords: ["partner", "partnership", "collaborat", "reseller", "distributor", "integration", "tie-up", "tie up", "alliance", "oem"],
    reply: "Thank you for reaching out! Please write to info@qnulabs.com with a few details and our team will get in touch.", auto: false },
  { id: "sales", label: "Interest, demo or pricing", keywords: ["interested", "demo", "pricing", "price", "cost", "quote", "quotation", "buy", "purchase", "contact", "connect with", "get in touch", "reach out", "more details", "more info", "brochure", "poc", "pilot", "trial"],
    reply: "Thank you for your interest! Our team would be glad to walk you through it. Please write to info@qnulabs.com and we will set up a conversation.", auto: false },
  { id: "question", label: "Question", keywords: ["?", "how does", "how do", "what is", "which", "does it", "can it", "is it", "when will", "where can"],
    reply: "Thank you for the question! Please write to info@qnulabs.com and our team will share the details.", auto: false },
  { id: "praise", label: "Praise and congratulations", keywords: ["congrat", "great", "amazing", "awesome", "proud", "well done", "kudos", "impressive", "wonderful", "fantastic", "excellent", "brilliant", "good work", "nice", "superb", "inspiring", "thank", "best wishes", "all the best", "\u{1F44F}", "\u{1F389}", "\u{1F64C}", "\u{1F44D}", "\u{1F525}", "\u{1F4AF}", "\u2764", "\u{1F680}"],
    reply: "Thank you for the kind words and support!", auto: false },
  { id: "other", label: "Everything else", keywords: [], reply: "", auto: false },
];
async function loadRules(): Promise<any[]> {
  try {
    const r = await (await rest("social_settings?key=eq.reply_rules&select=value")).json();
    const v = Array.isArray(r) && r[0] && r[0].value ? JSON.parse(r[0].value) : null;
    if (Array.isArray(v) && v.length) {
      const by: Record<string, any> = {}; v.forEach((x: any) => by[x.id] = x);
      return RULES_DEFAULT.map((d) => ({ ...d, ...(by[d.id] || {}), id: d.id, auto: !!(by[d.id] && by[d.id].auto) && !NEVER_AUTO.has(d.id) }));
    }
  } catch (_) { /* defaults */ }
  return RULES_DEFAULT.map((d) => ({ ...d }));
}
function kwHit(text: string, k: string) {
  k = String(k || "").trim().toLowerCase(); if (!k) return false;
  if (!/^[a-z0-9 \-]+$/.test(k)) return text.includes(k);                 // emoji, "?" or "www." style: plain match
  return new RegExp("(^|[^a-z0-9])" + k.replace(/[-]/g, "\\-")).test(text);   // word start: "congrat" finds "congratulations"
}
function classify(text: string, rules: any[]) {
  const t = " " + String(text || "").toLowerCase() + " ";
  for (const id of RULE_ORDER) {
    const r = rules.find((x) => x.id === id);
    if (r && (r.keywords || []).some((k: string) => kwHit(t, k))) return id;
  }
  return "other";
}
function fillReply(tpl: string, user: string, channel: string) {
  const name = channel === "linkedin" ? "" : String(user || "").replace(/^@/, "");   // LinkedIn does not give apps commenters' names
  let out = String(tpl || "");
  out = name ? out.replace(/\{name\}/g, name) : out.replace(/,?\s*\{name\}/g, "").replace(/\{name\},?\s*/g, "");
  return out.trim();
}
async function liPostReply(cid: string, object: string, msg: string) {
  const a = await liAccount(); if (!a || !a.token) throw new Error("LinkedIn is not connected yet.");
  const token = await liToken(a), org = `urn:li:organization:${a.account_id}`;
  const r = await li(`socialActions/${encodeURIComponent(cid)}/comments`, token, { method: "POST",
    body: JSON.stringify({ actor: org, object, parentComment: cid, message: { text: msg.slice(0, 1250) } }) });
  const d = await liJson(r); return d.commentUrn || d.id || r.headers.get("x-restli-id") || "";
}
// Scheduled job: post the approved reply to new LinkedIn comments of the types switched to automatic.
// Limits keep it well inside LinkedIn's Development tier (100 calls per person a day) and avoid looking like spam.
const AUTO_PER_RUN = 8, AUTO_PER_DAY = 20, AUTO_MAX_AGE_H = 72, AUTO_POSTS = 4;
async function autoReplyTick() {
  const rules = await loadRules(), auto = rules.filter((r) => r.auto && r.reply && !NEVER_AUTO.has(r.id));
  await rest(`social_reply_requests?created_at=lt.${encodeURIComponent(new Date(Date.now() - 30 * 864e5).toISOString())}`, { method: "DELETE" });   // keep comment copies 30 days at most
  const toList = await reviewers();
  if (!auto.length && !toList.length) return { ok: true, skipped: "no automatic reply types and no review email recipients" };
  const a = await liAccount(); if (!a || !a.token) return { ok: true, skipped: "LinkedIn is not connected" };
  const ist = new Date(Date.now() + 5.5 * 3600e3), dayStart = new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate()) - 5.5 * 3600e3).toISOString();
  const done = await (await rest(`social_post_log?channel=eq.li_reply&by_email=eq.auto-reply&at=gte.${encodeURIComponent(dayStart)}&select=id`)).json();
  let left = Math.min(AUTO_PER_RUN, AUTO_PER_DAY - (Array.isArray(done) ? done.length : 0));
  const r = await liComments(AUTO_POSTS, false);
  const ids: string[] = []; r.posts.forEach((p: any) => p.comments.forEach((c: any) => ids.push(c.id)));
  const st = await commentState(ids);
  const posted: any[] = [], skipped: Record<string, number> = {}, review: any[] = [];
  for (const p of r.posts) for (const c of p.comments) {
    const why = c.own ? "our own comment" : (st[c.id] && st[c.id].status) ? "already handled" : (c.replies || []).some((x: any) => x.own) ? "already replied"
      : (c.at && Date.now() - new Date(c.at).getTime() > AUTO_MAX_AGE_H * 3600e3) ? "older than 3 days" : "";
    if (why) { skipped[why] = (skipped[why] || 0) + 1; continue; }
    const cat = classify(c.text, rules), rule = auto.find((x) => x.id === cat);
    c.cat = cat;
    if (!rule || left <= 0) {
      if (cat !== "spam") review.push({ p, c });      // a person decides: sent to the reviewers by email
      else skipped["spam: no reply"] = (skipped["spam: no reply"] || 0) + 1;
      continue;
    }
    const msg = fillReply(rule.reply, c.user, "linkedin");
    try {
      await liPostReply(c.id, c.object || p.id, msg);
      await setState({ comment_id: c.id, channel: "linkedin", post_ref: p.id, status: "replied", reply_text: msg, comment_text: String(c.text || "").slice(0, 2000), by_email: "auto-reply (" + rule.label + ")" });
      await log({ channel: "li_reply", status: "posted", by_email: "auto-reply", permalink: p.link || "", message: ("Automatic reply (" + rule.label + ", approved by " + (rule.approved_by || "an admin") + "): " + msg).slice(0, 500) });
      posted.push({ type: rule.label }); left--;
    } catch (e) {
      await log({ channel: "li_reply", status: "failed", by_email: "auto-reply", message: ("Automatic reply failed (" + rule.label + "): " + String((e as Error).message || e)).slice(0, 500) });
      if (/429|throttl/i.test(String((e as Error).message))) break;
    }
  }
  let mail: any = { emailed: 0 };
  try { mail = await emailForReview(review, rules); } catch (e) { mail = { error: String((e as Error).message || e).slice(0, 200) }; }
  return { ok: true, posted: posted.length, for_review: review.length, ...mail, skipped };
}
async function isService(token: string) {
  if (!token) return false;
  if (SERVICE_KEY && token === SERVICE_KEY) return true;
  try { const r = await fetch(`${SUPA_URL}/auth/v1/admin/users?per_page=1`, { headers: { apikey: token, Authorization: `Bearer ${token}` } }); return r.ok; } catch (_) { return false; }
}

// ── Comments that need a person: email 2-3 reviewers a "Review and post" link ──
// The link opens oneview.qnulabs.in/reply.html, where the reviewer can edit the suggested reply and post it as QNu Labs.
// Posting needs a button press on that page (email link scanners only open pages, they never post). Each link is secret,
// works once per comment (the first reviewer to act wins), and expires after 7 days.
const APP_URL = (Deno.env.get("ONEVIEW_APP_URL") || "https://oneview.qnulabs.in").replace(/\/$/, "");
const MAIL_DOMAINS = (Deno.env.get("ONEVIEW_ALLOWED_DOMAINS") || "qnulabs.com").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);
const LINK_DAYS = 7, EMAIL_MAX = 15;
async function sha256hex(t: string) {
  const b = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t)));
  return Array.from(b).map((x) => x.toString(16).padStart(2, "0")).join("");
}
function newSecret() {
  const b = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
async function reviewers(): Promise<string[]> {
  const r = await (await rest("social_settings?key=eq.reply_email_to&select=value")).json();
  const v = Array.isArray(r) && r[0] ? String(r[0].value || "") : "";
  return v.split(/[,;\s]+/).map((x) => x.trim().toLowerCase()).filter((x) => /^[^@\s]+@[^@\s]+$/.test(x) && MAIL_DOMAINS.includes(x.split("@")[1])).slice(0, 3);
}
async function graphMail(to: string, subject: string, html: string) {
  const tid = Deno.env.get("ONEVIEW_MS_TENANT_ID"), cid = Deno.env.get("ONEVIEW_MS_CLIENT_ID"), sec = Deno.env.get("ONEVIEW_MS_CLIENT_SECRET"), from = Deno.env.get("ONEVIEW_FROM_EMAIL");
  if (!tid || !cid || !sec || !from) throw new Error("One View email is not set up (ONEVIEW_MS_* secrets)");
  const t = await (await fetch(`https://login.microsoftonline.com/${tid}/oauth2/v2.0/token`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: cid, client_secret: sec, scope: "https://graph.microsoft.com/.default", grant_type: "client_credentials" }) })).json();
  if (!t.access_token) throw new Error("Email sign-in failed");
  const r = await fetch(`https://graph.microsoft.com/v1.0/users/${from}/sendMail`, { method: "POST", headers: { Authorization: `Bearer ${t.access_token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ message: { subject, body: { contentType: "HTML", content: html }, toRecipients: [{ emailAddress: { address: to } }] }, saveToSentItems: false }) });
  if (!(r.status === 202 || r.ok)) throw new Error("Email failed: " + (await r.text()).slice(0, 200));
}
const hx = (t: unknown) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));
function reviewEmail(items: any[]) {
  const blocks = items.map((it) => `<tr><td style="padding:14px 0;border-top:1px solid #E8E8E8">
    <div style="font-size:11px;font-weight:700;color:#0A66C2;text-transform:uppercase;letter-spacing:.3px">${hx(it.type_label)}</div>
    <div style="font-size:12px;color:#6E7178;margin-top:4px">On the post: ${hx(String(it.post_text || "").length > 280 ? String(it.post_text).slice(0, 280).replace(/\s+\S*$/, "") + "…" : String(it.post_text || ""))}${it.post_link ? ` · <a href="${hx(it.post_link)}" style="color:#0A66C2">open post</a>` : ""}</div>
    <div style="font-size:14px;color:#1D2027;margin-top:8px;padding:10px 12px;border-left:3px solid #D0D4DA;background:#F6F7F9;white-space:pre-wrap">${hx(it.comment_text)}</div>
    <div style="font-size:12px;color:#6E7178;margin-top:10px">Suggested reply (from your approved replies; edit it on the next page):</div>
    <div style="font-size:14px;color:#1D2027;margin-top:4px;padding:10px 12px;background:#FFF4EE;border-radius:6px;white-space:pre-wrap">${hx(it.suggested || "(no suggestion: write the reply on the next page)")}</div>
    <div style="margin-top:12px"><a href="${hx(it.url)}" style="display:inline-block;background:#FF4801;color:#fff;text-decoration:none;font-weight:700;font-size:14px;padding:10px 18px;border-radius:6px">Review, edit and post</a></div>
  </td></tr>`).join("");
  return `<!DOCTYPE html><html><body style="margin:0;padding:0;background:#F3F4F6;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#fff;border-radius:6px">
<tr><td style="height:4px;background:#FF4801;font-size:0;line-height:0;border-radius:6px 6px 0 0">&nbsp;</td></tr>
<tr><td style="padding:20px 24px 6px"><div style="font-size:18px;font-weight:800;color:#1D2027">${items.length} LinkedIn comment${items.length === 1 ? "" : "s"} need${items.length === 1 ? "s" : ""} a reply</div>
<div style="font-size:13px;color:#6E7178;margin-top:6px;line-height:1.5">These comments on QNu Labs' LinkedIn posts did not match a reply type that is answered automatically. Press the button under a comment to check the suggested reply, edit it if needed, and post it as QNu Labs. Whoever acts first answers it; the others' links then show who replied.</div></td></tr>
<tr><td style="padding:4px 24px 10px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${blocks}</table></td></tr>
<tr><td style="padding:14px 24px 20px;border-top:1px solid #E8E8E8;font-size:11px;line-height:1.6;color:#6E7178">Automated message from One View, for QNu Labs staff only. The buttons let you post on LinkedIn as QNu Labs, so please do not forward this email. Links work once and expire after ${LINK_DAYS} days. To change who gets these emails: One View, Social Media, Comments, LinkedIn, Reply types.</td></tr>
<tr><td style="height:4px;background:#FF4801;font-size:0;line-height:0;border-radius:0 0 6px 6px">&nbsp;</td></tr></table></td></tr></table></body></html>`;
}
async function emailForReview(pending: any[], rules: any[]) {
  const to = await reviewers(); if (!to.length || !pending.length) return { emailed: 0 };
  const ids = pending.map((x) => x.c.id);
  const seen = new Set<string>();
  for (let i = 0; i < ids.length; i += 60) {
    const q = ids.slice(i, i + 60).map((x) => `"${x.replace(/"/g, "")}"`).join(",");
    const rows = await (await rest(`social_reply_requests?comment_id=in.(${encodeURIComponent(q)})&select=comment_id`)).json();
    if (Array.isArray(rows)) rows.forEach((r: any) => seen.add(r.comment_id));
  }
  const fresh = pending.filter((x) => !seen.has(x.c.id)).slice(0, EMAIL_MAX);
  if (!fresh.length) return { emailed: 0 };
  const exp = new Date(Date.now() + LINK_DAYS * 864e5).toISOString();
  let sent = 0;
  for (const who of to) {
    const items: any[] = [], rows: any[] = [];
    for (const { p, c } of fresh) {
      const rule = rules.find((r) => r.id === c.cat);
      const opts = [...(rule && rule.reply ? [fillReply(rule.reply, c.user, "linkedin")] : []), ...templateReplies(c.text, c.user, "linkedin")].filter((v, i, a) => v && a.indexOf(v) === i).slice(0, 3);
      const secret = newSecret();
      rows.push({ token_hash: await sha256hex(secret), channel: "linkedin", comment_id: c.id, post_id: p.id, object: c.object || p.id, post_link: p.link || "", post_text: String(p.text || "").slice(0, 3000),
        comment_text: String(c.text || "").slice(0, 2000), comment_type: rule ? rule.label : c.cat, suggested: opts[0] || "", options: opts, recipient: who, expires_at: exp });
      items.push({ type_label: rule ? rule.label : "Everything else", post_text: p.text, post_link: p.link, comment_text: c.text, suggested: opts[0] || "", url: `${APP_URL}/reply.html?t=${secret}` });
    }
    await rest("social_reply_requests", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify(rows) });
    try {
      await graphMail(who, `${items.length} LinkedIn comment${items.length === 1 ? "" : "s"} need${items.length === 1 ? "s" : ""} a reply`, reviewEmail(items));
      sent++;
      await log({ channel: "li_reply", status: "emailed", by_email: "auto-reply", message: `Sent ${items.length} comment(s) for review to ${who}` });
    } catch (e) {
      await log({ channel: "li_reply", status: "failed", by_email: "auto-reply", message: ("Review email to " + who + " failed: " + String((e as Error).message || e)).slice(0, 500) });
    }
  }
  return { emailed: fresh.length, recipients: sent };
}
// The reply page: read one request, then post (or mark "no reply needed") once
async function replyLinkLoad(secret: string) {
  if (!/^[A-Za-z0-9_-]{40,60}$/.test(secret)) return { error: "This link is not valid." };
  const rows = await (await rest(`social_reply_requests?token_hash=eq.${await sha256hex(secret)}&select=*`)).json();
  const r = Array.isArray(rows) && rows[0]; if (!r) return { error: "This link is not valid." };
  const all = await (await rest(`social_reply_requests?comment_id=eq.${encodeURIComponent(r.comment_id)}&used_at=not.is.null&select=used_by,used_at,result&limit=1`)).json();
  const st = (await commentState([r.comment_id]))[r.comment_id];
  const done = (Array.isArray(all) && all[0]) || (st && st.status ? { used_by: st.by_email, used_at: st.at, result: st.status === "replied" ? "replied" : st.status } : null);
  return { r, done, expired: new Date(r.expires_at).getTime() < Date.now() };
}

async function igComments(limit: number) {
  const a = await account(); if (!a || !a.token) throw new Error("Instagram is not connected yet.");
  const token = await freshToken(a), uid = String(a.account_id).replace(/^fb\|/, ""), own = String(a.username || "").toLowerCase();
  const media = (await igGet(`${uid}/media?fields=id,caption,permalink,timestamp,media_type,media_url,thumbnail_url,comments_count,like_count&limit=${limit}`, token)).data || [];
  const posts = await Promise.all(media.map(async (m: any) => {
    let comments: any[] = [];
    if (Number(m.comments_count) > 0) {
      const d = await igGet(`${m.id}/comments?fields=id,text,username,timestamp,like_count,hidden,replies{id,text,username,timestamp}&limit=50`, token);
      comments = (d.data || []).map((c: any) => ({ id: c.id, text: c.text || "", user: c.username || "", at: c.timestamp, likes: c.like_count || 0, hidden: !!c.hidden,
        own: String(c.username || "").toLowerCase() === own,
        replies: ((c.replies && c.replies.data) || []).map((r: any) => ({ id: r.id, text: r.text || "", user: r.username || "", at: r.timestamp, own: String(r.username || "").toLowerCase() === own })) }));
    }
    return { id: m.id, text: m.caption || "", link: m.permalink || "", at: m.timestamp, image: m.media_type === "VIDEO" ? (m.thumbnail_url || "") : (m.media_url || ""), video: m.media_type === "VIDEO",
      comments_count: m.comments_count || 0, likes: m.like_count || 0, comments };
  }));
  return { own: a.username || "", posts };
}
// What One View shows with each LinkedIn post: its pictures (all of a multi-image post), a video's thumbnail, a document's
// file (One View draws its first page) or a shared article. Looked up in one batch call per kind, only for posts that
// have comments, because the Development tier allows few LinkedIn calls a day. Best effort: a post without them shows its text.
function liMediaRefs(p: any) {
  const c = p.content || {};
  if (c.media && c.media.id) return [String(c.media.id)];
  if (c.multiImage && Array.isArray(c.multiImage.images)) return c.multiImage.images.map((x: any) => String(x.id || "")).filter(Boolean).slice(0, 20);
  if (c.article && typeof c.article.thumbnail === "string") return [c.article.thumbnail];
  return [];
}
const LI_CACHE = new Map<string, { v: any; until: number }>();   // per running copy of this function only; nothing is stored
function liCached(k: string) { const x = LI_CACHE.get(k); return x && x.until > Date.now() ? x.v : undefined; }
function liKeep(k: string, v: any, ms: number) { if (LI_CACHE.size > 3000) LI_CACHE.clear(); LI_CACHE.set(k, { v, until: Date.now() + ms }); }
async function liBatch(path: string, ids: string[], token: string, key = (u: string) => encodeURIComponent(u)) {
  const out: Record<string, any> = {};
  for (let i = 0; i < ids.length; i += 50) {
    const part = ids.slice(i, i + 50);
    try {
      const d = await liJson(await li(`${path}?ids=List(${part.map(key).join(",")})`, token));
      Object.assign(out, d.results || {});
    } catch (_) {
      for (const u of part.slice(0, 5)) { try { out[u] = await liJson(await li(`${path}/${key(u)}`, token)); } catch (_) { /* skip */ } }
    }
  }
  return out;
}
async function liMedia(urns: string[], token: string) {
  const out: Record<string, any> = {}, need: Record<string, string[]> = { image: [], video: [], document: [] };
  for (const u of new Set(urns)) {
    const hit = liCached("m:" + u); if (hit) { out[u] = hit; continue; }
    const kind = (u.match(/^urn:li:(image|video|document):/) || [])[1]; if (kind) need[kind].push(u);
  }
  for (const [kind, path] of [["image", "images"], ["video", "videos"], ["document", "documents"]]) {
    if (!need[kind].length) continue;
    const res = await liBatch(path, need[kind], token);
    for (const [k, v] of Object.entries(res)) {
      const x: any = v, url = kind === "image" ? x.downloadUrl : kind === "video" ? x.thumbnail : x.downloadUrl;
      if (!url) continue;
      const m = { kind, url: String(url), w: x.width || 0, h: x.height || 0 };
      out[k] = m; out[decodeURIComponent(k)] = m;
      const exp = Number(x.downloadUrlExpiresAt || x.thumbnailExpiresAt || 0);
      liKeep("m:" + decodeURIComponent(k), m, Math.max(60e3, Math.min(6 * 3600e3, (exp || Date.now() + 3600e3) - Date.now() - 10 * 60e3)));
    }
  }
  return out;
}
// Commenters' names, shown in One View only and never saved
async function liPeople(personUrns: string[], token: string) {
  const out: Record<string, any> = {}, need: string[] = [];
  for (const u of new Set(personUrns)) { const hit = liCached("p:" + u); if (hit) out[u] = hit; else need.push(u); }
  if (need.length) {
    const res = await liBatch("people", need.map((u) => u.split(":").pop() || ""), token, (id) => `(id:${encodeURIComponent(id)})`);
    for (const v of Object.values(res)) {
      const x: any = v; if (!x || !x.id) continue;
      const first = String(x.localizedFirstName || "").trim(), last = String(x.localizedLastName || "").trim();
      const pr = { name: [first, last].filter(Boolean).join(" "), first, headline: String(x.localizedHeadline || "").slice(0, 160), profile: x.vanityName ? `https://www.linkedin.com/in/${x.vanityName}/` : "" };
      if (!pr.name) continue;
      out["urn:li:person:" + x.id] = pr; liKeep("p:urn:li:person:" + x.id, pr, 6 * 3600e3);
    }
  }
  return out;
}
function liCleanText(t: any) { return String(t || "").replace(/@\[([^\]]+)\]\(urn:li:[^)]+\)/g, "$1").replace(/\{hashtag\|\\#\|([^}]+)\}/g, "#$1").replace(/\\(.)/g, "$1"); }
async function liComments(limit: number, extras = true) {
  const a = await liAccount(); if (!a || !a.token) throw new Error("LinkedIn is not connected yet.");
  const token = await liToken(a), org = `urn:li:organization:${a.account_id}`;
  const list = await liJson(await li(`posts?author=${encodeURIComponent(org)}&q=author&count=${limit}&sortBy=LAST_MODIFIED`, token));
  const conv = (c: any) => ({ id: c.commentUrn || c.$URN || `urn:li:comment:(${c.object},${c.id})`, text: (c.message && c.message.text) || "", actor: String(c.actor || ""),
    user: String(c.actor || "") === org ? (a.username || "Our page") : String(c.actor || "").startsWith("urn:li:organization:") ? "A LinkedIn page" : "LinkedIn member",
    at: c.created && c.created.time ? new Date(c.created.time).toISOString() : "", likes: (c.likesSummary && c.likesSummary.totalLikes) || 0, own: String(c.actor || "") === org, object: c.object || "" });
  const posts = await Promise.all((list.elements || []).map(async (p: any) => {
    const urn = String(p.id || "");
    let comments: any[] = [], readErr = "";
    try {
      const d = await liJson(await li(`socialActions/${encodeURIComponent(urn)}/comments?count=50`, token));
      comments = await Promise.all((d.elements || []).filter((c: any) => !c.parentComment).map(async (c: any) => {
        const x: any = conv(c); x.replies = [];
        // Development tier allows 100 LinkedIn calls per person a day: only ask for replies when the comment has some
        const cs = c.commentsSummary || {}, n = cs.aggregatedTotalComments ?? cs.totalFirstLevelComments;
        if (n === 0) return x;
        try { const r = await liJson(await li(`socialActions/${encodeURIComponent(x.id)}/comments?count=50`, token)); x.replies = (r.elements || []).map(conv); } catch (_) { /* no replies */ }
        return x;
      }));
    } catch (e) { if (/403|not enough permissions|ACCESS_DENIED/i.test(String((e as Error).message))) throw e; readErr = String((e as Error).message || e).slice(0, 300); }
    const art = (p.content && p.content.article) || null;
    return { _raw: p, read_error: readErr || undefined, id: urn, text: liCleanText(p.commentary), link: `https://www.linkedin.com/feed/update/${urn}/`,
      at: p.publishedAt || p.createdAt ? new Date(p.publishedAt || p.createdAt).toISOString() : "", image: "", images: [] as string[], video: false, document: null as any,
      article: art ? { title: String(art.title || ""), url: String(art.source || ""), description: String(art.description || "").slice(0, 300) } : null,
      reshare: null as any, comments_count: comments.length, likes: 0, comments };
  }));
  if (extras) {
    const shown = posts.filter((x) => x.comments.length);
    // A reshare has no picture of its own: show the original post's text and picture
    const parents = [...new Set(shown.filter((x) => !liMediaRefs(x._raw).length && x._raw.reshareContext && x._raw.reshareContext.parent).map((x) => String(x._raw.reshareContext.parent)))];
    const par: Record<string, any> = {};
    if (parents.length) { const r = await liBatch("posts", parents, token); for (const [k, v] of Object.entries(r)) { par[k] = v; par[decodeURIComponent(k)] = v; } }
    const refOf = (x: any) => { const own = liMediaRefs(x._raw); if (own.length) return own; const pp = x._raw.reshareContext && par[String(x._raw.reshareContext.parent)]; return pp ? liMediaRefs(pp) : []; };
    try {
      const media = await liMedia(shown.flatMap(refOf), token);
      for (const x of shown) {
        const pp = x._raw.reshareContext && par[String(x._raw.reshareContext.parent)];
        if (pp) x.reshare = { text: liCleanText(pp.commentary), link: `https://www.linkedin.com/feed/update/${pp.id}/`, own: String(pp.author || "") === org };
        const src = pp && !liMediaRefs(x._raw).length ? pp : x._raw, c = (src && src.content) || {};
        const found = refOf(x).map((u) => media[u]).filter(Boolean);
        x.images = found.filter((m: any) => m.kind === "image").map((m: any) => m.url);
        const vid = found.find((m: any) => m.kind === "video"), doc = found.find((m: any) => m.kind === "document");
        x.image = x.images[0] || (vid ? vid.url : "");
        x.video = !!vid || String((c.media && c.media.id) || "").startsWith("urn:li:video:");
        if (doc || String((c.media && c.media.id) || "").startsWith("urn:li:document:")) x.document = { title: String((c.media && c.media.title) || "Document").trim(), url: doc ? doc.url : "" };
      }
    } catch (_) { /* posts still show their text */ }
    try {
      const ppl = await liPeople(shown.flatMap((x) => x.comments.flatMap((c: any) => [c, ...(c.replies || [])])).map((c: any) => c.actor).filter((u: string) => u.startsWith("urn:li:person:")), token);
      for (const x of shown) for (const c of x.comments) for (const y of [c, ...(c.replies || [])]) {
        const pr = ppl[y.actor]; if (pr) { y.user = pr.name; y.first = pr.first; y.headline = pr.headline; y.profile = pr.profile; }
      }
    } catch (_) { /* names stay "LinkedIn member" */ }
  }
  for (const x of posts) { delete (x as any)._raw; for (const c of x.comments) for (const y of [c, ...(c.replies || [])]) delete y.actor; }
  return { own: a.username || "", posts };
}

// Suggested replies: Gemini (free tier, GEMINI_API_KEY secret) when set, otherwise written from templates
const DEFAULT_GUIDE = "QNu Labs is an Indian quantum-safe security company (quantum key distribution, quantum random number generators, post-quantum cryptography). Voice: warm, confident, professional, never salesy. No emojis. Never quote prices, delivery dates or commitments. For sales, demos or partnerships invite them to send a direct message. For jobs point them to the careers page on our website. For complaints or negative comments stay calm, thank them, and offer to take it to a direct message.";
function templateReplies(comment: string, user: string, channel: string) {
  const c = comment.toLowerCase(), at = channel === "instagram" && user ? "@" + user + " " : "";
  let r: string[];
  if (/scam|fake|fraud|worst|useless|disappoint|terrible|not working|poor|complain|misleading|waste/.test(c))
    r = ["We are sorry to hear this and would like to understand more. Could you send us a direct message with the details so we can look into it?",
      "Thank you for telling us. We take this seriously; please message us directly and our team will get back to you.",
      "We hear you, and we want to put this right. Please share the details with us in a direct message."];
  else if (/\bjob|hiring|intern|career|opening|vacanc|resume|\bcv\b|fresher|apply/.test(c))
    r = ["Thank you for your interest in working with us. Current openings are listed on the careers page of our website.",
      "Glad to hear you would like to join QNu Labs. Please check the careers page on our website for open roles.",
      "Thanks for reaching out. Keep an eye on our careers page for openings that match your skills."];
  else if (/price|pricing|cost|quote|demo|buy|purchase|partner|collaborat|distribut|reseller|contact|interested|more info|details|\bdm\b/.test(c))
    r = ["Thank you for your interest. Please send us a direct message with your details and our team will connect with you.",
      "Great to hear from you. Drop us a direct message and the right person from our team will reach out.",
      "Thanks for asking. Message us directly with a little about your requirement and we will take it forward."];
  else if (/\?|\bhow\b|\bwhat\b|\bwhen\b|\bwhere\b|\bwhich\b|\bwhy\b|can you|does it|is it/.test(c))
    r = ["Good question. Send us a direct message and our team will share the details with you.",
      "Thanks for asking. We will be glad to explain more; please message us directly.",
      "Happy to help with that. Drop us a direct message and we will get back to you soon."];
  else if (/congrat|great|awesome|amazing|well done|proud|kudos|good work|impressive|excellent|nice|love|bravo|wow|fantastic|best wishes|all the best|superb|inspiring/.test(c))
    r = ["Thank you so much for the kind words. It means a lot to the whole team.",
      "Thank you for the support. We are building quantum-safe security for India and the world, and there is more to come.",
      "Really appreciate this. Thank you for being part of the journey."];
  else r = ["Thank you for engaging with our post.", "Thanks for sharing your thoughts with us.", "Appreciate you taking the time to comment. Stay tuned for more from QNu Labs."];
  if (channel === "instagram_dm") r = r.map((x) => x.replace(/Please send us a direct message with your details/g, "Please share your name, organisation and requirement here")
    .replace(/Drop us a direct message and/g, "Share a little about your requirement here and").replace(/Message us directly with/g, "Share")
    .replace(/Could you send us a direct message with the details/g, "Could you share the details here").replace(/please message us directly and/g, "please share the details here and")
    .replace(/Please share the details with us in a direct message/g, "Please share the details with us here").replace(/Send us a direct message and/g, "Share your question in a little more detail and")
    .replace(/please message us directly\./g, "please share a few more details.").replace(/Thank you for engaging with our post\./g, "Thank you for reaching out to QNu Labs.")
    .replace(/Thanks for sharing your thoughts with us\./g, "Thanks for your message. How can we help?").replace(/Appreciate you taking the time to comment\. Stay tuned for more from QNu Labs\./g, "Thank you for getting in touch. Our team will get back to you shortly."));
  return r.map((x) => at + x);
}
async function aiReplies(o: { channel: string; post: string; comment: string; user: string; guide: string }) {
  const key = Deno.env.get("GEMINI_API_KEY"); if (!key) return null;
  const dm = o.channel === "instagram_dm";
  const prompt = (dm ? [
    "You reply to direct messages sent to the Instagram business account of QNu Labs.",
    `Brand guidelines: ${o.guide}`,
    "Write exactly 3 different replies to the latest message from the customer, using the conversation so far:",
    "1. short and warm, 2. helpful and specific to what they asked, 3. a clear next step (for example sharing an email or asking for their requirement), only if it fits.",
    "Rules: reply in the same language as the customer; keep each under 600 characters; no emojis, no hashtags, no @mentions; never invent facts, prices, dates, email addresses, phone numbers or promises; if details are needed, ask for them politely; if the message is spam or abusive, write polite neutral replies.",
    `CONVERSATION (oldest first):\n${o.post.slice(0, 4000)}`,
    `LATEST MESSAGE from ${o.user || "the customer"}:\n${o.comment.slice(0, 1000)}`,
  ] : [
    `You write replies to comments on ${o.channel === "linkedin" ? "a LinkedIn company page" : o.channel === "youtube" ? "videos on the YouTube channel" : "an Instagram business account"} for QNu Labs.`,
    `Brand guidelines: ${o.guide}`,
    "Write exactly 3 different replies to the comment below:",
    "1. short and warm,",
    "2. helpful, adding one relevant point from the post,",
    "3. a clear next step (for example a direct message), only if it fits; otherwise another warm reply.",
    `Rules: reply in the same language as the comment; ${o.channel === "instagram" ? `start each reply with @${o.user}; keep each under 220 characters` : "keep each under 400 characters; do not use @mentions"}; no emojis, no hashtags; never invent facts, prices, dates or promises; do not argue; if the comment is spam or abusive, write polite neutral replies.`,
    `${o.channel === "youtube" ? "VIDEO TITLE" : "POST"}:\n${o.post.slice(0, 1500)}`,
    `COMMENT by ${o.user || "a follower"}:\n${o.comment.slice(0, 1000)}`,
  ]).join("\n");
  const models = [Deno.env.get("GEMINI_MODEL") || "gemini-flash-latest", "gemini-flash-lite-latest", "gemini-2.5-flash"];
  let last = "";
  for (const m of models) {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`, {
      method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.7, responseMimeType: "application/json", responseSchema: { type: "ARRAY", items: { type: "STRING" } } } }),
    });
    const d: any = await r.json().catch(() => ({}));
    if (!r.ok) { last = (d.error && d.error.message) || String(r.status); if (r.status === 404 || r.status === 400) continue; break; }
    try {
      const txt = d.candidates[0].content.parts.map((p: any) => p.text || "").join("");
      const arr = JSON.parse(txt); if (Array.isArray(arr) && arr.length) return { replies: arr.slice(0, 3).map((x: unknown) => String(x).trim()), model: m };
    } catch (_) { last = "unreadable answer"; }
  }
  throw new Error("AI suggestion failed: " + last);
}

// ── Post suggestions: 3 versions of our own post for one channel, written by Gemini; a person picks one and publishes ──
const POST_GUIDE_DEFAULT = "QNu Labs is an Indian deep-tech company building quantum-safe security: quantum key distribution (QKD), quantum random number generators (QRNG) and post-quantum cryptography (PQC). Audience: CISOs, CIOs and security leaders in banking, government, defence, telecom and critical infrastructure, plus partners, investors and engineers. Voice: confident, expert and clear; specific rather than hyped; no buzzword stacking, no clickbait, no exclamation-mark selling.";
const SUG_CH: Record<string, { name: string; rules: string; versions: string[]; max: number }> = {
  linkedin: { name: "LinkedIn (company page)", max: 3000,
    rules: "LinkedIn shows about the first 210 characters before 'see more', so the first one or two lines must make a busy security leader want to read on. Use short paragraphs with blank lines between them. Put the link on its own line near the end. Put 3 to 5 hashtags on the last line.",
    versions: ["Sharper: the same content with a stronger opening line and tighter wording", "Insight-led: opens with the problem or the 'why it matters' for the reader, then the news", "Concise: about 500 to 700 characters, only the essentials"] },
  x: { name: "X (the account has X Premium, so long posts are allowed)", max: 25000,
    rules: "There is no length limit to worry about (up to 25,000 characters): do not shorten the post to fit a character count, and keep all of its content. Open with a strong first line. Use line breaks between ideas. Keep the link. Use at most 3 hashtags. No threads: each version is one post.",
    versions: ["Sharper: the full post with a stronger opening line and tighter wording", "Insight-led: the full post, opening with the problem or why it matters for the reader, then the news", "Conversational: the full post in a more direct, conversational X style"] },
  ig_post: { name: "Instagram (feed post caption)", max: 2200,
    rules: "Instagram shows about the first 125 characters before 'more', so start with the hook. Links in captions are not clickable: never put a URL in the caption; if there is a link, say 'Link in bio.' instead. Use short lines and blank lines. Put 5 to 10 relevant hashtags at the very end, starting with the ones supplied. Stay under 2,200 characters.",
    versions: ["Hook-first: a strong first line, then the story in short lines", "Explainer: a short plain-language explanation of why this matters, for a wider audience", "Short: 2 to 4 lines plus a call to action"] },
};
async function aiPostVersions(o: { channel: string; text: string; link: string; hashtags: string; guide: string }) {
  const key = Deno.env.get("GEMINI_API_KEY"); if (!key) return null;
  const C = SUG_CH[o.channel];
  const prompt = [
    `You are the social media editor at QNu Labs. Rewrite the company's post below for ${C.name}.`,
    `About the company and its voice: ${o.guide}`,
    "Write exactly 3 different versions:",
    ...C.versions.map((v, i) => `${i + 1}. ${v}.`),
    `Channel rules: ${C.rules}`,
    "Strict rules for every version:",
    "- Keep every fact exactly as in the original: names, numbers, percentages, dates, product names, places, partners and quotes. Do not add any fact, figure, customer, partner, date, price, award or claim that is not in the original.",
    "- If the original has a link, keep it exactly as written (except on Instagram, where it becomes 'Link in bio.').",
    "- Write in the same language as the original. Indian English spelling. No emojis unless the original uses them. No @mentions unless they are in the original.",
    `- Each version must be under ${C.max} characters.`,
    "- Make each version a finished post that can be published as it is: no placeholders, no notes, no quotation marks around the post.",
    "For each version return: name (2 to 3 words), note (under 12 words, what is different about it), text (the full post).",
    `HASHTAGS SUPPLIED: ${o.hashtags || "(none)"}`,
    `LINK: ${o.link || "(none)"}`,
    `ORIGINAL POST:\n${o.text.slice(0, 6000)}`,
  ].join("\n");
  const models = [Deno.env.get("GEMINI_MODEL") || "gemini-flash-latest", "gemini-2.5-flash", "gemini-flash-lite-latest"];
  let last = "";
  for (const m of models) {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`, {
      method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.8, responseMimeType: "application/json",
          responseSchema: { type: "ARRAY", items: { type: "OBJECT", properties: { name: { type: "STRING" }, note: { type: "STRING" }, text: { type: "STRING" } }, required: ["name", "note", "text"] } } } }),
    });
    const d: any = await r.json().catch(() => ({}));
    if (!r.ok) { last = (d.error && d.error.message) || String(r.status); if ([404, 400, 429, 500, 503].includes(r.status)) continue; break; }
    try {
      const txt = d.candidates[0].content.parts.map((p: any) => p.text || "").join("");
      const arr = JSON.parse(txt);
      if (Array.isArray(arr) && arr.length) return { versions: checkVersions(arr, o), model: m };
    } catch (_) { last = "unreadable answer"; }
  }
  throw new Error(/quota|rate|exhausted|429/i.test(last) ? "The free Gemini limit is used up for now. Try again in a minute (or tomorrow if the daily limit is reached)." : "AI suggestion failed: " + last);
}
// Guard rails on what came back: right length, link kept, and any number that is not in the original is pointed out
function checkVersions(arr: any[], o: { channel: string; text: string; link: string }) {
  const C = SUG_CH[o.channel], src = o.text + " " + o.link;
  const nums = (t: string) => (t.replace(/https?:\/\/\S+/g, " ").replace(/#\w+/g, " ").match(/\d[\d,.]*%?/g) || []).map((n) => n.replace(/[.,]+$/, "").replace(/,/g, ""));
  const have = new Set(nums(src));
  const xLen = (t: string) => t.replace(/https?:\/\/\S+/g, "x".repeat(23)).length;
  return arr.slice(0, 3).map((v: any) => {
    let text = String(v.text || "").trim().replace(/^["“]|["”]$/g, "");
    if (o.channel === "ig_post") text = text.replace(/https?:\/\/\S+/g, "").replace(/[ \t]+\n/g, "\n").trim();
    else if (o.link && !text.includes(o.link)) text = text.replace(/(\n\s*#[^\n]*)?$/, (tags) => `\n\n${o.link}${tags || ""}`);
    const len = o.channel === "x" ? xLen(text) : text.length;
    const added = [...new Set(nums(text).filter((n) => !have.has(n)))];
    return { name: String(v.name || "").slice(0, 40), note: String(v.note || "").slice(0, 120), text, length: len, too_long: len > C.max,
      check: added.length ? `Check these figures, they are not in your post: ${added.slice(0, 5).join(", ")}` : "" };
  }).filter((v) => v.text);
}

// ── Instagram direct messages ──
// Two ways in, both without a Facebook Page:
//  1. Business system-user token (Unified login, graph.facebook.com) with instagram_manage_messages: the main Instagram connection.
//  2. Instagram-login token (graph.instagram.com) with instagram_business_manage_messages: kept separately as channel instagram_dm.
const IGL = "https://graph.instagram.com/v24.0";
const FBM = "https://graph.facebook.com/" + (Deno.env.get("META_DM_VERSION") || "v24.0");
type DM = { a: any; channel: string; base: string; fb: boolean; igId: string; own: string; token: string };
async function dmAccount(): Promise<DM | null> {
  const rows = await (await rest("social_accounts?channel=eq.instagram_dm&select=*")).json();
  const dm = Array.isArray(rows) && rows[0] && rows[0].token ? rows[0] : null;
  const a = dm || await account();
  if (!a || !a.token) return null;
  const fb = String(a.account_id || "").startsWith("fb|");
  const x: DM = { a, channel: dm ? "instagram_dm" : "instagram", base: fb ? FBM : IGL, fb, igId: String(a.account_id).replace(/^fb\|/, ""), own: String(a.username || "").toLowerCase(), token: a.token };
  x.token = await dmToken(x);
  return x;
}
async function dmToken(x: DM) {
  const a = x.a; if (x.fb) return a.token;                       // system-user tokens do not expire
  if (Date.now() - new Date(a.token_set_at || 0).getTime() < 20 * 86400e3) return a.token;
  try {
    const d = await (await fetch(`https://graph.instagram.com/refresh_access_token?grant_type=ig_refresh_token&access_token=${encodeURIComponent(a.token)}`)).json();
    if (d.access_token) {
      await rest("social_accounts", { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify([{ channel: x.channel, account_id: a.account_id, username: a.username,
        token: d.access_token, token_set_at: new Date().toISOString(), expires_at: new Date(Date.now() + (Number(d.expires_in) || 5184000) * 1000).toISOString() }]) });
      return d.access_token;
    }
  } catch (_) { /* keep the old one */ }
  return a.token;
}
async function igl(path: string, token: string, init: RequestInit = {}, base = IGL) {
  const r = await fetch(`${base}/${path}`, { ...init, headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...((init.headers as Record<string, string>) || {}) } });
  const d: any = await r.json().catch(() => ({}));
  if (!r.ok || d.error) {
    const m = metaErr(d, r.status);
    if (/permission|not authorized|\(#10\)|\(#200\)|\(#3\)|2534041/i.test(m)) throw new Error("Instagram did not allow access to messages. Make a new OneView Publisher token with instagram_manage_messages ticked and paste it under Connections → Instagram → Update token, and check that Allow access to messages is on in the Instagram app. (" + m + ")");
    throw new Error("Instagram: " + m);
  }
  return d;
}
const dmCall = (x: DM, path: string, init: RequestInit = {}) => igl(path, x.token, init, x.base);
async function pool<T, R>(items: T[], n: number, fn: (x: T) => Promise<R>) {
  const out: R[] = new Array(items.length); let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k]); } }));
  return out;
}
// Tries each form of the conversations call and keeps the first that returns anything; diag says what each one gave.
async function dmConversations(x: DM, n: number) {
  const tries = x.fb ? [`${x.igId}/conversations?platform=instagram&limit=${n}`, `${x.igId}/conversations?limit=${n}`, `${x.igId}/conversations?platform=instagram&folder=pending&limit=${n}`]
    : [`me/conversations?platform=instagram&limit=${n}`, `me/conversations?limit=${n}`];
  const diag: string[] = []; let firstErr: unknown = null, anyOk = false, seen: Record<string, any> = {};
  for (const t of tries) {
    try {
      const d = await dmCall(x, t); const rows = (d.data || []) as any[]; anyOk = true;
      diag.push(`${t.split("?")[1].replace(/&?limit=\d+/, "") || "default"}: ${rows.length}`);
      rows.forEach((r) => { if (r && r.id && !seen[r.id]) seen[r.id] = r; });
    } catch (e) { firstErr = firstErr || e; diag.push(`${t.split("?")[1].replace(/&?limit=\d+/, "") || "default"}: ${String((e as Error).message || e).slice(0, 160)}`); }
  }
  if (!anyOk && firstErr) throw firstErr;
  if (!Object.keys(seen).length && x.fb) {
    // nothing came back: show which permissions the stored token really has, and which Instagram accounts it is assigned to
    try { const p = await dmCall(x, "me/permissions"); diag.push("token permissions: " + ((p.data || []).filter((r: any) => r.status === "granted").map((r: any) => r.permission).join(", ") || "none listed")); }
    catch (e) { diag.push("token permissions: " + String((e as Error).message || e).slice(0, 120)); }
    try { const a = await dmCall(x, "me/assigned_instagram_accounts"); diag.push("assigned Instagram accounts: " + ((a.data || []).map((r: any) => (r.username ? "@" + r.username + " " : "") + r.id).join(", ") || "none")); }
    catch (e) { diag.push("assigned Instagram accounts: " + String((e as Error).message || e).slice(0, 120)); }
    try { const m = await dmCall(x, "me?fields=id,name"); diag.push("token belongs to: " + (m.name || m.id)); } catch (_) { /* skip */ }
  }
  return { list: Object.values(seen) as any[], diag };
}
const MSG_FIELDS = "id,created_time,from,to,message,attachments";
async function dmMessages(x: DM, convId: string) {
  let msgs: any[] = [];
  const d = await dmCall(x, `${convId}?fields=messages.limit(20){${MSG_FIELDS}}`).catch(() => null);
  if (d && d.messages && Array.isArray(d.messages.data) && d.messages.data.some((m: any) => m.from)) msgs = d.messages.data;
  else {
    const ids = ((await dmCall(x, `${convId}?fields=messages`)).messages || {}).data || [];
    msgs = (await pool(ids.slice(0, 20), 4, async (m: any) => await dmCall(x, `${m.id}?fields=${MSG_FIELDS}`).catch(() => null))).filter(Boolean);
  }
  return msgs.map((m: any) => {
    const fromId = String((m.from && m.from.id) || ""), fromName = String((m.from && m.from.username) || "");
    const mine = fromId === x.igId || (!!x.own && fromName.toLowerCase() === x.own);
    const att = ((m.attachments && m.attachments.data) || []).map((z: any) => (z.image_data && z.image_data.url) || (z.video_data && z.video_data.url) || z.file_url || "").filter(Boolean);
    return { id: m.id, at: m.created_time, text: m.message || "", mine, from: fromName, from_id: fromId,
      to_id: String((((m.to && m.to.data) || [])[0] || {}).id || ""), attachments: att };
  }).sort((a: any, b: any) => String(a.at).localeCompare(String(b.at)));
}
async function dmProfile(x: DM, igsid: string) {
  try { return await dmCall(x, `${igsid}?fields=name,username,profile_pic,follower_count,is_user_follow_business,is_business_follow_user,is_verified_user`); }
  catch (_) { try { return await dmCall(x, `${igsid}?fields=name,username,profile_pic,is_user_follow_business`); } catch (_) { return {}; } }
}
async function dmThread(x: DM, conv: { id: string; updated_time?: string }) {
  const msgs = await dmMessages(x, conv.id);
  const other = (msgs.find((m: any) => !m.mine) || {}) as any;
  const otherId = other.from_id || ((msgs.find((m: any) => m.mine) || {}) as any).to_id || "";
  const p: any = otherId ? await dmProfile(x, otherId) : {};
  const lastTheirs = [...msgs].reverse().find((m: any) => !m.mine), last = msgs[msgs.length - 1];
  const weReplied = msgs.some((m: any) => m.mine);
  return { id: conv.id, updated: conv.updated_time || (last && last.at) || "", user_id: otherId, username: p.username || other.from || "", name: p.name || "", pic: p.profile_pic || "",
    followers: p.follower_count ?? null, follows_us: p.is_user_follow_business ?? null, we_follow: p.is_business_follow_user ?? null, verified: !!p.is_verified_user,
    request: p.is_user_follow_business === false && !weReplied, awaiting: !!(last && !last.mine),
    window_until: lastTheirs ? new Date(new Date(lastTheirs.at).getTime() + 24 * 3600e3).toISOString() : null, messages: msgs };
}

// ── YouTube ──
async function ytBinary(action: string, url: URL, req: Request, user: { email: string }) {
  try {
    const t = await Y.ytToken(rest);
    if (!Y.canPublish(t.scope)) return json({ error: "The YouTube sign-in only allows reading. Press Connect YouTube under Social Media → Connections and allow managing videos." }, 403);
    const bytes = new Uint8Array(await req.arrayBuffer());
    if (action === "yt_chunk") {
      const start = Number(req.headers.get("x-start") || "0"), total = Number(req.headers.get("x-total") || "0");
      const r: any = await Y.sendPiece(t.token, req.headers.get("x-upload-url") || "", start, total, start < 0 ? null : bytes);
      if (r.done) await log({ post_id: Number(url.searchParams.get("post_id")) || null, channel: "youtube", status: "posted", by_email: user.email, permalink: `https://youtu.be/${r.video.id}`, message: ("Uploaded: " + (r.video.title || "") + " (" + (r.video.privacy || "") + ")").slice(0, 500) });
      return json({ ok: true, ...r });
    }
    const vid = url.searchParams.get("video") || "";
    if (!vid) return json({ error: "Which video?" }, 400);
    if (action === "yt_thumb") { await Y.setThumbnail(t.token, vid, bytes, req.headers.get("content-type") || "image/jpeg"); return json({ ok: true }); }
    if (action === "yt_caption") { await Y.addCaption(t.token, vid, url.searchParams.get("lang") || "en", url.searchParams.get("name") || "", bytes); return json({ ok: true }); }
    return json({ error: "Unknown action" }, 400);
  } catch (e) { return json({ error: String((e as Error).message || e), retry: !!(e as any).retry }, 500); }
}
async function ytAction(body: any, user: { email: string }) {
  try {
    if (body.action === "yt_status") {
      try {
        const t = await Y.ytToken(rest);
        const a = await Y.ytAccount(rest), aud = await (await rest("social_settings?key=in.(yt_audited,yt_footer)&select=key,value")).json();
        const set: Record<string, string> = {}; (Array.isArray(aud) ? aud : []).forEach((r: any) => set[r.key] = r.value);
        return json({ ok: true, connected: true, channel: t.title, channel_id: t.ch, since: a && a.token_set_at, canPublish: Y.canPublish(t.scope), audited: set.yt_audited === "yes", footer: set.yt_footer || "" });
      } catch (e) { return json({ ok: true, connected: false, error: String((e as Error).message || e) }); }
    }
    const t = await Y.ytToken(rest);
    if (body.action === "yt_meta") return json({ ok: true, ...(await Y.meta(t.token)) });
    if (body.action === "yt_videos") return json({ ok: true, ...(await Y.listVideos(t.token, String(body.uploads || ""), String(body.page || ""))) });
    if (!Y.canPublish(t.scope)) return json({ error: "The YouTube sign-in only allows reading. Press Connect YouTube under Social Media → Connections and allow managing videos." }, 403);
    if (body.action === "yt_upload_start") {
      const m = body.meta || {};
      if (!String(m.title || "").trim()) return json({ error: "Add a title." }, 400);
      const size = Number(body.size) || 0; if (!size) return json({ error: "Pick a video file." }, 400);
      return json({ ok: true, upload: await Y.startUpload(t.token, m, size, String(body.mime || "video/*")) });
    }
    if (body.action === "yt_after_upload") return json({ ok: true, playlists: await Y.addToPlaylists(t.token, String(body.video || ""), Array.isArray(body.playlists) ? body.playlists : []) });
    if (body.action === "yt_update") {
      const v = await Y.updateVideo(t.token, body.meta || {});
      const pl = Array.isArray(body.playlists) && body.playlists.length ? await Y.addToPlaylists(t.token, v.id, body.playlists) : [];
      await log({ channel: "youtube", status: "posted", by_email: user.email, permalink: `https://youtu.be/${v.id}`, message: ("Details updated: " + v.title).slice(0, 500) });
      return json({ ok: true, video: v, playlists: pl });
    }
    if (body.action === "yt_playlist_create") {
      const title = String(body.title || "").trim().slice(0, 150); if (!title) return json({ error: "Name the playlist." }, 400);
      const p = await Y.yt(t.token, "playlists?part=snippet,status", { method: "POST", body: JSON.stringify({ snippet: { title, description: String(body.description || "").slice(0, 5000) }, status: { privacyStatus: ["public", "unlisted", "private"].includes(body.privacy) ? body.privacy : "public" } }) });
      return json({ ok: true, playlist: { id: p.id, title: p.snippet.title, count: 0 } });
    }
    return json({ error: "Unknown action" }, 400);
  } catch (e) {
    if (body.action === "yt_update") await log({ channel: "youtube", status: "failed", by_email: user.email, message: String((e as Error).message || e).slice(0, 500) });
    return json({ error: String((e as Error).message || e) }, 500);
  }
}

// Publishing, used by the Publish button and by scheduled posts (schedule_tick)
async function pubLinkedIn(body: any) {
  const a = await liAccount(); if (!a || !a.token) throw new Error("LinkedIn is not connected yet.");
  const token = await liToken(a), author = `urn:li:organization:${a.account_id}`;
  const post: Record<string, unknown> = { author, commentary: liText(body.text), visibility: "PUBLIC",
    distribution: { feedDistribution: "MAIN_FEED", targetEntities: [], thirdPartyDistributionChannels: [] }, lifecycleState: "PUBLISHED", isReshareDisabledByAuthor: false };
  if (body.video) {   // a video uploaded and processed beforehand (li_video_upload / li_video_status)
    if (!/^urn:li:video:[A-Za-z0-9_-]+$/.test(String(body.video))) throw new Error("Unknown video.");
    post.content = { media: { id: String(body.video), title: String(body.title || "").slice(0, 200) } };
  } else if (body.media_url && body.media_type !== "video") {
    const init = await liJson(await li("images?action=initializeUpload", token, { method: "POST", body: JSON.stringify({ initializeUploadRequest: { owner: author } }) }));
    const bytes = await (await fetch(body.media_url)).arrayBuffer();
    const up = await fetch(init.value.uploadUrl, { method: "PUT", headers: { Authorization: `Bearer ${token}` }, body: bytes });
    if (!up.ok) throw new Error("LinkedIn image upload failed (" + up.status + ")");
    post.content = { media: { id: init.value.image, altText: String(body.alt || "").slice(0, 300) } };
  }
  const r = await li("posts", token, { method: "POST", body: JSON.stringify(post) });
  if (!r.ok) await liJson(r);
  const urn = r.headers.get("x-restli-id") || r.headers.get("x-linkedin-id") || "";
  const permalink = urn ? `https://www.linkedin.com/feed/update/${urn}/` : "";
  return { permalink };
}

async function pubX(body: any) {
  const a = await xAccount(); if (!a || !a.refresh_token) throw new Error("X is not connected yet.");
  const text = String(body.text || "").trim(); if (!text && !body.media_url) throw new Error("Nothing to post.");
  const token = await xToken(a);
  const post: Record<string, unknown> = { text };
  if (body.media_id) {   // a video uploaded and processed beforehand (x_video_upload / x_video_status)
    if (!/^\d{5,30}$/.test(String(body.media_id))) throw new Error("Unknown video.");
    post.media = { media_ids: [String(body.media_id)] };
  } else if (body.media_url && body.media_type !== "video") {
    const mr = await fetch(String(body.media_url));
    if (!mr.ok) throw new Error("Could not read the image (" + mr.status + ")");
    const bytes = new Uint8Array(await mr.arrayBuffer());
    if (bytes.length > 5 * 1024 * 1024) throw new Error("X accepts images up to 5 MB. Use a smaller image.");
    let mt = (mr.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    if (!/^image\/(jpeg|png|gif|webp)$/.test(mt)) { const ext = String(body.media_url).split("?")[0].split(".").pop()!.toLowerCase(); mt = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", gif: "image/gif", webp: "image/webp" }[ext] || "image/jpeg"; }
    const up = await xJson(await xApi("media/upload", token, { method: "POST", body: JSON.stringify({ media: b64(bytes), media_category: mt === "image/gif" ? "tweet_gif" : "tweet_image", media_type: mt }) }));
    const mid = (up.data && (up.data.id || up.data.media_id)) || up.media_id_string;
    if (!mid) throw new Error("X did not return an id for the image.");
    post.media = { media_ids: [String(mid)] };
  }
  const r = await xJson(await xApi("tweets", token, { method: "POST", body: JSON.stringify(post) }));
  const id = r.data && r.data.id;
  const permalink = id ? `https://x.com/${a.username || "i"}/status/${id}` : "";
  return { permalink };
}

async function pubInstagram(body: any) {
  const a = await account(); if (!a || !a.token) throw new Error("Instagram is not connected yet.");
  const token = await freshToken(a), kind = body.kind === "story" ? "story" : "post", isVideo = body.media_type === "video";
  if (!body.media_url) throw new Error("Instagram needs an image or video.");
  const p: Record<string, string> = {};
  if (kind === "story") p.media_type = "STORIES"; else if (isVideo) p.media_type = "REELS";
  if (isVideo) p.video_url = body.media_url; else p.image_url = body.media_url;
  if (kind === "post" && body.caption) p.caption = String(body.caption).slice(0, 2200);
  const uid = String(a.account_id).replace(/^fb\|/, "");
  const c = await igPost(`${uid}/media`, p, token);
  // Videos are processed by Instagram first: wait up to about 2 minutes
  for (let i = 0; i < 40; i++) {
    const s = await igGet(`${c.id}?fields=status_code`, token);
    if (!s.status_code || s.status_code === "FINISHED") break;
    if (s.status_code === "ERROR" || s.status_code === "EXPIRED") throw new Error("Instagram could not process the media (" + s.status_code + ").");
    await new Promise((r) => setTimeout(r, 3000));
  }
  const pub = await igPost(`${uid}/media_publish`, { creation_id: c.id }, token);
  let permalink = ""; try { permalink = (await igGet(`${pub.id}?fields=permalink`, token)).permalink || ""; } catch (_) {}
  return { id: pub.id, permalink, kind };
}
// ── Scheduled posts (Social Media → Scheduled, from an Excel sheet): every 5 minutes, post what is due ──
// Each row is one channel of one post. A row is claimed (scheduled → posting) before posting, so it can never go out twice.
// A row left in "posting" for 15 minutes (the run stopped half-way) is marked failed, not retried: it may already be live.
async function scheduleTick() {
  const nowIso = new Date().toISOString(), out: any[] = [];
  const stuck = await (await rest(`social_schedule?status=eq.posting&updated_at=lt.${encodeURIComponent(new Date(Date.now() - 15 * 60e3).toISOString())}&select=id`)).json();
  for (const r of Array.isArray(stuck) ? stuck : []) await rest(`social_schedule?id=eq.${r.id}&status=eq.posting`, { method: "PATCH", headers: { Prefer: "return=minimal" },
    body: JSON.stringify({ status: "failed", error: "Posting did not finish. Check the channel before trying again: it may have gone out.", updated_at: nowIso }) });
  const due = await (await rest(`social_schedule?status=eq.scheduled&run_at=lte.${encodeURIComponent(nowIso)}&order=run_at.asc&limit=8&select=*`)).json();
  for (const row of Array.isArray(due) ? due : []) {
    const claim = await (await rest(`social_schedule?id=eq.${row.id}&status=eq.scheduled`, { method: "PATCH", headers: { Prefer: "return=representation" },
      body: JSON.stringify({ status: "posting", attempts: (row.attempts || 0) + 1, updated_at: new Date().toISOString() }) })).json();
    if (!Array.isArray(claim) || !claim.length) continue;
    const by = "scheduled by " + (row.created_by || "One View"), ch = row.channel === "instagram" ? "ig_post" : row.channel;
    try {
      const b = { text: row.text || "", caption: row.text || "", media_url: row.media_url || "", media_type: row.media_type || "image", alt: row.title || "", kind: "post" };
      const r = row.channel === "linkedin" ? await pubLinkedIn(b) : row.channel === "x" ? await pubX(b) : await pubInstagram(b);
      await rest(`social_schedule?id=eq.${row.id}`, { method: "PATCH", headers: { Prefer: "return=minimal" },
        body: JSON.stringify({ status: "posted", permalink: r.permalink || "", posted_at: new Date().toISOString(), error: null, updated_at: new Date().toISOString() }) });
      await log({ post_id: null, channel: ch, status: "posted", by_email: by, permalink: r.permalink || "" });
      out.push({ id: row.id, ok: true });
    } catch (e) {
      const msg = String((e as Error).message || e).slice(0, 500);
      await rest(`social_schedule?id=eq.${row.id}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ status: "failed", error: msg, updated_at: new Date().toISOString() }) });
      await log({ post_id: null, channel: ch, status: "failed", by_email: by, message: msg });
      if (row.created_by_id) {
        const name = { linkedin: "LinkedIn", x: "X", instagram: "Instagram" }[String(row.channel)] || row.channel;
        try { await rest("notifications", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ user_id: row.created_by_id, title: `Scheduled ${name} post failed`,
          message: `${row.title || "Row " + row.row_no}: ${msg}`.slice(0, 400), type: "error", module: "social" }) }); } catch (_) { /* the Scheduled tab shows it */ }
      }
      out.push({ id: row.id, ok: false, error: msg });
    }
  }
  return { ok: true, due: Array.isArray(due) ? due.length : 0, results: out };
}
async function log(row: Record<string, unknown>) { await rest("social_post_log", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify([row]) }); }

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  const url = new URL(req.url), bin = url.searchParams.get("action") || "";
  let body: any = {}; if (!bin) { try { body = await req.json(); } catch (_) {} }
  const bearer = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  if (!bin && body.action === "schedule_tick" && await isService(bearer)) {
    const bg = (globalThis as any).EdgeRuntime;
    if (bg && bg.waitUntil && !body.wait) { bg.waitUntil(scheduleTick().catch(() => {})); return json({ ok: true, background: true }); }
    try { return json(await scheduleTick()); } catch (e) { return json({ error: String((e as Error).message || e) }, 500); }
  }
  if (!bin && (body.action === "auto_reply_tick" || body.action === "tick") && await isService(bearer)) {
    const bg = (globalThis as any).EdgeRuntime;
    if (bg && bg.waitUntil && !body.wait) { bg.waitUntil(autoReplyTick().catch(() => {})); return json({ ok: true, background: true }); }
    try { return json(await autoReplyTick()); } catch (e) { return json({ error: String((e as Error).message || e) }, 500); }
  }
  if (!bin && body.action === "reply_link") {
    try {
      const L: any = await replyLinkLoad(String(body.t || ""));
      if (L.error) return json({ error: L.error }, 404);
      const r = L.r, view = { comment: r.comment_text, post_text: r.post_text, post_link: r.post_link, type: r.comment_type, suggested: r.suggested, options: r.options || [], recipient: r.recipient,
        expires_at: r.expires_at, expired: L.expired, done: L.done };
      if (!body.do) return json({ ok: true, ...view });
      if (L.done) return json({ error: (L.done.result === "replied" ? "Already answered" : "Already handled") + (L.done.used_by ? " by " + L.done.used_by : "") + ".", ...view }, 409);
      if (L.expired) return json({ error: "This link has expired. Reply from One View instead.", ...view }, 410);
      const now = new Date().toISOString();
      // claim the comment first, so two reviewers pressing at the same moment cannot both post
      const claim = await (await rest(`social_reply_requests?comment_id=eq.${encodeURIComponent(r.comment_id)}&used_at=is.null`, { method: "PATCH",
        body: JSON.stringify({ used_at: now, used_by: r.recipient, result: body.do === "skip" ? "no reply needed" : "posting" }) })).json();
      if (!Array.isArray(claim) || !claim.some((x: any) => x.id === r.id)) return json({ error: "Someone else has just handled this comment.", ...view }, 409);
      if (body.do === "skip") {
        await setState({ comment_id: r.comment_id, channel: "linkedin", post_ref: r.post_id, status: "done", by_email: r.recipient + " (email)" });
        return json({ ok: true, result: "no reply needed" });
      }
      const msg = String(body.message || "").trim().slice(0, 1250);
      if (!msg) { await rest(`social_reply_requests?comment_id=eq.${encodeURIComponent(r.comment_id)}`, { method: "PATCH", body: JSON.stringify({ used_at: null, used_by: null, result: null }) }); return json({ error: "Write a reply first." }, 400); }
      try {
        await liPostReply(r.comment_id, r.object || r.post_id, msg);
      } catch (e) {
        await rest(`social_reply_requests?comment_id=eq.${encodeURIComponent(r.comment_id)}`, { method: "PATCH", body: JSON.stringify({ used_at: null, used_by: null, result: null }) });
        return json({ error: String((e as Error).message || e) }, 502);
      }
      await rest(`social_reply_requests?comment_id=eq.${encodeURIComponent(r.comment_id)}`, { method: "PATCH", body: JSON.stringify({ result: "replied" }) });
      await setState({ comment_id: r.comment_id, channel: "linkedin", post_ref: r.post_id, status: "replied", reply_text: msg, comment_text: r.comment_text, by_email: r.recipient + " (email)" });
      await log({ channel: "li_reply", status: "posted", by_email: r.recipient, permalink: r.post_link || "", message: ("Reply from the review email: " + msg).slice(0, 500) });
      return json({ ok: true, result: "replied" });
    } catch (e) { return json({ error: String((e as Error).message || e) }, 500); }
  }
  if (!bin && body.action === "suggest_post") {   // anyone who writes posts in One View
    const who = await signedInUser(bearer);
    if (!who) return json({ error: "Please sign in to One View again." }, 401);
    const ch = String(body.channel || ""); if (!SUG_CH[ch]) return json({ error: "Unknown channel" }, 400);
    const text = String(body.text || "").trim(); if (text.length < 20) return json({ error: "Write the post first (at least a sentence)." }, 400);
    if (!Deno.env.get("GEMINI_API_KEY")) return json({ ok: false, needs_key: true, error: "AI suggestions are not set up yet: an Admin needs to add a free Gemini key (see Social Media, Connections)." });
    const g = await (await rest("social_settings?key=eq.post_guidelines&select=value")).json();
    const guide = (Array.isArray(g) && g[0] && String(g[0].value || "").trim()) || POST_GUIDE_DEFAULT;
    try {
      const r = await aiPostVersions({ channel: ch, text, link: String(body.link || "").trim(), hashtags: String(body.hashtags || "").trim(), guide });
      return json({ ok: true, model: r && r.model, versions: (r && r.versions) || [] });
    } catch (e) { return json({ error: String((e as Error).message || e).slice(0, 300) }, 502); }
  }
  const user = await adminUser(bearer);
  if (!user) return json({ error: "Only Admin and CMO can do this." }, 401);
  if (bin) return await ytBinary(bin, url, req, user);
  // A post's picture or document passed through One View, for browsers that block LinkedIn's or Instagram's
  // picture servers (tracking protection in Edge, Firefox, Brave, or a blocker extension). Only those servers.
  if (body.action === "media") {
    const okHost = (h: string) => /(^|\.)(licdn\.com|cdninstagram\.com|fbcdn\.net|ytimg\.com)$/.test(h);
    let u: URL; try { u = new URL(String(body.url || "")); } catch (_) { return json({ error: "Not a picture address." }, 400); }
    if (u.protocol !== "https:" || !okHost(u.hostname)) return json({ error: "Only pictures from LinkedIn, Instagram or YouTube." }, 400);
    const r = await fetch(u.toString());
    if (!r.ok || !okHost(new URL(r.url).hostname)) return json({ error: `The picture could not be loaded (${r.status}).` }, 502);
    const ct = r.headers.get("content-type") || "application/octet-stream";
    if (!/^(image\/|application\/pdf|application\/octet-stream|binary\/octet-stream)/i.test(ct)) return json({ error: "That address is not a picture or document." }, 415);
    if (Number(r.headers.get("content-length") || 0) > 40e6) return json({ error: "Too large to show." }, 413);
    return new Response(r.body, { headers: { ...CORS, "Content-Type": ct, "Cache-Control": "private, max-age=3600" } });
  }
  try {
    if (String(body.action || "").startsWith("yt_")) return await ytAction(body, user);
    if (body.action === "status") {
      const a = await account();
      const ai = !!Deno.env.get("GEMINI_API_KEY");
      return json({ instagram: a && a.token ? { connected: true, username: a.username, account_id: a.account_id, expires_at: a.expires_at, ai } : { connected: false, ai } });
    }
    if (body.action === "ig_connect") {
      let token = String(body.token || "").trim(); if (!token) return json({ error: "Paste the Instagram access token." }, 400);
      // A short-lived token can be swapped for a 60-day one if the app secret is set as a Supabase secret
      const secret = Deno.env.get("IG_APP_SECRET");
      let expires = new Date(Date.now() + 60 * 86400e3).toISOString();
      if (secret) {
        try {
          const d = await (await fetch(`https://graph.instagram.com/access_token?grant_type=ig_exchange_token&client_secret=${encodeURIComponent(secret)}&access_token=${encodeURIComponent(token)}`)).json();
          if (d.access_token) { token = d.access_token; expires = new Date(Date.now() + (Number(d.expires_in) || 5184000) * 1000).toISOString(); }
        } catch (_) { /* use the token as given */ }
      }
      // 1) Instagram-login token
      try {
        IG = IGB;
        const me = await igGet("me?fields=user_id,username,account_type", token);
        await save({ account_id: String(me.user_id || me.id), username: me.username || "", token, token_set_at: new Date().toISOString(), expires_at: expires });
        return json({ ok: true, username: me.username, account_type: me.account_type || "" });
      } catch (_) { /* try the business-portfolio route */ }
      // 2) System-user token from the business portfolio: needs the Instagram account ID
      IG = FBB;
      const igId = String(body.ig_account_id || "").replace(/\D/g, "");
      if (!igId) return json({ error: "This looks like a business (system-user) token. Also paste the Instagram account ID from Business Settings → Accounts → Instagram accounts." }, 400);
      const ig = await igGet(`${igId}?fields=id,username`, token);
      await save({ account_id: "fb|" + ig.id, username: ig.username || "", token, token_set_at: new Date().toISOString(), expires_at: null });
      return json({ ok: true, username: ig.username, account_type: "BUSINESS" });
    }
    if (body.action === "x_status") {
      const a = await xAccount(), configured = !!(Deno.env.get("X_CLIENT_ID") && Deno.env.get("X_CLIENT_SECRET"));
      return json({ configured, connected: !!(a && a.refresh_token), username: a ? a.username : "", name: a && a.extra ? a.extra.name || "" : "", since: a ? a.token_set_at : null });
    }
    if (body.action === "x_auth_url") {
      const id = Deno.env.get("X_CLIENT_ID"); if (!id) return json({ error: "Add X_CLIENT_ID and X_CLIENT_SECRET in Supabase secrets first." }, 400);
      const ch = String(body.code_challenge || ""); if (!/^[A-Za-z0-9_-]{43,128}$/.test(ch)) return json({ error: "Missing sign-in check code. Refresh One View and try again." }, 400);
      const q = new URLSearchParams({ response_type: "code", client_id: id, redirect_uri: X_REDIRECT, scope: X_SCOPES, state: String(body.state || ""), code_challenge: ch, code_challenge_method: "S256" });
      return json({ url: "https://x.com/i/oauth2/authorize?" + q.toString() });
    }
    if (body.action === "x_exchange") {
      const d = await xTokenCall({ grant_type: "authorization_code", code: String(body.code || ""), redirect_uri: X_REDIRECT, code_verifier: String(body.code_verifier || "") });
      const x = xExp(d);
      const me = await xJson(await xApi("users/me", x.token));
      const u = me.data || {};
      if (!u.id) return json({ error: "X did not say which account signed in." }, 400);
      await xSave({ ...x, account_id: String(u.id), username: String(u.username || ""), extra: { name: u.name || "" } });
      return json({ ok: true, username: u.username, name: u.name });
    }
    if (body.action === "x_disconnect") {
      const a = await xAccount();
      for (const t of [a && a.refresh_token, a && a.token].filter(Boolean)) {
        try { await fetch("https://api.x.com/2/oauth2/revoke", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", Authorization: xBasic() },
          body: new URLSearchParams({ token: String(t), client_id: Deno.env.get("X_CLIENT_ID") || "" }) }); } catch (_) { /* removed below anyway */ }
      }
      await rest("social_accounts?channel=eq.x", { method: "DELETE" });
      return json({ ok: true });
    }
    if (body.action === "x_video_upload") {   // chunked upload (X API v2): initialize, append parts of up to 4 MB, finalize
      const a = await xAccount(); if (!a || !a.refresh_token) return json({ error: "X is not connected yet." }, 400);
      const token = await xToken(a), info = await mediaInfo(String(body.media_url || ""));
      const mt = info.type === "video/quicktime" || /\.mov(\?|$)/i.test(String(body.media_url)) ? "video/quicktime" : "video/mp4";
      const init = await xJson(await xApi("media/upload/initialize", token, { method: "POST", body: JSON.stringify({ media_type: mt, total_bytes: info.size, media_category: "tweet_video" }) }));
      const id = String((init.data && init.data.id) || ""); if (!id) throw new Error("X did not start the video upload.");
      const CH = 4 * 1024 * 1024;
      for (let i = 0, first = 0; first < info.size; i++, first += CH) {
        const part = await mediaPart(String(body.media_url), first, Math.min(first + CH, info.size) - 1);
        const fd = new FormData(); fd.append("segment_index", String(i)); fd.append("media", new Blob([part], { type: "application/octet-stream" }), "part" + i);
        const r = await fetch(`https://api.x.com/2/media/upload/${id}/append`, { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: fd });
        if (!r.ok) await xJson(r);
      }
      const fin = await xJson(await fetch(`https://api.x.com/2/media/upload/${id}/finalize`, { method: "POST", headers: { Authorization: `Bearer ${token}` } }));
      const pi = (fin.data && fin.data.processing_info) || null;
      return json({ ok: true, media_id: id, state: pi ? pi.state : "succeeded", wait: pi ? Number(pi.check_after_secs) || 3 : 0 });
    }
    if (body.action === "x_video_status") {
      const a = await xAccount(); if (!a || !a.refresh_token) return json({ error: "X is not connected yet." }, 400);
      const id = String(body.media_id || ""); if (!/^\d{5,30}$/.test(id)) return json({ error: "Unknown video." }, 400);
      const d = await xJson(await xApi(`media/upload?command=STATUS&media_id=${id}`, await xToken(a)));
      const pi = (d.data && d.data.processing_info) || {};
      return json({ ok: true, state: pi.state || "succeeded", wait: Number(pi.check_after_secs) || 3, progress: pi.progress_percent || null,
        error: pi.error ? (pi.error.message || pi.error.name || "X could not process the video") : "" });
    }
    if (body.action === "x_publish") {
      const r = await pubX(body);
      await log({ post_id: body.post_id || null, channel: "x", status: "posted", by_email: user.email, permalink: r.permalink });
      return json({ ok: true, permalink: r.permalink });
    }
    if (body.action === "li_status") {
      const a = await liAccount(), configured = !!(Deno.env.get("LINKEDIN_CLIENT_ID") && Deno.env.get("LINKEDIN_CLIENT_SECRET"));
      return json({ configured, connected: !!(a && a.token), org: a ? a.username : "", org_id: a ? a.account_id : "", expires_at: a ? a.expires_at : null, orgs: a && a.extra ? a.extra.orgs || [] : [] });
    }
    if (body.action === "li_auth_url") {
      const id = Deno.env.get("LINKEDIN_CLIENT_ID"); if (!id) return json({ error: "Add LINKEDIN_CLIENT_ID and LINKEDIN_CLIENT_SECRET in Supabase secrets first." }, 400);
      const q = new URLSearchParams({ response_type: "code", client_id: id, redirect_uri: LI_REDIRECT, state: String(body.state || ""), scope: LI_SCOPES });
      return json({ url: "https://www.linkedin.com/oauth/v2/authorization?" + q.toString() });
    }
    if (body.action === "li_exchange") {
      const d = await liTokenCall({ grant_type: "authorization_code", code: String(body.code || ""), redirect_uri: LI_REDIRECT });
      const x = liExp(d);
      // pages this person administers
      const acl = await liJson(await li("organizationAcls?q=roleAssignee&role=ADMINISTRATOR&state=APPROVED", x.token));
      const orgs: { id: string; name: string }[] = [];
      for (const e of (acl.elements || []).slice(0, 20)) {
        const id = String(e.organization || e.organizationTarget || "").split(":").pop() || "";
        if (!id) continue;
        let name = id; try { const o = await liJson(await li(`organizations/${id}`, x.token)); name = o.localizedName || id; } catch (_) {}
        orgs.push({ id, name });
      }
      if (!orgs.length) return json({ error: "This LinkedIn login is not an admin of any company page." }, 400);
      const pick = orgs.find((o) => /qnu/i.test(o.name)) || orgs[0];
      await liSave({ ...x, account_id: pick.id, username: pick.name, extra: { orgs } });
      return json({ ok: true, org: pick.name, orgs });
    }
    if (body.action === "li_pick_org") {
      const a = await liAccount(); if (!a) return json({ error: "LinkedIn is not connected." }, 400);
      const o = ((a.extra || {}).orgs || []).find((x: any) => x.id === String(body.org_id)); if (!o) return json({ error: "Unknown page." }, 400);
      await liSave({ account_id: o.id, username: o.name }); return json({ ok: true, org: o.name });
    }
    if (body.action === "li_disconnect") { await rest("social_accounts?channel=eq.linkedin", { method: "DELETE" }); return json({ ok: true }); }
    if (body.action === "li_video_upload") {   // Videos API: initialize, upload each 4 MB part, finalize with the parts' ETags
      const a = await liAccount(); if (!a || !a.token) return json({ error: "LinkedIn is not connected yet." }, 400);
      const token = await liToken(a), author = `urn:li:organization:${a.account_id}`, url = String(body.media_url || ""), info = await mediaInfo(url);
      if (info.size < 75 * 1024) return json({ error: "LinkedIn needs a video of at least 75 KB." }, 400);
      const init = await liJson(await li("videos?action=initializeUpload", token, { method: "POST",
        body: JSON.stringify({ initializeUploadRequest: { owner: author, fileSizeBytes: info.size, uploadCaptions: false, uploadThumbnail: false } }) }));
      const v = init.value || {}, etags: string[] = [];
      for (const [i, p] of (v.uploadInstructions || []).entries()) {
        const part = await mediaPart(url, Number(p.firstByte), Number(p.lastByte));
        const r = await fetch(p.uploadUrl, { method: "PUT", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/octet-stream" }, body: part });
        if (!r.ok) throw new Error(`LinkedIn video upload failed at part ${i + 1} (${r.status})`);
        etags.push(r.headers.get("etag") || "");
      }
      await liJson(await li("videos?action=finalizeUpload", token, { method: "POST",
        body: JSON.stringify({ finalizeUploadRequest: { video: v.video, uploadToken: v.uploadToken || "", uploadedPartIds: etags } }) }));
      return json({ ok: true, video: v.video });
    }
    if (body.action === "li_video_status") {
      const a = await liAccount(); if (!a || !a.token) return json({ error: "LinkedIn is not connected yet." }, 400);
      const v = String(body.video || ""); if (!/^urn:li:video:[A-Za-z0-9_-]+$/.test(v)) return json({ error: "Unknown video." }, 400);
      const d = await liJson(await li(`videos/${encodeURIComponent(v)}`, await liToken(a)));
      return json({ ok: true, status: d.status || "", error: d.processingFailureReason || "" });
    }
    if (body.action === "li_publish") {
      const r = await pubLinkedIn(body);
      await log({ post_id: body.post_id || null, channel: "linkedin", status: "posted", by_email: user.email, permalink: r.permalink });
      return json({ ok: true, permalink: r.permalink });
    }
    if (body.action === "dm_status") {
      const x = await dmAccount();
      if (!x) return json({ connected: false, ai: !!Deno.env.get("GEMINI_API_KEY") });
      let ok = true, error = "";
      try { await dmConversations(x, 1); } catch (e) { ok = false; error = String((e as Error).message || e); }
      return json({ connected: true, ok, error, via: x.channel, kind: x.fb ? "system" : "instagram", username: x.a.username || "", ai: !!Deno.env.get("GEMINI_API_KEY") });
    }
    if (body.action === "dm_connect") {
      let token = String(body.token || "").trim(); if (!token) return json({ error: "Paste the Instagram-login access token." }, 400);
      const secret = Deno.env.get("IG_APP_SECRET");
      let expires = new Date(Date.now() + 60 * 86400e3).toISOString();
      if (secret) {
        try {
          const d = await (await fetch(`https://graph.instagram.com/access_token?grant_type=ig_exchange_token&client_secret=${encodeURIComponent(secret)}&access_token=${encodeURIComponent(token)}`)).json();
          if (d.access_token) { token = d.access_token; expires = new Date(Date.now() + (Number(d.expires_in) || 5184000) * 1000).toISOString(); }
        } catch (_) { /* use as given */ }
      }
      let me: any;
      try { me = await igl("me?fields=user_id,username", token); }
      catch (_) { return json({ error: "This is not an Instagram-login token. A business (system-user) token goes in Update token above instead." }, 400); }
      const main = await account();
      if (main && main.username && me.username && String(main.username).toLowerCase() !== String(me.username).toLowerCase())
        return json({ error: `This token is for @${me.username}, but One View posts as @${main.username}. Generate it while logged in as @${main.username}.` }, 400);
      await rest("social_accounts", { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify([{ channel: "instagram_dm",
        account_id: String(me.user_id || me.id), username: me.username || "", token, token_set_at: new Date().toISOString(), expires_at: expires }]) });
      try { await igl("me/conversations?platform=instagram&limit=1", token); }
      catch (e) { return json({ ok: true, username: me.username, warning: String((e as Error).message || e) }); }
      return json({ ok: true, username: me.username });
    }
    if (body.action === "dm_disconnect") { await rest("social_accounts?channel=eq.instagram_dm", { method: "DELETE" }); return json({ ok: true }); }
    if (body.action === "dm_list") {
      const x = await dmAccount(); if (!x) return json({ error: "Instagram is not connected yet." }, 400);
      const n = Math.min(Math.max(parseInt(body.limit, 10) || 20, 1), 40);
      const { list, diag } = await dmConversations(x, n);
      const threads = await pool(list, 3, async (c: any) => { try { return await dmThread(x, c); } catch (e) { return { id: c.id, updated: c.updated_time, error: String((e as Error).message || e), messages: [] }; } });
      threads.sort((a: any, b: any) => String(b.updated).localeCompare(String(a.updated)));
      return json({ ok: true, own: x.a.username || "", ai: !!Deno.env.get("GEMINI_API_KEY"), threads, diag: [`via ${x.fb ? "business token" : "Instagram-login token"} (${x.base.replace("https://", "")})`, ...diag] });
    }
    if (body.action === "dm_thread") {
      const x = await dmAccount(); if (!x) return json({ error: "Instagram is not connected yet." }, 400);
      return json({ ok: true, thread: await dmThread(x, { id: String(body.conversation_id || "") }) });
    }
    if (body.action === "dm_send") {
      const x = await dmAccount(); if (!x) return json({ error: "Instagram is not connected yet." }, 400);
      const text = String(body.text || "").trim(), to = String(body.recipient_id || "");
      if (!text || !to) return json({ error: "Write a message first." }, 400);
      if (new TextEncoder().encode(text).length > 1000) return json({ error: "Instagram allows up to 1000 bytes per message (about 1000 English characters). Shorten it or send it in two parts." }, 400);
      try {
        const d = await dmCall(x, `${x.igId}/messages`, { method: "POST", body: JSON.stringify({ recipient: { id: to }, message: { text } }) });
        await log({ channel: "ig_dm", status: "posted", by_email: user.email, message: (`To @${String(body.username || to)}: ` + text).slice(0, 500) });
        return json({ ok: true, id: d.message_id || "" });
      } catch (e) {
        let m = String((e as Error).message || e);
        if (/outside of allowed window|24 hour|2534022/i.test(m)) m = "Instagram only allows replies from apps within 24 hours of the person's last message. Reply from the Instagram app instead. (" + m + ")";
        await log({ channel: "ig_dm", status: "failed", by_email: user.email, message: m.slice(0, 500) });
        return json({ error: m }, 500);
      }
    }
    if (body.action === "dm_suggest") {
      const g = await (await rest("social_settings?key=eq.reply_guidelines&select=value")).json();
      const guide = (Array.isArray(g) && g[0] && String(g[0].value || "").trim()) || DEFAULT_GUIDE;
      const hist = (Array.isArray(body.messages) ? body.messages : []).slice(-10).map((m: any) => `${m.mine ? "QNu Labs" : (body.user || "Customer")}: ${String(m.text || "").slice(0, 600)}`).join("\n");
      const lastTheirs = String(body.last || "");
      const o = { channel: "instagram_dm", post: hist, comment: lastTheirs, user: String(body.user || ""), guide };
      // Private messages go to the AI only when an admin has switched that on (free-tier AI may keep the text)
      const on = await (await rest("social_settings?key=eq.ai_for_messages&select=value")).json();
      if (!(Array.isArray(on) && on[0] && on[0].value === "on")) return json({ ok: true, source: "template", replies: templateReplies(lastTheirs, o.user, "instagram_dm") });
      try { const ai = await aiReplies(o); if (ai) return json({ ok: true, source: "ai", model: ai.model, replies: ai.replies }); }
      catch (e) { return json({ ok: true, source: "template", note: String((e as Error).message || e).slice(0, 200), replies: templateReplies(lastTheirs, o.user, "instagram_dm") }); }
      return json({ ok: true, source: "template", replies: templateReplies(lastTheirs, o.user, "instagram_dm") });
    }
    if (body.action === "review_check_now") {   // run the 4-hourly check now: automatic replies, then the review email
      try { return json(await autoReplyTick()); } catch (e) { return json({ error: String((e as Error).message || e) }, 500); }
    }
    if (body.action === "comments") {
      const ch = chOf(body.channel), limit = Math.min(Math.max(parseInt(body.limit, 10) || 12, 1), 30);
      try {
        let r: any;
        if (ch === "youtube") { const t = await Y.ytToken(rest); r = await Y.ytComments(t.token, t.ch, t.title, limit); }
        else r = ch === "linkedin" ? await liComments(limit) : await igComments(limit);
        const ids: string[] = []; r.posts.forEach((p: any) => p.comments.forEach((c: any) => ids.push(c.id)));
        const st = await commentState(ids);
        const rules = await loadRules();
        r.posts.forEach((p: any) => p.comments.forEach((c: any) => { const s = st[c.id]; if (s) { c.state = s.status; c.state_by = s.by_email; c.state_at = s.at; } if (!c.own) c.cat = classify(c.text, rules); }));
        if (ch === "linkedin" && ids.length) {   // which comments were emailed to the reviewers
          const em: Record<string, any> = {};
          for (let i = 0; i < ids.length; i += 60) {
            const q = ids.slice(i, i + 60).map((x) => `"${x.replace(/"/g, "")}"`).join(",");
            const rows = await (await rest(`social_reply_requests?comment_id=in.(${encodeURIComponent(q)})&select=comment_id,created_at,recipient`)).json();
            if (Array.isArray(rows)) rows.forEach((x: any) => { const e = em[x.comment_id] || (em[x.comment_id] = { at: x.created_at, to: [] }); e.to.push(x.recipient); });
          }
          r.posts.forEach((p: any) => p.comments.forEach((c: any) => { if (em[c.id]) c.emailed = em[c.id]; }));
        }
        return json({ ok: true, channel: ch, ai: ch !== "linkedin" && !!Deno.env.get("GEMINI_API_KEY"), rules: rules.map((x) => ({ id: x.id, label: x.label, reply: x.reply, auto: !!x.auto, keywords: x.keywords || [], approved_by: x.approved_by || "", approved_at: x.approved_at || "" })), ...r });
      } catch (e) { return json({ error: permHelp(e, ch) }, 500); }
    }
    if (body.action === "reply") {
      const ch = chOf(body.channel), msg = String(body.message || "").trim(), cid = String(body.comment_id || "");
      if (!msg || !cid) return json({ error: "Write a reply first." }, 400);
      const logCh = ch === "linkedin" ? "li_reply" : ch === "youtube" ? "yt_reply" : "ig_reply";
      try {
        let rid = "";
        if (ch === "youtube") {
          const t = await Y.ytToken(rest);
          rid = (await Y.yt(t.token, "comments?part=snippet", { method: "POST", body: JSON.stringify({ snippet: { parentId: cid, textOriginal: msg.slice(0, 10000) } }) })).id || "";
        } else if (ch === "instagram") {
          const a = await account(); if (!a || !a.token) return json({ error: "Instagram is not connected yet." }, 400);
          rid = (await igPost(`${cid}/replies`, { message: msg.slice(0, 2200) }, await freshToken(a))).id || "";
        } else {
          rid = await liPostReply(cid, String(body.object || body.post_id || ""), msg);
        }
        await setState({ comment_id: cid, channel: ch, post_ref: String(body.post_id || ""), status: "replied", reply_text: msg, comment_text: String(body.comment_text || "").slice(0, 2000), by_email: user.email });
        await log({ channel: logCh, status: "posted", by_email: user.email, permalink: String(body.link || ""), message: ("Reply: " + msg).slice(0, 500) });
        return json({ ok: true, id: rid });
      } catch (e) {
        await log({ channel: logCh, status: "failed", by_email: user.email, permalink: String(body.link || ""), message: String((e as Error).message || e).slice(0, 500) });
        return json({ error: permHelp(e, ch) }, 500);
      }
    }
    if (body.action === "hide_comment" && body.channel === "youtube") {
      const t = await Y.ytToken(rest);
      try { await Y.yt(t.token, `comments/setModerationStatus?id=${encodeURIComponent(String(body.comment_id))}&moderationStatus=${body.hide === false ? "published" : "heldForReview"}`, { method: "POST" }); }
      catch (e) { return json({ error: String((e as Error).message || e) }, 500); }
      await setState({ comment_id: String(body.comment_id), channel: "youtube", status: body.hide === false ? "" : "hidden", by_email: user.email });
      return json({ ok: true });
    }
    if (body.action === "delete_reply" && body.channel === "youtube") {
      const t = await Y.ytToken(rest);
      try { await Y.yt(t.token, `comments?id=${encodeURIComponent(String(body.comment_id))}`, { method: "DELETE" }); } catch (e) { return json({ error: String((e as Error).message || e) }, 500); }
      await log({ channel: "yt_reply", status: "deleted", by_email: user.email, message: "Reply deleted" });
      if (body.parent_id) await setState({ comment_id: String(body.parent_id), channel: "youtube", status: "", by_email: user.email });
      return json({ ok: true });
    }
    if (body.action === "hide_comment") {
      const a = await account(); if (!a || !a.token) return json({ error: "Instagram is not connected yet." }, 400);
      try { await igPost(String(body.comment_id), { hide: body.hide === false ? "false" : "true" }, await freshToken(a)); }
      catch (e) { return json({ error: permHelp(e, "instagram") }, 500); }
      await setState({ comment_id: String(body.comment_id), channel: "instagram", status: body.hide === false ? "" : "hidden", by_email: user.email });
      return json({ ok: true });
    }
    if (body.action === "delete_reply") {
      const a = await account(); if (!a || !a.token) return json({ error: "Instagram is not connected yet." }, 400);
      const r = await fetch(`${IG}/${encodeURIComponent(String(body.comment_id))}?access_token=${encodeURIComponent(await freshToken(a))}`, { method: "DELETE" });
      const d: any = await r.json().catch(() => ({})); if (!r.ok || d.error) return json({ error: permHelp(new Error((d.error && d.error.message) || String(r.status)), "instagram") }, 500);
      await log({ channel: "ig_reply", status: "deleted", by_email: user.email, message: "Reply deleted" });
      if (body.parent_id) await setState({ comment_id: String(body.parent_id), channel: "instagram", status: "", by_email: user.email });
      return json({ ok: true });
    }
    if (body.action === "mark_comment") {
      await setState({ comment_id: String(body.comment_id), channel: chOf(body.channel), status: body.status === "done" ? "done" : "", by_email: user.email });
      return json({ ok: true });
    }
    if (body.action === "suggest_replies") {
      const ch = chOf(body.channel);
      const o = { channel: ch, post: String(body.post_text || ""), comment: String(body.comment || ""), user: String(body.user || "").replace(/^@/, ""), guide: "" };
      const g = await (await rest("social_settings?key=eq.reply_guidelines&select=value")).json();
      o.guide = (Array.isArray(g) && g[0] && String(g[0].value || "").trim()) || DEFAULT_GUIDE;
      if (ch === "linkedin") {
        const rules = await loadRules(), cat = classify(o.comment, rules), rule = rules.find((x) => x.id === cat);
        const approved = rule && rule.reply ? [fillReply(rule.reply, o.user, ch)] : [];
        return json({ ok: true, source: "approved", type: cat, type_label: rule ? rule.label : "", replies: [...approved, ...templateReplies(o.comment, o.user, ch)].slice(0, 3) });
      }
      try { const ai = await aiReplies(o); if (ai) return json({ ok: true, source: "ai", model: ai.model, replies: ai.replies }); }
      catch (e) { return json({ ok: true, source: "template", note: String((e as Error).message || e).slice(0, 200), replies: templateReplies(o.comment, o.user, ch) }); }
      return json({ ok: true, source: "template", replies: templateReplies(o.comment, o.user, ch) });
    }
    if (body.action === "guide_default") return json({ ok: true, guide: DEFAULT_GUIDE, post_guide: POST_GUIDE_DEFAULT });
    if (body.action === "ig_disconnect") { await rest("social_accounts?channel=eq.instagram", { method: "DELETE" }); return json({ ok: true }); }
    if (body.action === "ig_publish") {
      const r = await pubInstagram(body), kind = r.kind;
      await log({ post_id: body.post_id || null, channel: kind === "story" ? "ig_story" : "ig_post", status: "posted", by_email: user.email, permalink: r.permalink });
      return json({ ok: true, id: r.id, permalink: r.permalink });
    }
    return json({ error: "Unknown action" }, 400);
  } catch (e) {
    if (body.action === "li_publish") await log({ post_id: body.post_id || null, channel: "linkedin", status: "failed", by_email: user.email, message: String((e as Error).message || e).slice(0, 500) });
    if (body.action === "x_publish") await log({ post_id: body.post_id || null, channel: "x", status: "failed", by_email: user.email, message: String((e as Error).message || e).slice(0, 500) });
    if (body.action === "ig_publish") await log({ post_id: body.post_id || null, channel: body.kind === "story" ? "ig_story" : "ig_post", status: "failed", by_email: user.email, message: String((e as Error).message || e).slice(0, 500) });
    return json({ error: String((e as Error).message || e) }, 500);
  }
});
