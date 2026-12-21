// SEO & AI search for the One View Analytics page.
//  seoReport: live numbers from Search Console (overall + Google AI Overviews / AI Mode via scope "generativeAi")
//             and GA4 (visits from AI assistants such as ChatGPT, Gemini, Perplexity, Claude, Copilot).
//  seoAudit:  a read-only check of the public website (robots.txt, sitemap, AI crawler access, page tags,
//             structured data, images, content, speed). The checklist and scoring weights follow the
//             open-source claude-seo project (github.com/AgriciDaniel/claude-seo, MIT licence).
// Plain JavaScript inside a .ts file, so it also runs under Node for tests.

const num = (v) => { const x = parseFloat(v); return Number.isFinite(x) ? x : 0; };
const ymd = (d) => d.toISOString().slice(0, 10);

export function periods(from, to) {
  const f = new Date(from + "T00:00:00Z").getTime(), t = new Date(to + "T00:00:00Z").getTime();
  const days = Math.round((t - f) / 86400e3) + 1;
  return { from, to, pfrom: ymd(new Date(f - days * 86400e3)), pto: ymd(new Date(f - 86400e3)), days };
}

async function pool(items, size, fn) {
  const out = new Array(items.length); let i = 0;
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, async () => {
    while (i < items.length) { const k = i++; out[k] = await fn(items[k], k); }
  }));
  return out;
}

// ── AI assistants (GA4 session source) ──
export const AI_SOURCE_RE = "chatgpt|openai|perplexity|gemini|bard\\.google|claude|anthropic|copilot|deepseek|meta\\.ai|grok|you\\.com|phind|mistral|poe\\.com|kagi|duck\\.ai";
const AI_NAMES = [[/chatgpt|openai/i, "ChatGPT"], [/perplexity/i, "Perplexity"], [/gemini|bard/i, "Gemini"], [/claude|anthropic/i, "Claude"],
  [/copilot/i, "Microsoft Copilot"], [/deepseek/i, "DeepSeek"], [/meta\.ai/i, "Meta AI"], [/grok/i, "Grok"], [/you\.com/i, "You.com"],
  [/phind/i, "Phind"], [/mistral/i, "Mistral"], [/poe\.com/i, "Poe"], [/kagi/i, "Kagi"], [/duck\.ai/i, "Duck.ai"]];
export const aiName = (src) => { for (const [re, n] of AI_NAMES) if (re.test(src)) return n; return src; };
const BRAND_RE = "qnu|q nu|q-nu|qunu";

// ── Live report ──
// gsc(body) -> rows of searchAnalytics.query; ga4(body) -> rows of runReport (or null when GA4 is not set up)
export async function seoReport(gsc, ga4, from, to) {
  const P = periods(from, to);
  const cur = { startDate: from, endDate: to }, prv = { startDate: P.pfrom, endDate: P.pto };
  const [overall, ai, aiTraffic] = await Promise.all([
    seoOverall(gsc, P, cur, prv),
    seoGoogleAI(gsc, P, cur, prv).catch((e) => ({ ok: false, error: String((e && e.message) || e) })),
    ga4 ? seoAITraffic(ga4, P).catch((e) => ({ ok: false, error: String((e && e.message) || e) })) : Promise.resolve({ ok: false, error: "GA4 is not set up (GA4_PROPERTY_ID)." }),
  ]);
  return { period: P, ...overall, ai, aiTraffic, at: new Date().toISOString() };
}

const tot = (rows) => { const r = rows && rows[0]; return r ? { clicks: num(r.clicks), impressions: num(r.impressions), ctr: num(r.ctr), position: num(r.position) } : { clicks: 0, impressions: 0, ctr: 0, position: 0 }; };
function splitDaily(rows, from, keys) {
  const cur = [], prv = [];
  (rows || []).sort((a, b) => (a.keys[0] < b.keys[0] ? -1 : 1)).forEach((r) => {
    const o = { d: r.keys[0] }; keys.forEach((k) => (o[k] = num(r[k])));
    (r.keys[0] >= from ? cur : prv).push(o);
  });
  return { cur, prv };
}
function join(curRows, prvRows, limit) {
  const pm = new Map(); (prvRows || []).forEach((r) => pm.set(r.keys[0], r));
  return (curRows || []).slice(0, limit).map((r) => {
    const p = pm.get(r.keys[0]);
    return { key: r.keys[0], clicks: num(r.clicks), impressions: num(r.impressions), ctr: num(r.ctr), position: num(r.position),
      pclicks: p ? num(p.clicks) : 0, pimpressions: p ? num(p.impressions) : 0, pposition: p ? num(p.position) : 0, isNew: !p };
  });
}
function lost(curRows, prvRows, limit) {
  const cm = new Set((curRows || []).map((r) => r.keys[0]));
  return (prvRows || []).filter((r) => !cm.has(r.keys[0])).slice(0, limit)
    .map((r) => ({ key: r.keys[0], pclicks: num(r.clicks), pimpressions: num(r.impressions), pposition: num(r.position) }));
}
function buckets(rows) {
  const b = { top3: 0, top10: 0, top20: 0, beyond: 0, total: 0 };
  (rows || []).forEach((r) => { const p = num(r.position); b.total++; if (p <= 3) b.top3++; else if (p <= 10) b.top10++; else if (p <= 20) b.top20++; else b.beyond++; });
  return b;
}

