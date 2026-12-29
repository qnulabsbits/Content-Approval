// crm-update: sales people add updates to their Zoho CRM leads and deals from One View
// (CRM Dashboard → Add update, or Paste updates for several at once).
// One View writes through its own Zoho connection (secret ZOHO_CRM_REFRESH), so the sales people do not need
// write permission in Zoho themselves. Each person can update only the leads and deals they own in Zoho;
// Admin and CMO can update any.
const SUPA_URL = Deno.env.get("SUPABASE_URL") || "";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const ZAPI = "https://www.zohoapis.in/crm/v6";
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (d: unknown, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });

async function rest(path: string, opts: RequestInit = {}) {
  return await fetch(`${SUPA_URL}/rest/v1/${path}`, { ...opts, headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}`, "Content-Type": "application/json", Prefer: "return=minimal", ...((opts.headers as Record<string, string>) || {}) } });
}
async function caller(token: string) {
  if (!token) return null;
  const r = await fetch(`${SUPA_URL}/auth/v1/user`, { headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${token}` } });
  if (!r.ok) return null;
  const u = await r.json(); if (!u || !u.id) return null;
  const rows = await (await rest(`user_profiles?id=eq.${encodeURIComponent(u.id)}&select=role,full_name,module_permissions&limit=1`)).json();
  const p = Array.isArray(rows) && rows[0] ? rows[0] : null; if (!p) return null;
  let perms: any = p.module_permissions || {};
  if (typeof perms === "string") { try { perms = JSON.parse(perms); } catch (_) { perms = {}; } }
  const role = String(p.role || "").toLowerCase();
  return { id: u.id, email: String(u.email || "").toLowerCase(), role, boss: role === "admin" || role === "cmo", crm: role === "admin" || role === "cmo" || !!perms.crm,
    name: String(p.full_name || u.email || "").trim() };
}

// ── Zoho connection ──────────────────────────────────────────────
let TOKEN = { v: "", until: 0 };
async function zohoToken() {
  if (TOKEN.v && TOKEN.until > Date.now() + 120e3) return TOKEN.v;
  try {
    const rows = await (await rest("zoho_token_cache?id=eq.crm&select=token,expires_at")).json();
    if (Array.isArray(rows) && rows[0] && new Date(rows[0].expires_at).getTime() > Date.now() + 120e3) { TOKEN = { v: rows[0].token, until: new Date(rows[0].expires_at).getTime() }; return TOKEN.v; }
  } catch (_) { /* table missing: refresh below */ }
  const r = await fetch("https://accounts.zoho.in/oauth/v2/token?" + new URLSearchParams({ refresh_token: Deno.env.get("ZOHO_CRM_REFRESH") || "", client_id: Deno.env.get("ZOHO_CLIENT_ID") || "",
    client_secret: Deno.env.get("ZOHO_CLIENT_SECRET") || "", grant_type: "refresh_token" }), { method: "POST" });
  const d = await r.json().catch(() => ({}));
  if (!d.access_token) throw new Error(/too many/i.test(String(d.error_description || d.error || "")) ? "Zoho is busy right now. Please try again in a few minutes." : "One View could not connect to Zoho (" + (d.error || r.status) + ").");
  TOKEN = { v: d.access_token, until: Date.now() + (Number(d.expires_in) || 3600) * 1000 };
  try { await rest("zoho_token_cache?on_conflict=id", { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify({ id: "crm", token: TOKEN.v, expires_at: new Date(TOKEN.until).toISOString() }) }); } catch (_) { /* memory only */ }
  return TOKEN.v;
}
async function z(path: string, init: RequestInit = {}): Promise<any> {
  const go = async () => fetch(`${ZAPI}/${path}`, { ...init, headers: { Authorization: `Zoho-oauthtoken ${await zohoToken()}`, "Content-Type": "application/json" } });
  let r = await go();
  if (r.status === 401) { TOKEN = { v: "", until: 0 }; try { await rest("zoho_token_cache?id=eq.crm", { method: "DELETE" }); } catch (_) {} r = await go(); }
  if (r.status === 204) return { data: [] };
  const t = await r.text(); let j: any = {}; try { j = JSON.parse(t); } catch (_) {}
  if (!r.ok) { const e: any = new Error("Zoho: " + (j.message || (j.data && j.data[0] && j.data[0].message) || t.slice(0, 200) || r.status)); e.status = r.status; throw e; }
  return j;
}
function rowResult(j: any) { const x = j && j.data && j.data[0]; if (!x || x.code !== "SUCCESS") throw new Error("Zoho: " + ((x && (x.message + (x.details && x.details.api_name ? " (" + x.details.api_name + ")" : ""))) || "not saved")); return x; }

