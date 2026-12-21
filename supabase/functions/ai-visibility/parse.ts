// Turns Bright Data answer records (ChatGPT, Gemini, Google AI Mode, Google AI Overview) into mention / citation rows.
// Plain JavaScript in a .ts file so it can be tested under Node.

export const ENGINES = {
  chatgpt: { name: "ChatGPT", dataset: "gd_m7aof0k82r803d5bjm" },
  ai_overview: { name: "Google AI Overview", dataset: "gd_mfz5x93lmsjjjylob" },
  ai_mode: { name: "Google AI Mode", dataset: "gd_mcswdt6z2elth3zqr2" },
  gemini: { name: "Gemini", dataset: "gd_mbz66arm2mf9cu856y" },
};
// Countries Bright Data serves for each AI tool (github.com/brightdata/answer-engines-country-codes)
const COUNTRIES = {
  chatgpt: new Set("AD AE AF AG AI AL AM AO AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BM BN BO BQ BR BS BT BW BZ CA CD CF CG CH CI CK CL CM CO CR CV CW CY DE DJ DK DM DO DZ EC EE EG ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GT GU GW GY HN HR HT HU ID IE IL IM IN IS IT JE JM JO JP KE KG KH KM KN KR KW KY KZ LA LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MP MQ MR MT MU MV MW MX MY MZ NC NE NG NI NL NO NP NR NZ OM PA PE PF PG PH PK PL PR PT PW QA RE RO RS RW SA SB SC SE SG SI SK SL SM SN SO SR SS ST SV SX SZ TC TD TG TH TJ TL TM TN TO TR TT TV TW TZ UA UG US UY UZ VA VC VG VI VN VU WF WS XK YE YT ZA ZM ZW".split(" ")),
  gemini: new Set("AE AF AG AL AM AO AR AS AU AZ BA BB BD BH BI BJ BN BO BR BS BT BW BZ CA CD CF CG CI CM CO CR CV DJ DM DO DZ EC EG ET FJ FM FO GA GD GE GH GM GN GQ GT GU GW GY HN HT KE KG KH KM KN KR KW KZ LA LS LC LK LR LY MA MD ME MG MH MK ML MM MN MP MR MU MV MW MX MY MZ NA NE NG NI NP NZ OM PA PE PG PH PK PY QA RS RW SA SB SC SG SN SO SR SS ST SV SZ TD TG TH TJ TL TN TO TR TT TW TZ UA UG UY UZ VC VE VI VN VU WS XK YE ZA ZM ZW JP IN US AX AD AI AW AT JE BM BQ BG BF CL CK HR CW CY DK EE FK FI FR GF PF DE GB GR GL GG HU IS ID IO IE IM IL IT JM KI LV LI LT LU MT MQ YT JO MC NR NL NO PW PM PT PR RE RO BL NC SH SI SK SX CH TM VG MF TV TC SL ES BE KY CZ GP GI HK MO SE SM PL WF".split(" ")),
};
export const supports = (engine, cc) => !COUNTRIES[engine] || COUNTRIES[engine].has(String(cc).toUpperCase());

export function buildInputs(engine, prompts, countries) {
  const out = [];
  prompts.forEach((p, pi) => countries.forEach((c, ci) => {
    if (!supports(engine, c)) return;
    const index = pi * 100 + ci + 1, cc = String(c).toUpperCase();
    if (engine === "chatgpt") out.push({ url: "https://chatgpt.com/", prompt: p, country: cc, web_search: true, index });
    else if (engine === "gemini") out.push({ url: "https://gemini.google.com/", prompt: p, country: cc, index });
    else if (engine === "ai_mode") out.push({ url: "https://www.google.com/search?udm=50&q=" + encodeURIComponent(p).replace(/%20/g, "+"), prompt: p, country: cc, hl: "en", index });
    else if (engine === "ai_overview") out.push({ url: "https://www.google.com/", keyword: p, language: "en", country: cc, start_page: 1, end_page: 1 });   // matched back by keyword + country
  }));
  return out;
}

