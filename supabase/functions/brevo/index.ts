// brevo: One View's Email module. Reads lists, contacts, campaigns and their results from Brevo, and creates, tests,
// schedules and sends campaigns. The Brevo key stays on the server (secret BREVO_API_KEY).
// Who can do what:
//   view  (lists, contacts, campaigns, results): Admin, CMO, or anyone with the "email" or "email_send" module switched on
//   send  (save drafts, test, schedule, send, delete): Admin, CMO, or anyone with "email_send" switched on
// Every save, test, schedule, send and delete is written to public.email_campaign_log.
const SUPA_URL = Deno.env.get("SUPABASE_URL") || "";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const B = "https://api.brevo.com/v3/";
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });

async function rest(path: string, opts: RequestInit = {}) {
  return await fetch(`${SUPA_URL}/rest/v1/${path}`, { ...opts, headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}`, "Content-Type": "application/json", Prefer: "return=minimal", ...((opts.headers as Record<string, string>) || {}) } });
}
type Who = { id: string; email: string; role: string; perms: Record<string, unknown> };
async function who(token: string): Promise<Who | null> {
  if (!token) return null;
  try {
    const r = await fetch(`${SUPA_URL}/auth/v1/user`, { headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${token}` } });
    if (!r.ok) return null;
    const u = await r.json(); if (!u || !u.id) return null;
    const rows = await (await rest(`user_profiles?id=eq.${encodeURIComponent(u.id)}&select=role,module_permissions&limit=1`, { headers: { Prefer: "return=representation" } })).json();
    const p = Array.isArray(rows) && rows[0] ? rows[0] : {};
    let perms: Record<string, unknown> = {};
    try { perms = typeof p.module_permissions === "string" ? JSON.parse(p.module_permissions) : (p.module_permissions || {}); } catch (_) { perms = {}; }
    return { id: u.id, email: String(u.email || "").toLowerCase(), role: String(p.role || ""), perms };
  } catch (_) { return null; }
}
const isBoss = (u: Who) => u.role === "admin" || u.role === "cmo";
const canView = (u: Who) => isBoss(u) || !!u.perms.email || !!u.perms.email_send;
const canSend = (u: Who) => isBoss(u) || !!u.perms.email_send;