async function seoOverall(gsc, P, cur, prv) {
  const qf = (op) => ({ dimensionFilterGroups: [{ filters: [{ dimension: "query", operator: op, expression: BRAND_RE }] }] });
  const jobs = {
    tc: () => gsc({ ...cur }), tp: () => gsc({ ...prv }),
    daily: () => gsc({ startDate: P.pfrom, endDate: P.to, dimensions: ["date"], rowLimit: 1000 }),
    qc: () => gsc({ ...cur, dimensions: ["query"], rowLimit: 5000 }), qp: () => gsc({ ...prv, dimensions: ["query"], rowLimit: 5000 }),
    pc: () => gsc({ ...cur, dimensions: ["page"], rowLimit: 1000 }), pp: () => gsc({ ...prv, dimensions: ["page"], rowLimit: 2000 }),
    cc: () => gsc({ ...cur, dimensions: ["country"], rowLimit: 60 }), cp: () => gsc({ ...prv, dimensions: ["country"], rowLimit: 250 }),
    dc: () => gsc({ ...cur, dimensions: ["device"], rowLimit: 5 }), dp: () => gsc({ ...prv, dimensions: ["device"], rowLimit: 5 }),
    bc: () => gsc({ ...cur, ...qf("includingRegex") }), bp: () => gsc({ ...prv, ...qf("includingRegex") }),
    nc: () => gsc({ ...cur, ...qf("excludingRegex") }), np: () => gsc({ ...prv, ...qf("excludingRegex") }),
  };
  const names = Object.keys(jobs), res = {};
  const got = await pool(names, 6, (k) => jobs[k]().catch((e) => { if (k === "tc") throw e; return []; }));
  names.forEach((k, i) => (res[k] = got[i] || []));
  const d = splitDaily(res.daily, P.from, ["clicks", "impressions", "ctr", "position"]);
  return {
    search: {
      cur: tot(res.tc), prv: tot(res.tp), daily: d.cur, dailyPrev: d.prv,
      queries: join(res.qc, res.qp, 200), queriesLost: lost(res.qc, res.qp, 30), queryCount: { cur: res.qc.length, prv: res.qp.length },
      buckets: { cur: buckets(res.qc), prv: buckets(res.qp) },
      pages: join(res.pc, res.pp, 100), pageCount: { cur: res.pc.length, prv: res.pp.length },
      countries: join(res.cc, res.cp, 30), devices: join(res.dc, res.dp, 5),
      branded: { cur: tot(res.bc), prv: tot(res.bp) }, nonBranded: { cur: tot(res.nc), prv: tot(res.np) },
    },
  };
}

// Google AI Overviews + AI Mode (Search Console "generative AI" performance, data from 18 May 2026)
async function seoGoogleAI(gsc, P, cur, prv) {
  const ai = { type: "web", scope: "generativeAi" };
  const tc = await gsc({ ...cur, ...ai });                       // throws if the API does not accept the scope
  const jobs = {
    tp: () => gsc({ ...prv, ...ai }),
    daily: () => gsc({ startDate: P.pfrom, endDate: P.to, ...ai, dimensions: ["date"], rowLimit: 1000 }),
    pc: () => gsc({ ...cur, ...ai, dimensions: ["page"], rowLimit: 250 }), pp: () => gsc({ ...prv, ...ai, dimensions: ["page"], rowLimit: 1000 }),
    cc: () => gsc({ ...cur, ...ai, dimensions: ["country"], rowLimit: 60 }), cp: () => gsc({ ...prv, ...ai, dimensions: ["country"], rowLimit: 250 }),
    dc: () => gsc({ ...cur, ...ai, dimensions: ["device"], rowLimit: 5 }),
    xc: () => gsc({ ...cur, type: "discover", scope: "generativeAi" }), xp: () => gsc({ ...prv, type: "discover", scope: "generativeAi" }),
  };
  const names = Object.keys(jobs), res = {};
  const got = await pool(names, 5, (k) => jobs[k]().catch(() => []));
  names.forEach((k, i) => (res[k] = got[i] || []));
  const d = splitDaily(res.daily, P.from, ["clicks", "impressions", "ctr"]);
  const dc = tot(res.xc), dp = tot(res.xp);
  return {
    ok: true, cur: tot(tc), prv: tot(res.tp), daily: d.cur, dailyPrev: d.prv,
    pages: join(res.pc, res.pp, 100), pagesLost: lost(res.pc, res.pp, 20), pageCount: { cur: res.pc.length, prv: res.pp.length },
    countries: join(res.cc, res.cp, 40), devices: join(res.dc, [], 5),
    discover: dc.impressions || dp.impressions ? { cur: dc, prv: dp } : null,
  };
}

