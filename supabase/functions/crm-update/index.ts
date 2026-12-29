// crm-update: sales people add updates (notes, next step, stage, follow-up task) to their Zoho CRM leads and deals
// through One View's own Zoho connection. Step 1: find which Zoho settings this project has (names only, never values).
const SUPA_URL = Deno.env.get("SUPABASE_URL") || "";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (d: unknown, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
async function rest(path: string) {
  return await fetch(`${SUPA_URL}/rest/v1/${path}`, { headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}` } });
}
async function caller(token: string) {
  if (!token) return null;
  const r = await fetch(`${SUPA_URL}/auth/v1/user`, { headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${token}` } });
  if (!r.ok) return null;
  const u = await r.json(); if (!u || !u.id) return null;
  const rows = await (await rest(`user_profiles?id=eq.${encodeURIComponent(u.id)}&select=role,full_name,module_permissions&limit=1`)).json();
  const p = Array.isArray(rows) && rows[0] ? rows[0] : null; if (!p) return null;
  return { id: u.id, email: String(u.email || "").toLowerCase(), role: String(p.role || "").toLowerCase(), name: p.full_name || u.email };
}
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  let body: any = {}; try { body = await req.json(); } catch (_) {}
  const me = await caller((req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, ""));
  if (!me) return json({ error: "Please sign in to One View again." }, 401);
  if (body.action === "probe" && me.role === "admin") {
    const names = Object.keys(Deno.env.toObject()).filter((k) => /zoho/i.test(k)).sort();
    const out: any = { names, tokens: {} };
    let use = "";
    for (const v of ["ZOHO_CRM_REFRESH", "ZOHO_REFRESH_TOKEN"]) {
      const rt = Deno.env.get(v); if (!rt) continue;
      const r = await fetch("https://accounts.zoho.in/oauth/v2/token?" + new URLSearchParams({ refresh_token: rt, client_id: Deno.env.get("ZOHO_CLIENT_ID") || "", client_secret: Deno.env.get("ZOHO_CLIENT_SECRET") || "", grant_type: "refresh_token" }), { method: "POST" });
      const d = await r.json().catch(() => ({}));
      out.tokens[v] = { status: r.status, keys: Object.keys(d), scope: d.scope || "", api_domain: d.api_domain || "", error: d.error || "" };
      if (d.access_token && !use) { use = d.access_token; out.used = v; out.api = d.api_domain; }
      if (d.access_token) {
        const z = async (path: string) => { const r2 = await fetch(`${d.api_domain || "https://www.zohoapis.in"}/crm/v6/${path}`, { headers: { Authorization: `Zoho-oauthtoken ${d.access_token}` } }); const t = await r2.text(); let j: any = {}; try { j = JSON.parse(t); } catch (_) {} return { status: r2.status, code: j.code || (j.data && j.data[0] && j.data[0].code) || "", msg: j.message || "", j }; };
        const notes = await z("Notes?per_page=1&fields=Note_Title");
        const tasks = await z("Tasks?per_page=1&fields=Subject");
        const fd = await z("settings/fields?module=Deals");
        const fl = await z("settings/fields?module=Leads");
        const pick = (f: any) => ({ api: f.api_name, label: f.field_label, type: f.data_type, values: (f.pick_list_values || []).map((x: any) => x.actual_value).slice(0, 30) });
        out.tokens[v].checks = {
          notes: { s: notes.status, code: notes.code, msg: notes.msg }, tasks: { s: tasks.status, code: tasks.code, msg: tasks.msg },
          deal_fields: fd.status === 200 ? (fd.j.fields || []).filter((f: any) => /stage|next|follow|closing|remark|status|update|comment|description/i.test(f.api_name + " " + f.field_label)).map(pick) : { s: fd.status, code: fd.code, msg: fd.msg },
          lead_fields: fl.status === 200 ? (fl.j.fields || []).filter((f: any) => /stage|next|follow|status|remark|update|comment|description|last/i.test(f.api_name + " " + f.field_label)).map(pick) : { s: fl.status, code: fl.code, msg: fl.msg },
        };
      }
    }
    return json(out);
  }
  return json({ error: "Unknown action" }, 400);
});
