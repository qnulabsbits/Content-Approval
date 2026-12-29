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

// ── Claude connector (MCP) ───────────────────────────────────────
// Claude connects to .../functions/v1/crm-update/mcp and signs each person in with their One View account
// (Supabase Auth OAuth 2.1 server; the consent page is oneview.qnulabs.in/oauth-consent.html).
// The tools act as that person, with the same rules as One View's Add update.
const MCP_RESOURCE = `${SUPA_URL}/functions/v1/crm-update/mcp`;
const PRM_URL = `${SUPA_URL}/functions/v1/crm-update/mcp/.well-known/oauth-protected-resource`;
const MCP_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
const MCP_INSTRUCTIONS = `One View CRM looks up QNu Labs' Zoho CRM leads and deals and saves sales updates to them as the signed-in One View user.
Find the record first: find_customer with the customer's email address works best; search_crm finds by company or person name.
Prefer an open deal owned by the user; otherwise their lead. When several records match, ask the user which one.
Before add_update, show the user the record you picked and the exact update text, and save only after they agree.
Write updates as plain, factual text: what happened and what was agreed, without greetings or sign-offs. Put the next action in next_step, with next_step_by (YYYY-MM-DD) when a date is known.
A user can update only the leads and deals they own in Zoho (Admin and CMO can update any). Every saved update can be undone for 7 days with undo_update.`;
const T = (name: string, title: string, description: string, properties: any, required: string[], ann: any) =>
  ({ name, title, description, inputSchema: { type: "object", properties, required, additionalProperties: false }, annotations: { title, ...ann } });
const READ = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const TYPE = { type: "string", enum: ["lead", "deal"], description: "Whether the record is a lead or a deal." };
const RID = { type: "string", description: "The record's Zoho ID, from find_customer or search_crm." };
const MCP_TOOLS = [
  T("find_customer", "Find a customer's leads and deals", "Find the Zoho CRM deals and leads for a customer by their email address. Returns each record's ID, name, stage or status, owner, and whether the signed-in user can update it.",
    { email: { type: "string", description: "The customer's email address." } }, ["email"], READ),
  T("search_crm", "Search leads and deals by name", "Search Zoho CRM deals and leads by company, deal or person name, when the email address is not known.",
    { name: { type: "string", description: "Company, deal or person name (at least 2 letters)." } }, ["name"], READ),
  T("get_record", "Read a lead or deal", "Read a lead or deal: owner, current stage or status, the stages or statuses it can move to, and its most recent updates.",
    { type: TYPE, id: RID }, ["type", "id"], READ),
  T("add_update", "Save an update to Zoho", "Save a sales update to a lead or deal in Zoho CRM as the signed-in user. It is saved as a note with the user's name and, unless switched off, added with today's date to the running log field (Status & Action Items on deals, Sales Feedback on leads). On deals it also sets Last Contact to today and adds next_step to the Next Step Form; on leads next_step becomes a Zoho task for the owner. Show the user the text and the record first.",
    { type: TYPE, id: RID,
      update: { type: "string", description: "The update text: what happened and what was agreed. Plain text." },
      next_step: { type: "string", description: "Optional. The next action, in a short sentence." },
      next_step_by: { type: "string", description: "Optional. Date for the next step, YYYY-MM-DD." },
      stage_or_status: { type: "string", description: "Optional. New deal stage or lead status, exactly as listed by get_record. Leave out to keep it." },
      add_to_log: { type: "boolean", description: "Also add the update to the running log field. Default true." },
      set_last_contact: { type: "boolean", description: "Deals only: set Last Contact to today. Default true." } },
    ["type", "id", "update"], { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false }),
  T("undo_update", "Undo an update", "Take back an update saved in the last 7 days: deletes its note and task, and puts back the fields it changed unless someone changed them since.",
    { update_id: { type: "integer", description: "The update_id returned by add_update or my_recent_updates." } }, ["update_id"], { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false }),
  T("my_recent_updates", "My recent updates", "List the updates the signed-in user saved recently (Admin and CMO see everyone's), with their update_id.", {}, [], READ),
];
const modOf = (t: any) => String(t || "").toLowerCase() === "deal" ? "Deals" : String(t || "").toLowerCase() === "lead" ? "Leads" : "";
const forClaude = (x: any) => ({ id: x.id, name: x.name, ...(x.stage !== undefined ? { stage: x.stage } : {}), ...(x.status !== undefined ? { status: x.status } : {}),
  ...(x.account ? { account: x.account } : {}), ...(x.company ? { company: x.company } : {}), ...(x.email ? { email: x.email } : {}), owner: x.owner && x.owner.name, you_can_update: !!x.can });