// Visits from AI assistants (GA4)
async function seoAITraffic(ga4, P) {
  const filter = { orGroup: { expressions: [
    { filter: { fieldName: "sessionSource", stringFilter: { matchType: "PARTIAL_REGEXP", value: AI_SOURCE_RE, caseSensitive: false } } },
    { filter: { fieldName: "sessionDefaultChannelGroup", stringFilter: { matchType: "EXACT", value: "AI Assistant", caseSensitive: false } } },
  ] } };
  const ranges = [{ startDate: P.from, endDate: P.to, name: "cur" }, { startDate: P.pfrom, endDate: P.pto, name: "prv" }];
  let ke = "keyEvents";
  const M = () => ["sessions", "engagedSessions", "engagementRate", "averageSessionDuration", "totalUsers", ke].map((name) => ({ name }));
  const K = ["sessions", "engaged", "rate", "duration", "users", "keyEvents"];
  const row = (r) => { const o = {}; r.metricValues.forEach((m, i) => (o[K[i]] = num(m.value))); return o; };
  let totals;
  try { totals = await ga4({ dateRanges: ranges, metrics: M(), dimensionFilter: filter }); }
  catch (_) { ke = "conversions"; totals = await ga4({ dateRanges: ranges, metrics: M(), dimensionFilter: filter }); }
  const out = { ok: true, cur: {}, prv: {}, sources: [], daily: [], dailyPrev: [], landing: [], channels: [] };
  const zero = { sessions: 0, engaged: 0, rate: 0, duration: 0, users: 0, keyEvents: 0 };
  out.cur = { ...zero }; out.prv = { ...zero };
  totals.forEach((r) => { const k = (r.dimensionValues && r.dimensionValues[0] && r.dimensionValues[0].value) || "cur"; if (k === "cur" || k === "prv") out[k] = row(r); });
  const [src, daily, landing, ch] = await Promise.all([
    ga4({ dateRanges: ranges, dimensions: [{ name: "sessionSource" }, { name: "sessionMedium" }], metrics: M(), dimensionFilter: filter, limit: 100 }).catch(() => []),
    ga4({ dateRanges: [{ startDate: P.pfrom, endDate: P.to }], dimensions: [{ name: "date" }], metrics: [{ name: "sessions" }], dimensionFilter: filter, limit: 1000 }).catch(() => []),
    ga4({ dateRanges: [{ startDate: P.from, endDate: P.to }], dimensions: [{ name: "landingPage" }], metrics: [{ name: "sessions" }, { name: "engagedSessions" }, { name: ke }],
      dimensionFilter: filter, orderBys: [{ metric: { metricName: "sessions" }, desc: true }], limit: 20 }).catch(() => []),
    ga4({ dateRanges: ranges, dimensions: [{ name: "sessionDefaultChannelGroup" }], metrics: [{ name: "sessions" }, { name: ke }], limit: 30 }).catch(() => []),
  ]);
  const sm = new Map();
  src.forEach((r) => {
    const s = r.dimensionValues[0].value || "(not set)", m = r.dimensionValues[1].value || "(not set)", rng = (r.dimensionValues[2] || {}).value || "cur";
    const key = s + " / " + m; const e = sm.get(key) || { source: s, medium: m, tool: aiName(s), cur: { ...zero }, prv: { ...zero } };
    e[rng === "prv" ? "prv" : "cur"] = row(r); sm.set(key, e);
  });
  out.sources = [...sm.values()].sort((a, b) => b.cur.sessions - a.cur.sessions || b.prv.sessions - a.prv.sessions);
  daily.sort((a, b) => (a.dimensionValues[0].value < b.dimensionValues[0].value ? -1 : 1)).forEach((r) => {
    const v = r.dimensionValues[0].value, d = `${v.slice(0, 4)}-${v.slice(4, 6)}-${v.slice(6, 8)}`;
    (d >= P.from ? out.daily : out.dailyPrev).push({ d, sessions: num(r.metricValues[0].value) });
  });
  out.landing = landing.map((r) => ({ page: r.dimensionValues[0].value || "(not set)", sessions: num(r.metricValues[0].value), engaged: num(r.metricValues[1].value), keyEvents: num((r.metricValues[2] || {}).value) }));
  const cm = new Map();
  ch.forEach((r) => { const c = r.dimensionValues[0].value, rng = (r.dimensionValues[1] || {}).value || "cur"; const e = cm.get(c) || { channel: c, cur: 0, prv: 0, curKe: 0 };
    if (rng === "prv") e.prv = num(r.metricValues[0].value); else { e.cur = num(r.metricValues[0].value); e.curKe = num(r.metricValues[1].value); } cm.set(c, e); });
  out.channels = [...cm.values()].sort((a, b) => b.cur - a.cur);
  return out;
}

// ── Website check ──
const BOTS = [
  ["Googlebot", "Google", "search", "Google Search, AI Overviews and AI Mode"],
  ["Bingbot", "Microsoft", "search", "Bing and Microsoft Copilot answers"],
  ["OAI-SearchBot", "OpenAI", "search", "ChatGPT search answers and citations"],
  ["ChatGPT-User", "OpenAI", "user", "ChatGPT opening a page for a user"],
  ["GPTBot", "OpenAI", "training", "OpenAI model training"],
  ["Claude-SearchBot", "Anthropic", "search", "Claude search answers and citations"],
  ["Claude-User", "Anthropic", "user", "Claude opening a page for a user"],
  ["ClaudeBot", "Anthropic", "training", "Anthropic model training"],
  ["PerplexityBot", "Perplexity", "search", "Perplexity answers and citations"],
  ["Google-Extended", "Google", "training", "Gemini training and grounding (not Google Search)"],
  ["Applebot-Extended", "Apple", "training", "Apple Intelligence training"],
  ["CCBot", "Common Crawl", "training", "Open web dataset used to train many AI models"],
];

