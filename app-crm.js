/* ═══════════════════════════════════════════════════
   CRM DASHBOARD MODULE
   - Leads from Zoho CRM (required fields + filters)
   - Deals from Zoho CRM (required fields + filters)
   - Business Card Scanner
   - Whitepaper Download Analytics
═══════════════════════════════════════════════════ */

const ZOHO_CRM_EDGE = SUPA_URL + '/functions/v1/zoho-crm';

let crmLeads = [], crmDeals = [], crmConvLeads = [], crmTab = 'leads';

// ── Required fields ───────────────────────────────────────────────
const LEADS_FIELDS = [
  { key: 'Full_Name',                    label: 'Full Name' },
  { key: 'Company',                      label: 'Company' },
  { key: 'Phone',                        label: 'Phone' },
  { key: 'Phone_2',                      label: 'Phone 2' },
  { key: 'Email',                        label: 'Email' },
  { key: 'Lead_Source',                  label: 'Lead Source', dd: 1 },
  { key: 'SP_Source',                    label: 'SP Source', dd: 1 },
  { key: 'Customer_Segment',             label: 'Customer Segment', dd: 1 },
  { key: 'Owner',                        label: 'Lead Owner', render: v => v?.name||'-', dd: 1 },
  { key: 'Created_By',                   label: 'Lead Generator', render: v => (v && typeof v === 'object' ? v.name : v) || '-', dd: 1, gen: 1 },   // key is switched to the Zoho "Lead Generator" field once found (crmFixGenField)
  { key: 'Average_Time_Spent_Minutes',   label: 'Avg Time Spent (min)' },
  { key: 'Description',                  label: 'Description' },
  { key: 'Message',                      label: 'Message' },
  { key: 'Created_Time',                 label: 'Created Time', render: v => formatDateTime(v) },
];

const DEALS_FIELDS = [
  { key: 'Deal_Name',                    label: 'Deal Name' },
  { key: 'Account_Name',                 label: 'Account', render: v => v?.name||'-' },
  { key: 'Stage',                        label: 'Stage' },
  { key: 'Owner',                        label: 'Deal Owner', render: v => v?.name||'-' },
  { key: 'Product_Family',               label: 'Product Family' },
  { key: 'Product_Category',             label: 'Product Category' },
  { key: 'Product_Specification',        label: 'Product Specification' },
  { key: 'Amount_In_Crores',             label: 'Amount In Crores' },
  { key: 'Amount',                       label: 'Amount' },
  { key: 'Customer_Segment',             label: 'Customer Segment', dd: 1 },
  { key: 'Confidence',                   label: 'Confidence', dd: 1 },
  { key: 'Quarter',                      label: 'Quarter', dd: 1 },
  { key: 'Probability',                  label: 'Probability (%)', dd: 1 },
  { key: 'Level_of_Stage',               label: 'Level of Stage', dd: 1 },
  { key: 'Lead_Conversion_Time',         label: 'Lead Conversion Time', dd: 1 },
  { key: 'Lead_Source',                  label: 'Lead Source', dd: 1 },
  { key: 'Targeted_Booking_PO_Date',     label: 'Targeted Booking (PO) Date', render: v => v ? formatDate(v) : '-', dd: 'month' },
  { key: 'Targeted_Revenue_Date',        label: 'Targeted Revenue Date', render: v => v ? formatDate(v) : '-' },
  { key: 'Closing_Date',                 label: 'Closing Date', render: v => v ? formatDate(v) : '-' },
  { key: 'Modified_Time',                label: 'Modified Time', render: v => formatDateTime(v) },
  { key: 'Created_Time',                 label: 'Created Time', render: v => formatDateTime(v) },
];

// ── Table engine (leads / deals / converted) ──────────────────────
// All data is loaded once (every page from Zoho), then searched, filtered and
// paged here in the browser, so search covers the WHOLE list. The toolbar and
// column-filter inputs are built once; only the rows are redrawn, so typing
// never loses focus.
const CRM_CONV_FIELDS = [
  { key: 'Lead_Name',            label: 'Lead / Contact' },
  { key: 'Company',              label: 'Company' },
  { key: 'SP_Source',            label: 'SP Source', dd: 1 },
  { key: 'Email',                label: 'Email' },
  { key: 'Lead_Owner',           label: 'Lead Owner', dd: 1 },
  { key: 'Lead_Created',         label: 'Lead Created', render: v => v ? formatDateTime(v) : '-' },
  { key: 'Converted_On',         label: 'Moved to Deal On', render: v => v ? formatDateTime(v) : '-' },
  { key: 'Deal_Name',            label: 'Deal' },
  { key: 'Stage',                label: 'Stage' },
  { key: 'Amount_In_Crores',     label: 'Amount (Cr)' },
  { key: 'Same_Account',         label: 'Same account', dd: 1 },
  { key: 'Segment',              label: 'Segment', dd: 1, edit: 'seg' },
  { key: 'Approx_Value',         label: 'Approx value', edit: 'val', render: v => (v === '' || v == null || !Number(v)) ? '-' : crmFmtLakh(v) },
  { key: 'Deal_Owner',           label: 'Deal Owner' },
  { key: 'Lead_Conversion_Time', label: 'Lead Conversion Time', dd: 1 },
];
const CRM_T = {
  leads: { wrap: 'crmLeadsTable', fields: LEADS_FIELDS, noun: 'leads', title: 'Leads', detail: 'crmShowLeadDetail',
           dfs: [['Created_Time', 'Created date']], df: 'Created_Time', export: 'crmExportLeadsExcel', hasSp: true },
  deals: { wrap: 'crmDealsTable', fields: DEALS_FIELDS, noun: 'deals', title: 'Deals', detail: 'crmShowDealDetail',
           dfs: [['Created_Time', 'Created date'], ['Closing_Date', 'Closing date'], ['Modified_Time', 'Modified date'], ['Targeted_Booking_PO_Date', 'Booking (PO) date']], df: 'Created_Time', export: 'crmExportDealsExcel' },
  conv:  { wrap: 'crmConvTable', fields: CRM_CONV_FIELDS, noun: 'converted leads', title: 'Converted', detail: 'crmShowConvDetail',
           dfs: [['Converted_On', 'Moved-to-deal date'], ['Lead_Created', 'Lead created date']], df: 'Converted_On', export: 'crmExportConvExcel', hasSp: true },
};
Object.values(CRM_T).forEach(t => Object.assign(t, { sp: '', rows: [], q: '', cols: {}, from: '', to: '', page: 1, per: 50, loaded: false, loading: false, filtered: [] }));

CRM_T.conv.cols.SP_Source = '__blank__';   // Converted tab starts on leads whose SP Source is blank (shown in the SP Source column filter)
function crmSpOf(r) {
  let v = r.SP_Source;
  if (v && typeof v === 'object') v = v.name || v.value || '';
  return v == null ? '' : String(v).trim();
}
function crmDateKey(v) {
  if (!v) return '';
  const d = new Date(v); if (isNaN(d)) return '';
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
function crmCell(r, f) {
  let v = r[f.key];
  if (f.render) return String(f.render(v) ?? '');
  if (v && typeof v === 'object') v = v.name || '';
  return v == null ? '' : String(v);
}
function crmRowText(r, t) { return r.__q || (r.__q = t.fields.map(f => crmCell(r, f)).join(' ').toLowerCase()); }

function crmRowsFiltered(k, skipTile) {
  const t = CRM_T[k], q = t.q.trim().toLowerCase();
  const fmap = {}; t.fields.forEach(f => fmap[f.key] = f);
  const cols = Object.entries(t.cols).filter(([, v]) => v && v.trim()).map(([a, b]) => [a, b.trim().toLowerCase()]);
  return t.rows.filter(r => {
    if (t.hasSp && t.sp !== '') {
      if (r._noLead) return false;                       // deal with no lead record: SP Source unknown
      const sv = crmSpOf(r);
      if (t.sp === '__blank__' ? sv !== '' : sv !== t.sp) return false;
    }
    if (!skipTile && t.tile && !t.tile.includes(r._seg)) return false;   // clicked a pipeline tile
    if (q && !crmRowText(r, t).includes(q)) return false;
    if (t.from || t.to) {
      const d = crmDateKey(r[t.df]); if (!d) return false;
      if (t.from && d < t.from) return false;
      if (t.to && d > t.to) return false;
    }
    for (const [key, val] of cols) {
      const f = fmap[key];
      if (f.dd && !(t.ddText && t.ddText[key])) { if (!crmDdMatch(r, f, val)) return false; }
      else if (!crmCell(r, f).toLowerCase().includes(val)) return false;
    }
    return true;
  });
}
// Column filters that are dropdowns (recurring values). Falls back to a text box when a column has too many different values.
function crmDdMatch(r, f, val) {
  if (f.dd === 'month') return crmDateKey(r[f.key]).slice(0, 7) === val;
  const c = crmCell(r, f).trim().toLowerCase();
  return val === '__blank__' ? c === '' || c === '-' : c === val;
}
function crmColFilter(k, t, f) {
  const cur = t.cols[f.key] || '';
  const text = `<input type="text" class="field-input" placeholder="Filter..." style="font-size:11px;padding:4px 6px;min-width:80px;width:100%" value="${esc(cur)}" oninput="crmSetCol('${k}','${f.key}',this.value)"/>`;
  if (!f.dd) return text;
  const counts = new Map(); let blank = 0;
  t.rows.forEach(r => {
    if (f.dd === 'month') { const m = crmDateKey(r[f.key]).slice(0, 7); if (m) counts.set(m, (counts.get(m) || 0) + 1); else blank++; return; }
    const v = crmCell(r, f).trim(); if (v && v !== '-') counts.set(v, (counts.get(v) || 0) + 1); else blank++;
  });
  if (counts.size > 60) { (t.ddText = t.ddText || {})[f.key] = true; return text; }
  if (t.ddText) delete t.ddText[f.key];
  const label = v => f.dd === 'month' ? new Date(v + '-01T00:00:00').toLocaleDateString('en-GB', { month: 'short', year: 'numeric' }) : v;
  let keys = [...counts.keys()];
  keys = f.dd === 'month' ? keys.sort().reverse() : keys.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const sel = v => String(cur).toLowerCase() === String(v).toLowerCase() ? ' selected' : '';
  return `<select class="field-select" style="font-size:11px;padding:4px 4px;min-width:90px;width:100%" onchange="crmSetCol('${k}','${f.key}',this.value)">
    <option value="">All</option>${blank ? `<option value="__blank__"${sel('__blank__')}>(Blank) · ${blank}</option>` : ''}
    ${keys.map(v => `<option value="${esc(v)}"${sel(v)}>${esc(label(v))} · ${counts.get(v)}</option>`).join('')}</select>`;
}
function crmGetFilteredLeads() { return crmRowsFiltered('leads'); }
function crmGetFilteredDeals() { return crmRowsFiltered('deals'); }

function crmBuild(k) {
  const t = CRM_T[k], wrap = $(t.wrap); if (!wrap) return;
  const id = s => `crm_${k}_${s}`;
  const dfSel = t.dfs.length > 1
    ? `<select id="${id('df')}" class="field-select" onchange="crmSetDF('${k}',this.value)" style="font-size:12px;width:auto;padding:6px 10px">${t.dfs.map(([v, l]) => `<option value="${v}"${v === t.df ? ' selected' : ''}>${l}</option>`).join('')}</select>`
    : '';
  wrap.innerHTML = `
  ${k === 'conv' ? '<div id="crm_conv_pipe"></div>' : ''}
  <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px">
    <input id="${id('q')}" type="text" class="field-input" placeholder="Search all ${t.noun}…" value="${esc(t.q)}"
      oninput="crmSetQ('${k}',this.value)" style="font-size:13px;padding:7px 12px;width:240px;border-radius:8px"/>
    <span style="width:1px;height:22px;background:var(--border)"></span>
    <div style="position:relative">
      <button id="${id('dbtn')}" class="btn btn-secondary btn-sm" onclick="crmDateToggle('${k}',event)"></button>
      <div id="${id('dpop')}" onclick="event.stopPropagation()" style="display:none;position:absolute;top:36px;left:0;z-index:60;background:var(--surface);border:1px solid var(--border);border-radius:10px;padding:12px 14px;box-shadow:0 8px 28px rgba(0,0,0,.18);min-width:290px">
        ${t.dfs.length > 1 ? `<div style="margin-bottom:10px">${dfSel}</div>` : ''}
        <div style="display:flex;gap:10px;margin-bottom:10px">
          <label style="font-size:12px;color:var(--muted);flex:1">From<input id="${id('from')}" type="date" class="field-input" value="${t.from}" onchange="crmSetDate('${k}','from',this.value)" style="font-size:12px;padding:5px 8px;width:100%;margin-top:3px;box-sizing:border-box"/></label>
          <label style="font-size:12px;color:var(--muted);flex:1">To<input id="${id('to')}" type="date" class="field-input" value="${t.to}" onchange="crmSetDate('${k}','to',this.value)" style="font-size:12px;padding:5px 8px;width:100%;margin-top:3px;box-sizing:border-box"/></label>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          <button class="btn btn-secondary btn-xs" onclick="crmPreset('${k}','month')">This month</button>
          <button class="btn btn-secondary btn-xs" onclick="crmPreset('${k}','last')">Last month</button>
          <button class="btn btn-secondary btn-xs" onclick="crmPreset('${k}','fy')" title="1 April to 31 March">This FY</button>
          <button class="btn btn-secondary btn-xs" style="color:#DC2626" onclick="crmPreset('${k}','none')">Clear dates</button>
        </div>
      </div>
    </div>
    <button id="${id('clear')}" class="btn btn-secondary btn-sm" style="color:#DC2626;display:none" onclick="crmClearAll('${k}')">✕ Clear filters</button>
    ${k === 'conv' ? '<button class="btn btn-primary btn-sm" onclick="crmPipeOpen()">Pipeline value</button>' : ''}
    ${k === 'leads' ? '<button class="btn btn-primary btn-sm" onclick="crmLeadPipeOpen()">Pipeline value</button><button class="btn btn-secondary btn-sm" onclick="crmLeadDlOpen()" title="Download every Zoho field for the leads in a date range you choose">⬇ Download leads (Excel)</button>' : ''}
  </div>
  <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px;flex-wrap:wrap;gap:8px">
    <div id="${id('count')}" style="font-size:12px;color:var(--muted)"></div>
    <div style="display:flex;gap:8px;align-items:center">
      <select class="field-select" onchange="crmSetPer('${k}',this.value)" style="font-size:12px;width:auto;padding:6px 10px">${[25, 50, 100, 200].map(n => `<option value="${n}"${t.per === n ? ' selected' : ''}>${n} per page</option>`).join('')}</select>
      <button onclick="${t.export}()" class="btn btn-secondary btn-sm" title="The rows and columns shown in the table, with the current filters">Export</button>
      <button id="${id('prev')}" onclick="crmGo('${k}',-1)" class="btn btn-secondary btn-sm">◀</button>
      <span id="${id('pg')}" style="font-size:12px;color:var(--muted);min-width:80px;text-align:center"></span>
      <button id="${id('next')}" onclick="crmGo('${k}',1)" class="btn btn-secondary btn-sm">▶</button>
    </div>
  </div>
  <div style="overflow-x:auto"><table>
    <thead>
      <tr>${t.fields.map(f => `<th style="white-space:nowrap">${f.label}</th>`).join('')}</tr>
      <tr class="filter-row">${t.fields.map(f => `<th style="padding:4px 6px;background:var(--surface2)">${crmColFilter(k, t, f)}</th>`).join('')}</tr>
    </thead>
    <tbody id="${id('body')}"></tbody>
  </table></div>`;
}

function crmRefresh(k) {
  const t = CRM_T[k], id = s => `crm_${k}_${s}`;
  const body = $(id('body')); if (!body) return;
  const f = t.filtered = crmRowsFiltered(k);
  const pages = Math.max(1, Math.ceil(f.length / t.per));
  t.page = Math.min(Math.max(1, t.page), pages);
  const slice = f.slice((t.page - 1) * t.per, t.page * t.per);
  body.innerHTML = slice.length
    ? slice.map(r => `<tr style="cursor:pointer" onclick="${t.detail}('${esc(String(r.id))}')">${t.fields.map(fl => {
        if (fl.edit && crmPipeCanEdit()) return crmPipeCell(r, fl);
        const d = esc(crmCell(r, fl)) || '-';
        return `<td style="white-space:nowrap;max-width:220px;overflow:hidden;text-overflow:ellipsis" title="${d}">${d}</td>`;
      }).join('')}</tr>`).join('')
    : `<tr><td colspan="${t.fields.length}" style="text-align:center;padding:32px;color:var(--muted)">No ${t.noun} match the current filters</td></tr>`;
  $(id('count')).innerHTML = `${f.length.toLocaleString('en-IN')} of ${t.rows.length.toLocaleString('en-IN')} ${t.noun}${k === 'conv' ? crmConvHiddenNote() : ''}`;
  $(id('pg')).textContent = `Page ${t.page} of ${pages}`;
  $(id('prev')).disabled = t.page <= 1;
  $(id('next')).disabled = t.page >= pages;
  const active = (t.hasSp && t.sp !== '' ? 1 : 0) + (t.q ? 1 : 0) + (t.from || t.to ? 1 : 0) + (t.tile ? 1 : 0) + Object.values(t.cols).filter(v => v && v.trim()).length;
  const clr = $(id('clear')); clr.style.display = active ? '' : 'none'; clr.textContent = `✕ Clear ${active} filter${active > 1 ? 's' : ''}`;
  crmDateLabel(k);
  if (k === 'conv') crmPipeRender(crmRowsFiltered('conv', true));
}

const _crmTimers = {};
function crmLater(k) { clearTimeout(_crmTimers[k]); _crmTimers[k] = setTimeout(() => { CRM_T[k].page = 1; crmRefresh(k); }, 180); }
function crmSetQ(k, v) { CRM_T[k].q = v; crmLater(k); }
function crmSetCol(k, key, v) { CRM_T[k].cols[key] = v; crmLater(k); }
function crmSetDate(k, which, v) { CRM_T[k][which] = v; CRM_T[k].page = 1; crmRefresh(k); }
function crmSetSP(k, v) { CRM_T[k].sp = v; CRM_T[k].page = 1; crmRefresh(k); }
function crmSetDF(k, v) { CRM_T[k].df = v; CRM_T[k].page = 1; crmRefresh(k); }
function crmSetPer(k, v) { CRM_T[k].per = parseInt(v, 10) || 50; CRM_T[k].page = 1; crmRefresh(k); }
function crmGo(k, d) { CRM_T[k].page += d; crmRefresh(k); }
function crmPreset(k, p) {
  const t = CRM_T[k], now = new Date(), iso = d => crmDateKey(d.getTime());
  let a, b;
  if (p === 'month') { a = new Date(now.getFullYear(), now.getMonth(), 1); b = now; }
  else if (p === 'last') { a = new Date(now.getFullYear(), now.getMonth() - 1, 1); b = new Date(now.getFullYear(), now.getMonth(), 0); }
  else if (p === 'fy') { const y = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1; a = new Date(y, 3, 1); b = new Date(y + 1, 2, 31); }   // Indian financial year: 1 April to 31 March
  else if (p === 'none') { a = null; b = null; }
  else { a = new Date(now.getTime() - 29 * 86400e3); b = now; }
  t.from = a ? iso(a) : ''; t.to = b ? iso(b) : ''; t.page = 1;
  $(`crm_${k}_from`).value = t.from; $(`crm_${k}_to`).value = t.to;
  crmRefresh(k);
}
function crmDateToggle(k, e) {
  if (e) e.stopPropagation();
  const pop = $(`crm_${k}_dpop`); if (!pop) return;
  const show = pop.style.display === 'none';
  document.querySelectorAll('[id^="crm_"][id$="_dpop"]').forEach(x => x.style.display = 'none');
  pop.style.display = show ? '' : 'none';
}
document.addEventListener('click', () => document.querySelectorAll('[id^="crm_"][id$="_dpop"]').forEach(x => x.style.display = 'none'));
function crmDateLabel(k) {
  const t = CRM_T[k], b = $(`crm_${k}_dbtn`); if (!b) return;
  const f = v => v ? new Date(v + 'T00:00:00').toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: '2-digit' }) : '…';
  const base = (t.dfs.find(x => x[0] === t.df) || t.dfs[0])[1];
  b.textContent = (t.from || t.to) ? `${base}: ${f(t.from)} – ${f(t.to)} ▾` : `${base} ▾`;
  b.style.borderColor = (t.from || t.to) ? '#FF4801' : ''; b.style.fontWeight = (t.from || t.to) ? '700' : '';
}
function crmClearAll(k) {
  const t = CRM_T[k]; t.q = ''; t.cols = {}; t.from = ''; t.to = ''; t.page = 1; t.sp = ''; t.tile = null;
  crmBuild(k); crmRefresh(k);
}

// ── Loading every page from Zoho ─────────────────────────────────
async function crmLoadAll(action, key, onProg) {
  let all = [], page = 1, pt = null, partial = '';
  for (let i = 0; i < 150; i++) {
    let j;
    try {
      const token = await getToken();
      const res = await fetch(ZOHO_CRM_EDGE, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token, apikey: SUPA_KEY },
        body: JSON.stringify(pt ? { action, per_page: 200, page_token: pt } : { action, page, per_page: 200 })
      });
      j = await res.json();
      if (!j.success) throw new Error(j.error || 'Zoho request failed');
    } catch (e) { if (!all.length) throw e; partial = e.message; break; }
    const rows = j[key] || [];
    all = all.concat(rows); if (onProg) onProg(all.length);
    if (!rows.length || (!j.more_records && rows.length < 200)) break;
    if (page >= 10) { if (j.next_page_token) pt = j.next_page_token; else { partial = 'Zoho paging limit reached (update the zoho-crm function to load beyond 2,000 records)'; break; } }
    page++;
  }
  return { rows: all, partial };
}

function crmBuildConvRows() {
  const dealsById = {}, dealsByName = {};
  crmDeals.forEach(d => { dealsById[d.id] = d; if (d.Deal_Name) dealsByName[d.Deal_Name] = d; });
  const used = new Set(), rows = [], seenLead = new Set();
  // Zoho pages can overlap: keep each lead (and deal) once, by its id
  crmDeals = crmDeals.filter((d, i, a) => !d.id || a.findIndex(x => x.id === d.id) === i);
  crmConvLeads.forEach(l => {
    if (l.id && seenLead.has(l.id)) return; if (l.id) seenLead.add(l.id);
    const ref = l.Converted_Deal || {}, d = dealsById[ref.id] || dealsByName[ref.name] || null;
    if (d) used.add(d.id);
    rows.push({ id: 'L' + l.id, _lead: l, _deal: d,
      Lead_Name: l.Full_Name || [l.First_Name, l.Last_Name].filter(Boolean).join(' ') || '', Company: l.Company || '', SP_Source: crmSpOf(l), Email: l.Email || '',
      Lead_Owner: l.Owner?.name || '', Lead_Created: l.Created_Time || '', Converted_On: l.Converted_Date_Time || l.Modified_Time || '',
      Deal_Name: d?.Deal_Name || ref.name || '', Stage: d?.Stage || '', Amount_In_Crores: d?.Amount_In_Crores ?? '', Deal_Owner: d?.Owner?.name || '',
      Lead_Conversion_Time: d?.Lead_Conversion_Time ?? '' });
  });
  crmDeals.filter(d => d.Lead_Conversion_Time && !used.has(d.id)).forEach(d => rows.push({
    id: 'D' + d.id, _lead: null, _deal: d, _noLead: true, SP_Source: '', Lead_Name: d.Contact_Name?.name || '', Company: d.Account_Name?.name || '', Email: '', Lead_Owner: '',
    Lead_Created: '', Converted_On: d.Created_Time || '', Deal_Name: d.Deal_Name || '', Stage: d.Stage || '', Amount_In_Crores: d.Amount_In_Crores ?? '',
    Deal_Owner: d.Owner?.name || '', Lead_Conversion_Time: d.Lead_Conversion_Time }));
  rows.sort((a, b) => String(b.Converted_On).localeCompare(String(a.Converted_On)));
  return crmConvClean(rows);
}

/* Converted tab only, and only in One View (nothing changes in Zoho):
   - leave out our own entries: an @qnulabs.com e-mail, or a person whose name has "test" in it
   - show each person once: same e-mail, or same name (titles, capitals and initials ignored).
     The row kept is the one linked to a deal (and with a value set in One View), then the most recent move to deal. */
