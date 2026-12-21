/* ═══════════════════════════════════════════════════════════════
   EMAIL (BREVO): lists, contacts, campaigns and results, and sending campaigns from One View.
   Talks only to the brevo Edge Function; the Brevo key never reaches the browser.
═══════════════════════════════════════════════════════════════ */
const EML_FN = SUPA_URL + '/functions/v1/brevo';
let emlFrom = '', emlTo = '', emlPre = 'all';   // date filter (sent date), '' = all time
let emlTab = 'campaigns', emlOv = null, emlCamps = [], emlCount = 0, emlFilter = 'all', emlQ = '', emlListOpen = null, emlTemplates = null;
let emlDraft = null, emlHtmlMode = false, emlPrevTimer = null, emlPrevMobile = false, emlTested = {};
const EML_ADDR = 'QuNu Labs Private Limited · Centenary Building, East Wing, 2nd Floor, No. 28, M.G. Road, Bengaluru 560025, India';

async function emlCall(body) {
  const token = await getToken();
  const r = await fetch(EML_FN, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: SUPA_KEY, Authorization: 'Bearer ' + token }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) { const e = new Error(j.error || ('Error ' + r.status)); e.notConfigured = !!j.notConfigured; throw e; }
  return j;
}
function emlAsk(title, html, ok, color) { return typeof socAsk === 'function' ? socAsk(title, html, ok, color) : Promise.resolve(confirm(title)); }
const emlPct = (a, b) => b ? (a / b * 100).toFixed(1) + '%' : '–';
const emlN = v => Number(v || 0).toLocaleString('en-IN');
const emlWhen = v => v ? new Date(v).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
const emlListName = id => ((emlOv && emlOv.lists) || []).find(l => String(l.id) === String(id))?.name || ('List ' + id);
const EML_ST = { draft: ['Draft', '#6B7280'], sent: ['Sent', '#10B981'], queued: ['Scheduled', '#2563EB'], inProcess: ['Sending', '#F59E0B'], suspended: ['Suspended', '#EF4444'], archive: ['Archived', '#6B7280'] };
const emlChip = s => { const x = EML_ST[s] || [s, '#6B7280']; return `<span style="font-size:10.5px;font-weight:700;border-radius:20px;padding:2px 9px;color:${x[1]};background:${x[1]}1a;white-space:nowrap">${esc(x[0])}</span>`; };

async function loadEmail() {
  const pg = $('pg-email'); if (!pg) return;
  pg.innerHTML = `<div class="page-header" style="display:flex;justify-content:space-between;align-items:flex-end;gap:12px;flex-wrap:wrap">
      <div><div class="page-title">Email (Brevo)</div><div class="page-subtitle" id="emlSub">Lists, campaigns and results from Brevo, and sending campaigns from One View.</div></div>
      <div style="display:flex;gap:6px;flex-wrap:wrap" id="emlTabs"></div></div><div id="emlBody"><div class="loading-row"><span class="spinner"></span> Connecting to Brevo…</div></div>`;
  if (!emlOv) {
    try { emlOv = await emlCall({ action: 'overview' }); }
    catch (e) {
      $('emlBody').innerHTML = `<div class="card card-pad"><div class="empty-state"><div class="empty-title">Brevo is not connected yet</div><div class="empty-sub" style="max-width:620px;margin:0 auto">${esc(e.message)}
        ${e.notConfigured ? '<br><br>In Brevo: your name (top right) → SMTP & API → API keys → Generate a new API key. Add it in Supabase → Edge Functions → Secrets as <b>BREVO_API_KEY</b>, then reload this page.' : ''}</div>
        <button class="btn btn-secondary btn-sm" style="margin-top:12px" onclick="emlOv=null;loadEmail()">Try again</button></div></div>`;
      return;
    }
  }
  const p = (emlOv.account && emlOv.account.plan) || [], cr = p.find(x => /send|email/i.test(String(x.creditsType || x.type || '')) && x.credits != null) || p[0];
  $('emlSub').innerHTML = `Brevo account ${esc((emlOv.account && (emlOv.account.company || emlOv.account.email)) || '')}${cr ? ` · plan <b>${esc(cr.type || '')}</b>, ${emlN(cr.credits)} email credits left${cr.creditsType === 'sendLimit' && /free/i.test(cr.type || '') ? ' (resets daily)' : ''}` : ''} · ${emlOv.lists.length} lists`;
  emlRenderTabs(); emlRender();
}
function emlRenderTabs() {
  const t = (k, l) => `<button class="btn btn-sm ${emlTab === k ? 'btn-primary' : 'btn-secondary'}" onclick="emlShow('${k}')">${l}</button>`;
  $('emlTabs').innerHTML = t('campaigns', 'Campaigns') + (emlOv.canSend ? t('compose', emlDraft && emlDraft.id ? 'Edit email' : 'New email') : '') + t('lists', 'Lists') + t('leads', 'CRM leads') + t('log', 'Activity log');
}
function emlShow(k) { emlTab = k; emlRenderTabs(); emlRender(); if (k === 'leads' && !emlLd.rows && !emlLd.busy && !emlLd.auto) { emlLd.auto = true; emlLeadsRun(); } }   // first visit checks straight away
function emlRender() {
  if (emlTab === 'compose') return emlRenderCompose();
  if (emlTab === 'lists') return emlRenderLists();
  if (emlTab === 'log') return emlRenderLog();
  if (emlTab === 'leads') return emlRenderLeads();
  return emlRenderCampaigns(!emlCamps.length || Date.now() - emlCampsAt > 5 * 60e3);   // reuse what was loaded in the last 5 minutes
}