export function robotsGroups(txt) {
  const groups = []; let g = null, lastWasAgent = false;
  String(txt || "").split(/\r?\n/).forEach((line) => {
    const l = line.replace(/#.*$/, "").trim(); if (!l) return;
    const m = l.match(/^([A-Za-z-]+)\s*:\s*(.*)$/); if (!m) return;
    const k = m[1].toLowerCase(), v = m[2].trim();
    if (k === "user-agent") { if (!g || !lastWasAgent) { g = { agents: [], rules: [] }; groups.push(g); } g.agents.push(v.toLowerCase()); lastWasAgent = true; return; }
    lastWasAgent = false;
    if (!g) return;
    if (k === "allow" || k === "disallow") g.rules.push({ allow: k === "allow", path: v });
  });
  return groups;
}
export function robotsAllows(groups, agent, path) {
  const a = agent.toLowerCase();
  let gs = groups.filter((g) => g.agents.includes(a));
  if (!gs.length) gs = groups.filter((g) => g.agents.includes("*"));
  if (!gs.length) return true;
  let best = null;
  gs.forEach((g) => g.rules.forEach((r) => {
    if (!r.path) return;                                          // "Disallow:" with nothing = allow everything
    const re = new RegExp("^" + r.path.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\\\$$/, "$"));
    if (re.test(path) && (!best || r.path.length > best.path.length || (r.path.length === best.path.length && r.allow))) best = r;
  }));
  return !best || best.allow;
}