const CRM_CONV_INTERNAL_RE = /@(?:[a-z0-9-]+\.)*qnulabs\.com\s*$/i, CRM_CONV_TEST_RE = /(^|[^a-z])test/i;
function crmConvWhy(r) {
  const mails = [r.Email, r._lead?.Email, r._lead?.Secondary_Email, r._deal?.Email].filter(Boolean).map(String);
  if (mails.some(m => CRM_CONV_INTERNAL_RE.test(m.trim()))) return 'QNu Labs e-mail';
  const names = [r.Lead_Name, r._lead?.First_Name, r._lead?.Last_Name, r._noLead ? r._deal?.Contact_Name?.name : ''].filter(Boolean).map(String);
  if (names.some(n => CRM_CONV_TEST_RE.test(n))) return 'Test name';
  return '';
}
// Name key: titles (Prof, Dr, Mr…) and initials dropped, the rest sorted, so "Prof T R Chaithanya", "T.R. Chaithanya" and "Chaithanya T R" match
const CRM_CONV_TITLES = new Set('prof professor dr mr mrs ms miss mx shri sri smt kum er sir madam capt col lt gen maj cdr brig adv ca cs'.split(' '));
function crmConvNameKey(n) {
  const t = String(n || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z]+/g, ' ').trim().split(' ')
    .filter(w => w && !CRM_CONV_TITLES.has(w) && w.length > 2);
  return t.length ? t.sort().join(' ') : '';
}
const crmConvMail = r => String(r.Email || r._lead?.Email || '').trim().toLowerCase();
// Same person: same e-mail, or the same name once titles and initials are set aside
function crmConvSamePerson(a, b) {
  const ma = crmConvMail(a), mb = crmConvMail(b);
  if (ma && ma === mb) return true;
  const na = crmConvNameKey(a.Lead_Name);
  return !!na && na === crmConvNameKey(b.Lead_Name);
}
function crmConvClean(rows) {
  const internal = [], dups = [], kept = [], byMail = new Map(), byName = new Map();
  rows.forEach(r => { const why = crmConvWhy(r); if (why) internal.push({ r, why }); });
  const out = new Set(internal.map(x => x.r));
  const score = r => (r._deal ? 4 : 0) + (r._lead ? 2 : 0) + ((typeof crmPipeOv !== 'undefined' && crmPipeOv[r.id]) ? 1 : 0);
  rows.filter(r => !out.has(r))
    .sort((a, b) => score(b) - score(a) || String(b.Converted_On).localeCompare(String(a.Converted_On)))
    .forEach(r => {
      const m = crmConvMail(r), n = crmConvNameKey(r.Lead_Name);
      const cands = [...(m ? byMail.get(m) || [] : []), ...(n ? byName.get(n) || [] : [])];
      const hit = cands.find(k => crmConvSamePerson(k, r));
      if (hit) { dups.push({ r, same: hit }); return; }
      kept.push(r);
      if (m) byMail.set(m, (byMail.get(m) || []).concat(r));
      if (n) byName.set(n, (byName.get(n) || []).concat(r));
    });
  kept.sort((a, b) => String(b.Converted_On).localeCompare(String(a.Converted_On)));
  CRM_T.conv.hidden = { internal, dups };
  return kept;
}
function crmConvHiddenNote() {
  const h = CRM_T.conv.hidden; if (!h || !(h.internal.length + h.dups.length)) return '';
  const parts = [];
  if (h.dups.length) parts.push(`${h.dups.length} duplicate${h.dups.length === 1 ? '' : 's'}`);
  if (h.internal.length) parts.push(`${h.internal.length} QNu Labs / test entr${h.internal.length === 1 ? 'y' : 'ies'}`);
  return ` · ${parts.join(' and ')} not shown <a href="#" onclick="crmConvHiddenOpen();return false" style="color:var(--accent,#FF4801)">see list</a>`;
}
function crmConvHiddenOpen() {
  const h = CRM_T.conv.hidden || { internal: [], dups: [] };
  const dt = v => v ? formatDateTime(v) : '-';
  const row = (r, extra) => `<tr><td>${esc(r.Lead_Name || '-')}</td><td>${esc(r.Company || '-')}</td><td>${esc(r.Email || '-')}</td><td>${esc(r.Deal_Name || '-')}</td><td style="white-space:nowrap">${dt(r.Converted_On)}</td><td>${extra}</td></tr>`;
  const head = '<tr><th>Lead / Contact</th><th>Company</th><th>Email</th><th>Deal</th><th>Moved to deal on</th><th>Why not shown</th></tr>';
  const ov = document.createElement('div'); ov.id = 'crmConvHidden';
  ov.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:99999;display:flex;align-items:flex-start;justify-content:center;padding:50px 16px;overflow:auto';
  ov.onclick = e => { if (e.target === ov) ov.remove(); };
  ov.innerHTML = `<div style="background:var(--surface);border-radius:12px;max-width:1000px;width:100%;box-shadow:0 8px 40px rgba(0,0,0,.25)">
    <div style="padding:16px 22px;border-bottom:1px solid var(--border);display:flex;justify-content:space-between;align-items:center;gap:12px"><div><div style="font-weight:800;font-size:16px">Not shown in Converted</div><div style="font-size:12px;color:var(--muted)">Hidden in One View only. Nothing is changed or deleted in Zoho CRM.</div></div><button class="btn btn-secondary btn-xs" onclick="document.getElementById('crmConvHidden').remove()">✕</button></div>
    <div style="padding:16px 22px;font-size:12px">
      ${h.dups.length ? `<div style="font-weight:800;font-size:13px;margin-bottom:4px">Duplicates (${h.dups.length})</div><div style="color:var(--muted);margin-bottom:8px">Same e-mail, or the same name (ignoring Prof, Dr, Mr, capitals and initials) as a row that is shown. The row shown is the one linked to a deal, then the latest. Two different people with exactly the same name would also be listed here.</div>
        <div style="overflow-x:auto;margin-bottom:18px"><table>${head}${h.dups.map(({ r, same }) => row(r, `Same person as the row for ${esc(same.Lead_Name || same.Email || '-')}${same.Deal_Name ? ' (' + esc(same.Deal_Name) + ')' : ''}`)).join('')}</table></div>` : ''}
      ${h.internal.length ? `<div style="font-weight:800;font-size:13px;margin-bottom:4px">QNu Labs and test entries (${h.internal.length})</div><div style="color:var(--muted);margin-bottom:8px">An @qnulabs.com e-mail, or "test" in the person's name.</div>
        <div style="overflow-x:auto"><table>${head}${h.internal.map(({ r, why }) => row(r, why)).join('')}</table></div>` : ''}
    </div></div>`;
  document.body.appendChild(ov);
}

/* ═══ Pipeline value (Converted tab): segment guess, editable approximate values, totals ═══
   Tables: crm_segment_values (value per segment, in ₹ Lakh) and crm_deal_overrides (per-deal segment / value).
   Run crm_pipeline.sql first. */
const CRM_PIPE_SEGS = [['tier1', 'Academy - Tier 1'], ['academy', 'Academy - Tier 2/3'], ['enterprise', 'Enterprise'], ['bfsi', 'Banks / BFSI'], ['defence', 'Defence'], ['psu', 'Govt PSU'], ['intl', 'International']];
const CRM_PIPE_LABEL = Object.fromEntries(CRM_PIPE_SEGS);
const CRM_RE_EDU = /\b(vit|srm|manipal|amity|amrita|thapar|symbiosis|nmims|bits|aiims|jnu|bhu|universit(?:y|ies)|univ|vishwavidyalaya|vidyapeeth|vidyalaya|institutes?|institution|colleges?|schools?|academy|academies|polytechnic|campus|education(?:al)?|edu|iit[a-z]{0,2}|iiit[a-z]{0,2}|iim[a-z]{0,2}|iiser|iisc|nit|nits)\b/i;
const CRM_RE_T1 = /\b(state university|central university|deemed university|technological university|national law|anna university|osmania|jntu[a-z]*|jamia millia|aligarh muslim|savitribai phule|mumbai university|university of mumbai|university of madras|university of calcutta|calcutta university|university of hyderabad|manipal|vit|srm|amity|ashoka|shiv nadar|symbiosis|christ university|thapar|amrita|jindal|plaksha|nmims|pec|dtu|nsut|iiit[a-z]*|iit[a-z]{0,2}|iisc|iim[a-z]{0,2}|iiser|nit|nits|aiims|jnu|bhu|bits(?:[- ]pilani)?|jadavpur|tifr|iiit[- ]?(?:h|hyderabad|delhi|bangalore|allahabad)|indian institute of (?:science|technology|management)|national institute of technology|birla institute of technology and science|jawaharlal nehru university|(?:university of delhi|delhi university)|banaras hindu|indian statistical institute|tata institute of fundamental research)\b/i;
const CRM_RE_DEF = /\b(defen[cs]e|army|navy|naval|air ?force|armed forces|military|drdo|hal|bel|beml|bdl|midhani|ordnance|mazagon|grse|garden reach|cochin shipyard|goa shipyard|hindustan aeronautics|bharat electronics|bharat dynamics|crpf|bsf|cisf|itbp|ssb|nsg|paramilitary|cantonment|coast guard|isro|dgqa|dgaqa)\b/i;
const CRM_RE_PSU = /\b(psu|psus|public sector|govt enterprise|government enterprise|navratna|maharatna|miniratna|ongc|ntpc|bhel|sail|gail|iocl|indian oil|bpcl|hpcl|coal india|nhpc|sjvn|power grid|powergrid|bsnl|mtnl|railtel|irctc|ircon|rites|concor|railways?|nmdc|nalco|mecon|ecil|electronics corporation of india|iti limited|hmt|bharat sanchar|nic|c-?dac|power finance|rural electrification|repco|nbcc|hudco|airports authority|port trust|oil india|engineers india|balmer lawrie|national fertili[sz]ers|rcf|nfl|mmtc|stc|pawan hans|air india)\b/i;
const CRM_RE_BFSI = /\b(banks?|banking|bfsi|finance|financial|finserv|nbfc|insurance|assurance|securities|mutual fund|microfinance|credit|co-?operative|sahakari|nabard|sidbi|npci|rbi|idrbt|hdfc|icici|sbi|kotak|idfc|indusind|pnb|canara|bandhan|rbl)\b/i;
let crmPipeVals = { academy: 0, tier1: 0, enterprise: 0, bfsi: 0, defence: 0, psu: 0, intl: 0 }, crmPipeUseZoho = true, crmPipeOv = {}, crmPipeReady = false;

const CRM_RE_INTL = /\b(usa|u\.s\.a|united states|america|uk|u\.k|united kingdom|england|london|uae|u\.a\.e|dubai|abu dhabi|sharjah|saudi|riyadh|qatar|doha|oman|muscat|bahrain|kuwait|singapore|malaysia|indonesia|thailand|vietnam|philippines|japan|tokyo|korea|china|hong kong|australia|sydney|melbourne|new zealand|canada|toronto|germany|berlin|france|paris|italy|spain|netherlands|belgium|switzerland|sweden|norway|denmark|finland|ireland|poland|russia|turkey|israel|egypt|kenya|nigeria|ghana|south africa|ethiopia|tanzania|uganda|nepal|kathmandu|bhutan|bangladesh|dhaka|sri lanka|colombo|pakistan|maldives|mauritius|brazil|mexico|argentina)\b/i;
const CRM_INTL_TLD_SKIP = new Set(['in', 'io', 'ai', 'me', 'co', 'tv', 'ly', 'fm', 'cc', 'to', 'ws', 'gg', 'sh', 'so']);
// International: a Country field other than India, a non +91 phone, a non-.in country e-mail, or a country named in the text.
// An Indian phone number (+91 / 10 digits) settles it as India.
function crmPipeIsIntl(r) {
  const l = r._lead || {}, d = r._deal || {};
  const phones = [l.Phone, l.Mobile, l.Phone_2, d.Phone].filter(Boolean).map(x => String(x).replace(/[\s\-().]/g, ''));
  const country = String(l.Country || d.Country || l.Billing_Country || '').trim();
  if (country) return !/^(india|bharat|in)$/i.test(country);
  if (phones.some(x => /^(\+|00)(?!91)\d/.test(x))) return true;
  if (phones.some(x => /^(\+|00)91\d/.test(x) || /^[6-9]\d{9}$/.test(x) || /^0\d{10}$/.test(x))) return false;
  const mail = String(r.Email || l.Email || '').toLowerCase(), tld = (mail.split('@')[1] || '').split('.').pop();
  if (tld.length === 2 && !CRM_INTL_TLD_SKIP.has(tld)) return true;
  return CRM_RE_INTL.test([r.Company, r.Deal_Name, l.Description, l.Message, d.Description, l.City, l.State].filter(Boolean).join(' '));
}

// Guess the segment from the account / company name (and a .edu / .ac.in e-mail). Education: Tier 1 list = Tier 1 University, otherwise Academy.
function crmPipeGuess(r) {
  const text = [r.Company, r._deal?.Account_Name?.name, r._lead?.Company, r.Deal_Name].filter(Boolean).join(' ');
  const mail = String(r.Email || r._lead?.Email || '').toLowerCase().split('@')[1] || '';
  if (crmPipeIsIntl(r)) return 'intl';
  const edu = CRM_RE_EDU.test(text) || /(^|\.)(edu|ac)(\.[a-z]{2})?$/.test(mail) || /\.(edu|ac)\.[a-z]{2}$/.test(mail);
  if (edu) return CRM_RE_T1.test(text + ' ' + mail.replace(/[.\-]/g, ' ')) ? 'tier1' : 'academy';
  if (CRM_RE_DEF.test(text)) return 'defence';
  if (CRM_RE_PSU.test(text)) return 'psu';
  if (CRM_RE_BFSI.test(text)) return 'bfsi';
  return 'enterprise';
}
function crmPipeCanEdit() { return ['admin', 'cmo'].includes(String((typeof SESSION !== 'undefined' && SESSION && SESSION.role) || '').toLowerCase()); }
const crmPipeIsLost = st => /lost|dropped|dead|disqualif/i.test(String(st || ''));
function crmFmtLakh(v) { v = Number(v) || 0; return v >= 100 ? '₹' + (v / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 }) + ' Cr' : '₹' + v.toLocaleString('en-IN', { maximumFractionDigits: 2 }) + ' L'; }
// Show an amount in Lakh, or in Crore from 100 Lakh upwards; and read "50", "50 L", "1.5 Cr" back into Lakh
function crmAmtStr(v) { v = Number(v) || 0; if (!v) return ''; return v >= 100 ? (+(v / 100).toFixed(2)) + ' Cr' : (+v.toFixed(2)) + ' L'; }
function crmParseAmt(t) { t = String(t || '').trim().toLowerCase().replace(/[₹,\s]/g, ''); if (!t) return null; const m = t.match(/^([0-9]*\.?[0-9]+)(cr|crore|crores|l|lakh|lakhs|lac|lacs)?$/); if (!m) return NaN; const n = parseFloat(m[1]); return /^c/.test(m[2] || '') ? n * 100 : n; }
// Dashboard tiles: Academy is one tile (Tier 1 + Tier 2/3 together); other segments have their own
const CRM_PIPE_TILES = [['Academy', ['tier1', 'academy']], ['Enterprise', ['enterprise']], ['Banks / BFSI', ['bfsi']], ['Defence', ['defence']], ['Govt PSU', ['psu']], ['International', ['intl']]];

// Save one row in One View's own tables: update it if it exists, otherwise add it. (Never touches Zoho.)
async function crmPipeUpsert(table, keyCol, row) {
  const H = { 'Content-Type': 'application/json' };
  const upd = await sbFetch(`${table}?${keyCol}=eq.${encodeURIComponent(row[keyCol])}`, { method: 'PATCH', headers: H, body: JSON.stringify(row) });
  if (Array.isArray(upd) && upd.length) return;
  await sbFetch(table, { method: 'POST', headers: H, body: JSON.stringify(row) });
}

async function crmPipeLoad() {
  try {
    const [sv, ov] = await Promise.all([sbFetch('crm_segment_values?select=*'), sbFetch('crm_deal_overrides?select=*&limit=10000')]);
    (sv || []).forEach(x => { if (x.segment === '_use_zoho_amount') crmPipeUseZoho = Number(x.value_lakh) !== 0; else if (x.segment in crmPipeVals) crmPipeVals[x.segment] = Number(x.value_lakh) || 0; });
    crmPipeOv = {}; (ov || []).forEach(x => crmPipeOv[x.row_key] = x);
    crmPipeReady = true;
  } catch (e) { crmPipeReady = false; toast('Pipeline values need crm_pipeline.sql: ' + e.message, 'error'); }
}
// Work out segment, value and source for every converted row
function crmPipeApply(rows) {
  // How many rows share the same account name (and where a row is a deal with no lead record)
  const nameOf = r => String(r.Company || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const cnt = {}; rows.forEach(r => { const n = nameOf(r); if (n) cnt[n] = (cnt[n] || 0) + 1; });
  rows.forEach(r => {
    const n = nameOf(r), c = n ? cnt[n] : 1;
    r.Same_Account = (c > 1 ? 'Repeated (' + c + ' rows)' : 'Single') + (r._noLead ? ', deal only' : '');
    const ov = crmPipeOv[r.id] || {};
    const seg = ov.segment && CRM_PIPE_LABEL[ov.segment] ? ov.segment : crmPipeGuess(r);
    r._seg = seg; r._segOv = !!(ov.segment && CRM_PIPE_LABEL[ov.segment]); r.Segment = CRM_PIPE_LABEL[seg];
    const zo = Number(r.Amount_In_Crores) || 0;
    if (ov.value_lakh != null && ov.value_lakh !== '') { r.Approx_Value = Number(ov.value_lakh); r._valSrc = 'set'; }
    else if (crmPipeUseZoho && zo > 0) { r.Approx_Value = zo * 100; r._valSrc = 'zoho'; }
    else { r.Approx_Value = crmPipeVals[seg] || 0; r._valSrc = 'est'; }
    r._lost = crmPipeIsLost(r.Stage); r.__q = null;
  });
}
function crmPipeCell(r, fl) {
  const stop = 'onclick="event.stopPropagation()"';
  if (fl.edit === 'seg') {
    const opts = `<option value=""${r._segOv ? '' : ' selected'}>Auto · ${esc(CRM_PIPE_LABEL[crmPipeGuess(r)])}</option>` + CRM_PIPE_SEGS.map(([k, l]) => `<option value="${k}"${r._segOv && r._seg === k ? ' selected' : ''}>${l}</option>`).join('');
    return `<td ${stop} style="white-space:nowrap"><select class="field-select" style="font-size:12px;padding:3px 4px;width:auto${r._segOv ? ';font-weight:700' : ''}" onchange="crmPipeSetSeg('${esc(String(r.id))}',this.value)">${opts}</select></td>`;
  }
  const tag = r._valSrc === 'zoho' ? 'Zoho amount' : r._valSrc === 'set' ? 'set by you' : 'estimate';
  return `<td ${stop} style="white-space:nowrap"><input type="text" class="field-input" style="font-size:12px;padding:3px 6px;width:84px${r._valSrc === 'set' ? ';font-weight:700' : ''}" value="${crmAmtStr(r.Approx_Value)}" placeholder="0" title="${tag}. Type e.g. 50 L or 1.5 Cr" onchange="crmPipeSetVal('${esc(String(r.id))}',this.value)"> <span style="font-size:10px;color:var(--muted)">${tag}</span></td>`;
}
async function crmPipeSaveOv(id, patch) {
  const cur = crmPipeOv[id] || { row_key: id };
  const row = { row_key: id, segment: cur.segment || null, value_lakh: cur.value_lakh == null ? null : cur.value_lakh, ...patch, updated_by: (typeof SESSION !== 'undefined' && SESSION && SESSION.email) || '', updated_at: new Date().toISOString() };
  try {
    if (row.segment == null && row.value_lakh == null) { await sbFetch(`crm_deal_overrides?row_key=eq.${encodeURIComponent(id)}`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } }); delete crmPipeOv[id]; }
    else { await crmPipeUpsert('crm_deal_overrides', 'row_key', row); crmPipeOv[id] = row; }
  } catch (e) { toast('Could not save: ' + e.message, 'error'); return false; }
  crmPipeApply(CRM_T.conv.rows); crmRefresh('conv'); return true;
}
function crmPipeSetSeg(id, v) { crmPipeSaveOv(id, { segment: v || null }); }
function crmPipeSetVal(id, v) { const n = crmParseAmt(v); if (Number.isNaN(n)) { toast('Type an amount like 50 L or 1.5 Cr', 'error'); crmRefresh('conv'); return; } crmPipeSaveOv(id, { value_lakh: n }); }

// Totals for the rows currently shown (all filters applied): by segment and overall. Lost deals are left out.
function crmPipeRender(rows) {
  const box = $('crm_conv_pipe'); if (!box) return;
  const agg = {}; CRM_PIPE_SEGS.forEach(([k]) => agg[k] = { n: 0, v: 0 });
  let lost = 0;
  const seenDeal = new Set();   // several leads can point to one deal: count each deal once
  (rows || []).forEach(r => { if (r._lost) { lost++; return; } const did = r._deal && r._deal.id; if (did) { if (seenDeal.has(did)) return; seenDeal.add(did); } const a = agg[r._seg]; if (a) { a.n++; a.v += Number(r.Approx_Value) || 0; } });
  const totN = Object.values(agg).reduce((s, a) => s + a.n, 0), totV = Object.values(agg).reduce((s, a) => s + a.v, 0);
  const sel = CRM_T.conv.tile ? CRM_PIPE_TILES.findIndex(x => x[1].join() === CRM_T.conv.tile.join()) : -1;
  const card = (l, n, v, hl, sub, ti) => `<div ${ti != null ? `onclick="crmPipeTile(${ti})" title="Click to show only these accounts"` : 'onclick="crmPipeTile(-1)" title="Click to show all"'} style="cursor:pointer;${ti != null && ti === sel ? 'outline:2px solid #FF4801;' : ''}flex:1;min-width:150px;background:${hl ? 'rgba(255,72,1,.08)' : 'var(--surface2)'};border:1px solid ${hl ? '#FF4801' : 'var(--border)'};border-radius:10px;padding:10px 14px">
    <div style="font-size:11px;font-weight:700;color:var(--muted);text-transform:uppercase;letter-spacing:.04em">${l}</div>
    <div style="font-size:20px;font-weight:800;margin:2px 0">${crmFmtLakh(v)}</div><div style="font-size:11px;color:var(--muted)">${n} deal${n === 1 ? '' : 's'}${sub ? ' &nbsp;(' + sub + ')' : ''}</div></div>`;
  const unset = CRM_PIPE_SEGS.some(([k]) => !crmPipeVals[k]);
  box.innerHTML = `<div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:6px">${CRM_PIPE_TILES.map(([l, ks], i) => card(l, ks.reduce((a, k) => a + agg[k].n, 0), ks.reduce((a, k) => a + agg[k].v, 0), false, ks.length > 1 ? 'Tier 1: ' + agg[ks[0]].n + ' | Tier 2/3: ' + agg[ks[1]].n : '', i)).join('')}${card('Approx. pipeline', totN, totV, true)}</div>
    <div style="font-size:11px;color:var(--muted);margin-bottom:12px">Click a tile to list only those accounts below; click it again to show all. Totals follow the other filters. ${lost ? lost + ' lost deal' + (lost === 1 ? '' : 's') + ' left out. ' : ''}${unset ? '<b style="color:#c0392b">Some segment values are 0: click “Pipeline value” to set them.</b>' : ''}</div>`;
}
// Click a tile: show only that segment's accounts in the table (click again, or Approx. pipeline, to show all)
function crmPipeTile(i) {
  const t = CRM_T.conv, ks = i >= 0 ? CRM_PIPE_TILES[i][1] : null;
  t.tile = (ks && !(t.tile && t.tile.join() === ks.join())) ? ks : null;
  t.page = 1; crmRefresh('conv');
}
/* ═══ Leads tab: full-screen estimate of the leads pipeline ═══
   Uses the same segment guess and the same per-segment values as the Converted tab. Read-only: nothing is written to Zoho or to any lead. */
