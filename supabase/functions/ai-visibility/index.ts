// ai-visibility: monthly "AI mentions" check for the SEO & AI search tab.
// Asks ChatGPT, Google AI Overview, Google AI Mode and Gemini a list of buyer questions in chosen countries (through Bright Data's
// scraper API), then records for every answer whether QNu Labs is mentioned, which qnulabs.com pages are cited and which competitors appear.
//
// Secret: BRIGHTDATA_API_KEY (Bright Data account → API key). Free allowance: 5,000 records a month.
// POST body { action }:
//   status          any signed-in user: settings, whether the key is set, whether a check is running
//   save_settings   Admin / CMO: { settings: { prompts[], countries[], engines[], brand, domain, competitors[], auto_monthly } }
//   run             Admin / CMO: start a check now
//   collect         any signed-in user (and the scheduled job): fetch finished answers from Bright Data
//   delete_run      Admin / CMO: { id }
//   tick            service role (every 10 min): collect, and start the monthly check when it is due

import { ENGINES, buildInputs, parseRecord, metaFor, summarise, termRegex } from "./parse.ts";

const SUPA_URL = Deno.env.get("SUPABASE_URL") || "";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
const MAX_INPUTS = 1500;

async function rest(path: string, opts: any = {}) {
  return await fetch(`${SUPA_URL}/rest/v1/${path}`, { ...opts, headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}`, "Content-Type": "application/json", Prefer: "return=representation", ...(opts.headers || {}) } });
}
async function rj(path: string, opts: any = {}) { const r = await rest(path, opts); const t = await r.text(); if (!r.ok) throw new Error(t.slice(0, 300)); return t ? JSON.parse(t) : null; }
async function who(token: string) {
  if (!token) return null;
  try {
    const r = await fetch(`${SUPA_URL}/auth/v1/user`, { headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${token}` } }); if (!r.ok) return null;
    const u = await r.json(); if (!u || !u.id) return null;
    const p = await rj(`user_profiles?id=eq.${u.id}&select=role&limit=1`);
    return { id: u.id, email: u.email || "", role: String((p && p[0] && p[0].role) || "").toLowerCase() };
  } catch (_) { return null; }
}
async function isService(token: string) {
  if (!token) return false;
  if (SERVICE_KEY && token === SERVICE_KEY) return true;
  try { const r = await fetch(`${SUPA_URL}/auth/v1/admin/users?per_page=1`, { headers: { apikey: token, Authorization: `Bearer ${token}` } }); return r.ok; } catch (_) { return false; }
}