/* ── Campaigns ── */
let emlAllLoaded = false, emlSearchT = null, emlCampsAt = 0;
const emlRanged = () => !!(emlFrom && emlTo && (emlFilter === 'all' || emlFilter === 'sent'));
const emlInRange = c => { if (!emlFrom || !emlTo) return true; const v = String(c.sentDate || c.scheduledAt || c.modifiedAt || '').slice(0, 10); return v >= emlFrom && v <= emlTo; };
async function emlRenderCampaigns(reload, more) {
  const b = $('emlBody');
  if (reload) { b.innerHTML = '<div class="loading-row"><span class="spinner"></span> Loading campaigns…</div>'; emlCamps = []; emlAllLoaded = false; }
  try {
    if (reload || more) {
      const r = await emlCall(emlRanged() ? { action: 'campaigns', startDate: new Date(emlFrom + 'T00:00:00+05:30').toISOString(), endDate: new Date(emlTo + 'T23:59:59+05:30').toISOString() }
        : (emlQ.trim() ? { action: 'campaigns', status: emlFilter === 'all' ? '' : emlFilter, all: true }
        : { action: 'campaigns', status: emlFilter === 'all' ? '' : emlFilter, limit: 25, offset: emlCamps.length }));
      emlCamps = emlCamps.concat(r.campaigns); emlCount = r.count; emlCampsAt = Date.now();
      if (emlRanged() || emlQ.trim()) emlAllLoaded = true;
    }
  } catch (e) { if (emlTab === 'campaigns') b.innerHTML = `<div class="card card-pad" style="color:#c0392b">${esc(e.message)}</div>`; return; }
  if (emlTab !== 'campaigns') return;                     // moved to another tab while loading
  const f = (k, l) => `<button class="btn btn-xs ${emlFilter === k ? 'btn-primary' : 'btn-secondary'}" onclick="emlFilter='${k}';emlRenderCampaigns(true)">${l}</button>`;
  const iso = d => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const pb = (k, l) => `<button class="btn btn-xs ${emlPre === k ? 'btn-primary' : 'btn-secondary'}" onclick="emlPreset('${k}')">${l}</button>`;
  const dateBar = `<div class="card card-pad" style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin-bottom:14px;padding:10px 14px">
      <b style="font-size:12.5px;margin-right:4px">Sent between</b>${pb('all', 'All time')}${pb('7', 'Last 7 days')}${pb('30', 'Last 30 days')}${pb('month', 'This month')}${pb('last', 'Last month')}${pb('fy', 'This FY')}
      <input type="date" id="emlFrom" class="field-input" value="${emlFrom}" style="width:auto;font-size:12px;padding:4px 6px"><span style="font-size:12px;color:var(--muted)">to</span>
      <input type="date" id="emlTo" class="field-input" value="${emlTo}" max="${iso(new Date())}" style="width:auto;font-size:12px;padding:4px 6px">
      <button class="btn btn-secondary btn-xs" onclick="emlApplyDates()">Apply</button></div>`;
  const sent = emlCamps.filter(c => c.status === 'sent' && emlInRange(c)), tot = k => sent.reduce((s, c) => s + (c.stats[k] || 0), 0);
  const fmtD = v => new Date(v + 'T00:00:00').toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  const dl = tot('delivered') || tot('sent');
  b.innerHTML = dateBar + `<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:10px;margin-bottom:14px">
      ${[['Campaigns sent', emlN(sent.length)], ['Emails sent', emlN(tot('sent'))], ['Open rate', emlPct(tot('opens'), dl)], ['Click rate', emlPct(tot('clicks'), dl)], ['Unsubscribes', emlN(tot('unsubscribes'))], ['Bounces', emlN(tot('bounces'))]]
        .map(x => `<div class="card card-pad" style="padding:12px 14px"><div style="font-size:11px;color:var(--muted);font-weight:600">${x[0]}</div><div style="font-size:22px;font-weight:800">${x[1]}</div></div>`).join('')}</div>
    <div style="font-size:11px;color:var(--muted);margin:-6px 0 12px">Totals above are for the ${sent.length} campaign${sent.length === 1 ? '' : 's'} sent ${emlFrom && emlTo ? `from ${fmtD(emlFrom)} to ${fmtD(emlTo)}` : 'in the campaigns loaded below'}.</div>
    <div class="card card-pad">
      <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin-bottom:10px">${f('all', 'All')}${f('draft', 'Drafts')}${f('queued', 'Scheduled')}${f('sent', 'Sent')}
        <div style="margin-left:auto;position:relative"><input id="emlQ" class="field-input" placeholder="Search campaigns: name, subject or list" value="${esc(emlQ)}" oninput="emlSearch(this.value)" style="width:300px;max-width:100%;font-size:12px;padding:6px 26px 6px 8px">
          ${emlQ ? `<span onclick="emlSearch('');$('emlQ').value=''" title="Clear" style="position:absolute;right:8px;top:50%;transform:translateY(-50%);cursor:pointer;color:var(--muted);font-size:14px">✕</span>` : ''}</div>
        <button class="btn btn-secondary btn-sm" title="Load the latest from Brevo" onclick="emlRenderCampaigns(true)">Refresh</button>
        ${emlOv.canSend ? `<button class="btn btn-primary btn-sm" onclick="emlNew()">New email</button>` : ''}</div>
      <div id="emlQInfo" style="font-size:11.5px;color:var(--muted);margin:-4px 0 6px"></div>
      <div style="overflow:auto"><table class="table"><thead><tr><th>Campaign</th><th>Status</th><th>Date</th><th>Lists</th><th style="text-align:right">Sent</th><th style="text-align:right">Opened</th><th style="text-align:right">Clicked</th><th style="text-align:right">Unsub.</th><th style="text-align:right">Bounced</th></tr></thead>
      <tbody id="emlRows"></tbody></table></div><div id="emlMore"></div></div>`;
  emlFillRows();
}
// only the rows change while typing, so the search box keeps its focus
function emlFillRows() {
  const box = $('emlRows'); if (!box) return;
  const q = emlQ.trim().toLowerCase();
  const rows = emlCamps.filter(c => emlInRange(c) && (!q || (c.name + ' ' + c.subject + ' ' + c.listIds.map(emlListName).join(' ')).toLowerCase().includes(q)));
  box.innerHTML = rows.map(c => { const d = c.stats.delivered || c.stats.sent; return `<tr style="cursor:pointer" onclick="emlOpen(${c.id})">
        <td style="max-width:340px"><div style="font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(c.name)}</div><div style="font-size:11.5px;color:var(--muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(c.subject || '')}</div></td>
        <td>${emlChip(c.status)}</td><td style="font-size:12px;white-space:nowrap">${esc(emlWhen(c.sentDate || c.scheduledAt || c.modifiedAt))}</td>
        <td style="font-size:12px;max-width:200px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(c.listIds.map(emlListName).join(', ') || '–')}</td>
        <td style="text-align:right">${c.status === 'sent' ? emlN(c.stats.sent) : '–'}</td><td style="text-align:right">${c.status === 'sent' ? emlPct(c.stats.opens, d) : '–'}</td>
        <td style="text-align:right">${c.status === 'sent' ? emlPct(c.stats.clicks, d) : '–'}</td><td style="text-align:right">${c.status === 'sent' ? emlN(c.stats.unsubscribes) : '–'}</td>
        <td style="text-align:right">${c.status === 'sent' ? emlN(c.stats.bounces) : '–'}</td></tr>`; }).join('')
    || `<tr><td colspan="9" style="text-align:center;color:var(--muted);padding:24px">${q ? `No campaign matches "${esc(emlQ.trim())}".` : `No campaigns${emlFilter !== 'all' ? ' with this status' : ''}.`}</td></tr>`;
  const info = $('emlQInfo'); if (info) info.textContent = q ? `${rows.length} of ${emlCamps.filter(emlInRange).length} campaigns match` : '';
  const more = $('emlMore');
  if (more) more.innerHTML = !q && !emlAllLoaded && emlCamps.length < emlCount ? `<div style="text-align:center;margin-top:10px"><button class="btn btn-secondary btn-sm" onclick="emlRenderCampaigns(false,true)">Load more (${emlCamps.length} of ${emlCount})</button></div>` : '';
}
function emlSearch(v) {
  emlQ = v; clearTimeout(emlSearchT);
  emlSearchT = setTimeout(async () => {
    if (emlQ.trim() && !emlAllLoaded && emlCamps.length < emlCount) {   // search every campaign, not only the first page
      const info = $('emlQInfo'); if (info) info.textContent = `Searching all ${emlN(emlCount)} campaigns…`;
      try { const r = await emlCall({ action: 'campaigns', status: emlFilter === 'all' ? '' : emlFilter, all: true }); emlCamps = r.campaigns; emlCount = r.count; emlAllLoaded = true; }
      catch (e) { toast(e.message, 'error'); }
    }
    emlFillRows();
  }, 250);
}
function emlPreset(k) {
  const now = new Date(), y = now.getFullYear(), m = now.getMonth(), iso = d => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  emlPre = k; emlTo = iso(now);
  if (k === 'all') { emlFrom = ''; emlTo = ''; }
  else if (k === 'month') emlFrom = iso(new Date(y, m, 1));
  else if (k === 'last') { emlFrom = iso(new Date(y, m - 1, 1)); emlTo = iso(new Date(y, m, 0)); }
  else if (k === 'fy') emlFrom = iso(new Date(m >= 3 ? y : y - 1, 3, 1));
  else emlFrom = iso(new Date(now.getTime() - (parseInt(k, 10) - 1) * 86400e3));
  emlRenderCampaigns(true);
}
function emlApplyDates() {
  const f = $('emlFrom').value, t = $('emlTo').value;
  if (!f || !t || f > t) return toast('Pick a start date before the end date', 'error');
  emlFrom = f; emlTo = t; emlPre = ''; emlRenderCampaigns(true);
}
async function emlOpen(id) {
  socModal('Campaign', '<div class="loading-row"><span class="spinner"></span> Loading…</div>', '');
  const box = document.querySelector('#socModal > div'); if (box) box.style.maxWidth = '980px';
  let c; try { c = (await emlCall({ action: 'campaign', id })).campaign; } catch (e) { socModalBody(`<div style="color:#c0392b">${esc(e.message)}</div>`, ''); return; }
  $('socModalT').textContent = c.name;
  const d = c.stats.delivered || c.stats.sent, tile = (l, v, s) => `<div style="border:1px solid var(--border);border-radius:8px;padding:9px 11px"><div style="font-size:10.5px;color:var(--muted);font-weight:600">${l}</div><div style="font-size:18px;font-weight:800">${v}</div>${s ? `<div style="font-size:10.5px;color:var(--muted)">${s}</div>` : ''}</div>`;
  const info = (l, v) => `<div style="display:flex;gap:10px;font-size:12.5px;padding:3px 0"><span style="width:90px;color:var(--muted);flex:none">${l}</span><span style="min-width:0;word-break:break-word">${v}</span></div>`;
  const body = `${c.status === 'sent' ? `<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(120px,1fr));gap:8px;margin-bottom:12px">
      ${tile('Sent', emlN(c.stats.sent))}${tile('Delivered', emlN(c.stats.delivered), emlPct(c.stats.delivered, c.stats.sent))}${tile('Opened', emlN(c.stats.opens), emlPct(c.stats.opens, d))}
      ${tile('Clicked', emlN(c.stats.clicks), emlPct(c.stats.clicks, d))}${tile('Unsubscribed', emlN(c.stats.unsubscribes))}${tile('Bounced', emlN(c.stats.bounces))}${tile('Spam reports', emlN(c.stats.complaints))}</div>` : ''}
    <div style="display:flex;gap:16px;flex-wrap:wrap">
      <div style="flex:1 1 300px;min-width:0">
        ${info('Status', emlChip(c.status))}${info('Subject', esc(c.subject))}${c.previewText ? info('Preview text', esc(c.previewText)) : ''}
        ${info('From', esc(c.sender ? `${c.sender.name || ''} <${c.sender.email || ''}>` : '–'))}${c.replyTo ? info('Reply-to', esc(c.replyTo)) : ''}
        ${info('Lists', esc(c.listIds.map(emlListName).join(', ') || '–'))}${info(c.status === 'sent' ? 'Sent' : c.status === 'queued' ? 'Scheduled' : 'Last edited', esc(emlWhen(c.sentDate || c.scheduledAt || c.modifiedAt)))}
        ${c.status === 'sent' ? (() => { const r = (emlLd.rows || []).filter(x => x.camp === c.id); return `<div style="margin-top:12px;padding:10px 12px;border:1px solid var(--border);border-radius:8px;font-size:12.5px">
          <b>Leads from this campaign</b>${emlLd.rows ? `<div style="margin-top:4px">${emlN(r.filter(x => x.kind === 'clicked' || x.kind === 'opened').length)} in the last check (people who opened or clicked it, then became a lead)</div>` : ''}
          <div style="margin-top:6px"><button class="btn btn-secondary btn-xs" onclick="emlLeadsForCampaign(${c.id},'${esc(c.sentDate || '')}')">Check Zoho leads for this campaign</button></div></div>`; })() : ''}
        ${c.links && c.links.length ? `<div style="font-weight:700;font-size:13px;margin:12px 0 4px">Links clicked</div>${c.links.map(l => `<div style="display:flex;gap:8px;font-size:12px;padding:3px 0;border-bottom:1px solid var(--border)"><a href="${esc(l.url)}" target="_blank" rel="noopener" style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#FF4801">${esc(l.url)}</a><b>${emlN(l.clicks)}</b></div>`).join('')}` : ''}
      </div>
      <div style="flex:1 1 380px;min-width:0"><div style="font-weight:700;font-size:13px;margin-bottom:4px">Email</div>
        <iframe sandbox="" style="width:100%;height:460px;border:1px solid var(--border);border-radius:8px;background:#fff" srcdoc="${esc(c.htmlContent || '<p style=&quot;font-family:sans-serif;color:#888&quot;>No content</p>')}"></iframe></div></div>`;
  const can = emlOv.canSend, btn = (l, f, cls) => `<button class="btn btn-sm ${cls || 'btn-secondary'}" onclick="${f}">${l}</button>`;
  let foot = btn('Close', 'socModalClose()');
  if (can && c.status === 'draft') foot = btn('Delete', `emlDelete(${c.id})`) + btn('Edit', `emlEdit(${c.id})`) + btn('Send test', `emlTestPrompt(${c.id})`) + btn('Schedule', `emlSchedulePrompt(${c.id})`) + btn('Send now', `emlSendNow(${c.id})`, 'btn-primary');
  else if (can && c.status === 'queued') foot = btn('Close', 'socModalClose()') + btn('Cancel schedule', `emlUnschedule(${c.id})`) + btn('Copy as new draft', `emlDuplicate(${c.id})`);
  else if (can) foot = btn('Close', 'socModalClose()') + btn('Copy as new draft', `emlDuplicate(${c.id})`, 'btn-primary');
  window._emlOpen = c;
  socModalBody(body, foot);
}