let crmLpSel = -1, crmLp = { gen: '', segs: [], temp: '' }, crmLpTempKey = null;
const CRM_LP_COLORS = ['#FF4801', '#2563EB', '#16A34A', '#9333EA', '#CA8A04', '#0891B2'];
async function crmLeadPipeOpen() {
  if (!crmPipeReady) await crmPipeLoad();
  let ov = $('crmLeadPipe'); if (ov) ov.remove();
  ov = document.createElement('div'); ov.id = 'crmLeadPipe';
  ov.style.cssText = 'position:fixed;inset:0;background:var(--bg,#fff);z-index:99990;overflow:auto';
  document.body.appendChild(ov); crmLpSel = -1; crmLp = { gen: '', segs: [], temp: '' }; crmLeadPipeRender();
}
// Hot / warm: read from whichever lead field holds those words (Rating, Lead Status, Lead Temperature...)
function crmLpTemp(l) {
  const pick = v => { const m = /\b(hot|warm|cold)\b/i.exec(typeof v === 'object' && v ? v.name || '' : String(v || '')); return m ? m[1][0].toUpperCase() + m[1].slice(1).toLowerCase() : ''; };
  if (crmLpTempKey) return pick(l[crmLpTempKey]);
  return '';
}
function crmLpFindTempKey(leads) {
  if (crmLpTempKey !== null) return;
  const score = {};
  leads.slice(0, 2000).forEach(l => Object.keys(l).forEach(k => {
    if (/^(Full_Name|First_Name|Last_Name|Company|Description|Message|Email|Designation)$/.test(k)) return;
    const v = l[k]; if (typeof v !== 'string') return;
    if (/^\s*(hot|warm|cold)\b/i.test(v)) score[k] = (score[k] || 0) + 1;
  }));
  const best = Object.entries(score).sort((a, b) => b[1] - a[1])[0];
  crmLpTempKey = best ? best[0] : '';
}
function crmLpGen(l) { const k = crmGenKey || 'Created_By', v = l[k]; return (v && typeof v === 'object' ? v.name : v) || '(Blank)'; }
function crmLeadPipeRows() {
  // The leads currently shown in the table (its filters applied), each given a segment, value, temperature, age
  const now = Date.now();
  return crmRowsFiltered('leads').map(l => {
    const r = { Company: l.Company || '', Email: l.Email || '', Deal_Name: '', _lead: l, _deal: null };
    r._seg = crmPipeGuess(r); r._val = crmPipeVals[r._seg] || 0;
    r._tile = CRM_PIPE_TILES.findIndex(t => t[1].includes(r._seg));
    r._temp = crmLpTemp(l); r._gen = crmLpGen(l);
    const ct = Date.parse(l.Created_Time || ''); r._age = isNaN(ct) ? null : Math.max(0, Math.floor((now - ct) / 86400e3));
    return r;
  });
}
function crmLpPie(title, data, sub) {
  const tot = data.reduce((a, d) => a + d[1], 0);
  if (!tot) return `<div style="flex:1;min-width:280px;border:1px solid var(--border);border-radius:12px;padding:16px"><div style="font-weight:800;margin-bottom:6px">${title}</div><div style="font-size:12px;color:var(--muted)">No leads.</div></div>`;
  let a0 = -Math.PI / 2, paths = '';
  data.forEach(([l, v, c]) => {
    if (!v) return;
    const a1 = a0 + v / tot * Math.PI * 2;
    if (v === tot) paths += `<circle cx="80" cy="80" r="70" fill="${c}"><title>${esc(l)}: ${v}</title></circle>`;
    else {
      const x0 = 80 + 70 * Math.cos(a0), y0 = 80 + 70 * Math.sin(a0), x1 = 80 + 70 * Math.cos(a1), y1 = 80 + 70 * Math.sin(a1);
      paths += `<path d="M80 80 L${x0.toFixed(2)} ${y0.toFixed(2)} A70 70 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${x1.toFixed(2)} ${y1.toFixed(2)} Z" fill="${c}" stroke="#fff" stroke-width="1.5"><title>${esc(l)}: ${v}</title></path>`;
    }
    a0 = a1;
  });
  const legend = data.filter(d => d[1]).map(([l, v, c]) => `<div style="display:flex;align-items:center;gap:8px;font-size:12px;margin:3px 0"><span style="width:10px;height:10px;border-radius:2px;background:${c};flex:none"></span><span style="flex:1">${esc(l)}</span><b>${v.toLocaleString('en-IN')}</b><span style="color:var(--muted);width:42px;text-align:right">${Math.round(v / tot * 100)}%</span></div>`).join('');
  return `<div style="flex:1;min-width:280px;border:1px solid var(--border);border-radius:12px;padding:16px">
    <div style="font-weight:800">${title}</div>${sub ? `<div style="font-size:11px;color:var(--muted);margin-top:2px">${sub}</div>` : ''}
    <div style="display:flex;gap:16px;align-items:center;margin-top:10px"><svg viewBox="0 0 160 160" width="150" height="150" style="flex:none">${paths}</svg><div style="flex:1">${legend}</div></div></div>`;
}
function crmLeadPipeRender() {
  const ov = $('crmLeadPipe'); if (!ov) return;
  crmLpFindTempKey(crmRowsFiltered('leads'));
  const base = crmLeadPipeRows();
  const gens = [...new Set(base.map(r => r._gen))].sort((a, b) => a === '(Blank)' ? 1 : b === '(Blank)' ? -1 : a.localeCompare(b));
  // overlay filters: lead generator, segments, hot / warm
  const rows = base.filter(r => (!crmLp.gen || r._gen === crmLp.gen) && (!crmLp.segs.length || crmLp.segs.includes(r._tile)) && (!crmLp.temp || (crmLp.temp === 'none' ? (!r._temp || r._temp === 'Cold') : r._temp === crmLp.temp)));
  const agg = {}; CRM_PIPE_SEGS.forEach(([k]) => agg[k] = { n: 0, v: 0 });
  rows.forEach(r => { agg[r._seg].n++; agg[r._seg].v += r._val; });
  const totN = rows.length, totV = Object.values(agg).reduce((a, x) => a + x.v, 0);
  const unset = CRM_PIPE_SEGS.some(([k]) => !crmPipeVals[k]);
  const card = (l, n, v, hl, sub, i) => `<div onclick="crmLeadPipeSel(${i})" title="Click to list these leads" style="cursor:pointer;${i === crmLpSel ? 'outline:2px solid #FF4801;' : ''}flex:1;min-width:170px;background:${hl ? 'rgba(255,72,1,.08)' : 'var(--surface2)'};border:1px solid ${hl ? '#FF4801' : 'var(--border)'};border-radius:12px;padding:14px 18px">
    <div style="font-size:12px;font-weight:700;color:var(--muted);text-transform:uppercase;letter-spacing:.04em">${l}</div>
    <div style="font-size:26px;font-weight:800;margin:4px 0">${crmFmtLakh(v)}</div><div style="font-size:12px;color:var(--muted)">${n.toLocaleString('en-IN')} lead${n === 1 ? '' : 's'}${sub ? ' &nbsp;(' + sub + ')' : ''}</div></div>`;
  const tiles = CRM_PIPE_TILES.map(([l, ks], i) => card(l, ks.reduce((a, k) => a + agg[k].n, 0), ks.reduce((a, k) => a + agg[k].v, 0), false, ks.length > 1 ? 'Tier 1: ' + agg[ks[0]].n + ' | Tier 2/3: ' + agg[ks[1]].n : '', i)).join('');
  // temperature
  const hot = rows.filter(r => r._temp === 'Hot'), warm = rows.filter(r => r._temp === 'Warm');
  const tcard = (l, list, c, key) => `<div onclick="crmLpSet('temp','${key}')" style="cursor:pointer;flex:1;min-width:170px;border:1px solid ${crmLp.temp === key ? c : 'var(--border)'};${crmLp.temp === key ? 'outline:2px solid ' + c + ';' : ''}border-radius:12px;padding:14px 18px;background:var(--surface2)">
    <div style="font-size:12px;font-weight:700;color:${c};text-transform:uppercase;letter-spacing:.04em">${l}</div>
    <div style="font-size:26px;font-weight:800;margin:4px 0">${list.length.toLocaleString('en-IN')}</div><div style="font-size:12px;color:var(--muted)">${crmFmtLakh(list.reduce((a, r) => a + r._val, 0))} estimated</div></div>`;
  // pies
  const intl = rows.filter(r => r._seg === 'intl').length;
  const pieDom = crmLpPie('Domestic vs International', [['Domestic (India)', totN - intl, '#2563EB'], ['International', intl, '#FF4801']], 'Number of leads');
  const pieSeg = crmLpPie('Leads by segment', CRM_PIPE_TILES.map(([l, ks], i) => [l, rows.filter(r => ks.includes(r._seg)).length, CRM_LP_COLORS[i]]), 'Number of leads');
  const buckets = [['0 to 30 days', 0, 30, '#16A34A'], ['31 to 90 days', 31, 90, '#CA8A04'], ['91 to 180 days', 91, 180, '#FF4801'], ['Over 180 days', 181, 1e9, '#B91C1C']];
  const pieAge = crmLpPie('Lead aging', buckets.map(([l, a, b, c]) => [l, rows.filter(r => r._age != null && r._age >= a && r._age <= b).length, c]), 'Days since the lead was created');
  const med = a => { if (!a.length) return null; a = a.slice().sort((x, y) => x - y); return a[Math.floor(a.length / 2)]; };
  const ageRows = CRM_PIPE_TILES.map(([l, ks], i) => {
    const ages = rows.filter(r => ks.includes(r._seg) && r._age != null).map(r => r._age);
    if (!ages.length) return '';
    const avg = Math.round(ages.reduce((a, x) => a + x, 0) / ages.length);
    return `<tr><td><span style="display:inline-block;width:10px;height:10px;border-radius:2px;background:${CRM_LP_COLORS[i]};margin-right:6px"></span>${l}</td><td style="text-align:right">${ages.length}</td><td style="text-align:right">${avg}</td><td style="text-align:right">${med(ages)}</td>${buckets.map(([, a, b]) => `<td style="text-align:right">${ages.filter(x => x >= a && x <= b).length}</td>`).join('')}</tr>`;
  }).join('');
  const sel = crmLpSel >= 0 ? CRM_PIPE_TILES[crmLpSel] : null;
  const list = sel ? rows.filter(r => sel[1].includes(r._seg)) : [];
  const t = CRM_T.leads, filt = (t.q || t.from || t.to || Object.values(t.cols).some(v => v && v.trim())) ? 'The leads table filters are applied.' : 'All leads in the table are included.';
  const chip = (on, label, js) => `<button class="btn btn-sm ${on ? 'btn-primary' : 'btn-secondary'}" onclick="${js}">${label}</button>`;
  ov.innerHTML = `<div style="max-width:1300px;margin:0 auto;padding:28px 32px">
    <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:16px;flex-wrap:wrap;margin-bottom:18px">
      <div><div style="font-size:24px;font-weight:800">Leads pipeline: estimated value</div>
        <div style="font-size:13px;color:var(--muted);margin-top:4px">A rough estimate for One View users, from the approximate value set for each account type. ${filt} Nothing here is written to Zoho CRM.</div></div>
      <div style="display:flex;gap:8px">${crmPipeCanEdit() ? '<button class="btn btn-secondary btn-sm" onclick="crmPipeOpen()">Edit values</button>' : ''}<button class="btn btn-primary btn-sm" onclick="document.getElementById(\'crmLeadPipe\').remove()">Close</button></div>
    </div>
    <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;padding:12px 14px;border:1px solid var(--border);border-radius:12px;margin-bottom:18px">
      <label style="font-size:12px;font-weight:700;color:var(--muted)">Lead Generator
        <select class="field-select" style="margin-left:6px;font-size:13px;padding:5px 8px;width:auto;max-width:260px" onchange="crmLpSet('gen',this.value)">
          <option value="">All</option>${gens.map(g => `<option value="${esc(g)}"${g === crmLp.gen ? ' selected' : ''}>${esc(g)}</option>`).join('')}</select></label>
      <span style="width:1px;height:24px;background:var(--border)"></span>
      <span style="font-size:12px;font-weight:700;color:var(--muted)">Segment</span>
      ${chip(!crmLp.segs.length, 'All', "crmLpSet('segs',-1)")}${CRM_PIPE_TILES.map(([l], i) => chip(crmLp.segs.includes(i), l, `crmLpSet('segs',${i})`)).join('')}
      ${(crmLp.gen || crmLp.segs.length || crmLp.temp) ? `<button class="btn btn-secondary btn-sm" style="color:#DC2626" onclick="crmLpSet('clear')">Clear filters</button>` : ''}
    </div>
    <div style="display:flex;gap:12px;flex-wrap:wrap;margin-bottom:10px">${tiles}${card('Estimated pipeline', totN, totV, true, '', -1)}</div>
    <div style="font-size:12px;color:var(--muted);margin-bottom:18px">Each lead is counted at its account type's value. Click a tile to list its leads. ${unset ? '<b style="color:#c0392b">Some values are 0: use Edit values (Admin / CMO).</b>' : ''}</div>
    <div style="font-weight:800;font-size:15px;margin-bottom:8px">Hot and warm leads</div>
    ${crmLpTempKey ? `<div style="display:flex;gap:12px;flex-wrap:wrap;margin-bottom:6px">${tcard('Hot', hot, '#DC2626', 'Hot')}${tcard('Warm', warm, '#CA8A04', 'Warm')}${tcard('Not marked', rows.filter(r => !r._temp || r._temp === 'Cold'), '#64748B', 'none')}</div>
      <div style="font-size:11px;color:var(--muted);margin-bottom:20px">Read from the Zoho field “${esc(crmLpTempKey.replace(/_/g, ' '))}”. Click a card to filter everything on this page.</div>`
      : `<div style="font-size:12px;color:#c0392b;margin-bottom:20px">No lead field with Hot / Warm values was found. Tell us which Zoho field holds it.</div>`}
    <div style="display:flex;gap:14px;flex-wrap:wrap;margin-bottom:14px">${pieDom}${pieSeg}</div>
    <div style="display:flex;gap:14px;flex-wrap:wrap;margin-bottom:20px">${pieAge}
      <div style="flex:1.4;min-width:340px;border:1px solid var(--border);border-radius:12px;padding:16px;overflow-x:auto"><div style="font-weight:800">Aging by segment</div><div style="font-size:11px;color:var(--muted);margin:2px 0 8px">Days since the lead was created</div>
        <table style="width:100%;font-size:12px"><thead><tr><th>Segment</th><th style="text-align:right">Leads</th><th style="text-align:right">Avg days</th><th style="text-align:right">Median</th>${buckets.map(b => `<th style="text-align:right">${b[0].replace(' days', 'd').replace('Over ', '>')}</th>`).join('')}</tr></thead><tbody>${ageRows || '<tr><td colspan="8">No leads.</td></tr>'}</tbody></table></div>
    </div>
    ${sel ? `<div style="font-weight:800;font-size:15px;margin-bottom:8px">${sel[0]}: ${list.length.toLocaleString('en-IN')} lead${list.length === 1 ? '' : 's'}</div>
    <div style="overflow-x:auto;border:1px solid var(--border);border-radius:10px"><table style="width:100%"><thead><tr><th>Lead</th><th>Company</th><th>Lead Generator</th><th>Hot / Warm</th><th style="text-align:right">Age (days)</th><th>Segment</th><th style="text-align:right">Est. value</th></tr></thead><tbody>
      ${list.slice(0, 500).map(r => `<tr><td>${esc(r._lead.Full_Name || [r._lead.First_Name, r._lead.Last_Name].filter(Boolean).join(' ') || '-')}</td><td>${esc(r.Company || '-')}</td><td>${esc(r._gen)}</td><td>${esc(r._temp || '-')}</td><td style="text-align:right">${r._age ?? '-'}</td><td>${esc(CRM_PIPE_LABEL[r._seg])}</td><td style="text-align:right">${crmFmtLakh(r._val)}</td></tr>`).join('')}
    </tbody></table></div>${list.length > 500 ? '<div style="font-size:12px;color:var(--muted);margin-top:6px">Showing the first 500.</div>' : ''}` : ''}
  </div>`;
}
function crmLpSet(what, v) {
  if (what === 'gen') crmLp.gen = v;
  else if (what === 'segs') crmLp.segs = v < 0 ? [] : (crmLp.segs.includes(v) ? crmLp.segs.filter(x => x !== v) : crmLp.segs.concat(v));
  else if (what === 'temp') crmLp.temp = crmLp.temp === v ? '' : v;
  else if (what === 'clear') crmLp = { gen: '', segs: [], temp: '' };
  crmLeadPipeRender();
}
function crmLeadPipeSel(i) { crmLpSel = (i < 0 || i === crmLpSel) ? -1 : i; crmLeadPipeRender(); }

function crmPipeOpen() {
  const can = crmPipeCanEdit();
  const ov = document.createElement('div'); ov.id = 'crmPipeOv';
  ov.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:99999;display:flex;align-items:flex-start;justify-content:center;padding:50px 16px;overflow:auto';
  ov.innerHTML = `<div style="background:var(--surface);border-radius:12px;max-width:520px;width:100%;box-shadow:0 8px 40px rgba(0,0,0,.25)">
    <div style="padding:16px 22px;border-bottom:1px solid var(--border);display:flex;justify-content:space-between;align-items:center"><div><div style="font-weight:800;font-size:16px">Approximate sale value per deal</div><div style="font-size:12px;color:var(--muted)">Type an amount as 50 L or 1.5 Cr (a plain number means Lakh; 100 Lakh = 1 Crore). Shown in Crore automatically from 100 Lakh.</div></div><button class="btn btn-secondary btn-xs" onclick="document.getElementById('crmPipeOv').remove()">✕</button></div>
    <div style="padding:16px 22px">
      ${[['Academy', 'Value per deal. Tier 1 = well-established government universities, top private universities and state universities. Tier 2 / Tier 3 = smaller universities and institutes.', [['tier1', 'Tier 1'], ['academy', 'Tier 2 / Tier 3']]], ['Enterprise', '', [['enterprise', 'Enterprise']]], ['Banks / BFSI', '', [['bfsi', 'Banks / BFSI']]], ['Defence', '', [['defence', 'Defence']]], ['Govt PSU', '', [['psu', 'Govt PSU']]], ['International', '', [['intl', 'International']]]].map(([g, note, items]) => `<div style="margin-bottom:12px">${items.length > 1 ? `<div style="font-size:13px;font-weight:800">${g}</div><div style="font-size:11px;color:var(--muted);margin:2px 0 6px;line-height:1.5">${note}</div>` : ''}${items.map(([k, l]) => `<label style="display:flex;justify-content:space-between;align-items:center;gap:12px;font-size:13px;font-weight:600;margin-bottom:8px">${l}<span><input id="crmPv_${k}" type="text" class="field-input" style="width:130px;text-align:right" value="${crmAmtStr(crmPipeVals[k])}" placeholder="0" ${can ? '' : 'disabled'}></span></label>`).join('')}</div>`).join('')}
      <label style="display:flex;gap:8px;align-items:center;font-size:12px;margin:12px 0 4px"><input id="crmPvZoho" type="checkbox" ${crmPipeUseZoho ? 'checked' : ''} ${can ? '' : 'disabled'}> Use the Zoho deal amount where a deal already has one</label>
      <div style="font-size:11px;color:var(--muted);line-height:1.6;margin-top:10px;border-top:1px solid var(--border);padding-top:10px">
        <b>How accounts are sorted:</b> names with University, Institute, College, School, Academy and similar (or a .edu / .ac.in e-mail) are education accounts. All of these are <b>Academy</b> accounts. Well-known names (IIT, IISc, IIM, NIT, AIIMS, JNU, Delhi University, state and central universities, top private universities and similar) are marked <b>Tier 1</b>; the rest are <b>Tier 2/3</b>. Army, Navy, Air Force, DRDO, HAL, BEL, ordnance and similar become <b>Defence</b>. Government companies (PSU, ONGC, NTPC, BHEL, SAIL, Indian Oil, BSNL, Railways and similar) become <b>Govt PSU</b>. Bank, Finance, Insurance, NBFC and similar become <b>Banks / BFSI</b>. Any account that looks outside India (a phone number that is not +91, a non-.in country e-mail such as .uk or .ae, a country other than India, or a country named in the description) is <b>International</b>, whatever its type. Everything else is <b>Enterprise</b>.<br>
        These figures are only a rough estimate for viewing in One View. Nothing here is sent to or changes Zoho CRM. Wrong guess? Change the Segment or the value on any row in the table. Deals with a lost stage are not counted.</div>
      ${can ? '' : '<div style="font-size:12px;color:#c0392b;margin-top:8px">Only Admin and CMO can change these values.</div>'}
      <div id="crmPvMsg" style="font-size:12px;margin-top:8px"></div>
    </div>
    <div style="padding:12px 22px;border-top:1px solid var(--border);display:flex;justify-content:flex-end;gap:8px"><button class="btn btn-secondary btn-sm" onclick="document.getElementById('crmPipeOv').remove()">Close</button>${can ? '<button class="btn btn-primary btn-sm" onclick="crmPipeSave(this)">Save</button>' : ''}</div></div>`;
  document.body.appendChild(ov);
}
async function crmPipeSave(btn) {
  const by = (typeof SESSION !== 'undefined' && SESSION && SESSION.email) || '', now = new Date().toISOString(), msg = $('crmPvMsg');
  const rows = CRM_PIPE_SEGS.map(([k]) => ({ segment: k, value_lakh: Math.max(0, crmParseAmt($('crmPv_' + k).value) || 0), updated_by: by, updated_at: now }));
  rows.push({ segment: '_use_zoho_amount', value_lakh: $('crmPvZoho').checked ? 1 : 0, updated_by: by, updated_at: now });
  if (CRM_PIPE_SEGS.some(([k]) => Number.isNaN(crmParseAmt($('crmPv_' + k).value)))) { msg.style.color = '#c0392b'; msg.textContent = 'Type amounts like 50 L or 1.5 Cr.'; return; }
  btn.disabled = true; msg.style.color = 'var(--muted)'; msg.textContent = 'Saving…';
  try {
    for (const row of rows) await crmPipeUpsert('crm_segment_values', 'segment', row);
    rows.forEach(x => { if (x.segment === '_use_zoho_amount') crmPipeUseZoho = x.value_lakh !== 0; else crmPipeVals[x.segment] = x.value_lakh; });
    crmPipeApply(CRM_T.conv.rows); crmRefresh('conv'); if ($('crmLeadPipe')) crmLeadPipeRender(); $('crmPipeOv').remove(); toast('Pipeline values saved', 'success');
  } catch (e) { msg.style.color = '#c0392b'; msg.textContent = 'Could not save: ' + e.message; btn.disabled = false; }
}

// "Lead Generator" is a custom field in Zoho. Find its real API name (field list by label, else any key named like it)
// so the column shows that field, not the user who created the record.
let crmGenKey = null;
async function crmFixGenField(rows) {
  const col = LEADS_FIELDS.find(f => f.gen); if (!col) return;
  if (!crmGenKey) {
    try {
      const token = await getToken();
      const r = await fetch(ZOHO_CRM_EDGE, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token, apikey: SUPA_KEY }, body: JSON.stringify({ action: 'get_lead_meta' }) });
      const j = await r.json();
      const f = j.success && (j.fields || []).find(x => /^lead\s*generator$/i.test(String(x.l || '').trim()));
      if (f) crmGenKey = f.a;
    } catch (_) { /* fall back below */ }
    if (!crmGenKey) {
      const keys = new Set(); (rows || []).slice(0, 300).forEach(r => Object.keys(r).forEach(x => keys.add(x)));
      crmGenKey = [...keys].find(x => /lead_?generator/i.test(x)) || null;
    }
  }
  if (crmGenKey && col.key !== crmGenKey) { col.key = crmGenKey; (rows || []).forEach(r => r.__q = null); }
}

async function crmEnsure(k, force) {
  const t = CRM_T[k], wrap = $(t.wrap); if (!wrap) return;
  if (t.loading) return;
  if (t.loaded && !force) { if (!$(`crm_${k}_body`)) crmBuild(k); crmRefresh(k); return; }
  t.loading = true;
  const msg = n => { if ($(t.wrap)) $(t.wrap).innerHTML = `<div class="loading-row"><span class="spinner"></span> Loading ${t.noun} from Zoho CRM… ${n ? n.toLocaleString('en-IN') + ' loaded' : ''}</div>`; };
  msg(0);
  try {
    let partial = '';
    if (k === 'leads') { const r = await crmLoadAll('get_leads', 'leads', msg); crmLeads = t.rows = r.rows; partial = r.partial; await crmFixGenField(r.rows); }
    else if (k === 'deals') { const r = await crmLoadAll('get_deals', 'deals', msg); crmDeals = t.rows = r.rows; partial = r.partial; }
    else {
      const d = await crmLoadAll('get_deals', 'deals', msg); crmDeals = CRM_T.deals.rows = d.rows; CRM_T.deals.loaded = true;
      let c = { rows: [], partial: '' };
      try { c = await crmLoadAll('get_converted_leads', 'leads', msg); }
      catch (e) { toast('Converted leads need the updated zoho-crm function; showing deals created from leads only.', 'error'); }
      crmConvLeads = c.rows; partial = d.partial || c.partial;
      await crmPipeLoad();
      t.rows = crmBuildConvRows(); crmPipeApply(t.rows);
    }
    t.loaded = true; t.partial = partial;
    if (partial) toast('Loaded part of the list: ' + partial, 'error');
    crmBuild(k); crmRefresh(k);
  } catch (e) {
    wrap.innerHTML = `<div class="empty-state"><div class="empty-title">Could not load ${t.noun}</div><div class="empty-sub">${esc(e.message)}</div><div style="margin-top:12px"><button onclick="crmEnsure('${k}',true)" class="btn btn-primary btn-sm">Retry</button></div></div>`;
  } finally { t.loading = false; }
}
function crmFetchLeads() { return crmEnsure('leads', true); }
function crmFetchDeals() { return crmEnsure('deals', true); }
function crmRefreshAll() { CRM_T.leads.loaded = CRM_T.deals.loaded = CRM_T.conv.loaded = false; return crmEnsure(crmTab, true); }

// ── Page render ───────────────────────────────────────────────────
async function loadCRM() { crmTab = 'leads'; renderCRMPage(); await crmEnsure('leads'); }
function renderCRMPage() {
  ['leads', 'deals', 'conv'].forEach(t => {
    const el = $('crmTab_' + t); if (el) el.classList.toggle('active', t === crmTab);
    const pg = $('crmPane_' + t); if (pg) pg.style.display = t === crmTab ? 'block' : 'none';
  });
}
function crmSetTab(tab) { crmTab = tab; renderCRMPage(); crmEnsure(tab); }

// ── Detail panels ─────────────────────────────────────────────────
function crmShowLeadDetail(id) {
  // Try cache first, then search all loaded leads
  const lead = crmLeads.find(l => String(l.id) === String(id)) || crmConvLeads.find(l => String(l.id) === String(id));
  if (!lead) { toast('Lead data not found — please refresh.', 'error'); return; }
  const overlay = document.createElement('div');
  overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.55);z-index:99999;display:flex;align-items:center;justify-content:center;padding:20px';
  let rows = LEADS_FIELDS.map(f => {
    let val = lead[f.key];
    const display = f.render ? f.render(val) : (val == null ? '-' : String(val));
    return `<tr><td style="font-size:12px;font-weight:600;color:var(--muted);padding:8px 12px;border-bottom:1px solid var(--border);white-space:nowrap;width:200px">${f.label}</td>
      <td style="font-size:13px;padding:8px 12px;border-bottom:1px solid var(--border)">${display||'-'}</td></tr>`;
  }).join('');
  overlay.innerHTML = `<div style="background:var(--surface);border-radius:14px;max-width:680px;width:100%;max-height:88vh;overflow-y:auto;box-shadow:0 8px 40px rgba(0,0,0,0.25)">
    <div style="padding:16px 20px;border-bottom:1px solid var(--border);display:flex;align-items:center;justify-content:space-between;position:sticky;top:0;background:var(--surface)">
      <div style="font-size:15px;font-weight:700">${esc(lead.Full_Name||lead.Last_Name||'Lead')}</div>
      <div style="display:flex;gap:8px;align-items:center"><button class="btn btn-primary btn-sm" onclick="this.closest('[style*=fixed]').remove();crmUpdOpen('Leads','${esc(String(lead.id))}',${esc(JSON.stringify(lead.Full_Name||lead.Last_Name||'Lead'))})">+ Add update</button>
      <button onclick="this.closest('[style*=fixed]').remove()" style="background:none;border:none;font-size:20px;cursor:pointer;color:var(--muted)">✕</button></div>
    </div>
    <table style="width:100%">${rows}</table>
  </div>`;
  overlay.onclick = e => { if(e.target===overlay) overlay.remove(); };
  document.body.appendChild(overlay);
}