const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", hellip: "…" };
const decode = (s) => String(s || "").replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
  if (e[0] === "#") { const c = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return Number.isFinite(c) ? String.fromCodePoint(c) : m; }
  return ENT[e.toLowerCase()] ?? m;
});
const strip = (s) => decode(String(s || "").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
function attrs(tag) {
  const o = {}; String(tag).replace(/^<\/?[\w:-]+/, "").replace(/([a-zA-Z_:][-a-zA-Z0-9_:.]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g, (m, k, a, b, c) => { o[k.toLowerCase()] = decode(a ?? b ?? c ?? ""); return ""; });
  return o;
}
function ldTypes(v, out) {
  if (!v || typeof v !== "object") return;
  if (Array.isArray(v)) { v.forEach((x) => ldTypes(x, out)); return; }
  const t = v["@type"]; (Array.isArray(t) ? t : t ? [t] : []).forEach((x) => out.types.add(String(x)));
  if (v.datePublished) out.published = out.published || String(v.datePublished);
  if (v.dateModified) out.modified = out.modified || String(v.dateModified);
  if (v.author) out.author = true;
  Object.keys(v).forEach((k) => { if (k === "@graph" || (typeof v[k] === "object" && k !== "author")) ldTypes(v[k], out); });
}

const PAGE_KIND = (path) => /^\/(blog|blogs|news|glossary|resources|insights|articles|press)\//i.test(path) ? "article" : path === "/" ? "home" : "page";

export function analysePage(url, html, info) {
  const path = (() => { try { return new URL(url).pathname; } catch (_) { return "/"; } })();
  const kind = PAGE_KIND(path);
  const headEnd = html.search(/<\/head>/i), head = headEnd > 0 ? html.slice(0, headEnd) : html.slice(0, 60000);
  const title = strip((head.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || "");
  const metas = {}; (head.match(/<meta\b[^>]*>/gi) || []).forEach((t) => { const a = attrs(t), k = (a.name || a.property || "").toLowerCase(); if (k && !(k in metas)) metas[k] = a.content || ""; });
  let canonical = ""; (head.match(/<link\b[^>]*>/gi) || []).forEach((t) => { const a = attrs(t); if ((a.rel || "").toLowerCase().split(/\s+/).includes("canonical")) canonical = canonical || a.href || ""; });
  const lang = (attrs((html.match(/<html\b[^>]*>/i) || [""])[0]).lang || "");
  const h1 = [...html.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi)].map((m) => strip(m[1])).filter(Boolean);
  const hs = [...html.matchAll(/<h([23])\b[^>]*>([\s\S]*?)<\/h\1>/gi)].map((m) => strip(m[2])).filter(Boolean);
  const qh = hs.filter((h) => /\?\s*$/.test(h) || /^(what|how|why|when|which|who|where|can|is|are|does|do|should)\b/i.test(h));
  const ld = { types: new Set(), published: "", modified: "", author: false }; let ldBad = 0;
  [...html.matchAll(/<script\b[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi)].forEach((m) => { try { ldTypes(JSON.parse(m[1].trim()), ld); } catch (_) { ldBad++; } });
  let imgs = 0, noAlt = 0;                                       // icons (.svg) count as decorative
  (html.match(/<img\b[^>]*>/gi) || []).forEach((t) => { const a = attrs(t); const src = a.src || a["data-src"] || ""; if (!src || /^data:/.test(src) || a.width === "1" || /\.svg(\?|$)/i.test(src)) return; imgs++; if (!("alt" in a) || !String(a.alt).trim()) noAlt++; });
  const body = html.replace(/<(script|style|noscript|svg|nav|footer|header|template|iframe)\b[\s\S]*?<\/\1>/gi, " ");
  const text = strip(body.replace(/^[\s\S]*?<body\b[^>]*>/i, ""));
  const words = text ? text.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length : 0;
  const lists = (body.match(/<(ul|ol)\b/gi) || []).length, tables = (body.match(/<table\b/gi) || []).length;
  const hasDate = !!(ld.published || ld.modified || metas["article:published_time"] || metas["article:modified_time"] || /<time\b[^>]*datetime/i.test(html));
  const hasAuthor = !!(ld.author || metas.author || /class="[^"]*\bauthor\b/i.test(html));
  const robots = ((metas.robots || "") + " " + (metas.googlebot || "") + " " + (info.xRobots || "")).toLowerCase();
  const mixed = /\bsrc\s*=\s*["']http:\/\//i.test(html);
  let canonOther = false;
  if (canonical) { try { const c = new URL(canonical, url), u = new URL(info.finalUrl || url); canonOther = (c.origin + c.pathname.replace(/\/$/, "")) !== (u.origin + u.pathname.replace(/\/$/, "")); } catch (_) { /* ignore */ } }
  return {
    url, path, kind, status: info.status, ms: info.ms, bytes: html.length, redirected: !!info.redirected, finalUrl: info.finalUrl || url,
    title, titleLen: title.length, desc: metas.description || "", descLen: (metas.description || "").length,
    h1: h1.slice(0, 3), h1Count: h1.length, h2Count: hs.length, questionHeadings: qh.length, canonical, canonOther, lang,
    ogTitle: !!metas["og:title"], ogImage: !!metas["og:image"], noindex: /noindex/.test(robots),
    schema: [...ld.types].slice(0, 12), schemaBad: ldBad, published: ld.published || metas["article:published_time"] || "", modified: ld.modified || metas["article:modified_time"] || "",
    hasDate, hasAuthor, imgs, noAlt, words, lists, tables, mixed,
  };
}

// Each check: category, severity, plain title, how to fix. Weights: high 3, medium 2, low 1.
const CHECKS = {
  status: ["technical", "high", "Pages that do not load properly", "These links return an error or redirect. Fix the page or update links and the sitemap to the final address."],
  noindex: ["technical", "high", "Pages hidden from Google (noindex)", "Remove the noindex tag if the page should appear in Google and AI answers."],
  canonical_missing: ["technical", "medium", "No canonical link", "Add a canonical tag pointing to the page's own address (Webflow: Page settings → Canonical URL)."],
  canonical_other: ["technical", "low", "Canonical points to a different address", "Check this is intended; Google will index the other address instead."],
  slow: ["technical", "low", "Slow server response (over 1.5 s)", "Large pages or heavy scripts; compress images and remove unused embeds."],
  mixed: ["technical", "low", "Insecure (http://) images or scripts", "Change these links to https://."],
  lang: ["technical", "low", "Language not set on the page", "Set the site language in Webflow (Settings → Localization) so <html lang> is filled."],
  title_missing: ["onpage", "high", "Missing page title", "Add a unique title of 30–60 characters with the main topic first."],
  title_long: ["onpage", "low", "Title too long (over 60 characters)", "Shorten the title so Google does not cut it off."],
  title_short: ["onpage", "low", "Title too short (under 30 characters)", "Add the topic and a qualifier, e.g. 'Quantum Key Distribution (QKD) | QNu Labs'."],
  title_dup: ["onpage", "medium", "Same title on more than one page", "Give every page its own title."],
  desc_missing: ["onpage", "medium", "Missing meta description", "Write a 120–160 character summary that answers what the page is about."],
  desc_long: ["onpage", "low", "Meta description too long (over 160 characters)", "Shorten it; Google cuts off longer descriptions."],
  desc_short: ["onpage", "low", "Meta description too short (under 70 characters)", "Expand it into a one-sentence answer with the main keyword."],
  desc_dup: ["onpage", "low", "Same meta description on more than one page", "Write a separate description for each page."],
  h1_missing: ["onpage", "high", "No H1 heading", "Give the page one H1 that states its topic."],
  h1_multi: ["onpage", "medium", "More than one H1 heading", "Keep a single H1; change the others to H2."],
  og_missing: ["onpage", "low", "No social sharing title or image (Open Graph)", "Set the Open Graph title and image in Webflow page settings so links show a preview card on LinkedIn and in chat apps."],
  thin: ["content", "medium", "Thin content (under 300 words)", "Add useful detail: what it is, how it works, who it is for, proof points."],
  article_date: ["content", "medium", "Article without a visible publish or update date", "Show the date and add datePublished/dateModified in the Article schema; AI tools favour fresh, dated content."],
  article_author: ["content", "low", "Article without an author", "Add an author name (and short bio) to build trust signals."],
  schema_none: ["schema", "medium", "No structured data (schema)", "Add JSON-LD schema (Organization, WebPage, Product or Article) in the page's custom code."],
  schema_article: ["schema", "medium", "Article without Article/BlogPosting schema", "Add BlogPosting schema with headline, author, datePublished, dateModified and image to the blog template."],
  schema_invalid: ["schema", "medium", "Broken structured data (JSON-LD will not parse)", "Fix the JSON-LD block; a syntax error makes Google ignore it."],
  schema_org: ["schema", "medium", "Home page has no Organization schema", "Add Organization schema with name, logo, url and sameAs links (LinkedIn, YouTube, X, Wikipedia)."],
  ai_headings: ["ai", "low", "Long page with no subheadings", "Break the text into H2/H3 sections; AI answers quote well-structured passages."],
  ai_lists: ["ai", "low", "Long page with no lists or tables", "Use bullet lists or a comparison table for steps, features and specs."],
  ai_questions: ["ai", "low", "Article with no question-style headings", "Add headings that match how people ask (e.g. 'What is QKD?') followed by a direct 2–3 sentence answer."],
  img_alt: ["images", "medium", "Photos and graphics without alt text (icons not counted)", "Describe each meaningful image in its alt text (Webflow: image settings → Alt text)."],
  robots_missing: ["technical", "medium", "No robots.txt file", "Add a robots.txt in Webflow (Settings → SEO)."],
  sitemap_missing: ["technical", "high", "No XML sitemap", "Turn on the auto-generated sitemap in Webflow (Settings → SEO)."],
  sitemap_robots: ["technical", "low", "Sitemap not listed in robots.txt", "Add 'Sitemap: https://www.qnulabs.com/sitemap.xml' to robots.txt."],
  https: ["technical", "medium", "http:// does not redirect to https://", "Force HTTPS in Webflow hosting settings."],
  www: ["technical", "medium", "Site answers on both www and non-www", "Set one default domain in Webflow so the other redirects to it."],
  hsts: ["technical", "low", "No HSTS security header", "Enable HSTS in Webflow (Settings → Publishing → Advanced)."],
  ai_search_blocked: ["ai", "high", "AI search crawlers blocked in robots.txt", "Allow OAI-SearchBot, Claude-SearchBot and PerplexityBot so ChatGPT, Claude and Perplexity can cite the site."],
  googlebot_blocked: ["technical", "high", "Googlebot blocked in robots.txt", "Remove the rule blocking Googlebot."],
  speed_score: ["speed", "high", "Low mobile speed score", "Compress and resize images (WebP), lazy-load below-the-fold media, remove unused scripts and embeds."],
  lcp: ["speed", "medium", "Main content loads slowly (LCP over 2.5 s)", "Make the hero image smaller (WebP, under 200 KB) and avoid large background videos at the top."],
  cls: ["speed", "medium", "Layout jumps while loading (CLS over 0.1)", "Set width and height on images, embeds and banners."],
  inp: ["speed", "medium", "Slow reaction to taps and clicks (INP over 200 ms)", "Reduce heavy third-party scripts (chat widgets, trackers)."],
};
const SEV_W = { high: 3, medium: 2, low: 1 };
export const CATS = { technical: ["Technical", 22], content: ["Content", 23], onpage: ["On-page", 20], schema: ["Structured data", 10], speed: ["Speed (Core Web Vitals)", 10], ai: ["AI search readiness", 10], images: ["Images", 5] };

function pageChecks(p, dupTitles, dupDescs) {
  const r = [], add = (id, ok, applies = true) => { if (applies) r.push([id, !!ok]); };
  const okPage = p.status === 200 && !p.redirected;
  add("status", okPage);
  if (p.status !== 200) return r;
  add("noindex", !p.noindex);
  add("canonical_missing", !!p.canonical);
  add("canonical_other", !p.canonOther, !!p.canonical);
  add("slow", p.ms <= 1500);
  add("mixed", !p.mixed);
  add("lang", !!p.lang);
  add("title_missing", !!p.title);
  add("title_long", p.titleLen <= 60, !!p.title);
  add("title_short", p.titleLen >= 30, !!p.title);
  add("title_dup", !dupTitles.has(p.title.toLowerCase()), !!p.title);
  add("desc_missing", !!p.desc);
  add("desc_long", p.descLen <= 160, !!p.desc);
  add("desc_short", p.descLen >= 70, !!p.desc);
  add("desc_dup", !dupDescs.has(p.desc.toLowerCase()), !!p.desc);
  add("h1_missing", p.h1Count > 0);
  add("h1_multi", p.h1Count <= 1, p.h1Count > 0);
  add("og_missing", p.ogTitle && p.ogImage);
  add("thin", p.words >= 300, p.kind !== "home");
  add("article_date", p.hasDate, p.kind === "article");
  add("article_author", p.hasAuthor, p.kind === "article");
  add("schema_none", p.schema.length > 0 || p.schemaBad > 0);
  add("schema_invalid", p.schemaBad === 0, p.schemaBad > 0 || p.schema.length > 0);
  add("schema_article", p.schema.some((t) => /Article|BlogPosting|NewsArticle|TechArticle/i.test(t)), p.kind === "article");
  add("ai_headings", p.h2Count > 0, p.words >= 400);
  add("ai_lists", p.lists + p.tables > 0, p.words >= 600);
  add("ai_questions", p.questionHeadings > 0, p.kind === "article" && p.words >= 400);
  add("img_alt", p.noAlt === 0, p.imgs > 0);
  return r;
}

async function get(url, opts = {}) {
  const t0 = Date.now();
  const r = await fetch(url, { redirect: opts.redirect || "follow", headers: { "User-Agent": "Mozilla/5.0 (compatible; OneViewSEOCheck/1.0; +https://oneview.qnulabs.in)", Accept: "text/html,application/xhtml+xml,text/plain,*/*" }, signal: AbortSignal.timeout(opts.timeout || 20000) });
  const text = opts.noBody ? "" : (await r.text()).slice(0, 3_000_000);
  return { status: r.status, ok: r.ok, text, ms: Date.now() - t0, redirected: r.redirected, finalUrl: r.url || url, headers: r.headers };
}

async function speedCheck(home, key) {
  const q = new URLSearchParams({ url: home, strategy: "mobile", category: "performance" }); if (key) q.set("key", key);
  const r = await fetch("https://www.googleapis.com/pagespeedonline/v5/runPagespeed?" + q, { signal: AbortSignal.timeout(75000) });
  const d = await r.json();
  if (!r.ok) throw new Error((d.error && d.error.message) || "PageSpeed " + r.status);
  const lh = d.lighthouseResult || {}, a = lh.audits || {}, fm = (d.loadingExperience && d.loadingExperience.metrics) || {};
  const fv = (k) => (fm[k] ? fm[k].percentile : null);
  return {
    ok: true, url: home, score: Math.round(num(lh.categories && lh.categories.performance && lh.categories.performance.score) * 100),
    lcp: a["largest-contentful-paint"] ? a["largest-contentful-paint"].numericValue / 1000 : null,
    cls: a["cumulative-layout-shift"] ? a["cumulative-layout-shift"].numericValue : null,
    tbt: a["total-blocking-time"] ? a["total-blocking-time"].numericValue : null,
    fcp: a["first-contentful-paint"] ? a["first-contentful-paint"].numericValue / 1000 : null,
    field: d.loadingExperience && d.loadingExperience.overall_category ? {
      category: d.loadingExperience.overall_category,
      lcp: fv("LARGEST_CONTENTFUL_PAINT_MS") != null ? fv("LARGEST_CONTENTFUL_PAINT_MS") / 1000 : null,
      inp: fv("INTERACTION_TO_NEXT_PAINT"), cls: fv("CUMULATIVE_LAYOUT_SHIFT_SCORE") != null ? fv("CUMULATIVE_LAYOUT_SHIFT_SCORE") / 100 : null,
    } : null,
  };
}

// opts: { site: "https://www.qnulabs.com", max: 25, topPages?: () => Promise<string[]>, psiKey? }
export async function seoAudit(opts) {
  const site = String(opts.site || "https://www.qnulabs.com").replace(/\/$/, ""), host = new URL(site).host, max = Math.min(Math.max(opts.max || 25, 5), 60);
  const started = Date.now();
  const speedP = speedCheck(site + "/", opts.psiKey).catch((e) => ({ ok: false, error: String((e && e.message) || e).slice(0, 300) }));
  const [robots, sitemap, llms, home] = await Promise.all([
    get(site + "/robots.txt").catch(() => null), get(site + "/sitemap.xml").catch(() => null), get(site + "/llms.txt").catch(() => null), get(site + "/").catch(() => null),
  ]);
  const robotsOk = !!(robots && robots.ok && !/<html/i.test(robots.text.slice(0, 500)));
  const groups = robotsOk ? robotsGroups(robots.text) : [];
  const smOk = !!(sitemap && sitemap.ok && /<(urlset|sitemapindex)/i.test(sitemap.text));
  const smUrls = smOk ? [...sitemap.text.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)].map((m) => decode(m[1])) : [];
  const bots = BOTS.map(([name, owner, kind, what]) => ({ name, owner, kind, what, allowed: robotsAllows(groups, name, "/") }));
  // http -> https and www checks
  const bare = host.replace(/^www\./, ""), other = host.startsWith("www.") ? bare : "www." + host;
  const hop = async (u) => { try { const r = await fetch(u, { redirect: "manual", signal: AbortSignal.timeout(10000) }); return { status: r.status, loc: r.headers.get("location") || "" }; } catch (_) { return null; } };
  const [h1, h2] = await Promise.all([hop(`http://${host}/`), hop(`https://${other}/`)]);
  const httpsOk = !!(h1 && h1.status >= 300 && h1.status < 400 && /^https:/i.test(h1.loc));
  const wwwOk = !h2 || (h2.status >= 300 && h2.status < 400 && h2.loc.includes(host)) || h2.status >= 400;
  const hsts = !!(home && home.headers && home.headers.get("strict-transport-security"));
  // pages: home + the pages Google shows most (fallback: sitemap order)
  let list = [];
  try { list = opts.topPages ? await opts.topPages() : []; } catch (_) { list = []; }
  const norm = (u) => { try { const x = new URL(u, site); if (x.host !== host) return ""; x.hash = ""; x.search = ""; return x.toString(); } catch (_) { return ""; } };
  const seen = new Set(), pages = [];
  [site + "/", ...list, ...smUrls].map(norm).forEach((u) => { if (u && !seen.has(u) && pages.length < max) { seen.add(u); pages.push(u); } });
  const results = await pool(pages, 6, async (u) => {
    try {
      const r = u === site + "/" && home ? home : await get(u);
      return analysePage(u, r.text, { status: r.status, ms: r.ms, redirected: r.redirected && norm(r.finalUrl) !== u, finalUrl: r.finalUrl, xRobots: r.headers && r.headers.get("x-robots-tag") });
    } catch (e) { return { url: u, path: new URL(u).pathname, kind: "page", status: 0, error: String((e && e.message) || e).slice(0, 120), ms: 0, title: "", desc: "", schema: [], h1: [] }; }
  });
  const speed = await speedP;
  // duplicates
  const cnt = (arr) => { const m = new Map(); arr.filter(Boolean).forEach((x) => m.set(x, (m.get(x) || 0) + 1)); return new Set([...m].filter(([, c]) => c > 1).map(([k]) => k)); };
  const ok200 = results.filter((p) => p.status === 200);
  const dupT = cnt(ok200.map((p) => p.title.toLowerCase())), dupD = cnt(ok200.map((p) => p.desc.toLowerCase()));
  // tally
  const tally = {}; Object.keys(CATS).forEach((c) => (tally[c] = { w: 0, ok: 0 }));
  const fails = {};
  const record = (id, ok, url, weightX = 1, ratio = null) => {
    const [cat, sev] = CHECKS[id]; const w = SEV_W[sev] * weightX; tally[cat].w += w; tally[cat].ok += ratio != null ? w * ratio : ok ? w : 0;
    if (!ok) { (fails[id] = fails[id] || []).push(url || ""); }
  };
  results.forEach((p) => { const cs = p.status === 200 || p.status ? pageChecks(p, dupT, dupD) : [["status", false]]; p.issues = []; cs.forEach(([id, ok]) => { record(id, ok, p.url, 1, id === "img_alt" ? (p.imgs - p.noAlt) / p.imgs : null); if (!ok) p.issues.push(id); }); });
  const S = Math.max(3, Math.round(results.length / 3));             // site-wide checks weigh like a third of the pages
  record("robots_missing", robotsOk, "", S);
  record("sitemap_missing", smOk, "", S);
  if (robotsOk) record("sitemap_robots", /^\s*sitemap\s*:/im.test(robots.text), "", S);
  record("https", httpsOk, "", S); record("www", wwwOk, "", S); record("hsts", hsts, "", S);
  record("googlebot_blocked", bots[0].allowed, "", S);
  const searchBlocked = bots.filter((b) => b.kind === "search" && !b.allowed && b.name !== "Googlebot");
  record("ai_search_blocked", !searchBlocked.length, searchBlocked.map((b) => b.name).join(", "), S);
  const homeP = results.find((p) => p.path === "/");
  if (homeP && homeP.status === 200) record("schema_org", homeP.schema.some((t) => /Organization|Corporation/i.test(t)), homeP.url, S);
  if (speed.ok) {
    record("speed_score", speed.score >= 90, "", speed.score >= 50 ? S : S * 2);
    record("lcp", (speed.field && speed.field.lcp != null ? speed.field.lcp : speed.lcp) <= 2.5, "", S);
    record("cls", (speed.field && speed.field.cls != null ? speed.field.cls : speed.cls) <= 0.1, "", S);
    if (speed.field && speed.field.inp != null) record("inp", speed.field.inp <= 200, "", S);
  }
  const cats = {};
  let wsum = 0, ssum = 0;
  Object.entries(CATS).forEach(([c, [label, weight]]) => {
    const t = tally[c]; if (!t.w) { cats[c] = { label, weight, score: null }; return; }
    const sc = Math.round((t.ok / t.w) * 100); cats[c] = { label, weight, score: sc }; wsum += weight; ssum += weight * sc;
  });
  const score = wsum ? Math.round(ssum / wsum) : null;
  const order = { high: 0, medium: 1, low: 2 };
  const issues = Object.entries(fails).map(([id, urls]) => {
    const [cat, sev, title, fix] = CHECKS[id]; const pagesHit = urls.filter(Boolean);
    return { id, cat, sev, title, fix, count: pagesHit.length || 1, siteWide: !pagesHit.length || !/^https?:/.test(pagesHit[0]), pages: pagesHit.filter((u) => /^https?:/.test(u)).slice(0, 60), detail: pagesHit.length && !/^https?:/.test(pagesHit[0]) ? pagesHit[0] : "" };
  }).sort((a, b) => order[a.sev] - order[b.sev] || b.count - a.count);
  const alt = issues.find((i) => i.id === "img_alt");
  if (alt) { const ps = results.filter((p) => p.imgs), t = ps.reduce((a, p) => a + p.imgs, 0), m = ps.reduce((a, p) => a + p.noAlt, 0); alt.detail = `${m} of ${t} images on the checked pages`; }
  return {
    at: new Date().toISOString(), site, took: Math.round((Date.now() - started) / 1000), score, cats, issues,
    pagesChecked: results.length, sitemap: { found: smOk, count: smUrls.length },
    robots: { found: robotsOk, sitemapDeclared: robotsOk && /^\s*sitemap\s*:/im.test(robots.text), text: robotsOk ? robots.text.slice(0, 4000) : "" },
    llms: { found: !!(llms && llms.ok && !/<html/i.test(llms.text.slice(0, 300))), bytes: llms && llms.ok ? llms.text.length : 0 },
    security: { https: httpsOk, www: wwwOk, hsts }, bots, speed,
    pages: results.map((p) => ({ url: p.url, path: p.path, kind: p.kind, status: p.status, ms: p.ms, error: p.error || "", title: p.title, titleLen: p.titleLen || 0,
      desc: (p.desc || "").slice(0, 200), descLen: p.descLen || 0, h1: (p.h1 || [])[0] || "", h1Count: p.h1Count || 0, words: p.words || 0, schema: p.schema || [],
      imgs: p.imgs || 0, noAlt: p.noAlt || 0, questionHeadings: p.questionHeadings || 0, hasDate: !!p.hasDate, issues: p.issues || [] })),
  };
}