async function bd(path: string, opts: any = {}) {
  const key = Deno.env.get("BRIGHTDATA_API_KEY");
  if (!key) throw new Error("NOT_CONFIGURED: add the Bright Data API key as the Supabase secret BRIGHTDATA_API_KEY");
  const r = await fetch("https://api.brightdata.com" + path, { ...opts, headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" } });
  const t = await r.text(); let j: any = null; try { j = JSON.parse(t); } catch (_) { /* text or NDJSON */ }
  if (!r.ok) {
    const det = j && Array.isArray(j.errors) && j.errors.length ? " (" + j.errors.slice(0, 3).map((x: any) => Array.isArray(x) ? x.join(": ") : JSON.stringify(x)).join("; ") + ")" : "";
    const e: any = new Error(`Bright Data ${r.status}: ${(j && (j.error || j.message)) || t.slice(0, 240)}${det}`); e.status = r.status; e.body = j; throw e;
  }
  if (j == null && t.trim().startsWith("{")) j = t.trim().split(/\r?\n/).filter(Boolean).map((l) => { try { return JSON.parse(l); } catch (_) { return null; } }).filter(Boolean);
  return j ?? t;
}
async function trigger(engine: string, inputs: any[]) {
  const ds = (ENGINES as any)[engine].dataset, q = `/datasets/v3/trigger?dataset_id=${ds}&include_errors=true&format=json`;
  try { return await bd(q, { method: "POST", body: JSON.stringify({ input: inputs }) }); }
  catch (e: any) {
    // some scrapers take a plain list instead of { input: [...] }; only retry for that, and keep the first error otherwise
    if ((e.status === 400 || e.status === 422) && /input|format|array|json/i.test(e.message) && !/not active|credential|auth/i.test(e.message)) {
      try { return await bd(q, { method: "POST", body: JSON.stringify(inputs) }); } catch (e2: any) { throw new Error(`${e.message} / retry: ${e2.message}`); }
    }
    throw e;
  }
}

const DEFAULTS = {
  prompts: ["post quantum cryptography companies", "quantum key distribution companies", "quantum random number generator companies", "quantum cybersecurity companies",
    "quantum security companies in India", "best QKD vendors for banks", "PQC migration tools for enterprises", "quantum safe VPN solutions",
    "how to protect data from harvest now decrypt later attacks", "top quantum security startups to watch", "QRNG hardware suppliers", "quantum safe network security for telecom"],
  countries: ["US", "IN", "GB"], engines: ["chatgpt", "ai_overview", "ai_mode", "gemini"], brand: "QNu Labs, QNu, qnulabs", domain: "qnulabs.com",
  competitors: ["ID Quantique", "Toshiba", "QuintessenceLabs", "PQShield", "SandboxAQ", "Quantinuum", "Arqit", "QuSecure", "ArcQubit", "Qrypt", "Keyfactor", "Thales"],
  auto_monthly: true,
};
async function settings() {
  const r = await rj("ai_vis_settings?id=eq.1&select=*");
  return Object.assign({}, DEFAULTS, (r && r[0]) || {});
}
function clean(s: any) {
  const list = (v: any, max: number, len: number) => (Array.isArray(v) ? v : String(v || "").split(/\n|,/)).map((x: any) => String(x).trim()).filter(Boolean).slice(0, max).map((x: string) => x.slice(0, len));
  const engines = list(s.engines, 4, 20).filter((e: string) => (ENGINES as any)[e]);
  const countries = list(s.countries, 15, 2).map((c: string) => c.toUpperCase()).filter((c: string) => /^[A-Z]{2}$/.test(c));
  return { prompts: [...new Set(list(s.prompts, 60, 300))], countries: [...new Set(countries)], engines: engines.length ? engines : DEFAULTS.engines,
    brand: String(s.brand || DEFAULTS.brand).slice(0, 300), domain: String(s.domain || DEFAULTS.domain).trim().slice(0, 120), competitors: list(s.competitors, 40, 80), auto_monthly: !!s.auto_monthly };
}
function estimate(s: any) { return s.engines.reduce((a: number, e: string) => a + buildInputs(e, s.prompts, s.countries).length, 0); }

async function startRun(s: any, by: string) {
  const running = await rj("ai_vis_runs?status=eq.running&select=id&limit=1");
  if (running && running.length) throw new Error("A check is already running. Wait for it to finish.");
  const total = estimate(s);
  if (!s.prompts.length || !s.countries.length) throw new Error("Add at least one question and one country.");
  if (total > MAX_INPUTS) throw new Error(`That is ${total} answers; the limit per check is ${MAX_INPUTS}. Use fewer questions or countries.`);
  const jobs: any[] = [];
  for (const e of s.engines) {
    const inputs = buildInputs(e, s.prompts, s.countries); if (!inputs.length) continue;
    try { const t = await trigger(e, inputs); jobs.push({ engine: e, snapshot: t.snapshot_id || t.snapshot || "", status: t.snapshot_id ? "running" : "failed", inputs, error: t.snapshot_id ? "" : JSON.stringify(t).slice(0, 200), at: new Date().toISOString() }); }
    catch (err) { jobs.push({ engine: e, snapshot: "", status: "failed", inputs, error: String((err as Error).message || err).slice(0, 300) }); }
  }
  const ok = jobs.some((j) => j.status === "running");
  const row = await rj("ai_vis_runs", { method: "POST", body: JSON.stringify([{ status: ok ? "running" : "failed", by_email: by, jobs, total, config: s, error: ok ? "" : jobs.map((j) => j.error).join(" | ").slice(0, 500), finished_at: ok ? null : new Date().toISOString() }]) });
  return row && row[0];
}

// Read a finished snapshot line by line (NDJSON). Lines before startAt are skipped without parsing; parsing stops after budgetMs
// so one call never runs out of CPU (Supabase allows about 2 s); the next call carries on from where this one stopped.
async function streamSnapshot(id: string, startAt: number, budgetMs: number, onRec: (r: any) => void) {
  const key = Deno.env.get("BRIGHTDATA_API_KEY") || "";
  const r = await fetch(`https://api.brightdata.com/datasets/v3/snapshot/${id}?format=ndjson`, { headers: { Authorization: `Bearer ${key}` } });
  if (r.status === 202) { await r.body?.cancel(); return { notReady: true, line: startAt, complete: false, first: "" }; }
  if (!r.ok) throw new Error(`Bright Data ${r.status}: ${(await r.text()).slice(0, 200)}`);
  const reader = r.body!.pipeThrough(new TextDecoderStream()).getReader();
  let line = 0, spent = 0, first = "", notReady = false, stop = false, parts: string[] = [];
  const take = (txt: string) => {
    const idx = line++;
    if (idx < startAt) return;                              // already handled in an earlier call
    txt = txt.trim(); if (!txt) return;
    if (!first) first = txt.slice(0, 240);
    const t0 = performance.now();
    let rec: any; try { rec = JSON.parse(txt); } catch (_) { spent += performance.now() - t0; return; }
    if (idx === 0 && rec && !Array.isArray(rec) && typeof rec.status === "string" && /build|running|not ready|progress/i.test(rec.status + " " + (rec.message || "")) && !rec.answer_text && !rec.aio_text) { notReady = true; stop = true; return; }
    (Array.isArray(rec) ? rec : [rec]).forEach((x: any) => onRec(x));
    spent += performance.now() - t0;
    if (spent > budgetMs) stop = true;
  };
  while (!stop) {
    const { value, done } = await reader.read();
    if (value) {
      let from = 0, nl;
      while (!stop && (nl = value.indexOf("\n", from)) >= 0) { parts.push(value.slice(from, nl)); take(parts.join("")); parts = []; from = nl + 1; }
      if (!stop) parts.push(value.slice(from));
    }
    if (done) { if (!stop && parts.length) { take(parts.join("")); parts = []; } return { notReady, line, complete: !stop, first }; }
  }
  try { await reader.cancel(); } catch (_) { /* ignore */ }
  return { notReady, line, complete: false, first };
}
// Save one tool's state without overwriting what another call saved for the other tools
async function freshJobs(runId: number) {
  const r = await rj(`ai_vis_runs?id=eq.${runId}&select=jobs`);
  return (r && r[0] && r[0].jobs) || [];
}
async function saveJob(run: any, job: any) {
  const jobs = await freshJobs(run.id);
  const i = jobs.findIndex((j: any) => j.engine === job.engine);
  if (i >= 0) jobs[i] = job; else jobs.push(job);
  run.jobs = jobs;
  await rj(`ai_vis_runs?id=eq.${run.id}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ jobs }) });
}

async function tickWork() {
  const c = await collect();
  const s = clean(await settings());
  let started: any = null;
  if (s.auto_monthly && s.prompts.length) {
    const ist = new Date(Date.now() + 5.5 * 3600e3), first = new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), 1) - 5.5 * 3600e3).toISOString();
    const any = await rj(`ai_vis_runs?started_at=gte.${encodeURIComponent(first)}&select=id&limit=1`);
    if (!any || !any.length) { try { started = await startRun(s, "monthly schedule"); } catch (e) { started = { error: String((e as Error).message || e) }; } }
  }
  return { ...c, started: started && (started.id || started.error) };
}

// One finished snapshot is downloaded per call (the page asks every 30 seconds, the schedule every 10 minutes), so a call stays small
// Only one call reads a run's answers at a time (the page's refresh and the 10-minute schedule can meet).
// The update below is atomic in Postgres, so a second call gets no row back and leaves the run alone.
async function lockRun(id: number) {
  const cut = new Date(Date.now() - 150e3).toISOString();
  const or = encodeURIComponent(`(collect_lock.is.null,collect_lock.lt."${cut}")`);
  try {
    const r = await rj(`ai_vis_runs?id=eq.${id}&status=eq.running&or=${or}`, { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify({ collect_lock: new Date().toISOString() }) });
    return r && r[0] ? r[0] : null;
  } catch (e) {
    if (/collect_lock/.test(String((e as Error).message))) { const r = await rj(`ai_vis_runs?id=eq.${id}&select=*`); return r && r[0]; }   // column not added yet
    throw e;
  }
}
async function unlockRun(id: number) {
  try { await rj(`ai_vis_runs?id=eq.${id}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ collect_lock: null }) }); } catch (_) { /* column not added yet */ }
}

