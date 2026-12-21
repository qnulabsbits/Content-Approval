// SEO & AI search (Analytics → SEO & AI search)
// Live from Search Console and GA4 through the analytics-sync function:
//   - Google AI Overviews / AI Mode (Search Console generative AI performance, from 18 May 2026)
//   - visits from AI assistants (ChatGPT, Gemini, Perplexity, Claude, Copilot…) in GA4
//   - overall Google search: clicks, impressions, CTR, position, queries, pages, countries
// Website check of qnulabs.com (checklist after the open-source claude-seo project), and monthly slide reports
// saved in seo_reports, opened as a deck that can be saved as PDF.

const SEO_CC = 'abwAW,afgAF,agoAO,aiaAI,alaAX,albAL,andAD,areAE,argAR,armAM,asmAS,ataAQ,atfTF,atgAG,ausAU,autAT,azeAZ,bdiBI,belBE,benBJ,besBQ,bfaBF,bgdBD,bgrBG,bhrBH,bhsBS,bihBA,blmBL,blrBY,blzBZ,bmuBM,bolBO,braBR,brbBB,brnBN,btnBT,bvtBV,bwaBW,cafCF,canCA,cccCC,cheCH,chlCL,chnCN,civCI,cmrCM,codCD,cogCG,cokCK,colCO,comKM,cpvCV,criCR,cubCU,cuwCW,cxrCX,cymKY,cypCY,czeCZ,deuDE,djiDJ,dmaDM,dnkDK,domDO,dzaDZ,ecuEC,egyEG,eriER,eshEH,espES,estEE,ethET,finFI,fjiFJ,flkFK,fraFR,froFO,fsmFM,gabGA,gbrGB,geoGE,ggyGG,ghaGH,gibGI,ginGN,glpGP,gmbGM,gnbGW,gnqGQ,grcGR,grdGD,grlGL,gtmGT,gufGF,gumGU,guyGY,hkgHK,hmdHM,hndHN,hrvHR,htiHT,hunHU,idnID,imnIM,indIN,iotIO,irlIE,irnIR,irqIQ,islIS,isrIL,itaIT,jamJM,jeyJE,jorJO,jpnJP,kazKZ,kenKE,kgzKG,khmKH,kirKI,knaKN,korKR,kwtKW,laoLA,lbnLB,lbrLR,lbyLY,lcaLC,lieLI,lkaLK,lsoLS,ltuLT,luxLU,lvaLV,macMO,mafMF,marMA,mcoMC,mdaMD,mdgMG,mdvMV,mexMX,mhlMH,mkdMK,mliML,mltMT,mmrMM,mneME,mngMN,mnpMP,mozMZ,mrtMR,msrMS,mtqMQ,musMU,mwiMW,mysMY,mytYT,namNA,nclNC,nerNE,nfkNF,ngaNG,nicNI,niuNU,nldNL,norNO,nplNP,nruNR,nzlNZ,omnOM,pakPK,panPA,pcnPN,perPE,phlPH,plwPW,pngPG,polPL,priPR,prkKP,prtPT,pryPY,psePS,pyfPF,qatQA,reuRE,rouRO,rusRU,rwaRW,sauSA,sdnSD,senSN,sgpSG,sgsGS,shnSH,sjmSJ,slbSB,sleSL,slvSV,smrSM,somSO,spmPM,srbRS,sscSS,stpST,surSR,svkSK,svnSI,sweSE,swzSZ,sxmSX,sycSC,syrSY,tcaTC,tcdTD,tgoTG,thaTH,tjkTJ,tkeTK,tkmTM,tlsTL,tonTO,ttoTT,tunTN,turTR,tuvTV,twnTW,tzaTZ,ugaUG,ukrUA,umiUM,uryUY,usaUS,uzbUZ,vatVA,vctVC,venVE,vgbVG,virVI,vnmVN,vutVU,wlfWF,wsmWS,yemYE,zafZA,zmbZM,zweZW,xkkXK';
const _seoCC = Object.fromEntries(SEO_CC.split(',').map(x => [x.slice(0, 3), x.slice(3)]));
const _seoDN = (() => { try { return new Intl.DisplayNames(['en'], { type: 'region' }); } catch (_) { return null; } })();
function seoCountry(c) { const a2 = _seoCC[String(c || '').toLowerCase()]; try { return a2 && _seoDN ? _seoDN.of(a2) : String(c || '').toUpperCase(); } catch (_) { return String(c || '').toUpperCase(); } }
const SEO_AI_START = '2026-05-18';
const SEO_SECTIONS = [
  ['cover', 'Cover page'], ['summary', 'Highlights'], ['ai_google', 'AI Overviews / AI Mode performance'], ['ai_countries', 'Top countries in AI Overviews / AI Mode'],
  ['ai_pages', 'Top pages in AI search results'], ['ai_assistants', 'Visits from AI assistants (GA4)'], ['search', 'Overall clicks, impressions, CTR, position'],
  ['queries', 'Keywords: top, improved and declined'], ['pages', 'Top pages in Google search'], ['health', 'Website health score'], ['crawlers', 'AI crawler access and speed'],
  ['screens', 'Screenshots of AI mentions'], ['llm', 'Mentions and cited pages by AI tool'], ['cited', 'Pages cited in different countries'], ['aivis', 'AI mentions: question by question'], ['aisamples', 'What AI tools say about us'],
  ['work', 'Work done this month'], ['next', 'Next steps / requirements'], ['thanks', 'Thank you page'],
];
const SEO_LLM_TOOLS = ['ChatGPT', 'Google AI Overview', 'Google AI Mode', 'Gemini', 'Perplexity', 'Claude', 'Microsoft Copilot'];
const SEO_WORK_CHIPS = ['Keyword research', 'Content structure', 'Old blog optimisation', 'New blogs published', 'Schema / structured data', 'Technical fixes', 'Internal linking', 'Disavow toxic backlinks', 'Backlinks built'];

const _seoIso = (d) => { const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
let seoSub = 'ai', seoPre = '28', seoTo = _seoIso(Date.now() - 2 * 86400e3), seoFrom = _seoIso(Date.now() - 29 * 86400e3);
const seoAudOpen = new Set();
let seoData = null, seoErr = '', seoBusy = false, seoQF = 'top', seoAud = null, seoAudBusy = false, seoAudPF = '', seoReps = null, seoEd = null;
const seoCache = {};

// ── formatting ──
function seoK(v) { if (v == null || isNaN(v)) return '–'; const a = Math.abs(v); if (a >= 1e7) return (v / 1e6).toFixed(1).replace(/\.0$/, '') + 'M'; if (a >= 1e5) return Math.round(v / 1e3) + 'K'; if (a >= 1e3) return (v / 1e3).toFixed(a >= 1e4 ? 1 : 2).replace(/\.?0+$/, '') + 'K'; return String(Math.round(v)); }
function seoI(v) { return v == null || isNaN(v) ? '–' : Math.round(v).toLocaleString('en-IN'); }
function seoP(v, d = 1) { return v == null || isNaN(v) ? '–' : (v * 100).toFixed(d) + '%'; }
function seoDur(v) { if (v == null || isNaN(v)) return '–'; const m = Math.floor(v / 60), s = Math.round(v % 60); return m + 'm ' + String(s).padStart(2, '0') + 's'; }
function seoDM(d) { return new Date(d + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }); }
function seoDMY(d) { return new Date(d + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }); }
function seoPct(cur, prv) { if (cur == null || prv == null) return null; if (!prv) return cur ? Infinity : 0; return (cur - prv) / Math.abs(prv) * 100; }
function seoDelta(cur, prv, lowerBetter, small) {
  const p = seoPct(cur, prv); if (p == null) return '';
  if (p === Infinity) return `<span style="font-size:${small ? 11 : 12}px;font-weight:700;color:#1a7f37">new</span>`;
  if (Math.abs(p) < 0.05) return `<span style="font-size:${small ? 11 : 12}px;color:var(--muted)">no change</span>`;
  const good = lowerBetter ? p < 0 : p > 0;
  return `<span style="font-size:${small ? 11 : 12}px;font-weight:700;color:${good ? '#1a7f37' : '#c0392b'}">${p > 0 ? '▲' : '▼'} ${Math.abs(p).toFixed(1)}%</span>`;
}
function seoDiff(cur, prv, lowerBetter, f) {           // absolute change, e.g. +609 or -0.8 positions
  const d = cur - prv; if (!prv && !cur) return '';
  const good = lowerBetter ? d < 0 : d > 0, txt = (d > 0 ? '+' : d < 0 ? '−' : '') + (f ? f(Math.abs(d)) : seoI(Math.abs(d)));
  return `<span style="font-weight:700;color:${d === 0 ? 'var(--muted)' : good ? '#1a7f37' : '#c0392b'}">${txt}</span>`;
}
function seoPath(u) { try { const x = new URL(u); return (x.pathname + x.search) || '/'; } catch (_) { return String(u || ''); } }
function seoTile(label, value, delta, sub) {
  return `<div style="border:1px solid var(--border);border-radius:10px;padding:12px 14px;background:var(--surface)"><div style="font-size:11px;color:var(--muted);font-weight:600">${label}</div>
    <div style="font-size:24px;font-weight:800;margin-top:2px;line-height:1.2">${value}</div><div style="min-height:15px">${delta || ''}</div>${sub ? `<div style="font-size:11px;color:var(--muted)">${sub}</div>` : ''}</div>`;
}
const seoGrid = (html, min = 165) => `<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(${min}px,1fr));gap:10px">${html}</div>`;
const seoH = (t, sub) => `<div style="display:flex;justify-content:space-between;align-items:baseline;flex-wrap:wrap;gap:8px;margin-bottom:10px"><div style="font-weight:800;font-size:15px">${t}</div>${sub ? `<div style="font-size:11.5px;color:var(--muted)">${sub}</div>` : ''}</div>`;
const seoNote = (t, tone) => `<div style="background:${tone === 'warn' ? '#FFF7ED' : tone === 'bad' ? '#FEF2F2' : '#F7F8FA'};border:1px solid ${tone === 'warn' ? '#FED7AA' : tone === 'bad' ? '#FECACA' : 'var(--border)'};border-radius:8px;padding:9px 12px;font-size:12.5px;line-height:1.5;margin:10px 0">${t}</div>`;

