// ── CRM updates: add a sales update to a Zoho lead or deal from One View ──────────
// Add update (one lead or deal) and Paste updates (several at once, e.g. summaries written by Claude).
// One View writes through its own Zoho connection (crm-update function), so the sales people need no write
// permission in Zoho. Each person can update only the leads and deals they own; Admin and CMO any.
const CRM_UPD_FN = SUPA_URL + '/functions/v1/crm-update';
const CRM_ZOHO_ORG = 'org60027498797';
let crmUpdMeta = null;

async function crmUpdCall(body) {
  const token = await getToken();
  const r = await fetch(CRM_UPD_FN, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: SUPA_KEY, Authorization: 'Bearer ' + token }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error(j.error || ('Error ' + r.status));
  return j;
}
async function crmUpdLoadMeta() {
  if (!crmUpdMeta) crmUpdMeta = await crmUpdCall({ action: 'meta' });
  return crmUpdMeta;
}
function crmUpdZohoLink(mod, id) { return `https://crm.zoho.in/crm/${CRM_ZOHO_ORG}/tab/${mod}/${encodeURIComponent(id)}`; }
// Deal stages: the ones your deals actually use first (in pipeline order), then the other stages Zoho lists
const CRM_STAGE_ORDER = ['Raw Lead', 'Qualified Lead', 'Qualification', 'Discovery and Validation', 'Needs Analysis', 'Value Proposition', 'Id. Decision Makers', 'Proposal',
  'Proposal/Price Quote', 'Negotiation', 'Negotiation/Review', 'Closure', 'Closed Won', 'Lost', 'Retired'];
function crmUpdStages(current) {
  const rank = s => { const i = CRM_STAGE_ORDER.indexOf(s); return i < 0 ? 99 : i; };
  const used = [...new Set([current, ...(typeof crmDeals !== 'undefined' ? crmDeals : []).map(d => d.Stage)].filter(Boolean))].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
  const other = ((crmUpdMeta && crmUpdMeta.stages) || []).filter(s => !used.includes(s));
  return { used, other };
}
function crmUpdModal(html, wide) {
  const o = document.createElement('div');
  o.className = 'crm-upd-overlay';
  o.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.55);z-index:100000;display:flex;align-items:center;justify-content:center;padding:20px';
  o.innerHTML = `<div class="crm-upd-box" style="background:var(--surface);border-radius:14px;width:100%;max-width:${wide ? 980 : 760}px;max-height:92vh;overflow-y:auto;box-shadow:0 8px 40px rgba(0,0,0,0.25)">${html}</div>`;
  o.addEventListener('mousedown', e => { if (e.target === o && !o.querySelector('textarea')?.value) o.remove(); });
  document.body.appendChild(o);
  return o;
}
const crmUpdHead = (title, sub) => `<div style="padding:16px 20px;border-bottom:1px solid var(--border);display:flex;align-items:flex-start;justify-content:space-between;gap:12px;position:sticky;top:0;background:var(--surface);z-index:1">
  <div style="min-width:0"><div style="font-size:15px;font-weight:700">${title}</div>${sub ? `<div style="font-size:12px;color:var(--muted);margin-top:2px">${sub}</div>` : ''}</div>
  <button onclick="this.closest('.crm-upd-overlay').remove()" aria-label="Close" style="background:none;border:none;font-size:20px;cursor:pointer;color:var(--muted);line-height:1">\u2715</button></div>`;
const crmUpdFmt = v => { try { return new Date(v).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }); } catch (_) { return v || ''; } };