function crmShowDealDetail(id) {
  const deal = crmDeals.find(d => String(d.id) === String(id));
  if (!deal) { toast('Deal data not found — please refresh.', 'error'); return; }
  const overlay = document.createElement('div');
  overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.55);z-index:99999;display:flex;align-items:center;justify-content:center;padding:20px';
  let rows = DEALS_FIELDS.map(f => {
    let val = deal[f.key];
    const display = f.render ? f.render(val) : (val == null ? '-' : String(val));
    return `<tr><td style="font-size:12px;font-weight:600;color:var(--muted);padding:8px 12px;border-bottom:1px solid var(--border);white-space:nowrap;width:220px">${f.label}</td>
      <td style="font-size:13px;padding:8px 12px;border-bottom:1px solid var(--border)">${display||'-'}</td></tr>`;
  }).join('');
  overlay.innerHTML = `<div style="background:var(--surface);border-radius:14px;max-width:680px;width:100%;max-height:88vh;overflow-y:auto;box-shadow:0 8px 40px rgba(0,0,0,0.25)">
    <div style="padding:16px 20px;border-bottom:1px solid var(--border);display:flex;align-items:center;justify-content:space-between;position:sticky;top:0;background:var(--surface)">
      <div style="font-size:15px;font-weight:700">${esc(deal.Deal_Name||'Deal')}</div>
      <div style="display:flex;gap:8px;align-items:center"><button class="btn btn-primary btn-sm" onclick="this.closest('[style*=fixed]').remove();crmUpdOpen('Deals','${esc(String(deal.id))}',${esc(JSON.stringify(deal.Deal_Name||'Deal'))})">+ Add update</button>
      <button onclick="this.closest('[style*=fixed]').remove()" style="background:none;border:none;font-size:20px;cursor:pointer;color:var(--muted)">✕</button></div>
    </div>
    <table style="width:100%">${rows}</table>
  </div>`;
  overlay.onclick = e => { if(e.target===overlay) overlay.remove(); };
  document.body.appendChild(overlay);
}

function crmShowConvDetail(id) {
  const r = CRM_T.conv.rows.find(x => String(x.id) === String(id)); if (!r) return;
  if (r._deal) crmShowDealDetail(r._deal.id); else if (r._lead) crmShowLeadDetail(r._lead.id);
}
function crmExportConvExcel() {
  const t = CRM_T.conv, rows = t.filtered.length || t.q || t.from || t.to ? t.filtered : t.rows;
  const ws = XLSX.utils.aoa_to_sheet([t.fields.map(f => f.label), ...rows.map(r => t.fields.map(f => crmCell(r, f)))]);
  ws['!cols'] = t.fields.map(() => ({ wch: 22 }));
  const out = XLSX.write({ SheetNames: ['Converted'], Sheets: { Converted: ws } }, { bookType: 'xlsx', type: 'binary' });
  const buf = new ArrayBuffer(out.length), v = new Uint8Array(buf);
  for (let i = 0; i < out.length; i++) v[i] = out.charCodeAt(i) & 0xFF;
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([buf], { type: 'application/octet-stream' }));
  a.download = 'CRM_Converted_Leads_' + new Date().toISOString().slice(0, 10) + '.xlsx';
  document.body.appendChild(a); a.click(); document.body.removeChild(a); setTimeout(() => URL.revokeObjectURL(a.href), 1500);
  toast('Converted leads exported.');
}

// ── Download leads by date: every field Zoho returns, in Excel ──────
// Columns are the fields the leads actually carry (Zoho's own labels from the field list), most-used first,
// dates as real Excel dates, plus a Summary sheet. Uses the leads already loaded from Zoho; nothing is written to Zoho.
let crmLeadMetaCache = null;
async function crmLeadMeta() {
  if (crmLeadMetaCache) return crmLeadMetaCache;
  try {
    const token = await getToken();
    const r = await fetch(ZOHO_CRM_EDGE, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token, apikey: SUPA_KEY }, body: JSON.stringify({ action: 'get_lead_meta' }) });
    const j = await r.json();
    if (j.success && Array.isArray(j.fields)) crmLeadMetaCache = j.fields.map(f => ({ a: f.a, l: f.l }));
  } catch (_) { /* labels fall back to the field names */ }
  return crmLeadMetaCache || [];
}
const CRM_DL_FIRST = ['Salutation', 'Full_Name', 'First_Name', 'Last_Name', 'Company', 'Designation', 'Email', 'Secondary_Email', 'Phone', 'Mobile', 'Phone_2', 'Website',
  'Lead_Source', 'SP_Source', 'Lead_Status', 'Rating', 'Owner', '__GEN__', 'Customer_Segment', 'Industry', 'No_of_Employees', 'Annual_Revenue',
  'Street', 'City', 'State', 'Zip_Code', 'Country', 'Description', 'Message', 'Average_Time_Spent_Minutes', 'Tag',
  'Created_Time', 'Created_By', 'Modified_Time', 'Modified_By', 'Last_Activity_Time', 'Converted__s', 'Converted_Date_Time'];
const CRM_DL_DATEF = [['Created_Time', 'Created date'], ['Modified_Time', 'Last modified date']];
let crmDl = { from: '', to: '', df: 'Created_Time', useFilters: false };

async function crmLeadDlOpen() {
  const t = CRM_T.leads;
  if (!t.loaded) { toast('Loading leads from Zoho first…'); await crmEnsure('leads'); if (!t.loaded) return; }
  if (!crmDl.from && !crmDl.to) {
    if (t.from || t.to) { crmDl.from = t.from; crmDl.to = t.to; crmDl.df = t.df; }
    else { const n = new Date(); crmDl.from = crmDateKey(new Date(n.getFullYear(), n.getMonth(), 1).getTime()); crmDl.to = crmDateKey(n.getTime()); }
  }
  document.getElementById('crmDlOv')?.remove();
  const ov = document.createElement('div'); ov.id = 'crmDlOv';
  ov.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.5);z-index:99999;display:flex;align-items:center;justify-content:center;padding:20px';
  ov.onclick = e => { if (e.target === ov) ov.remove(); };
  ov.innerHTML = `<div style="background:var(--surface);border-radius:14px;width:100%;max-width:520px;box-shadow:0 10px 40px rgba(0,0,0,.25)">
    <div style="padding:16px 20px;border-bottom:1px solid var(--border);display:flex;justify-content:space-between;align-items:center">
      <div><div style="font-size:16px;font-weight:800">Download leads (Excel)</div><div style="font-size:12px;color:var(--muted);margin-top:2px">Every field from Zoho CRM, for the dates you choose</div></div>
      <button onclick="document.getElementById('crmDlOv').remove()" style="background:none;border:none;font-size:20px;cursor:pointer;color:var(--muted)">✕</button></div>
    <div style="padding:16px 20px">
      <label class="field-label">Dates are</label>
      <select id="crmDlDf" class="field-select" onchange="crmDl.df=this.value;crmDlCount()" style="margin-bottom:12px">${CRM_DL_DATEF.map(([v, l]) => `<option value="${v}"${v === crmDl.df ? ' selected' : ''}>${l}</option>`).join('')}</select>
      <div style="display:flex;gap:10px">
        <label style="flex:1;font-size:12px;color:var(--muted)">From<input id="crmDlFrom" type="date" class="field-input" value="${crmDl.from}" onchange="crmDl.from=this.value;crmDlCount()" style="margin-top:3px"></label>
        <label style="flex:1;font-size:12px;color:var(--muted)">To<input id="crmDlTo" type="date" class="field-input" value="${crmDl.to}" onchange="crmDl.to=this.value;crmDlCount()" style="margin-top:3px"></label>
      </div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px">
        ${[['today', 'Today'], ['7', 'Last 7 days'], ['month', 'This month'], ['last', 'Last month'], ['quarter', 'This quarter'], ['fy', 'This FY'], ['lastfy', 'Last FY'], ['all', 'All dates']].map(([v, l]) => `<button class="btn btn-secondary btn-xs" onclick="crmDlPreset('${v}')">${l}</button>`).join('')}
      </div>
      <label style="display:flex;gap:8px;align-items:flex-start;font-size:13px;margin-top:14px;cursor:pointer"><input id="crmDlUseF" type="checkbox" ${crmDl.useFilters ? 'checked' : ''} onchange="crmDl.useFilters=this.checked;crmDlCount()" style="margin-top:3px">
        <span>Only leads matching the table's other filters too (search, SP Source and column filters)</span></label>
      <div id="crmDlInfo" style="margin-top:14px;padding:10px 12px;border-radius:8px;background:var(--surface2);font-size:13px"></div>
    </div>
    <div style="padding:12px 20px;border-top:1px solid var(--border);display:flex;gap:8px;justify-content:flex-end">
      <button class="btn btn-secondary btn-sm" onclick="document.getElementById('crmDlOv').remove()">Cancel</button>
      <button id="crmDlGo" class="btn btn-primary btn-sm" onclick="crmLeadDlGo(this)">Download Excel</button></div></div>`;
  document.body.appendChild(ov);
  crmDlCount();
}
function crmDlPreset(p) {
  const n = new Date(), iso = d => crmDateKey(d.getTime()), fyStart = n.getMonth() >= 3 ? n.getFullYear() : n.getFullYear() - 1;
  let a = null, b = null;
  if (p === 'today') { a = b = n; }
  else if (p === '7') { a = new Date(n.getTime() - 6 * 864e5); b = n; }
  else if (p === 'month') { a = new Date(n.getFullYear(), n.getMonth(), 1); b = n; }
  else if (p === 'last') { a = new Date(n.getFullYear(), n.getMonth() - 1, 1); b = new Date(n.getFullYear(), n.getMonth(), 0); }
  else if (p === 'quarter') { const q = Math.floor(((n.getMonth() + 9) % 12) / 3), m0 = (3 + q * 3) % 12, y0 = m0 >= 3 ? fyStart : fyStart + 1; a = new Date(y0, m0, 1); b = n; }   // FY quarters: Apr-Jun, Jul-Sep, Oct-Dec, Jan-Mar
  else if (p === 'fy') { a = new Date(fyStart, 3, 1); b = n; }
  else if (p === 'lastfy') { a = new Date(fyStart - 1, 3, 1); b = new Date(fyStart, 2, 31); }
  crmDl.from = a ? iso(a) : ''; crmDl.to = b ? iso(b) : '';
  $('crmDlFrom').value = crmDl.from; $('crmDlTo').value = crmDl.to; crmDlCount();
}
function crmDlRows() {
  const t = CRM_T.leads, base = crmDl.useFilters ? crmRowsFiltered('leads') : t.rows;
  // the table's own date filter is replaced by the dates chosen here
  const rows = crmDl.useFilters && (t.from || t.to) ? (() => { const sv = [t.from, t.to]; t.from = t.to = ''; const r = crmRowsFiltered('leads'); [t.from, t.to] = sv; return r; })() : base;
  return rows.filter(r => { const d = crmDateKey(r[crmDl.df]); if (!crmDl.from && !crmDl.to) return true; if (!d) return false; return (!crmDl.from || d >= crmDl.from) && (!crmDl.to || d <= crmDl.to); });
}
function crmDlCount() {
  const el = $('crmDlInfo'); if (!el) return;
  const bad = crmDl.from && crmDl.to && crmDl.from > crmDl.to, n = bad ? 0 : crmDlRows().length, t = CRM_T.leads;
  el.innerHTML = bad ? '<span style="color:#c0392b">The From date is after the To date.</span>'
    : `<b>${n.toLocaleString('en-IN')}</b> lead${n === 1 ? '' : 's'} ${crmDl.from || crmDl.to ? 'in this range' : 'in total'}, with every field Zoho returns as columns, plus a Summary sheet.${t.partial ? `<div style="color:#B45309;margin-top:6px">Only part of the lead list could be loaded from Zoho (${esc(t.partial)}), so the file may be missing older leads.</div>` : ''}`;
  $('crmDlGo').disabled = bad || !n;
}
function crmDlLabelOf(meta) {
  const m = {}; meta.forEach(f => { if (f.a) m[f.a] = String(f.l || '').trim(); });
  return k => m[k] || (k === 'id' ? 'Zoho Record ID' : k === 'Full_Name' ? 'Full Name' : k.replace(/__s$/, '').replace(/_/g, ' ').replace(/\s+/g, ' ').trim());
}
function crmDlVal(v) {
  if (v == null || v === '') return '';
  if (typeof v === 'boolean') return v ? 'Yes' : 'No';
  if (typeof v === 'number') return v;
  if (Array.isArray(v)) return v.map(x => x && typeof x === 'object' ? (x.name || x.display_value || x.value || '') : String(x)).filter(Boolean).join('; ');
  if (typeof v === 'object') return v.name || v.display_value || v.value || v.full_name || '';
  const s = String(v);
  if (/^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(s)) { const d = new Date(s); if (!isNaN(d)) return d; }
  if (/^\d{4}-\d\d-\d\d$/.test(s)) { const [y, m, dd] = s.split('-').map(Number); return new Date(y, m - 1, dd); }
  return s.length > 32000 ? s.slice(0, 32000) + '…' : s;
}
async function crmLeadDlGo(btn) {
  const rows = crmDlRows(); if (!rows.length) return;
  btn.disabled = true; btn.textContent = 'Preparing…';
  try {
    const meta = await crmLeadMeta(), label = crmDlLabelOf(meta);
    // every field present in these leads (skip Zoho's internal "$" fields and One View's own helpers)
    const present = new Set();
    rows.forEach(r => Object.keys(r).forEach(k => { if (!/^[$_]/.test(k) && k !== '__q') present.add(k); }));
    const gen = crmGenKey && present.has(crmGenKey) ? crmGenKey : null;
    const first = CRM_DL_FIRST.map(k => k === '__GEN__' ? gen : k).filter(k => k && present.has(k));
    const metaOrder = meta.map(f => f.a).filter(k => k && present.has(k) && !first.includes(k));
    const rest = [...present].filter(k => !first.includes(k) && !metaOrder.includes(k)).sort();
    const keys = [...first, ...metaOrder, ...rest.filter(k => k !== 'id'), ...(present.has('id') ? ['id'] : [])];   // Zoho Record ID last
    // user and lookup fields: name in the column, plus an e-mail column when Zoho gives one (Owner, Created By, ...)
    const withMail = keys.filter(k => rows.some(r => r[k] && typeof r[k] === 'object' && !Array.isArray(r[k]) && r[k].email));
    const cols = []; keys.forEach(k => { cols.push({ k, h: label(k) }); if (withMail.includes(k)) cols.push({ k, h: label(k) + ' Email', mail: 1 }); });
    const seen = {}; cols.forEach(c => { const n = (seen[c.h] = (seen[c.h] || 0) + 1); if (n > 1) c.h += ' (' + c.k + ')'; });
    const sorted = rows.slice().sort((a, b) => String(b[crmDl.df] || '').localeCompare(String(a[crmDl.df] || '')));
    const aoa = [cols.map(c => c.h), ...sorted.map(r => cols.map(c => c.mail ? (r[c.k] && r[c.k].email) || '' : crmDlVal(r[c.k])))];
    const ws = XLSX.utils.aoa_to_sheet(aoa, { cellDates: true });
    // date formats, column widths, filter buttons on the header row
    const range = XLSX.utils.decode_range(ws['!ref']);
    for (let C = 0; C <= range.e.c; C++) for (let R = 1; R <= range.e.r; R++) {
      const cell = ws[XLSX.utils.encode_cell({ r: R, c: C })];
      if (cell && cell.t === 'd') { const v = cell.v; cell.z = v.getHours() || v.getMinutes() ? 'dd-mmm-yyyy hh:mm' : 'dd-mmm-yyyy'; }
    }
    ws['!cols'] = cols.map((c, i) => { let w = c.h.length; for (let R = 1; R < Math.min(aoa.length, 400); R++) { const v = aoa[R][i]; const l = v instanceof Date ? 17 : String(v).length; if (l > w) w = l; } return { wch: Math.min(Math.max(w + 2, 10), 60) }; });
    ws['!autofilter'] = { ref: ws['!ref'] };
    // Summary sheet
    const dfLabel = (CRM_DL_DATEF.find(x => x[0] === crmDl.df) || [, 'Date'])[1];
    const f = v => v ? new Date(v + 'T00:00:00').toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '';
    const count = (key, title) => {
      if (!key || !present.has(key)) return [];
      const m = {}; rows.forEach(r => { const v = crmDlVal(r[key]); const s = v instanceof Date ? '' : String(v || '').trim() || '(blank)'; m[s] = (m[s] || 0) + 1; });
      return [[], [title, 'Leads'], ...Object.entries(m).sort((a, b) => b[1] - a[1])];
    };
    const sum = [['QNu Labs leads export'], [], ['Dates', `${dfLabel}: ${crmDl.from || crmDl.to ? (f(crmDl.from) || 'start') + ' to ' + (f(crmDl.to) || 'today') : 'all dates'}`],
      ['Other table filters applied', crmDl.useFilters ? 'Yes' : 'No'], ['Leads', rows.length], ['Columns', cols.length],
      ['Downloaded', new Date().toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) + (typeof SESSION !== 'undefined' && SESSION && SESSION.email ? ' by ' + SESSION.email : '')],
      ['Source', 'Zoho CRM, as loaded in One View'],
      ...count('Lead_Source', 'By Lead Source'), ...count('SP_Source', 'By SP Source'), ...count('Lead_Status', 'By Lead Status'),
      ...count('Customer_Segment', 'By Customer Segment'), ...count('Owner', 'By Lead Owner'), ...count(gen, 'By Lead Generator')];
    const ws2 = XLSX.utils.aoa_to_sheet(sum); ws2['!cols'] = [{ wch: 34 }, { wch: 46 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Leads'); XLSX.utils.book_append_sheet(wb, ws2, 'Summary');
    const name = 'QNu_Leads_' + (crmDl.from || crmDl.to ? (crmDl.from || 'start') + '_to_' + (crmDl.to || crmDateKey(Date.now())) : 'all_dates') + '.xlsx';
    XLSX.writeFile(wb, name, { cellDates: true });
    toast(`${rows.length.toLocaleString('en-IN')} leads downloaded with ${cols.length} columns`, 'success');
    document.getElementById('crmDlOv')?.remove();
  } catch (e) { toast('Could not make the file: ' + e.message, 'error'); btn.disabled = false; btn.textContent = 'Download Excel'; }
}

// ── Export ────────────────────────────────────────────────────────
function crmExportLeadsExcel() {
  const filtered = crmGetFilteredLeads();
  const headers = LEADS_FIELDS.map(f => f.label);
  const rows = filtered.map(lead =>
    LEADS_FIELDS.map(f => {
      let val = lead[f.key];
      if (typeof val === 'object' && val !== null) val = val.name || '';
      return val == null ? '' : String(val);
    })
  );
  const ws = XLSX.utils.aoa_to_sheet([headers, ...rows]);
  ws['!cols'] = headers.map(() => ({ wch: 20 }));
  const wb = { SheetNames:['Leads'], Sheets:{ Leads: ws } };
  const out = XLSX.write(wb, { bookType:'xlsx', type:'binary' });
  const buf = new ArrayBuffer(out.length);
  const view = new Uint8Array(buf);
  for (let i=0; i<out.length; i++) view[i] = out.charCodeAt(i) & 0xFF;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([buf], { type:'application/octet-stream' }));
  a.download = 'CRM_Leads_' + new Date().toISOString().slice(0,10) + '.xlsx';
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(a.href), 1500);
  toast('Leads exported.');
}

function crmExportDealsExcel() {
  const filtered = crmGetFilteredDeals();
  const headers = DEALS_FIELDS.map(f => f.label);
  const rows = filtered.map(deal =>
    DEALS_FIELDS.map(f => {
      let val = deal[f.key];
      if (typeof val === 'object' && val !== null) val = val.name || '';
      return val == null ? '' : String(val);
    })
  );
  const ws = XLSX.utils.aoa_to_sheet([headers, ...rows]);
  ws['!cols'] = headers.map(() => ({ wch: 20 }));
  const wb = { SheetNames:['Deals'], Sheets:{ Deals: ws } };
  const out = XLSX.write(wb, { bookType:'xlsx', type:'binary' });
  const buf = new ArrayBuffer(out.length);
  const view = new Uint8Array(buf);
  for (let i=0; i<out.length; i++) view[i] = out.charCodeAt(i) & 0xFF;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([buf], { type:'application/octet-stream' }));
  a.download = 'CRM_Deals_' + new Date().toISOString().slice(0,10) + '.xlsx';
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(a.href), 1500);
  toast('Deals exported.');
}


// ── Analytics page loader (called from app-core.js showPage) ──────
async function loadAnalyticsPage() {
  const wrap = $('crmAnalyticsPane');
  if (!wrap) return;
  if (typeof anxBuild === 'function') { anxBuild(); if (_anxTab !== 'wp') anxTab(_anxTab); }
  wrap.innerHTML = '<div class="loading-row"><span class="spinner"></span> Loading analytics...</div>';
  try {
    wpDownloads = await sbFetch('whitepaper_downloads?order=downloaded_at.desc&select=*') || [];
    renderWPAnalytics();
  } catch(e) {
    wrap.innerHTML = `<div class="empty-state"><div class="empty-title">Could not load</div><div class="empty-sub">${esc(e.message)}</div></div>`;
  }
}

// ── Analytics (Whitepaper Downloads) ─────────────────────────────
let wpDownloads = [], wpAnalyticsExpanded = null;

async function crmLoadAnalytics() {
  const wrap = $('crmAnalyticsPane'); if (!wrap) return;
  wrap.innerHTML = '<div class="loading-row"><span class="spinner"></span> Loading analytics...</div>';
  try {
    const rows = await sbFetch('whitepaper_downloads?order=downloaded_at.desc&select=*') || [];
    wpDownloads = rows;
    renderWPAnalytics();
  } catch(e) { wrap.innerHTML = `<div class="empty-state"><div class="empty-title">Error</div><div class="empty-sub">${esc(e.message)}</div></div>`; }
}

function renderWPAnalytics() {
  const wrap = $('crmAnalyticsPane'); if (!wrap) return;
  if (!wpDownloads.length) {
    wrap.innerHTML = '<div class="empty-state"><div class="empty-icon"></div><div class="empty-title">No downloads yet</div><div class="empty-sub">Downloads will appear here once users submit the whitepaper form.</div></div>';
    return;
  }
  // Group by whitepaper title
  const grouped = {};
  wpDownloads.forEach(d => {
    const t = d.whitepaper_title || 'Unknown';
    if (!grouped[t]) grouped[t] = [];
    grouped[t].push(d);
  });
  const sorted = Object.entries(grouped).sort((a,b) => b[1].length - a[1].length);
  let h = `<div style="display:flex;justify-content:flex-end;margin-bottom:12px">
    <button onclick="wpExportAllExcel()" class="btn btn-secondary btn-sm">Export All to Excel</button>
  </div>`;
  sorted.forEach(([title, dls]) => {
    const isOpen = wpAnalyticsExpanded === title;
    const last = formatDate(dls[0]?.downloaded_at);
    h += `<div style="border:1px solid var(--border);border-radius:10px;margin-bottom:10px;overflow:hidden">
      <div onclick="wpToggleAnalytics('${esc(title).replace(/'/g,"\\'")}',this)" style="display:flex;align-items:center;justify-content:space-between;padding:14px 16px;cursor:pointer;background:var(--surface);transition:background 0.15s">
        <div>
          <div style="font-size:14px;font-weight:700">${esc(title)}</div>
          <div style="font-size:11px;color:var(--muted);margin-top:2px">Last download: ${last}</div>
        </div>
        <div style="display:flex;align-items:center;gap:12px">
          <div style="background:var(--accent);color:#fff;border-radius:20px;padding:4px 14px;font-size:13px;font-weight:700">${dls.length} download${dls.length!==1?'s':''}</div>
          <span style="font-size:16px;transition:transform 0.2s">${isOpen?'▲':'▼'}</span>
        </div>
      </div>
      ${isOpen ? `<div style="padding:0 0 12px">
        <table style="width:100%"><thead><tr>
          <th>#</th><th>Name</th><th>Company</th><th>Designation</th><th>Email</th><th>Phone</th><th>How Heard</th><th>Date</th>
        </tr></thead><tbody>
        ${dls.map((d,i) => `<tr>
          <td class="td-num">${i+1}</td>
          <td style="font-weight:600">${esc(d.full_name||'-')}</td>
          <td>${esc(d.company||'-')}</td>
          <td>${esc(d.designation||'-')}</td>
          <td><a href="mailto:${esc(d.email||'')}" style="color:var(--accent)">${esc(d.email||'-')}</a></td>
          <td>${esc(d.phone||'-')}</td>
          <td>${esc(d.how_heard||'-')}</td>
          <td>${formatDate(d.downloaded_at)}</td>
        </tr>`).join('')}
        </tbody></table>
        <div style="padding:8px 16px">
          <button onclick="wpExportTitleExcel('${esc(title).replace(/'/g,"\\'")}',event)" class="btn btn-secondary btn-xs">Export this whitepaper</button>
        </div>
      </div>` : ''}
    </div>`;
  });
  wrap.innerHTML = h;
}

function wpToggleAnalytics(title) {
  wpAnalyticsExpanded = wpAnalyticsExpanded === title ? null : title;
  renderWPAnalytics();
}

function wpExportAllExcel() {
  if (!wpDownloads.length) { toast('No data to export','error'); return; }
  const rows = wpDownloads.map(d => ({ 'Whitepaper':d.whitepaper_title||'', 'Name':d.full_name||'', 'Company':d.company||'', 'Designation':d.designation||'', 'Email':d.email||'', 'Phone':d.phone||'', 'How Heard':d.how_heard||'', 'Date':formatDate(d.downloaded_at) }));
  const ws = XLSX.utils.json_to_sheet(rows);
  const _wb={SheetNames:['Downloads'],Sheets:{}}; _wb.Sheets['Downloads']=ws;
  const _o=XLSX.write(_wb,{bookType:'xlsx',type:'binary'}),_b=new ArrayBuffer(_o.length),_v=new Uint8Array(_b);
  for(let i=0;i<_o.length;i++) _v[i]=_o.charCodeAt(i)&0xFF;
  const _a=document.createElement('a'); _a.href=URL.createObjectURL(new Blob([_b],{type:'application/octet-stream'})); _a.download='Whitepaper_Downloads_'+new Date().toISOString().slice(0,10)+'.xlsx';
  document.body.appendChild(_a); _a.click(); document.body.removeChild(_a); setTimeout(()=>URL.revokeObjectURL(_a.href),1500);
  toast('All downloads exported.');
}