/* ── Compose ── */
function emlBlank() { return { id: 0, name: '', subject: '', previewText: '', senderId: (emlOv.senders[0] || {}).id || '', replyTo: '', listIds: [], htmlContent: '' }; }
function emlNew() { emlDraft = emlBlank(); emlHtmlMode = false; emlShow('compose'); }
async function emlEdit(id) {
  let c = window._emlOpen && window._emlOpen.id === id ? window._emlOpen : null;
  if (!c) { try { c = (await emlCall({ action: 'campaign', id })).campaign; } catch (e) { return toast(e.message, 'error'); } }
  socModalClose();
  emlDraft = { id: c.id, name: c.name, subject: c.subject, previewText: c.previewText || '', senderId: c.sender && c.sender.id ? c.sender.id : (emlOv.senders.find(s => c.sender && s.email === c.sender.email) || {}).id || '',
    replyTo: c.replyTo || '', listIds: c.listIds.slice(), htmlContent: c.htmlContent || '' };
  const h = emlDraft.htmlContent;
  emlHtmlMode = /<html|<table/i.test(h) && !/<!--EML-BODY-->/.test(h);   // emails written in One View reopen in the simple editor
  if (!emlHtmlMode) emlDraft.htmlContent = emlBodyOf(h);
  emlShow('compose');
}
function emlRenderCompose() {
  if (!emlDraft) emlDraft = emlBlank();
  const d = emlDraft, b = $('emlBody'), lists = emlOv.lists;
  if (!emlHtmlMode && !d.htmlContent) d.htmlContent = '<p>Hello {{ contact.FIRSTNAME }},</p><p>Write your email here.</p>';
  const sendersOpt = emlOv.senders.map(s => `<option value="${s.id}" ${String(s.id) === String(d.senderId) ? 'selected' : ''}>${esc(s.name)} &lt;${esc(s.email)}&gt;</option>`).join('');
  const tb = (l, cmd, t) => `<button type="button" class="btn btn-secondary btn-xs" title="${t || l}" onmousedown="event.preventDefault()" onclick="${cmd}">${l}</button>`;
  b.innerHTML = `<div style="display:flex;gap:14px;flex-wrap:wrap;align-items:flex-start">
    <div class="card card-pad" style="flex:1 1 520px;min-width:0">
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
        <div><label class="field-label">Campaign name (only you see this)</label><input class="field-input" id="emlName" value="${esc(d.name)}" placeholder="e.g. December newsletter"></div>
        <div><label class="field-label">From</label>${emlOv.senders.length ? `<select class="field-input" id="emlSender">${sendersOpt}</select>` : '<div style="font-size:12px;color:#c0392b;padding-top:6px">No verified sender in Brevo yet. Add one in Brevo → Senders, domains & dedicated IPs.</div>'}</div>
        <div style="grid-column:1/-1"><label class="field-label">Subject</label><input class="field-input" id="emlSubject" value="${esc(d.subject)}" placeholder="What people see in their inbox"></div>
        <div><label class="field-label">Preview text (optional)</label><input class="field-input" id="emlPreview" value="${esc(d.previewText)}" placeholder="Short line shown after the subject"></div>
        <div><label class="field-label">Reply-to (optional)</label><input class="field-input" id="emlReply" value="${esc(d.replyTo)}" placeholder="e.g. marketing@qnulabs.com"></div>
      </div>
      <div style="display:flex;gap:8px;align-items:flex-end;margin-top:12px"><label class="field-label" style="margin:0;margin-right:auto">Send to lists</label>
        ${lists.length > 6 ? `<input class="field-input" placeholder="Search lists" oninput="emlPickFilter(this.value)" style="max-width:200px;font-size:12px;padding:5px 8px">` : ''}</div>
      <div id="emlPick" style="border:1px solid var(--border);border-radius:8px;max-height:170px;overflow:auto;padding:4px 8px;margin-top:4px">
        ${lists.map(l => `<label data-n="${esc(String(l.name).toLowerCase())}" style="display:flex;gap:8px;align-items:center;font-size:13px;padding:4px 0;cursor:pointer"><input type="checkbox" value="${l.id}" ${d.listIds.map(String).includes(String(l.id)) ? 'checked' : ''} onchange="emlPickList(this)" style="accent-color:#FF4801">
          <span style="flex:1">${esc(l.name)}</span><span style="color:var(--muted);font-size:12px">${emlN(l.total)}</span></label>`).join('') || '<div style="font-size:12px;color:var(--muted);padding:6px">No lists in Brevo yet.</div>'}</div>
      <div id="emlReach" style="font-size:12px;color:var(--muted);margin-top:4px"></div>
      <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin:14px 0 6px">
        <label class="field-label" style="margin:0;margin-right:auto">Email content</label>
        <button class="btn btn-secondary btn-xs" onclick="emlLoadTemplates()">Start from a Brevo template</button>
        <button class="btn btn-secondary btn-xs" onclick="emlToggleHtml()">${emlHtmlMode ? 'Back to editor' : 'Edit HTML'}</button></div>
      ${emlHtmlMode ? `<textarea id="emlHtml" class="field-input" rows="18" style="font-family:monospace;font-size:12px" oninput="emlSyncFromHtml()">${esc(d.htmlContent)}</textarea>`
        : `<div style="display:flex;gap:4px;flex-wrap:wrap;margin-bottom:6px">${tb('<b>B</b>', "emlCmd('bold')", 'Bold')}${tb('<i>I</i>', "emlCmd('italic')", 'Italic')}${tb('<u>U</u>', "emlCmd('underline')", 'Underline')}
            ${tb('H2', "emlCmd('formatBlock','h2')", 'Heading')}${tb('H3', "emlCmd('formatBlock','h3')", 'Sub-heading')}${tb('¶', "emlCmd('formatBlock','p')", 'Normal text')}
            ${tb('• List', "emlCmd('insertUnorderedList')")}${tb('1. List', "emlCmd('insertOrderedList')")}${tb('Link', 'emlLink()')}${tb('Image', 'emlImage()', 'Image from a web address')}
            ${tb('Button', 'emlButton()', 'A coloured call-to-action button')}${tb('Line', "emlCmd('insertHorizontalRule')", 'Divider')}${tb('First name', 'emlMerge()', "Inserts each contact's first name")}${tb('Clear', "emlCmd('removeFormat')", 'Remove formatting')}</div>
           <div id="emlEditor" contenteditable="true" oninput="emlSyncFromEditor()" style="min-height:320px;border:1px solid var(--border);border-radius:8px;padding:16px 18px;background:#fff;color:#1d2027;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.6;outline:none">${emlBodyOf(d.htmlContent)}</div>`}
      <div style="font-size:11px;color:var(--muted);margin-top:6px">${emlHtmlMode ? 'Paste or edit the full HTML.' : 'Your text is placed in a clean QNu Labs email layout.'} An unsubscribe link and the company address are added at the bottom, as the law requires for marketing email.</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:14px;border-top:1px solid var(--border);padding-top:12px">
        <button class="btn btn-secondary btn-sm" onclick="emlNew()">Clear</button><span style="flex:1"></span>
        <button class="btn btn-secondary btn-sm" onclick="emlSaveDraft(true)">Save draft</button>
        <button class="btn btn-secondary btn-sm" onclick="emlTestPrompt()">Send test</button>
        <button class="btn btn-secondary btn-sm" onclick="emlSchedulePrompt()">Schedule</button>
        <button class="btn btn-primary btn-sm" onclick="emlSendNow()">Send now</button></div>
    </div>
    <div class="card card-pad" style="flex:1 1 380px;min-width:0;position:sticky;top:10px">
      <div style="display:flex;gap:6px;align-items:center;margin-bottom:8px"><b style="font-size:13px;margin-right:auto">Preview</b>
        <button class="btn btn-xs ${emlPrevMobile ? 'btn-secondary' : 'btn-primary'}" onclick="emlPrevMobile=false;emlRenderCompose()">Desktop</button>
        <button class="btn btn-xs ${emlPrevMobile ? 'btn-primary' : 'btn-secondary'}" onclick="emlPrevMobile=true;emlRenderCompose()">Mobile</button></div>
      <div style="font-size:12px;border:1px solid var(--border);border-radius:8px;padding:8px 10px;margin-bottom:8px"><b id="emlPvSubj">${esc(d.subject || 'Subject')}</b><div style="color:var(--muted)" id="emlPvPre">${esc(d.previewText || '')}</div></div>
      <div style="display:flex;justify-content:center"><iframe id="emlPv" sandbox="" style="width:${emlPrevMobile ? '375px' : '100%'};height:560px;border:1px solid var(--border);border-radius:8px;background:#fff"></iframe></div>
    </div></div>`;
  ['emlName', 'emlSubject', 'emlPreview', 'emlReply', 'emlSender'].forEach(id => { const el = $(id); if (el) el.addEventListener('input', emlSyncFields); if (el && el.tagName === 'SELECT') el.addEventListener('change', emlSyncFields); });
  emlReach(); emlPreview();
}
function emlSyncFields() {
  const d = emlDraft, v = id => ($(id) || {}).value || '';
  d.name = v('emlName'); d.subject = v('emlSubject'); d.previewText = v('emlPreview'); d.replyTo = v('emlReply'); d.senderId = v('emlSender') || d.senderId;
  if ($('emlPvSubj')) $('emlPvSubj').textContent = d.subject || 'Subject';
  if ($('emlPvPre')) $('emlPvPre').textContent = d.previewText || '';
}
function emlPickFilter(v) { const q = String(v || '').trim().toLowerCase(); document.querySelectorAll('#emlPick label').forEach(x => { x.style.display = !q || x.dataset.n.includes(q) || x.querySelector('input').checked ? 'flex' : 'none'; }); }
function emlPickList(cb) {
  const s = new Set(emlDraft.listIds.map(String)); cb.checked ? s.add(cb.value) : s.delete(cb.value);
  emlDraft.listIds = [...s].map(Number); emlReach();
}
function emlReachN() { return emlDraft.listIds.reduce((n, id) => n + ((emlOv.lists.find(l => String(l.id) === String(id)) || {}).total || 0), 0); }
function emlReach() { const el = $('emlReach'); if (!el) return; const n = emlReachN(); el.textContent = emlDraft.listIds.length ? `Up to ${emlN(n)} contacts in ${emlDraft.listIds.length} list${emlDraft.listIds.length === 1 ? '' : 's'} (people on more than one list get it once; unsubscribed people are skipped).` : 'No list picked yet.'; }
function emlCmd(c, v) { document.execCommand(c, false, v || null); emlSyncFromEditor(); }
function emlLink() { const u = prompt('Link address (https://…)'); if (u && /^https?:\/\//i.test(u.trim())) emlCmd('createLink', u.trim()); }
function emlImage() { const u = prompt('Image web address (https://…). Upload images to Brevo or Webflow first and paste the link.'); if (u && /^https?:\/\//i.test(u.trim())) emlCmd('insertHTML', `<img src="${esc(u.trim())}" alt="" style="max-width:100%;height:auto;display:block;margin:10px 0">`); }
function emlButton() {
  const t = prompt('Button text', 'Read more'); if (!t) return; const u = prompt('Button link (https://…)'); if (!u || !/^https?:\/\//i.test(u.trim())) return;
  emlCmd('insertHTML', `<p><a href="${esc(u.trim())}" style="display:inline-block;background:#FF4801;color:#ffffff;text-decoration:none;font-weight:bold;padding:12px 22px;border-radius:6px">${esc(t)}</a></p>`);
}
function emlMerge() { emlCmd('insertText', '{{ contact.FIRSTNAME }}'); }
function emlSyncFromEditor() { const ed = $('emlEditor'); if (!ed) return; emlDraft.htmlContent = ed.innerHTML; emlPreviewSoon(); }
function emlSyncFromHtml() { const t = $('emlHtml'); if (!t) return; emlDraft.htmlContent = t.value; emlPreviewSoon(); }
function emlToggleHtml() {
  if (emlHtmlMode) {
    if (/<html|<table/i.test(emlDraft.htmlContent) && !confirm('This HTML has its own layout. The simple editor may lose parts of it. Switch anyway?')) return;
    emlDraft.htmlContent = emlBodyOf(emlDraft.htmlContent);
  } else emlDraft.htmlContent = emlWrap(emlDraft.htmlContent);
  emlHtmlMode = !emlHtmlMode; emlRenderCompose();
}
function emlBodyOf(h) { h = String(h || ''); const m = h.match(/<!--EML-BODY-->([\s\S]*?)<!--\/EML-BODY-->/); if (m) return m[1]; const b = h.match(/<body[^>]*>([\s\S]*?)<\/body>/i); return b ? b[1] : h; }
// One View's email layout: 600px column, plain fonts, footer with the company address and the Brevo unsubscribe link
function emlWrap(inner) {
  if (/<html/i.test(inner)) return emlEnsureFooter(inner);
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#f4f5f7"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f5f7"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#ffffff;border-radius:8px">
<tr><td style="padding:22px 28px 6px"><img src="https://oneview.qnulabs.in/logo-oneview.png" alt="QNu Labs" height="26" style="height:26px;display:block"></td></tr>
<tr><td style="padding:10px 28px 24px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.6;color:#1d2027"><!--EML-BODY-->${inner}<!--/EML-BODY--></td></tr></table>
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%"><tr><td style="padding:14px 28px;font-family:Arial,Helvetica,sans-serif;font-size:11px;line-height:1.5;color:#8a8f98;text-align:center">
${esc(EML_ADDR)}<br>You are getting this email because you are in touch with QNu Labs. <a href="{{ unsubscribe }}" style="color:#8a8f98">Unsubscribe</a></td></tr></table>
</td></tr></table></body></html>`;
}
function emlEnsureFooter(h) {
  if (/unsubscribe/i.test(h)) return h;
  const f = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:11px;color:#8a8f98;text-align:center;padding:14px">${esc(EML_ADDR)}<br><a href="{{ unsubscribe }}" style="color:#8a8f98">Unsubscribe</a></div>`;
  return /<\/body>/i.test(h) ? h.replace(/<\/body>/i, f + '</body>') : h + f;
}
function emlFinalHtml() { return emlHtmlMode ? emlEnsureFooter(emlDraft.htmlContent) : emlWrap(emlDraft.htmlContent); }
function emlPreviewSoon() { clearTimeout(emlPrevTimer); emlPrevTimer = setTimeout(emlPreview, 300); }
function emlPreview() {
  const f = $('emlPv'); if (!f) return;
  f.srcdoc = emlFinalHtml().replace(/\{\{\s*contact\.FIRSTNAME\s*\}\}/g, 'Priya').replace(/\{\{\s*unsubscribe\s*\}\}/g, '#');
}
async function emlLoadTemplates() {
  try { if (!emlTemplates) emlTemplates = (await emlCall({ action: 'templates' })).templates; } catch (e) { return toast(e.message, 'error'); }
  if (!emlTemplates.length) return toast('No active templates in Brevo yet.', 'error');
  socModal('Start from a Brevo template', emlTemplates.map((t, i) => `<div onclick="emlUseTemplate(${i})" style="cursor:pointer;border:1px solid var(--border);border-radius:8px;padding:9px 12px;margin-bottom:6px">
    <b style="font-size:13px">${esc(t.name)}</b><div style="font-size:12px;color:var(--muted)">${esc(t.subject || '')} · edited ${esc(emlWhen(t.modifiedAt))}</div></div>`).join(''), '<button class="btn btn-secondary btn-sm" onclick="socModalClose()">Cancel</button>');
}
function emlUseTemplate(i) {
  const t = emlTemplates[i]; socModalClose(); if (!t) return;
  emlSyncFields();
  emlDraft.htmlContent = t.htmlContent || ''; if (!emlDraft.subject) emlDraft.subject = t.subject || ''; if (!emlDraft.name) emlDraft.name = t.name || '';
  emlHtmlMode = true; emlRenderCompose(); toast('Template loaded. Edit the HTML or switch back to the editor.', 'success');
}
async function emlSaveDraft(showToast) {
  if ($('emlName')) emlSyncFields();
  const d = emlDraft;
  if (!d.name.trim()) d.name = d.subject.trim() || ('Email ' + new Date().toLocaleDateString('en-IN'));
  const s = emlOv.senders.find(x => String(x.id) === String(d.senderId));
  const r = await emlCall({ action: 'save', campaign: { id: d.id || 0, name: d.name, subject: d.subject, previewText: d.previewText, senderId: s ? s.id : '', replyTo: d.replyTo, listIds: d.listIds, htmlContent: emlFinalHtml() } });
  d.id = r.id; emlRenderTabs();
  if (showToast) toast('Draft saved in Brevo', 'success');
  return d.id;
}
async function emlTestPrompt(id) {
  const name = id ? (window._emlOpen || {}).name : emlDraft && emlDraft.name;
  const me = emlOv.me || '';
  if (!id) { try { id = await emlSaveDraft(false); } catch (e) { return toast(e.message, 'error'); } }
  socModal('Send a test email', `<div style="font-size:13px;margin-bottom:6px">Send "${esc(name || 'this email')}" to these addresses (separate with commas). Brevo allows 50 tests a day.</div>
    <input id="emlTestTo" class="field-input" value="${esc(me)}"><div style="font-size:11.5px;color:var(--muted);margin-top:6px">Test emails show the content with example contact details, and their links work.</div>`,
    `<button class="btn btn-secondary btn-sm" onclick="socModalClose()">Cancel</button><button class="btn btn-primary btn-sm" id="emlTestGo">Send test</button>`);
  $('emlTestGo').onclick = async () => {
    const b = $('emlTestGo'); b.disabled = true; b.textContent = 'Sending…';
    try { const r = await emlCall({ action: 'test', id, emails: $('emlTestTo').value, name }); emlTested[id] = true; socModalClose(); toast('Test sent to ' + r.sentTo.join(', '), 'success'); }
    catch (e) { toast(e.message, 'error'); b.disabled = false; b.textContent = 'Send test'; }
  };
}
async function emlSendNow(id) {
  let name, lists, n;
  if (id) { const c = window._emlOpen || {}; name = c.name; lists = (c.listIds || []).map(emlListName); n = (c.listIds || []).reduce((s, x) => s + ((emlOv.lists.find(l => String(l.id) === String(x)) || {}).total || 0), 0); }
  else {
    emlSyncFields();
    if (!emlDraft.subject.trim()) return toast('Add a subject first', 'error');
    if (!emlDraft.listIds.length) return toast('Pick at least one list', 'error');
    try { id = await emlSaveDraft(false); } catch (e) { return toast(e.message, 'error'); }
    name = emlDraft.name; lists = emlDraft.listIds.map(emlListName); n = emlReachN();
  }
  if (!lists.length) return toast('Pick at least one list before sending', 'error');
  const p = (emlOv.account && emlOv.account.plan) || [], cr = p.find(x => x.creditsType === 'sendLimit' && x.credits != null);
  const ok = await emlAsk('Send this email now?', `<div style="font-size:13.5px;line-height:1.6"><b>${esc(name)}</b> goes out now to <b>${esc(lists.join(', '))}</b>, up to <b>${emlN(n)}</b> contacts. This cannot be undone.</div>
    ${emlTested[id] ? '' : '<div style="font-size:12.5px;color:#B45309;margin-top:8px">No test email was sent for this one. It is worth sending a test first.</div>'}
    ${cr && n > cr.credits ? `<div style="font-size:12.5px;color:#c0392b;margin-top:8px">Your Brevo plan has ${emlN(cr.credits)} sends left today, fewer than ${emlN(n)}. Brevo may hold the rest.</div>` : ''}`, 'Send now', '#FF4801');
  if (!ok) return;
  try { await emlCall({ action: 'send', id, estimate: n }); toast('Sending started in Brevo', 'success'); socModalClose(); emlDraft = null; emlFilter = 'all'; emlShow('campaigns'); }
  catch (e) { toast(e.message, 'error'); }
}
async function emlSchedulePrompt(id) {
  if (!id) {
    emlSyncFields();
    if (!emlDraft.listIds.length) return toast('Pick at least one list', 'error');
    try { id = await emlSaveDraft(false); } catch (e) { return toast(e.message, 'error'); }
  }
  const name = (window._emlOpen && window._emlOpen.id === id ? window._emlOpen.name : emlDraft && emlDraft.name) || '';
  const t = new Date(Date.now() + 86400e3); t.setMinutes(0, 0, 0);
  const local = new Date(t.getTime() - t.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  socModal('Schedule this email', `<div style="font-size:13px;margin-bottom:6px">Send "${esc(name)}" at (your local time):</div><input type="datetime-local" id="emlAt" class="field-input" value="${local}">`,
    `<button class="btn btn-secondary btn-sm" onclick="socModalClose()">Cancel</button><button class="btn btn-primary btn-sm" id="emlAtGo">Schedule</button>`);
  $('emlAtGo').onclick = async () => {
    const v = $('emlAt').value; if (!v) return;
    try { await emlCall({ action: 'schedule', id, at: new Date(v).toISOString(), name }); socModalClose(); toast('Scheduled', 'success'); emlDraft = null; emlFilter = 'all'; emlShow('campaigns'); }
    catch (e) { toast(e.message, 'error'); }
  };
}
async function emlUnschedule(id) {
  if (!(await emlAsk('Cancel the schedule?', 'The email goes back to being a draft and will not be sent.', 'Cancel schedule', '#EF4444'))) return;
  try { await emlCall({ action: 'unschedule', id, name: (window._emlOpen || {}).name }); toast('Back to draft', 'success'); emlRenderCampaigns(true); } catch (e) { toast(e.message, 'error'); }
}
async function emlDelete(id) {
  if (!(await emlAsk('Delete this draft?', 'It is removed from Brevo too.', 'Delete', '#EF4444'))) return;
  try { await emlCall({ action: 'delete', id }); toast('Draft deleted', 'success'); emlRenderCampaigns(true); } catch (e) { toast(e.message, 'error'); }
}
async function emlDuplicate(id) {
  try { const r = await emlCall({ action: 'duplicate', id }); socModalClose(); toast('Copied as a new draft', 'success'); await emlEdit(r.id); } catch (e) { toast(e.message, 'error'); }
}

/* ── Lists and contacts ── */
let emlLq = '', emlCq = '', emlListAll = {}, emlCqT = null;
async function emlRenderLists(listId, offset) {
  const b = $('emlBody'), lists = emlOv.lists;
  if (listId) { if (!emlListOpen || emlListOpen.id !== listId) emlCq = ''; emlListOpen = { id: listId, offset: offset || 0 }; }
  const open = emlListOpen && lists.find(l => String(l.id) === String(emlListOpen.id));
  b.innerHTML = `<div style="display:flex;gap:14px;flex-wrap:wrap;align-items:flex-start">
    <div class="card" style="flex:1 1 320px;max-width:440px;padding:0;overflow:hidden">
      <div style="padding:12px 14px;border-bottom:1px solid var(--border)">
        <div style="font-weight:700;margin-bottom:8px">${lists.length} lists · ${emlN(lists.reduce((s, l) => s + (l.total || 0), 0))} contacts in total</div>
        <input id="emlLq" class="field-input" placeholder="Search lists by name" value="${esc(emlLq)}" oninput="emlLq=this.value;emlFillLists()" style="font-size:12px;padding:6px 8px">
        <div style="display:flex;gap:6px;margin-top:8px"><input id="emlFind" class="field-input" placeholder="Find a contact by email" style="font-size:12px;padding:6px 8px;flex:1" onkeydown="if(event.key==='Enter')emlFindContact()">
          <button class="btn btn-secondary btn-xs" onclick="emlFindContact()">Find</button></div></div>
      <div id="emlListItems" style="max-height:64vh;overflow:auto"></div></div>
    <div class="card card-pad" id="emlContacts" style="flex:2 1 460px;min-width:0">${open ? '<div class="loading-row"><span class="spinner"></span> Loading contacts…</div>' : '<div style="color:var(--muted);font-size:13px;padding:30px;text-align:center">Pick a list to see its contacts.</div>'}</div></div>`;
  emlFillLists();
  if (!open) return;
  if (emlCq.trim()) return emlContactSearch(emlCq, true);
  try {
    const r = await emlCall({ action: 'list_contacts', id: open.id, limit: 50, offset: emlListOpen.offset });
    emlContactsView(open, r.contacts, r.count, false);
  } catch (e) { $('emlContacts').innerHTML = `<div style="color:#c0392b">${esc(e.message)}</div>`; }
}
function emlFillLists() {
  const el = $('emlListItems'); if (!el) return;
  const q = emlLq.trim().toLowerCase(), open = emlListOpen && emlListOpen.id;
  const rows = emlOv.lists.filter(l => !q || String(l.name).toLowerCase().includes(q));
  el.innerHTML = rows.map(l => `<div onclick="emlRenderLists(${l.id},0)" style="cursor:pointer;display:flex;gap:10px;align-items:center;padding:10px 14px;border-bottom:1px solid var(--border);background:${String(open) === String(l.id) ? 'rgba(255,72,1,.07)' : 'transparent'}">
      <div style="flex:1;min-width:0"><div style="font-weight:600;font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(l.name)}</div>${l.blacklisted ? `<div style="font-size:11px;color:var(--muted)">${emlN(l.blacklisted)} unsubscribed or blocked</div>` : ''}</div>
      <b style="font-size:13px">${emlN(l.total)}</b></div>`).join('') || `<div style="padding:20px;color:var(--muted);font-size:13px">${q ? 'No list matches.' : 'No lists yet.'}</div>`;
}
let emlCSearching = false;
function emlContactsView(open, contacts, count, searching) {
  const box = $('emlContacts'); if (!box) return;
  emlCSearching = !!searching;
  const from = emlListOpen.offset + 1, to = emlListOpen.offset + contacts.length;
  box.innerHTML = `<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:8px"><b style="font-size:14px;margin-right:auto">${esc(open.name)}</b>
      ${emlOv.canSend ? `<button class="btn btn-primary btn-xs" onclick="emlNew();emlDraft.listIds=[${open.id}];emlRenderCompose()">Email this list</button>` : ''}</div>
    <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:8px">
      <div style="position:relative;flex:1;min-width:220px"><input id="emlCq" class="field-input" placeholder="Search this list: email, name or company" value="${esc(emlCq)}" oninput="emlContactSearch(this.value)" style="font-size:12px;padding:6px 26px 6px 8px">
        ${emlCq ? `<span onclick="emlCq='';emlRenderLists(${open.id},0)" title="Clear" style="position:absolute;right:8px;top:50%;transform:translateY(-50%);cursor:pointer;color:var(--muted);font-size:14px">✕</span>` : ''}</div>
      <span id="emlCInfo" style="font-size:12px;color:var(--muted)">${searching ? '' : (count ? `${emlN(from)}–${emlN(to)} of ${emlN(count)}` : '')}</span>
      ${!searching && emlListOpen.offset > 0 ? `<button class="btn btn-secondary btn-xs" onclick="emlRenderLists(${open.id},${Math.max(0, emlListOpen.offset - 50)})">Previous</button>` : ''}
      ${!searching && to < count ? `<button class="btn btn-secondary btn-xs" onclick="emlRenderLists(${open.id},${emlListOpen.offset + 50})">Next</button>` : ''}</div>
    <div style="overflow:auto"><table class="table"><thead><tr><th>Email</th><th>Name</th><th>Company</th><th>Added</th><th>Status</th></tr></thead><tbody id="emlCRows">${emlContactRows(contacts)}</tbody></table></div>`;
}
function emlContactRows(list) {
  return list.map(c => `<tr><td style="font-size:12.5px">${esc(c.email || '')}</td><td style="font-size:12.5px">${esc(c.name || '')}</td><td style="font-size:12.5px">${esc(c.company || '')}</td>
    <td style="font-size:12px;white-space:nowrap">${esc(c.createdAt ? new Date(c.createdAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '')}</td>
    <td>${c.blacklisted ? '<span style="font-size:10.5px;font-weight:700;color:#c0392b">Unsubscribed</span>' : '<span style="font-size:10.5px;font-weight:700;color:#10B981">Subscribed</span>'}</td></tr>`).join('')
    || '<tr><td colspan="5" style="text-align:center;color:var(--muted);padding:20px">No contacts found.</td></tr>';
}
// searching a list reads the whole list once (up to 10,000 contacts), then filters as you type
function emlContactSearch(v, now) {
  emlCq = v; clearTimeout(emlCqT);
  emlCqT = setTimeout(async () => {
    const open = emlListOpen && emlOv.lists.find(l => String(l.id) === String(emlListOpen.id)); if (!open) return;
    if (!emlCq.trim()) return emlRenderLists(open.id, 0);
    if (!$('emlCRows') || !emlCSearching) emlContactsView(open, [], 0, true);   // switch to search view (no paging)
    const info = $('emlCInfo');
    if (!emlListAll[open.id]) {
      if (info) info.textContent = `Searching all ${emlN(open.total)} contacts…`;
      try { emlListAll[open.id] = (await emlCall({ action: 'list_contacts', id: open.id, all: true })).contacts; }
      catch (e) { toast(e.message, 'error'); return; }
    }
    const q = emlCq.trim().toLowerCase(), all = emlListAll[open.id];
    const rows = all.filter(c => (c.email + ' ' + c.name + ' ' + c.company).toLowerCase().includes(q));
    $('emlCRows').innerHTML = emlContactRows(rows.slice(0, 300));
    $('emlCInfo').textContent = `${emlN(rows.length)} of ${emlN(all.length)} match${rows.length > 300 ? ' (first 300 shown)' : ''}`;
    const inp = $('emlCq'); if (inp && document.activeElement !== inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
  }, now ? 0 : 300);
}
async function emlFindContact() {
  const em = ($('emlFind').value || '').trim(); if (!em) return;
  socModal('Contact', '<div class="loading-row"><span class="spinner"></span> Looking up…</div>', '');
  try {
    const r = await emlCall({ action: 'find_contact', email: em }), c = r.contact;
    if (!c) return socModalBody(`<div style="font-size:13.5px">No contact with <b>${esc(em)}</b> in Brevo.</div>`, '<button class="btn btn-secondary btn-sm" onclick="socModalClose()">Close</button>');
    const row = (l, v) => v ? `<div style="display:flex;gap:10px;font-size:13px;padding:4px 0"><span style="width:110px;color:var(--muted);flex:none">${l}</span><span style="min-width:0;word-break:break-word">${v}</span></div>` : '';
    socModalBody(`${row('Email', esc(c.email))}${row('Name', esc(c.name))}${row('Company', esc(c.company))}
      ${row('Status', c.blacklisted ? '<b style="color:#c0392b">Unsubscribed</b>' : '<b style="color:#10B981">Subscribed</b>')}
      ${row('Lists', c.listIds.length ? c.listIds.map(id => `<a href="#" onclick="event.preventDefault();socModalClose();emlRenderLists(${id},0)" style="color:#FF4801">${esc(emlListName(id))}</a>`).join(', ') : 'Not in any list')}
      ${row('Added', esc(emlWhen(c.createdAt)))}${row('Last change', esc(emlWhen(c.modifiedAt)))}`, '<button class="btn btn-secondary btn-sm" onclick="socModalClose()">Close</button>');
  } catch (e) { socModalBody(`<div style="color:#c0392b">${esc(e.message)}</div>`, '<button class="btn btn-secondary btn-sm" onclick="socModalClose()">Close</button>'); }
}

/* ── Activity log ── */
async function emlRenderLog() {
  const b = $('emlBody'); b.innerHTML = '<div class="loading-row"><span class="spinner"></span> Loading…</div>';
  try {
    const r = await emlCall({ action: 'log' });
    const col = { sent: '#10B981', scheduled: '#2563EB', test: '#F59E0B', deleted: '#EF4444', created: '#6B7280', updated: '#6B7280', unscheduled: '#6B7280' };
    b.innerHTML = `<div class="card card-pad"><div style="font-weight:700;margin-bottom:8px">Everything saved, tested, scheduled, sent or deleted from One View</div><div style="overflow:auto"><table class="table"><thead><tr><th>When</th><th>Who</th><th>What</th><th>Campaign</th><th>Details</th></tr></thead><tbody>
      ${r.rows.map(x => `<tr><td style="font-size:12px;white-space:nowrap">${esc(emlWhen(x.at))}</td><td style="font-size:12px">${esc(x.by_email)}</td>
        <td><span style="font-size:10.5px;font-weight:700;border-radius:20px;padding:2px 9px;color:${col[x.action] || '#6B7280'};background:${col[x.action] || '#6B7280'}1a">${esc(x.action)}</span></td>
        <td style="font-size:12.5px">${x.campaign_id ? `<a href="#" onclick="event.preventDefault();emlOpen(${x.campaign_id})" style="color:#FF4801">${esc(x.campaign_name || ('#' + x.campaign_id))}</a>` : esc(x.campaign_name || '')}</td>
        <td style="font-size:12px;color:var(--muted)">${esc(x.detail || '')}</td></tr>`).join('') || '<tr><td colspan="5" style="text-align:center;color:var(--muted);padding:20px">Nothing yet.</td></tr>'}</tbody></table></div></div>`;
  } catch (e) { b.innerHTML = `<div class="card card-pad" style="color:#c0392b">${esc(e.message)}</div>`; }
}

/* ── CRM leads from email campaigns: Zoho leads matched by email to the Brevo emails they got before becoming a lead ── */
let emlLd = { pre: '90', from: '', to: '', win: 30, rows: null, filter: 'credited', camp: null, q: '', busy: false, msg: '', camps: null };
const emlIstDay = v => v ? new Date(v).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }) : '';
function emlLdPreset(k) {
  const now = new Date(), y = now.getFullYear(), m = now.getMonth(), iso = d => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  emlLd.pre = k; emlLd.to = iso(now);
  if (k === 'month') emlLd.from = iso(new Date(y, m, 1));
  else if (k === 'last') { emlLd.from = iso(new Date(y, m - 1, 1)); emlLd.to = iso(new Date(y, m, 0)); }
  else if (k === 'fy') emlLd.from = iso(new Date(m >= 3 ? y : y - 1, 3, 1));
  else emlLd.from = iso(new Date(now.getTime() - (parseInt(k, 10) - 1) * 86400e3));
}
const EML_KIND = { clicked: ['Clicked', '#10B981'], opened: ['Opened', '#2563EB'], received: ['Received', '#F59E0B'], none: ['No campaign email', '#6B7280'], notin: ['Not in Brevo', '#9CA3AF'], error: ['Not checked', '#c0392b'] };
const emlLdMatch = (r, f) => f === 'all' ? true : f === 'from' ? (r.kind === 'clicked' || r.kind === 'opened') : f === 'credited' ? ['clicked', 'opened', 'received'].includes(r.kind)
  : f === 'none' ? ['none', 'notin', 'error'].includes(r.kind) : r.kind === f;
function emlLdList() { const L = emlLd, q = (L.q || '').trim().toLowerCase();
  return (L.rows || []).filter(r => (!L.camp || r.camp === L.camp) && emlLdMatch(r, L.filter || 'credited') && (!q || (r.name + ' ' + r.company + ' ' + r.email + ' ' + r.owner + ' ' + r.source).toLowerCase().includes(q))); }
function emlRenderLeads() {
  if (!emlLd.from) emlLdPreset(emlLd.pre || '90');
  if (!emlLd.filter) emlLd.filter = 'credited';
  const b = $('emlBody'), L = emlLd;
  const pb = (k, l) => `<button class="btn btn-xs ${L.pre === k ? 'btn-primary' : 'btn-secondary'}" onclick="emlLdPreset('${k}');emlLd.camp=null;emlLeadsRun()">${l}</button>`;
  const wb = d => `<button class="btn btn-xs ${L.win === d ? 'btn-primary' : 'btn-secondary'}" onclick="emlLd.win=${d};if(emlLd.raw){emlLdAttribute();}emlRenderLeads()">${d} days</button>`;
  const fmtD = v => v ? new Date(v + 'T00:00:00').toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '';
  let html = `<div class="card card-pad" style="margin-bottom:14px">
      <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap"><b style="font-size:12.5px;margin-right:4px;min-width:130px">Leads created</b>
        ${pb('30', 'Last 30 days')}${pb('90', 'Last 90 days')}${pb('month', 'This month')}${pb('last', 'Last month')}${pb('fy', 'This FY')}
        <input type="date" class="field-input" value="${L.from}" onchange="emlLd.from=this.value;emlLd.pre=''" style="width:auto;font-size:12px;padding:4px 6px"><span style="font-size:12px;color:var(--muted)">to</span>
        <input type="date" class="field-input" value="${L.to}" onchange="emlLd.to=this.value;emlLd.pre=''" style="width:auto;font-size:12px;padding:4px 6px">
        <button class="btn btn-primary btn-xs" ${L.busy ? 'disabled' : ''} onclick="emlLeadsRun()">${L.busy ? 'Checking…' : 'Check'}</button></div>
      <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin-top:8px"><b style="font-size:12.5px;margin-right:4px;min-width:130px">Count an email sent</b>${wb(7)}${wb(14)}${wb(30)}${wb(60)}<span style="font-size:12px;color:var(--muted)">before the lead was created</span></div></div>`;
  if (L.busy || !L.rows) {
    b.innerHTML = html + `<div class="card card-pad" style="text-align:center;padding:40px 20px">${L.busy ? `<span class="spinner"></span><div style="margin-top:10px;font-size:13px;color:var(--muted)">${esc(L.msg)}</div>`
      : `<div style="font-size:13px;color:var(--muted)">Press Check to see how many Zoho leads came from your email campaigns.</div>`}</div>`;
    return;
  }
  const nm = id => ((L.camps || []).find(c => c.id === id) || {}).name || ('Campaign ' + id);
  const sentOn = r => ((L.camps || []).find(c => c.id === r.camp) || {}).sentDate || r.evAt;
  const base = L.rows.filter(r => !L.camp || r.camp === L.camp), cnt = f => base.filter(r => emlLdMatch(r, f)).length;
  const fromN = cnt('from');
  // the one number: leads that opened or clicked a campaign email first
  html += `<div class="card card-pad" style="margin-bottom:14px;display:flex;gap:20px;align-items:center;flex-wrap:wrap">
      <button onclick="emlLd.filter='from';emlRenderLeads()" title="Show these leads" style="border:2px solid ${L.filter === 'from' ? '#FF4801' : 'var(--border)'};background:${L.filter === 'from' ? 'rgba(255,72,1,.06)' : 'var(--surface,#fff)'};border-radius:14px;padding:16px 26px;cursor:pointer;text-align:left;min-width:220px">
        <div style="font-size:12px;color:var(--muted);font-weight:700;text-transform:uppercase;letter-spacing:.04em">${L.camp ? 'Leads from this campaign' : 'Leads from email campaigns'}</div>
        <div style="font-size:44px;font-weight:800;line-height:1.1;color:#FF4801">${emlN(fromN)}</div>
        <div style="font-size:12px;color:var(--muted)">opened or clicked first · click to see them</div></button>
      <div style="flex:1;min-width:260px;font-size:13px;line-height:1.6">
        Out of <b>${emlN(L.rows.length + (L.noEmail || 0))}</b> leads created in Zoho from <b>${fmtD(L.from)}</b> to <b>${fmtD(L.to)}</b>, <b>${emlN(fromN)}</b> opened or clicked ${L.camp ? `the campaign <b>${esc(nm(L.camp))}</b>` : 'one of your Brevo campaign emails'} in the ${L.win} days before becoming a lead.
        <div style="font-size:11.5px;color:var(--muted);margin-top:4px">Matched by email address. Each lead is credited to the latest email it clicked, else opened, else received. ${L.took != null ? `Checked in ${L.took} s.` : ''}</div>
        ${L.camp ? `<button class="btn btn-secondary btn-xs" style="margin-top:6px" onclick="emlLd.camp=null;emlRenderLeads()">Show all campaigns</button>` : ''}</div></div>`;
  const tile = (l, v, s, f) => `<div class="card card-pad" style="padding:12px 14px;cursor:pointer;${L.filter === f ? 'border:2px solid #FF4801;' : ''}" onclick="emlLd.filter='${f}';emlRenderLeads()">
      <div style="font-size:11px;color:var(--muted);font-weight:600">${l}</div><div style="font-size:22px;font-weight:800">${v}</div>${s ? `<div style="font-size:11px;color:var(--muted)">${s}</div>` : ''}</div>`;
  const cred = cnt('credited');
  html += `<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:10px;margin-bottom:14px">
      ${tile('Leads checked', emlN(base.length), L.camp ? '' : `${emlN(L.noEmail || 0)} more had no email`, 'all')}
      ${tile('After a campaign email', emlN(cred), emlPct(cred, base.length) + ' of leads checked', 'credited')}
      ${tile('Clicked first', emlN(cnt('clicked')), '', 'clicked')}${tile('Opened first', emlN(cnt('opened')), '', 'opened')}${tile('Received only', emlN(cnt('received')), '', 'received')}
      ${tile('No campaign email', emlN(cnt('none')), cnt('notin') ? `${emlN(cnt('notin'))} not in Brevo at all` : '', 'none')}</div>`;
  if (!L.camp) {
    const by = {};
    L.rows.filter(r => r.camp).forEach(r => { const x = by[r.camp] = by[r.camp] || { clicked: 0, opened: 0, received: 0 }; x[r.kind]++; });
    const camps = Object.keys(by).map(Number).sort((a, c) => (by[c].clicked + by[c].opened + by[c].received) - (by[a].clicked + by[a].opened + by[a].received));
    html += `<div class="card card-pad" style="margin-bottom:14px"><div style="font-weight:700;margin-bottom:8px">Leads by campaign <span style="font-weight:400;font-size:11.5px;color:var(--muted)">(click a row to see only that campaign)</span></div>
      <div style="overflow:auto;max-height:320px"><table class="table"><thead><tr><th>Campaign</th><th>Sent</th><th style="text-align:right">Clicked, then lead</th><th style="text-align:right">Opened, then lead</th><th style="text-align:right">Received, then lead</th><th style="text-align:right">Total</th></tr></thead><tbody>
      ${camps.map(id => `<tr style="cursor:pointer" onclick="emlLd.camp=${id};emlLd.filter='credited';emlRenderLeads()">
        <td style="font-weight:600">${esc(nm(id))}</td><td style="font-size:12px;white-space:nowrap">${esc(emlWhen(((L.camps || []).find(c => c.id === id) || {}).sentDate))}</td>
        <td style="text-align:right">${emlN(by[id].clicked)}</td><td style="text-align:right">${emlN(by[id].opened)}</td><td style="text-align:right">${emlN(by[id].received)}</td>
        <td style="text-align:right;font-weight:800">${emlN(by[id].clicked + by[id].opened + by[id].received)}</td></tr>`).join('') || '<tr><td colspan="6" style="text-align:center;color:var(--muted);padding:18px">No lead in these dates got a campaign email first.</td></tr>'}</tbody></table></div></div>`;
  }
  const list = emlLdList();
  const chip = k => { const x = EML_KIND[k] || [k, '#6B7280']; return `<span style="font-size:10.5px;font-weight:700;border-radius:20px;padding:2px 9px;color:${x[1]};background:${x[1]}1a;white-space:nowrap">${x[0]}</span>`; };
  const fName = { all: 'All leads checked', from: 'Opened or clicked first', credited: 'After a campaign email', clicked: 'Clicked first', opened: 'Opened first', received: 'Received only', none: 'No campaign email' }[L.filter];
  html += `<div class="card card-pad"><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:8px"><b style="margin-right:auto">${emlN(list.length)} lead${list.length === 1 ? '' : 's'} <span style="font-weight:400;font-size:12px;color:var(--muted)">· ${esc(fName)}${L.camp ? ' · ' + esc(nm(L.camp)) : ''}</span></b>
      ${L.camp || L.filter !== 'credited' ? `<button class="btn btn-secondary btn-xs" onclick="emlLd.camp=null;emlLd.filter='credited';emlRenderLeads()">Show all</button>` : ''}
      <input id="emlLdQ" class="field-input" placeholder="Search name, company, email, owner" value="${esc(L.q || '')}" oninput="emlLd.q=this.value;emlLdRows()" style="max-width:260px;font-size:12px;padding:6px 8px">
      <button class="btn btn-secondary btn-xs" onclick="emlLeadsCsv()">Export CSV</button></div>
    <div style="overflow:auto;max-height:620px"><table class="table"><thead><tr><th>Lead</th><th>Email</th><th>Created</th><th>Lead source</th><th>Status</th><th>Owner</th><th>Campaign email before the lead</th></tr></thead><tbody id="emlLdRows">${emlLdRowsHtml(list, chip, nm, sentOn)}</tbody></table></div></div>`;
  b.innerHTML = html;
}
function emlLdRowsHtml(list, chip, nm, sentOn) {
  return list.slice(0, 500).map(r => `<tr><td><div style="font-weight:600">${esc(r.name || '–')}</div><div style="font-size:11.5px;color:var(--muted)">${esc(r.company || '')}</div></td>
      <td style="font-size:12.5px">${esc(r.email)}</td><td style="font-size:12.5px;white-space:nowrap">${esc(emlWhen(r.created))}</td><td style="font-size:12.5px">${esc(r.source || '')}</td>
      <td style="font-size:12.5px">${esc(r.status || '')}</td><td style="font-size:12.5px">${esc(r.owner || '')}</td>
      <td style="font-size:12.5px">${chip(r.kind)}${r.camp ? ` <a href="#" onclick="event.preventDefault();emlOpen(${r.camp})" style="color:#FF4801">${esc(nm(r.camp))}</a>
        <div style="font-size:11.5px;color:var(--muted)">sent ${esc(emlWhen(sentOn(r)))} · ${r.gap < 1 ? 'same day as the lead' : Math.round(r.gap) + ' day' + (Math.round(r.gap) === 1 ? '' : 's') + ' before the lead'}${r.url ? ' · ' + esc(r.url.replace(/^https?:\/\//, '').slice(0, 60)) : ''}</div>` : ''}</td></tr>`).join('')
    + (list.length > 500 ? '<tr><td colspan="7" style="text-align:center;color:var(--muted);font-size:12px">First 500 shown; Export CSV has all.</td></tr>' : '')
    || '<tr><td colspan="7" style="text-align:center;color:var(--muted);padding:18px">No leads here.</td></tr>';
}
// search: only the rows change, so the box keeps its focus
function emlLdRows() {
  clearTimeout(window._emlLdT);
  window._emlLdT = setTimeout(() => {
    const L = emlLd, box = $('emlLdRows'); if (!box) return;
    const nm = id => ((L.camps || []).find(c => c.id === id) || {}).name || ('Campaign ' + id), sentOn = r => ((L.camps || []).find(c => c.id === r.camp) || {}).sentDate || r.evAt;
    const chip = k => { const x = EML_KIND[k] || [k, '#6B7280']; return `<span style="font-size:10.5px;font-weight:700;border-radius:20px;padding:2px 9px;color:${x[1]};background:${x[1]}1a;white-space:nowrap">${x[0]}</span>`; };
    box.innerHTML = emlLdRowsHtml(emlLdList(), chip, nm, sentOn);
  }, 200);
}
async function emlLeadsRun() {
  const L = emlLd; if (L.busy) return;
  if (!L.from || !L.to || L.from > L.to) return toast('Pick a start date before the end date', 'error');
  if (typeof crmLoadAll !== 'function') return toast('The CRM module is not loaded on this page.', 'error');
  L.busy = true; L.rows = null; const say = m => { L.msg = m; if (emlTab === 'leads') emlRenderLeads(); };
  try {
    say('Reading campaigns from Brevo…');
    if (!L.camps) L.camps = (await emlCall({ action: 'campaigns', status: 'sent', all: true })).campaigns;
    const t0 = Date.now();
    say('Reading leads from Zoho CRM…');
    let leads = (typeof crmLeads !== 'undefined' && crmLeads.length) ? crmLeads : await emlZohoSince('get_leads', L.from, n => say(`Reading leads from Zoho CRM… ${n} so far`));
    let conv = (typeof crmConvLeads !== 'undefined' && crmConvLeads.length) ? crmConvLeads : [];
    if (!conv.length) { try { conv = await emlZohoSince('get_converted_leads', L.from, n => say(`Reading converted leads from Zoho CRM… ${n} so far`)); } catch (_) { conv = []; } }
    const seen = new Set(), all = [];
    leads.concat(conv.map(x => ({ ...x, _conv: true }))).forEach(l => { if (!l || (l.id && seen.has(l.id))) return; if (l.id) seen.add(l.id); all.push(l); });
    const inDates = all.filter(l => { const d = emlIstDay(l.Created_Time); return d && d >= L.from && d <= L.to; });
    const withEmail = inDates.filter(l => /@/.test(String(l.Email || '')));
    L.noEmail = inDates.length - withEmail.length;
    const day = 86400e3, items = withEmail.map(l => ({ email: String(l.Email).trim().toLowerCase(), from: emlIstDay(new Date(new Date(l.Created_Time).getTime() - 60 * day)), to: emlIstDay(l.Created_Time) }));
    // each email once; batches of 100, two at a time
    const uniq = [], key = it => it.email + '|' + it.from + '|' + it.to, seenK = {};
    items.forEach(it => { if (!seenK[key(it)]) { seenK[key(it)] = 1; uniq.push(it); } });
    const got = {}, batches = []; for (let i = 0; i < uniq.length; i += 150) batches.push(uniq.slice(i, i + 150));
    let done = 0, saved = 0; say(`Checking ${uniq.length} leads in Brevo…`);
    let bi = 0;
    await Promise.all([0, 1, 2].map(async () => { while (bi < batches.length) { const bt = batches[bi++];
      const r = await emlCall({ action: 'contact_stats', items: bt });
      r.results.forEach((x, k) => { got[key(bt[k])] = x; }); done += bt.length; saved += r.fromCache || 0;
      say(`Checking leads in Brevo… ${done} of ${uniq.length}${saved ? ` (${saved} already known)` : ''} · ${Math.round((Date.now() - t0) / 1000)} s`); } }));
    L.raw = withEmail.map((l, i) => ({ lead: l, st: got[key(items[i])] || {} }));
    L.took = Math.round((Date.now() - t0) / 1000);
    emlLdAttribute();
  } catch (e) { toast(e.message, 'error'); }
  L.busy = false; L.msg = ''; if (emlTab === 'leads') emlRenderLeads();
}
// Zoho returns leads newest first: stop reading once a whole page is older than the start date
async function emlZohoSince(action, fromDay, onProg) {
  let all = [], page = 1, pt = null;
  for (let i = 0; i < 150; i++) {
    const token = await getToken();
    const res = await fetch(ZOHO_CRM_EDGE, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token, apikey: SUPA_KEY },
      body: JSON.stringify(pt ? { action, per_page: 200, page_token: pt } : { action, page, per_page: 200 }) });
    const j = await res.json();
    if (!j.success) { if (all.length) break; throw new Error(j.error || 'Zoho request failed'); }
    const rows = j.leads || [];
    all = all.concat(rows); if (onProg) onProg(all.length);
    if (!rows.length || (!j.more_records && rows.length < 200)) break;
    if (rows.every(l => emlIstDay(l.Created_Time) < fromDay)) break;
    if (page >= 10) { if (j.next_page_token) pt = j.next_page_token; else break; }
    page++;
  }
  return all;
}
// credit each lead to the latest email it clicked, else opened, else received, within the chosen number of days before it was created
function emlLdAttribute() {
  const L = emlLd, day = 86400e3;
  L.rows = (L.raw || []).map(({ lead: l, st }) => {
    const created = new Date(l.Created_Time).getTime(), lo = created - L.win * day;
    const pick = arr => (arr || []).filter(e => { const t = new Date(e.t).getTime(); return t <= created && t >= lo; }).sort((a, b) => new Date(b.t) - new Date(a.t))[0];
    let kind = 'none', ev = null;
    if (st.error) kind = 'error'; else if (!st.inBrevo) kind = 'notin';
    else if ((ev = pick(st.clicked))) kind = 'clicked';
    else if ((ev = pick(st.opened))) kind = 'opened';
    else if ((ev = pick((st.delivered || []).concat(st.sent || [])))) kind = 'received';
    return { id: l.id, name: l.Full_Name || [l.First_Name, l.Last_Name].filter(Boolean).join(' '), company: l.Company || '', email: String(l.Email || ''),
      created: l.Created_Time, source: l.Lead_Source || '', status: l._conv ? 'Converted' : (l.Lead_Status || ''), owner: (l.Owner && l.Owner.name) || '',
      kind, camp: ev ? ev.c : null, evAt: ev ? ev.t : null, gap: ev ? (created - new Date(ev.t).getTime()) / day : null, url: ev && ev.url ? ev.url : '' };
  }).sort((a, b) => String(b.created).localeCompare(String(a.created)));
}
function emlLeadsCsv() {
  const L = emlLd, c = id => (L.camps || []).find(x => x.id === id) || {};
  const cols = ['Lead', 'Company', 'Email', 'Created', 'Lead source', 'Status', 'Owner', 'Result', 'Campaign', 'Campaign sent on', 'Days before lead', 'Link clicked'];
  const q = v => '"' + String(v ?? '').replace(/"/g, '""') + '"';
  const lines = [cols.join(',')].concat(emlLdList().map(r => [r.name, r.company, r.email, emlWhen(r.created), r.source, r.status, r.owner, (EML_KIND[r.kind] || [r.kind])[0],
    r.camp ? (c(r.camp).name || ('Campaign ' + r.camp)) : '', r.camp ? emlWhen(c(r.camp).sentDate || r.evAt) : '', r.gap == null ? '' : Math.round(r.gap), r.url].map(q).join(',')));
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + lines.join('\n')], { type: 'text/csv' }));
  a.download = `email-campaign-leads-${L.from}-to-${L.to}.csv`; a.click();
}
// from a campaign's details: check the leads created in the days after it was sent
function emlLeadsForCampaign(id, sent) {
  socModalClose();
  const d = emlIstDay(sent), end = new Date(new Date(sent).getTime() + emlLd.win * 86400e3), today = emlIstDay(new Date());
  emlLd.from = d; emlLd.to = emlIstDay(end) > today ? today : emlIstDay(end); emlLd.pre = ''; emlLd.camp = id; emlLd.filter = 'credited';
  emlShow('leads'); emlLeadsRun();
}