// ── What a lead or deal looks like here ──────────────────────────
const MOD: Record<string, any> = {
  Leads: { name: (r: any) => r.Full_Name || [r.First_Name, r.Last_Name].filter(Boolean).join(" ") || r.Company || "Lead", log: "Sales_Feedback", status: "Lead_Status",
    fields: "Full_Name,First_Name,Last_Name,Company,Email,Owner,Lead_Status,Sales_Feedback,Modified_Time" },
  Deals: { name: (r: any) => r.Deal_Name || "Deal", log: "Action_Items", status: "Stage",
    fields: "Deal_Name,Account_Name,Contact_Name,Owner,Stage,Action_Items,Last_Contact,Subform_1,Closing_Date,Modified_Time" },
};
let META: any = null, META_AT = 0;
async function meta() {
  if (META && Date.now() - META_AT < 3600e3) return META;
  const m: any = { Leads: {}, Deals: {} };
  for (const mod of ["Leads", "Deals"]) {
    const f = await z(`settings/fields?module=${mod}`);
    for (const x of f.fields || []) {
      if (x.api_name === MOD[mod].status) m[mod].statuses = (x.pick_list_values || []).map((p: any) => p.actual_value).filter((v: string) => v && v !== "-None-");
      if (x.api_name === MOD[mod].log) { m[mod].logLabel = x.field_label; m[mod].logMax = Number(x.length) || 32000; }
    }
  }
  // Deals follow pipelines with their own stages: list those in pipeline order
  try {
    const lay = await z("settings/layouts?module=Deals"), stages: string[] = [];
    for (const l of (lay.layouts || []).slice(0, 5)) {
      const p = await z(`settings/pipeline?layout_id=${l.id}`).catch(() => null);
      for (const pl of (p && p.pipeline) || []) for (const st of pl.maps || []) { const v = st.actual_value || st.display_value; if (v && v !== "-None-" && !stages.includes(v)) stages.push(v); }
    }
    if (stages.length) m.Deals.statuses = stages;
  } catch (_) { /* standard stage list */ }
  // Stages the deals actually use (pipelines can have their own), most used first
  try {
    const d = await z("Deals?fields=Stage&per_page=200&sort_by=Modified_Time&sort_order=desc"), n: Record<string, number> = {};
    for (const x of d.data || []) if (x.Stage) n[x.Stage] = (n[x.Stage] || 0) + 1;
    m.Deals.used = Object.keys(n).sort((a, b) => n[b] - n[a]);
  } catch (_) { m.Deals.used = []; }
  META = m; META_AT = Date.now(); return m;
}
const ist = () => new Date(Date.now() + 5.5 * 3600e3);
const today = () => ist().toISOString().slice(0, 10);
const nice = (d = ist()) => d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
function canEdit(me: any, rec: any) { return me.boss || String((rec.Owner && rec.Owner.email) || "").toLowerCase() === me.email; }
const ownerOf = (rec: any) => ({ name: (rec.Owner && rec.Owner.name) || "", email: String((rec.Owner && rec.Owner.email) || "").toLowerCase() });
async function getRecord(mod: string, id: string) {
  const j = await z(`${mod}/${id}?fields=${MOD[mod].fields}`);
  const r = j.data && j.data[0]; if (!r) throw new Error("That " + (mod === "Deals" ? "deal" : "lead") + " was not found in Zoho.");
  return r;
}
async function logIt(row: any) {
  try { const r = await rest("crm_update_log", { method: "POST", headers: { Prefer: "return=representation" }, body: JSON.stringify(row) }); const j = await r.json(); return Array.isArray(j) && j[0] ? j[0].id : null; }
  catch (_) { return null; }
}
// Take an update back: delete its note and task, and put back the fields it changed, unless someone changed them since
async function undoUpdate(me: any, logId: number) {
  const rows = await (await rest(`crm_update_log?id=eq.${logId}&select=*`)).json();
  const L = Array.isArray(rows) && rows[0]; if (!L) throw Object.assign(new Error("That update was not found."), { status: 404 });
  if (L.undone_at) throw Object.assign(new Error("That update was already undone."), { status: 409 });
  if (!me.boss && String(L.by_email || "").toLowerCase() !== me.email) throw Object.assign(new Error("Only the person who added the update, Admin or CMO can undo it."), { status: 403 });
  if (Date.now() - new Date(L.at).getTime() > 7 * 864e5) throw Object.assign(new Error("Updates can be undone for 7 days. Change it in Zoho instead."), { status: 409 });
  const U = L.undo || {}, mod = L.module, id = L.record_id, warn: string[] = [], done: string[] = [];
  if (!MOD[mod]) throw new Error("Unknown record type.");
  if (U.note_id) { try { await z(`Notes/${U.note_id}`, { method: "DELETE" }); done.push("note"); } catch (e) { try { await z(`${mod}/${id}/Notes/${U.note_id}`, { method: "DELETE" }); done.push("note"); } catch (_) { warn.push("The note could not be deleted; delete it in Zoho."); } } }
  if (U.task_id) { try { await z(`Tasks/${U.task_id}`, { method: "DELETE" }); done.push("task"); } catch (_) { warn.push("The next-step task could not be deleted; delete it in Zoho."); } }
  const set = U.set || {}, prev = U.prev || {};
  if (Object.keys(set).length) {
    const rec = await getRecord(mod, id), patch: any = {}, logF = MOD[mod].log, stF = MOD[mod].status;
    if (set[logF] !== undefined) { if (String(rec[logF] || "") === String(set[logF] || "")) patch[logF] = prev.log || null; else warn.push(`${logF === "Action_Items" ? "Status & Action Items" : "Sales Feedback"} was changed after the update, so it was left as it is.`); }
    if (set[stF] !== undefined) { if (rec[stF] === set[stF]) patch[stF] = prev.status || null; else warn.push(`The ${mod === "Deals" ? "stage" : "lead status"} was changed after the update, so it was left as it is.`); }
    if (set.Last_Contact !== undefined && rec.Last_Contact === set.Last_Contact) patch.Last_Contact = prev.last_contact || null;
    if (set.Subform_1 && Array.isArray(rec.Subform_1)) {
      const keep = rec.Subform_1.filter((r: any) => r && r.id && !(!(prev.subform_ids || []).includes(r.id) && r.Next_Steps === set.Subform_1.next && r.Date === set.Subform_1.date));
      if (keep.length !== rec.Subform_1.length) patch.Subform_1 = keep.map((r: any) => ({ id: r.id }));
    }
    if (Object.keys(patch).length) {
      try { rowResult(await z(`${mod}/${id}`, { method: "PUT", body: JSON.stringify({ data: [patch] }) })); done.push(...Object.keys(patch)); }
      catch (e) { warn.push("The fields could not be put back: " + String((e as Error).message).slice(0, 160)); }
    }
  }
  await rest(`crm_update_log?id=eq.${logId}`, { method: "PATCH", body: JSON.stringify({ undone_at: new Date().toISOString(), undone_by: me.email }) });
  return { ok: true, done, warnings: warn };
}