const esc = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
export function termRegex(list) {
  const t = (Array.isArray(list) ? list : String(list || "").split(/[,\n]/)).map((x) => String(x).trim()).filter(Boolean);
  return t.length ? new RegExp("(^|[^\\p{L}\\p{N}])(" + t.map(esc).join("|") + ")(?=$|[^\\p{L}\\p{N}])", "iu") : null;
}
const stripHtml = (h) => String(h || "").replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
function realUrl(u) {
  try { const x = new URL(u); if (/(^|\.)google\.[a-z.]+$/.test(x.hostname) && x.pathname === "/url") return x.searchParams.get("url") || x.searchParams.get("q") || u; return u; } catch (_) { return u; }
}
function collectUrls(v, out, depth = 0) {
  if (v == null || depth > 6) return;
  if (typeof v === "string") { if (/^https?:\/\//i.test(v)) out.push(realUrl(v)); return; }
  if (Array.isArray(v)) { v.forEach((x) => collectUrls(x, out, depth + 1)); return; }
  if (typeof v === "object") Object.keys(v).forEach((k) => { if (/^(url|link|href|uri)$/i.test(k) || typeof v[k] === "object") collectUrls(v[k], out, depth + 1); });
}
export const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, "").toLowerCase(); } catch (_) { return ""; } };
function excerpt(text, re, len = 420) {
  const m = re ? text.match(re) : null; if (!m) return "";
  const at = (m.index || 0) + (m[1] || "").length;
  let a = Math.max(0, at - 160), b = Math.min(text.length, at + len - 160);
  const s = text.lastIndexOf(". ", at); if (s >= 0 && at - s < 220) a = s + 2;
  const e = text.indexOf(". ", at + 40); if (e > 0 && e - a < len + 80) b = e + 1;
  return (a > 0 ? "… " : "") + text.slice(a, b).trim() + (b < text.length ? " …" : "");
}

