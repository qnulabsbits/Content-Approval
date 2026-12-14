// daily-brief-mail: picks up the day's CI brief from the private GitHub repo,
// stores it in daily_briefs (shown in One View) and emails the .docx from the One View mailbox.
//
// POST body:
//   { action: "send", final?: true }              service role only (pg_cron at 07:50 and 07:55 IST)
//   { action: "send_now", date?: "YYYY-MM-DD", resend?: true, test_to?: "<address>", cc?: "<a@qnulabs.com, b@qnulabs.com>" }   admin / cmo
//   { action: "unsub_info", token }  and  { action: "unsub_confirm", token }   public (the Unsubscribe page in the email footer)
// Secrets: GITHUB_BRIEFS_TOKEN (read-only, this repo only), optional GITHUB_BRIEFS_REPO,
//          ONEVIEW_FROM_EMAIL (the sending mailbox),
//          ONEVIEW_MS_TENANT_ID / ONEVIEW_MS_CLIENT_ID / ONEVIEW_MS_CLIENT_SECRET.

const SUPA_URL = Deno.env.get("SUPABASE_URL") || "";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const GH_TOKEN = Deno.env.get("GITHUB_BRIEFS_TOKEN") || "";
const GH_REPO = Deno.env.get("GITHUB_BRIEFS_REPO") || "qnulabsbits/oneview-briefs";
const MS_TENANT_ID = Deno.env.get("ONEVIEW_MS_TENANT_ID") || "";
const MS_CLIENT_ID = Deno.env.get("ONEVIEW_MS_CLIENT_ID") || "";
const MS_CLIENT_SECRET = Deno.env.get("ONEVIEW_MS_CLIENT_SECRET") || "";
const SEND_FROM = Deno.env.get("ONEVIEW_FROM_EMAIL") || "";
const APP_URL = (Deno.env.get("ONEVIEW_APP_URL") || "https://oneview.qnulabs.in").replace(/\/$/, "");
const ALLOWED_DOMAINS = (Deno.env.get("ONEVIEW_ALLOWED_DOMAINS") || "qnulabs.com").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);

const LOGO_B64 = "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";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
const esc = (s: unknown) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const unsubLink = (token: string) => (token ? `${APP_URL}/unsubscribe.html?t=${encodeURIComponent(token)}` : "");
const unsubFoot = (token: string) => (token ? ` <a href="${esc(unsubLink(token))}" style="color:#6E7178">Unsubscribe</a> from this daily brief.` : "");
function parseList(v: unknown): string[] {
  return String(v || "").toLowerCase().split(/[,;\s]+/).filter((x) => /^[^@\s]+@[^@\s]+$/.test(x));
}
const maskEmail = (e: string) => { const [u, d] = String(e).split("@"); return (u || "").slice(0, 2) + "***@" + (d || ""); };

async function rest(path: string, opts: RequestInit = {}) {
  return await fetch(`${SUPA_URL}/rest/v1/${path}`, {
    ...opts,
    headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}`, "Content-Type": "application/json", Prefer: "return=representation", ...((opts.headers as Record<string, string>) || {}) },
  });
}
async function isServiceRoleToken(token: string) {
  if (!token || !SUPA_URL) return false;
  try {
    const r = await fetch(`${SUPA_URL}/auth/v1/admin/users?per_page=1`, { headers: { apikey: token, Authorization: `Bearer ${token}` } });
    return r.ok;
  } catch (_) { return false; }
}
async function adminUser(token: string) {
  if (!token) return null;
  try {
    const r = await fetch(`${SUPA_URL}/auth/v1/user`, { headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${token}` } });
    if (!r.ok) return null;
    const u = await r.json();
    if (!u || !u.id) return null;
    const rows = await (await rest(`user_profiles?id=eq.${encodeURIComponent(u.id)}&select=role&limit=1`)).json();
    const role = Array.isArray(rows) && rows[0] ? rows[0].role : "";
    return role === "admin" || role === "cmo" ? { id: u.id, email: String(u.email || "").toLowerCase() } : null;
  } catch (_) { return null; }
}
async function graphToken() {
  const r = await fetch(`https://login.microsoftonline.com/${MS_TENANT_ID}/oauth2/v2.0/token`, {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: MS_CLIENT_ID, client_secret: MS_CLIENT_SECRET, scope: "https://graph.microsoft.com/.default", grant_type: "client_credentials" }),
  });
  const d = await r.json();
  if (!d.access_token) throw new Error("Graph token failed: " + JSON.stringify(d).slice(0, 300));
  return d.access_token;
}