// ── Find leads and deals by the customer's email address ──────────
async function findByEmail(me: any, email: string) {
  const e = email.trim().toLowerCase(), q = encodeURIComponent(e);
  const out: any = { email: e, leads: [], deals: [] };
  const deals = new Map<string, any>();
  const addDeal = (d: any) => { if (d && d.id && !deals.has(d.id)) deals.set(d.id, { id: d.id, name: d.Deal_Name || "Deal", stage: d.Stage || "", account: (d.Account_Name && d.Account_Name.name) || "",
    owner: ownerOf(d), can: canEdit(me, d), closing: d.Closing_Date || "", modified: d.Modified_Time || "" }); };
  const [leads, contacts, byField] = await Promise.all([
    z(`Leads/search?email=${q}`).catch((x) => ({ data: [], err: String(x.message || x) })),
    z(`Contacts/search?email=${q}`).catch((x) => ({ data: [], err: String(x.message || x) })),
    z(`Deals/search?criteria=${encodeURIComponent(`(Contact_Person_Email_ID:equals:${e})`)}`).catch((x) => ({ data: [], err: String(x.message || x) })),
  ]);
  const errs = [leads, contacts, byField].map((x: any) => x.err).filter(Boolean); if (errs.length) out.error = errs[0].slice(0, 200);
  out.leads = (leads.data || []).map((l: any) => ({ id: l.id, name: MOD.Leads.name(l), company: l.Company || "", status: l.Lead_Status || "", owner: ownerOf(l), can: canEdit(me, l), modified: l.Modified_Time || "" }));
  (byField.data || []).forEach(addDeal);
  for (const c of (contacts.data || []).slice(0, 3)) {
    out.contact = out.contact || { name: c.Full_Name || "", account: (c.Account_Name && c.Account_Name.name) || "" };
    const d = await z(`Contacts/${c.id}/Deals?fields=Deal_Name,Stage,Owner,Account_Name,Closing_Date,Modified_Time`).catch(() => ({ data: [] }));
    (d.data || []).forEach(addDeal);
  }
  out.deals = [...deals.values()].sort((a, b) => (/closed|lost/i.test(a.stage) ? 1 : 0) - (/closed|lost/i.test(b.stage) ? 1 : 0) || String(b.modified).localeCompare(String(a.modified)));
  return out;
}