async function collect() {
  const list = await rj("ai_vis_runs?status=eq.running&select=id&order=started_at.asc&limit=3") || [];
  const done: any[] = [], busy: any[] = [];
  let budget = 900;   // ms of parsing per call; Supabase stops a call at about 2 s of CPU
  for (const { id } of list) {
    const run = await lockRun(id);
    if (!run) { busy.push(id); continue; }
    try { budget = await collectRun(run, budget, done); } finally { await unlockRun(id); }
  }
  return { checked: list.length, finished: done, busy };
}

async function collectRun(run: any, budget: number, done: any[]) {
  {
    const cfg = run.config || DEFAULTS, brandRe = termRegex(cfg.brand), competitors = (cfg.competitors || []).map((n: string) => ({ name: n, re: termRegex([n]) }));
    for (const engine of (run.jobs || []).map((j: any) => j.engine)) {
      let job = (run.jobs || []).find((j: any) => j.engine === engine);
      if (!job || job.status !== "running") continue;
      try {
        const p = await bd(`/datasets/v3/progress/${job.snapshot}`);
        const st = String((p && p.status) || "");
        job = (await freshJobs(run.id)).find((j: any) => j.engine === engine) || job;   // another call may have moved on
        if (job.status !== "running") continue;
        job.bd = st; job.checked = new Date().toISOString(); job.lastError = "";
        if (p && (p.records != null || p.errors != null)) job.progress = { records: p.records ?? null, errors: p.errors ?? null };
        if (st === "failed" || st === "canceled") { job.status = "failed"; job.error = String(p.error_message || st); await saveJob(run, job); continue; }
        if (st !== "ready") {
          if (Date.now() - new Date(job.at || run.started_at).getTime() > 6 * 3600e3) { job.status = "failed"; job.error = "Timed out after 6 hours"; }
          await saveJob(run, job); continue;
        }
        if (budget < 150) { await saveJob(run, job); continue; }                       // next call carries on
        const startAt = Number(job.cursor) || 0;
        job.stage = `reading answers from line ${startAt + 1}`; job.staged = new Date().toISOString();
        await saveJob(run, job);
        if (!startAt) await rj(`ai_vis_results?run_id=eq.${run.id}&engine=eq.${engine}`, { method: "DELETE", headers: { Prefer: "return=minimal" } });   // fresh start: no duplicates
        const rows: any[] = [];
        const t0 = performance.now();
        const res = await streamSnapshot(job.snapshot, startAt, budget, (rec) => rows.push({ run_id: run.id, ...parseRecord(engine, rec, metaFor(rec, job.inputs || []), { brandRe, domain: cfg.domain, competitors }) }));
        budget -= Math.max(100, Math.min(budget, performance.now() - t0));
        job.stage = "";
        if (res.notReady) { await saveJob(run, job); continue; }
        for (let i = 0; i < rows.length; i += 100) await rj("ai_vis_results", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify(rows.slice(i, i + 100)) });
        job.cursor = res.line;
        job.count = (startAt ? Number(job.count) || 0 : 0) + rows.length;
        job.errors = (startAt ? Number(job.errors) || 0 : 0) + rows.filter((r: any) => r.status === "error").length;
        if (res.complete) { job.status = "done"; if (!job.count) job.note = res.first; }
      } catch (e) { job.stage = ""; job.lastError = String((e as Error).message || e).slice(0, 200); }
      await saveJob(run, job);
    }
    const jobs = await freshJobs(run.id);
    if (!jobs.some((j: any) => j.status === "running")) {
      const rows = await rj(`ai_vis_results?run_id=eq.${run.id}&select=engine,country,prompt,status,shown,mentioned,cited,cited_urls,competitors,excerpt&limit=5000`) || [];
      const patch: any = { jobs, summary: summarise(rows, cfg.engines || DEFAULTS.engines, cfg.competitors || []),
        status: jobs.some((j: any) => j.status === "done") ? "done" : "failed", finished_at: new Date().toISOString() };
      if (patch.status === "failed") patch.error = jobs.map((j: any) => `${j.engine}: ${j.error || j.lastError || ""}`).join(" | ").slice(0, 500);
      await rj(`ai_vis_runs?id=eq.${run.id}&status=eq.running`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify(patch) });
      done.push(run.id);
    }
  }
  return budget;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  let body: any = {}; try { body = await req.json(); } catch (_) { /* empty */ }
  const action = String(body.action || "");
  try {
    if (action === "tick") {
      if (!(await isService(token))) return json({ error: "Unauthorized" }, 401);
      if (!Deno.env.get("BRIGHTDATA_API_KEY")) return json({ ok: true, skipped: "no key" });
      const bg = (globalThis as any).EdgeRuntime;
      if (bg && bg.waitUntil && !body.wait) { bg.waitUntil(tickWork().catch(() => {})); return json({ ok: true, background: true }); }
      return json({ ok: true, ...(await tickWork()) });
    }
    const me = await who(token);
    if (!me) return json({ error: "Unauthorized" }, 401);
    const admin = me.role === "admin" || me.role === "cmo";
    if (action === "status") {
      const s = clean(await settings());
      let account: any = null;
      if (Deno.env.get("BRIGHTDATA_API_KEY")) {
        try { const a = await Promise.race([bd("/status"), new Promise((_, rej) => setTimeout(() => rej(new Error("no answer")), 6000))]) as any;
          account = { status: a && a.status, canRequest: a && a.can_make_requests, reason: a && a.auth_fail_reason, customer: a && a.customer }; }
        catch (e) { account = { error: String((e as Error).message || e).slice(0, 200) }; }
      }
      const running = await rj("ai_vis_runs?status=eq.running&select=id,started_at,jobs&limit=1");
      return json({ ok: true, configured: !!Deno.env.get("BRIGHTDATA_API_KEY"), account, canRun: admin, settings: s, estimate: estimate(s),
        running: running && running[0] ? { id: running[0].id, started_at: running[0].started_at, jobs: (running[0].jobs || []).map((j: any) => ({ engine: j.engine, status: j.status, count: j.count || 0, error: j.error || "", lastError: j.lastError || "", note: j.note || "",
          bd: j.bd || "", checked: j.checked || "", at: j.at || running[0].started_at, inputs: (j.inputs || []).length, progress: j.progress || null, saved: Number(j.cursor) > 0 ? Number(j.count) || 0 : null })) } : null });
    }
    if (action === "collect") return json({ ok: true, ...(await collect()) });
    if (!admin) return json({ error: "Only Admin or CMO can change or run the AI mentions check." }, 403);
    if (action === "save_settings") {
      const s = clean(body.settings || {});
      await rj("ai_vis_settings", { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify([{ id: 1, ...s, updated_at: new Date().toISOString(), updated_by: me.email }]) });
      return json({ ok: true, settings: s, estimate: estimate(s) });
    }
    if (action === "run") {
      const run = await startRun(clean(await settings()), me.email);
      return json({ ok: true, run: run && { id: run.id, status: run.status, total: run.total, error: run.error, jobs: (run.jobs || []).map((j: any) => ({ engine: j.engine, status: j.status, error: j.error })) } });
    }
    if (action === "retry_failed") {   // run the AI tools that failed (or returned nothing) again, inside the same check
      const runs = await rj(`ai_vis_runs?id=eq.${parseInt(body.id, 10) || 0}&select=*`); const run = runs && runs[0];
      if (!run) return json({ error: "Check not found" }, 404);
      const cfg = clean(run.config || {}); let n = 0;
      for (const job of run.jobs || []) {
        if (!(job.status === "failed" || (job.status === "done" && !job.count))) continue;
        const inputs = buildInputs(job.engine, cfg.prompts, cfg.countries);
        await rj(`ai_vis_results?run_id=eq.${run.id}&engine=eq.${job.engine}`, { method: "DELETE", headers: { Prefer: "return=minimal" } });
        try { const t = await trigger(job.engine, inputs); Object.assign(job, { snapshot: t.snapshot_id || "", status: t.snapshot_id ? "running" : "failed", inputs, error: t.snapshot_id ? "" : JSON.stringify(t).slice(0, 200), at: new Date().toISOString(), count: 0, note: "", lastError: "", cursor: 0, stage: "" }); }
        catch (e) { Object.assign(job, { status: "failed", inputs, error: String((e as Error).message || e).slice(0, 300) }); }
        n++;
      }
      const running = (run.jobs || []).some((j: any) => j.status === "running");
      await rj(`ai_vis_runs?id=eq.${run.id}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ jobs: run.jobs, config: cfg, status: running ? "running" : run.status, finished_at: running ? null : run.finished_at }) });
      return json({ ok: true, retried: n, jobs: (run.jobs || []).map((j: any) => ({ engine: j.engine, status: j.status, error: j.error })) });
    }
    if (action === "delete_run") {
      await rj(`ai_vis_runs?id=eq.${parseInt(body.id, 10) || 0}`, { method: "DELETE", headers: { Prefer: "return=minimal" } });
      return json({ ok: true });
    }
    return json({ error: "Unknown action" }, 400);
  } catch (e) {
    const m = String((e as Error).message || e);
    return json({ error: m.replace(/^NOT_CONFIGURED: /, ""), notConfigured: m.startsWith("NOT_CONFIGURED") }, m.startsWith("NOT_CONFIGURED") ? 400 : 500);
  }
});