// ── GitHub ──
async function ghGet(path: string) {
  return await fetch(`https://api.github.com/repos/${GH_REPO}/contents/${path}`, {
    headers: { Authorization: `Bearer ${GH_TOKEN}`, Accept: "application/vnd.github.raw", "User-Agent": "oneview-brief-mail", "X-GitHub-Api-Version": "2022-11-28" },
  });
}
function b64(bytes: Uint8Array) {
  let s = ""; const CH = 0x8000;
  for (let i = 0; i < bytes.length; i += CH) s += String.fromCharCode(...bytes.subarray(i, i + CH));
  return btoa(s);
}
async function loadBrief(date: string) {
  const j = await ghGet(`briefs/${date}.json`);
  if (j.status === 404) return null;
  if (!j.ok) throw new Error(`GitHub ${j.status}: ${(await j.text()).slice(0, 200)}`);
  const data = await j.json();
  if (data.no_news) return { data, fname: "", bytes: new Uint8Array(), noNews: true };   // quiet day: no Word file
  const fname = data.docx || `QNu Quantum Security CI Brief ${date}.docx`;
  const f = await ghGet(`briefs/${encodeURIComponent(fname)}`);
  if (!f.ok) throw new Error(`Brief file missing on GitHub (${f.status}): ${fname}`);
  return { data, fname, bytes: new Uint8Array(await f.arrayBuffer()) };
}

// ── date helpers (IST) ──
function istToday() { return new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10); }
function longDate(d: string) {
  return new Date(d + "T00:00:00Z").toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}

function emailHtml(date: string, data: any, utoken = "") {
  const tk = (data.takeaways || []).map((t: string) => `<li style="margin:0 0 8px">${esc(t)}</li>`).join("");
  return `<!DOCTYPE html><html><body style="margin:0;background:#F4F4F4;font-family:Inter,Arial,Helvetica,sans-serif;color:#1A1C20">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F4F4F4;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#ffffff;border:1px solid #E8E8E8;border-radius:6px">
<tr><td style="background:#0A0A0A;padding:14px 24px;border-radius:6px 6px 0 0"><table role="presentation" width="100%"><tr>
<td><img src="cid:qnulogo" width="120" alt="QNu Labs" style="display:block;border:0"></td>
<td align="right" style="font-size:11px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#CCCCCC">One View &middot; Daily Brief</td></tr></table></td></tr>
<tr><td style="background:#FFF4EC;border-bottom:1px solid #F5D5BE;padding:9px 24px;font-size:12px;font-weight:700;color:#B8420A;text-align:center;letter-spacing:.02em">This is only for internal circulation.</td></tr>
<tr><td style="padding:28px 24px 8px;font-size:14px;line-height:1.65"><p style="margin:0 0 4px;font-size:18px;font-weight:800;color:#F26522">QNu Quantum Security CI Brief</p>
<p style="margin:0 0 14px;color:#6E7178">${esc(longDate(date))}</p>
<p style="margin:0 0 6px;font-weight:700">Key takeaways</p><ul style="margin:0 0 14px;padding-left:20px">${tk}</ul>
<p style="margin:0"><strong>The full brief is attached as a Word document.</strong></p></td></tr>
<tr><td style="padding:8px 24px 28px"><a href="${APP_URL}/#reports" style="display:inline-block;background:#FF4801;color:#ffffff;text-decoration:none;font-weight:700;font-size:14px;padding:12px 22px;border-radius:6px">Open in One View</a></td></tr>
<tr><td style="padding:16px 24px 20px;border-top:1px solid #E8E8E8;font-size:11px;line-height:1.6;color:#6E7178">Automated message from One View. This is only for internal circulation. Please do not reply to this email.${unsubFoot(utoken)}</td></tr>
<tr><td style="height:4px;background:#FF4801;font-size:0;line-height:0;border-radius:0 0 6px 6px">&nbsp;</td></tr></table></td></tr></table></body></html>`;
}