async function mcpTool(me: any, name: string, a: any) {
  if (!me.crm) throw new Error("This One View account does not have the CRM Dashboard. Ask an Admin to turn it on.");
  a = a || {};
  if (name === "find_customer") {
    const e = String(a.email || "").trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(e)) throw new Error("Give the customer's email address.");
    const r = await findByEmail(me, e);
    return { email: e, ...(r.contact ? { contact: r.contact } : {}), deals: r.deals.map((d: any) => ({ type: "deal", ...forClaude(d) })), leads: r.leads.map((l: any) => ({ type: "lead", ...forClaude(l) })),
      ...(r.error ? { search_error: r.error } : {}), ...(!r.deals.length && !r.leads.length ? { note: "Not found in Zoho as a lead or a deal contact. Try search_crm with the company name." } : {}) };
  }
  if (name === "search_crm") {
    const r = await searchByWord(me, String(a.name || ""));
    return { deals: r.deals.map((d: any) => ({ type: "deal", ...forClaude(d) })), leads: r.leads.map((l: any) => ({ type: "lead", ...forClaude(l) })) };
  }
  if (name === "get_record") {
    const mod = modOf(a.type), id = String(a.id || "");
    if (!mod || !/^\d{6,25}$/.test(id)) throw new Error("Give type (lead or deal) and the record's Zoho ID.");
    const [rec, notes, M] = await Promise.all([getRecord(mod, id), z(`${mod}/${id}/Notes?fields=Note_Title,Note_Content,Created_Time,Created_By&per_page=50`).catch(() => ({ data: [] })), meta()]);
    const log = String(rec[MOD[mod].log] || ""), mm = M[mod];
    const options = mod === "Deals" ? [...new Set([...(mm.used || []), ...(mm.statuses || [])])] : (mm.statuses || []);
    return { type: mod === "Deals" ? "deal" : "lead", id, name: MOD[mod].name(rec), owner: ownerOf(rec).name, you_can_update: canEdit(me, rec),
      [mod === "Deals" ? "stage" : "status"]: rec[MOD[mod].status] || "", [mod === "Deals" ? "stage_options" : "status_options"]: options,
      ...(mod === "Deals" ? { last_contact: rec.Last_Contact || "", account: (rec.Account_Name && rec.Account_Name.name) || "" } : { company: rec.Company || "", email: rec.Email || "" }),
      [mod === "Deals" ? "status_and_action_items_latest" : "sales_feedback_latest"]: log.length > 1500 ? "…" + log.slice(-1500) : log,
      recent_notes: (notes.data || []).sort((x: any, y: any) => String(y.Created_Time).localeCompare(String(x.Created_Time))).slice(0, 5)
        .map((n: any) => ({ at: n.Created_Time, by: (n.Created_By && n.Created_By.name) || "", text: String(n.Note_Content || "").slice(0, 700) })),
      zoho_link: `https://crm.zoho.in/crm/org60027498797/tab/${mod}/${id}` };
  }
  if (name === "add_update") {
    const mod = modOf(a.type);
    if (!mod) throw new Error("type must be lead or deal.");
    const r = await addUpdate(me, { module: mod, id: a.id, text: a.update, next_step: a.next_step, next_by: a.next_step_by, status: a.stage_or_status,
      to_log: a.add_to_log !== false, last_contact: a.set_last_contact !== false });
    const lab: Record<string, string> = { note: "note", Action_Items: "Status & Action Items", Sales_Feedback: "Sales Feedback", Stage: "stage", Lead_Status: "lead status", Last_Contact: "Last Contact", Subform_1: "Next Step Form", task: "next-step task" };
    return { saved: true, record: r.name, saved_to: r.done.map((k: string) => lab[k] || k), warnings: r.warnings, update_id: r.log_id,
      zoho_link: `https://crm.zoho.in/crm/org60027498797/tab/${mod}/${a.id}` };
  }
  if (name === "undo_update") { const r = await undoUpdate(me, parseInt(a.update_id, 10)); return { undone: true, ...r }; }
  if (name === "my_recent_updates") {
    const rows = await (await rest(`crm_update_log?select=id,at,by_name,module,record_id,record_name,result,undone_at&order=at.desc&limit=20${me.boss ? "" : "&by_email=eq." + encodeURIComponent(me.email)}`)).json();
    return { updates: (Array.isArray(rows) ? rows : []).map((x: any) => ({ update_id: x.id, at: x.at, by: x.by_name, type: x.module === "Deals" ? "deal" : "lead", record: x.record_name, record_id: x.record_id, result: x.undone_at ? "undone" : x.result })) };
  }
  throw new Error("Unknown tool: " + name);
}
async function mcp(req: Request) {
  const H = { ...CORS, "Access-Control-Expose-Headers": "WWW-Authenticate, Mcp-Session-Id" };
  if (req.method === "GET") return new Response("Use POST.", { status: 405, headers: { ...H, Allow: "POST" } });
  if (req.method === "DELETE") return new Response(null, { status: 204, headers: H });
  if (req.method !== "POST") return new Response(null, { status: 405, headers: { ...H, Allow: "POST" } });
  const tok = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  let me: any = await caller(tok);
  if (!me && tok && tok !== Deno.env.get("SUPABASE_ANON_KEY")) {   // signed in, but no One View profile: the tools explain, rather than asking to sign in again
    const u = await fetch(`${SUPA_URL}/auth/v1/user`, { headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${tok}` } });
    if (u.ok) me = { id: "", email: "", role: "", boss: false, crm: false, name: "" };
  }
  if (!me) return new Response(JSON.stringify({ error: "invalid_token", error_description: "Sign in with your One View account." }), { status: 401,
    headers: { ...H, "Content-Type": "application/json", "WWW-Authenticate": `Bearer resource_metadata="${PRM_URL}", scope="openid email profile"` } });
  let msg: any; try { msg = await req.json(); } catch (_) { return json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }); }
  const one = async (m: any) => {
    if (!m || m.jsonrpc !== "2.0" || typeof m.method !== "string") return m && m.id !== undefined ? { jsonrpc: "2.0", id: m.id ?? null, error: { code: -32600, message: "Invalid request" } } : null;
    const reply = (result: any) => ({ jsonrpc: "2.0", id: m.id, result });
    if (m.id === undefined || m.id === null) return null;   // notifications need no answer
    if (m.method === "initialize") {
      const want = m.params && m.params.protocolVersion;
      return reply({ protocolVersion: MCP_VERSIONS.includes(want) ? want : MCP_VERSIONS[1], capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "oneview-crm", title: "One View CRM", version: "1.0.0" }, instructions: MCP_INSTRUCTIONS });
    }
    if (m.method === "ping") return reply({});
    if (m.method === "tools/list") return reply({ tools: MCP_TOOLS });
    if (m.method === "resources/list") return reply({ resources: [] });
    if (m.method === "prompts/list") return reply({ prompts: [] });
    if (m.method === "tools/call") {
      const p = m.params || {};
      try { const out = await mcpTool(me, String(p.name || ""), p.arguments); return reply({ content: [{ type: "text", text: JSON.stringify(out, null, 1) }] }); }
      catch (e) { return reply({ content: [{ type: "text", text: String((e as Error).message || e).slice(0, 500) }], isError: true }); }
    }
    return { jsonrpc: "2.0", id: m.id, error: { code: -32601, message: "Method not found: " + m.method } };
  };
  if (Array.isArray(msg)) { const outs = (await Promise.all(msg.map(one))).filter(Boolean); return outs.length ? json(outs) : new Response(null, { status: 202, headers: H }); }
  const out = await one(msg);
  return out ? json(out) : new Response(null, { status: 202, headers: H });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: { ...CORS, "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS", "Access-Control-Allow-Headers": CORS["Access-Control-Allow-Headers"] + ", mcp-session-id, mcp-protocol-version" } });
  const path = new URL(req.url).pathname;
  if (/\/\.well-known\/oauth-protected-resource/.test(path)) {
    return json({ resource: MCP_RESOURCE, authorization_servers: [`${SUPA_URL}/auth/v1`], bearer_methods_supported: ["header"], scopes_supported: ["openid", "email", "profile"], resource_name: "One View CRM" });
  }
  if (/\/mcp\/?$/.test(path)) { try { return await mcp(req); } catch (e) { return json({ jsonrpc: "2.0", id: null, error: { code: -32603, message: String((e as Error).message || e).slice(0, 300) } }, 500); } }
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