// rec: one Bright Data record; meta: { prompt, country }; cfg: { brandRe, domain, competitors: [{name, re}] }
export function parseRecord(engine, rec, meta, cfg) {
  const err = rec.error || rec.error_code || (rec.warning_code && !rec.answer_text && !rec.aio_text ? rec.warning : "");
  let text = "";
  if (engine === "ai_overview") text = String(rec.aio_text || (rec.ai_overview && (rec.ai_overview.text || rec.ai_overview.aio_text)) || "");
  else text = String(rec.answer_text || rec.answer_text_markdown || rec.answer_text_raw || "") || stripHtml(rec.answer_html);
  text = text.replace(/By the way, to unlock the full functionality of all Apps, enable Gemini Apps Activity\s*\.?/gi, "").trim();
  const urls = [];
  if (engine === "ai_overview") Object.keys(rec).forEach((k) => { if (/aio|ai_overview/i.test(k) && k !== "aio_text") collectUrls(rec[k], urls); });
  else ["citations", "links_attached", "search_sources", "references", "sources"].forEach((k) => collectUrls(rec[k], urls));
  const uniq = [...new Set(urls.filter((u) => host(u)))];
  const dom = String(cfg.domain || "").replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/.*$/, "").toLowerCase();
  const cited = dom ? uniq.filter((u) => { const h = host(u); return h === dom || h.endsWith("." + dom); }) : [];
  const comps = (cfg.competitors || []).filter((c) => c.re && c.re.test(text)).map((c) => c.name);
  const domains = [...new Set(uniq.map(host))].slice(0, 15);
  return {
    engine, prompt: meta.prompt, country: String(meta.country || "").toUpperCase(),
    status: err && !text ? "error" : text ? "ok" : "none",
    error: err && !text ? String(err).slice(0, 300) : "",
    shown: !!text, mentioned: !!(cfg.brandRe && cfg.brandRe.test(text)), cited: cited.length > 0,
    cited_urls: [...new Set(cited.map((u) => { try { const x = new URL(u); return x.origin + x.pathname; } catch (_) { return u.split(/[?#]/)[0]; } }))].slice(0, 10), competitors: comps, domains,
    excerpt: excerpt(text, cfg.brandRe), answer: text.slice(0, 4000),
  };
}

// Match a record back to the question and country that were sent
export function metaFor(rec, inputs) {
  const inp = rec.input || {};
  const idx = rec.index ?? inp.index;
  if (idx != null) { const f = inputs.find((x) => x.index === Number(idx)); if (f) return { prompt: f.prompt || f.keyword, country: f.country }; }
  const p = String(rec.prompt || rec.keyword || inp.prompt || inp.keyword || "").trim().toLowerCase(), c = String(rec.country || inp.country || "").toUpperCase();
  const f = inputs.find((x) => String(x.prompt || x.keyword || "").trim().toLowerCase() === p && (!c || String(x.country).toUpperCase() === c))
    || inputs.find((x) => String(x.prompt || x.keyword || "").trim().toLowerCase() === p);
  return f ? { prompt: f.prompt || f.keyword, country: f.country } : { prompt: rec.prompt || rec.keyword || inp.prompt || "(unknown)", country: c };
}

// Summary for the dashboard and the report
export function summarise(rows, engines, competitorNames) {
  const by = {}, comp = {}, pages = new Map(), grid = {};
  engines.forEach((e) => (by[e] = { answers: 0, shown: 0, mentioned: 0, cited: 0, errors: 0 }));
  competitorNames.forEach((n) => (comp[n] = 0));
  let brand = 0;
  rows.forEach((r) => {
    const b = by[r.engine] || (by[r.engine] = { answers: 0, shown: 0, mentioned: 0, cited: 0, errors: 0 });
    if (r.status === "error") { b.errors++; return; }
    b.answers++; if (r.shown) b.shown++; if (r.mentioned) b.mentioned++; if (r.cited) b.cited++;
    if (r.mentioned) brand++;
    (r.competitors || []).forEach((n) => (comp[n] = (comp[n] || 0) + 1));
    (r.cited_urls || []).forEach((u) => { const k = u.replace(/\/$/, "") + "|" + r.country; const e = pages.get(k) || { url: u.replace(/\/$/, "") || u, country: r.country, n: 0, engines: [] }; e.n++; if (!e.engines.includes(r.engine)) e.engines.push(r.engine); pages.set(k, e); });
    const g = grid[r.prompt] || (grid[r.prompt] = {}); const ge = g[r.engine] || (g[r.engine] = { n: 0, m: 0, c: 0 }); ge.n++; if (r.mentioned) ge.m++; if (r.cited) ge.c++;
  });
  // sample answers: cited ones first, mixed across AI tools and countries
  const pool = rows.filter((r) => r.mentioned && r.excerpt).sort((a, b) => Number(b.cited) - Number(a.cited)), picked = [], seen = new Set();
  for (let round = 0; round < 3 && picked.length < 16; round++) engines.forEach((e) => {
    const r = pool.find((x) => x.engine === e && !picked.includes(x) && (round > 1 || !seen.has(x.prompt)));
    if (r && picked.length < 16) { picked.push(r); seen.add(r.prompt); }
  });
  pool.forEach((r) => { if (picked.length < 16 && !picked.includes(r)) picked.push(r); });
  const samples = picked
    .map((r) => ({ engine: r.engine, country: r.country, prompt: r.prompt, excerpt: r.excerpt, cited: r.cited, url: (r.cited_urls || [])[0] || "" }));
  const total = Object.values(by).reduce((a, b) => a + b.answers, 0);
  return { total, brandMentions: brand, byEngine: by, competitors: Object.entries(comp).map(([name, n]) => ({ name, n })).sort((a, b) => b.n - a.n),
    pages: [...pages.values()].sort((a, b) => b.n - a.n).slice(0, 60), grid, samples };
}