// ── One lead or deal ─────────────────────────────────────────────
async function crmUpdOpen(mod, id, name) {
  document.querySelectorAll('.crm-upd-overlay').forEach(x => x.remove());
  const deal = mod === 'Deals';
  const o = crmUpdModal(crmUpdHead('Add update \u00B7 ' + esc(name || (deal ? 'Deal' : 'Lead')), 'Saved straight to Zoho CRM') + `<div id="crmUpdBody" style="padding:18px 20px"><div class="loading-row"><span class="spinner"></span> Loading from Zoho\u2026</div></div>`);
  let rec;
  try { await crmUpdLoadMeta(); rec = await crmUpdCall({ action: 'record', module: mod, id }); }
  catch (e) { o.querySelector('#crmUpdBody').innerHTML = `<div style="color:#B91C1C;font-size:13px">${esc(e.message)}</div>`; return; }
  const M = crmUpdMeta, logLabel = deal ? M.deal_log : M.lead_log;
  const st = deal ? crmUpdStages(rec.status) : { used: M.lead_statuses || [], other: [] };
  const optHtml = st.used.filter(s => s !== rec.status).map(s => `<option>${esc(s)}</option>`).join('') + (st.other.length ? `<optgroup label="Other stages in Zoho">${st.other.map(s => `<option>${esc(s)}</option>`).join('')}</optgroup>` : '');
  const notes = (rec.notes || []).map(n => `<div style="border-top:1px solid var(--border);padding:8px 0"><div style="font-size:11px;color:var(--muted)">${esc(crmUpdFmt(n.at))}${n.by ? ' \u00B7 ' + esc(n.by) : ''}${n.title ? ' \u00B7 ' + esc(n.title) : ''}</div><div style="font-size:12.5px;white-space:pre-wrap;margin-top:2px">${esc(n.text)}</div></div>`).join('');
  const recent = `<div style="margin-top:18px"><div style="font-size:11px;font-weight:700;color:var(--muted);text-transform:uppercase;letter-spacing:.04em;margin-bottom:4px">Recent updates in Zoho</div>
    ${rec.log_tail ? `<div style="font-size:11px;font-weight:600;color:var(--muted);margin-top:6px">${esc(logLabel)}</div><div style="font-size:12.5px;white-space:pre-wrap;background:var(--surface2,#F7F7F8);border-radius:8px;padding:8px 10px;margin:4px 0 8px;max-height:180px;overflow:auto">${esc(rec.log_tail)}</div>` : ''}
    ${notes || (rec.log_tail ? '' : '<div style="font-size:12.5px;color:var(--muted)">No updates yet.</div>')}</div>`;
  const body = o.querySelector('#crmUpdBody');
  const ownerLine = `<div style="font-size:12px;color:var(--muted);margin-bottom:12px">Owner: <b style="color:var(--text)">${esc(rec.owner.name || '-')}</b>${deal && rec.last_contact ? ' \u00B7 Last contact ' + esc(rec.last_contact.split('-').reverse().join('/')) : ''} \u00B7 <a href="${crmUpdZohoLink(mod, id)}" target="_blank" rel="noopener">Open in Zoho \u2197</a></div>`;
  if (!rec.can) {
    body.innerHTML = ownerLine + `<div style="background:#FEF3C7;color:#92400E;border-radius:8px;padding:10px 12px;font-size:13px">This ${deal ? 'deal' : 'lead'} belongs to ${esc(rec.owner.name || 'someone else')} in Zoho. Only its owner, Admin or CMO can add updates.</div>` + recent;
    return;
  }
  body.innerHTML = ownerLine + `
    <label class="field-label" for="crmUpdText">Update</label>
    <textarea id="crmUpdText" class="field-input" rows="7" style="resize:vertical" placeholder="What happened: paste the summary from Claude, or write it here"></textarea>
    <div style="display:grid;grid-template-columns:1fr 1.4fr .8fr;gap:10px;margin-top:10px">
      <div><label class="field-label" for="crmUpdStatus">${deal ? 'Stage' : 'Lead status'}</label>
        <select id="crmUpdStatus" class="field-input"><option value="">${deal ? 'Keep stage' : 'Keep status'}${rec.status ? ' (' + esc(rec.status) + ')' : ''}</option>${optHtml}</select></div>
      <div><label class="field-label" for="crmUpdNext">Next step</label><input id="crmUpdNext" class="field-input" maxlength="250" placeholder="${deal ? 'Added to the Next Step Form' : 'Added as a Zoho task'} (optional)"></div>
      <div><label class="field-label" for="crmUpdBy">By</label><input id="crmUpdBy" type="date" class="field-input"></div>
    </div>
    <div style="display:flex;gap:16px;flex-wrap:wrap;margin-top:10px;font-size:12.5px">
      <label style="display:flex;gap:6px;align-items:center"><input type="checkbox" id="crmUpdLog" checked> Also add to ${esc(logLabel)}</label>
      ${deal ? '<label style="display:flex;gap:6px;align-items:center"><input type="checkbox" id="crmUpdLast" checked> Set Last Contact to today</label>' : ''}
    </div>
    <div style="font-size:11.5px;color:var(--muted);margin-top:8px">The update is saved as a note on the ${deal ? 'deal' : 'lead'} in Zoho, with your name.</div>
    <div id="crmUpdMsg" style="margin-top:10px"></div>
    <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:12px">
      <button class="btn btn-secondary btn-sm" onclick="this.closest('.crm-upd-overlay').remove()">Cancel</button>
      <button class="btn btn-primary btn-sm" id="crmUpdSave" onclick="crmUpdSave('${mod}','${esc(id)}')">Save to Zoho</button>
    </div>` + recent;
  setTimeout(() => o.querySelector('#crmUpdText')?.focus(), 50);
}
async function crmUpdUndo(btn, logId) {
  if (!confirm('Undo this update? The note is deleted from Zoho and the fields it changed are put back.')) return;
  btn.disabled = true; btn.textContent = 'Undoing\u2026';
  try {
    const r = await crmUpdCall({ action: 'undo', log_id: logId });
    btn.outerHTML = `<span style="font-size:12px;font-weight:700;color:var(--muted)">Undone${(r.warnings || []).length ? ': ' + esc(r.warnings.join(' ')) : ''}</span>`;
    toast('Update undone in Zoho', 'success');
  } catch (e) { btn.disabled = false; btn.textContent = 'Undo'; toast(e.message, 'error'); }
}
function crmUpdResultHtml(r) {
  const lab = { note: 'note', Action_Items: (crmUpdMeta && crmUpdMeta.deal_log) || 'Status & Action Items', Sales_Feedback: (crmUpdMeta && crmUpdMeta.lead_log) || 'Sales Feedback',
    Stage: 'stage', Lead_Status: 'lead status', Last_Contact: 'last contact', Subform_1: 'next step', task: 'next-step task' };
  const saved = (r.done || []).map(k => lab[k] || k);
  return `<div style="background:#ECFDF5;color:#065F46;border-radius:8px;padding:8px 12px;font-size:12.5px;display:flex;justify-content:space-between;align-items:center;gap:10px"><span>Saved to Zoho: ${esc(saved.join(', '))}.</span>${r.log_id ? `<button class="btn btn-secondary btn-xs" onclick="crmUpdUndo(this,${Number(r.log_id)})">Undo</button>` : ''}</div>` +
    (r.warnings || []).map(w => `<div style="background:#FEF3C7;color:#92400E;border-radius:8px;padding:8px 12px;font-size:12.5px;margin-top:6px">${esc(w)}</div>`).join('');
}
async function crmUpdSave(mod, id) {
  const text = ($('crmUpdText').value || '').trim(), btn = $('crmUpdSave'), msg = $('crmUpdMsg');
  if (text.length < 3) { msg.innerHTML = '<div style="color:#B91C1C;font-size:12.5px">Write or paste the update first.</div>'; return; }
  btn.disabled = true; btn.textContent = 'Saving\u2026'; msg.innerHTML = '';
  try {
    const r = await crmUpdCall({ action: 'add_update', module: mod, id, text, status: $('crmUpdStatus').value, next_step: $('crmUpdNext').value.trim(), next_by: $('crmUpdBy').value,
      to_log: $('crmUpdLog').checked, last_contact: $('crmUpdLast') ? $('crmUpdLast').checked : false });
    msg.innerHTML = crmUpdResultHtml(r);
    $('crmUpdText').value = ''; $('crmUpdNext').value = ''; $('crmUpdBy').value = '';
    toast('Update saved to Zoho', 'success');
    btn.disabled = false; btn.textContent = 'Save another update';
  } catch (e) {
    msg.innerHTML = `<div style="background:#FEE2E2;color:#B91C1C;border-radius:8px;padding:8px 12px;font-size:12.5px">${esc(e.message)}</div>`;
    btn.disabled = false; btn.textContent = 'Save to Zoho';
  }
}