function wpExportTitleExcel(title, e) {
  if(e) e.stopPropagation();
  const rows = wpDownloads.filter(d=>d.whitepaper_title===title).map(d=>({'Name':d.full_name||'','Company':d.company||'','Designation':d.designation||'','Email':d.email||'','Phone':d.phone||'','How Heard':d.how_heard||'','Date':formatDate(d.downloaded_at)}));
  if (!rows.length) { toast('No data','error'); return; }
  const ws=XLSX.utils.json_to_sheet(rows);
  const _wb={SheetNames:['Downloads'],Sheets:{}}; _wb.Sheets['Downloads']=ws;
  const _o=XLSX.write(_wb,{bookType:'xlsx',type:'binary'}),_b=new ArrayBuffer(_o.length),_v=new Uint8Array(_b);
  for(let i=0;i<_o.length;i++) _v[i]=_o.charCodeAt(i)&0xFF;
  const _a=document.createElement('a'); _a.href=URL.createObjectURL(new Blob([_b],{type:'application/octet-stream'})); _a.download=title.replace(/[^a-z0-9]/gi,'_').slice(0,40)+'_Downloads.xlsx';
  document.body.appendChild(_a); _a.click(); document.body.removeChild(_a); setTimeout(()=>URL.revokeObjectURL(_a.href),1500);
  toast('Exported.');
}


// ── Upload Leads page (sub-item of CRM) ──────────────────────────
async function loadUploadLeads() {
  // Load cards and render into the upload-leads page
  try {
    bizCards = await sbFetch('business_cards?order=created_at.desc&select=*') || [];
  } catch(e) { bizCards = []; }
  const wrap = $('crmCardsPane2');
  if (!wrap) return;
  // Temporarily point renderBusinessCards at crmCardsPane2
  const orig = $('crmCardsPane');
  if (orig) orig.id = '_crmCardsPane_hidden';
  wrap.id = 'crmCardsPane';
  renderBusinessCards();
  wrap.id = 'crmCardsPane2';
  if (orig) orig.id = 'crmCardsPane';
}

/* ═══════════════════════════════════════════════════
   BUSINESS CARD SCANNER
═══════════════════════════════════════════════════ */

let bizCards = [], currentEventName = '', bizScanSession = null;

async function loadBusinessCards() {
  const wrap = $('crmCardsPane'); if (!wrap) return;
  try {
    bizCards = await sbFetch('business_cards?order=created_at.desc&select=*') || [];
    renderBusinessCards();
  } catch(e) { console.error('Cards load error:', e); }
}

function renderBusinessCards() {
  const wrap = $('crmCardsPane'); if (!wrap) return;
  let h = `<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:16px;flex-wrap:wrap;gap:8px">
    <div style="font-size:13px;color:var(--muted)">${bizCards.length} card(s) scanned</div>
    <div style="display:flex;gap:8px;flex-wrap:wrap">
      <button onclick="luxOpen()" class="btn btn-secondary btn-sm">Import leads from Excel</button>
      <button onclick="luxLogOpen()" class="btn btn-secondary btn-sm">Upload activity log</button>
      <button onclick="bizCardsExportExcel()" class="btn btn-secondary btn-sm">Export Excel</button>
      <button onclick="bizStartScan()" class="btn btn-primary btn-sm">+ Add Cards</button>
    </div>
  </div>`;
  if (!bizCards.length) {
    h += '<div class="empty-state"><div class="empty-icon"></div><div class="empty-title">No cards scanned yet</div><div class="empty-sub">Click "Add Cards" to scan or upload business cards.</div></div>';
  } else {
    h += '<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:12px">';
    bizCards.forEach(c => {
      const statusColor = c.crm_status==='synced'?'#10B981':c.crm_status==='failed'?'#EF4444':'#F59E0B';
      h += `<div style="background:var(--surface);border:1.5px solid var(--border);border-radius:12px;padding:14px;cursor:pointer" onclick="bizShowCard(${c.id})">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px">
          <span style="font-size:10px;font-weight:700;color:${statusColor};background:${statusColor}22;border:1px solid ${statusColor}44;border-radius:10px;padding:2px 8px;text-transform:uppercase">${c.crm_status||'pending'}</span>
          ${c.event_name?`<span style="font-size:10px;color:var(--muted);font-style:italic">${esc(c.event_name)}</span>`:''}
        </div>
        <div style="font-size:14px;font-weight:700;margin-bottom:2px">${esc(c.full_name||'Unknown')}</div>
        <div style="font-size:12px;color:var(--accent);font-weight:600">${esc(c.designation||'')}</div>
        <div style="font-size:12px;color:var(--muted)">${esc(c.company||'')}</div>
        <div style="font-size:11px;color:var(--muted);margin-top:4px">${esc(c.email||'')}${c.phone?' · '+esc(c.phone):''}</div>
        <div style="font-size:10px;color:var(--muted);margin-top:6px">${formatDate(c.created_at)}</div>
      </div>`;
    });
    h += '</div>';
  }
  wrap.innerHTML = h;
}

// ── Start scan session ────────────────────────────────────────────
function bizStartScan() {
  const overlay = document.createElement('div');
  overlay.id = 'bizScanOverlay';
  overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.6);z-index:99999;display:flex;align-items:center;justify-content:center;padding:20px';
  overlay.innerHTML = `<div style="background:var(--surface);border-radius:14px;max-width:460px;width:100%;box-shadow:0 8px 40px rgba(0,0,0,0.3);overflow:hidden">
    <div style="padding:20px 24px;border-bottom:1px solid var(--border);display:flex;align-items:center;justify-content:space-between">
      <div style="font-size:16px;font-weight:700">Add Business Cards</div>
      <button onclick="document.getElementById('bizScanOverlay').remove()" style="background:none;border:none;font-size:20px;cursor:pointer;color:var(--muted)">✕</button>
    </div>
    <div style="padding:20px 24px">
      <!-- Event name question -->
      <div style="background:#EFF6FF;border:1.5px solid #BFDBFE;border-radius:10px;padding:14px;margin-bottom:16px">
        <div style="font-size:13px;font-weight:700;color:#1D4ED8;margin-bottom:8px"> Are these cards from an event?</div>
        <div style="display:flex;gap:8px;margin-bottom:8px">
          <button onclick="bizEventYes()" id="bizEvtYesBtn" class="btn btn-secondary btn-sm">Yes, from an event</button>
          <button onclick="bizEventNo()" id="bizEvtNoBtn" class="btn btn-secondary btn-sm">No, general scan</button>
        </div>
        <div id="bizEventNameRow" style="display:none;margin-top:8px">
          <input type="text" id="bizEventNameInput" class="field-input" placeholder="Event name (e.g. CyberSec Summit 2026)" style="width:100%;box-sizing:border-box"/>
        </div>
      </div>
      <!-- Upload options -->
      <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:10px">
        <div onclick="bizTriggerCamera()" style="border:2px dashed var(--border);border-radius:10px;padding:20px 10px;text-align:center;cursor:pointer;transition:all 0.15s" onmouseover="this.style.borderColor='var(--accent)'" onmouseout="this.style.borderColor='var(--border)'">
          <div style="font-size:28px;margin-bottom:6px"></div>
          <div style="font-size:12px;font-weight:700">Take Photo</div>
          <div style="font-size:10px;color:var(--muted)">Use camera</div>
        </div>
        <div onclick="bizTriggerUpload()" style="border:2px dashed var(--border);border-radius:10px;padding:20px 10px;text-align:center;cursor:pointer;transition:all 0.15s" onmouseover="this.style.borderColor='var(--accent)'" onmouseout="this.style.borderColor='var(--border)'">
          <div style="font-size:28px;margin-bottom:6px"></div>
          <div style="font-size:12px;font-weight:700">Upload Photo</div>
          <div style="font-size:10px;color:var(--muted)">From gallery</div>
        </div>
        <div onclick="bizTriggerExcel()" style="border:2px dashed var(--border);border-radius:10px;padding:20px 10px;text-align:center;cursor:pointer;transition:all 0.15s" onmouseover="this.style.borderColor='var(--accent)'" onmouseout="this.style.borderColor='var(--border)'">
          <div style="font-size:28px;margin-bottom:6px"></div>
          <div style="font-size:12px;font-weight:700">Excel Import</div>
          <div style="font-size:10px;color:var(--muted)">Bulk upload</div>
        </div>
      </div>
      <input type="file" id="bizCameraInput" accept="image/*" capture="environment" style="display:none" onchange="bizProcessImage(this)"/>
      <input type="file" id="bizUploadInput" accept="image/*" style="display:none" onchange="bizProcessImage(this)"/>
      <input type="file" id="bizExcelInput" accept=".xlsx,.xls,.csv" style="display:none" onchange="bizProcessExcel(this)"/>
    </div>
  </div>`;
  document.body.appendChild(overlay);
}

function bizEventYes() {
  document.getElementById('bizEventNameRow').style.display = 'block';
  document.getElementById('bizEvtYesBtn').style.background = 'var(--accent)';
  document.getElementById('bizEvtYesBtn').style.color = '#fff';
  document.getElementById('bizEvtNoBtn').style.background = '';
  document.getElementById('bizEvtNoBtn').style.color = '';
}
function bizEventNo() {
  document.getElementById('bizEventNameRow').style.display = 'none';
  document.getElementById('bizEventNameInput') && (document.getElementById('bizEventNameInput').value = '');
  document.getElementById('bizEvtNoBtn').style.background = 'var(--accent)';
  document.getElementById('bizEvtNoBtn').style.color = '#fff';
  document.getElementById('bizEvtYesBtn').style.background = '';
  document.getElementById('bizEvtYesBtn').style.color = '';
}

function bizGetEventName() {
  const inp = document.getElementById('bizEventNameInput');
  return inp ? inp.value.trim() : '';
}

function bizTriggerCamera() { document.getElementById('bizCameraInput')?.click(); }
function bizTriggerUpload() { document.getElementById('bizUploadInput')?.click(); }
function bizTriggerExcel()  { document.getElementById('bizExcelInput')?.click(); }

// ── OCR Processing ────────────────────────────────────────────────
async function bizProcessImage(input) {
  const file = input.files[0]; if (!file) return;
  const eventName = bizGetEventName();
  document.getElementById('bizScanOverlay')?.remove();
  toast('Reading business card...');

  // Load Tesseract.js from CDN
  if (!window.Tesseract) {
    await new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://cdnjs.cloudflare.com/ajax/libs/tesseract.js/4.1.1/tesseract.min.js';
      s.onload = resolve; s.onerror = reject;
      document.head.appendChild(s);
    });
  }

  // Show processing overlay
  const procOverlay = document.createElement('div');
  procOverlay.id = 'bizProcOverlay';
  procOverlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.7);z-index:99999;display:flex;flex-direction:column;align-items:center;justify-content:center;color:#fff';
  procOverlay.innerHTML = `<div style="font-size:40px;margin-bottom:16px"></div>
    <div style="font-size:16px;font-weight:700;margin-bottom:8px">Reading business card...</div>
    <div id="bizOCRProgress" style="font-size:12px;opacity:0.7">Starting OCR engine...</div>`;
  document.body.appendChild(procOverlay);

  try {
    // Convert to base64 for display
    const imgUrl = URL.createObjectURL(file);

    // Run OCR
    const result = await Tesseract.recognize(file, 'eng', {
      logger: m => {
        const prog = document.getElementById('bizOCRProgress');
        if (prog && m.status) prog.textContent = m.status + (m.progress ? ' ' + Math.round(m.progress*100)+'%' : '');
      }
    });

    document.getElementById('bizProcOverlay')?.remove();
    const text = result.data.text;
    const extracted = bizExtractFields(text);
    bizShowReviewForm(extracted, imgUrl, eventName);
  } catch(e) {
    document.getElementById('bizProcOverlay')?.remove();
    toast('OCR failed: '+e.message, 'error');
  }
  input.value = '';
}

// ── Extract fields from OCR text ──────────────────────────────────
function bizExtractFields(text) {
  const lines = text.split('\n').map(l=>l.trim()).filter(Boolean);
  const emailRx = /[\w._%+-]+@[\w.-]+\.[a-z]{2,}/i;
  const phoneRx = /(?:\+?\d[\d\s\-().]{7,}\d)/;
  const webRx = /(?:www\.|https?:\/\/)[^\s]+/i;
  const linkedinRx = /linkedin\.com\/in\/[^\s]+/i;
  const result = { full_name:'', company:'', designation:'', email:'', phone:'', website:'', linkedin:'' };
  lines.forEach(line => {
    if (!result.email) { const m=line.match(emailRx); if(m) result.email=m[0]; }
    if (!result.phone) { const m=line.match(phoneRx); if(m) result.phone=m[0].replace(/\s+/g,' ').trim(); }
    if (!result.website && !result.email.includes(line)) { const m=line.match(webRx); if(m) result.website=m[0]; }
    if (!result.linkedin) { const m=line.match(linkedinRx); if(m) result.linkedin=m[0]; }
  });
  // Name heuristic: first long line without special chars that isn't email/phone/web
  const nameRx = /^[A-Z][a-z]+(?: [A-Z][a-z]+)+$/;
  for (const line of lines) {
    if (!result.full_name && nameRx.test(line) && !line.includes('@')) { result.full_name = line; break; }
  }
  // Company: often after name, contains Ltd/Inc/Pvt etc or is ALL CAPS
  const companyRx = /(?:Ltd|Limited|Inc|Corp|Pvt|Private|Technologies|Solutions|Systems|Labs|Group)/i;
  const allCaps = /^[A-Z\s&.]{4,}$/;
  for (const line of lines) {
    if (!result.company && (companyRx.test(line) || allCaps.test(line)) && !line.includes('@')) {
      result.company = line; break;
    }
  }
  // Designation heuristics
  const titleRx = /(?:CEO|CTO|CMO|CFO|Manager|Director|Engineer|Developer|Designer|Head|VP|President|Officer|Executive|Analyst|Consultant|Specialist|Lead)/i;
  for (const line of lines) {
    if (!result.designation && titleRx.test(line) && line.length < 60) { result.designation = line; break; }
  }
  return result;
}

// ── Review form before saving ─────────────────────────────────────
function bizShowReviewForm(fields, imgUrl, eventName) {
  const overlay = document.createElement('div');
  overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.6);z-index:99999;display:flex;align-items:center;justify-content:center;padding:20px;overflow-y:auto';
  const flds = ['full_name','company','designation','email','phone','website','linkedin'];
  const labels = {full_name:'Full Name',company:'Company',designation:'Designation',email:'Email',phone:'Phone',website:'Website',linkedin:'LinkedIn'};
  overlay.innerHTML = `<div style="background:var(--surface);border-radius:14px;max-width:600px;width:100%;box-shadow:0 8px 40px rgba(0,0,0,0.3)">
    <div style="padding:18px 24px;border-bottom:1px solid var(--border);display:flex;align-items:center;justify-content:space-between">
      <div style="font-size:15px;font-weight:700">Review Extracted Details</div>
      <button onclick="this.closest('[style*=fixed]').remove()" style="background:none;border:none;font-size:20px;cursor:pointer;color:var(--muted)">✕</button>
    </div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:0">
      <div style="padding:16px 20px;border-right:1px solid var(--border)">
        <img src="${imgUrl}" style="width:100%;border-radius:8px;max-height:200px;object-fit:contain;background:#f5f5f5"/>
        ${eventName?`<div style="margin-top:10px;font-size:12px;color:var(--accent);font-weight:600"> Event: ${esc(eventName)}</div>`:''}
      </div>
      <div style="padding:16px 20px">
        <div style="font-size:11px;color:var(--muted);margin-bottom:10px">Review and correct if needed:</div>
        ${flds.map(f=>`<div style="margin-bottom:8px">
          <div style="font-size:10px;font-weight:700;color:var(--muted);text-transform:uppercase;margin-bottom:2px">${labels[f]}</div>
          <input type="${f==='email'?'email':'text'}" id="biz_${f}" value="${esc(fields[f]||'')}" class="field-input" style="width:100%;font-size:12px;box-sizing:border-box"/>
        </div>`).join('')}
      </div>
    </div>
    <div style="padding:14px 24px;border-top:1px solid var(--border);display:flex;justify-content:flex-end;gap:10px">
      <button onclick="this.closest('[style*=fixed]').remove()" class="btn btn-secondary">Discard</button>
      <button onclick="bizSaveCard(this,'${esc(eventName)}','${imgUrl}')" class="btn btn-primary">Save & Add to CRM</button>
    </div>
  </div>`;
  document.body.appendChild(overlay);
}

async function bizSaveCard(btn, eventName, imgUrl) {
  const getVal = id => (document.getElementById(id)?.value||'').trim();
  const name = getVal('biz_full_name');
  if (!name) { toast('Please enter a name.','error'); return; }
  btn.disabled = true; btn.textContent = 'Saving...';
  try {
    const cardData = {
      event_name: eventName || null,
      scanned_by: SESSION.user_id,
      scanned_by_name: SESSION.full_name || SESSION.email,
      image_url: imgUrl,
      full_name: name,
      company: getVal('biz_company'),
      designation: getVal('biz_designation'),
      email: getVal('biz_email'),
      phone: getVal('biz_phone'),
      website: getVal('biz_website'),
      linkedin: getVal('biz_linkedin'),
      crm_status: 'pending'
    };
    // Save to Supabase
    const saved = await dbInsert('business_cards', cardData);
    // Push to Zoho CRM
    await bizSyncToCRM(saved?.id || Date.now(), cardData);
    btn.closest('[style*=fixed]').remove();
    toast('Card saved and synced to Zoho CRM. ✓');
    await loadBusinessCards();
  } catch(e) {
    toast('Error: '+e.message,'error');
    btn.disabled=false; btn.textContent='Save & Add to CRM';
  }
}

async function bizSyncToCRM(cardId, data) {
  try {
    const token = await getToken();
    const res = await fetch(ZOHO_CRM_EDGE, {
      method: 'POST',
      headers: { 'Content-Type':'application/json', 'Authorization':'Bearer '+token, 'apikey':SUPA_KEY },
      body: JSON.stringify({
        action: 'create_lead',
        lead: {
          full_name: data.full_name,
          company: data.company,
          designation: data.designation,
          email: data.email,
          phone: data.phone,
          lead_source: data.event_name ? 'Event' : 'Business Card',
          description: (data.event_name ? 'Event: '+data.event_name+'\n' : '') + (data.website?'Website: '+data.website+'\n':'') + (data.linkedin?'LinkedIn: '+data.linkedin:'')
        }
      })
    });
    const d = await res.json();
    if (d.success && cardId) {
      await sbFetch('business_cards?id=eq.'+cardId, {method:'PATCH', body:JSON.stringify({crm_status:'synced', crm_lead_id:d.result?.data?.[0]?.details?.id||''})});
    }
  } catch(e) {
    console.warn('CRM sync failed:', e.message);
    if (cardId) await sbFetch('business_cards?id=eq.'+cardId, {method:'PATCH', body:JSON.stringify({crm_status:'failed'})}).catch(()=>{});
  }
}

// ── Excel import for bulk cards ───────────────────────────────────
async function bizProcessExcel(input) {
  const file = input.files[0]; if (!file) return;
  const eventName = bizGetEventName();
  document.getElementById('bizScanOverlay')?.remove();
  const reader = new FileReader();
  reader.onload = async function(e) {
    try {
      const wb = XLSX.read(e.target.result, {type:'binary'});
      const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], {defval:''});
      if (!rows.length) { toast('No data found','error'); return; }
      // Show preview
      bizShowExcelPreview(rows, eventName);
    } catch(err) { toast('Could not read file: '+err.message,'error'); }
  };
  reader.readAsBinaryString(file);
  input.value = '';
}

function bizShowExcelPreview(rows, eventName) {
  const overlay = document.createElement('div');
  overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.6);z-index:99999;display:flex;align-items:center;justify-content:center;padding:20px';
  const getVal = (row, keys) => { for(const k of keys){const v=row[k]||row[k.toLowerCase()];if(v)return String(v).trim();} return ''; };
  const mapped = rows.map(r => ({
    full_name: getVal(r,['Full Name','Name','full_name','name']),
    company:   getVal(r,['Company','Organization','company']),
    designation: getVal(r,['Designation','Title','Role','designation']),
    email:     getVal(r,['Email','Email Address','email']),
    phone:     getVal(r,['Phone','Mobile','phone']),
    website:   getVal(r,['Website','website']),
    linkedin:  getVal(r,['LinkedIn','linkedin'])
  })).filter(r => r.full_name || r.email);

  overlay.innerHTML = `<div style="background:var(--surface);border-radius:14px;max-width:700px;width:100%;max-height:85vh;overflow-y:auto;box-shadow:0 8px 40px rgba(0,0,0,0.3)">
    <div style="padding:18px 24px;border-bottom:1px solid var(--border);display:flex;align-items:center;justify-content:space-between;position:sticky;top:0;background:var(--surface)">
      <div>
        <div style="font-size:15px;font-weight:700">Excel Import Preview</div>
        <div style="font-size:12px;color:var(--muted)">${mapped.length} contact(s) found${eventName?' · Event: '+esc(eventName):''}</div>
      </div>
      <button onclick="this.closest('[style*=fixed]').remove()" style="background:none;border:none;font-size:20px;cursor:pointer;color:var(--muted)">✕</button>
    </div>
    <div style="padding:16px 24px">
      <div style="overflow-x:auto;margin-bottom:16px"><table>
        <thead><tr><th>#</th><th>Name</th><th>Company</th><th>Designation</th><th>Email</th><th>Phone</th></tr></thead>
        <tbody>${mapped.map((r,i)=>`<tr><td class="td-num">${i+1}</td><td style="font-weight:600">${esc(r.full_name||'-')}</td><td>${esc(r.company||'-')}</td><td>${esc(r.designation||'-')}</td><td>${esc(r.email||'-')}</td><td>${esc(r.phone||'-')}</td></tr>`).join('')}</tbody>
      </table></div>
    </div>
    <div style="padding:14px 24px;border-top:1px solid var(--border);display:flex;justify-content:flex-end;gap:10px;position:sticky;bottom:0;background:var(--surface)">
      <button onclick="this.closest('[style*=fixed]').remove()" class="btn btn-secondary">Cancel</button>
      <button onclick="bizImportAllExcel(this,'${esc(eventName)}')" class="btn btn-primary">Import ${mapped.length} to CRM</button>
    </div>
  </div>`;
  overlay._mappedRows = mapped;
  overlay.onclick = e => { if(e.target===overlay) overlay.remove(); };
  document.body.appendChild(overlay);
}

async function bizImportAllExcel(btn, eventName) {
  const overlay = btn.closest('[style*=fixed]');
  const rows = overlay._mappedRows;
  if (!rows?.length) return;
  btn.disabled = true; btn.textContent = `Importing 0/${rows.length}...`;
  let done = 0, errors = 0;
  for (const r of rows) {
    try {
      const saved = await dbInsert('business_cards', { ...r, event_name:eventName||null, scanned_by:SESSION.user_id, scanned_by_name:SESSION.full_name||SESSION.email, crm_status:'pending' });
      await bizSyncToCRM(saved?.id||null, {...r, event_name:eventName});
      done++;
    } catch(_) { errors++; }
    btn.textContent = `Importing ${done+errors}/${rows.length}...`;
  }
  overlay.remove();
  toast(`${done} contact(s) imported to CRM${errors?' ('+errors+' errors)':''}.`);
  await loadBusinessCards();
}

function bizShowCard(id) {
  const card = bizCards.find(c=>c.id===id); if (!card) return;
  crmShowDetailPanel('Business Card', card);
}

function bizCardsExportExcel() {
  if (!bizCards.length) { toast('No cards to export','error'); return; }
  const rows = bizCards.map(c=>({'Event':c.event_name||'','Name':c.full_name||'','Company':c.company||'','Designation':c.designation||'','Email':c.email||'','Phone':c.phone||'','Website':c.website||'','LinkedIn':c.linkedin||'','CRM Status':c.crm_status||'','Date':formatDate(c.created_at)}));
  const ws=XLSX.utils.json_to_sheet(rows);
  const _wb={SheetNames:['Business Cards'],Sheets:{}}; _wb.Sheets['Business Cards']=ws;
  const _o=XLSX.write(_wb,{bookType:'xlsx',type:'binary'}),_b=new ArrayBuffer(_o.length),_v=new Uint8Array(_b);
  for(let i=0;i<_o.length;i++) _v[i]=_o.charCodeAt(i)&0xFF;
  const _a=document.createElement('a'); _a.href=URL.createObjectURL(new Blob([_b],{type:'application/octet-stream'})); _a.download='Business_Cards_'+new Date().toISOString().slice(0,10)+'.xlsx';
  document.body.appendChild(_a); _a.click(); document.body.removeChild(_a); setTimeout(()=>URL.revokeObjectURL(_a.href),1500);
  toast('Business cards exported.');
}