function noNewsHtml(date: string, data: any, utoken = "") {
  const last = data.last_brief_date ? ` The last brief with new items was ${esc(longDate(data.last_brief_date))}.` : "";
  return `<!DOCTYPE html><html><body style="margin:0;background:#F4F4F4;font-family:Inter,Arial,Helvetica,sans-serif;color:#1A1C20">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F4F4F4;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#ffffff;border:1px solid #E8E8E8;border-radius:6px">
<tr><td style="background:#0A0A0A;padding:14px 24px;border-radius:6px 6px 0 0"><table role="presentation" width="100%"><tr>
<td><img src="cid:qnulogo" width="120" alt="QNu Labs" style="display:block;border:0"></td>
<td align="right" style="font-size:11px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#CCCCCC">One View &middot; Daily Brief</td></tr></table></td></tr>
<tr><td style="background:#FFF4EC;border-bottom:1px solid #F5D5BE;padding:9px 24px;font-size:12px;font-weight:700;color:#B8420A;text-align:center;letter-spacing:.02em">This is only for internal circulation.</td></tr>
<tr><td style="padding:28px 24px 20px;font-size:14px;line-height:1.65"><p style="margin:0 0 4px;font-size:18px;font-weight:800;color:#F26522">QNu Quantum Security CI Brief</p>
<p style="margin:0 0 14px;color:#6E7178">${esc(longDate(date))}</p>
<p style="margin:0 0 8px"><strong>No new news today.</strong></p>
<p style="margin:0">No new quantum-security developments were found since the last brief that were not already reported.${last} No Word document is attached today.</p></td></tr>
<tr><td style="padding:16px 24px 20px;border-top:1px solid #E8E8E8;font-size:11px;line-height:1.6;color:#6E7178">Automated message from One View. This is only for internal circulation. Sent only to recipients who have the Alert option on. Please do not reply to this email.${unsubFoot(utoken)}</td></tr>
<tr><td style="height:4px;background:#FF4801;font-size:0;line-height:0;border-radius:0 0 6px 6px">&nbsp;</td></tr></table></td></tr></table></body></html>`;
}

