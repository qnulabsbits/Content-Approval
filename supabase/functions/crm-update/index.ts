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
    const out: any = {};
    const rt = Deno.env.get("ZOHO_CRM_REFRESH") || "";
    const r = await fetch("https://accounts.zoho.in/oauth/v2/token?" + new URLSearchParams({ refresh_token: rt, client_id: Deno.env.get("ZOHO_CLIENT_ID") || "", client_secret: Deno.env.get("ZOHO_CLIENT_SECRET") || "", grant_type: "refresh_token" }), { method: "POST" });
    const d = await r.json().catch(() => ({}));
    const z = async (path: string) => { const r2 = await fetch(`https://www.zohoapis.in/crm/v6/${path}`, { headers: { Authorization: `Zoho-oauthtoken ${d.access_token}` } }); const t = await r2.text(); let j: any = {}; try { j = JSON.parse(t); } catch (_) {} return { status: r2.status, j }; };
    const pick = (f: any) => ({ api: f.api_name, label: f.field_label, type: f.data_type, custom: f.custom_field, values: (f.pick_list_values || []).map((x: any) => x.actual_value).slice(0, 20) });
    const sf = await z("settings/fields?module=Subform_1"); out.subform = sf.status === 200 ? (sf.j.fields || []).map(pick) : sf;
    const dl = await z("settings/fields?module=Deals"); out.deal_custom = (dl.j.fields || []).filter((f: any) => f.custom_field).map(pick);
    const ld = await z("settings/fields?module=Leads"); out.lead_custom = (ld.j.fields || []).filter((f: any) => f.custom_field).map(pick);
    const deals = await z("Deals?fields=Deal_Name,Action_Items,Subform_1,Modified_Time,Owner&sort_by=Modified_Time&sort_order=desc&per_page=4");
    out.deals = (deals.j.data || []).map((x: any) => ({ owner: x.Owner && x.Owner.email, action_len: String(x.Action_Items || "").length, action_head: String(x.Action_Items || "").slice(0, 160), sub: (x.Subform_1 || []).slice(-2) }));
    const notes = await z("Notes?fields=Note_Title,Note_Content,Parent_Id,Created_Time,Created_By&sort_by=Created_Time&sort_order=desc&per_page=6");
    out.notes = (notes.j.data || []).map((x: any) => ({ t: x.Note_Title, len: String(x.Note_Content || "").length, head: String(x.Note_Content || "").slice(0, 100), mod: x.$se_module || (x.Parent_Id && x.Parent_Id.module && x.Parent_Id.module.api_name), at: x.Created_Time }));
    return json(out);
  }
  return json({ error: "Unknown action" }, 400);
});