// ── Several at once ──────────────────────────────────────────────
const CRM_PASTE_PROMPT = `For each customer I have been in touch with, write a short update for our CRM in exactly this format:

customer@company.com
What happened, in 2 to 5 sentences: what they said, what we sent or agreed.
Next step: what we do next, and by when

Start every update with the customer's email address on its own line, and leave a blank line between updates. Do not add anything else.`;
let crmPaste = { blocks: [], results: {} };
function crmPasteOpen() {
  document.querySelectorAll('.crm-upd-overlay').forEach(x => x.remove());
  crmUpdModal(crmUpdHead('Paste updates', 'Paste the updates for several leads and deals at once; One View files each one under the right lead or deal in Zoho') + `
    <div style="padding:18px 20px">
      <div style="background:var(--surface2,#F7F7F8);border:1px solid var(--border);border-radius:10px;padding:12px 14px">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><div style="font-size:13px;font-weight:700">1. Ask Claude for the updates in this format</div>
          <button class="btn btn-secondary btn-xs" onclick="navigator.clipboard.writeText(CRM_PASTE_PROMPT).then(()=>toast('Copied. Paste it into Claude','success'))">Copy the request</button></div>
        <pre style="white-space:pre-wrap;font-family:inherit;font-size:12.5px;line-height:1.5;margin:8px 0 0;color:var(--muted)">${esc(CRM_PASTE_PROMPT)}</pre>
      </div>
      <label class="field-label" for="crmPasteText" style="margin-top:14px;display:block">2. Paste Claude's answer</label>
      <textarea id="crmPasteText" class="field-input" rows="9" style="resize:vertical" placeholder="priya@acme.com&#10;Shared the QShield proposal; she will take it to her CISO this week.&#10;Next step: call on Friday to confirm the pilot scope&#10;&#10;rahul@bank.in&#10;…"></textarea>
      <div style="display:flex;justify-content:flex-end;margin-top:10px"><button class="btn btn-primary btn-sm" id="crmPasteFind" onclick="crmPasteFind()">Find in Zoho</button></div>
      <div id="crmPasteReview" style="margin-top:6px"></div>
    </div>`, true);
  setTimeout(() => $('crmPasteText')?.focus(), 50);
}
// Split Claude's answer into one block per email address
function crmPasteParse(raw) {
  const lines = String(raw || '').replace(/\r/g, '').replace(/\[([^\]]+)\]\(mailto:[^)]+\)/gi, '$1').split('\n');
  const blocks = []; let cur = null;
  for (const line of lines) {
    const clean = line.replace(/[*_`#>]/g, '').replace(/^\s*(?:[-\u2022]\s+|\d+[.)]\s+)?/, '').trim();
    const m = clean.length <= 140 && clean.match(/^(?:e-?mail\s*[:\-\u2013]\s*)?<?(?:mailto:)?([^\s<>@,;]+@[^\s<>@,;]+\.[a-z]{2,})>?(?:\s*(?:[-\u2013\u2014:|(].*)?)?$/i);
    if (m) { cur = { email: m[1].toLowerCase(), lines: [] }; blocks.push(cur); continue; }
    if (cur) cur.lines.push(line);
  }
  return blocks.map(b => {
    const text = b.lines.join('\n').replace(/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/gm, '').replace(/\n{3,}/g, '\n\n').trim();
    const nx = text.match(/^\s*(?:[-*\u2022]\s*)?\**next steps?\**\s*[:\-\u2013]\s*\**\s*(.+)$/im);
    return { email: b.email, text, next: nx ? nx[1].replace(/\*+/g, '').trim().slice(0, 250) : '' };
  }).filter(b => b.text.length >= 3);
}
async function crmPasteFind() {
  const blocks = crmPasteParse($('crmPasteText').value), box = $('crmPasteReview'), btn = $('crmPasteFind');
  if (!blocks.length) { box.innerHTML = '<div style="color:#B91C1C;font-size:12.5px;margin-top:8px">No updates found. Each update must start with the customer\u2019s email address on its own line.</div>'; return; }
  if (blocks.length > 30) { box.innerHTML = '<div style="color:#B91C1C;font-size:12.5px;margin-top:8px">That is more than 30 updates. Please paste up to 30 at a time.</div>'; return; }
  btn.disabled = true; btn.textContent = 'Finding\u2026'; box.innerHTML = '<div class="loading-row"><span class="spinner"></span> Looking up ' + blocks.length + ' email address' + (blocks.length === 1 ? '' : 'es') + ' in Zoho\u2026</div>';
  try {
    await crmUpdLoadMeta();
    const r = await crmUpdCall({ action: 'find', emails: blocks.map(b => b.email) });
    crmPaste = { blocks, results: Object.fromEntries((r.results || []).map(x => [x.email, x])) };
    crmPasteRender();
  } catch (e) { box.innerHTML = `<div style="color:#B91C1C;font-size:12.5px;margin-top:8px">${esc(e.message)}</div>`; }
  btn.disabled = false; btn.textContent = 'Find in Zoho again';
}
function crmPasteChoices(res) {
  const mine = x => x.can, open = d => !/closed|lost/i.test(d.stage || '');
  const deals = (res && res.deals) || [], leads = (res && res.leads) || [];
  const pick = deals.find(d => mine(d) && open(d)) || leads.find(mine) || deals.find(mine);
  const opt = (mod, x, label) => `<option value="${mod}:${esc(x.id)}" ${x.can ? '' : 'disabled'} ${pick === x ? 'selected' : ''}>${esc(label)}${x.can ? '' : ' \u2014 owned by ' + esc(x.owner.name || 'someone else')}</option>`;
  return { pick, html: deals.map(d => opt('Deals', d, 'Deal: ' + d.name + (d.stage ? ' (' + d.stage + ')' : ''))).join('') + leads.map(l => opt('Leads', l, 'Lead: ' + l.name + (l.company ? ', ' + l.company : '') + (l.status ? ' (' + l.status + ')' : ''))).join('') };
}
function crmPasteRender() {
  const M = crmUpdMeta || {}, rows = crmPaste.blocks.map((b, i) => {
    const res = crmPaste.results[b.email] || {}, c = crmPasteChoices(res), none = !(res.deals || []).length && !(res.leads || []).length;
    const who = res.contact ? esc(res.contact.name + (res.contact.account ? ', ' + res.contact.account : '')) : ((res.leads || [])[0] ? esc((res.leads[0].name || '') + (res.leads[0].company ? ', ' + res.leads[0].company : '')) : '');
    return `<div class="crm-paste-row" data-i="${i}" style="border:1px solid var(--border);border-radius:10px;padding:10px 12px;margin-top:10px">
      <div style="display:flex;justify-content:space-between;gap:10px;align-items:center;flex-wrap:wrap">
        <div style="font-size:13px;font-weight:700;min-width:0">${esc(b.email)}${who ? ` <span style="font-weight:400;color:var(--muted)">\u00B7 ${who}</span>` : ''}</div>
        <span id="crmPasteSt${i}" style="font-size:11px;font-weight:700"></span></div>
      ${none ? `<div style="font-size:12.5px;color:#92400E;background:#FEF3C7;border-radius:8px;padding:6px 10px;margin-top:6px">${res.error ? 'Zoho could not be searched: ' + esc(res.error) : 'Not found in Zoho as a lead or a deal\u2019s contact. Skipped. Add the lead first (Upload Leads), then paste this update again.'}</div>` : `
      <select id="crmPasteTo${i}" class="field-input" style="margin-top:6px"><option value="">Skip this one</option>${c.html}</select>
      ${c.pick ? '' : `<div style="font-size:12px;color:#92400E;margin-top:4px">This customer's ${(res.deals || []).length ? 'deal' : 'lead'} is owned by ${esc((((res.deals || [])[0] || (res.leads || [])[0] || {}).owner || {}).name || 'someone else')} in Zoho, so only they, Admin or CMO can add this update.</div>`}`}
      <textarea id="crmPasteTx${i}" class="field-input" rows="3" style="margin-top:6px;resize:vertical;${none ? 'display:none' : ''}">${esc(b.text)}</textarea>
      ${b.next && !none ? `<div style="font-size:11.5px;color:var(--muted);margin-top:4px">Next step found: ${esc(b.next)}</div>` : ''}
    </div>`;
  }).join('');
  const n = crmPaste.blocks.filter(b => { const r = crmPaste.results[b.email] || {}; return crmPasteChoices(r).pick; }).length;
  $('crmPasteReview').innerHTML = `<div style="font-size:13px;font-weight:700;margin-top:10px">3. Check where each update goes</div>
    <div style="font-size:12px;color:var(--muted)">One View picks your open deal with that customer, otherwise your lead. Change it if needed. Updates on leads or deals owned by someone else can't be saved${(crmUpdMeta && crmUpdMeta.me && crmUpdMeta.me.boss) ? '' : ' by you'}.</div>
    ${rows}
    <div style="display:flex;gap:16px;flex-wrap:wrap;margin-top:12px;font-size:12.5px">
      <label style="display:flex;gap:6px;align-items:center"><input type="checkbox" id="crmPasteLog" checked> Also add to ${esc(M.deal_log || 'Status & Action Items')} (deals) and ${esc(M.lead_log || 'Sales Feedback')} (leads)</label>
      <label style="display:flex;gap:6px;align-items:center"><input type="checkbox" id="crmPasteLast" checked> Set Last Contact to today on deals</label>
      <label style="display:flex;gap:6px;align-items:center"><input type="checkbox" id="crmPasteNext" checked> Add "Next step" lines as next steps</label>
    </div>
    <div id="crmPasteDone" style="margin-top:10px"></div>
    <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:12px">
      <button class="btn btn-secondary btn-sm" onclick="this.closest('.crm-upd-overlay').remove()">Close</button>
      <button class="btn btn-primary btn-sm" id="crmPasteSave" onclick="crmPasteSave()" ${n ? '' : 'disabled'}>Save ${n} update${n === 1 ? '' : 's'} to Zoho</button></div>`;
  crmPaste.blocks.forEach((b, i) => { const s = $('crmPasteTo' + i); if (s) s.onchange = crmPasteCount; });
}
function crmPasteCount() {
  const n = crmPaste.blocks.filter((b, i) => $('crmPasteTo' + i) && $('crmPasteTo' + i).value).length, btn = $('crmPasteSave');
  if (btn && !btn.dataset.busy) { btn.textContent = `Save ${n} update${n === 1 ? '' : 's'} to Zoho`; btn.disabled = !n; }
}
async function crmPasteSave() {
  const btn = $('crmPasteSave'); btn.disabled = true; btn.dataset.busy = '1';
  let ok = 0, bad = 0;
  for (let i = 0; i < crmPaste.blocks.length; i++) {
    const sel = $('crmPasteTo' + i), st = $('crmPasteSt' + i); if (!sel || !sel.value || sel.dataset.saved) continue;
    const [mod, id] = sel.value.split(':'), b = crmPaste.blocks[i], useNext = $('crmPasteNext').checked && b.next;
    let text = ($('crmPasteTx' + i).value || '').trim();
    if (useNext) { const t2 = text.replace(/^\s*(?:[-*\u2022]\s*)?\**next steps?\**\s*[:\-\u2013].*$/gim, '').trim(); if (t2.length >= 3) text = t2; }
    st.style.color = 'var(--muted)'; st.textContent = 'Saving\u2026'; btn.textContent = `Saving ${ok + bad + 1}\u2026`;
    try {
      const r = await crmUpdCall({ action: 'add_update', module: mod, id, text, next_step: useNext ? b.next : '', to_log: $('crmPasteLog').checked, last_contact: $('crmPasteLast').checked });
      st.style.color = (r.warnings || []).length ? '#B45309' : '#047857'; st.innerHTML = ((r.warnings || []).length ? 'Saved, with a note' : 'Saved \u2713') + (r.log_id ? ` <button class="btn btn-secondary btn-xs" style="margin-left:6px" onclick="crmUpdUndo(this,${Number(r.log_id)})">Undo</button>` : '');
      if ((r.warnings || []).length) st.title = r.warnings.join(' ');
      sel.disabled = true; sel.dataset.saved = '1'; $('crmPasteTx' + i).disabled = true; ok++;
    } catch (e) { st.style.color = '#B91C1C'; st.textContent = 'Not saved'; st.title = e.message; bad++;
      const row = st.closest('.crm-paste-row'); if (row && !row.querySelector('.crm-paste-err')) row.insertAdjacentHTML('beforeend', `<div class="crm-paste-err" style="font-size:12px;color:#B91C1C;margin-top:4px">${esc(e.message)}</div>`); }
  }
  delete btn.dataset.busy;
  $('crmPasteDone').innerHTML = `<div style="background:${bad ? '#FEF3C7' : '#ECFDF5'};color:${bad ? '#92400E' : '#065F46'};border-radius:8px;padding:8px 12px;font-size:12.5px">${ok} update${ok === 1 ? '' : 's'} saved to Zoho${bad ? `, ${bad} not saved (see the red notes above; fix and press Save again)` : '.'}</div>`;
  btn.textContent = bad ? 'Save the rest again' : 'All saved'; btn.disabled = !bad;
  if (ok) toast(`${ok} update${ok === 1 ? '' : 's'} saved to Zoho`, 'success');
}