// Line chart: o = { labels, series:[{vals, color, dash, name, axis:'l'|'r', area}], W, H, fl, fr, fs }
function seoChart(o) {
  const n = Math.max(0, ...o.series.map(s => s.vals.length));
  if (n < 2) return '<div style="color:var(--muted);font-size:12px;padding:10px 0">Not enough days to draw a chart.</div>';
  const fs = o.fs || 10.5, W = o.W || 900, H = o.H || 220, hasR = o.series.some(s => s.axis === 'r'), pl = 8 + fs * 4, pr = hasR ? 8 + fs * 4 : 14, pt = 12, pb = fs * 2.6;
  const nice = (m) => { if (m <= 0) return 1; const e = Math.pow(10, Math.floor(Math.log10(m))), f = m / e; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * e; };
  const mx = { l: nice(Math.max(0, ...o.series.filter(s => s.axis !== 'r').flatMap(s => s.vals))), r: nice(Math.max(0, ...o.series.filter(s => s.axis === 'r').flatMap(s => s.vals))) };
  const x = i => pl + i * (W - pl - pr) / (n - 1), y = (v, a) => pt + (1 - v / mx[a]) * (H - pt - pb);
  const fl = o.fl || seoK, fr = o.fr || seoK;
  let g = '';
  for (let t = 0; t <= 4; t++) {
    const yy = (pt + t / 4 * (H - pt - pb)).toFixed(1);
    g += `<line x1="${pl}" x2="${W - pr}" y1="${yy}" y2="${yy}" stroke="#E6E8EC"/><text x="${pl - 6}" y="${(+yy + fs / 3).toFixed(1)}" font-size="${fs}" text-anchor="end" fill="#6E7178">${fl(mx.l * (1 - t / 4))}</text>`;
    if (hasR) g += `<text x="${W - pr + 6}" y="${(+yy + fs / 3).toFixed(1)}" font-size="${fs}" fill="#6E7178">${fr(mx.r * (1 - t / 4))}</text>`;
  }
  const labs = o.labels || [], step = Math.max(1, Math.ceil(n / (o.ticks || 7)));
  for (let i = 0; i < n; i += step) if (labs[i]) g += `<text x="${x(i).toFixed(1)}" y="${H - fs * 0.9}" font-size="${fs}" text-anchor="${i === 0 ? 'start' : i + step >= n && x(i) > W - pr - fs * 3 ? 'end' : 'middle'}" fill="#6E7178">${esc(seoDM(labs[i]))}</text>`;
  o.series.forEach(s => {
    const a = s.axis === 'r' ? 'r' : 'l', pts = s.vals.map((v, i) => `${x(i).toFixed(1)},${y(v, a).toFixed(1)}`).join(' ');
    if (s.area) g += `<polygon points="${pl},${H - pb} ${pts} ${x(s.vals.length - 1).toFixed(1)},${H - pb}" fill="${s.color}" fill-opacity=".10"/>`;
    g += `<polyline points="${pts}" fill="none" stroke="${s.color}" stroke-width="${o.sw || 2}" ${s.dash ? 'stroke-dasharray="6 5"' : ''} stroke-linejoin="round"/>`;
    if (!o.noTips) g += s.vals.map((v, i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(v, a).toFixed(1)}" r="5" fill="transparent"><title>${esc(s.name || '')}${s.tipLabels && s.tipLabels[i] ? ' · ' + esc(seoDMY(s.tipLabels[i])) : labs[i] ? ' · ' + esc(seoDMY(labs[i])) : ''}: ${esc((a === 'r' ? fr : fl)(v))}</title></circle>`).join('');
  });
  const legend = o.series.filter(s => s.name).map(s => `<span style="display:inline-flex;align-items:center;gap:6px;margin-right:16px"><svg width="22" height="8"><line x1="0" x2="22" y1="4" y2="4" stroke="${s.color}" stroke-width="2.5" ${s.dash ? 'stroke-dasharray="5 4"' : ''}/></svg>${esc(s.name)}</span>`).join('');
  return `${legend ? `<div style="font-size:${o.fs ? fs + 1 : 11.5}px;color:#4B5058;margin-bottom:4px">${legend}</div>` : ''}<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block">${g}</svg>`;
}
function seoTable(cols, rows, opt = {}) {
  // cols: [{t, a:'r', w}] rows: [[html...]]
  if (!rows.length) return `<div style="color:var(--muted);font-size:12.5px;padding:8px 0">${opt.empty || 'Nothing to show.'}</div>`;
  return `<div style="overflow:auto;${opt.max ? `max-height:${opt.max}px` : ''}"><table class="table" style="font-size:12.5px"><thead><tr>${cols.map(c => `<th style="${c.a ? 'text-align:right;' : ''}${c.w ? `width:${c.w};` : ''}white-space:nowrap">${c.t}</th>`).join('')}</tr></thead>
    <tbody>${rows.map(r => `<tr>${r.map((v, i) => `<td style="${cols[i] && cols[i].a ? 'text-align:right;white-space:nowrap;' : ''}${i === 0 ? `max-width:${opt.w0 || 460}px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap` : ''}">${v}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}
const seoLink = (u, label) => `<a href="${esc(u)}" target="_blank" rel="noopener" style="color:#FF4801" title="${esc(u)}">${esc(label || seoPath(u))}</a>`;

// ── shell ──
function seoLoad() {
  const box = $('anxPane'); if (!box) return;
  box.innerHTML = `<div class="card card-pad" style="margin-bottom:14px" id="seoHead"></div><div id="seoBody"></div>`;
  seoHead(); seoShow(seoSub);
}
function seoHead() {
  const el = $('seoHead'); if (!el) return;
  const P = seoPeriods(seoFrom, seoTo);
  const pre = (k, l) => `<button class="btn btn-xs ${seoPre === k ? 'btn-primary' : 'btn-secondary'}" onclick="seoPreset('${k}')">${l}</button>`;
  const sub = (k, l) => `<button class="btn btn-sm ${seoSub === k ? 'btn-primary' : 'btn-secondary'}" onclick="seoShow('${k}')">${l}</button>`;
  const dated = seoSub === 'ai' || seoSub === 'search';
  el.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:10px">
      <div><div style="font-weight:800;font-size:16px">SEO &amp; AI search</div>
        <div style="font-size:12px;color:var(--muted)">${dated ? `${seoDMY(seoFrom)} to ${seoDMY(seoTo)} compared with ${seoDMY(P.pfrom)} to ${seoDMY(P.pto)} · live from Search Console and GA4 (Search Console is about 2 days behind)` : seoSub === 'health' ? 'Checks qnulabs.com the way search engines and AI crawlers see it' : seoSub === 'mentions' ? 'What ChatGPT, Google AI Overview, AI Mode and Gemini say when buyers ask about our market' : 'Monthly reports built from the live numbers, saved in One View'}</div></div>
      <button class="btn btn-primary btn-sm" onclick="seoEdit()">+ Create report</button></div>
    ${dated ? `<div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin-top:10px">
      ${pre('28', 'Last 28 days')}${pre('last', 'Last month')}${pre('month', 'This month')}${pre('90', 'Last 90 days')}
      <input type="date" id="seoF" class="field-input" value="${seoFrom}" min="2020-01-01" style="width:auto;font-size:12px;padding:4px 6px"><span style="font-size:12px;color:var(--muted)">to</span>
      <input type="date" id="seoT" class="field-input" value="${seoTo}" style="width:auto;font-size:12px;padding:4px 6px">
      <button class="btn btn-secondary btn-xs" onclick="seoDates()">Apply</button>
      <button class="btn btn-secondary btn-xs" onclick="seoRefresh()" title="Read the numbers again from Google">↻ Refresh</button></div>` : ''}
    <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:12px;border-top:1px solid var(--border);padding-top:12px">
      ${sub('ai', 'AI search')}${sub('mentions', 'AI mentions')}${sub('search', 'Google search')}${sub('health', 'Website check')}${sub('reports', 'Reports')}</div>`;
}
function seoPeriods(from, to) {
  const f = new Date(from + 'T00:00:00Z').getTime(), t = new Date(to + 'T00:00:00Z').getTime(), n = Math.round((t - f) / 86400e3) + 1;
  const iso = (ms) => new Date(ms).toISOString().slice(0, 10);
  return { from, to, days: n, pfrom: iso(f - n * 86400e3), pto: iso(f - 86400e3) };
}
function seoMonth(ym) { const [y, m] = ym.split('-').map(Number); return { from: _seoIso(new Date(y, m - 1, 1)), to: _seoIso(new Date(y, m, 0)) }; }
function seoPreset(k) {
  const now = new Date(), y = now.getFullYear(), m = now.getMonth(), lag = _seoIso(Date.now() - 2 * 86400e3);
  seoPre = k;
  if (k === '28') { seoTo = lag; seoFrom = _seoIso(Date.now() - 29 * 86400e3); }
  else if (k === '90') { seoTo = lag; seoFrom = _seoIso(Date.now() - 91 * 86400e3); }
  else if (k === 'month') { seoFrom = _seoIso(new Date(y, m, 1)); seoTo = lag < seoFrom ? seoFrom : lag; }
  else if (k === 'last') { seoFrom = _seoIso(new Date(y, m - 1, 1)); seoTo = _seoIso(new Date(y, m, 0)); }
  seoHead(); seoShow(seoSub);
}
function seoDates() {
  const f = $('seoF').value, t = $('seoT').value;
  if (!f || !t || f > t) { toast('Pick a start date before the end date', 'error'); return; }
  seoPre = ''; seoFrom = f; seoTo = t; seoHead(); seoShow(seoSub);
}
function seoRefresh() { delete seoCache[seoFrom + '|' + seoTo]; seoShow(seoSub); }
function seoShow(k) {
  seoSub = k; seoEd = k === 'reports' ? seoEd : null; seoHead();
  if (k === 'ai' || k === 'search') return seoLoadData();
  clearTimeout(typeof aivTimer !== 'undefined' ? aivTimer : 0);
  if (k === 'health') return seoLoadAudit();
  if (k === 'mentions') return seoLoadMentions();
  if (k === 'reports') return seoEd ? seoRenderEditor() : seoLoadReports();
}
async function seoGet(from, to, fresh) {
  const key = from + '|' + to;
  if (!fresh && seoCache[key] && Date.now() - seoCache[key].t < 15 * 60e3) return seoCache[key].d;
  const d = await anxCall({ action: 'seo_report', from, to });
  seoCache[key] = { t: Date.now(), d }; return d;
}
async function seoLoadData() {
  const body = $('seoBody'); if (!body) return;
  const key = seoFrom + '|' + seoTo, sub = seoSub;
  body.innerHTML = '<div class="card card-pad"><div class="loading-row"><span class="spinner"></span> Reading Search Console and GA4…</div></div>';
  try { seoData = await seoGet(seoFrom, seoTo); seoErr = ''; }
  catch (e) { seoData = null; seoErr = e.message; }
  if (seoSub !== sub || seoFrom + '|' + seoTo !== key || !$('seoBody')) return;
  if (!seoData) { $('seoBody').innerHTML = `<div class="card card-pad">${seoNote('Could not read the numbers: ' + esc(seoErr), 'bad')}</div>`; return; }
  $('seoBody').innerHTML = sub === 'ai' ? seoRenderAI(seoData) : seoRenderSearch(seoData);
}

// ── insights in plain words (used on screen and in the report) ──
function seoInsights(d, aud) {
  const out = [], s = d.search, ai = d.ai, at = d.aiTraffic;
  const pc = (c, p) => { const v = seoPct(c, p); return v == null || v === Infinity ? null : v; };
  if (ai && ai.ok) {
    const v = pc(ai.cur.impressions, ai.prv.impressions);
    if (v != null) out.push(`Impressions in Google AI Overviews and AI Mode ${v >= 0 ? 'improved' : 'fell'} ${Math.abs(v).toFixed(2)}% compared to the previous period (${seoK(ai.cur.impressions)} vs ${seoK(ai.prv.impressions)}).`);
    const top = (ai.countries || []).slice(0, 3).map(c => seoCountry(c.key));
    if (top.length) out.push(`${top[0]} led AI Overview / AI Mode impressions${top.length > 1 ? `, followed by ${top.slice(1).join(' and ')}` : ''}.`);
    const p = (ai.pages || [])[0]; if (p) out.push(`The page shown most in AI answers was ${seoPath(p.key)} (${seoI(p.impressions)} impressions${p.pimpressions ? `, ${p.impressions >= p.pimpressions ? '+' : '−'}${seoI(Math.abs(p.impressions - p.pimpressions))}` : ', new this period'}).`);
  }
  if (at && at.ok && at.cur.sessions) {
    const v = pc(at.cur.sessions, at.prv.sessions), lead = (at.sources || [])[0];
    out.push(`AI assistants sent ${seoI(at.cur.sessions)} visits${v != null ? ` (${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(1)}% vs previous period)` : ''}${lead ? `; ${lead.tool} brought ${seoP(lead.cur.sessions / at.cur.sessions, 0)} of them` : ''}.`);
  }
  if (s) {
    const c = pc(s.cur.clicks, s.prv.clicks), i = pc(s.cur.impressions, s.prv.impressions);
    out.push(`Google search: ${seoK(s.cur.clicks)} clicks${c != null ? ` (${c >= 0 ? '+' : '−'}${Math.abs(c).toFixed(1)}%)` : ''} and ${seoK(s.cur.impressions)} impressions${i != null ? ` (${i >= 0 ? '+' : '−'}${Math.abs(i).toFixed(1)}%)` : ''}, CTR ${seoP(s.cur.ctr)}, average position ${s.cur.position.toFixed(1)}${s.prv.position ? ` (was ${s.prv.position.toFixed(1)})` : ''}.`);
    const b = s.buckets && s.buckets.cur, bp = s.buckets && s.buckets.prv;
    if (b && b.total) out.push(`${seoI(b.top3 + b.top10)} search terms rank on page one (top 10)${bp && bp.total ? `, ${b.top3 + b.top10 >= bp.top3 + bp.top10 ? 'up' : 'down'} from ${seoI(bp.top3 + bp.top10)}` : ''}.`);
  }
  const av = d.aiVis && d.aiVis.summary;
  if (av && av.total) {
    const by = av.byEngine || {}, m = Object.values(by).reduce((a, b) => a + b.mentioned, 0), c = Object.values(by).reduce((a, b) => a + b.cited, 0);
    out.push(`AI mentions check: QNu Labs was named in ${m} of ${av.total} AI answers (${Object.entries(by).filter(([, b]) => b.answers).map(([e, b]) => `${(AIV_ENG[e] || [e])[0]} ${b.mentioned}/${b.answers}`).join(', ')}) and our pages were cited in ${c}.`);
  }
  if (aud && aud.score != null) out.push(`Website health score ${aud.score}/100 on ${aud.pagesChecked} key pages; ${(aud.issues || []).filter(x => x.sev === 'high').length} high-priority and ${(aud.issues || []).filter(x => x.sev === 'medium').length} medium-priority fixes listed.`);
  return out;
}

// ── AI search tab ──
function seoRenderAI(d) {
  const ai = d.ai || {}, at = d.aiTraffic || {}, P = d.period;
  const ins = seoInsights(d).slice(0, 4);
  let h = '';
  if (ins.length) h += `<div class="card card-pad" style="margin-bottom:14px">${seoH('In short')}<ul style="margin:0;padding-left:18px;font-size:13px;line-height:1.7">${ins.map(t => `<li>${esc(t)}</li>`).join('')}</ul></div>`;
  h += `<div class="card card-pad" style="margin-bottom:14px">${seoH('Google AI Overviews &amp; AI Mode', 'How often qnulabs.com was shown or clicked inside Google\'s AI answers')}`;
  if (!ai.ok) h += seoNote(`Google's AI Overview / AI Mode numbers could not be read: ${esc(ai.error || 'unknown error')}. They come from Search Console's generative AI report (in the Search Console API since 9 December 2026).`, 'warn');
  else {
    if (P.pfrom < SEO_AI_START) h += seoNote(`Search Console keeps AI Overview / AI Mode data only from ${seoDMY(SEO_AI_START)}, so days before that show as zero.`, 'warn');
    h += seoGrid(seoTile('Impressions in AI answers', seoK(ai.cur.impressions), seoDelta(ai.cur.impressions, ai.prv.impressions), `previous: ${seoK(ai.prv.impressions)}`)
      + seoTile('Clicks from AI answers', seoK(ai.cur.clicks), seoDelta(ai.cur.clicks, ai.prv.clicks), `previous: ${seoK(ai.prv.clicks)}`)
      + seoTile('Click rate (CTR)', seoP(ai.cur.ctr, 2), seoDelta(ai.cur.ctr, ai.prv.ctr), `previous: ${seoP(ai.prv.ctr, 2)}`)
      + seoTile('Pages shown in AI answers', seoI(ai.pageCount.cur), seoDelta(ai.pageCount.cur, ai.pageCount.prv), `previous: ${seoI(ai.pageCount.prv)}`)
      + (ai.discover ? seoTile('AI in Google Discover', seoK(ai.discover.cur.impressions), seoDelta(ai.discover.cur.impressions, ai.discover.prv.impressions), 'impressions') : ''));
    h += `<div style="margin-top:14px">${seoChart({ labels: ai.daily.map(x => x.d), series: [
      { vals: ai.daily.map(x => x.impressions), color: '#6D28D9', name: `${seoDM(P.from)} – ${seoDM(P.to)}`, area: 1 },
      { vals: ai.dailyPrev.map(x => x.impressions), color: '#A78BFA', dash: 1, name: `${seoDM(P.pfrom)} – ${seoDM(P.pto)}`, tipLabels: ai.dailyPrev.map(x => x.d) }] })}</div>`;
    h += `<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(460px,1fr));gap:18px;margin-top:16px">
      <div><div style="font-weight:700;margin-bottom:6px">Top countries</div>${seoTable([{ t: 'Country' }, { t: 'Impressions', a: 1 }, { t: 'Previous', a: 1 }, { t: 'Change', a: 1 }, { t: 'Clicks', a: 1 }],
        ai.countries.slice(0, 20).map(c => [esc(seoCountry(c.key)), seoI(c.impressions), seoI(c.pimpressions), c.isNew ? '<span style="color:#1a7f37;font-weight:700">new</span>' : seoDiff(c.impressions, c.pimpressions), seoI(c.clicks)]), { max: 420 })}</div>
      <div><div style="font-weight:700;margin-bottom:6px">Top pages in AI answers</div>${seoTable([{ t: 'Page' }, { t: 'Impressions', a: 1 }, { t: 'Previous', a: 1 }, { t: 'Change', a: 1 }, { t: 'Clicks', a: 1 }],
        ai.pages.slice(0, 50).map(p => [seoLink(p.key), seoI(p.impressions), seoI(p.pimpressions), p.isNew ? '<span style="color:#1a7f37;font-weight:700">new</span>' : seoDiff(p.impressions, p.pimpressions), seoI(p.clicks)]), { max: 420, w0: 300 })}</div></div>`;
  }
  h += `</div><div class="card card-pad">${seoH('Visits from AI assistants', 'GA4 sessions that came from ChatGPT, Gemini, Perplexity, Claude, Copilot and other AI tools')}`;
  if (!at.ok) h += seoNote('GA4 could not be read: ' + esc(at.error || ''), 'warn');
  else {
    const all = (at.channels || []).reduce((a, c) => a + c.cur, 0), org = (at.channels || []).find(c => c.channel === 'Organic Search');
    h += seoGrid(seoTile('Sessions', seoI(at.cur.sessions), seoDelta(at.cur.sessions, at.prv.sessions), `previous: ${seoI(at.prv.sessions)}`)
      + seoTile('Engaged sessions', seoI(at.cur.engaged), seoDelta(at.cur.engaged, at.prv.engaged), `previous: ${seoI(at.prv.engaged)}`)
      + seoTile('Engagement rate', seoP(at.cur.rate), seoDelta(at.cur.rate, at.prv.rate), `previous: ${seoP(at.prv.rate)}`)
      + seoTile('Average session time', seoDur(at.cur.duration), seoDelta(at.cur.duration, at.prv.duration), `previous: ${seoDur(at.prv.duration)}`)
      + seoTile('Key events', seoI(at.cur.keyEvents), seoDelta(at.cur.keyEvents, at.prv.keyEvents), 'form fills, downloads…'));
    if (all) h += `<div style="font-size:12.5px;color:var(--muted);margin-top:8px">AI assistants brought <b style="color:var(--text)">${seoP(at.cur.sessions / all, 2)}</b> of all ${seoI(all)} website sessions${org ? ` (Google organic search: ${seoI(org.cur)})` : ''}.</div>`;
    const tot = at.cur.sessions || 1;
    h += `<div style="margin-top:14px">${seoTable([{ t: 'AI tool' }, { t: 'Source / medium' }, { t: 'Sessions', a: 1 }, { t: 'Engaged', a: 1 }, { t: 'Engagement rate', a: 1 }, { t: 'Avg time', a: 1 }, { t: 'Key events', a: 1 }, { t: 'Previous', a: 1 }, { t: 'Change', a: 1 }],
      at.sources.map(s => [`<b>${esc(s.tool)}</b>`, esc(s.source + ' / ' + s.medium), `${seoI(s.cur.sessions)} <span style="color:var(--muted)">(${seoP(s.cur.sessions / tot)})</span>`, seoI(s.cur.engaged), seoP(s.cur.rate), seoDur(s.cur.duration), seoI(s.cur.keyEvents), seoI(s.prv.sessions), seoDelta(s.cur.sessions, s.prv.sessions, false, 1)]),
      { empty: 'No visits from AI assistants in these dates.' })}</div>`;
    if (at.daily.length > 1) h += `<div style="font-weight:700;margin:16px 0 6px">AI assistant sessions by day</div>${seoChart({ labels: at.daily.map(x => x.d), series: [
      { vals: at.daily.map(x => x.sessions), color: '#FF4801', name: `${seoDM(P.from)} – ${seoDM(P.to)}`, area: 1 },
      { vals: at.dailyPrev.map(x => x.sessions), color: '#9CA3AF', dash: 1, name: `${seoDM(P.pfrom)} – ${seoDM(P.pto)}`, tipLabels: at.dailyPrev.map(x => x.d) }], H: 190 })}`;
    if (at.landing.length) h += `<div style="font-weight:700;margin:16px 0 6px">Pages people landed on from AI assistants</div>${seoTable([{ t: 'Landing page' }, { t: 'Sessions', a: 1 }, { t: 'Engaged', a: 1 }, { t: 'Key events', a: 1 }],
      at.landing.map(l => [l.page && l.page.startsWith('/') ? seoLink('https://www.qnulabs.com' + l.page, l.page) : esc(l.page), seoI(l.sessions), seoI(l.engaged), seoI(l.keyEvents)]), { max: 360 })}`;
  }
  return h + '</div>';
}

// ── Google search tab ──
function seoRenderSearch(d) {
  const s = d.search, P = d.period;
  let h = `<div class="card card-pad" style="margin-bottom:14px">${seoH('Overall Google search performance', `${seoDMY(P.from)} – ${seoDMY(P.to)}`)}`;
  h += seoGrid(seoTile('Total clicks', seoK(s.cur.clicks), seoDelta(s.cur.clicks, s.prv.clicks), `previous: ${seoK(s.prv.clicks)}`)
    + seoTile('Total impressions', seoK(s.cur.impressions), seoDelta(s.cur.impressions, s.prv.impressions), `previous: ${seoK(s.prv.impressions)}`)
    + seoTile('Average CTR', seoP(s.cur.ctr), seoDelta(s.cur.ctr, s.prv.ctr), `previous: ${seoP(s.prv.ctr)}`)
    + seoTile('Average position', s.cur.position ? s.cur.position.toFixed(1) : '–', seoDelta(s.cur.position, s.prv.position, true), `previous: ${s.prv.position ? s.prv.position.toFixed(1) : '–'} · lower is better`)
    + seoTile('Search terms with impressions', seoI(s.queryCount.cur) + (s.queryCount.cur >= 5000 ? '+' : ''), seoDelta(s.queryCount.cur, s.queryCount.prv))
    + seoTile('Pages with impressions', seoI(s.pageCount.cur) + (s.pageCount.cur >= 1000 ? '+' : ''), seoDelta(s.pageCount.cur, s.pageCount.prv)));
  h += `<div style="margin-top:14px">${seoChart({ labels: s.daily.map(x => x.d), series: [
    { vals: s.daily.map(x => x.clicks), color: '#2563EB', name: 'Clicks (left)' }, { vals: s.daily.map(x => x.impressions), color: '#6D28D9', name: 'Impressions (right)', axis: 'r' }] })}</div>`;
  const b = s.branded, nb = s.nonBranded, bk = s.buckets;
  h += `<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:18px;margin-top:16px">
    <div><div style="font-weight:700;margin-bottom:6px">Brand vs non-brand searches</div>${seoTable([{ t: '' }, { t: 'Clicks', a: 1 }, { t: 'Change', a: 1 }, { t: 'Impressions', a: 1 }, { t: 'Change', a: 1 }],
      [['Searches with "QNu"', seoI(b.cur.clicks), seoDelta(b.cur.clicks, b.prv.clicks, false, 1), seoI(b.cur.impressions), seoDelta(b.cur.impressions, b.prv.impressions, false, 1)],
       ['All other searches', seoI(nb.cur.clicks), seoDelta(nb.cur.clicks, nb.prv.clicks, false, 1), seoI(nb.cur.impressions), seoDelta(nb.cur.impressions, nb.prv.impressions, false, 1)]])}
      <div style="font-size:11px;color:var(--muted);margin-top:4px">Google hides rare searches, so these two add up to less than the total.</div></div>
    <div><div style="font-weight:700;margin-bottom:6px">Where search terms rank</div>${seoGrid([['Top 3', 'top3'], ['4 – 10', 'top10'], ['11 – 20', 'top20'], ['21 +', 'beyond']].map(([l, k]) =>
      `<div style="border:1px solid var(--border);border-radius:8px;padding:8px 10px"><div style="font-size:11px;color:var(--muted);font-weight:600">${l}</div><div style="font-size:19px;font-weight:800">${seoI(bk.cur[k])}</div>${seoDelta(bk.cur[k], bk.prv[k], k === 'beyond', 1)}</div>`).join(''), 90)}</div></div></div>`;
  // queries
  const fl = (k, l) => `<button class="btn btn-xs ${seoQF === k ? 'btn-primary' : 'btn-secondary'}" onclick="seoQF='${k}';$('seoQ').innerHTML=seoQueries()">${l}</button>`;
  h += `<div class="card card-pad" style="margin-bottom:14px">${seoH('Search terms', 'Top 200 by clicks, compared with the previous period')}
    <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px">${fl('top', 'Top')}${fl('up', 'Improved')}${fl('down', 'Declined')}${fl('new', 'New')}${fl('lost', 'Dropped out')}</div><div id="seoQ">${seoQueries()}</div></div>`;
  h += `<div class="card card-pad" style="margin-bottom:14px">${seoH('Top pages in Google search')}${seoTable([{ t: 'Page' }, { t: 'Clicks', a: 1 }, { t: 'Change', a: 1 }, { t: 'Impressions', a: 1 }, { t: 'Change', a: 1 }, { t: 'CTR', a: 1 }, { t: 'Position', a: 1 }],
    s.pages.map(p => [seoLink(p.key), seoI(p.clicks), p.isNew ? '<span style="color:#1a7f37;font-weight:700">new</span>' : seoDiff(p.clicks, p.pclicks), seoI(p.impressions), seoDelta(p.impressions, p.pimpressions, false, 1), seoP(p.ctr), p.position.toFixed(1)]), { max: 480 })}</div>`;
  h += `<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(380px,1fr));gap:14px"><div class="card card-pad">${seoH('Countries')}${seoTable([{ t: 'Country' }, { t: 'Clicks', a: 1 }, { t: 'Change', a: 1 }, { t: 'Impressions', a: 1 }, { t: 'Position', a: 1 }],
    s.countries.map(c => [esc(seoCountry(c.key)), seoI(c.clicks), seoDelta(c.clicks, c.pclicks, false, 1), seoI(c.impressions), c.position.toFixed(1)]), { max: 400 })}</div>
    <div class="card card-pad">${seoH('Devices')}${seoTable([{ t: 'Device' }, { t: 'Clicks', a: 1 }, { t: 'Change', a: 1 }, { t: 'Impressions', a: 1 }, { t: 'CTR', a: 1 }],
    s.devices.map(c => [esc(c.key.charAt(0) + c.key.slice(1).toLowerCase()), seoI(c.clicks), seoDelta(c.clicks, c.pclicks, false, 1), seoI(c.impressions), seoP(c.ctr)]))}</div></div>`;
  return h;
}
function seoQueryRows(s, f) {
  const q = s.queries || [];
  if (f === 'up') return q.filter(x => !x.isNew && x.pposition && x.position < x.pposition - 0.5 && x.impressions >= 10).sort((a, b) => (b.pposition - b.position) - (a.pposition - a.position));
  if (f === 'down') return q.filter(x => !x.isNew && x.pposition && x.position > x.pposition + 0.5 && x.impressions >= 10).sort((a, b) => (b.position - b.pposition) - (a.position - a.pposition));
  if (f === 'new') return q.filter(x => x.isNew).sort((a, b) => b.impressions - a.impressions);
  return q;
}
function seoQueries() {
  const s = seoData && seoData.search; if (!s) return '';
  if (seoQF === 'lost') return seoTable([{ t: 'Search term' }, { t: 'Clicks before', a: 1 }, { t: 'Impressions before', a: 1 }, { t: 'Position before', a: 1 }],
    (s.queriesLost || []).map(x => [esc(x.key), seoI(x.pclicks), seoI(x.pimpressions), x.pposition.toFixed(1)]), { max: 480, empty: 'No search terms dropped out of the top list.' });
  return seoTable([{ t: 'Search term' }, { t: 'Clicks', a: 1 }, { t: 'Change', a: 1 }, { t: 'Impressions', a: 1 }, { t: 'CTR', a: 1 }, { t: 'Position', a: 1 }, { t: 'Was', a: 1 }],
    seoQueryRows(s, seoQF).map(x => [esc(x.key), seoI(x.clicks), x.isNew ? '<span style="color:#1a7f37;font-weight:700">new</span>' : seoDiff(x.clicks, x.pclicks), seoI(x.impressions), seoP(x.ctr), `<b>${x.position.toFixed(1)}</b>`,
      x.isNew ? '–' : `${x.pposition.toFixed(1)} ${seoDiff(x.position, x.pposition, true, v => v.toFixed(1))}`]), { max: 480, empty: 'No search terms in this group.' });
}

// ── Website check tab ──
async function seoLoadAudit() {
  const body = $('seoBody'); if (!body) return;
  if (!seoAud) {
    body.innerHTML = '<div class="card card-pad"><div class="loading-row"><span class="spinner"></span> Loading the last check…</div></div>';
    try { const r = await sbFetch('seo_audits?order=run_at.desc&limit=1&select=id,run_at,score,data'); seoAud = r && r[0] ? r[0] : false; }
    catch (e) { seoAud = false; if (/seo_audits/.test(e.message)) { body.innerHTML = `<div class="card card-pad">${seoNote('The SEO tables are being set up. Try again in a minute.', 'warn')}</div>`; return; } }
  }
  if (seoSub === 'health') seoRenderAudit();
}
async function seoRunAudit() {
  if (seoAudBusy) return; seoAudBusy = true;
  const max = parseInt(($('seoMax') || {}).value, 10) || 25, t0 = Date.now();
  const el = $('seoAudRun'); if (el) el.innerHTML = `<span class="spinner"></span> Checking ${max} pages, robots.txt, sitemap and mobile speed… <span id="seoAudSec">0</span> s (about a minute)`;
  const tick = setInterval(() => { const s = $('seoAudSec'); if (s) s.textContent = Math.round((Date.now() - t0) / 1000); }, 1000);
  try { const d = await anxCall({ action: 'seo_audit', max }); seoAud = { id: d.id, run_at: d.at, score: d.score, data: d }; toast('Website check finished', 'success'); }
  catch (e) { toast('Check failed: ' + e.message, 'error'); }
  clearInterval(tick); seoAudBusy = false;
  if (seoSub === 'health') seoRenderAudit();
}
function seoScoreColor(v) { return v == null ? '#9CA3AF' : v >= 90 ? '#1a7f37' : v >= 70 ? '#D97706' : '#c0392b'; }
function seoRing(v, size = 120, fs = 30) {
  const r = size / 2 - 9, c = 2 * Math.PI * r, p = v == null ? 0 : v / 100;
  return `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="#ECEEF1" stroke-width="10"/>
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${seoScoreColor(v)}" stroke-width="10" stroke-linecap="round" stroke-dasharray="${(c * p).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 ${size / 2} ${size / 2})"/>
    <text x="50%" y="52%" text-anchor="middle" dominant-baseline="middle" font-size="${fs}" font-weight="800" fill="#14161A">${v == null ? '–' : v}</text></svg>`;
}
const SEO_SEV = { high: ['High', '#c0392b', '#FEF2F2'], medium: ['Medium', '#B45309', '#FFFBEB'], low: ['Low', '#4B5563', '#F3F4F6'] };
function seoRenderAudit() {
  const body = $('seoBody'); if (!body) return;
  const a = seoAud && seoAud.data;
  const run = `<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap" id="seoAudRun">
      <select id="seoMax" class="field-input" style="width:auto;font-size:12px;padding:5px 8px">${[10, 25, 50].map(n => `<option value="${n}" ${n === 25 ? 'selected' : ''}>${n} pages</option>`).join('')}</select>
      <button class="btn btn-primary btn-sm" onclick="seoRunAudit()">${a ? 'Run the check again' : 'Run website check'}</button></div>`;
  if (!a) {
    body.innerHTML = `<div class="card card-pad">${seoH('Website check')}<div style="font-size:13px;line-height:1.6;margin-bottom:12px">Checks the home page and the pages Google shows most: titles, descriptions, headings, canonical links, structured data, image alt text, content depth,
      robots.txt and sitemap, whether AI crawlers (ChatGPT, Claude, Perplexity, Google) may read the site, and mobile speed. Nothing on the website is changed.</div>${run}</div>`;
    if (seoAudBusy) seoRunAuditBusy();
    return;
  }
  const cats = Object.values(a.cats || {});
  const bars = cats.map(c => `<div style="display:grid;grid-template-columns:150px 1fr 44px;gap:10px;align-items:center;font-size:12.5px;margin:5px 0"><span>${esc(c.label)}</span>
    <div style="height:8px;background:#ECEEF1;border-radius:6px;overflow:hidden"><div style="height:100%;width:${c.score == null ? 0 : c.score}%;background:${seoScoreColor(c.score)}"></div></div><b style="text-align:right;color:${seoScoreColor(c.score)}">${c.score == null ? 'n/a' : c.score}</b></div>`).join('');
  const yes = (v, good = 'Yes', bad = 'No') => v ? `<span style="color:#1a7f37;font-weight:700">${good}</span>` : `<span style="color:#c0392b;font-weight:700">${bad}</span>`;
  const sp = a.speed || {};
  const facts = [['Pages checked', seoI(a.pagesChecked)], ['Pages in sitemap', a.sitemap && a.sitemap.found ? seoI(a.sitemap.count) : yes(false, '', 'missing')], ['robots.txt', yes(a.robots && a.robots.found, 'Found', 'Missing')],
    ['llms.txt', a.llms && a.llms.found ? '<span style="font-weight:700">Found</span>' : 'Not found'], ['https:// enforced', yes(a.security && a.security.https)], ['One domain (www)', yes(a.security && a.security.www)]];
  let h = `<div class="card card-pad" style="margin-bottom:14px"><div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:10px;margin-bottom:6px">
      <div><div style="font-weight:800;font-size:15px">Website check · ${esc((a.site || '').replace(/^https?:\/\//, ''))}</div><div style="font-size:12px;color:var(--muted)">Checked ${esc(new Date(seoAud.run_at || a.at).toLocaleString('en-IN'))}</div></div>${run}</div>
    <div style="display:flex;gap:26px;flex-wrap:wrap;align-items:center;margin-top:8px">
      <div style="text-align:center">${seoRing(a.score, 132, 34)}<div style="font-size:12px;font-weight:700;margin-top:2px">Health score</div></div>
      <div style="flex:1;min-width:300px;max-width:520px">${bars}</div>
      <div style="min-width:220px;font-size:12.5px">${facts.map(([l, v]) => `<div style="display:flex;justify-content:space-between;gap:12px;padding:3px 0;border-bottom:1px solid var(--border)"><span style="color:var(--muted)">${l}</span><span>${v}</span></div>`).join('')}</div></div>
    <div style="font-size:11px;color:var(--muted);margin-top:10px">Scores are a checklist guide based on the open-source claude-seo audit (technical 22%, content 23%, on-page 20%, schema 10%, speed 10%, AI readiness 10%, images 5%). They are not a Google ranking.</div></div>`;
  // issues
  const iss = a.issues || [];
  h += `<div class="card card-pad" style="margin-bottom:14px">${seoH('What to fix', `${iss.length} issues · high priority first`)}`;
  h += iss.length ? iss.map((x, i) => { const [l, c, bg] = SEO_SEV[x.sev] || SEO_SEV.low; return `<details style="border:1px solid var(--border);border-radius:8px;margin-bottom:8px;background:var(--surface)">
      <summary style="cursor:pointer;padding:10px 12px;display:flex;gap:10px;align-items:center;list-style:none"><span style="font-size:10.5px;font-weight:800;color:${c};background:${bg};border-radius:20px;padding:2px 9px;flex:none">${l}</span>
        <span style="font-weight:700;flex:1">${esc(x.title)}</span><span style="font-size:12px;color:var(--muted);flex:none">${x.siteWide ? (x.detail ? esc(x.detail) : 'whole site') : x.count + ' page' + (x.count === 1 ? '' : 's')}${x.detail && !x.siteWide ? ' · ' + esc(x.detail) : ''}</span></summary>
      <div style="padding:0 12px 12px 12px;font-size:12.5px"><div style="margin-bottom:6px"><b>How to fix:</b> ${esc(x.fix)}</div>${(x.pages || []).length ? `<div style="max-height:200px;overflow:auto;line-height:1.7">${x.pages.map(u => seoLink(u)).join('<br>')}</div>` : ''}</div></details>`; }).join('')
    : '<div style="color:#1a7f37;font-weight:700">No issues found on the checked pages.</div>';
  h += '</div>';
  // AI crawlers + speed
  const kindTxt = { search: 'AI search', user: 'On request', training: 'Training' };
  h += `<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(420px,1fr));gap:14px;margin-bottom:14px"><div class="card card-pad">${seoH('AI crawler access', 'from robots.txt')}
    ${seoTable([{ t: 'Crawler' }, { t: 'Used for' }, { t: 'Type' }, { t: 'Access', a: 1 }], (a.bots || []).map(b => [`<b>${esc(b.name)}</b> <span style="color:var(--muted)">${esc(b.owner)}</span>`, esc(b.what), kindTxt[b.kind] || b.kind, yes(b.allowed, 'Allowed', 'Blocked')]))}
    <div style="font-size:11px;color:var(--muted);margin-top:6px">Search crawlers decide whether ChatGPT, Claude, Perplexity and Google can cite the site; blocking training crawlers is a business choice and does not affect citations. llms.txt is optional and not used by Google.</div></div>
    <div class="card card-pad">${seoH('Mobile speed (home page)', 'Google PageSpeed Insights')}
    ${sp.ok ? `<div style="display:flex;gap:18px;align-items:center;flex-wrap:wrap"><div style="text-align:center">${seoRing(sp.score, 104, 28)}<div style="font-size:11.5px;font-weight:700">Performance</div></div>
      <div style="flex:1;min-width:200px;font-size:12.5px">${[['Largest content shown (LCP)', sp.lcp != null ? sp.lcp.toFixed(1) + ' s' : '–', sp.lcp != null && sp.lcp <= 2.5], ['Layout shift (CLS)', sp.cls != null ? sp.cls.toFixed(2) : '–', sp.cls != null && sp.cls <= 0.1], ['Blocking time (TBT)', sp.tbt != null ? Math.round(sp.tbt) + ' ms' : '–', sp.tbt != null && sp.tbt <= 200], ['First content (FCP)', sp.fcp != null ? sp.fcp.toFixed(1) + ' s' : '–', sp.fcp != null && sp.fcp <= 1.8]]
        .map(([l, v, ok]) => `<div style="display:flex;justify-content:space-between;padding:3px 0;border-bottom:1px solid var(--border)"><span style="color:var(--muted)">${l}</span><b style="color:${ok ? '#1a7f37' : '#c0392b'}">${v}</b></div>`).join('')}
      ${sp.field ? `<div style="margin-top:8px;font-size:12px"><b>Real visitors (Chrome data):</b> ${esc(String(sp.field.category || '').toLowerCase())} · LCP ${sp.field.lcp != null ? sp.field.lcp.toFixed(1) + ' s' : '–'} · INP ${sp.field.inp != null ? sp.field.inp + ' ms' : '–'} · CLS ${sp.field.cls != null ? sp.field.cls.toFixed(2) : '–'}</div>` : '<div style="margin-top:8px;font-size:11.5px;color:var(--muted)">Not enough real-visitor data from Chrome; these are lab numbers.</div>'}</div></div>`
      : seoNote(`Speed could not be measured this time: ${esc(sp.error || 'no answer')}. Google's free PageSpeed service has a small shared quota; adding a free PageSpeed API key as the Supabase secret PSI_API_KEY makes it reliable.`, 'warn')}</div></div>`;
  // pages: click "to fix" (or an orange number) to open what exactly is wrong on that page
  const pf = (k, l) => `<button class="btn btn-xs ${seoAudPF === k ? 'btn-primary' : 'btn-secondary'}" onclick="seoAudPF='${k}';seoRenderAudit()">${l}</button>`;
  const pages = (a.pages || []).filter(p => !seoAudPF || (seoAudPF === 'issues' ? p.issues.length : p.kind === seoAudPF));
  const orange = (bad) => bad ? 'color:#B45309;cursor:pointer;border-bottom:1px dotted' : '';
  const th = (t, r) => `<th style="${r ? 'text-align:right;' : ''}white-space:nowrap">${t}</th>`;
  const rowsHtml = pages.map(p => {
    const k = esc(p.url), open = seoAudOpen.has(p.url), tg = `onclick="seoAudToggle('${k}')"`, n = (p.issues || []).length;
    const tBad = !p.titleLen || p.titleLen > 60 || p.titleLen < 30, dBad = !p.descLen || p.descLen > 160 || p.descLen < 70;
    let r = `<tr style="${open ? 'background:#FFFBF5' : ''}"><td style="max-width:420px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${seoLink(p.url)}</td>
      <td style="text-align:right">${p.status === 200 ? '200' : `<b style="color:#c0392b">${p.status || 'error'}</b>`}</td>
      <td style="text-align:right"><span title="${esc(p.title)}" style="${orange(tBad)}" ${tBad ? tg : ''}>${p.titleLen}</span></td>
      <td style="text-align:right"><span title="${esc(p.desc)}" style="${orange(dBad)}" ${dBad ? tg : ''}>${p.descLen}</span></td>
      <td style="text-align:right"><span title="${esc(p.h1)}" style="${p.h1Count !== 1 ? 'color:#c0392b;cursor:pointer;border-bottom:1px dotted' : ''}" ${p.h1Count !== 1 ? tg : ''}>${p.h1Count}</span></td>
      <td style="text-align:right">${seoI(p.words)}</td>
      <td><span style="font-size:11px">${esc((p.schema || []).filter(t => !/^(ListItem|PostalAddress|Question|Answer|ImageObject|Person|Brand)$/.test(t)).slice(0, 4).join(', ') || '–')}</span></td>
      <td style="text-align:right">${p.imgs ? `<span style="${orange(p.noAlt)}" ${p.noAlt ? tg : ''}>${p.noAlt}/${p.imgs}</span>` : '–'}</td>
      <td style="white-space:nowrap">${n ? `<button class="btn btn-xs ${open ? 'btn-primary' : 'btn-secondary'}" style="${open ? '' : 'color:#B45309;'}font-weight:700" ${tg}>${n} to fix ${open ? '▲' : '▼'}</button>` : '<span style="color:#1a7f37;font-weight:700;font-size:11.5px">OK</span>'}</td></tr>`;
    if (open && n) r += `<tr><td colspan="9" style="background:#FFFBF5;padding:4px 14px 14px;white-space:normal">${seoPageIssues(p, a)}</td></tr>`;
    return r;
  }).join('');
  h += `<div class="card card-pad">${seoH('Pages checked', 'press "to fix" on a page to see exactly what is wrong there')}<div style="display:flex;gap:6px;margin-bottom:8px;flex-wrap:wrap">${pf('', 'All')}${pf('issues', 'With issues')}${pf('article', 'Blog / articles')}
      <span style="flex:1"></span><button class="btn btn-xs btn-secondary" onclick="seoAudAll(true)">Open all</button><button class="btn btn-xs btn-secondary" onclick="seoAudAll(false)">Close all</button></div>
    ${pages.length ? `<div style="overflow:auto;max-height:640px"><table class="table" style="font-size:12.5px"><thead><tr>${th('Page')}${th('Status', 1)}${th('Title', 1)}${th('Description', 1)}${th('H1', 1)}${th('Words', 1)}${th('Schema')}${th('No alt', 1)}${th('Issues')}</tr></thead><tbody>${rowsHtml}</tbody></table></div>` : '<div style="color:var(--muted);font-size:12.5px">No pages in this group.</div>'}
    <div style="font-size:11px;color:var(--muted);margin-top:6px">Title 30–60 characters, description 70–160, one H1 per page. "No alt" counts photos and graphics without alt text (icons are not counted). Orange or red numbers can be clicked too.</div></div>`;
  body.innerHTML = h;
  if (seoAudBusy) seoRunAuditBusy();
}
function seoAudToggle(u) { if (seoAudOpen.has(u)) seoAudOpen.delete(u); else seoAudOpen.add(u); const y = window.scrollY; seoRenderAudit(); window.scrollTo(0, y); }
function seoAudAll(on) { const a = seoAud && seoAud.data; seoAudOpen.clear(); if (on && a) (a.pages || []).filter(p => (p.issues || []).length && (!seoAudPF || (seoAudPF === 'issues' || p.kind === seoAudPF))).forEach(p => seoAudOpen.add(p.url)); const y = window.scrollY; seoRenderAudit(); window.scrollTo(0, y); }
// What exactly is wrong on one page, in plain words
function seoIssueOnPage(id, p) {
  const q = (t) => `“${esc(t)}”`, desc = p.descLen > 200 ? esc(p.desc) + '…' : esc(p.desc);
  const schema = (p.schema || []).filter(t => !/^(ListItem|PostalAddress|Question|Answer|ImageObject|Brand)$/.test(t)).join(', ');
  switch (id) {
    case 'status': return p.status === 200 ? 'The link redirects to another address.' : `The page answered with code ${esc(p.status || 'no answer')}${p.error ? ' (' + esc(p.error) + ')' : ''}.`;
    case 'noindex': return 'The page tells Google not to index it (noindex), so it cannot appear in search or AI answers.';
    case 'canonical_missing': return 'No canonical link found in the page head.';
    case 'canonical_other': return 'The canonical link points to a different address, so Google treats that address as the main one.';
    case 'slow': return 'The server took over 1.5 seconds to send this page.';
    case 'mixed': return 'An image or script on the page loads over http:// instead of https://.';
    case 'lang': return 'The page does not say which language it is in.';
    case 'title_missing': return 'The page has no title.';
    case 'title_long': return `Title is <b>${p.titleLen}</b> characters (Google shows about 60): ${q(p.title)}`;
    case 'title_short': return `Title is only <b>${p.titleLen}</b> characters: ${q(p.title)}`;
    case 'title_dup': return `Another checked page has the same title: ${q(p.title)}`;
    case 'desc_missing': return 'The page has no meta description, so Google writes its own snippet.';
    case 'desc_long': return `Description is <b>${p.descLen}</b> characters (Google shows about 160): “${desc}”`;
    case 'desc_short': return `Description is only <b>${p.descLen}</b> characters: “${desc}”`;
    case 'desc_dup': return `Another checked page has the same description: “${desc}”`;
    case 'h1_missing': return 'No H1 heading found.';
    case 'h1_multi': return `The page has <b>${p.h1Count}</b> H1 headings${p.h1 ? `; the first is ${q(p.h1)}` : '.'}`;
    case 'og_missing': return 'The Open Graph title or image is missing, so shared links may show without a proper preview.';
    case 'thin': return `Only <b>${seoI(p.words)}</b> words of text on the page.`;
    case 'article_date': return 'No publish or update date found (looked for datePublished / dateModified in the schema, article date tags and a &lt;time&gt; tag).';
    case 'article_author': return 'No author name found on the page or in its schema.';
    case 'schema_none': return 'No structured data (JSON-LD) found on the page.';
    case 'schema_invalid': return 'A structured data block on the page has a syntax error and cannot be read.';
    case 'schema_article': return `Structured data found: ${esc(schema || 'none')}, but no Article / BlogPosting type.`;
    case 'ai_headings': return `${seoI(p.words)} words with no H2 or H3 subheadings.`;
    case 'ai_lists': return `${seoI(p.words)} words with no bullet list or table.`;
    case 'ai_questions': return 'None of the subheadings is phrased as a question people ask.';
    case 'img_alt': return `<b>${p.noAlt}</b> of ${p.imgs} photos or graphics have no alt text.`;
    default: return '';
  }
}
function seoPageIssues(p, a) {
  const order = { high: 0, medium: 1, low: 2 };
  const list = (p.issues || []).map(id => { const x = (a.issues || []).find(i => i.id === id) || { id, sev: 'low', title: id, fix: '' }; return x; }).sort((x, y) => order[x.sev] - order[y.sev]);
  return `<div style="display:flex;flex-direction:column;gap:8px;margin-top:6px">${list.map(x => { const [l, c, bg] = SEO_SEV[x.sev] || SEO_SEV.low;
    return `<div style="display:grid;grid-template-columns:70px 1fr;gap:10px;align-items:start;font-size:12.5px;line-height:1.5;background:#fff;border:1px solid var(--border);border-radius:8px;padding:8px 10px">
      <span style="font-size:10.5px;font-weight:800;color:${c};background:${bg};border-radius:20px;padding:2px 8px;text-align:center">${l}</span>
      <div><b>${esc(x.title)}</b><div style="margin-top:2px">${seoIssueOnPage(x.id, p) || ''}</div>${x.fix ? `<div style="color:var(--muted);margin-top:2px"><b style="color:var(--text)">How to fix:</b> ${esc(x.fix)}</div>` : ''}</div></div>`; }).join('')}</div>`;
}
function seoRunAuditBusy() { const el = $('seoAudRun'); if (el) el.innerHTML = '<span class="spinner"></span> Check running…'; }

// ── AI mentions (ChatGPT, Google AI Overview, Google AI Mode, Gemini) through the ai-visibility function ──
const AIV_ENG = { chatgpt: ['ChatGPT', '#10A37F'], ai_overview: ['Google AI Overview', '#4285F4'], ai_mode: ['Google AI Mode', '#EA4335'], gemini: ['Gemini', '#8E44EC'] };
let aivSt = null, aivRuns = null, aivSel = null, aivRows = null, aivRowsFor = null, aivTimer = null, aivEditOpen = false, aivAF = 'mentioned', aivBusy = false;
const aivCC = (c) => { try { return _seoDN ? _seoDN.of(String(c).toUpperCase()) : c; } catch (_) { return c; } };
async function aivCall(body) {
  const r = await fetch(SUPA_URL + '/functions/v1/ai-visibility', { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: SUPA_KEY, Authorization: 'Bearer ' + await getToken() }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({})); if (!r.ok || j.error) throw new Error(j.error || ('Error ' + r.status)); return j;
}
async function seoLoadMentions(quiet) {
  const body = $('seoBody'); if (!body) return;
  if (!quiet) body.innerHTML = '<div class="card card-pad"><div class="loading-row"><span class="spinner"></span> Loading AI mentions…</div></div>';
  try {
    const [st, runs] = await Promise.all([aivCall({ action: 'status' }).catch(e => ({ error: e.message })), sbFetch('ai_vis_runs?select=id,started_at,finished_at,status,total,by_email,summary,error,config&order=started_at.desc&limit=24').catch(() => [])]);
    aivSt = st; aivRuns = runs || [];
    if (!aivSel || !aivRuns.some(r => r.id === aivSel)) { const d = aivRuns.find(r => r.status === 'done'); aivSel = d ? d.id : (aivRuns[0] && aivRuns[0].id) || null; }
  } catch (e) { if (!quiet) body.innerHTML = `<div class="card card-pad">${seoNote('Could not load: ' + esc(e.message), 'bad')}</div>`; return; }
  if (seoSub !== 'mentions') return;
  seoRenderMentions();
  clearTimeout(aivTimer);
  if (aivSt && aivSt.running) aivTimer = setTimeout(async () => { if (seoSub !== 'mentions' || !$('aivRoot')) return; try { await aivCall({ action: 'collect' }); } catch (_) { } seoLoadMentions(true); }, 30000);
}
function aivSettingsCard(s, can) {
  const ro = can ? '' : 'disabled';
  const eng = Object.entries(AIV_ENG).map(([k, [l]]) => `<label style="display:inline-flex;gap:6px;align-items:center;margin-right:14px;font-size:12.5px"><input type="checkbox" class="aivEng" value="${k}" ${s.engines.includes(k) ? 'checked' : ''} ${ro}> ${l}</label>`).join('');
  return `<div class="card card-pad" style="margin-bottom:14px">${seoH('What to check', can ? 'Admin / CMO can change these' : 'Only Admin / CMO can change these')}
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:14px">
      <div><div style="font-size:11.5px;font-weight:700;color:var(--muted);margin-bottom:4px">Questions buyers ask (one per line)</div><textarea id="aivP" class="field-input" rows="12" style="width:100%;font-size:12.5px;line-height:1.5" ${ro}>${esc(s.prompts.join('\n'))}</textarea></div>
      <div style="display:flex;flex-direction:column;gap:10px">
        <div><div style="font-size:11.5px;font-weight:700;color:var(--muted);margin-bottom:4px">Countries (2-letter codes, comma separated)</div><input id="aivC" class="field-input" value="${esc(s.countries.join(', '))}" placeholder="US, IN, GB, AE, SG" ${ro}>
          <div style="font-size:11px;color:var(--muted);margin-top:3px">e.g. US United States, IN India, GB United Kingdom, AE UAE, SG Singapore, MY Malaysia, TH Thailand, JP Japan, ES Spain, DE Germany. Gemini is not available for European countries.</div></div>
        <div><div style="font-size:11.5px;font-weight:700;color:var(--muted);margin-bottom:4px">AI tools</div>${eng}</div>
        <div><div style="font-size:11.5px;font-weight:700;color:var(--muted);margin-bottom:4px">Our names (comma separated)</div><input id="aivB" class="field-input" value="${esc(s.brand)}" ${ro}></div>
        <div><div style="font-size:11.5px;font-weight:700;color:var(--muted);margin-bottom:4px">Our website</div><input id="aivD" class="field-input" value="${esc(s.domain)}" ${ro}></div>
        <div><div style="font-size:11.5px;font-weight:700;color:var(--muted);margin-bottom:4px">Competitors to watch (one per line)</div><textarea id="aivK" class="field-input" rows="5" style="width:100%;font-size:12.5px" ${ro}>${esc(s.competitors.join('\n'))}</textarea></div>
        <label style="display:flex;gap:8px;align-items:center;font-size:12.5px"><input type="checkbox" id="aivA" ${s.auto_monthly ? 'checked' : ''} ${ro}> Run automatically on the 1st of every month</label>
      </div></div>
    ${can ? `<div style="display:flex;gap:8px;justify-content:flex-end;margin-top:10px"><button class="btn btn-secondary btn-sm" onclick="aivEditOpen=false;seoRenderMentions()">Close</button><button class="btn btn-primary btn-sm" onclick="aivSave()">Save</button></div>` : ''}</div>`;
}
async function aivSave() {
  const s = { prompts: $('aivP').value, countries: $('aivC').value, brand: $('aivB').value, domain: $('aivD').value, competitors: $('aivK').value, auto_monthly: $('aivA').checked,
    engines: [...document.querySelectorAll('.aivEng')].filter(x => x.checked).map(x => x.value) };
  try { const r = await aivCall({ action: 'save_settings', settings: s }); aivSt.settings = r.settings; aivSt.estimate = r.estimate; aivEditOpen = false; toast('Saved', 'success'); seoRenderMentions(); }
  catch (e) { toast('Could not save: ' + e.message, 'error'); }
}
async function aivRunNow() {
  if (aivBusy) return;
  const s = aivSt.settings, n = aivSt.estimate;
  const ok = typeof socAsk === 'function' ? await socAsk('Run the AI mentions check', `This asks <b>${s.prompts.length}</b> questions in <b>${s.countries.length}</b> countries across <b>${s.engines.length}</b> AI tools: <b>${n}</b> answers from your Bright Data allowance (5,000 free a month). Answers arrive over the next 5–30 minutes.`, 'Run now') : confirm(`Run ${n} checks now?`);
  if (!ok) return;
  aivBusy = true;
  try { const r = await aivCall({ action: 'run' }); toast(r.run && r.run.status === 'failed' ? 'Bright Data did not accept the check: ' + (r.run.error || '') : 'Check started', r.run && r.run.status === 'failed' ? 'error' : 'success'); aivSel = r.run && r.run.id; }
  catch (e) { toast(e.message, 'error'); }
  aivBusy = false; seoLoadMentions();
}
async function aivRetry(id) {
  if (aivBusy) return; aivBusy = true;
  try { const r = await aivCall({ action: 'retry_failed', id }); toast(r.retried ? `Asked Bright Data again for ${r.retried} AI tool${r.retried === 1 ? '' : 's'}` : 'Nothing to retry', 'success'); aivRows = null; }
  catch (e) { toast(e.message, 'error'); }
  aivBusy = false; seoLoadMentions();
}
async function aivDelete(id) {
  const ok = typeof socAsk === 'function' ? await socAsk('Delete this check', 'Delete this AI mentions check and its answers?', 'Delete', '#c0392b') : confirm('Delete this check?');
  if (!ok) return;
  try { await aivCall({ action: 'delete_run', id }); aivSel = null; toast('Deleted', 'success'); seoLoadMentions(); } catch (e) { toast(e.message, 'error'); }
}
function aivBars(items, color) {
  const mx = Math.max(1, ...items.map(i => i.v));
  return items.map(i => `<div style="display:grid;grid-template-columns:150px 1fr 70px;gap:10px;align-items:center;font-size:12.5px;margin:6px 0"><span>${i.l}</span>
    <div style="height:10px;background:#EEF0F3;border-radius:4px;overflow:hidden"><div style="height:100%;width:${i.v / mx * 100}%;background:${i.c || color || '#6366F1'}"></div></div><b style="text-align:right">${i.t != null ? i.t : seoI(i.v)}</b></div>`).join('');
}
function seoRenderMentions() {
  const body = $('seoBody'); if (!body) return;
  const st = aivSt || {}, s = st.settings || { prompts: [], countries: [], engines: [], competitors: [], brand: '', domain: '' }, can = !!st.canRun;
  const run = (aivRuns || []).find(r => r.id === aivSel), sm = run && run.summary;
  let h = `<div id="aivRoot"></div><div class="card card-pad" style="margin-bottom:14px"><div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:10px;align-items:flex-start">
    <div><div style="font-weight:800;font-size:15px">AI mentions: ChatGPT, Google AI Overview, AI Mode and Gemini</div>
      <div style="font-size:12px;color:var(--muted);max-width:720px">Each check asks the AI tools the questions below, as a buyer in each country would, and records whether ${esc((s.brand || 'QNu Labs').split(',')[0])} is mentioned, which ${esc(s.domain || 'qnulabs.com')} pages are cited and which competitors appear.</div></div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
      ${(aivRuns || []).length ? `<select class="field-input" style="width:auto;font-size:12px;padding:5px 8px" onchange="aivSel=Number(this.value);aivRows=null;seoRenderMentions()">${aivRuns.map(r => `<option value="${r.id}" ${r.id === aivSel ? 'selected' : ''}>Check of ${esc(new Date(r.started_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }))}${r.status === 'running' ? ' (running)' : r.status === 'failed' ? ' (failed)' : ''}</option>`).join('')}</select>` : ''}
      <button class="btn btn-secondary btn-sm" onclick="aivEditOpen=!aivEditOpen;seoRenderMentions()">${aivEditOpen ? 'Hide' : 'Questions & settings'}</button>
      ${can ? `<button class="btn btn-primary btn-sm" onclick="aivRunNow()" ${!st.configured || st.running || aivBusy ? 'disabled' : ''}>Run check now</button>` : ''}</div></div>
    <div style="font-size:12px;color:var(--muted);margin-top:8px">${s.prompts.length} questions × ${s.countries.length} countries (${s.countries.map(aivCC).join(', ')}) × ${s.engines.length} AI tools = <b>${seoI(st.estimate || 0)}</b> answers per check${s.auto_monthly ? ' · runs automatically on the 1st of every month' : ''}.</div>
    ${st.error ? seoNote('Could not reach the AI mentions service: ' + esc(st.error), 'warn') : ''}
    ${st.account && st.account.status && String(st.account.status).toLowerCase() !== 'active' ? seoNote(`<b>Bright Data says the account is not active</b> (status: ${esc(st.account.status)}${st.account.reason ? ', ' + esc(st.account.reason) : ''}). Checks will fail until the account is activated in Bright Data.`, 'bad') : ''}
    ${st.account && st.account.status && String(st.account.status).toLowerCase() === 'active' ? `<div style="font-size:11.5px;color:#1a7f37;margin-top:6px">Bright Data account active.</div>` : ''}
    ${st.configured === false ? seoNote(`<b>One step to switch this on:</b> create a free Bright Data account (brightdata.com, 5,000 answers a month free, no card), create an API key in its Account settings, and add it in Supabase → Edge Functions → Secrets as <code>BRIGHTDATA_API_KEY</code>. Then press "Run check now".`, 'warn') : ''}
    ${st.running ? seoNote(`<span class="spinner"></span> <b>Check running</b> since ${esc(new Date(st.running.started_at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }))}: <div style="margin-top:6px;display:grid;gap:3px">${st.running.jobs.map(j => { const mins = j.at ? Math.round((Date.now() - new Date(j.at)) / 60000) : 0;
        const state = j.status === 'done' ? `<span style="color:#1a7f37">✓ ${j.count} answers</span>${!j.count && j.note ? ` <span style="color:#B45309" title="${esc(j.note)}">(no answers returned)</span>` : ''}`
          : j.status === 'failed' ? `<span style="color:#c0392b">failed${j.error ? ' (' + esc(j.error.slice(0, 160)) + ')' : ''}</span>`
          : `asking ${j.inputs || ''} questions · Bright Data: <b>${esc(j.bd === 'ready' ? 'answers ready' : (j.bd || 'queued'))}</b>${j.progress && j.progress.records != null ? ` · ${j.progress.records} answers` : ''}${j.bd === 'ready' ? ` · ${j.saved != null ? `${j.saved} saved, reading the rest…` : 'saving them in One View…'}` : ''} · ${mins} min${j.checked ? ` · checked ${new Date(j.checked).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}` : ''}${j.lastError ? ` · <span style="color:#c0392b">${esc(j.lastError.slice(0, 140))}</span>` : ''}`;
        return `<div style="font-size:12.5px"><b style="color:${(AIV_ENG[j.engine] || [0, '#555'])[1]}">${esc((AIV_ENG[j.engine] || [j.engine])[0])}</b>: ${state}</div>`; }).join('')}</div>
      <div style="font-size:11.5px;color:var(--muted);margin-top:4px">Bright Data answers one question at a time per tool on the free plan, so a full check can take 30–90 minutes. This page checks every 30 seconds; you can close it and come back.</div>
      ${can && st.running.jobs.some(j => j.status === 'failed' || (j.status === 'done' && !j.count)) ? `<button class="btn btn-secondary btn-xs" style="margin-left:6px" onclick="aivRetry(${st.running.id})">Retry the failed AI tools</button>` : ''}`) : ''}</div>`;
  if (aivEditOpen || (!(aivRuns || []).length && can)) h += aivSettingsCard(s, can);
  if (!run) { body.innerHTML = h + (!(aivRuns || []).length ? `<div class="card card-pad"><div class="empty-state"><div class="empty-title">No checks yet</div><div class="empty-sub">${st.configured ? 'Press "Run check now". Results appear here in 5–30 minutes.' : 'Add the Bright Data key, then run the first check.'}</div></div></div>` : ''); return; }
  if (!sm) { body.innerHTML = h + `<div class="card card-pad">${run.status === 'failed' ? seoNote('This check failed: ' + esc(run.error || 'unknown error'), 'bad') : '<div class="loading-row"><span class="spinner"></span> Answers are still coming in…</div>'}
    ${can && run.status !== 'running' ? `<button class="btn btn-primary btn-xs" onclick="aivRetry(${run.id})">Retry the failed AI tools</button> ` : ''}${can ? `<button class="btn btn-secondary btn-xs" style="color:#c0392b" onclick="aivDelete(${run.id})">Delete this check</button>` : ''}</div>`; return; }
  const by = sm.byEngine || {}, engs = Object.keys(by).filter(e => by[e].answers || by[e].errors);
  const totM = engs.reduce((a, e) => a + by[e].mentioned, 0), totC = engs.reduce((a, e) => a + by[e].cited, 0), totErr = engs.reduce((a, e) => a + by[e].errors, 0);
  const topComp = (sm.competitors || []).find(c => c.n);
  const failedE = Object.entries(by).filter(([, b]) => !b.answers).map(([e]) => (AIV_ENG[e] || [e])[0]);
  if (failedE.length && run.status !== 'running') h += seoNote(`No answers from ${esc(failedE.join(', '))} in this check. ${can ? `<button class="btn btn-primary btn-xs" onclick="aivRetry(${run.id})">Retry the failed AI tools</button>` : ''}`, 'warn');
  h += `<div class="card card-pad" style="margin-bottom:14px">${seoH(`Results · check of ${esc(new Date(run.started_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }))}`, `${seoI(sm.total)} answers${totErr ? ` · ${totErr} could not be read` : ''}`)}
    ${seoGrid(seoTile('Answers checked', seoI(sm.total), '', `${(run.config && run.config.prompts || []).length} questions · ${(run.config && run.config.countries || []).length} countries`)
      + seoTile('Answers mentioning us', seoI(totM), '', sm.total ? seoP(totM / sm.total, 0) + ' of answers' : '')
      + seoTile('Answers citing our pages', seoI(totC), '', sm.total ? seoP(totC / sm.total, 0) + ' of answers' : '')
      + seoTile('Pages cited', seoI((sm.pages || []).length), '', 'page and country pairs')
      + (topComp ? seoTile('Competitor mentioned most', esc(topComp.name), '', `${topComp.n} answers`) : ''))}
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(380px,1fr));gap:18px;margin-top:16px">
      <div style="border:1px solid var(--border);border-radius:10px;padding:12px 14px"><div style="font-weight:700;margin-bottom:4px">Mentions by AI tool</div>
        ${aivBars(engs.map(e => ({ l: AIV_ENG[e][0], v: by[e].mentioned, c: AIV_ENG[e][1], t: `${by[e].mentioned} <span style="color:var(--muted);font-weight:400">/ ${by[e].answers}</span>` })))}
        <div style="font-size:11px;color:var(--muted)">answers that name us / answers checked</div></div>
      <div style="border:1px solid var(--border);border-radius:10px;padding:12px 14px"><div style="font-weight:700;margin-bottom:4px">Cited pages by AI tool</div>
        ${aivBars(engs.map(e => ({ l: AIV_ENG[e][0], v: by[e].cited, c: AIV_ENG[e][1], t: e === 'ai_overview' ? `${by[e].cited} <span style="color:var(--muted);font-weight:400">*</span>` : `${by[e].cited} <span style="color:var(--muted);font-weight:400">/ ${by[e].answers}</span>` })))}
        <div style="font-size:11px;color:var(--muted)">answers that link to ${esc(s.domain || 'our site')}${engs.includes('ai_overview') ? ' · * AI Overview links are not always returned; Search Console (AI search tab) shows the pages Google uses' : ''}</div></div></div></div>`;
  const sov = [{ name: (s.brand || 'QNu Labs').split(',')[0].trim(), n: sm.brandMentions || totM, us: 1 }].concat(sm.competitors || []).filter(c => c.n || c.us).sort((a, b) => b.n - a.n);
  h += `<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(420px,1fr));gap:14px;margin-bottom:14px">
    <div class="card card-pad">${seoH('Who AI tools mention', 'answers naming each company')}${aivBars(sov.slice(0, 14).map(c => ({ l: c.us ? `<b>${esc(c.name)}</b>` : esc(c.name), v: c.n, c: c.us ? '#FF4801' : '#9CA3AF' })))}</div>
    <div class="card card-pad">${seoH('Our pages cited, by country', 'number of answers citing each page')}${seoTable([{ t: 'Page' }, { t: 'Country' }, { t: 'Answers', a: 1 }, { t: 'AI tools' }],
      (sm.pages || []).map(p => [seoLink(p.url), esc(aivCC(p.country)), seoI(p.n), `<span style="font-size:11px">${p.engines.map(e => esc((AIV_ENG[e] || [e])[0])).join(', ')}</span>`]), { max: 380, w0: 280, empty: 'No answer linked to our pages in this check.' })}</div></div>`;
  const qs = (run.config && run.config.prompts) || Object.keys(sm.grid || {});
  h += `<div class="card card-pad" style="margin-bottom:14px">${seoH('Question by question', `mentioned in how many countries · 🔗 = our page cited`)}
    ${seoTable([{ t: 'Question' }].concat(engs.map(e => ({ t: AIV_ENG[e][0], a: 1 }))), qs.map(q => [esc(q)].concat(engs.map(e => { const g = ((sm.grid || {})[q] || {})[e]; if (!g || !g.n) return '<span style="color:var(--muted)">–</span>';
      return `<span style="font-weight:700;color:${g.m ? '#1a7f37' : '#9CA3AF'}">${g.m}/${g.n}</span>${g.c ? ' 🔗' : ''}`; }))), { w0: 380 })}</div>`;
  const f = (k, l) => `<button class="btn btn-xs ${aivAF === k ? 'btn-primary' : 'btn-secondary'}" onclick="aivAF='${k}';aivAnswers()">${l}</button>`;
  h += `<div class="card card-pad">${seoH('Answers', 'what each AI tool said')}<div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px">${f('mentioned', 'Mentioning us')}${f('cited', 'Citing our pages')}${f('not', 'Not mentioning us')}${f('error', 'Could not be read')}${f('all', 'All')}</div>
    <div id="aivAns"><div class="loading-row"><span class="spinner"></span> Loading answers…</div></div>
    ${can ? `<div style="text-align:right;margin-top:10px"><button class="btn btn-secondary btn-xs" style="color:#c0392b" onclick="aivDelete(${run.id})">Delete this check</button></div>` : ''}</div>`;
  body.innerHTML = h;
  aivAnswers();
}
async function aivAnswers() {
  const el = $('aivAns'); if (!el || !aivSel) return;
  if (aivRowsFor !== aivSel || !aivRows) {
    try { aivRows = await sbFetch(`ai_vis_results?run_id=eq.${aivSel}&select=id,engine,country,prompt,status,error,shown,mentioned,cited,cited_urls,competitors,excerpt,answer&order=prompt.asc,engine.asc&limit=2000`) || []; aivRowsFor = aivSel; }
    catch (e) { el.innerHTML = seoNote('Could not load answers: ' + esc(e.message), 'bad'); return; }
  }
  const rows = aivRows.filter(r => aivAF === 'all' ? true : aivAF === 'mentioned' ? r.mentioned : aivAF === 'cited' ? r.cited : aivAF === 'error' ? r.status === 'error' : (!r.mentioned && r.status !== 'error'));
  el.innerHTML = rows.length ? `<div style="max-height:620px;overflow:auto">${rows.slice(0, 400).map(r => `<details style="border:1px solid var(--border);border-radius:8px;margin-bottom:6px">
    <summary style="cursor:pointer;padding:8px 10px;display:flex;gap:10px;align-items:center;list-style:none;font-size:12.5px">
      <span style="font-weight:800;color:${(AIV_ENG[r.engine] || [0, '#555'])[1]};width:130px;flex:none">${esc((AIV_ENG[r.engine] || [r.engine])[0])}</span><span style="width:110px;flex:none;color:var(--muted)">${esc(aivCC(r.country))}</span>
      <span style="flex:1">${esc(r.prompt)}</span>${r.mentioned ? '<span style="color:#1a7f37;font-weight:700">mentioned</span>' : r.status === 'error' ? '<span style="color:#c0392b">not read</span>' : !r.shown ? '<span style="color:var(--muted)">no AI answer shown</span>' : '<span style="color:var(--muted)">not mentioned</span>'}${r.cited ? ' 🔗' : ''}</summary>
    <div style="padding:0 12px 12px;font-size:12.5px;line-height:1.55">${r.status === 'error' ? `<div style="color:#c0392b">${esc(r.error)}</div>` : ''}
      ${r.excerpt ? `<div style="background:#F0FDF4;border-left:3px solid #1a7f37;padding:6px 10px;margin-bottom:8px">${esc(r.excerpt)}</div>` : ''}
      ${(r.cited_urls || []).length ? `<div style="margin-bottom:6px"><b>Our pages cited:</b> ${r.cited_urls.map(u => seoLink(u)).join(', ')}</div>` : ''}
      ${(r.competitors || []).length ? `<div style="margin-bottom:6px"><b>Competitors named:</b> ${esc(r.competitors.join(', '))}</div>` : ''}
      ${r.answer ? `<div style="white-space:pre-wrap;color:#374151;max-height:260px;overflow:auto;border-top:1px solid var(--border);padding-top:6px">${esc(r.answer)}</div>` : ''}</div></details>`).join('')}</div>`
    : '<div style="color:var(--muted);font-size:12.5px">No answers in this group.</div>';
}

// ── Reports ──
async function seoLoadReports() {
  const body = $('seoBody'); if (!body) return;
  body.innerHTML = '<div class="card card-pad"><div class="loading-row"><span class="spinner"></span> Loading reports…</div></div>';
  try { seoReps = await sbFetch('seo_reports?select=id,title,period_from,period_to,created_by,created_by_email,updated_at&order=period_to.desc,updated_at.desc&limit=200') || []; }
  catch (e) { body.innerHTML = `<div class="card card-pad">${seoNote('Could not load reports: ' + esc(e.message), 'bad')}</div>`; return; }
  if (seoSub !== 'reports' || seoEd) return;
  body.innerHTML = `<div class="card card-pad">${seoH('Saved reports', 'Each report keeps the numbers from when it was built; open it to view the slides or save as PDF')}
    ${seoReps.length ? seoTable([{ t: 'Report' }, { t: 'Period' }, { t: 'Made by' }, { t: 'Last saved' }, { t: '' }], seoReps.map(r => [
      `<a href="#" onclick="seoOpenReport('${r.id}');return false" style="font-weight:700;color:#FF4801">${esc(r.title)}</a>`, `${seoDMY(r.period_from)} – ${seoDMY(r.period_to)}`, esc(r.created_by_email || ''), esc(new Date(r.updated_at).toLocaleString('en-IN')),
      `<div style="display:flex;gap:6px;justify-content:flex-end"><button class="btn btn-primary btn-xs" onclick="seoOpenReport('${r.id}')">Open</button><button class="btn btn-secondary btn-xs" onclick="seoEdit('${r.id}')">Edit</button>
       <button class="btn btn-secondary btn-xs" onclick="seoEdit('${r.id}',true)">Copy for a new month</button><button class="btn btn-secondary btn-xs" style="color:#c0392b" onclick="seoDelReport('${r.id}')">Delete</button></div>`]))
      : `<div class="empty-state"><div class="empty-title">No reports yet</div><div class="empty-sub">Press "Create report" to build one like the agency's monthly AEO / GEO / SEO report.</div></div>`}</div>`;
}
async function seoDelReport(id) {
  const r = (seoReps || []).find(x => x.id === id);
  const ok = typeof socAsk === 'function' ? await socAsk('Delete report', `Delete <b>${esc(r ? r.title : 'this report')}</b>? This cannot be undone.`, 'Delete', '#c0392b') : confirm('Delete this report?');
  if (!ok) return;
  try { await sbFetch('seo_reports?id=eq.' + id, { method: 'DELETE' }); toast('Report deleted', 'success'); seoLoadReports(); } catch (e) { toast('Could not delete: ' + e.message, 'error'); }
}
function seoMonthName(from, to) {
  const f = new Date(from + 'T00:00:00'), t = new Date(to + 'T00:00:00');
  const full = f.getDate() === 1 && new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate() === t.getDate() && f.getMonth() === t.getMonth() && f.getFullYear() === t.getFullYear();
  return full ? f.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }) : `${seoDMY(from)} – ${seoDMY(to)}`;
}
function seoBlank() {
  const now = new Date(), lm = _seoIso(new Date(now.getFullYear(), now.getMonth() - 1, 1)).slice(0, 7), m = seoMonth(lm);
  return { id: null, title: '', period_from: m.from, period_to: m.to, data: null, extras: {
    by: 'QNu Labs Marketing', company: 'QNu Labs', sections: SEO_SECTIONS.map(s => s[0]), highlights: '', screens: [], llm: SEO_LLM_TOOLS.map(t => ({ tool: t, mentions: '', cited: '' })),
    cited: '', work: [{ what: 'Keyword research', detail: '' }, { what: 'Content structure', detail: '' }, { what: 'Old blog optimisation', detail: '' }], next: '', useAudit: true, aivRun: 'latest' } };
}
async function seoEdit(id, copy) {
  seoSub = 'reports'; seoHead();
  const body = $('seoBody'); if (body) body.innerHTML = '<div class="card card-pad"><div class="loading-row"><span class="spinner"></span> Opening…</div></div>';
  let r = seoBlank();
  if (id) {
    try { const rows = await sbFetch('seo_reports?id=eq.' + id + '&select=*'); if (rows && rows[0]) r = rows[0]; } catch (e) { toast('Could not open: ' + e.message, 'error'); return; }
    r.extras = Object.assign(seoBlank().extras, r.extras || {});
    if (copy) {                                                    // same layout and lists, next month, fresh numbers and screenshots
      const t = new Date(r.period_to + 'T00:00:00'), m = seoMonth(_seoIso(new Date(t.getFullYear(), t.getMonth() + 1, 1)).slice(0, 7));
      r = { id: null, title: '', period_from: m.from, period_to: m.to, data: null, extras: Object.assign({}, r.extras, { highlights: '', screens: [], llm: r.extras.llm.map(x => ({ tool: x.tool, mentions: '', cited: '' })), cited: '', work: r.extras.work.map(w => ({ what: w.what, detail: '' })) }) };
    }
  }
  if (!aivRuns) aivRuns = await sbFetch('ai_vis_runs?select=id,started_at,finished_at,status,total,by_email,summary,error,config&order=started_at.desc&limit=24').catch(() => []) || [];
  await seoEdAudit();
  seoEd = r; seoRenderEditor();
  if (!r.data) seoEdNumbers();
}
function seoEdTitle() { return seoEd.title || `${seoEd.extras.company || 'QNu Labs'} AEO / GEO / SEO Report – ${seoMonthName(seoEd.period_from, seoEd.period_to)}`; }
function seoRenderEditor() {
  const body = $('seoBody'); if (!body || !seoEd) return;
  const r = seoEd, x = r.extras, d = r.data;
  const ym = r.period_from.slice(0, 7), mm = seoMonth(ym), isMonth = mm.from === r.period_from && mm.to === r.period_to;
  const inp = (id, v, ph, oninput, st) => `<input id="${id}" class="field-input" value="${esc(v)}" placeholder="${esc(ph || '')}" oninput="${oninput}" style="${st || ''}">`;
  const lab = (t) => `<div style="font-size:11.5px;font-weight:700;color:var(--muted);margin:0 0 4px">${t}</div>`;
  const card = (t, sub, inner) => `<div class="card card-pad" style="margin-bottom:14px">${seoH(t, sub)}${inner}</div>`;
  let h = `<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:12px"><button class="btn btn-secondary btn-sm" onclick="seoEd=null;seoLoadReports()">← All reports</button>
    <div style="display:flex;gap:8px"><button class="btn btn-secondary btn-sm" onclick="seoSaveReport(false)">Save</button><button class="btn btn-primary btn-sm" onclick="seoSaveReport(true)">Save &amp; open report</button></div></div>`;
  h += card(r.id ? 'Edit report' : 'New report', '', `<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:12px">
    <div style="grid-column:1/-1">${lab('Title')}${inp('seoEdT', r.title, seoEdTitle(), "seoEd.title=this.value")}</div>
    <div>${lab('Month')}<input type="month" class="field-input" value="${ym}" onchange="seoEdMonth(this.value)"></div>
    <div style="grid-column:span 2">${lab('Or exact dates')}<div style="display:flex;gap:6px;align-items:center;max-width:460px"><input type="date" id="seoEdF" class="field-input" value="${r.period_from}" style="padding:6px"><span style="color:var(--muted);font-size:12px">to</span><input type="date" id="seoEdTo" class="field-input" value="${r.period_to}" style="padding:6px"><button class="btn btn-secondary btn-xs" onclick="seoEdDates()">Use</button></div></div>
    <div>${lab('Prepared by')}${inp('seoEdBy', x.by, 'QNu Labs Marketing', "seoEd.extras.by=this.value")}</div>
    <div>${lab('Company')}${inp('seoEdCo', x.company, 'QNu Labs', "seoEd.extras.company=this.value")}</div></div>
    <div style="font-size:12px;color:var(--muted);margin-top:8px">${isMonth ? `Compares ${seoMonthName(r.period_from, r.period_to)} with the ${seoPeriods(r.period_from, r.period_to).days} days before it.` : `Compares ${seoDMY(r.period_from)} – ${seoDMY(r.period_to)} with the same number of days before.`}</div>`);
  const P = seoPeriods(r.period_from, r.period_to);
  h += card('Numbers', '', `<div id="seoEdNum" style="font-size:12.5px">${d ? `<span style="color:#1a7f37;font-weight:700">✓</span> Search Console and GA4 numbers for ${seoDMY(P.from)} – ${seoDMY(P.to)} (vs ${seoDMY(P.pfrom)} – ${seoDMY(P.pto)}), read ${esc(new Date(d.at).toLocaleString('en-IN'))}.
      ${d.ai && !d.ai.ok ? `<div style="color:#B45309">AI Overview / AI Mode numbers were not available: ${esc(d.ai.error || '')}</div>` : ''} <button class="btn btn-secondary btn-xs" onclick="seoEdNumbers(true)">Read again</button>` : '<span class="spinner"></span> Reading Search Console and GA4…'}</div>
    <label style="display:flex;gap:8px;align-items:center;margin-top:10px;font-size:12.5px"><input type="checkbox" ${x.useAudit ? 'checked' : ''} onchange="seoEd.extras.useAudit=this.checked"> Include the latest website check ${seoAud && seoAud.data ? `(${esc(new Date(seoAud.run_at).toLocaleDateString('en-IN'))}, score ${seoAud.score})` : r.data && r.data.audit ? '(saved with this report)' : '(run one under Website check first)'}</label>
    <div style="margin-top:10px;font-size:12.5px;display:flex;gap:8px;align-items:center;flex-wrap:wrap"><span>AI mentions check:</span><select class="field-input" style="width:auto;font-size:12px;padding:5px 8px" onchange="seoEd.extras.aivRun=this.value">
      ${(() => { const done = (aivRuns || []).filter(z => z.status === 'done'), dt = (z) => new Date(z.started_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
        return `<option value="latest" ${!x.aivRun || x.aivRun === 'latest' ? 'selected' : ''}>Latest finished check${done[0] ? ` (${dt(done[0])})` : ' (none yet)'}</option>${done.map(z => `<option value="${z.id}" ${String(x.aivRun) === String(z.id) ? 'selected' : ''}>Check of ${dt(z)}</option>`).join('')}<option value="none" ${x.aivRun === 'none' ? 'selected' : ''}>Don't include</option>`; })()}</select>
      <span style="color:var(--muted);font-size:11.5px">fills the "Mentions by AI tool", "Pages cited by country" and AI answer slides (typed numbers below win)</span></div>`);
  h += card('Slides to include', 'Untick what you do not need; empty manual sections are left out', `<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(270px,1fr));gap:4px 14px">${SEO_SECTIONS.map(([k, l]) =>
    `<label style="display:flex;gap:8px;align-items:center;font-size:12.5px;padding:3px 0"><input type="checkbox" ${x.sections.includes(k) ? 'checked' : ''} onchange="seoEdSec('${k}',this.checked)"> ${l}</label>`).join('')}</div>`);
  h += card('Highlights', 'One point per line; shown on the summary slide', `<textarea id="seoEdHi" class="field-input" rows="6" style="width:100%;font-size:13px;line-height:1.5" oninput="seoEd.extras.highlights=this.value" placeholder="Write the key points, or press 'Write from the numbers'">${esc(x.highlights)}</textarea>
    <button class="btn btn-secondary btn-xs" style="margin-top:6px" onclick="seoEdAutoHi()" ${d ? '' : 'disabled'}>Write from the numbers</button>`);
  h += card('Screenshots of AI mentions', 'e.g. ChatGPT, Gemini or AI Mode answers that mention QNu Labs, by country', `<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:10px">${x.screens.map((s, i) => `<div style="border:1px solid var(--border);border-radius:8px;overflow:hidden">
      <img src="${esc(s.url)}" style="width:100%;height:130px;object-fit:cover;display:block;background:#F3F4F6"><div style="padding:6px;display:flex;gap:6px"><input class="field-input" style="font-size:12px;padding:5px" value="${esc(s.caption || '')}" placeholder="Caption, e.g. ChatGPT – India" oninput="seoEd.extras.screens[${i}].caption=this.value">
      <button class="btn btn-secondary btn-xs" title="Remove" onclick="seoEd.extras.screens.splice(${i},1);seoRenderEditor()">✕</button></div></div>`).join('')}
      <label style="border:2px dashed var(--border2);border-radius:8px;min-height:160px;display:flex;align-items:center;justify-content:center;cursor:pointer;font-size:12.5px;color:var(--muted);text-align:center;padding:10px">
        <input type="file" accept="image/*" multiple style="display:none" onchange="seoEdUpload(this.files)"><span id="seoEdUp">+ Add screenshots<br><span style="font-size:11px">PNG or JPG, several at once</span></span></label></div>`);
  h += card('Mentions and cited pages by AI tool', 'Leave blank to use the AI mentions check, or type numbers from a tool such as Semrush', seoTable([{ t: 'AI tool' }, { t: 'Mentions', a: 1 }, { t: 'Cited pages', a: 1 }, { t: '' }],
    x.llm.map((l, i) => [`<input class="field-input" style="font-size:12.5px;padding:5px" value="${esc(l.tool)}" oninput="seoEd.extras.llm[${i}].tool=this.value">`, `<input class="field-input" type="number" min="0" style="font-size:12.5px;padding:5px;width:100px;text-align:right" value="${esc(l.mentions)}" oninput="seoEd.extras.llm[${i}].mentions=this.value">`,
      `<input class="field-input" type="number" min="0" style="font-size:12.5px;padding:5px;width:100px;text-align:right" value="${esc(l.cited)}" oninput="seoEd.extras.llm[${i}].cited=this.value">`, `<button class="btn btn-secondary btn-xs" onclick="seoEd.extras.llm.splice(${i},1);seoRenderEditor()">✕</button>`]))
    + `<button class="btn btn-secondary btn-xs" style="margin-top:6px" onclick="seoEd.extras.llm.push({tool:'',mentions:'',cited:''});seoRenderEditor()">+ Add tool</button>`);
  const citedN = seoCitedRows(x.cited).length;
  h += card('Pages cited in different countries', 'Leave blank to use the AI mentions check, or paste rows as "page link, country, number of prompts"',
    `<textarea class="field-input" rows="5" style="width:100%;font-family:monospace;font-size:12px" oninput="seoEd.extras.cited=this.value;$('seoEdCit').textContent=seoCitedRows(this.value).length+' rows'" placeholder="https://www.qnulabs.com/, United States, 12&#10;https://www.qnulabs.com/about-us, India, 10">${esc(x.cited)}</textarea><div id="seoEdCit" style="font-size:11.5px;color:var(--muted)">${citedN} rows</div>`);
  h += card('Work done this month', '', seoTable([{ t: 'Activity' }, { t: 'Details or count' }, { t: '' }], x.work.map((w, i) => [
      `<input class="field-input" style="font-size:12.5px;padding:5px" value="${esc(w.what)}" oninput="seoEd.extras.work[${i}].what=this.value">`, `<input class="field-input" style="font-size:12.5px;padding:5px" value="${esc(w.detail)}" placeholder="e.g. 15 pages, or what was done" oninput="seoEd.extras.work[${i}].detail=this.value">`,
      `<button class="btn btn-secondary btn-xs" onclick="seoEd.extras.work.splice(${i},1);seoRenderEditor()">✕</button>`]))
    + `<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px"><button class="btn btn-secondary btn-xs" onclick="seoEd.extras.work.push({what:'',detail:''});seoRenderEditor()">+ Add row</button>${SEO_WORK_CHIPS.filter(c => !x.work.some(w => w.what === c)).map(c => `<button class="btn btn-secondary btn-xs" style="opacity:.8" onclick="seoEd.extras.work.push({what:'${c}',detail:''});seoRenderEditor()">+ ${c}</button>`).join('')}</div>`);
  h += card('Next steps / requirements', 'One point per line', `<textarea id="seoEdNx" class="field-input" rows="5" style="width:100%;font-size:13px;line-height:1.5" oninput="seoEd.extras.next=this.value" placeholder="e.g. Access to Webflow for schema updates">${esc(x.next)}</textarea>
    <button class="btn btn-secondary btn-xs" style="margin-top:6px" onclick="seoEdAutoNext()">Add the top fixes from the website check</button>`);
  h += `<div style="display:flex;justify-content:flex-end;gap:8px;margin-bottom:20px"><button class="btn btn-secondary btn-sm" onclick="seoSaveReport(false)">Save</button><button class="btn btn-primary btn-sm" onclick="seoSaveReport(true)">Save &amp; open report</button></div>`;
  body.innerHTML = h;
}
function seoEdSec(k, on) { const s = seoEd.extras.sections.filter(x => x !== k); if (on) s.push(k); seoEd.extras.sections = SEO_SECTIONS.map(x => x[0]).filter(x => s.includes(x)); }
function seoEdMonth(ym) { if (!ym) return; const m = seoMonth(ym); seoEd.period_from = m.from; seoEd.period_to = m.to; seoEd.data = null; seoRenderEditor(); seoEdNumbers(); }
function seoEdDates() { const f = $('seoEdF').value, t = $('seoEdTo').value; if (!f || !t || f > t) { toast('Pick a start date before the end date', 'error'); return; } seoEd.period_from = f; seoEd.period_to = t; seoEd.data = null; seoRenderEditor(); seoEdNumbers(); }
async function seoEdNumbers(fresh) {
  const ed = seoEd; if (!ed) return;
  const el = $('seoEdNum'); if (el) el.innerHTML = '<span class="spinner"></span> Reading Search Console and GA4…';
  try {
    const d = await seoGet(ed.period_from, ed.period_to, fresh);
    if (seoEd !== ed) return;
    ed.data = Object.assign({}, d, { audit: ed.data && ed.data.audit });
    seoRenderEditor();
  } catch (e) { if (seoEd === ed && $('seoEdNum')) $('seoEdNum').innerHTML = `<span style="color:#c0392b">Could not read the numbers: ${esc(e.message)}</span> <button class="btn btn-secondary btn-xs" onclick="seoEdNumbers(true)">Try again</button>`; }
}
async function seoEdAudit() {
  if (seoAud === null) { try { const r = await sbFetch('seo_audits?order=run_at.desc&limit=1&select=id,run_at,score,data'); seoAud = r && r[0] ? r[0] : false; } catch (_) { seoAud = false; } }
  return seoAud && seoAud.data ? seoAud.data : null;
}
async function seoEdAutoHi() {
  if (!seoEd || !seoEd.data) return;
  const aud = seoEd.extras.useAudit ? (await seoEdAudit()) || seoEd.data.audit : null;
  const lines = seoInsights(seoEd.data, aud);
  seoEd.extras.highlights = lines.join('\n'); if ($('seoEdHi')) $('seoEdHi').value = seoEd.extras.highlights;
}
async function seoEdAutoNext() {
  const aud = await seoEdAudit();
  if (!aud) { toast('Run a website check first (Website check tab)', 'error'); return; }
  const add = (aud.issues || []).filter(i => i.sev !== 'low').slice(0, 6).map(i => `${i.title}${i.siteWide ? '' : ` (${i.count} page${i.count === 1 ? '' : 's'})`}: ${i.fix}`);
  seoEd.extras.next = [seoEd.extras.next.trim(), ...add].filter(Boolean).join('\n'); if ($('seoEdNx')) $('seoEdNx').value = seoEd.extras.next;
}
function seoCitedRows(t) {
  return String(t || '').split(/\r?\n/).map(l => l.trim()).filter(Boolean).map(l => {
    const p = l.includes('\t') ? l.split('\t') : l.split(/\s*[,;]\s*/);
    const url = (p.find(v => /^https?:\/\//i.test(v.trim())) || p[0] || '').trim(), n = p.map(v => v.trim()).reverse().find(v => /^\d+$/.test(v)) || '';
    const country = p.map(v => v.trim()).find(v => v && v !== url && v !== n) || '';
    return { url, country, n: n ? Number(n) : null };
  }).filter(r => r.url && !/^(url|page)$/i.test(r.url));
}
async function seoEdUpload(files) {
  const el = $('seoEdUp'); const list = [...(files || [])].filter(f => /^image\//.test(f.type));
  for (let i = 0; i < list.length; i++) {
    const f = list[i]; if (el) el.textContent = `Uploading ${i + 1} of ${list.length}…`;
    if (f.size > 12 * 1024 * 1024) { toast(f.name + ' is over 12 MB', 'error'); continue; }
    const ext = (f.name.split('.').pop() || 'png').toLowerCase().replace(/[^a-z0-9]/g, '') || 'png';
    const name = `${seoEd.period_to.slice(0, 7)}/${Date.now()}_${f.name.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40)}.${ext}`;
    try {
      const r = await fetch(`${SUPA_URL}/storage/v1/object/seo-reports/${name}`, { method: 'POST', headers: { apikey: SUPA_KEY, Authorization: 'Bearer ' + await getToken(), 'Content-Type': f.type || 'image/png' }, body: f });
      if (!r.ok) throw new Error(await r.text());
      seoEd.extras.screens.push({ url: `${SUPA_URL}/storage/v1/object/public/seo-reports/${name}`, caption: f.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ') });
    } catch (e) { toast('Upload failed: ' + e.message, 'error'); }
  }
  seoRenderEditor();
}
async function seoSaveReport(open) {
  const r = seoEd; if (!r) return;
  if (!r.data) { toast('Wait for the numbers to load first', 'error'); return; }
  const win = open ? window.open('', '_blank') : null;
  if (win) win.document.write('<p style="font-family:sans-serif;padding:30px">Building the report…</p>');
  try {
    const data = Object.assign({}, r.data);
    if (r.extras.useAudit) { const a = await seoEdAudit(); if (a) data.audit = a; } else delete data.audit;
    delete data.aiVis;
    if (r.extras.aivRun !== 'none') {
      if (!aivRuns) aivRuns = await sbFetch('ai_vis_runs?select=id,started_at,finished_at,status,total,by_email,summary,error,config&order=started_at.desc&limit=24').catch(() => []) || [];
      const run = !r.extras.aivRun || r.extras.aivRun === 'latest' ? aivRuns.find(z => z.status === 'done') : aivRuns.find(z => String(z.id) === String(r.extras.aivRun));
      if (run && run.summary) { const c = run.config || {}; data.aiVis = { id: run.id, started_at: run.started_at, config: { prompts: c.prompts, countries: c.countries, engines: c.engines, brand: c.brand, domain: c.domain }, summary: run.summary }; }
    }
    const row = { title: r.title || seoEdTitle(), period_from: r.period_from, period_to: r.period_to, data, extras: r.extras, updated_at: new Date().toISOString() };
    if (r.id) await sbFetch('seo_reports?id=eq.' + r.id, { method: 'PATCH', body: JSON.stringify(row) });
    else { row.created_by_email = (typeof SESSION !== 'undefined' && SESSION && SESSION.email) || ''; const res = await sbFetch('seo_reports', { method: 'POST', body: JSON.stringify(row) }); r.id = res && res[0] && res[0].id; }
    r.data = data; toast('Report saved', 'success');
    if (win) seoWriteDeck(win, Object.assign({}, row, { id: r.id }));
  } catch (e) { toast('Could not save: ' + e.message, 'error'); if (win) win.close(); }
}
async function seoOpenReport(id) {
  const win = window.open('', '_blank'); if (!win) { toast('Allow pop-ups for One View to open the report', 'error'); return; }
  win.document.write('<p style="font-family:sans-serif;padding:30px">Opening the report…</p>');
  try { const rows = await sbFetch('seo_reports?id=eq.' + id + '&select=*'); if (!rows || !rows[0]) throw new Error('Report not found'); seoWriteDeck(win, rows[0]); }
  catch (e) { win.document.body.innerHTML = '<p style="font-family:sans-serif;padding:30px;color:#c0392b">' + esc(e.message) + '</p>'; }
}
function seoWriteDeck(win, rep) { win.document.open(); win.document.write(seoDeck(rep)); win.document.close(); }

// ── The report deck (16:9 slides; Save as PDF prints one slide per page) ──
function seoDeck(rep) {
  const d = rep.data || {}, x = Object.assign(seoBlank().extras, rep.extras || {}), on = (k) => x.sections.includes(k);
  const P = d.period || seoPeriods(rep.period_from, rep.period_to), ai = d.ai || {}, at = d.aiTraffic || {}, s = d.search, aud = d.audit;
  const base = location.origin + location.pathname.replace(/[^/]*$/, ''), logo = base + 'logo-oneview.png', logoW = base + 'logo-email.png';
  const month = seoMonthName(rep.period_from, rep.period_to), prevTxt = `${seoDMY(P.pfrom)} – ${seoDMY(P.pto)}`, curTxt = `${seoDMY(P.from)} – ${seoDMY(P.to)}`;
  const slides = [];
  const add = (title, inner, opt = {}) => slides.push({ title, inner, ...opt });
  const bullets = (arr, big) => `<ul class="${big ? 'big' : ''}">${arr.filter(Boolean).map(t => `<li>${esc(t)}</li>`).join('')}</ul>`;
  const kpi = (l, v, dl, sub) => `<div class="kpi"><div class="kl">${l}</div><div class="kv">${v}</div><div class="kd">${dl || ''}</div>${sub ? `<div class="ks">${sub}</div>` : ''}</div>`;
  const tbl = (cols, rows) => `<table class="t"><thead><tr>${cols.map(c => `<th class="${c.a ? 'r' : ''}">${c.t}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map((v, i) => `<td class="${cols[i] && cols[i].a ? 'r' : ''}">${v}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  const dlt = (c, p, lb) => seoDelta(c, p, lb).replace(/font-size:\d+px;/, '');
  const chart = (o) => seoChart(Object.assign({ W: 1140, H: 300, fs: 14, sw: 2.6, noTips: true, ticks: 8 }, o));
  const wrap = (u) => esc(String(u).replace(/^https?:\/\/(www\.)?/, ''));
  if (on('cover')) slides.push({ cover: true, inner: `<img class="clogo" src="${logoW}"><div class="ctag">AEO · GEO · SEO</div><h1>${esc(rep.title || 'SEO & AI search report')}</h1>
    <div class="cmeta">${esc(month)}<br><span>${esc(curTxt)} compared with ${esc(prevTxt)}</span></div><div class="cby">Prepared by ${esc(x.by || 'QNu Labs Marketing')} for ${esc(x.company || 'QNu Labs')}</div>` });
  if (on('summary')) {
    const hi = String(x.highlights || '').split(/\r?\n/).map(t => t.replace(/^[-•*]\s*/, '').trim()).filter(Boolean);
    const k = [];
    if (ai.ok) k.push(kpi('AI Overview / AI Mode impressions', seoK(ai.cur.impressions), dlt(ai.cur.impressions, ai.prv.impressions), 'vs ' + seoK(ai.prv.impressions)));
    if (at.ok) k.push(kpi('Visits from AI assistants', seoI(at.cur.sessions), dlt(at.cur.sessions, at.prv.sessions), 'vs ' + seoI(at.prv.sessions)));
    if (s) k.push(kpi('Google search clicks', seoK(s.cur.clicks), dlt(s.cur.clicks, s.prv.clicks), 'vs ' + seoK(s.prv.clicks)));
    if (s) k.push(kpi('Google search impressions', seoK(s.cur.impressions), dlt(s.cur.impressions, s.prv.impressions), 'vs ' + seoK(s.prv.impressions)));
    if (d.aiVis && d.aiVis.summary && d.aiVis.summary.total) { const by = d.aiVis.summary.byEngine || {}, m = Object.values(by).reduce((a, b) => a + b.mentioned, 0); k.push(kpi('AI answers naming us', m + '<small>/' + d.aiVis.summary.total + '</small>', '', 'ChatGPT, AI Overview, AI Mode, Gemini')); }
    if (aud && aud.score != null) k.push(kpi('Website health score', aud.score + '<small>/100</small>', '', aud.pagesChecked + ' pages checked'));
    const hl = hi.length ? hi : seoInsights(d, aud);
    add('Highlights', `<div class="kpis">${k.slice(0, 6).join('')}</div><div class="${hl.join(' ').length > 900 || hl.length > 8 ? 'sm' : ''}">${bullets(hl)}</div>`, { sub: month });
  }
  if (ai.ok && on('ai_google')) {
    const v = seoPct(ai.cur.impressions, ai.prv.impressions);
    add(`${esc(x.company || 'QNu Labs')} AI Overview / AI Mode performance`, `<div class="row"><div class="box purple"><div class="bl">Total impressions</div><div class="bv">${seoK(ai.cur.impressions)}</div><div class="bs">${esc(curTxt)}</div>
      <div class="bv2">${seoK(ai.prv.impressions)}</div><div class="bs">${esc(prevTxt)}</div><div class="bl" style="margin-top:12px">Clicks</div><div class="bv3">${seoI(ai.cur.clicks)} <small>vs ${seoI(ai.prv.clicks)}</small></div></div>
      <div class="grow">${chart({ W: 900, H: 330, labels: ai.daily.map(z => z.d), series: [{ vals: ai.daily.map(z => z.impressions), color: '#6D28D9', name: curTxt }, { vals: ai.dailyPrev.map(z => z.impressions), color: '#A78BFA', dash: 1, name: prevTxt }] })}</div></div>
      ${v != null && v !== Infinity ? bullets([`Overall generative AI impressions have ${v >= 0 ? 'improved' : 'dropped'} ${Math.abs(v).toFixed(2)}% compared to the previous period.`], 1) : ''}`, { sub: `${month} vs previous period` });
  }
  if (ai.ok && on('ai_countries') && ai.countries.length) {
    const cs = ai.countries.slice(0, 20), half = Math.ceil(cs.length / 2);
    const col = (arr, o) => tbl([{ t: 'Country' }, { t: 'Impressions', a: 1 }, { t: 'Change', a: 1 }], arr.map((c, i) => [`<span class="rk">${o + i + 1}</span>${esc(seoCountry(c.key))}`, seoI(c.impressions), c.isNew ? '<b class="up">new</b>' : dlt(c.impressions, c.pimpressions)]));
    add('Top performing countries in AI Overview / AI mode', `<div class="row"><div class="grow">${col(cs.slice(0, half), 0)}</div><div class="grow">${col(cs.slice(half), half)}</div>
      <div style="width:300px">${bullets([`Pages and blogs were shown in Google's generative AI answers in ${seoI(ai.countries.length)}${ai.countries.length >= 40 ? '+' : ''} countries.`, `${seoCountry(cs[0].key)} had the most AI impressions.`, 'Based on Search Console data.'])}</div></div>`);
  }
  if (ai.ok && on('ai_pages') && ai.pages.length) {
    add(`${esc(x.company || 'QNu Labs')} top performing pages in AI search results`, tbl([{ t: 'Page' }, { t: esc(seoDM(P.from) + ' – ' + seoDM(P.to)), a: 1 }, { t: esc(seoDM(P.pfrom) + ' – ' + seoDM(P.pto)), a: 1 }, { t: 'Change', a: 1 }],
      ai.pages.slice(0, 10).map(p => [`<span class="url">${wrap(p.key)}</span>`, seoI(p.impressions), seoI(p.pimpressions), `<b class="${p.impressions >= p.pimpressions ? 'up' : 'down'}">${p.impressions - p.pimpressions > 0 ? '+' : ''}${seoI(p.impressions - p.pimpressions)}</b>`]))
      + bullets([`${esc(x.company || 'QNu Labs')} pages and blogs shown most in Google's generative AI answers (impressions).`]));
  }
  if (at.ok && on('ai_assistants')) {
    const tot = at.cur.sessions || 1;
    add(`${esc(x.company || 'QNu Labs')} performance in AI assistants (Analytics)`, tbl([{ t: 'AI tool' }, { t: 'Session source / medium' }, { t: 'Sessions', a: 1 }, { t: 'Engaged sessions', a: 1 }, { t: 'Engagement rate', a: 1 }, { t: 'Avg session duration', a: 1 }, { t: 'Previous', a: 1 }],
      [[`<b>Total</b>`, '', `<b>${seoI(at.cur.sessions)}</b>`, `<b>${seoI(at.cur.engaged)}</b>`, `<b>${seoP(at.cur.rate, 2)}</b>`, `<b>${seoDur(at.cur.duration)}</b>`, `<b>${seoI(at.prv.sessions)}</b>`]].concat(
      at.sources.slice(0, 8).map(r => [esc(r.tool), esc(r.source + ' / ' + r.medium), `${seoI(r.cur.sessions)} <small>(${seoP(r.cur.sessions / tot, 2)})</small>`, seoI(r.cur.engaged), seoP(r.cur.rate, 2), seoDur(r.cur.duration), seoI(r.prv.sessions)])))
      + bullets([`${esc(x.company || 'QNu Labs')} visits from AI platforms such as ChatGPT, Claude, Gemini and Perplexity.`, `Data source: Google Analytics, ${curTxt}.`]));
  }
  if (s && on('search')) {
    add(`${esc(x.company || 'QNu Labs')} overall clicks, impressions, CTR and position`, `<div class="kpis">${kpi('Total clicks', seoK(s.cur.clicks), dlt(s.cur.clicks, s.prv.clicks), 'vs ' + seoK(s.prv.clicks))}${kpi('Total impressions', seoK(s.cur.impressions), dlt(s.cur.impressions, s.prv.impressions), 'vs ' + seoK(s.prv.impressions))}
      ${kpi('Average CTR', seoP(s.cur.ctr), dlt(s.cur.ctr, s.prv.ctr), 'vs ' + seoP(s.prv.ctr))}${kpi('Average position', s.cur.position.toFixed(1), dlt(s.cur.position, s.prv.position, true), 'vs ' + s.prv.position.toFixed(1) + ' · lower is better')}</div>
      ${chart({ H: 260, labels: s.daily.map(z => z.d), series: [{ vals: s.daily.map(z => z.clicks), color: '#2563EB', name: 'Clicks' }, { vals: s.daily.map(z => z.impressions), color: '#6D28D9', name: 'Impressions', axis: 'r' }] })}
      <div class="note">Overall clicks and impressions for ${esc(curTxt)} (Google Search Console).</div>`);
  }
  if (s && on('queries')) {
    const up = seoQueryRows(s, 'up').slice(0, 5), down = seoQueryRows(s, 'down').slice(0, 3), bk = s.buckets;
    add('Keywords', `<div class="row"><div class="grow">${tbl([{ t: 'Top search terms' }, { t: 'Clicks', a: 1 }, { t: 'Impressions', a: 1 }, { t: 'Position', a: 1 }], s.queries.slice(0, 10).map(q => [esc(q.key), seoI(q.clicks), seoI(q.impressions), q.position.toFixed(1)]))}</div>
      <div style="width:470px"><div class="mini">${[['Top 3', 'top3'], ['4–10', 'top10'], ['11–20', 'top20'], ['21+', 'beyond']].map(([l, k]) => `<div><span>${l}</span><b>${seoI(bk.cur[k])}</b>${dlt(bk.cur[k], bk.prv[k], k === 'beyond')}</div>`).join('')}</div>
      ${up.length ? `<div class="sh">Most improved</div>${tbl([{ t: 'Search term' }, { t: 'Position', a: 1 }, { t: 'Was', a: 1 }], up.map(q => [esc(q.key), `<b class="up">${q.position.toFixed(1)}</b>`, q.pposition.toFixed(1)]))}` : ''}
      ${down.length ? `<div class="sh">Slipped</div>${tbl([{ t: 'Search term' }, { t: 'Position', a: 1 }, { t: 'Was', a: 1 }], down.map(q => [esc(q.key), `<b class="down">${q.position.toFixed(1)}</b>`, q.pposition.toFixed(1)]))}` : ''}</div></div>`, { sub: 'Google Search Console' });
  }
  if (s && on('pages')) {
    add('Top pages in Google search', tbl([{ t: 'Page' }, { t: 'Clicks', a: 1 }, { t: 'Change', a: 1 }, { t: 'Impressions', a: 1 }, { t: 'CTR', a: 1 }, { t: 'Position', a: 1 }],
      s.pages.slice(0, 10).map(p => [`<span class="url">${wrap(p.key)}</span>`, seoI(p.clicks), p.isNew ? '<b class="up">new</b>' : seoDiff(p.clicks, p.pclicks), seoI(p.impressions), seoP(p.ctr), p.position.toFixed(1)])));
  }
  if (aud && on('health')) {
    const cats = Object.values(aud.cats || {});
    add('Website health', `<div class="row"><div style="text-align:center;width:250px">${seoRing(aud.score, 210, 56)}<div class="sh" style="margin-top:6px">Health score</div><div class="note">${aud.pagesChecked} key pages checked on ${esc(new Date(aud.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }))}</div></div>
      <div style="width:400px">${cats.map(c => `<div class="cb"><span>${esc(c.label)}</span><div><i style="width:${c.score || 0}%;background:${seoScoreColor(c.score)}"></i></div><b style="color:${seoScoreColor(c.score)}">${c.score == null ? 'n/a' : c.score}</b></div>`).join('')}</div>
      <div class="grow"><div class="sh">Top fixes</div>${(aud.issues || []).slice(0, 7).map(i => { const [l, c] = SEO_SEV[i.sev]; return `<div class="fix"><span style="color:${c}">${l}</span><div><b>${esc(i.title)}</b>${i.siteWide ? '' : ` · ${i.count} page${i.count === 1 ? '' : 's'}`}</div></div>`; }).join('') || '<div>No issues found.</div>'}</div></div>`);
  }
  if (aud && on('crawlers')) {
    const sp = aud.speed || {};
    add('AI crawler access and speed', `<div class="row"><div class="grow">${tbl([{ t: 'Crawler' }, { t: 'Used for' }, { t: 'Access', a: 1 }], (aud.bots || []).map(b => [`<b>${esc(b.name)}</b>`, esc(b.what), b.allowed ? '<b class="up">Allowed</b>' : '<b class="down">Blocked</b>']))}</div>
      <div style="width:360px">${sp.ok ? `<div style="text-align:center">${seoRing(sp.score, 170, 46)}<div class="sh">Mobile speed (home page)</div></div><div class="note">LCP ${sp.lcp != null ? sp.lcp.toFixed(1) + ' s' : '–'} · CLS ${sp.cls != null ? sp.cls.toFixed(2) : '–'} · TBT ${sp.tbt != null ? Math.round(sp.tbt) + ' ms' : '–'}</div>` : '<div class="note">Speed was not measured in this check.</div>'}
      ${bullets([`robots.txt ${aud.robots && aud.robots.found ? 'found' : 'missing'}; sitemap with ${seoI(aud.sitemap && aud.sitemap.count)} pages.`, `llms.txt ${aud.llms && aud.llms.found ? 'present' : 'not present'} (optional).`])}</div></div>`);
  }
  if (on('screens') && x.screens.length) {
    for (let i = 0; i < x.screens.length; i += 2) {
      const pair = x.screens.slice(i, i + 2);
      add('Sample screenshots of AI mentions', `<div class="shots ${pair.length === 1 ? 'one' : ''}">${pair.map(sc => `<figure><img src="${esc(sc.url)}"><figcaption>${esc(sc.caption || '')}</figcaption></figure>`).join('')}</div>`, { sub: x.screens.length > 2 ? `${i / 2 + 1} of ${Math.ceil(x.screens.length / 2)}` : '' });
    }
  }
  const av = d.aiVis, avS = av && av.summary, avWhen = av ? new Date(av.started_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
  const avNote = av ? `From ${seoI(avS.total)} answers to ${(av.config.prompts || []).length} buyer questions in ${(av.config.countries || []).map(aivCC).join(', ')}, checked on ${avWhen}.` : '';
  let llm = (x.llm || []).filter(l => l.tool && (l.mentions !== '' || l.cited !== '')), llmAuto = false;
  if (!llm.length && avS) { llm = Object.entries(avS.byEngine || {}).filter(([, b]) => b.answers).map(([e, b]) => ({ tool: (AIV_ENG[e] || [e])[0], mentions: b.mentioned, cited: b.cited, of: b.answers })); llmAuto = true; }
  if (on('llm') && llm.length) {
    const block = (key, t) => { const tot = llm.reduce((a, l) => a + (Number(l[key]) || 0), 0) || 1, mx = Math.max(1, ...llm.map(l => Number(l[key]) || 0));
      return `<div class="grow panel"><div class="sh">${t}</div>${llm.map(l => `<div class="hbar"><span>${esc(l.tool)}</span><div><i style="width:${(Number(l[key]) || 0) / mx * 100}%"></i></div><em>${seoP((Number(l[key]) || 0) / tot)}</em><b>${seoI(Number(l[key]) || 0)}</b></div>`).join('')}</div>`; };
    add('Mentions and cited pages in AI tools', `<div class="row">${block('mentions', 'Mentions')}${block('cited', 'Cited pages')}</div>${bullets([`Mentions and cited pages in AI tools such as ${llm.slice(0, 4).map(l => l.tool).join(', ')}.`, llmAuto ? avNote + ' Percentages are each tool\'s share of all mentions / citations.' : ''])}`);
  }
  let cited = seoCitedRows(x.cited), citedAuto = false;
  if (!cited.length && avS && (avS.pages || []).length) { cited = avS.pages.map(p => ({ url: p.url, country: aivCC(p.country), n: p.n })); citedAuto = true; }
  if (on('cited') && cited.length) {
    for (let i = 0; i < cited.length; i += 10) add(`${esc(x.company || 'QNu Labs')} pages cited in various countries`, tbl([{ t: 'Page' }, { t: 'Country' }, { t: citedAuto ? 'AI answers citing it' : 'Number of prompts', a: 1 }],
      cited.slice(i, i + 10).map(c => [`<span class="url">${wrap(c.url)}</span>`, esc(c.country), c.n == null ? '' : seoI(c.n)])), { sub: cited.length > 10 ? `${i / 10 + 1} of ${Math.ceil(cited.length / 10)}` : '' });
  }
  if (avS && on('aivis')) {
    const engs = Object.keys(avS.byEngine || {}).filter(e => (avS.byEngine[e] || {}).answers), qs = (av.config.prompts || Object.keys(avS.grid || {}));
    for (let i = 0; i < qs.length; i += 12) add('AI mentions, question by question', tbl([{ t: 'Question buyers ask' }].concat(engs.map(e => ({ t: (AIV_ENG[e] || [e])[0], a: 1 }))),
      qs.slice(i, i + 12).map(q => [esc(q)].concat(engs.map(e => { const g = ((avS.grid || {})[q] || {})[e]; return !g || !g.n ? '–' : `<b class="${g.m ? 'up' : ''}" style="${g.m ? '' : 'color:#9CA3AF'}">${g.m}/${g.n}</b>${g.c ? ' 🔗' : ''}`; }))))
      + `<div class="note">Countries where the answer named ${esc(x.company || 'QNu Labs')}, out of countries checked (${(av.config.countries || []).map(aivCC).join(', ')}). 🔗 = an answer linked to our pages. Checked on ${avWhen}.</div>`, { sub: qs.length > 12 ? `${i / 12 + 1} of ${Math.ceil(qs.length / 12)}` : "" });
    const comp = [{ name: x.company || 'QNu Labs', n: avS.brandMentions, us: 1 }].concat(avS.competitors || []).filter(c => c.n || c.us).sort((a, b) => b.n - a.n).slice(0, 10), mx = Math.max(1, ...comp.map(c => c.n));
    if (comp.length > 1) add('Who AI tools mention for our market', `<div class="panel" style="max-width:900px">${comp.map(c => `<div class="hbar"><span style="${c.us ? 'font-weight:800;color:#FF4801' : ''}">${esc(c.name)}</span><div><i style="width:${c.n / mx * 100}%;background:${c.us ? '#FF4801' : '#9CA3AF'}"></i></div><em></em><b style="color:#14161A">${seoI(c.n)}</b></div>`).join('')}</div>
      ${bullets([`Number of AI answers (out of ${seoI(avS.total)}) that name each company.`])}`);
  }
  if (avS && on('aisamples') && (avS.samples || []).length) {
    const sm = avS.samples.slice(0, 8);
    for (let i = 0; i < sm.length; i += 4) add(`What AI tools say about ${esc(x.company || 'QNu Labs')}`, `<div class="smp">${sm.slice(i, i + 4).map(z => `<div class="sc"><div class="tg" style="color:${(AIV_ENG[z.engine] || [0, '#555'])[1]}">${esc((AIV_ENG[z.engine] || [z.engine])[0])} · ${esc(aivCC(z.country))}</div>
      <div class="q">“${esc(z.prompt)}”</div><div class="ex">${esc(String(z.excerpt).slice(0, 330))}${String(z.excerpt).length > 330 ? '…' : ''}</div>${z.cited ? `<div class="ct">🔗 cites ${wrap(z.url)}</div>` : ''}</div>`).join('')}</div>`, { sub: sm.length > 4 ? `${i / 4 + 1} of ${Math.ceil(sm.length / 4)}` : avWhen });
  }
  const work = (x.work || []).filter(w => w.what && w.what.trim());
  if (on('work') && work.length) add('Work done', `<div class="work">${work.map((w, i) => `<div class="wk"><span>${i + 1}</span><div><b>${esc(w.what)}</b>${w.detail ? `<div>${esc(w.detail)}</div>` : ''}</div></div>`).join('')}</div>`, { sub: month });
  const nx = String(x.next || '').split(/\r?\n/).map(t => t.replace(/^[-•*]\s*/, '').trim()).filter(Boolean);
  if (on('next') && nx.length) add('Next steps and requirements', `<div class="${nx.join(' ').length > 1100 || nx.length > 10 ? 'sm' : ''}">${bullets(nx, nx.length <= 5 && nx.join(' ').length < 320)}</div>`);
  if (on('thanks')) slides.push({ cover: true, inner: `<img class="clogo" src="${logoW}"><h1 style="margin-top:150px">Thank you</h1><div class="cby">${esc(x.by || '')}</div>` });
  let pg = 0;
  const html = slides.map(sl => sl.cover ? `<section class="slide dark">${sl.inner}<div class="foot"></div></section>`
    : `<section class="slide"><h2>${sl.title}${sl.sub ? ` <small>${esc(sl.sub)}</small>` : ''}</h2><div class="body">${sl.inner}</div><div class="pg">${++pg}</div><img class="logo" src="${logo}"><div class="foot"></div></section>`).join('');
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(rep.title || 'SEO report')}</title>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap" rel="stylesheet">
<style>
@page{size:13.333in 7.5in;margin:0}
*{box-sizing:border-box}body{margin:0;background:#E7E9ED;font-family:Inter,'Segoe UI',Arial,sans-serif;color:#14161A;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.tb{position:sticky;top:0;z-index:9;background:#14161A;color:#fff;display:flex;gap:12px;align-items:center;padding:10px 18px;font-size:13px}
.tb b{flex:1;font-weight:600}.tb button{background:#FF4801;color:#fff;border:0;border-radius:8px;padding:8px 14px;font-weight:700;cursor:pointer;font-size:13px}.tb button.g{background:#2b2f36}
.deck{display:flex;flex-direction:column;align-items:center;gap:22px;padding:22px 0;zoom:var(--z,1)}
.slide{width:1280px;height:720px;background:#fff;position:relative;overflow:hidden;box-shadow:0 6px 22px rgba(0,0,0,.13);padding:50px 66px 74px;break-after:page;page-break-after:always;display:flex;flex-direction:column}
.slide h2{font-size:32px;line-height:1.15;margin:0 0 22px;font-weight:800;color:#14161A}.slide h2::before{content:'';display:block;width:56px;height:5px;background:#FF4801;border-radius:3px;margin-bottom:14px}.slide h2 small{font-size:17px;color:#FF4801;font-weight:700;margin-left:6px}
.body{flex:1;min-height:0;display:flex;flex-direction:column;gap:16px}
.foot{position:absolute;left:0;right:0;bottom:0;height:12px;background:linear-gradient(90deg,#FF4801 0%,#C2410C 35%,#14161A 100%)}
.logo{position:absolute;right:58px;bottom:28px;height:26px}.pg{position:absolute;left:66px;bottom:30px;font-size:12px;color:#8a8f98}
.dark{background:#0E1013;color:#fff;padding:70px 90px}.dark .clogo{height:44px}.dark h1{font-size:54px;line-height:1.1;margin:70px 0 18px;max-width:1000px;font-weight:800}
.ctag{margin-top:60px;color:#FF4801;font-weight:800;letter-spacing:3px;font-size:15px}.cmeta{font-size:26px;font-weight:700}.cmeta span{font-size:16px;font-weight:500;color:#A9AEB8}.cby{position:absolute;left:90px;bottom:60px;font-size:15px;color:#A9AEB8}
ul{margin:0;padding-left:24px;font-size:19px;line-height:1.55}ul li{margin:4px 0}ul.big{font-size:22px;font-weight:700}
.kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:12px}.kpi{border:1px solid #E3E5EA;border-radius:12px;padding:14px 16px;background:#FAFAFB}
.kl{font-size:13px;color:#6B7079;font-weight:600}.kv{font-size:34px;font-weight:800;margin-top:2px}.kv small{font-size:16px;color:#6B7079}.kd{font-size:14px;min-height:18px}.ks{font-size:12px;color:#8a8f98}
.row{display:flex;gap:26px;align-items:flex-start}.grow{flex:1;min-width:0}
.box.purple{background:#6D28D9;color:#fff;border-radius:6px;padding:18px 20px;width:220px;flex:none}.bl{font-size:13px;opacity:.9}.bv{font-size:34px;font-weight:800;margin-top:6px}.bv2{font-size:26px;font-weight:800;margin-top:8px;opacity:.85}.bv3{font-size:22px;font-weight:800}.bv3 small{font-size:13px;opacity:.8}.bs{font-size:11.5px;opacity:.85}
table.t{width:100%;border-collapse:collapse;font-size:15px;border:1.5px solid #3B3F5C}table.t th{background:#F4F5F7;text-align:left;font-weight:600;color:#5B606A;font-size:13px;padding:9px 12px;border-bottom:1px solid #D9DCE2}
table.t td{padding:8px 12px;border-bottom:1px solid #ECEEF1;vertical-align:middle}table.t .r{text-align:right;white-space:nowrap}table.t small{color:#8a8f98}
.url{font-size:13.5px;word-break:break-all}.rk{display:inline-block;width:26px;color:#8a8f98;font-size:13px}.up{color:#1a7f37}.down{color:#c0392b}
.note{font-size:14px;color:#5B606A}.sh{font-size:15px;font-weight:800;margin:4px 0 8px}
.mini{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-bottom:12px}.mini div{border:1px solid #E3E5EA;border-radius:8px;padding:8px 10px;font-size:12px}.mini span{display:block;color:#6B7079;font-weight:600}.mini b{font-size:22px;display:block}
.cb{display:grid;grid-template-columns:170px 1fr 44px;gap:12px;align-items:center;font-size:15px;margin:9px 0}
.cb div{height:10px;background:#ECEEF1;border-radius:6px;overflow:hidden}.cb i{display:block;height:100%}.cb b{text-align:right}
.fix{display:flex;gap:12px;padding:8px 0;border-bottom:1px solid #ECEEF1;font-size:15px}.fix span{font-weight:800;width:62px;flex:none;font-size:13px;padding-top:2px}
.shots{display:grid;grid-template-columns:1fr 1fr;gap:22px;flex:1;min-height:0}.shots.one{grid-template-columns:1fr}.shots figure{margin:0;display:flex;flex-direction:column;min-height:0;border:1.5px solid #3B3F5C;border-radius:6px;overflow:hidden}
.shots img{flex:1;min-height:0;width:100%;object-fit:contain;background:#F7F8FA}.shots figcaption{font-size:15px;font-weight:700;padding:8px 12px;background:#fff;border-top:1px solid #E3E5EA}
.panel{border:1.5px solid #3B3F5C;border-radius:6px;padding:16px 20px}.hbar{display:grid;grid-template-columns:170px 1fr 64px 44px;gap:10px;align-items:center;font-size:15px;margin:10px 0}.hbar div{height:14px;background:#EEF0F3;border-radius:3px;overflow:hidden}.hbar i{display:block;height:100%;background:#6366F1}.hbar em{font-style:normal;color:#6B7079;font-size:13px;text-align:right}.hbar b{color:#2563EB;text-align:right}
.sm ul{font-size:15.5px;line-height:1.45}.smp{display:grid;grid-template-columns:1fr 1fr;gap:16px}.sc{border:1.5px solid #3B3F5C;border-radius:8px;padding:14px 18px;font-size:14px;line-height:1.45}.sc .tg{font-size:12.5px;font-weight:800;text-transform:uppercase;letter-spacing:.4px}.sc .q{font-weight:700;margin:4px 0 6px;font-size:15px}.sc .ex{color:#374151}.sc .ct{font-size:12.5px;color:#1a7f37;margin-top:6px;word-break:break-all}
.work{display:grid;grid-template-columns:1fr 1fr;gap:26px 40px;margin-top:10px}.wk{display:flex;gap:16px;align-items:flex-start;font-size:22px}.wk span{background:#FF4801;color:#fff;border-radius:50%;width:38px;height:38px;display:flex;align-items:center;justify-content:center;font-weight:800;flex:none}.wk div div{font-size:17px;color:#5B606A;margin-top:4px}
@media print{body{background:#fff}.tb{display:none}.deck{padding:0;gap:0;zoom:1!important}.slide{box-shadow:none}}
</style></head><body><div class="tb"><b>${esc(rep.title || 'SEO report')} · ${slides.length} slides</b><button onclick="print()">Save as PDF / Print</button><button class="g" onclick="close()">Close</button></div>
<div class="deck" id="deck">${html}</div>
<script>function fit(){document.documentElement.style.setProperty('--z',Math.min(1,(innerWidth-40)/1280));}addEventListener('resize',fit);fit();</script></body></html>`;
}