/* ═══════════════════════════════════════════════════
   ANALYTICS HUB — Website (GA4), Search (GSC), LinkedIn, X
   Data comes from analytics_daily / analytics_top, filled by the
   analytics-sync edge function. All names here start with "anx".
═══════════════════════════════════════════════════ */
let _anxTab = 'wp', _anxDays = 28, _anxMetric = {}, _anxPage = '', _anxRtTimer = null, _anxPreset = '28';
const _anxIso = d => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
let _anxTo = _anxIso(new Date()), _anxFrom = _anxIso(new Date(Date.now() - 27 * 86400e3));
const ANX_LIVE = { ga4: 1, gsc: 1, youtube: 1 };   // youtube is live once someone has pressed Connect YouTube; until then the saved figures show   // read live from Google for any date range
const ANX_CFG = {
  ga4: { title: 'Website (GA4)', metrics: [
      { k: 'sessions', l: 'Sessions' }, { k: 'users', l: 'Users' }, { k: 'new_users', l: 'New users' },
      { k: 'pageviews', l: 'Page views' }, { k: 'engaged_sessions', l: 'Engaged sessions' },
      { k: 'key_events', l: 'Key events (conversions)' }, { k: 'avg_session_seconds', l: 'Avg. session', agg: 'avg', fmt: 'dur' }],
    tops: [{ kind: 'sourcemedium', t: 'Traffic acquisition: session source / medium', c: ['Sessions', 'Engaged sessions', 'Engagement rate', 'Key events'], f: ['n', 'n', 'pct', 'n'] },
      { kind: 'campaign', t: 'Traffic acquisition: session campaign', c: ['Sessions', 'Engaged sessions', 'Engagement rate', 'Key events'], f: ['n', 'n', 'pct', 'n'] },
      { kind: 'channel', t: 'Traffic channels', c: ['Sessions', 'Users', 'Key events'] }, { kind: 'page', t: 'Top pages', c: ['Views', 'Users', 'Sessions'] },
      { kind: 'keyevent', t: 'Key events', c: ['Count'] }, { kind: 'country', t: 'Countries', c: ['Sessions', 'Users'] }] },
  gsc: { title: 'Search (Search Console)', metrics: [
      { k: 'clicks', l: 'Clicks' }, { k: 'impressions', l: 'Impressions' }, { k: 'ctr', l: 'CTR', agg: 'ctr', fmt: 'pct' }, { k: 'position', l: 'Avg. position', agg: 'avg', fmt: 'pos' }],
    tops: [{ kind: 'query', t: 'Top queries', c: ['Clicks', 'Impressions', 'CTR', 'Position'], f: ['n', 'n', 'pct', 'pos'] },
      { kind: 'page', t: 'Top pages', c: ['Clicks', 'Impressions', 'CTR', 'Position'], f: ['n', 'n', 'pct', 'pos'] },
      { kind: 'country', t: 'Countries', c: ['Clicks', 'Impressions', 'CTR', 'Position'], f: ['n', 'n', 'pct', 'pos'] },
      { kind: 'device', t: 'Devices', c: ['Clicks', 'Impressions', 'CTR', 'Position'], f: ['n', 'n', 'pct', 'pos'] }] },
  linkedin: { title: 'LinkedIn', metrics: [
      { k: 'impressions', l: 'Impressions' }, { k: 'clicks', l: 'Clicks' }, { k: 'reactions', l: 'Reactions' },
      { k: 'comments', l: 'Comments' }, { k: 'shares', l: 'Shares' }, { k: 'followers', l: 'Followers', agg: 'last' }], tops: [] },
  youtube: { title: 'YouTube', metrics: [
      { k: 'views', l: 'Views' }, { k: 'watch_minutes', l: 'Watch time (min)' }, { k: 'likes', l: 'Likes' }, { k: 'comments', l: 'Comments' }, { k: 'shares', l: 'Shares' },
      { k: 'subs_gained', l: 'New subscribers' }, { k: 'subs_lost', l: 'Unsubscribed' }, { k: 'subscribers', l: 'Subscribers', agg: 'last' },
      { k: 'views_total', l: 'Total channel views', agg: 'last' }, { k: 'videos', l: 'Videos on channel', agg: 'last' }],
    tops: [{ kind: 'video', t: 'Top videos', c: ['Views', 'Watch time (min)', 'Likes', 'Comments'] },
      { kind: 'traffic', t: 'Where viewers came from', c: ['Views', 'Watch time (min)'] }, { kind: 'country', t: 'Countries', c: ['Views', 'Watch time (min)'] }] },
  instagram: { title: 'Instagram', metrics: [
      { k: 'followers', l: 'Followers', agg: 'last' }, { k: 'posts', l: 'Posts published' }, { k: 'likes', l: 'Likes (on those posts)' },
      { k: 'comments', l: 'Comments (on those posts)' }, { k: 'reach', l: 'Reach' }, { k: 'posts_total', l: 'Total posts', agg: 'last' }],
    tops: [{ kind: 'post', t: 'Top posts (likes + comments)', c: ['Likes', 'Comments'] }] },
  brevo: { title: 'Email (Brevo)', metrics: [
      { k: 'campaigns', l: 'Campaigns sent' }, { k: 'sent', l: 'Emails sent' }, { k: 'delivered', l: 'Delivered' }, { k: 'opens', l: 'Unique opens' },
      { k: 'clicks', l: 'Unique clicks' }, { k: 'unsubscribes', l: 'Unsubscribes' }, { k: 'bounces', l: 'Bounces' }, { k: 'contacts', l: 'Contacts', agg: 'last' }],
    tops: [{ kind: 'campaign', t: 'Campaigns (latest first)', c: ['Sent', 'Open rate', 'Click rate', 'Unsubscribes'], f: ['n', 'pct', 'pct', 'n'] }] },
  x: { title: 'X (Twitter)', metrics: [
      { k: 'impressions', l: 'Impressions' }, { k: 'likes', l: 'Likes' }, { k: 'replies', l: 'Replies' },
      { k: 'reposts', l: 'Reposts' }, { k: 'posts', l: 'Posts' }, { k: 'followers', l: 'Followers', agg: 'last' }],
    tops: [{ kind: 'post', t: 'Top posts', c: ['Impressions', 'Likes', 'Replies', 'Reposts'] }] },
};

function anxFmt(v, f) {
  if (v == null || isNaN(v)) return '–';
  if (f === 'pct') return (v * 100).toFixed(1) + '%';
  if (f === 'pos') return v.toFixed(1);
  if (f === 'dur') { const m = Math.floor(v / 60), s = Math.round(v % 60); return m + 'm ' + String(s).padStart(2, '0') + 's'; }
  return Math.round(v).toLocaleString('en-IN');
}
function anxBuild() {
  const pane = $('crmAnalyticsPane'); if (!pane) return;
  const card = pane.closest('.card'); if (!card || $('anxTabs')) return;
  const tabs = document.createElement('div');
  tabs.id = 'anxTabs'; tabs.style.cssText = 'display:flex;gap:6px;flex-wrap:wrap;margin-bottom:14px';
  tabs.innerHTML = [['wp', 'Whitepapers'], ['ga4', 'Website (GA4)'], ['gsc', 'Search (GSC)'], ['seo', 'SEO & AI search'], ['linkedin', 'LinkedIn'], ['instagram', 'Instagram'], ['x', 'X'], ['youtube', 'YouTube'], ['brevo', 'Email (Brevo)']]
    .map(([k, l]) => `<button class="btn btn-secondary btn-sm" data-anx="${k}" onclick="anxTab('${k}')">${l}</button>`).join('');
  card.parentNode.insertBefore(tabs, card);
  const box = document.createElement('div'); box.id = 'anxPane'; box.style.display = 'none';
  card.parentNode.insertBefore(box, card.nextSibling);
  anxMark();
}
function anxMark() {
  document.querySelectorAll('#anxTabs [data-anx]').forEach(b => {
    const on = b.dataset.anx === _anxTab;
    b.className = 'btn btn-sm ' + (on ? 'btn-primary' : 'btn-secondary');
  });
}
function anxTab(k) {
  _anxTab = k; anxMark(); clearInterval(_anxRtTimer);
  const pane = $('crmAnalyticsPane'), card = pane && pane.closest('.card'), box = $('anxPane');
  if (k === 'wp') { if (card) card.style.display = ''; if (box) box.style.display = 'none'; return; }
  if (card) card.style.display = 'none';
  if (box) { box.style.display = ''; if (k === 'seo') { if (typeof seoLoad === 'function') seoLoad(); } else anxLoad(k); }
}

async function anxLoad(src) {
  const box = $('anxPane'); if (!box) return;
  clearInterval(_anxRtTimer); _anxRtTimer = null;
  box.innerHTML = '<div class="card card-pad"><div class="loading-row"><span class="spinner"></span> Loading…</div></div>';
  const cfg = ANX_CFG[src];
  const n = Math.round((new Date(_anxTo) - new Date(_anxFrom)) / 86400e3) + 1;
  const since = _anxIso(new Date(new Date(_anxFrom).getTime() - n * 86400e3));
  try {
    const logs = await sbFetch(`analytics_sync_log?source=eq.${src}&order=ran_at.desc&limit=1&select=*`);
    if (ANX_LIVE[src]) {
      try {
        const r = await anxCall({ action: 'report', source: src, from: _anxFrom, to: _anxTo, page: src === 'gsc' ? _anxPage : '' });
        anxRender(src, cfg, r.daily || [], r.tops || [], (logs || [])[0], true, r.totals);
        if (src === 'ga4') anxRealtime();
        if (src === 'youtube') anxYtBar();
        return;
      } catch (e) { if (!/NOT_CONFIGURED/.test(e.message)) toast('Live report failed, showing saved data: ' + e.message, 'error'); }
    }
    const [daily, tops] = await Promise.all([
      sbFetch(`analytics_daily?source=eq.${src}&metric_date=gte.${since}&select=metric_date,metric,value&order=metric_date.asc&limit=20000`),
      sbFetch(`analytics_top?source=eq.${src}&order=kind.asc,rank.asc&select=*`)
    ]);
    anxRender(src, cfg, daily || [], tops || [], (logs || [])[0], false);
    if (src === 'youtube') anxYtBar();
  } catch (e) {
    box.innerHTML = `<div class="card card-pad"><div class="empty-state"><div class="empty-title">Could not load</div><div class="empty-sub">${esc(e.message)}<br>Run analytics_tables.sql in Supabase first.</div></div></div>`;
  }
}
async function anxCall(body) {
  const token = await getToken();
  const r = await fetch(SUPA_URL + '/functions/v1/analytics-sync', { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: SUPA_KEY, Authorization: 'Bearer ' + token }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error(j.error || ('Error ' + r.status));
  return j;
}
// GA4 real time: active users in the last 30 minutes, refreshed every minute while the tab is open
async function anxRealtime() {
  const el = $('anxRt'); if (!el) return;
  try {
    const d = await anxCall({ action: 'realtime' });
    const bars = Array.from({ length: 30 }, (_, i) => { const m = 29 - i, x = (d.minutes || []).find(z => z.m === m); return x ? x.v : 0; });
    const mx = Math.max(1, ...bars);
    const list = (t, rows) => `<div style="flex:1;min-width:180px"><div style="font-size:11px;font-weight:700;color:var(--muted);text-transform:uppercase;margin-bottom:4px">${t}</div>
      ${(rows || []).slice(0, 6).map(r => `<div style="display:flex;justify-content:space-between;font-size:12px;padding:2px 0;gap:8px"><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(r.label)}</span><b>${r.v}</b></div>`).join('') || '<div style="font-size:12px;color:var(--muted)">Nobody right now</div>'}</div>`;
    el.innerHTML = `<div style="display:flex;gap:18px;flex-wrap:wrap;align-items:flex-start">
      <div style="min-width:170px"><div style="font-size:11px;font-weight:700;color:var(--muted);text-transform:uppercase">Active users · last 30 min</div>
        <div style="font-size:34px;font-weight:800;line-height:1.2">${d.active}</div>
        <div style="display:flex;align-items:flex-end;gap:2px;height:36px;margin-top:4px">${bars.map(v => `<div title="${v}" style="width:5px;height:${Math.max(2, v / mx * 36)}px;background:#FF4801;border-radius:1px;opacity:${v ? 1 : .25}"></div>`).join('')}</div>
        <div style="font-size:10px;color:var(--muted);margin-top:4px">Updated ${new Date(d.at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })} · refreshes every minute</div></div>
      ${list('Pages being viewed', d.pages)}${list('Countries', d.countries)}${list('Devices', d.devices)}</div>`;
    clearInterval(_anxRtTimer);
    _anxRtTimer = setInterval(() => { if (_anxTab === 'ga4' && $('anxRt') && document.visibilityState === 'visible') anxRealtime(); else if (!$('anxRt')) clearInterval(_anxRtTimer); }, 60000);
  } catch (e) { el.innerHTML = `<div style="font-size:12px;color:#c0392b">Real time could not be loaded: ${esc(e.message)}</div>`; }
}

function anxCanSync() { return ['admin', 'cmo'].includes(String((typeof SESSION !== "undefined" && SESSION && SESSION.role) || '').toLowerCase()); }

function anxAgg(rows, metric, a, b, kind) {
  // rows within [a,b) for a metric; kind: sum | avg | last | ctr
  const f = rows.filter(r => r.metric === metric && r.metric_date >= a && r.metric_date < b);
  if (!f.length) return null;
  if (kind === 'avg') return f.reduce((s, r) => s + Number(r.value), 0) / f.length;
  if (kind === 'last') return Number(f[f.length - 1].value);
  return f.reduce((s, r) => s + Number(r.value), 0);
}
function anxRender(src, cfg, daily, tops, last, live, totals) {
  const box = $('anxPane');
  daily = daily.slice().sort((a, b) => a.metric_date < b.metric_date ? -1 : a.metric_date > b.metric_date ? 1 : 0);
  const DAY = 86400e3, nDays = Math.round((new Date(_anxTo) - new Date(_anxFrom)) / DAY) + 1;
  const cb = _anxIso(new Date(new Date(_anxTo).getTime() + DAY)), ca = _anxFrom, pa = _anxIso(new Date(new Date(_anxFrom).getTime() - nDays * DAY));
  const fmtD = v => new Date(v + 'T00:00:00').toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  const pre = (k, l) => `<button class="btn btn-xs ${_anxPreset === k ? 'btn-primary' : 'btn-secondary'}" onclick="anxPreset('${k}')">${l}</button>`;
  const dateBar = `<div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">
        ${pre('7', '7d')}${pre('28', '28d')}${pre('90', '90d')}${pre('month', 'This month')}${pre('last', 'Last month')}${ANX_LIVE[src] ? pre('fy', 'This FY') : ''}
        <input type="date" id="anxFrom" class="field-input" value="${_anxFrom}" style="width:auto;font-size:12px;padding:4px 6px">
        <span style="font-size:12px;color:var(--muted)">to</span>
        <input type="date" id="anxTo" class="field-input" value="${_anxTo}" style="width:auto;font-size:12px;padding:4px 6px">
        <button class="btn btn-secondary btn-xs" onclick="anxApplyDates()">Apply</button>
        ${anxCanSync() && !live ? `<button class="btn btn-secondary btn-sm" onclick="anxSync('${src}')">Sync now</button>` : ''}</div>`;
  const head = `<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:12px">
      <div><div style="font-weight:800;font-size:16px">${esc(cfg.title)}</div>
        <div style="font-size:12px;color:var(--muted)">${fmtD(_anxFrom)} to ${fmtD(_anxTo)} · ${live ? (src === 'youtube' ? 'live from YouTube Analytics (about 2 days behind)' : 'live from Google' + (src === 'gsc' ? ' (Search Console data is about 2 days behind)' : '')) : (last ? 'last sync ' + esc(new Date(last.ran_at).toLocaleString('en-IN')) + (last.status && last.status !== 'ok' ? ` · <span style="color:#c0392b">${esc(last.status)}: ${esc(String(last.message || '').slice(0, 160))}</span>` : '') : 'not synced yet')}</div></div>
      ${dateBar}</div>
    ${src === 'gsc' ? `<div style="display:flex;gap:8px;align-items:center;margin-bottom:12px;flex-wrap:wrap"><input id="anxPageQ" class="field-input" value="${esc(_anxPage)}" placeholder="Search a page or link, e.g. /blog/post-quantum or a full URL" style="flex:1;min-width:260px" onkeydown="if(event.key==='Enter')anxSetPage(this.value)">
      <button class="btn btn-primary btn-sm" onclick="anxSetPage($('anxPageQ').value)">Search</button>${_anxPage ? `<button class="btn btn-secondary btn-sm" onclick="anxSetPage('')">Clear</button>` : ''}
      ${_anxPage ? `<div style="width:100%;font-size:12px;color:#FF4801;font-weight:600">Showing only pages containing "${esc(_anxPage)}": all numbers, the chart and the query list below are for these pages.</div>` : ''}</div>` : ''}
    ${src === 'youtube' ? '<div id="anxYtBar"></div>' : ''}
    ${src === 'ga4' && live ? `<div id="anxRt" style="border:1px solid var(--border);border-radius:10px;padding:12px 14px;margin-bottom:14px"><span class="spinner"></span> Loading real time…</div>` : ''}`;
  if (!daily.length) {
    const why = last && last.message ? esc(last.message) : 'No data has been pulled yet.';
    box.innerHTML = `<div class="card card-pad">${head}<div class="empty-state"><div class="empty-icon"></div><div class="empty-title">No ${esc(cfg.title)} data yet</div>
      <div class="empty-sub">${why}<br>${src === 'instagram' ? 'Connect Instagram under Social Media → Connections, then press Sync now.' : src === 'linkedin' ? 'Waiting for LinkedIn to approve the app; then connect it under Social Media → Connections.' : src === 'x' ? 'X charges for reading analytics through its API (about $0.005 per read). Until X API credits are added, use the analytics inside X.' : src === 'brevo' ? 'Add the Brevo API key as the Supabase secret BREVO_API_KEY, then press Sync now.' : src === 'youtube' ? 'Add the Supabase secrets YT_API_KEY (a Google API key with YouTube Data API v3 on) and YT_CHANNEL_ID (the channel link, @handle or UC… id), then press Sync now.' : 'Check the Google secrets in Supabase, then click Sync now.'}</div></div></div>`;
    return;
  }
  // saved sources: show only the tiles that have figures (e.g. YouTube watch time needs a channel sign-in)
  const metrics = live ? cfg.metrics : (cfg.metrics.filter(m => m.agg === 'ctr' || daily.some(r => r.metric === m.k)).length ? cfg.metrics.filter(m => m.agg === 'ctr' || daily.some(r => r.metric === m.k)) : cfg.metrics);
  const sel = metrics.some(m => m.k === _anxMetric[src]) ? _anxMetric[src] : metrics[0].k;
  let cover = '';
  if (!live) {
    const first = daily[0].metric_date, lastD = daily[daily.length - 1].metric_date, inRange = daily.some(r => r.metric_date >= ca && r.metric_date < cb);
    if (!inRange || first > ca) cover = `<div style="background:#FFF7ED;border:1px solid #FED7AA;border-radius:8px;padding:9px 12px;font-size:12.5px;margin-bottom:12px;display:flex;gap:10px;align-items:center;flex-wrap:wrap">
      <span>${esc(cfg.title)} figures are saved by One View once a day from the first sync, so they start on <b>${fmtD(first)}</b>${lastD !== first ? ` (latest ${fmtD(lastD)})` : ''}.${inRange ? ' Days before that are empty.' : ' The dates picked have no saved figures yet.'}</span>
      ${inRange ? '' : `<button class="btn btn-primary btn-xs" onclick="anxPreset('28')">Show last 28 days</button>`}</div>`;
  }
  const cards = metrics.map(m => {
    const kind = m.agg || 'sum';
    let cur, prv;
    if (kind === 'ctr') {
      const c = anxAgg(daily, 'clicks', ca, cb), i = anxAgg(daily, 'impressions', ca, cb), pc = anxAgg(daily, 'clicks', pa, ca), pi = anxAgg(daily, 'impressions', pa, ca);
      cur = i ? c / i : null; prv = pi ? pc / pi : null;
    } else { cur = anxAgg(daily, m.k, ca, cb, kind); prv = anxAgg(daily, m.k, pa, ca, kind); }
    if (totals && totals.cur && totals.cur[m.k] != null) { cur = totals.cur[m.k]; prv = totals.prv && totals.prv[m.k] != null ? totals.prv[m.k] : null; }
    let asOf = '';
    if (kind === 'last' && cur == null) {
      // running totals (followers, subscribers, total views): show the latest known value, with its date
      const all = daily.filter(r => r.metric === m.k);
      const upto = all.filter(r => r.metric_date < cb), pick = (upto.length ? upto : all).slice(-1)[0];
      if (pick) { cur = Number(pick.value); asOf = `<div style="font-size:10.5px;color:var(--muted)">as of ${fmtD(pick.metric_date)}</div>`; }
    }
    let delta = '';
    if (cur != null && prv != null && prv !== 0) {
      const p = (cur - prv) / Math.abs(prv) * 100, good = (m.k === 'position' || m.k === 'subs_lost') ? p < 0 : p >= 0;
      delta = `<div style="font-size:11px;font-weight:700;color:${good ? '#1a7f37' : '#c0392b'}">${p >= 0 ? '▲' : '▼'} ${Math.abs(p).toFixed(1)}% vs previous ${nDays} days</div>`;
    }
    return `<div onclick="anxPick('${src}','${m.k}')" style="cursor:pointer;border:2px solid ${m.k === sel ? '#FF4801' : 'var(--border)'};border-radius:8px;padding:12px 14px;background:${m.k === sel ? 'rgba(255,72,1,.07)' : 'var(--surface)'}">
      <div style="font-size:11px;color:var(--muted);font-weight:600">${esc(m.l)}</div><div style="font-size:24px;font-weight:800;margin-top:2px">${anxFmt(cur, m.fmt)}</div>${delta}${asOf}</div>`;
  }).join('');
  const sm = metrics.find(m => m.k === sel) || metrics[0];
  const series = daily.filter(r => r.metric === sm.k && r.metric_date >= ca && r.metric_date < cb).map(r => [r.metric_date, Number(r.value)]);
  let topsHtml = '';
  cfg.tops.forEach(t => {
    const rows = tops.filter(x => x.kind === t.kind);
    if (!rows.length) return;
    const fm = t.f || t.c.map(() => 'n');
    topsHtml += `<div class="card card-pad" style="margin-top:14px"><div style="font-weight:700;margin-bottom:8px">${esc(t.t)} <span style="font-weight:400;font-size:11px;color:var(--muted)">(${live ? fmtD(_anxFrom) + ' to ' + fmtD(_anxTo) : 'from the last sync'} · ${rows.length} rows)</span></div>
      <div style="overflow:auto;max-height:460px"><table class="table"><thead><tr><th>${t.kind === 'post' ? 'Post' : 'Item'}</th>${t.c.map(c => `<th style="text-align:right">${c}</th>`).join('')}</tr></thead><tbody>
      ${rows.map(r => `<tr><td style="max-width:420px;overflow:hidden;text-overflow:ellipsis">${r.url ? `<a href="${esc(r.url)}" target="_blank" rel="noopener" style="color:#FF4801">${esc(r.label)}</a>` : esc(r.label)}</td>
        ${['v1', 'v2', 'v3', 'v4'].slice(0, t.c.length).map((k, i) => `<td style="text-align:right">${anxFmt(Number(r[k]), fm[i] === 'n' ? '' : fm[i])}</td>`).join('')}</tr>`).join('')}
      </tbody></table></div></div>`;
  });
  box.innerHTML = `<div class="card card-pad">${head}${cover}
    <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:10px;margin-bottom:16px">${cards}</div>
    <div style="font-weight:700;font-size:13px;margin-bottom:6px">${esc(sm.l)} · daily</div>${anxChart(series, sm.fmt)}</div>${topsHtml}`;
}

