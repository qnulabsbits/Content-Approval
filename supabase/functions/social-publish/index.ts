// social-publish: posts to Instagram for One View's Social Media module (Instagram API with Instagram Login, no Facebook Page needed).
// Actions (Admin / CMO only): status, ig_connect {token}, ig_disconnect, ig_publish {kind: "post"|"story", media_url, media_type: "image"|"video", caption, post_id}
// The Instagram token is kept in public.social_accounts (no client access) and refreshed automatically after 30 days.
const SUPA_URL = Deno.env.get("SUPABASE_URL") || "";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const IGB = "https://graph.instagram.com/v23.0", FBB = "https://graph.facebook.com/v23.0";
// Two kinds of token work: an Instagram-login token (graph.instagram.com) or a Meta system-user token from a business
// portfolio (graph.facebook.com, never expires). The account row remembers which one (base).
let IG = IGB;
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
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
async function igGet(path: string, token: string) {
  const r = await fetch(`${IG}/${path}${path.includes("?") ? "&" : "?"}access_token=${encodeURIComponent(token)}`);
  const d = await r.json(); if (!r.ok || d.error) throw new Error("Instagram: " + ((d.error && d.error.message) || r.status)); return d;
}
async function igPost(path: string, params: Record<string, string>, token: string) {
  const r = await fetch(`${IG}/${path}`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ ...params, access_token: token }) });
  const d = await r.json(); if (!r.ok || d.error) throw new Error("Instagram: " + ((d.error && (d.error.error_user_msg || d.error.message)) || r.status)); return d;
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
// ── LinkedIn (Community Management API, company page) ──
// Secrets: LINKEDIN_CLIENT_ID, LINKEDIN_CLIENT_SECRET. Optional LINKEDIN_VERSION (YYYYMM).
const LI_REDIRECT = Deno.env.get("LINKEDIN_REDIRECT_URL") || "https://oneview.qnulabs.in/linkedin-callback.html";
const LI_VER = Deno.env.get("LINKEDIN_VERSION") || "202610";
const LI_SCOPES = "w_organization_social r_organization_social rw_organization_admin";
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

async function log(row: Record<string, unknown>) { await rest("social_post_log", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify([row]) }); }

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  let body: any = {}; try { body = await req.json(); } catch (_) {}
  const user = await adminUser((req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, ""));
  if (!user) return json({ error: "Only Admin and CMO can do this." }, 401);
  try {
    if (body.action === "status") {
      const a = await account();
      return json({ instagram: a && a.token ? { connected: true, username: a.username, account_id: a.account_id, expires_at: a.expires_at } : { connected: false } });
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
    if (body.action === "li_publish") {
      const a = await liAccount(); if (!a || !a.token) return json({ error: "LinkedIn is not connected yet." }, 400);
      const token = await liToken(a), author = `urn:li:organization:${a.account_id}`;
      const post: Record<string, unknown> = { author, commentary: liText(body.text), visibility: "PUBLIC",
        distribution: { feedDistribution: "MAIN_FEED", targetEntities: [], thirdPartyDistributionChannels: [] }, lifecycleState: "PUBLISHED", isReshareDisabledByAuthor: false };
      if (body.media_url && body.media_type !== "video") {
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
      await log({ post_id: body.post_id || null, channel: "linkedin", status: "posted", by_email: user.email, permalink });
      return json({ ok: true, permalink });
    }
    if (body.action === "ig_disconnect") { await rest("social_accounts?channel=eq.instagram", { method: "DELETE" }); return json({ ok: true }); }
    if (body.action === "ig_publish") {
      const a = await account(); if (!a || !a.token) return json({ error: "Instagram is not connected yet." }, 400);
      const token = await freshToken(a), kind = body.kind === "story" ? "story" : "post", isVideo = body.media_type === "video";
      if (!body.media_url) return json({ error: "Instagram needs an image or video." }, 400);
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
      await log({ post_id: body.post_id || null, channel: kind === "story" ? "ig_story" : "ig_post", status: "posted", by_email: user.email, permalink });
      return json({ ok: true, id: pub.id, permalink });
    }
    return json({ error: "Unknown action" }, 400);
  } catch (e) {
    if (body.action === "li_publish") await log({ post_id: body.post_id || null, channel: "linkedin", status: "failed", by_email: user.email, message: String((e as Error).message || e).slice(0, 500) });
    if (body.action === "ig_publish") await log({ post_id: body.post_id || null, channel: body.kind === "story" ? "ig_story" : "ig_post", status: "failed", by_email: user.email, message: String((e as Error).message || e).slice(0, 500) });
    return json({ error: String((e as Error).message || e) }, 500);
  }
});