// ── Find leads and deals by a company or person name ─────────────
async function searchByWord(me: any, word: string) {
  const w = word.trim().replace(/[()\\,]/g, " ").replace(/\s+/g, " ").slice(0, 60);
  if (w.length < 2) throw Object.assign(new Error("Give at least 2 letters of a company or person name."), { status: 400 });
  const q = encodeURIComponent(w), deals = new Map<string, any>();
  const addDeal = (d: any) => { if (d && d.id && !deals.has(d.id)) deals.set(d.id, { id: d.id, name: d.Deal_Name || "Deal", stage: d.Stage || "", account: (d.Account_Name && d.Account_Name.name) || "",
    owner: ownerOf(d), can: canEdit(me, d), modified: d.Modified_Time || "" }); };
  const [dl, ld, ac] = await Promise.all([
    z(`Deals/search?word=${q}&per_page=15`).catch(() => ({ data: [] })),
    z(`Leads/search?word=${q}&per_page=15`).catch(() => ({ data: [] })),
    z(`Accounts/search?word=${q}&per_page=3`).catch(() => ({ data: [] })),
  ]);
  (dl.data || []).forEach(addDeal);
  for (const a of (ac.data || []).slice(0, 3)) { const d = await z(`Accounts/${a.id}/Deals?fields=Deal_Name,Stage,Owner,Account_Name,Modified_Time`).catch(() => ({ data: [] })); (d.data || []).forEach(addDeal); }
  return {
    deals: [...deals.values()].slice(0, 20),
    leads: (ld.data || []).slice(0, 15).map((l: any) => ({ id: l.id, name: MOD.Leads.name(l), company: l.Company || "", email: l.Email || "", status: l.Lead_Status || "", owner: ownerOf(l), can: canEdit(me, l) })),
  };
}