function anxChart(series, fmt) {
  if (series.length < 2) return '<div style="color:var(--muted);font-size:12px;padding:10px 0">Not enough days to draw a chart yet.</div>';
  const W = 900, H = 210, pl = 44, pr = 10, pt = 10, pb = 24;
  const vals = series.map(s => s[1]); let mx = Math.max(...vals), mn = Math.min(0, ...vals); if (mx === mn) mx = mn + 1;
  const x = i => pl + i * (W - pl - pr) / (series.length - 1), y = v => pt + (1 - (v - mn) / (mx - mn)) * (H - pt - pb);
  const pts = series.map((s, i) => `${x(i).toFixed(1)},${y(s[1]).toFixed(1)}`).join(' ');
  const area = `${pl},${H - pb} ${pts} ${x(series.length - 1).toFixed(1)},${H - pb}`;
  const ticks = [0, .5, 1].map(t => { const v = mn + t * (mx - mn); return `<line x1="${pl}" x2="${W - pr}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" stroke="#e3e3e3"/><text x="${pl - 6}" y="${(y(v) + 4).toFixed(1)}" font-size="10" text-anchor="end" fill="#6E7178">${anxFmt(v, fmt)}</text>`; }).join('');
  const dots = series.map((s, i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(s[1]).toFixed(1)}" r="6" fill="transparent"><title>${s[0]}: ${anxFmt(s[1], fmt)}</title></circle>`).join('');
  return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block">${ticks}
    <polygon points="${area}" fill="rgba(255,72,1,.12)"/><polyline points="${pts}" fill="none" stroke="#FF4801" stroke-width="2"/>${dots}
    <text x="${pl}" y="${H - 6}" font-size="10" fill="#6E7178">${series[0][0]}</text><text x="${W - pr}" y="${H - 6}" font-size="10" text-anchor="end" fill="#6E7178">${series[series.length - 1][0]}</text></svg>`;
}
function anxSetDays(d) { anxPreset(String(d)); }
function anxPreset(k) {
  const now = new Date(), y = now.getFullYear(), m = now.getMonth();
  _anxPreset = k; _anxTo = _anxIso(now);
  if (k === 'month') _anxFrom = _anxIso(new Date(y, m, 1));
  else if (k === 'last') { _anxFrom = _anxIso(new Date(y, m - 1, 1)); _anxTo = _anxIso(new Date(y, m, 0)); }
  else if (k === 'fy') _anxFrom = _anxIso(new Date(m >= 3 ? y : y - 1, 3, 1));
  else _anxFrom = _anxIso(new Date(now.getTime() - (parseInt(k, 10) - 1) * 86400e3));
  anxLoad(_anxTab);
}
function anxApplyDates() {
  const f = $('anxFrom').value, t = $('anxTo').value;
  if (!f || !t || f > t) return toast('Pick a start date before the end date', 'error');
  _anxFrom = f; _anxTo = t; _anxPreset = ''; anxLoad(_anxTab);
}
// YouTube Analytics sign-in bar: Connect YouTube gives past months, watch time, traffic sources and countries
async function anxYtBar() {
  const el = $('anxYtBar'); if (!el) return;
  let st = {}; try { st = await anxCall({ action: 'yt_status' }); } catch (_) { return; }
  const admin = anxCanSync();
  if (st.connected) {
    el.innerHTML = `<div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;font-size:12.5px;margin-bottom:12px;padding:8px 12px;border-radius:8px;background:#ECFDF5;border:1px solid #A7F3D0">
      ${typeof ytBrand === 'function' ? ytBrand(st.channel_id, 20) : ''}<span><b>YouTube Analytics connected</b>${st.channel ? ' for ' + esc(st.channel) : ''}: any date range, history, watch time, traffic sources and countries. Figures come from YouTube; percent changes are worked out by One View.</span>
      ${admin ? `<button class="btn btn-secondary btn-xs" style="margin-left:auto" onclick="anxYtDisconnect()">Disconnect</button>` : ''}</div>`;
    return;
  }
  el.innerHTML = `<div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;font-size:12.5px;margin-bottom:12px;padding:10px 12px;border-radius:8px;background:#FFF7ED;border:1px solid #FED7AA">
    ${typeof ytBrand === 'function' ? ytBrand('', 20) : ''}<span style="flex:1;min-width:260px">For <b>past months, watch time, likes, traffic sources and countries</b>, someone who manages the QNu Labs channel signs in to Google once. One View uses YouTube API Services; by connecting you agree to the <a href="https://www.youtube.com/t/terms" target="_blank" rel="noopener">YouTube Terms of Service</a> and the <a href="privacy.html" target="_blank" rel="noopener">One View Privacy Policy</a>.
      ${st.client ? '' : '<br><span style="color:#c0392b">First add GOOGLE_OAUTH_CLIENT_ID and GOOGLE_OAUTH_CLIENT_SECRET (from the OneView analytics OAuth client) to the Supabase secrets.</span>'}</span>
    ${admin ? `<button class="btn btn-primary btn-sm" ${st.client ? '' : 'disabled'} onclick="anxYtConnect(this)">Connect YouTube</button>` : '<span style="color:var(--muted)">An admin can connect it.</span>'}</div>`;
}
async function anxYtConnect(btn) {
  btn.disabled = true;
  try {
    const state = Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');
    localStorage.setItem('yt_state', state);
    const r = await anxCall({ action: 'yt_auth_url', state });
    location.href = r.url;
  } catch (e) { toast(e.message, 'error'); btn.disabled = false; }
}
async function anxYtDisconnect() {
  if (!confirm('Disconnect YouTube?\n\nOne View will cancel its Google access to the channel now and delete the stored YouTube sign-in, saved YouTube figures and history, top-videos list, comment status records and YouTube activity log.\n\nUploading, editing and replying to comments from Social Media also stop until someone connects again.')) return;
  try { const r = await anxCall({ action: 'yt_disconnect' }); toast(r.revoked ? 'YouTube disconnected and its stored data deleted' : 'Stored YouTube data deleted. Google did not confirm the access was cancelled: remove One View at myaccount.google.com/permissions', r.revoked ? 'success' : 'error'); anxLoad('youtube'); } catch (e) { toast(e.message, 'error'); }
}
function anxSetPage(v) { _anxPage = String(v || '').trim(); anxLoad('gsc'); }
function anxPick(src, k) { _anxMetric[src] = k; anxLoad(src); }

async function anxSync(src) {
  toast('Syncing…', 'info');
  try {
    const token = await getToken();
    const r = await fetch(SUPA_URL + '/functions/v1/analytics-sync', {
      method: 'POST', headers: { 'Content-Type': 'application/json', apikey: SUPA_KEY, Authorization: 'Bearer ' + token },
      body: JSON.stringify({ action: 'sync', source: src })
    });
    const j = await r.json();
    if (j.error) throw new Error(j.error);
    const res = (j.results || {})[src] || {};
    toast(res.status === 'ok' ? 'Synced' : (res.message || 'Sync failed'), res.status === 'ok' ? 'success' : 'error');
    anxLoad(src);
  } catch (e) { toast('Sync failed: ' + e.message, 'error'); }
}


/* ═══════════════════════════════════════════════════
   IMPORT LEADS FROM EXCEL  (Upload Leads page)
   Template -> upload -> pick which rows -> duplicate check -> Zoho
   All names start with "lux".
═══════════════════════════════════════════════════ */
// The template headings, in order. role = where the value goes in Zoho; any heading
// without a role is written into the lead's Message note as "Heading: value".
// Only headings that have a box on Zoho's Create Lead form. role = the Zoho field it fills.
// Column headings = the box names on Zoho's Create Lead form. role = the Zoho field it fills.
const LUX_HEADERS = [
  ['Lead Generator', 'gen'], ['Lead Source', 'source'], ['Customer Segment', 'segment'], ['Company', 'company'],
  ['First Name', 'first'], ['Last Name', 'last'], ['Job Title', 'designation'], ['Industry', 'industry'], ['Location', 'location'],
  ['Email', 'email'], ['Phone', 'phone'], ['Phone 2', 'phone2'], ['Lead Status', 'status'], ['Lead Owner', 'owner'],
  ['Engagement Type', 'engagement'], ['Message', 'message'], ['Sales Feedback', 'feedback']];
const LUX_SAMPLE = { 'Lead Generator': 'Sample Event 2026', 'Lead Source': 'Event', 'Company': 'Example Bank Ltd', 'First Name': 'Sample', 'Last Name': 'Person',
  'Job Title': 'CISO', 'Email': 'sample.person@example.com', 'Phone': '9876543210', 'Message': 'Delete this sample row before uploading' };
// Zoho label (as shown on the Create Lead form) and fallback API name for each role
const LUX_ZOHO = { company: [['Company'], 'Company'], designation: [['Job Title', 'Designation'], 'Designation'], industry: [['Industry'], 'Industry'],
  location: [['Location'], 'Location'], source: [['Lead Source'], 'Lead_Source'], status: [['Lead Status'], 'Lead_Status'],
  engagement: [['Engagement Type'], 'Engagement_Type'], email: [['Email'], 'Email'], phone: [['Phone'], 'Phone'], phone2: [['Phone 2'], 'Phone_2'],
  message: [['Message'], 'Message'], feedback: [['Sales Feedback'], 'Sales_Feedback'], gen: [['Lead Generator'], 'Lead_Generator'],
  segment: [['Customer Segment'], 'Customer_Segment'] };
// Zoho's dropdown options (Create Lead form, Dec 2026). Used when Zoho's field list cannot be read.
const LUX_ZOHO_OPTS = {
  industry: ['Telecom', 'Defence', 'BFSI', 'Energy', 'Transportation', 'Healthcare', 'Manufacturing', 'IT', 'Cloud Service Provider', 'Academia & Research', 'Government'],
  segment: ['Defence', 'Enterprise', 'International', 'Academy'],
  status: ['New', 'Attempted to Contact', 'Qualified', 'Not Qualified', 'Partner Opportunity'],
  source: ['Website', 'Event'],
  engagement: ['Partner', 'Client'] };
// Customer Segment when it is blank or not one of Zoho's four: International (Location) > Academy > Defence > Enterprise
function luxAutoSeg(c) {
  if (/international/i.test(c.location || '')) return 'International';
  if (/academ|universit|college|institute|school/i.test([c.industry, c.segment, c.company].join(' '))) return 'Academy';
  if (/defen[cs]e|army|navy|air force|drdo/i.test([c.industry, c.segment, c.company].join(' '))) return 'Defence';
  return 'Enterprise';
}
const LUX_DROPS = { industry: 'Industry', location: 'Location', source: 'Lead Source', segment: 'Customer Segment', status: 'Lead Status', engagement: 'Engagement Type' };
const LUX_ALIAS = { firstname: 'first', lastname: 'last', fullname: 'contact', name: 'contact', contactname: 'contact', organisation: 'company', organization: 'company',
  companyorganisation: 'company', title: 'designation', designation: 'designation', jobtitle: 'designation', industrysector: 'industry', locationregion: 'location',
  leadsource: 'source', leadstatus: 'status', stagestatus: 'status', owner: 'owner', leadowner: 'owner', engagementtype: 'engagement', clientstatuspragati: 'engagement',
  leadgenerator: 'gen', eventsource: 'gen', leadtype: 'segment', customersegment: 'segment', phone2: 'phone2', message: 'message', discussionnotes: 'message',
  salesfeedback: 'feedback', emailnotestothepoint: 'feedback' };   // older template headings still work
let _luxRows = [], _luxShow = '', _luxIdx = null, _luxMeta = null, _luxBusy = false, _luxIgnored = [], _luxFile = '';

const luxNorm = s => String(s).toLowerCase().replace(/[^a-z0-9]/g, '');
const LUX_BYNORM = {}; LUX_HEADERS.forEach(([h, r]) => LUX_BYNORM[luxNorm(h)] = { h, r });

function luxOpen() {
  document.getElementById('luxOverlay')?.remove();
  const o = document.createElement('div');
  o.id = 'luxOverlay';
  o.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.6);z-index:99999;display:flex;align-items:center;justify-content:center;padding:20px';
  o.innerHTML = `<div style="background:var(--surface);border-radius:14px;max-width:1150px;width:100%;max-height:90vh;display:flex;flex-direction:column;box-shadow:0 8px 40px rgba(0,0,0,0.3)">
    <div style="padding:16px 22px;border-bottom:1px solid var(--border);display:flex;align-items:center;justify-content:space-between">
      <div><div style="font-size:15px;font-weight:700">Import leads from Excel</div><div id="luxSub" style="font-size:12px;color:var(--muted)"></div></div>
      <button onclick="luxClose()" style="background:none;border:none;font-size:20px;cursor:pointer;color:var(--muted)">✕</button>
    </div>
    <div id="luxBody" style="padding:18px 22px;overflow:auto;flex:1"></div>
    <div id="luxFoot" style="padding:12px 22px;border-top:1px solid var(--border);display:flex;justify-content:flex-end;gap:10px"></div>
  </div>`;
  document.body.appendChild(o);
  luxStep1();
}
/* ── Upload activity log: which leads came in through the Excel import ── */
let _luxLog = [];
function luxLogOpen() {
  document.getElementById('luxLogOv')?.remove();
  const o = document.createElement('div'); o.id = 'luxLogOv';
  o.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.6);z-index:99999;display:flex;align-items:center;justify-content:center;padding:20px';
  const iso = d => d.toISOString().slice(0, 10), to = new Date(), from = new Date(Date.now() - 30 * 86400e3);
  o.innerHTML = `<div style="background:var(--surface);border-radius:14px;max-width:1250px;width:100%;max-height:90vh;display:flex;flex-direction:column;box-shadow:0 8px 40px rgba(0,0,0,0.3)">
    <div style="padding:16px 22px;border-bottom:1px solid var(--border);display:flex;align-items:center;justify-content:space-between">
      <div><div style="font-size:15px;font-weight:700">Excel upload activity log</div><div style="font-size:12px;color:var(--muted)">Every row from every Excel import: who uploaded it, when, and what happened in Zoho.</div></div>
      <button onclick="document.getElementById('luxLogOv').remove()" style="background:none;border:none;font-size:20px;cursor:pointer;color:var(--muted)">✕</button></div>
    <div style="padding:12px 22px;display:flex;gap:8px;flex-wrap:wrap;align-items:center;border-bottom:1px solid var(--border)">
      <label style="font-size:12px;color:var(--muted)">From <input id="lxlFrom" type="date" class="field-input" value="${iso(from)}" style="font-size:12px;padding:4px 6px;width:auto"></label>
      <label style="font-size:12px;color:var(--muted)">To <input id="lxlTo" type="date" class="field-input" value="${iso(to)}" style="font-size:12px;padding:4px 6px;width:auto"></label>
      <select id="lxlStatus" class="field-select" style="font-size:12px;padding:4px 6px;width:auto" onchange="luxLogRender()"><option value="">All results</option><option value="created">Added to Zoho</option><option value="duplicate">Duplicate</option><option value="failed">Failed</option><option value="invalid">Invalid</option><option value="not selected">Not selected</option></select>
      <input id="lxlQ" class="field-input" placeholder="Search name, company, email, file, uploader…" style="font-size:12px;padding:5px 8px;flex:1;min-width:200px" oninput="luxLogRender()">
      <button class="btn btn-secondary btn-sm" onclick="luxLogLoad()">Apply dates</button>
      <button class="btn btn-secondary btn-sm" onclick="luxLogCsv()">Download CSV</button></div>
    <div id="lxlBack" style="padding:6px 22px;font-size:12px;color:var(--muted);border-bottom:1px solid var(--border)"></div>
    <div id="lxlBody" style="padding:14px 22px;overflow:auto;flex:1"><div class="loading-row"><span class="spinner"></span> Loading…</div></div></div>`;
  document.body.appendChild(o); luxLogLoad().then(luxLogBackfill);
}
// Imports done before the log existed: find them in Zoho by the note the old import wrote into Message
// ("Met by (QNu): …", "Priority: …" and so on) and add them to the log once.
const LUX_OLD_NOTE = /^(Date|ID|Lead type|LinkedIn|Met by \(QNu\)|Source at event|Interest area|Discussion \/ notes|Email notes \(to the point\)|Priority|Next step|Follow-up due|Follow-up status|Customer status|Card \/ contact captured|Verification status|Verification notes|Gifts given|Thank-you email sent|Pipeline value \(Rs Cr\)|Value basis): /m;
let _luxBackDone = false;
async function luxLogBackfill() {
  const box = $('lxlBack'); if (!box || _luxBackDone) return;
  box.innerHTML = '<span class="spinner"></span> Checking Zoho for leads imported before this log started…';
  try {
    if (!CRM_T.leads.loaded) await crmEnsure('leads');
    const leads = (crmLeads || []).concat(crmConvLeads || []).filter(l => l.id && LUX_OLD_NOTE.test(String(l.Message || '')));
    const have = new Set(((await sbFetch('crm_upload_log?select=zoho_id&zoho_id=neq.')) || []).map(r => r.zoho_id));
    const nm = v => (v && typeof v === 'object' ? v.name : v) || '';
    const add = leads.filter(l => !have.has(String(l.id))).map(l => ({
      uploaded_at: l.Created_Time || new Date().toISOString(), uploaded_by: nm(l.Created_By) ? nm(l.Created_By) + ' (Zoho user)' : '', batch_id: 'earlier-' + String(l.Created_Time || '').slice(0, 10),
      file_name: '(imported before the log started)', row_no: null, lead_name: l.Full_Name || [l.First_Name, l.Last_Name].filter(Boolean).join(' '), company: l.Company || '',
      email: l.Email || '', phone: l.Phone || '', lead_generator: nm(l[crmGenKey || 'Lead_Generator']) || nm(l.Lead_Source), owner: nm(l.Owner), status: 'created', zoho_id: String(l.id), message: '' }));
    for (let i = 0; i < add.length; i += 200) await sbFetch('crm_upload_log', { method: 'POST', headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' }, body: JSON.stringify(add.slice(i, i + 200)) });
    _luxBackDone = true;
    box.textContent = add.length ? `Added ${add.length} lead${add.length === 1 ? '' : 's'} imported before this log started (found in Zoho by their import note).` : 'Earlier imports are already in the log.';
    if (add.length) { const f = $('lxlFrom'); const old = add.map(a => a.uploaded_at).sort()[0]; if (f && old && old.slice(0, 10) < f.value) f.value = old.slice(0, 10); await luxLogLoad(); }
  } catch (e) { box.textContent = 'Could not check Zoho for earlier imports: ' + e.message; }
}
async function luxLogLoad() {
  const f = $('lxlFrom').value, t = $('lxlTo').value;
  const q = ['select=*', 'order=uploaded_at.desc', 'limit=5000'];
  if (f) q.push('uploaded_at=gte.' + new Date(f + 'T00:00:00+05:30').toISOString());
  if (t) q.push('uploaded_at=lte.' + new Date(t + 'T23:59:59+05:30').toISOString());
  try { _luxLog = await sbFetch('crm_upload_log?' + q.join('&')) || []; luxLogRender(); }
  catch (e) { $('lxlBody').innerHTML = `<div style="color:#c0392b;font-size:13px">Could not load the log: ${esc(e.message)}</div>`; }
}
function luxLogRows() {
  const st = $('lxlStatus').value, q = $('lxlQ').value.trim().toLowerCase();
  return _luxLog.filter(r => (!st || r.status === st) && (!q || [r.lead_name, r.company, r.email, r.phone, r.file_name, r.uploaded_by, r.lead_generator].join(' ').toLowerCase().includes(q)));
}
function luxLogRender() {
  const rows = luxLogRows(), col = { created: '#10B981', duplicate: '#6B7280', failed: '#EF4444', invalid: '#EF4444', 'not selected': '#F59E0B' };
  const lab = { created: 'Added to Zoho', duplicate: 'Duplicate', failed: 'Failed', invalid: 'Invalid', 'not selected': 'Not selected' };
  const files = new Set(rows.map(r => r.batch_id)).size, added = rows.filter(r => r.status === 'created').length;
  const dt = v => new Date(v).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  $('lxlBody').innerHTML = `<div style="font-size:12px;color:var(--muted);margin-bottom:10px">${rows.length.toLocaleString('en-IN')} rows from ${files} upload${files === 1 ? '' : 's'} · <b style="color:#10B981">${added.toLocaleString('en-IN')} added to Zoho</b></div>
    ${rows.length ? `<div style="overflow:auto;border:1px solid var(--border);border-radius:8px"><table><thead><tr><th>Uploaded</th><th>By</th><th>File</th><th>Row</th><th>Lead</th><th>Company</th><th>Email</th><th>Phone</th><th>Lead Generator</th><th>Result</th><th>Note</th></tr></thead><tbody>
    ${rows.slice(0, 1000).map(r => `<tr><td style="white-space:nowrap">${dt(r.uploaded_at)}</td><td>${esc(r.uploaded_by || '-')}</td><td>${esc(r.file_name || '-')}</td><td class="td-num">${r.row_no ?? ''}</td>
      <td>${r.zoho_id ? `<a href="https://crm.zoho.in/crm/org60027498797/tab/Leads/${esc(r.zoho_id)}" target="_blank" rel="noopener">${esc(r.lead_name || '-')}</a>` : esc(r.lead_name || '-')}</td>
      <td>${esc(r.company || '')}</td><td>${esc(r.email || '')}</td><td>${esc(r.phone || '')}</td><td>${esc(r.lead_generator || '')}</td>
      <td><span style="font-size:10px;font-weight:700;color:${col[r.status] || '#6B7280'};background:${col[r.status] || '#6B7280'}22;border-radius:10px;padding:2px 8px;white-space:nowrap">${lab[r.status] || esc(r.status)}</span></td>
      <td style="font-size:11px;color:var(--muted);white-space:normal;min-width:180px">${esc(r.message || '')}</td></tr>`).join('')}</tbody></table></div>
    ${rows.length > 1000 ? '<div style="font-size:12px;color:var(--muted);margin-top:6px">Showing the first 1,000. Use Download CSV for all.</div>' : ''}` : '<div style="font-size:13px;color:var(--muted)">No uploads in this period.</div>'}`;
}
function luxLogCsv() {
  const rows = luxLogRows(), h = ['uploaded_at', 'uploaded_by', 'file_name', 'row_no', 'lead_name', 'company', 'email', 'phone', 'lead_generator', 'owner', 'status', 'zoho_id', 'message'];
  const q = v => '"' + String(v ?? '').replace(/"/g, '""') + '"';
  const csv = [h.join(',')].concat(rows.map(r => h.map(k => q(r[k])).join(','))).join('\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv' })); a.download = 'OneView_Lead_Upload_Log.csv';
  document.body.appendChild(a); a.click(); a.remove();
}
// Long text (Message, Sales Feedback) shown short in the preview; full text on hover
function luxLongCell(v) {
  v = String(v || '');
  return `<td title="${esc(v)}" style="font-size:11px;white-space:normal;min-width:220px;max-width:320px">${esc(v.length > 160 ? v.slice(0, 160) + '…' : v)}</td>`;
}
function luxClose() { if (_luxBusy && !confirm('Import is running. Close anyway?')) return; document.getElementById('luxOverlay')?.remove(); }
function luxStep1() {
  _luxRows = [];
  $('luxSub').textContent = 'Download the template, fill it, then upload it here.';
  $('luxBody').innerHTML = `
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px">
      <div style="border:1px solid var(--border);border-radius:10px;padding:16px">
        <div style="font-weight:700;margin-bottom:6px">1. Download the template</div>
        <div style="font-size:12px;color:var(--muted);line-height:1.6;margin-bottom:12px">Use this template only. Each column heading is the name of the box on Zoho's Create Lead form, and the value goes into that box. Last Name is required. Columns that are not in the template are not uploaded.</div>
        <button class="btn btn-secondary btn-sm" onclick="luxTemplate(this)">Download template (.xlsx)</button>
      </div>
      <div style="border:1px solid var(--border);border-radius:10px;padding:16px">
        <div style="font-weight:700;margin-bottom:6px">2. Upload the filled sheet</div>
        <div style="font-size:12px;color:var(--muted);line-height:1.6;margin-bottom:12px">You will see every row, with duplicates and wrong dropdown values marked, and choose which leads to add. Nothing is sent to Zoho until you confirm.</div>
        <input id="luxFile" type="file" accept=".xlsx,.xls,.csv" style="display:none" onchange="luxPick(this)"/>
        <button class="btn btn-primary btn-sm" onclick="document.getElementById('luxFile').click()">Choose Excel file</button>
      </div>
    </div>`;
  $('luxFoot').innerHTML = `<button class="btn btn-secondary" onclick="luxClose()">Close</button>`;
}

// Exact Zoho field names, dropdown values and users (needs the zoho-crm function update); falls back to values seen in existing leads
async function luxLoadMeta() {
  if (_luxMeta) return _luxMeta;
  const m = { ok: false, api: {}, pick: {}, users: [], errors: [] };
  let fields = null;
  try {
    const token = await getToken();
    const r = await fetch(ZOHO_CRM_EDGE, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token, apikey: SUPA_KEY }, body: JSON.stringify({ action: 'get_lead_meta' }) });
    const j = await r.json();
    if (j.success) { fields = j.fields; m.users = j.users || []; m.errors = j.errors || []; } else m.errors.push(j.error || 'meta failed');
  } catch (e) { m.errors.push(e.message); }
  Object.keys(LUX_ZOHO).forEach(role => {
    const [labels, fb] = LUX_ZOHO[role];
    const f = fields && fields.find(x => labels.some(l => String(x.l).toLowerCase() === l.toLowerCase()));
    m.api[role] = f ? f.a : fb;
    if (f && f.p && f.p.length) m.pick[role] = f.p.filter(x => x.l && x.l !== '-None-').map(x => ({ l: x.l, v: x.v || x.l }));
  });
  m.ok = !!fields;
  _luxMeta = m; return m;
}

// Contact name compared without titles, dots, extra spaces or case: "Dr. Ricardo  Benn" = "ricardo benn"
function luxNameKey(v) {
  return String(v || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/\b(mr|mrs|ms|miss|dr|prof|shri|smt|sri|er)\b\.?/g, ' ').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
}
// Placeholder e-mails / phones (noemail@test.com, 0000000000) are never used to match duplicates
const luxFakeEmail = e => !e || /^(no|na|none|nil|test|dummy|noemail|no-?reply)[^@]*@|@(test|example|dummy)\./i.test(e);
async function luxLoadExisting() {
  // everything already in Zoho (leads + converted leads) so duplicates can be spotted
  const L = CRM_T.leads;
  if (!L.loaded) {
    for (let i = 0; i < 240 && L.loading; i++) await new Promise(r => setTimeout(r, 500));
    if (!L.loaded) await crmEnsure('leads', true);
  }
  if (!crmConvLeads.length) {
    try { crmConvLeads = (await crmLoadAll('get_converted_leads', 'leads')).rows; } catch (_) { /* the server re-checks anyway */ }
  }
  const all = (crmLeads || []).concat(crmConvLeads || []);
  const emails = new Map(), phones = new Map(), names = new Map();
  const ph = v => { const d = String(v || '').replace(/\D/g, ''); return d.length >= 7 && !/^0+$/.test(d) ? d.slice(-10) : ''; };
  all.forEach(l => {
    const nm = l.Full_Name || [l.First_Name, l.Last_Name].filter(Boolean).join(' ') || l.Last_Name || '';
    const key = luxNameKey(nm); if (key && !names.has(key)) names.set(key, { name: nm, company: l.Company || '' });
    if (l.Email) emails.set(String(l.Email).trim().toLowerCase(), nm);
    ['Phone', 'Phone_2', 'Mobile'].forEach(f => { const p = ph(l[f]); if (p) phones.set(p, nm); });
  });
  _luxIdx = { emails, phones, names, total: all.length, ph };
  // when Zoho's field list could not be read, fall back to values already used in leads
  const m = await luxLoadMeta();
  const seen = (api) => { const set = new Set(); all.forEach(l => { let v = l[api]; if (v && typeof v === 'object') v = v.name; if (v) set.add(String(v).trim()); }); return [...set].sort((a, b) => a.localeCompare(b)); };
  Object.keys(LUX_DROPS).forEach(role => { if ((!m.pick[role] || !m.pick[role].length) && LUX_ZOHO_OPTS[role]) m.pick[role] = LUX_ZOHO_OPTS[role].map(v => ({ l: v, v })); });
  Object.keys(LUX_DROPS).forEach(role => { if (!m.pick[role]) { const vals = seen(m.api[role]); m.pick[role] = vals.map(v => ({ l: v, v })); } });
  if (!m.pick.engagement.length) m.pick.engagement = [{ l: 'Partner', v: 'Partner' }, { l: 'Client', v: 'Client' }];
  // Lead Source: only Website or Events are allowed for uploads (use Zoho's exact spelling when it has them)
  const keep = (m.pick.source || []).filter(x => /^(website|events?)$/i.test(String(x.l).trim()));
  m.pick.source = [/^website$/i, /^events?$/i].map((re, i) => keep.find(x => re.test(String(x.l).trim())) || [{ l: 'Website', v: 'Website' }, { l: 'Events', v: 'Events' }][i]);
}

async function luxTemplate(btn) {
  const old = btn.textContent; btn.disabled = true; btn.textContent = 'Preparing…';
  try {
    await luxLoadExisting();
    const m = _luxMeta, heads = LUX_HEADERS.map(x => x[0]);
    const ws = XLSX.utils.aoa_to_sheet([heads, heads.map(h => LUX_SAMPLE[h] || '')]);
    ws['!cols'] = heads.map(h => ({ wch: Math.max(16, h.length + 4) }));
    const cols = Object.entries(LUX_DROPS).map(([r, h]) => [h, r]);
    const lists = cols.map(([, r]) => (m.pick[r] || []).map(x => x.l));
    const owners = m.users.map(u => u.name);
    const names = cols.map(c => c[0]).concat(['Owner (Zoho users)']), all = lists.concat([owners]);
    const max = Math.max(1, ...all.map(a => a.length));
    const aoa = [names]; for (let i = 0; i < max; i++) aoa.push(all.map(a => a[i] || ''));
    const ws2 = XLSX.utils.aoa_to_sheet(aoa); ws2['!cols'] = names.map(() => ({ wch: 28 }));
    const ws3 = XLSX.utils.aoa_to_sheet([['How to fill this template'],
      ['1. Fill one lead per row on the "Leads" sheet. Delete the sample row first. Do not rename or reorder the column headings.'],
      ['2. Last Name is required. Company is strongly recommended. If you only have a full name, put it in Last Name and One View splits it (last word = Last Name).'],
      ['3. Lead Generator = the event or campaign name, e.g. "Thailand Roundtable 2026". Lead Source must be Website or Event (left blank, it is set to Event).'],
      ['4. Customer Segment must be Defence, Enterprise, International or Academy (blank or Government is left as -None-). Industry, Location, Lead Status and Engagement Type must match the "Allowed values" sheet exactly, or be left blank.'],
      ['5. Lead Owner must be the name of an active Zoho user (see "Allowed values"), or be left blank.'],
      ['6. A lead whose name (First + Last) is already in Zoho, or earlier in this file, is treated as a duplicate and skipped.'],
      ['7. Any other column is ignored.']]);
    ws3['!cols'] = [{ wch: 120 }];
    const wb = { SheetNames: ['Leads', 'Allowed values', 'Instructions'], Sheets: { 'Leads': ws, 'Allowed values': ws2, 'Instructions': ws3 } };
    const out = XLSX.write(wb, { bookType: 'xlsx', type: 'binary' });
    const buf = new ArrayBuffer(out.length), v = new Uint8Array(buf);
    for (let i = 0; i < out.length; i++) v[i] = out.charCodeAt(i) & 0xFF;
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([buf], { type: 'application/octet-stream' }));
    a.download = 'OneView_Leads_Upload_Template.xlsx';
    document.body.appendChild(a); a.click(); document.body.removeChild(a); setTimeout(() => URL.revokeObjectURL(a.href), 1500);
    if (!m.ok) toast('Dropdown lists were taken from existing leads (Zoho field list not available yet).', 'error');
  } catch (e) { toast('Could not prepare template: ' + e.message, 'error'); }
  btn.disabled = false; btn.textContent = old;
}

function luxPick(input) {
  const file = input.files[0]; if (!file) return;
  _luxFile = file.name;
  $('luxBody').innerHTML = '<div class="loading-row"><span class="spinner"></span> Reading the file and checking for duplicates in Zoho…</div>';
  const reader = new FileReader();
  reader.onload = async e => {
    try {
      const wb = XLSX.read(e.target.result, { type: 'binary', cellDates: true });
      const sheet = wb.Sheets['Leads'] || wb.Sheets[wb.SheetNames[0]];
      const raw = XLSX.utils.sheet_to_json(sheet, { defval: '' });
      if (!raw.length) { toast('No rows found in the file', 'error'); luxStep1(); return; }
      await luxLoadExisting();
      luxParse(raw);
    } catch (err) { toast('Could not read file: ' + err.message, 'error'); luxStep1(); }
  };
  reader.readAsBinaryString(file);
  input.value = '';
}

function luxVal(v) {
  if (v instanceof Date) return isNaN(v) ? '' : v.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  return v == null ? '' : String(v).trim();
}
// match a typed value to a dropdown value (ignores case, spaces and "&" / "and")
function luxMatch(role, val) {
  const list = _luxMeta.pick[role] || [];
  if (!list.length) return { ok: true, v: val };
  const n = s => String(s).toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]/g, '');
  const hit = list.find(x => n(x.l) === n(val));
  return hit ? { ok: true, v: hit.v } : { ok: false, v: val };
}
function luxOwner(val) {
  const n = String(val).trim().toLowerCase();
  return _luxMeta.users.find(u => String(u.name).toLowerCase() === n || String(u.email || '').toLowerCase() === n) || null;
}

// A name cell that holds notes or several people, e.g.
//   "Tan Aik Giak (Associate); Muhammad Faridzman Mansor (Consultant); Nazri (to confirm)"
// becomes one person each, with the bracket text used as Job Title (if empty) or kept as a note.
// Zoho rejects a First Name over 40 characters, which is what made such rows fail.
const LUX_NOTEY = /confirm|inferred|\bper\b|on the call|handwritten|match|card|surname|first name|to be |tbc|\bcheck\b/i;
function luxPeople(full) {
  const notes = [];
  let s = String(full || '').replace(/\[([^\]]*)\]?/g, (x, t) => { notes.push(t.trim()); return ' '; });
  const out = [];
  s.split(/;/).forEach(piece => {
    const par = [];
    piece = piece.replace(/\(([^()]*)\)/g, (x, t) => { par.push(t.trim()); return ' '; }).replace(/[()]/g, ' ');
    const parts = piece.split(',').map(x => x.replace(/\s+/g, ' ').trim()).filter(Boolean);
    const names = parts.filter((x, i) => i === 0 || (x.split(' ').length >= 2 && !/^[A-Z.]+$/.test(x.replace(/\s/g, ''))));
    const suffix = parts.filter(x => !names.includes(x));
    let title = '', note = [];
    const roleWord = /associate|consultant|manager|director|head|officer|ceo|cto|cfo|coo|ciso|founder|engineer|executive|lead|president|chair|partner|specialist|scientist|analyst|secretary|professor|dean|advisor|adviser|vp|svp|evp|member/i;
    par.forEach(t => { if (LUX_NOTEY.test(t) || /^".*"/.test(t) || (/^[A-Z][a-z]+$/.test(t) && !roleWord.test(t))) note.push(t); else if (!title && roleWord.test(t)) title = t; else note.push(t); });
    if (suffix.length) note.push(suffix.join(', '));
    names.forEach(nm => { nm = nm.replace(/[.,\s]+$/, '').trim(); if (nm) out.push({ name: nm, title, note: note.join('; ') }); });
  });
  if (notes.length && out.length) out[0].note = [out[0].note].concat(notes).filter(Boolean).join('; ');
  return out;
}
function luxExpand(raw) {
  const all = [];
  raw.forEach((r, n) => {
    const keys = Object.keys(r), role = h => { const t = LUX_BYNORM[luxNorm(h)]; return t ? t.r : (LUX_ALIAS[luxNorm(h)] || ''); };
    const nk = keys.filter(h => ['first', 'last', 'contact'].includes(role(h)));
    const byRole = rl => nk.filter(h => role(h) === rl).map(h => luxVal(r[h])).join(' ');
    const full = [byRole('first'), byRole('last'), byRole('contact')].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
    const messy = /[()\[\];]/.test(full) || /,/.test(full) || byRole('first').length > 40;
    if (!messy) { all.push(Object.assign({}, r, { __n: n })); return; }
    const people = luxPeople(full);
    if (!people.length) { const c = Object.assign({}, r, { __n: n }); nk.forEach(h => delete c[h]); all.push(c); return; }
    // One lead per row: the first person is the lead; everyone else is listed, comma-separated, in the Message
    const p = people[0], others = people.slice(1).map(x => x.name + (x.title ? ' (' + x.title + ')' : '') + (x.note ? ' [' + x.note + ']' : ''));
    const c = Object.assign({}, r, { __n: n, __split: others.length ? others.join(', ') : '' });
    nk.forEach(h => delete c[h]); c['Contact name'] = p.name; c.__title = p.title; c.__namenote = p.note;
    all.push(c);
  });
  return all;
}
function luxParse(raw) {
  _luxIgnored = [];
  const m = _luxMeta, seenE = new Map(), seenP = new Map(), rows = [];
  luxExpand(raw).forEach(r => {
    const n = r.__n, xTitle = r.__title || '', xNote = r.__namenote || '', xSplit = r.__split || '';
    ['__n', '__title', '__namenote', '__split'].forEach(k => delete r[k]);
    const cells = {}, extra = [];                      // role -> value ; headings that go to the note
    let any = false, first = '', last = '';
    Object.keys(r).forEach(h => {
      const v = luxVal(r[h]); if (v === '') return; any = true;
      const t = LUX_BYNORM[luxNorm(h)], role = t ? t.r : (LUX_ALIAS[luxNorm(h)] || '');
      if (role === 'first') first = v; else if (role === 'last') last = v;
      else if (role) { if (!cells[role]) cells[role] = v; }
      else extra.push(String(h).trim());
    });
    if (!any) return;
    if (/^example\b/i.test(cells.company || '') && /example\.com$/i.test(cells.email || '')) return;    // untouched sample row
    if (!first && last && /\s/.test(last.trim())) { const p = last.trim().split(/\s+/); last = p.pop(); first = p.join(' '); }   // full name typed in Last Name
    if (xTitle && !cells.designation) cells.designation = xTitle;
    if (cells.contact && !last) { const p = cells.contact.split(/\s+/); last = p.length > 1 ? p.pop() : p[0]; first = first || p.join(' '); }
    const rec = {}, notes = [], warn = [], disp = {}; let badSrc = '';
    let lastCopied = false;
    if (!last && first) { last = first.trim(); lastCopied = true; }      // Zoho needs a Last Name: reuse the First Name
    let nameFromCompany = false;
    if (!last && !first && cells.company) { last = String(cells.company).trim(); nameFromCompany = true; }   // no name at all: use the Company as Last Name
    if (first) rec.First_Name = first; if (last) rec.Last_Name = last;
    if (nameFromCompany) warn.push('No contact name: Company "' + last + '" used as Last Name');
    if (xNote) notes.push('Name note: ' + xNote);
    if (xSplit) { notes.push('Other contacts: ' + xSplit); warn.push('Several people in this row: lead added for the first, others listed in Message'); }
    if (first.length > 40) { rec.First_Name = first.slice(0, 40).trim(); warn.push('First Name shortened to 40 characters (Zoho limit)'); }
    if (lastCopied) warn.push('Last Name was empty: First Name "' + last + '" used as Last Name');
    disp.contact = lastCopied ? last : [first, last].filter(Boolean).join(' ');
    if (cells.company) rec[m.api.company] = cells.company;
    if (cells.designation) rec[m.api.designation] = cells.designation;
    if (cells.email) rec[m.api.email] = cells.email;
    if (cells.phone) rec[m.api.phone] = cells.phone;
    if (cells.gen && /^(website|events?)$/i.test(cells.gen.trim())) { if (!cells.source) cells.source = cells.gen.trim(); delete cells.gen; warn.push('Lead Generator only says "' + cells.source + '": put the event name there (e.g. "Maryland Trade Mission 2026") so Lead Generator is filled'); }
    if (cells.phone2) rec[m.api.phone2] = cells.phone2;
    if (cells.gen) rec[m.api.gen] = cells.gen;
    if (cells.message) notes.push(cells.message);
    if (cells.feedback) rec[m.api.feedback] = cells.feedback;
    if (!cells.source && cells.gen) cells.source = ((m.pick.source || [])[1] || { l: 'Events' }).l;          // event uploads default to Events
    // Customer Segment must be one of Zoho's four; anything else (Prospect, Government / Ministry…) is worked out from Location / Industry / Company
    // Blank or Government stays blank (-None- in Zoho); other values that are not Zoho options are worked out from Location / Industry / Company
    if (cells.segment && /govern|ministry|\bgovt\b|public sector|\bpsu\b/i.test(cells.segment)) delete cells.segment;
    else if (cells.segment && !luxMatch('segment', cells.segment).ok) { cells.segment = luxAutoSeg(cells); }
    // "Event" and "Events" mean the same Lead Source: use whichever spelling Zoho has
    if (cells.source && /^events?$/i.test(cells.source.trim())) { const ev = (m.pick.source || []).find(x => /^events?$/i.test(String(x.l).trim())); if (ev) cells.source = ev.l; }
    Object.keys(LUX_DROPS).forEach(role => {
      const v = cells[role]; if (!v) return;
      const hd = LUX_DROPS[role];
      const mt = luxMatch(role, v);
      if (!mt.ok && role === 'source') { badSrc = v; return; }
      if (mt.ok) rec[m.api[role]] = mt.v; else { warn.push(`${hd} "${v}" is not in the Zoho dropdown (saved in the note instead)`); notes.push(`${hd}: ${v}`); }
      disp[role] = v;
    });
    if (cells.owner) {
      const u = luxOwner(cells.owner);
      if (u) rec.Owner = { id: u.id }; else { warn.push(`Owner "${cells.owner}" is not a Zoho user (saved in the note instead)`); notes.push(`Owner: ${cells.owner}`); }
      disp.owner = cells.owner;
    }
    extra.forEach(h => { if (!_luxIgnored.includes(h)) _luxIgnored.push(h); });
    if (notes.length) rec[m.api.message] = notes.join('\n');
    if (!cells.company) warn.push('Company is empty (will be saved as "Unknown")');
    if (!rec[m.api.gen]) warn.push('Lead Generator is empty: add the event name');
    disp.company = cells.company || ''; disp.email = cells.email || ''; disp.phone = cells.phone || ''; disp.gen = cells.gen || '';
    const row = { n: n + 2, rec, disp, status: 'ok', note: '', selected: true };
    const email = luxFakeEmail(cells.email) ? '' : (cells.email || '').toLowerCase(), ph = _luxIdx.ph(cells.phone), nk = luxNameKey(rec.First_Name === rec.Last_Name ? rec.Last_Name : [rec.First_Name, rec.Last_Name].filter(Boolean).join(' '));
    disp.contact = disp.contact || cells.contact || '';
    if (!rec.Last_Name) { row.status = 'bad'; row.note = 'Last Name is missing'; }
    else if (badSrc) { row.status = 'bad'; row.note = `Lead Source "${badSrc}" is not allowed: use ${(m.pick.source || []).map(x => x.l).join(' or ') || 'Website or Event'}`; }
    else if (cells.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(cells.email)) { row.status = 'bad'; row.note = 'Email looks invalid'; }
    // Duplicate = the same contact name is already in Zoho, or earlier in this file
    else if (nk && _luxIdx.names.has(nk)) { const x = _luxIdx.names.get(nk); row.status = 'dup'; row.note = 'Contact name already in Zoho: ' + x.name + (x.company ? ' (' + x.company + ')' : ''); }
    else if (nk && seenE.has('n:' + nk)) { row.status = 'dup'; row.note = 'Same contact name as row ' + seenE.get('n:' + nk) + ' in this file'; }
    else {
      // a matching e-mail or phone under a different name is only a warning
      const other = (email && _luxIdx.emails.get(email)) || (ph && _luxIdx.phones.get(ph));
      if (other) warn.push('Email or phone also belongs to "' + other + '" in Zoho (different name, so it will still be added)');
      if (warn.length) { row.status = 'warn'; row.note = warn.join('; '); }
    }
    if (row.status === 'ok' || row.status === 'warn') { if (nk) seenE.set('n:' + nk, row.n); }
    else row.selected = false;
    rows.push(row);
  });
  if (!rows.length) { toast('No lead rows found. Please use the template.', 'error'); luxStep1(); return; }
  _luxRows = rows; _luxShow = ''; luxRender();
}

function luxShow(k) { _luxShow = (k && _luxShow !== k) ? k : ''; luxRender(); }
function luxCounts() {
  const c = { ok: 0, warn: 0, dup: 0, bad: 0, sel: 0 };
  _luxRows.forEach(r => { c[r.status]++; if (r.selected) c.sel++; });
  return c;
}
function luxRender() {
  const c = luxCounts(), pill = (t, col) => `<span style="font-size:10px;font-weight:700;color:${col};background:${col}22;border:1px solid ${col}55;border-radius:10px;padding:2px 8px;white-space:nowrap">${t}</span>`;
  const sel = r => r.status === 'ok' || r.status === 'warn';
  // clickable counts: show only that group of rows (click again for all)
  const fp = (k, t, col) => `<span onclick="luxShow('${k}')" title="Show only these rows" style="cursor:pointer;font-size:11px;font-weight:700;color:${col};background:${_luxShow === k ? col + '44' : col + '22'};border:${_luxShow === k ? 2 : 1}px solid ${_luxShow === k ? col : col + '55'};border-radius:10px;padding:3px 9px;white-space:nowrap">${t}</span>`;
  $('luxSub').textContent = `${_luxRows.length} rows read · checked against ${_luxIdx.total.toLocaleString('en-IN')} leads already in Zoho · import version 16-Dec-12:25`;
  $('luxBody').innerHTML = `
    <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:12px">
      ${fp('ok', c.ok + ' ready', '#10B981')} ${c.warn ? fp('warn', c.warn + ' with warnings', '#F59E0B') : ''} ${fp('dup', c.dup + ' duplicates (skipped)', '#6B7280')} ${c.bad ? fp('bad', c.bad + ' invalid', '#EF4444') : ''}
      ${_luxShow ? `<button class="btn btn-secondary btn-xs" onclick="luxShow('')">Show all ${_luxRows.length}</button>` : '<span style="font-size:11px;color:var(--muted)">Click a count to see only those rows</span>'}
      <span style="flex:1"></span>
      <button class="btn btn-secondary btn-sm" onclick="luxAll(true)">Select all valid</button>
      <button class="btn btn-secondary btn-sm" onclick="luxAll(false)">Select none</button>
    </div>
    ${_luxIgnored.length ? `<div style="font-size:12px;background:#FEF3C7;border:1px solid #F59E0B55;border-radius:8px;padding:8px 12px;margin-bottom:10px">These columns have no matching box in Zoho and will not be uploaded: <b>${esc(_luxIgnored.join(', '))}</b></div>` : ''}
    <div style="overflow:auto;max-height:52vh;border:1px solid var(--border);border-radius:8px"><table>
      <thead><tr><th style="width:34px"></th><th>Row</th><th>Status</th><th>Contact</th><th>Company</th><th>Job Title</th><th>Email</th><th>Phone</th><th>Customer Segment</th><th>Industry</th><th>Location</th><th>Lead Generator</th><th>Lead Source</th><th>Lead Status</th><th>Lead Owner</th><th>Message</th><th>Sales Feedback</th><th>Check result</th></tr></thead>
      <tbody>${_luxRows.map((r, i) => {
        if (_luxShow && r.status !== _luxShow) return '';
        const col = { ok: '#10B981', warn: '#F59E0B', dup: '#6B7280', bad: '#EF4444' }[r.status], lab = { ok: 'Ready', warn: 'Check', dup: 'Duplicate', bad: 'Invalid' }[r.status], d = r.disp;
        return `<tr style="${sel(r) ? '' : 'opacity:.6'}"><td><input type="checkbox" ${r.selected ? 'checked' : ''} ${sel(r) ? '' : 'disabled'} onchange="luxToggle(${i},this.checked)"/></td>
          <td class="td-num">${r.n}</td><td>${pill(lab, col)}</td><td>${esc(d.contact || '')}</td><td>${esc(d.company || '')}</td><td>${esc(r.rec[_luxMeta.api.designation] || '')}</td><td>${esc(d.email || '')}</td><td>${esc(d.phone || '')}</td>
          <td>${esc(d.segment || '-None-')}</td><td>${esc(d.industry || '')}</td><td>${esc(d.location || '')}</td><td>${esc(d.gen || '')}</td><td>${esc(d.source || '')}</td><td>${esc(d.status || '')}</td><td>${esc(d.owner || '')}</td>${luxLongCell(r.rec[_luxMeta.api.message])}${luxLongCell(r.rec[_luxMeta.api.feedback])}
          <td style="font-size:11px;color:var(--muted);white-space:normal;min-width:200px">${esc(r.note)}</td></tr>`;
      }).join('')}</tbody></table></div>`;
  $('luxFoot').innerHTML = `<button class="btn btn-secondary" onclick="luxStep1()">← Choose another file</button><span style="flex:1"></span>
    <button class="btn btn-secondary" onclick="luxClose()">Cancel</button>
    <button class="btn btn-primary" ${c.sel ? '' : 'disabled'} onclick="luxImport()">Add ${c.sel} lead${c.sel === 1 ? '' : 's'} to Zoho</button>`;
}
function luxToggle(i, v) { _luxRows[i].selected = v; const c = luxCounts(); const b = $('luxFoot').querySelector('.btn-primary'); b.disabled = !c.sel; b.textContent = `Add ${c.sel} lead${c.sel === 1 ? '' : 's'} to Zoho`; }
function luxAll(v) { _luxRows.forEach(r => { if (r.status === 'ok' || r.status === 'warn') r.selected = v; }); luxRender(); }

async function luxImport() {
  const todo = _luxRows.filter(r => r.selected); if (!todo.length) return;
  if (!confirm(`Add ${todo.length} lead(s) to Zoho CRM?`)) return;
  _luxBusy = true;
  const res = { created: 0, dup: 0, failed: [] }, log = [], batch = (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()));
  $('luxFoot').innerHTML = '';
  try {
    for (let i = 0; i < todo.length; i += 20) {
      $('luxBody').innerHTML = `<div class="loading-row"><span class="spinner"></span> Adding leads to Zoho… ${Math.min(i, todo.length)} / ${todo.length}</div>`;
      const chunk = todo.slice(i, i + 20), token = await getToken();
      const r = await fetch(ZOHO_CRM_EDGE, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token, apikey: SUPA_KEY },
        body: JSON.stringify({ action: 'create_leads', check_duplicates: false, leads: chunk.map(x => x.rec) }) });
      const j = await r.json();
      if (!j.success) throw new Error(j.error || 'Zoho request failed');
      (j.results || []).forEach((x, k) => {
        const c = chunk[k], d = c.disp;
        log.push({ batch_id: batch, file_name: _luxFile, row_no: c.n, lead_name: d.contact || '', company: d.company || '', email: d.email || '', phone: d.phone || '',
          lead_generator: d.gen || '', owner: d.owner || '', status: x && x.ok ? 'created' : x && x.duplicate ? 'duplicate' : 'failed', zoho_id: (x && x.id) || '',
          message: x && !x.ok ? String(x.error || '') : '', uploaded_by: (typeof SESSION !== 'undefined' && SESSION && SESSION.email) || '' });
        if (x && x.ok) res.created++;
        else if (x && x.duplicate) res.dup++;
        else res.failed.push({ n: chunk[k].n, name: chunk[k].disp.contact, why: (x && x.error) || 'Unknown error' });
      });
    }
  } catch (e) { res.failed.push({ n: '-', name: 'Import stopped', why: e.message }); }
  // rows skipped before sending (duplicates / invalid / not ticked) are logged too
  _luxRows.filter(r => !r.selected).forEach(r => log.push({ batch_id: batch, file_name: _luxFile, row_no: r.n, lead_name: r.disp.contact || '', company: r.disp.company || '',
    email: r.disp.email || '', phone: r.disp.phone || '', lead_generator: r.disp.gen || '', owner: r.disp.owner || '', status: r.status === 'dup' ? 'duplicate' : r.status === 'bad' ? 'invalid' : 'not selected',
    zoho_id: '', message: r.note || '', uploaded_by: (typeof SESSION !== 'undefined' && SESSION && SESSION.email) || '' }));
  try { for (let i = 0; i < log.length; i += 200) await sbFetch('crm_upload_log', { method: 'POST', headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' }, body: JSON.stringify(log.slice(i, i + 200)) }); }
  catch (e) { toast('Leads were added, but the upload log could not be saved: ' + e.message, 'error'); }
  _luxBusy = false;
  CRM_T.leads.loaded = false; CRM_T.conv.loaded = false; _luxIdx = null;
  $('luxSub').textContent = 'Import finished';
  $('luxBody').innerHTML = `
    <div style="display:flex;gap:10px;margin-bottom:14px;flex-wrap:wrap">
      <div style="border:2px solid #10B981;border-radius:10px;padding:12px 18px"><div style="font-size:26px;font-weight:800;color:#10B981">${res.created}</div><div style="font-size:12px;color:var(--muted)">added to Zoho</div></div>
      <div style="border:2px solid #6B7280;border-radius:10px;padding:12px 18px"><div style="font-size:26px;font-weight:800">${res.dup}</div><div style="font-size:12px;color:var(--muted)">skipped, already in Zoho</div></div>
      <div style="border:2px solid ${res.failed.length ? '#EF4444' : 'var(--border)'};border-radius:10px;padding:12px 18px"><div style="font-size:26px;font-weight:800;color:${res.failed.length ? '#EF4444' : 'inherit'}">${res.failed.length}</div><div style="font-size:12px;color:var(--muted)">failed</div></div>
    </div>
    ${res.failed.length ? `<div style="font-weight:700;margin-bottom:6px">Failed rows</div><div style="overflow:auto;max-height:40vh;border:1px solid var(--border);border-radius:8px"><table><thead><tr><th>Row</th><th>Lead</th><th>Reason</th></tr></thead><tbody>
      ${res.failed.map(f => `<tr><td class="td-num">${f.n}</td><td>${esc(f.name)}</td><td style="white-space:normal">${esc(f.why)}</td></tr>`).join('')}</tbody></table></div>` : ''}`;
  $('luxFoot').innerHTML = `<button class="btn btn-primary" onclick="luxClose()">Done</button>`;
  toast(`${res.created} lead(s) added to Zoho.`, res.failed.length ? 'error' : 'success');
}