async function sendOne(gToken: string, to: string, subject: string, html: string, attach?: { name: string; b64: string }, cc: string[] = []) {
  const message: any = { subject, body: { contentType: "HTML", content: html }, toRecipients: [{ emailAddress: { address: to } }] };
  if (cc.length) message.ccRecipients = cc.map((a) => ({ emailAddress: { address: a } }));
  message.attachments = [{ "@odata.type": "#microsoft.graph.fileAttachment", name: "qnu-logo.png", contentType: "image/png", contentBytes: LOGO_B64, isInline: true, contentId: "qnulogo" }];
  if (attach) message.attachments.push({ "@odata.type": "#microsoft.graph.fileAttachment", name: attach.name, contentType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", contentBytes: attach.b64 });
  const r = await fetch(`https://graph.microsoft.com/v1.0/users/${SEND_FROM}/sendMail`, {
    method: "POST", headers: { Authorization: `Bearer ${gToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({ message, saveToSentItems: false }),
  });
  if (r.status === 202 || r.ok) return null;
  return (await r.text()).slice(0, 400);
}

async function logRow(to: string, subject: string, dk: string, by: string, cc: string[] = []) {
  const ex = await (await rest(`email_log?dedupe_key=eq.${encodeURIComponent(dk)}&select=id,status&limit=1`)).json();
  if (Array.isArray(ex) && ex[0]) return ex[0];
  const ins = await (await rest("email_log", { method: "POST", body: JSON.stringify({ module: "reports", event: "daily_brief", to_email: to, subject, status: "pending", dedupe_key: dk, sent_by: by, cc_emails: cc.join(", ") }) })).json();
  return Array.isArray(ins) && ins[0] ? ins[0] : {};
}

async function run(date: string, opts: { final?: boolean; resend?: boolean; test_to?: string; cc?: string; by: string }) {
  if (!GH_TOKEN) return { ok: false, error: "GITHUB_BRIEFS_TOKEN is not set" };
  if (!SEND_FROM) return { ok: false, error: "ONEVIEW_FROM_EMAIL is not set" };
  if (!MS_TENANT_ID || !MS_CLIENT_ID || !MS_CLIENT_SECRET) return { ok: false, error: "Mail credentials not configured" };

  let found;
  try { found = await loadBrief(date); } catch (e) { return { ok: false, error: String((e as Error).message) }; }

  // Active recipients, minus anyone who unsubscribed (they stay off until an admin or the CMO approves them again).
  const recRows = await (await rest("brief_recipients?active=eq.true&or=(unsub_status.is.null,unsub_status.neq.unsubscribed)&select=email,alert,cc_emails,unsub_token")).json();
  const all = Array.isArray(recRows) ? recRows : [];
  const offRows = await (await rest("brief_recipients?or=(unsub_status.eq.unsubscribed,active.eq.false)&select=email")).json();
  const off = new Set((Array.isArray(offRows) ? offRows : []).map((r: any) => String(r.email).toLowerCase()));
  const byEmail: Record<string, any> = {};
  for (const r of all) byEmail[String(r.email).toLowerCase()] = r;
  const extraCc = parseList(opts.cc);
  // CC list for one message: the person's own CC list plus any CC typed in "Send now"; allowed domains only;
  // never the recipient themself, never someone who is unsubscribed or switched off.
  const ccFor = (addr: string) => {
    const rec = byEmail[addr];
    const list = [...parseList(rec ? rec.cc_emails : ""), ...extraCc];
    return [...new Set(list)].filter((c) => c !== addr && ALLOWED_DOMAINS.includes(c.split("@")[1] || "") && !off.has(c));
  };
  const gToken = await graphToken();

  if (!found) {
    // Nothing on GitHub yet. Only the final run raises the alarm.
    if (!opts.final) return { ok: false, status: "not_ready", date };
    const alertTo = all.filter((r: any) => r.alert).map((r: any) => String(r.email).toLowerCase());
    const out: any[] = [];
    for (const to of alertTo) {
      const subject = `Daily CI brief not ready for ${longDate(date)}`;
      const lr = await logRow(to, subject, `brief-missing:${date}:${to}`, opts.by);
      if (lr.status === "sent") { out.push({ to, status: "skipped_duplicate" }); continue; }
      const err = await sendOne(gToken, to, subject, `<p style="font-family:Arial,sans-serif;font-size:14px">The QNu Quantum Security CI Brief for ${esc(longDate(date))} was not available at ${esc(new Date().toISOString())}. The scheduled task may have failed. Check the oneview-briefs repo and the task history.</p>`);
      if (lr.id) await rest(`email_log?id=eq.${lr.id}`, { method: "PATCH", body: JSON.stringify(err ? { status: "failed", error: err } : { status: "sent", sent_at: new Date().toISOString() }) });
      out.push({ to, status: err ? "failed" : "alert_sent", error: err || undefined });
    }
    return { ok: false, status: "missing_alert", date, results: out };
  }

  // Store for One View (PATCH first, then POST if no row matched)
  const d = found.data;
  if (found.noNews) {
    // Quiet day: show a short entry in One View and tell ONLY the recipients who have Alert ticked.
    const nrow = { brief_date: date, title: "QNu Quantum Security CI Brief", summary: "No new news today.", body: d.body_md || "No new developments today.", sources: "", docx_name: null, updated_at: new Date().toISOString() };
    const np = await (await rest(`daily_briefs?brief_date=eq.${date}`, { method: "PATCH", body: JSON.stringify(nrow) })).json();
    if (!Array.isArray(np) || !np.length) await rest("daily_briefs", { method: "POST", body: JSON.stringify({ ...nrow, created_by: "daily-brief-task" }) });
    const nto = opts.test_to ? opts.test_to.toLowerCase().split(/[,;\s]+/).filter(Boolean) : all.filter((r: any) => r.alert).map((r: any) => String(r.email).toLowerCase());
    if (!nto.length) return { ok: true, no_news: true, date, results: [], note: "No recipient has Alert ticked" };
    const nsubject = `QNu Quantum Security CI Brief | No new news | ${longDate(date)}`;
    const nres: any[] = [];
    for (const addr of nto) {
      try {
        if (!ALLOWED_DOMAINS.includes(addr.split("@")[1] || "")) { nres.push({ to: addr, status: "rejected", error: "Domain not allowed" }); continue; }
        const dk = `nonews:${date}:${addr}` + (opts.resend || opts.test_to ? `:r${Date.now()}` : "");
        const ncc = ccFor(addr);
        const lr = await logRow(addr, nsubject, dk, opts.by, ncc);
        if (lr.status === "sent") { nres.push({ to: addr, status: "skipped_duplicate" }); continue; }
        const err = await sendOne(gToken, addr, nsubject, noNewsHtml(date, d, byEmail[addr]?.unsub_token || ""), undefined, ncc);
        if (lr.id) await rest(`email_log?id=eq.${lr.id}`, { method: "PATCH", body: JSON.stringify(err ? { status: "failed", error: err } : { status: "sent", sent_at: new Date().toISOString() }) });
        nres.push({ to: addr, status: err ? "failed" : "sent", error: err || undefined });
      } catch (e) { nres.push({ to: addr, status: "failed", error: String((e as Error).message).slice(0, 300) }); }
    }
    return { ok: nres.every((r) => r.status === "sent" || r.status === "skipped_duplicate"), no_news: true, date, results: nres };
  }
  const row = { brief_date: date, title: "QNu Quantum Security CI Brief", summary: d.summary || "", body: d.body_md || "", sources: d.sources || "", docx_name: found.fname, updated_at: new Date().toISOString() };
  const patched = await (await rest(`daily_briefs?brief_date=eq.${date}`, { method: "PATCH", body: JSON.stringify(row) })).json();
  if (!Array.isArray(patched) || !patched.length) await rest("daily_briefs", { method: "POST", body: JSON.stringify({ ...row, created_by: "daily-brief-task" }) });

  const to = opts.test_to ? opts.test_to.toLowerCase().split(/[,;\s]+/).filter(Boolean) : all.map((r: any) => String(r.email).toLowerCase());
  if (!to.length) return { ok: false, error: "No active recipients. Add one under Daily Quantum Security Briefs, Recipients." };
  const subject = `QNu Quantum Security CI Brief | ${longDate(date)}`;
  const attach = { name: found.fname, b64: b64(found.bytes) };
  const results: any[] = [];
  for (const addr of to) {
    try {
      if (!ALLOWED_DOMAINS.includes(addr.split("@")[1] || "")) { results.push({ to: addr, status: "rejected", error: "Domain not allowed" }); continue; }
      const dk = `brief:${date}:${addr}` + (opts.resend || opts.test_to ? `:r${Date.now()}` : "");
      const cc = ccFor(addr);
      const lr = await logRow(addr, subject, dk, opts.by, cc);
      if (lr.status === "sent") { results.push({ to: addr, status: "skipped_duplicate" }); continue; }
      const err = await sendOne(gToken, addr, subject, emailHtml(date, d, byEmail[addr]?.unsub_token || ""), attach, cc);
      if (lr.id) await rest(`email_log?id=eq.${lr.id}`, { method: "PATCH", body: JSON.stringify(err ? { status: "failed", error: err } : { status: "sent", sent_at: new Date().toISOString() }) });
      results.push({ to: addr, status: err ? "failed" : "sent", error: err || undefined });
    } catch (e) { results.push({ to: addr, status: "failed", error: String((e as Error).message).slice(0, 300) }); }
  }
  return { ok: results.every((r) => r.status === "sent" || r.status === "skipped_duplicate"), date, results };
}

// Public: the Unsubscribe page in the email footer. The token in the link identifies the recipient.
async function unsubInfo(token: string) {
  if (!/^[0-9a-f-]{36}$/i.test(token)) return { ok: false, error: "This link is not valid." };
  const rows = await (await rest(`brief_recipients?unsub_token=eq.${token}&select=email,unsub_status`)).json();
  const r = Array.isArray(rows) ? rows[0] : null;
  if (!r) return { ok: false, error: "This link is not valid." };
  return { ok: true, email_masked: maskEmail(r.email), already: r.unsub_status === "unsubscribed" };
}
async function unsubConfirm(token: string) {
  if (!/^[0-9a-f-]{36}$/i.test(token)) return { ok: false, error: "This link is not valid." };
  const rows = await (await rest(`brief_recipients?unsub_token=eq.${token}&select=id,email,name,unsub_status`)).json();
  const r = Array.isArray(rows) ? rows[0] : null;
  if (!r) return { ok: false, error: "This link is not valid." };
  if (r.unsub_status === "unsubscribed") return { ok: true, already: true };
  const now = new Date().toISOString();
  // Stop sending straight away; only an admin or the CMO can switch it back on.
  await rest(`brief_recipients?id=eq.${r.id}`, { method: "PATCH", body: JSON.stringify({ active: false, unsub_status: "unsubscribed", unsub_at: now }) });
  await rest("email_log", { method: "POST", body: JSON.stringify({ module: "reports", event: "daily_brief_unsub", to_email: r.email, subject: "Unsubscribed from the daily CI brief", status: "unsubscribed", dedupe_key: `unsub:${r.id}:${Date.now()}`, sent_by: r.email, sent_at: now }) });
  // Tell every admin and the CMO.
  try {
    const admins = await (await rest("user_profiles?role=in.(admin,cmo)&select=email")).json();
    const to = [...new Set((Array.isArray(admins) ? admins : []).map((a: any) => String(a.email || "").toLowerCase()).filter(Boolean))];
    if (to.length && SEND_FROM && MS_TENANT_ID) {
      const gToken = await graphToken();
      const subject = `Unsubscribe request: ${r.email} (Daily CI brief)`;
      const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.6;color:#1A1C20;max-width:560px">
<p style="font-size:16px;font-weight:700;color:#F26522;margin:0 0 10px">Daily CI brief: unsubscribe request</p>
<p style="margin:0 0 10px"><strong>${esc(r.name ? r.name + " (" + r.email + ")" : r.email)}</strong> used the Unsubscribe link in the daily QNu Quantum Security CI Brief at ${esc(new Date(Date.now() + 5.5 * 3600e3).toISOString().replace("T", " ").slice(0, 16))} IST.</p>
<p style="margin:0 0 14px">They will <strong>not</strong> receive the brief again until an admin or the CMO approves them in One View (Daily Quantum Security Briefs, Recipients, Approve).</p>
<p style="margin:0"><a href="${APP_URL}/#reports" style="display:inline-block;background:#FF4801;color:#fff;text-decoration:none;font-weight:700;padding:10px 18px;border-radius:6px">Open in One View</a></p></div>`;
      for (const a of to) {
        const err = await sendOne(gToken, a, subject, html);
        await rest("email_log", { method: "POST", body: JSON.stringify({ module: "reports", event: "daily_brief_unsub", to_email: a, subject, status: err ? "failed" : "sent", error: err || null, dedupe_key: `unsub-notice:${r.id}:${a}:${Date.now()}`, sent_by: "system", sent_at: now }) });
      }
    }
  } catch (_) { /* the unsubscribe itself is already saved; admins also see it in One View */ }
  return { ok: true };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method === "POST") {
    // public actions (no sign-in): only these two, and only with a valid recipient token
    let pb: any = {};
    try { pb = await req.clone().json(); } catch (_) { /* not JSON */ }
    if (pb && pb.action === "unsub_info") return json(await unsubInfo(String(pb.token || "")));
    if (pb && pb.action === "unsub_confirm") return json(await unsubConfirm(String(pb.token || "")));
  }
  const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  const isService = !!token && ((SERVICE_KEY && token === SERVICE_KEY) || (await isServiceRoleToken(token)));
  const admin = isService ? null : await adminUser(token);
  if (!isService && !admin) return json({ error: "Unauthorized" }, 401);

  let body: any = {};
  try { body = await req.json(); } catch (_) { /* empty body */ }
  const action = String(body.action || "");

  if (action === "send") {
    if (!isService) return json({ error: "Service role only" }, 403);
    return json(await run(istToday(), { final: !!body.final, by: "system" }));
  }
  if (action === "send_now") {
    const date = /^\d{4}-\d{2}-\d{2}$/.test(String(body.date || "")) ? String(body.date) : istToday();
    return json(await run(date, { final: true, resend: !!body.resend, test_to: body.test_to ? String(body.test_to) : undefined, cc: body.cc ? String(body.cc) : undefined, by: admin ? admin.email : "system" }));
  }
  return json({ error: "Unknown action" }, 400);
});