// ── Add one update ────────────────────────────────────────────────
async function addUpdate(me: any, b: any) {
  const mod = String(b.module || ""), id = String(b.id || "");
  if (!MOD[mod] || !/^\d{6,25}$/.test(id)) throw Object.assign(new Error("Pick a lead or deal first."), { status: 400 });
  const text = String(b.text || "").replace(/\r/g, "").trim().slice(0, 20000);
  if (text.length < 3) throw Object.assign(new Error("Write or paste the update first."), { status: 400 });
  const rec = await getRecord(mod, id), name = MOD[mod].name(rec), M = (await meta())[mod];
  if (!canEdit(me, rec)) throw Object.assign(new Error(`${name} belongs to ${ownerOf(rec).name || "someone else"} in Zoho. Only its owner, Admin or CMO can add updates.`), { status: 403 });
  const first = me.name.split(/\s+/)[0] || me.name, next = String(b.next_step || "").trim().slice(0, 255), by = /^\d{4}-\d{2}-\d{2}$/.test(String(b.next_by || "")) ? String(b.next_by) : "";
  const done: string[] = [], warn: string[] = [];
  // 1. The update as a note on the lead or deal
  const content = text + (next ? `\n\nNext step: ${next}${by ? " (by " + nice(new Date(by + "T00:00:00Z")) + ")" : ""}` : "") + `\n\n— Added through One View by ${me.name}`;
  const noteRes = rowResult(await z(`${mod}/${id}/Notes`, { method: "POST", body: JSON.stringify({ data: [{ Note_Title: `Update ${nice()} – ${me.name}`.slice(0, 120), Note_Content: content.slice(0, 32000) }] }) }));
  done.push("note");
  const undo: any = { note_id: noteRes.details && noteRes.details.id, prev: { log: rec[MOD[mod].log] ?? null, status: rec[MOD[mod].status] ?? null, last_contact: rec.Last_Contact ?? null,
    subform_ids: Array.isArray(rec.Subform_1) ? rec.Subform_1.map((r: any) => r && r.id).filter(Boolean) : [] }, set: {} };
  // 2. Fields: the running log field, status or stage, last contact, next step
  const patch: any = {};
  if (b.to_log !== false) {
    const old = String(rec[MOD[mod].log] || "").trimEnd(), add = `${nice()} (${first}): ${text}${next ? "\nNext step: " + next + (by ? " (by " + nice(new Date(by + "T00:00:00Z")) + ")" : "") : ""}`;
    const all = old ? old + "\n\n" + add : add;
    if (all.length <= (M.logMax || 32000)) patch[MOD[mod].log] = all;
    else warn.push(`${M.logLabel || MOD[mod].log} is full in Zoho, so the update was saved as a note only.`);
  }
  const st = String(b.status || "").trim().slice(0, 120);   // stages depend on the deal's pipeline, so this is saved on its own below
  if (mod === "Deals" && b.last_contact !== false) patch.Last_Contact = today();
  if (mod === "Deals" && next) {
    const rows = Array.isArray(rec.Subform_1) ? rec.Subform_1.filter((r: any) => r && r.id).map((r: any) => ({ id: r.id })) : [];
    const row: any = { Next_Steps: next, Date: today(), Statu: "To do" };
    if (by) row.Timeline_for_Actionable = by;
    if (rec.Owner && rec.Owner.id) row.Personnel_Responsible = { id: rec.Owner.id };
    patch.Subform_1 = [...rows, row];
  }
  if (Object.keys(patch).length) {
    try { rowResult(await z(`${mod}/${id}`, { method: "PUT", body: JSON.stringify({ data: [patch] }) })); done.push(...Object.keys(patch)); Object.assign(undo.set, patch); }
    catch (e) {
      // keep the note; try again without the next-step row in case the form refused it
      if (patch.Subform_1) {
        delete patch.Subform_1;
        try { if (Object.keys(patch).length) { rowResult(await z(`${mod}/${id}`, { method: "PUT", body: JSON.stringify({ data: [patch] }) })); done.push(...Object.keys(patch)); Object.assign(undo.set, patch); } warn.push("The next step could not be added to the Next Step Form; it is in the note."); }
        catch (e2) { warn.push("The note was saved, but the fields were not updated: " + String((e2 as Error).message).slice(0, 160)); }
      } else warn.push("The note was saved, but the fields were not updated: " + String((e as Error).message).slice(0, 160));
    }
  }
  if (st && st !== rec[MOD[mod].status]) {
    try { rowResult(await z(`${mod}/${id}`, { method: "PUT", body: JSON.stringify({ data: [{ [MOD[mod].status]: st }] }) })); done.push(MOD[mod].status); undo.set[MOD[mod].status] = st; }
    catch (e) { warn.push(`Zoho did not accept "${st}" as the ${mod === "Deals" ? "stage of this deal" : "lead status"}: ` + String((e as Error).message).replace(/^Zoho: /, "").slice(0, 140)); }
  }
  // 3. A lead's next step becomes a Zoho task for the lead's owner
  if (mod === "Leads" && next) {
    try {
      const task: any = { Subject: ("Next step: " + next).slice(0, 255), What_Id: { id }, $se_module: "Leads", Description: text.slice(0, 2000) };
      if (by) task.Due_Date = by;
      if (rec.Owner && rec.Owner.id) task.Owner = { id: rec.Owner.id };
      const tr = rowResult(await z("Tasks", { method: "POST", body: JSON.stringify({ data: [task] }) })); done.push("task"); undo.task_id = tr.details && tr.details.id;
    } catch (e) { warn.push("The next step could not be added as a Zoho task; it is in the note."); }
  }
  if (undo.set.Subform_1) undo.set.Subform_1 = { next: next, date: today() };
  const logId = await logIt({ by_email: me.email, by_name: me.name, module: mod, record_id: id, record_name: name, text: text.slice(0, 4000), changes: { done, status: done.includes(MOD[mod].status) ? st : null, next_step: next || null, next_by: by || null },
    result: warn.length ? "partly" : "saved", message: warn.join(" ").slice(0, 500) || null, undo });
  return { ok: true, name, done, warnings: warn, log_id: logId };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  let body: any = {}; try { body = await req.json(); } catch (_) {}
  const me = await caller((req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, ""));
  if (!me) return json({ error: "Please sign in to One View again." }, 401);
  if (!me.crm) return json({ error: "Your One View account does not have the CRM Dashboard. Ask an Admin to turn it on for you." }, 403);
  try {
    if (body.action === "meta") {
      const m = await meta();
      return json({ ok: true, me: { email: me.email, name: me.name, boss: me.boss }, stages: m.Deals.statuses || [], lead_statuses: m.Leads.statuses || [], deal_log: m.Deals.logLabel || "Status & Action Items", lead_log: m.Leads.logLabel || "Sales Feedback" });
    }
    if (body.action === "record") {
      const mod = String(body.module || ""), id = String(body.id || "");
      if (!MOD[mod] || !/^\d{6,25}$/.test(id)) return json({ error: "Pick a lead or deal first." }, 400);
      const [rec, notes] = await Promise.all([getRecord(mod, id), z(`${mod}/${id}/Notes?fields=Note_Title,Note_Content,Created_Time,Created_By&per_page=50`).catch((e) => ({ data: [], error: String(e.message || e) }))]);
      const log = String(rec[MOD[mod].log] || "");
      return json({ ok: true, name: MOD[mod].name(rec), owner: ownerOf(rec), can: canEdit(me, rec), status: rec[MOD[mod].status] || "", last_contact: rec.Last_Contact || "",
        log_tail: log.length > 900 ? "…" + log.slice(-900) : log,
        notes_error: (notes as any).error || undefined, notes: (notes.data || []).sort((a: any, b: any) => String(b.Created_Time).localeCompare(String(a.Created_Time))).slice(0, 5).map((n: any) => ({ title: n.Note_Title || "", text: String(n.Note_Content || "").slice(0, 600), at: n.Created_Time || "", by: (n.Created_By && n.Created_By.name) || "" })) });
    }
    if (body.action === "find") {
      const emails = [...new Set((Array.isArray(body.emails) ? body.emails : []).map((x: any) => String(x || "").trim().toLowerCase()).filter((x: string) => /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(x)))].slice(0, 30) as string[];
      if (!emails.length) return json({ error: "No email addresses found in what you pasted." }, 400);
      const res: any[] = [];
      for (let i = 0; i < emails.length; i += 4) res.push(...await Promise.all(emails.slice(i, i + 4).map((e) => findByEmail(me, e).catch((err) => ({ email: e, leads: [], deals: [], error: String(err.message || err).slice(0, 200) })))));
      return json({ ok: true, results: res });
    }
    if (body.action === "add_update") return json(await addUpdate(me, body));
    if (body.action === "undo") return json(await undoUpdate(me, parseInt(body.log_id, 10)));
    if (body.action === "my_log") {
      const rows = await (await rest(`crm_update_log?select=id,at,by_name,module,record_id,record_name,result,message,undone_at&order=at.desc&limit=50${me.boss ? "" : "&by_email=eq." + encodeURIComponent(me.email)}`)).json();
      return json({ ok: true, rows: Array.isArray(rows) ? rows : [] });
    }
    return json({ error: "Unknown action" }, 400);
  } catch (e) {
    return json({ error: String((e as Error).message || e).slice(0, 400) }, (e as any).status && (e as any).status < 500 ? (e as any).status : 500);
  }
});
