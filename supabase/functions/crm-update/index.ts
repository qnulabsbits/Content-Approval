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
    return json({ names });
  }
  return json({ error: "Unknown action" }, 400);
});