function brevoErr(d: any, status: number) {
  const m = String((d && (d.message || d.code)) || status);
  if (/unrecogni[sz]ed ip|ip address|authorised ips|authorized ips/i.test(m))
    return "Brevo blocked the request because it came from a new IP address. In Brevo go to Settings → Security → Authorised IPs and turn off blocking of unknown IP addresses (One View's server has no fixed IP). (" + m + ")";
  if (status === 401) return "Brevo did not accept the API key. Check the Supabase secret BREVO_API_KEY. (" + m + ")";
  return "Brevo: " + m;
}
async function bv(path: string, init: RequestInit = {}) {
  const key = Deno.env.get("BREVO_API_KEY");
  if (!key) throw new Error("NOT_CONFIGURED: add the Brevo API key as the Supabase secret BREVO_API_KEY");
  let r: Response = new Response(null, { status: 599 });
  for (let tryNo = 0; tryNo < 3; tryNo++) {            // Brevo asks callers to slow down with 429: wait and try again
    r = await fetch(B + path, { ...init, headers: { "api-key": key, accept: "application/json", "content-type": "application/json", ...((init.headers as Record<string, string>) || {}) } });
    if (r.status !== 429) break;
    const wait = Math.min(4000, (parseInt(r.headers.get("retry-after") || "", 10) || 1) * 1000);
    await new Promise((res) => setTimeout(res, wait));
  }
  if (r.status === 204) return {};
  const txt = await r.text(); let d: any = {}; try { d = txt ? JSON.parse(txt) : {}; } catch (_) { d = { message: txt.slice(0, 200) }; }
  if (!r.ok) throw new Error(brevoErr(d, r.status));
  return d;
}
async function log(u: Who, action: string, id: unknown, name: string, detail: string) {
  try { await rest("email_campaign_log", { method: "POST", body: JSON.stringify({ by_email: u.email, action, campaign_id: id ? Number(id) : null, campaign_name: String(name || "").slice(0, 300), detail: String(detail || "").slice(0, 1000) }) }); } catch (_) { /* logging never blocks */ }
}
async function pool<T, R>(items: T[], n: number, fn: (x: T) => Promise<R>) {
  const out: R[] = new Array(items.length); let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k]); } }));
  return out;
}
// first page tells the total, the rest are fetched side by side
async function allPages(path: string, key: string, per: number, max: number) {
  const sep = path.includes("?") ? "&" : "?";
  const first = await bv(`${path}${sep}limit=${per}&offset=0`);
  const out: any[] = (first[key] || []).slice(), total = Math.min(Number(first.count) || out.length, max);
  const offs: number[] = []; for (let o = per; o < total; o += per) offs.push(o);
  const pages = await pool(offs, 4, (o) => bv(`${path}${sep}limit=${per}&offset=${o}`).catch(() => ({})));
  pages.forEach((p: any) => (p[key] || []).forEach((x: any) => out.push(x)));
  return out;
}
// Brevo's "all lists" call now returns 0 for the contact counts, so each list's own details are read (side by side) for the real numbers
async function allLists() {
  const lists = await allPages("contacts/lists?sort=desc", "lists", 50, 2000);
  const det = await pool(lists, 10, (l: any) => bv(`contacts/lists/${l.id}`).catch(() => null));
  return lists.map((l: any, i: number) => {
    const d: any = det[i] || {};
    const total = Number(d.totalSubscribers ?? 0) || Number(l.uniqueSubscribers ?? 0) || Number(l.totalSubscribers ?? 0);
    return { ...l, totalSubscribers: total, totalBlacklisted: Number(d.totalBlacklisted ?? l.totalBlacklisted ?? 0), uniqueSubscribers: Number(d.uniqueSubscribers ?? l.uniqueSubscribers ?? 0) };
  });
}
const lite = (c: any) => {
  const g = (c.statistics && c.statistics.globalStats) || {};
  return { id: c.id, name: c.name, subject: c.subject, status: c.status, type: c.type, sentDate: c.sentDate || null, scheduledAt: c.scheduledAt || null,
    createdAt: c.createdAt, modifiedAt: c.modifiedAt, sender: c.sender || null, listIds: (c.recipients && c.recipients.lists) || [],
    stats: { sent: g.sent || 0, delivered: g.delivered || 0, opens: g.uniqueViews || 0, clicks: g.uniqueClicks || 0, unsubscribes: g.unsubscriptions || 0,
      bounces: (g.hardBounces || 0) + (g.softBounces || 0), complaints: g.complaints || 0 } };
};
const cleanEmails = (v: unknown) => String(v || "").split(/[,;\s]+/).map((x) => x.trim().toLowerCase()).filter((x) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x));

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  const u = await who(token);
  if (!u || !canView(u)) return json({ error: "You do not have access to the Email module." }, 401);
  let body: any = {};
  try { body = await req.json(); } catch (_) { /* empty */ }
  const a = String(body.action || "");
  try {
    // ── reading ──
    if (a === "overview") {
      const [acct, senders, lists] = await Promise.all([bv("account").catch((e) => ({ error: String(e.message || e) })), bv("senders").catch(() => ({ senders: [] })), allLists()]);
      const plan = Array.isArray(acct.plan) ? acct.plan : [];
      return json({ ok: true, canSend: canSend(u), me: u.email,
        account: acct.error ? null : { company: acct.companyName || "", email: acct.email || "", plan: plan.map((p: any) => ({ type: p.type, credits: p.credits, creditsType: p.creditsType, endDate: p.endDate || null })) },
        senders: (senders.senders || []).filter((s: any) => s.active !== false).map((s: any) => ({ id: s.id, name: s.name, email: s.email })),
        lists: lists.map((l: any) => ({ id: l.id, name: l.name, total: l.totalSubscribers || 0, blacklisted: l.totalBlacklisted || 0, folderId: l.folderId })) });
    }
    if (a === "campaigns") {
      const lim = Math.min(Math.max(parseInt(body.limit, 10) || 50, 1), 100), off = Math.max(parseInt(body.offset, 10) || 0, 0);
      const st = ["draft", "sent", "queued", "suspended", "inProcess", "archive"].includes(body.status) ? `&status=${body.status}` : "";
      const iso = (v: unknown) => { const t = new Date(String(v || "")); return isNaN(t.getTime()) ? "" : t.toISOString(); };
      const sd = iso(body.startDate), ed = iso(body.endDate);
      if (sd && ed) {
        // sent between two dates (Brevo filters on the sent date): fetch them all so the totals are complete
        const out = await allPages(`emailCampaigns?type=classic&status=sent&statistics=globalStats&sort=desc&excludeHtmlContent=true&startDate=${encodeURIComponent(sd)}&endDate=${encodeURIComponent(ed)}`, "campaigns", 100, 2000);
        return json({ ok: true, count: out.length, campaigns: out.map(lite), ranged: true });
      }
      if (body.all) {   // every campaign (for searching), newest first
        const out = await allPages(`emailCampaigns?type=classic&statistics=globalStats&sort=desc&excludeHtmlContent=true${st}`, "campaigns", 100, 3000);
        return json({ ok: true, count: out.length, campaigns: out.map(lite) });
      }
      const d = await bv(`emailCampaigns?type=classic&statistics=globalStats&limit=${lim}&offset=${off}&sort=desc&excludeHtmlContent=true${st}`);
      return json({ ok: true, count: d.count || 0, campaigns: (d.campaigns || []).map(lite) });
    }
    if (a === "campaign") {
      const id = parseInt(body.id, 10); if (!id) return json({ error: "Which campaign?" }, 400);
      const [c, l] = await Promise.all([bv(`emailCampaigns/${id}?statistics=globalStats`), bv(`emailCampaigns/${id}?statistics=linksStats`).catch(() => ({}))]);
      const links = (l.statistics && l.statistics.linksStats) || {};
      const linkRows: { url: string; clicks: number }[] = [];
      Object.values(links).forEach((v: any) => { if (v && typeof v === "object") Object.entries(v).forEach(([url, n]) => linkRows.push({ url, clicks: Number(n) || 0 })); });
      const merged: Record<string, number> = {}; linkRows.forEach((x) => merged[x.url] = (merged[x.url] || 0) + x.clicks);
      return json({ ok: true, campaign: { ...lite(c), previewText: c.previewText || "", replyTo: c.replyTo || "", htmlContent: c.htmlContent || "", testSent: !!c.testSent,
        links: Object.entries(merged).map(([url, clicks]) => ({ url, clicks })).sort((x, y) => y.clicks - x.clicks).slice(0, 30) } });
    }
    if (a === "list_contacts") {
      const id = parseInt(body.id, 10); if (!id) return json({ error: "Which list?" }, 400);
      const lim = Math.min(Math.max(parseInt(body.limit, 10) || 50, 1), 500), off = Math.max(parseInt(body.offset, 10) || 0, 0);
      let d: any;
      if (body.all) {   // whole list (for searching), up to 10,000 contacts
        const all = await allPages(`contacts/lists/${id}/contacts?sort=desc`, "contacts", 500, 10000);
        d = { count: all.length, contacts: all };
      } else d = await bv(`contacts/lists/${id}/contacts?limit=${lim}&offset=${off}&sort=desc`);
      return json({ ok: true, count: d.count || 0, contacts: (d.contacts || []).map((c: any) => ({ id: c.id, email: c.email, blacklisted: !!c.emailBlacklisted,
        name: [c.attributes && (c.attributes.FIRSTNAME || c.attributes.PRENOM), c.attributes && (c.attributes.LASTNAME || c.attributes.NOM)].filter(Boolean).join(" "),
        company: (c.attributes && (c.attributes.COMPANY || c.attributes.COMPANY_NAME)) || "", createdAt: c.createdAt, modifiedAt: c.modifiedAt })) });
    }
    if (a === "find_contact") {
      const em = String(body.email || "").trim().toLowerCase();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)) return json({ error: "Enter a full email address." }, 400);
      try {
        const c = await bv(`contacts/${encodeURIComponent(em)}`);
        const at = c.attributes || {};
        return json({ ok: true, contact: { email: c.email, blacklisted: !!c.emailBlacklisted, listIds: c.listIds || [], createdAt: c.createdAt, modifiedAt: c.modifiedAt,
          name: [at.FIRSTNAME || at.PRENOM, at.LASTNAME || at.NOM].filter(Boolean).join(" "), company: at.COMPANY || at.COMPANY_NAME || "", attributes: at } });
      } catch (e) { if (/not found|does not exist|404/i.test(String((e as Error).message))) return json({ ok: true, contact: null }); throw e; }
    }
    if (a === "contact_stats") {
      // For CRM leads: which campaign emails each lead got, opened or clicked in the days before the lead was created.
      // A lead's past does not change, so answers are kept in brevo_contact_stats_cache and only new leads are asked from Brevo.
      const items = (Array.isArray(body.items) ? body.items : []).slice(0, 300);
      const today = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
      const d10 = (v: unknown) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || "")) ? String(v) : "";
      const norm = items.map((it: any) => {
        const em = String(it.email || "").trim().toLowerCase();
        let from = d10(it.from), to = d10(it.to) || today; if (to > today) to = today; if (!from || from > to) from = to;
        return { em, from, to, k: `${em}|${from}|${to}` };
      });
      const cached: Record<string, any> = {};
      const keys = [...new Set(norm.filter((x) => x.to < today).map((x) => x.k))];
      for (let i = 0; i < keys.length; i += 60) {
        const q = keys.slice(i, i + 60).map((k) => `"${k.replace(/"/g, "")}"`).join(",");
        try {
          const rows = await (await rest(`brevo_contact_stats_cache?k=in.(${encodeURIComponent(q)})&select=k,result`, { headers: { Prefer: "return=representation" } })).json();
          if (Array.isArray(rows)) rows.forEach((r: any) => cached[r.k] = r.result);
        } catch (_) { /* no cache, ask Brevo */ }
      }
      const one = async (x: any) => {
        if (cached[x.k]) return cached[x.k];
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x.em)) return { email: x.em, inBrevo: false };
        try {
          const c = await bv(`contacts/${encodeURIComponent(x.em)}?startDate=${x.from}&endDate=${x.to}`);
          const st = c.statistics || {};
          const ev = (arr: any[]) => (arr || []).map((e: any) => ({ c: e.campaignId, t: e.eventTime }));
          const clicks: any[] = [];
          (st.clicked || []).forEach((e: any) => (e.links || []).forEach((l: any) => clicks.push({ c: e.campaignId, t: l.eventTime, url: l.url })));
          return { email: x.em, inBrevo: true, sent: ev(st.messagesSent), delivered: ev(st.delivered), opened: ev(st.opened), clicked: clicks, _new: true };
        } catch (e) {
          if (/not found|does not exist|404/i.test(String((e as Error).message))) return { email: x.em, inBrevo: false, _new: true };
          return { email: x.em, error: String((e as Error).message || e).slice(0, 160) };
        }
      };
      const out = await pool(norm, 12, one);
      const save = norm.map((x, i) => ({ x, r: out[i] })).filter((y) => y.r && y.r._new && y.x.to < today)
        .map((y) => { const { _new, ...r } = y.r; return { k: y.x.k, result: r, checked_at: new Date().toISOString() }; });
      if (save.length) { try { await rest("brevo_contact_stats_cache", { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify(save) }); } catch (_) { /* cache is optional */ } }
      return json({ ok: true, results: out.map((r: any) => { if (!r) return {}; const { _new, ...x } = r; return x; }), fromCache: norm.filter((x) => cached[x.k]).length });
    }
    if (a === "templates") {
      const d = await bv("smtp/templates?templateStatus=true&limit=100&offset=0&sort=desc");
      return json({ ok: true, templates: (d.templates || []).map((t: any) => ({ id: t.id, name: t.name, subject: t.subject, htmlContent: t.htmlContent || "", modifiedAt: t.modifiedAt })) });
    }
    if (a === "log") {
      const rows = await (await rest("email_campaign_log?order=at.desc&limit=200&select=*", { headers: { Prefer: "return=representation" } })).json();
      return json({ ok: true, rows: Array.isArray(rows) ? rows : [] });
    }

    // ── changing (sending rights needed) ──
    if (!canSend(u)) return json({ error: "Only Admin, CMO or people with Email (Send) switched on can create or send campaigns." }, 403);
    if (a === "save") {
      const c = body.campaign || {};
      const listIds = (Array.isArray(c.listIds) ? c.listIds : []).map((x: unknown) => parseInt(String(x), 10)).filter(Boolean);
      if (!String(c.name || "").trim() || !String(c.subject || "").trim()) return json({ error: "Give the campaign a name and a subject." }, 400);
      if (!String(c.htmlContent || "").trim()) return json({ error: "The email has no content yet." }, 400);
      const payload: Record<string, unknown> = { name: String(c.name).trim().slice(0, 200), subject: String(c.subject).trim().slice(0, 300), htmlContent: String(c.htmlContent),
        previewText: String(c.previewText || "").slice(0, 300), recipients: { listIds } };
      if (c.senderId) payload.sender = { id: parseInt(String(c.senderId), 10) };
      else if (c.senderEmail) payload.sender = { email: String(c.senderEmail), name: String(c.senderName || "QNu Labs") };
      if (cleanEmails(c.replyTo)[0]) payload.replyTo = cleanEmails(c.replyTo)[0];
      let id = parseInt(c.id, 10) || 0;
      if (id) await bv(`emailCampaigns/${id}`, { method: "PUT", body: JSON.stringify(payload) });
      else { const d = await bv("emailCampaigns", { method: "POST", body: JSON.stringify(payload) }); id = d.id; }
      await log(u, c.id ? "updated" : "created", id, payload.name as string, `Subject: ${payload.subject}; lists: ${listIds.join(", ") || "none"}`);
      return json({ ok: true, id });
    }
    if (a === "test") {
      const id = parseInt(body.id, 10), to = cleanEmails(body.emails).slice(0, 10);
      if (!id || !to.length) return json({ error: "Enter at least one email address for the test." }, 400);
      await bv(`emailCampaigns/${id}/sendTest`, { method: "POST", body: JSON.stringify({ emailTo: to }) });
      await log(u, "test", id, String(body.name || ""), "Test sent to " + to.join(", "));
      return json({ ok: true, sentTo: to });
    }
    if (a === "send") {
      const id = parseInt(body.id, 10); if (!id) return json({ error: "Which campaign?" }, 400);
      const c = await bv(`emailCampaigns/${id}`);
      if (c.status !== "draft") return json({ error: `This campaign is ${c.status}, not a draft, so it cannot be sent again.` }, 400);
      if (!((c.recipients && c.recipients.lists) || []).length) return json({ error: "Pick at least one list before sending." }, 400);
      await bv(`emailCampaigns/${id}/sendNow`, { method: "POST" });
      await log(u, "sent", id, c.name, `Sent to lists ${(c.recipients.lists || []).join(", ")}${body.estimate ? ` (about ${body.estimate} contacts)` : ""}`);
      return json({ ok: true });
    }
    if (a === "schedule") {
      const id = parseInt(body.id, 10), at = new Date(String(body.at || ""));
      if (!id || isNaN(at.getTime()) || at.getTime() < Date.now() + 5 * 60e3) return json({ error: "Pick a time at least 5 minutes from now." }, 400);
      await bv(`emailCampaigns/${id}`, { method: "PUT", body: JSON.stringify({ scheduledAt: at.toISOString() }) });
      await log(u, "scheduled", id, String(body.name || ""), "Scheduled for " + at.toISOString());
      return json({ ok: true });
    }
    if (a === "unschedule") {
      const id = parseInt(body.id, 10); if (!id) return json({ error: "Which campaign?" }, 400);
      await bv(`emailCampaigns/${id}/status`, { method: "PUT", body: JSON.stringify({ status: "draft" }) });
      await log(u, "unscheduled", id, String(body.name || ""), "Back to draft");
      return json({ ok: true });
    }
    if (a === "delete") {
      const id = parseInt(body.id, 10); if (!id) return json({ error: "Which campaign?" }, 400);
      const c = await bv(`emailCampaigns/${id}`);
      if (c.status !== "draft") return json({ error: "Only drafts can be deleted from One View." }, 400);
      await bv(`emailCampaigns/${id}`, { method: "DELETE" });
      await log(u, "deleted", id, c.name, "Draft deleted");
      return json({ ok: true });
    }
    if (a === "duplicate") {
      const id = parseInt(body.id, 10); if (!id) return json({ error: "Which campaign?" }, 400);
      const c = await bv(`emailCampaigns/${id}`);
      const payload: Record<string, unknown> = { name: ("Copy of " + (c.name || "campaign")).slice(0, 200), subject: c.subject, htmlContent: c.htmlContent, previewText: c.previewText || "",
        recipients: { listIds: (c.recipients && c.recipients.lists) || [] } };
      if (c.sender && c.sender.id) payload.sender = { id: c.sender.id }; else if (c.sender) payload.sender = { email: c.sender.email, name: c.sender.name };
      if (c.replyTo) payload.replyTo = c.replyTo;
      const d = await bv("emailCampaigns", { method: "POST", body: JSON.stringify(payload) });
      await log(u, "created", d.id, payload.name as string, "Copied from campaign " + id);
      return json({ ok: true, id: d.id });
    }
    return json({ error: "Unknown action" }, 400);
  } catch (e) {
    const m = String((e as Error).message || e);
    return json({ error: m.replace(/^NOT_CONFIGURED: /, ""), notConfigured: /^NOT_CONFIGURED/.test(m) }, /^NOT_CONFIGURED/.test(m) ? 400 : 500);
  }
});
