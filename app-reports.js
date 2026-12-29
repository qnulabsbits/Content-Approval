/* ═══════════════════════════════════════════════════════════
   REPORTS MODULE — app-reports.js
   CEO Reports / CMO Reports / Weekly Marketing Team Reports
═══════════════════════════════════════════════════════════ */

// ── Helpers ──────────────────────────────────────────────────────
function rptEsc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

// ── Supabase tables needed: ───────────────────────────────────────
// reports_library  : id, type (ceo/cmo), month, year, title, files(json), html_content, created_at, created_by
// weekly_submissions: id, user_email, user_name, week_start, work_done, status, kpi_impact, plans_next_week, submitted_at
// weekly_team_members: id, name, email, role, active (admin-managed)

const REPORTS_STORAGE_BUCKET = 'reports-files';

// ── Main loader ───────────────────────────────────────────────────
function loadReports() {
  const c = $('pg-reports');
  if (!c) return;
  c.innerHTML = `
    <div class="page-header">
      <div>
        <div class="page-title">Reports</div>
        <div class="page-sub">CEO · CMO · Daily Briefs · Weekly Marketing Team</div>
      </div>
    </div>
    <div class="rpt-landing">
      <div class="rpt-landing-card" onclick="loadReportType('ceo')">
        <div class="rpt-landing-icon"></div>
        <div class="rpt-landing-title">CEO Reports</div>
        <div class="rpt-landing-sub">Monthly marketing reports for CEO. Upload PPT, Word, PDF. View full HTML report by month.</div>
      </div>
      <div class="rpt-landing-card" onclick="loadReportType('cmo')">
        <div class="rpt-landing-icon"></div>
        <div class="rpt-landing-title">CMO Reports</div>
        <div class="rpt-landing-sub">Monthly CMO dashboard. Upload reports. View compiled weekly team PPTs.</div>
      </div>
      <div class="rpt-landing-card" onclick="loadDailyBriefs()">
        <div class="rpt-landing-icon"></div>
        <div class="rpt-landing-title">Daily Quantum Security Briefs</div>
        <div class="rpt-landing-sub">Date-wise daily briefs on quantum and security news. Open any day to read it.</div>
      </div>
      <div class="rpt-landing-card" onclick="loadWeeklyReports()">
        <div class="rpt-landing-icon"></div>
        <div class="rpt-landing-title">Weekly Marketing Reports</div>
        <div class="rpt-landing-sub">Team members submit weekly updates. Compiled into a 4-slide PPT every Tuesday 10 AM for CMO.</div>
      </div>
    </div>`;
}

// ═══════════════════════════════════════════════════════════
// CEO / CMO REPORTS
// ═══════════════════════════════════════════════════════════
let currentReportType = 'ceo';

async function loadReportType(type) {
  currentReportType = type;
  const c = $('pg-reports');
  if (!c) return;
  c.innerHTML = `
    <div class="page-header">
      <div style="display:flex;align-items:center;gap:10px">
        <button onclick="loadReports()" class="btn btn-secondary btn-sm">← Back</button>
        <div>
          <div class="page-title">${type === 'ceo' ? 'CEO' : 'CMO'} Reports</div>
          <div class="page-sub">Monthly reports · Click a month to view · Download PPT / Word / PDF</div>
        </div>
      </div>
      <div class="page-actions">
        ${type === 'ceo' ? `<button onclick="ceoOpenForm()" class="btn btn-primary btn-sm">＋ Create Monthly Report</button>` : ''}
        <button onclick="rptUploadDialog('${type}')" class="btn ${type === 'ceo' ? 'btn-secondary' : 'btn-primary'} btn-sm">+ Upload Report</button>
      </div>
    </div>
    <div id="rptLibraryContent"><div class="loading-row"><span class="spinner"></span> Loading reports...</div></div>
    ${buildRptModal()}
  `;
  await rptLoadLibrary(type);
}

async function rptLoadLibrary(type) {
  const c = $('rptLibraryContent');
  try {
    const token = await getToken();
    const rows = await sbFetch(`reports_library?type=eq.${type}&order=year.desc,created_at.desc&select=*`);

    // Add November 2026 default if no records yet
    const months = rows && rows.length > 0 ? rows : [{
      id: 'nov2026-default', type, month: 'November', year: 2026,
      title: 'Monthly Marketing Report — November 2026',
      files: [], has_html: true, created_at: new Date().toISOString()
    }];

    const grouped = {};
    months.forEach(r => {
      const yr = r.year || 2026;
      if (!grouped[yr]) grouped[yr] = [];
      grouped[yr].push(r);
    });

    let html = '';
    Object.keys(grouped).sort((a,b) => b-a).forEach(yr => {
      html += `<div class="rpt-year-label">${yr}</div>
      <table class="table">
        <thead><tr>
          <th>Month</th><th>Report Title</th><th>Files</th><th>Actions</th>
        </tr></thead>
        <tbody>`;
      grouped[yr].forEach(r => {
        const files = Array.isArray(r.files) ? r.files : (r.files ? JSON.parse(r.files) : []);
        const hasHtml = r.has_html || r.id === 'nov2026-default';
        html += `<tr>
          <td style="font-weight:700;white-space:nowrap">${r.kind==='weekly' ? 'Week of '+formatDate(r.week_start) : r.month+' '+r.year}</td>
          <td>${esc(r.title || 'Monthly Report')}</td>
          <td>
            <div style="display:flex;gap:6px;flex-wrap:wrap">
              ${files.map(f => `<a href="${esc(f.url)}" target="_blank" class="btn btn-secondary btn-xs" style="text-decoration:none" download>
                ${f.type === 'pptx' ? '' : f.type === 'docx' ? '' : f.type === 'pdf' ? '' : ''} ${f.type?.toUpperCase() || 'File'}
              </a>`).join('')}
              ${files.length === 0 ? '<span style="font-size:12px;color:var(--muted)">No files yet</span>' : ''}
            </div>
          </td>
          <td>
            <div style="display:flex;gap:6px;flex-wrap:wrap">
              ${r.kind==='monthly' ? `<button onclick="ceoViewSaved('${r.id}')" class="btn btn-primary btn-xs">View Slides</button><button onclick="ceoOpenForm('${r.id}')" class="btn btn-secondary btn-xs">Edit</button><button onclick="ceoDownloadPptx('${r.id}')" class="btn btn-secondary btn-xs">PPTX</button>` : ''}
              ${r.kind==='monthly' ? '' : r.kind==='weekly' ? `<button onclick="rptViewWeeklyCompiled('${r.week_start}')" class="btn btn-primary btn-xs">View Slides</button>` : (hasHtml ? `<button onclick="rptOpenHtmlReport('${r.id}')" class="btn btn-primary btn-xs">View Report</button>` : '')}
              ${r.kind==='weekly' || r.kind==='monthly' ? '' : `<button onclick="rptUploadToMonth('${r.id}','${r.month}','${r.year}')" class="btn btn-secondary btn-xs">+ Upload File</button>`}
              ${files.length > 0 ? `<button onclick="rptDownloadAll('${r.id}')" class="btn btn-secondary btn-xs">All</button>` : ''}
            </div>
          </td>
        </tr>`;
      });
      html += `</tbody></table>`;
    });
    if (c) c.innerHTML = html;
  } catch(e) {
    if (c) c.innerHTML = `<div class="empty-state"><div class="empty-title">Could not load reports</div><div class="empty-sub">${esc(e.message)}</div><button onclick="rptLoadLibrary('${type}')" class="btn btn-primary btn-sm" style="margin-top:12px">Retry</button></div>`;
  }
}

// ── Upload dialog ─────────────────────────────────────────────────
function rptUploadDialog(type) {
  const months = ['January','February','March','April','May','June','July','August','September','October','November','December'];
  // Default to last month; offer last year, this year and next year
  const now = new Date(), lastM = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const defMonth = months[lastM.getMonth()], defYear = lastM.getFullYear();
  const years = [now.getFullYear() - 1, now.getFullYear(), now.getFullYear() + 1];
  const old = $('rptUploadModal'); if (old) old.remove();   // the dialog is built fresh each time
  const body = $('rptUploadModalBody');
  if (!body) {
    // Create modal dynamically
    const overlay = document.createElement('div');
    overlay.id = 'rptUploadModal';
    overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.55);z-index:99999;display:flex;align-items:center;justify-content:center;padding:20px';
    overlay.innerHTML = `
      <div style="background:var(--surface);border-radius:12px;max-width:520px;width:100%;box-shadow:0 8px 40px rgba(0,0,0,0.25)">
        <div style="padding:16px 20px;border-bottom:1px solid var(--border);display:flex;align-items:center;justify-content:space-between">
          <div style="font-size:15px;font-weight:700">Upload ${type.toUpperCase()} Report</div>
          <button onclick="this.closest('[style*=fixed]').remove()" style="background:none;border:none;font-size:20px;cursor:pointer;color:var(--muted)">✕</button>
        </div>
        <div style="padding:20px">
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:14px">
            <div>
              <div class="field-label">Month *</div>
              <select id="rptUpMonth" class="field-select">
                ${months.map(m=>`<option value="${m}"${m===defMonth?' selected':''}>${m}</option>`).join('')}
              </select>
            </div>
            <div>
              <div class="field-label">Year *</div>
              <select id="rptUpYear" class="field-select">
                ${years.map(y=>`<option value="${y}"${y===defYear?' selected':''}>${y}</option>`).join('')}
              </select>
            </div>
          </div>
          <div style="margin-bottom:14px">
            <div class="field-label">Report Title</div>
            <input id="rptUpTitle" class="field-input" placeholder="e.g. Monthly Marketing Report — ${defMonth} ${defYear}" value="Monthly Marketing Report — ${defMonth} ${defYear}"/>
          </div>
          <div style="margin-bottom:14px">
            <div class="field-label">Upload Files (PPT, Word, PDF, HTML)</div>
            <input type="file" id="rptUpFiles" accept=".pptx,.ppt,.docx,.doc,.pdf,.html" multiple
              style="width:100%;padding:10px;border:1.5px dashed var(--border);border-radius:8px;font-size:13px;cursor:pointer"/>
            <div style="font-size:11px;color:var(--muted);margin-top:4px">Multiple files allowed · Max 50MB each</div>
          </div>
          <div id="rptUpProgress" style="display:none;margin-bottom:14px">
            <div style="font-size:13px;color:var(--muted)" id="rptUpProgressText">Uploading...</div>
            <div style="background:var(--border);border-radius:100px;height:6px;margin-top:6px"><div id="rptUpBar" style="background:var(--accent);height:6px;border-radius:100px;width:0%;transition:width 0.3s"></div></div>
          </div>
          <div style="display:flex;gap:10px;justify-content:flex-end">
            <button onclick="this.closest('[style*=fixed]').remove()" class="btn btn-secondary">Cancel</button>
            <button onclick="rptDoUpload('${type}')" class="btn btn-primary" id="rptUpBtn">Upload & Save</button>
          </div>
        </div>
      </div>`;
    overlay.onclick = e => { if(e.target===overlay) overlay.remove(); };
    document.body.appendChild(overlay);
    return;
  }
}

async function rptDoUpload(type) {
  const month = $('rptUpMonth')?.value;
  const year  = parseInt($('rptUpYear')?.value);
  const title = $('rptUpTitle')?.value.trim() || `Monthly Marketing Report — ${month} ${year}`;
  const filesInput = $('rptUpFiles');
  const btn = $('rptUpBtn');
  const prog = $('rptUpProgress');
  const bar  = $('rptUpBar');
  const progTxt = $('rptUpProgressText');

  if (!month || !year) { toast('Please select month and year.', 'error'); return; }

  const files = filesInput ? Array.from(filesInput.files) : [];
  if (!files.length) { toast('Please select at least one file.', 'error'); return; }

  if (btn) btn.disabled = true;
  if (prog) prog.style.display = 'block';

  const uploadedFiles = [];
  let hasHtml = false;

  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    if (progTxt) progTxt.textContent = `Uploading ${i+1} of ${files.length}: ${file.name}`;
    if (bar) bar.style.width = `${Math.round((i/files.length)*80)}%`;

    const ext = file.name.split('.').pop().toLowerCase();
    const fname = `${type}/${year}/${month}/${Date.now()}_${file.name.replace(/[^a-zA-Z0-9._-]/g,'_')}`;

    try {
      const uploadRes = await fetch(`${SUPA_URL}/storage/v1/object/${REPORTS_STORAGE_BUCKET}/${fname}`, {
        method: 'POST',
        headers: {
          'apikey': SUPA_KEY,
          'Authorization': 'Bearer ' + (SESSION?.access_token || SUPA_KEY),
          'Content-Type': file.type || 'application/octet-stream',
          'x-upsert': 'true'
        },
        body: file
      });

      if (uploadRes.ok) {
        const url = `${SUPA_URL}/storage/v1/object/public/${REPORTS_STORAGE_BUCKET}/${fname}`;
        uploadedFiles.push({ name: file.name, url, type: ext, size: file.size });
        if (ext === 'html') hasHtml = true;
      } else {
        const err = await uploadRes.text();
        console.warn('Upload failed:', err);
        toast(`Failed to upload ${file.name}`, 'error');
      }
    } catch(e) {
      console.error('Upload error:', e);
    }
  }

  if (bar) bar.style.width = '90%';
  if (progTxt) progTxt.textContent = 'Saving to database...';

  try {
    // Check if record for this month/year/type exists
    const existing = await sbFetch(`reports_library?type=eq.${type}&month=eq.${month}&year=eq.${year}&select=id,files`);

    if (existing && existing.length > 0) {
      // Merge files
      const existingFiles = Array.isArray(existing[0].files) ? existing[0].files : (existing[0].files ? JSON.parse(existing[0].files) : []);
      const merged = [...existingFiles, ...uploadedFiles];
      await sbFetch(`reports_library?id=eq.${existing[0].id}`, {
        method: 'PATCH',
        headers: {'Content-Type':'application/json', 'Prefer':'return=minimal'},
        body: JSON.stringify({ files: merged, has_html: hasHtml || existing[0].has_html, title })
      });
    } else {
      await sbFetch('reports_library', {
        method: 'POST',
        headers: {'Content-Type':'application/json', 'Prefer':'return=minimal'},
        body: JSON.stringify({ type, month, year, title, files: uploadedFiles, has_html: hasHtml, created_by: SESSION?.email || '' })
      });
    }

    if (bar) bar.style.width = '100%';
    setTimeout(() => {
      document.querySelector('[style*="position:fixed"][style*="z-index:99999"]')?.remove();
      toast(`${uploadedFiles.length} file(s) uploaded to ${month} ${year} ${type.toUpperCase()} Report.`);
      rptLoadLibrary(type);
    }, 500);
  } catch(e) {
    toast('Database save failed: ' + e.message, 'error');
    if (btn) btn.disabled = false;
  }
}

function rptUploadToMonth(id, month, year) {
  rptUploadDialog(currentReportType);
  setTimeout(() => {
    if ($('rptUpMonth')) $('rptUpMonth').value = month;
    if ($('rptUpYear')) $('rptUpYear').value = year;
  }, 100);
}

function rptOpenHtmlReport(id) {
  if (id === 'nov2026-default') {
    // Open the built-in November 2026 HTML report
    const win = window.open('', '_blank');
    win.document.write(buildNovemberReportHTML());
    win.document.close();
    return;
  }
  // For uploaded HTML files, open from storage
  toast('Loading report...', 'info');
}

async function rptViewWeeklyCompiled(weekStart) {
  try {
    const members = await sbFetch('weekly_team_members?active=eq.true&order=name.asc&select=*') || [];
    const subs = await sbFetch(`weekly_submissions?week_start=eq.${weekStart}&select=*`) || [];
    if (!subs.length) { toast('No submissions found for that week.', 'error'); return; }
    await rptGenerateWeeklyPPT(subs, members, weekStart);
  } catch (e) { toast('Could not open report: ' + e.message, 'error'); }
}

function rptDownloadAll(id) {
  toast('Preparing download...', 'info');
}

// ═══════════════════════════════════════════════════════════
// WEEKLY MARKETING REPORTS
// ═══════════════════════════════════════════════════════════
let weeklyTeamMembers = [];
let weeklySubmissions = [];
let _rptWeek = null, _rptWeekDay = '';   // week shown on the Weekly Reports page

// Monday of the week `n` weeks before `ws` (YYYY-MM-DD, local time)
function rptWeekOffset(ws, n) {
  const d = new Date(ws + 'T00:00:00');
  d.setDate(d.getDate() - 7 * n);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
// "30 Nov – 6 Dec"
function rptWeekShort(ws) {
  const a = new Date(ws + 'T00:00:00'), b = new Date(ws + 'T00:00:00');
  b.setDate(b.getDate() + 6);
  const f = d => d.getDate() + ' ' + d.toLocaleDateString('en-GB', { month: 'short' });
  return f(a) + ' – ' + f(b);
}
function rptSelectWeek(ws) {
  _rptWeek = ws; _rptWeekDay = new Date().toDateString();
  const isAdmin = SESSION?.role === 'admin' || SESSION?.role === 'cmo';
  const isCMO   = SESSION?.role === 'cmo';
  rptLoadWeeklyContent(isAdmin, isCMO, SESSION?.email || '');
}

async function loadWeeklyReports() {
  const c = $('pg-reports');
  if (!c) return;

  const isAdmin = SESSION?.role === 'admin' || SESSION?.role === 'cmo';
  const isCMO   = SESSION?.role === 'cmo';
  const userEmail = SESSION?.email || '';

  c.innerHTML = `
    <div class="page-header">
      <div style="display:flex;align-items:center;gap:10px">
        <button onclick="loadReports()" class="btn btn-secondary btn-sm">← Back</button>
        <div>
          <div class="page-title">Weekly Marketing Reports</div>
          <div class="page-sub">Reminder emails and the compiled report follow the schedule set under Email Settings</div>
        </div>
      </div>
      <div class="page-actions">
        ${isAdmin ? `<button onclick="rptEmailSettings()" class="btn btn-secondary btn-sm">Email Settings</button>` : ''}
        ${isAdmin ? `<button onclick="rptManageTeam()" class="btn btn-secondary btn-sm">Manage Team</button>` : ''}
        ${isCMO   ? `<button onclick="rptCompileNow()" class="btn btn-primary btn-sm">Compile & Download PPT</button>` : ''}
      </div>
    </div>
    <div id="weeklyContent"><div class="loading-row"><span class="spinner"></span> Loading...</div></div>
    ${buildRptModal()}
  `;

  await rptLoadWeeklyContent(isAdmin, isCMO, userEmail);
}

async function rptLoadWeeklyContent(isAdmin, isCMO, userEmail) {
  const c = $('weeklyContent');
  try {
    // Load team members
    weeklyTeamMembers = await sbFetch('weekly_team_members?active=eq.true&order=name.asc&select=*') || [];

    // Which week is on screen. Defaults to the current calendar week (Mon-Sun); reset each new day
    const todayKey = new Date().toDateString();
    if (!_rptWeek || _rptWeekDay !== todayKey) { _rptWeek = getWeekStart(); _rptWeekDay = todayKey; }
    const weekStart = _rptWeek;
    const currentWeek = getWeekStart();

    weeklySubmissions = await sbFetch(`weekly_submissions?week_start=eq.${weekStart}&select=*`) || [];

    // Overview of the last 8 weeks, for the week buttons
    const oldest = rptWeekOffset(currentWeek, 8);
    const overview = await sbFetch(`weekly_submissions?week_start=gte.${oldest}&select=week_start,user_email`).catch(() => []) || [];
    const byWeek = {};
    overview.forEach(r => { (byWeek[r.week_start] = byWeek[r.week_start] || new Set()).add(String(r.user_email).toLowerCase()); });

    const mySubmission = weeklySubmissions.find(s => s.user_email === userEmail);
    const isMember = weeklyTeamMembers.some(m => m.email === userEmail);
    // A member can add or change an update for this week, and for last week until the Tuesday compile
    const canEdit = weekStart === currentWeek || weekStart === getReportingWeek();

    const myKey = String(userEmail).toLowerCase();
    const curDone = !!(byWeek[currentWeek] && byWeek[currentWeek].has(myKey));
    const curDates = rptWeekShort(currentWeek);
    const curSelected = weekStart === currentWeek;
    const curLabel = (isMember || isAdmin)
      ? (curDone ? `This week · ${curDates} ✓` : `＋ Add this week's update · ${curDates}`)
      : `This week · ${curDates}`;

    let pastBtns = '';
    for (let i = 1; i <= 8; i++) {
      const ws = rptWeekOffset(currentWeek, i);
      const n = byWeek[ws] ? byWeek[ws].size : 0;
      const sel = ws === weekStart;
      pastBtns += `<button onclick="rptSelectWeek('${ws}')" class="btn btn-sm ${sel ? 'btn-primary' : 'btn-secondary'}" title="Open the report for this week">
        ${rptWeekShort(ws)}${weeklyTeamMembers.length ? ` <span style="opacity:.7;font-size:11px">· ${n}/${weeklyTeamMembers.length}</span>` : ''}
      </button>`;
    }

    let html = `
    <div style="margin-bottom:20px">
      <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:10px">
        <button onclick="rptSelectWeek('${currentWeek}')" class="btn ${curSelected ? 'btn-primary' : 'btn-secondary'}" style="font-weight:700">${curLabel}</button>
      </div>
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
        <div style="font-size:12px;font-weight:600;color:var(--muted)">Previous weeks:</div>
        ${pastBtns}
      </div>
      <div style="font-size:13px;margin-top:12px">
        <span style="font-weight:600;color:var(--muted)">Showing:</span>
        <span style="font-weight:700">${formatDate(weekStart)} – ${formatDate(getWeekEnd(weekStart))}</span>
        ${curSelected ? '<span style="color:var(--muted)">(this week)</span>' : (canEdit ? '<span style="color:var(--muted)">(still open until the Tuesday compile)</span>' : '<span style="color:var(--muted)">(closed)</span>')}
      </div>
    </div>`;

    // If user is a team member — show their submission form
    if (isMember || isAdmin) {
      const sub = mySubmission;
      html += `
      <div style="margin-bottom:20px">
        <div class="card">
          <div style="font-size:14px;font-weight:700;margin-bottom:16px;display:flex;align-items:center;justify-content:space-between">
            <span>Your Weekly Update${sub ? ' <span style="font-size:11px;font-weight:400;color:var(--green)">✓ Submitted</span>' : ''}</span>
            ${sub && canEdit ? `<button onclick="rptEditSubmission()" class="btn btn-secondary btn-sm">Edit</button>` : ''}
          </div>
          <div id="weeklyFormWrap">
            ${sub ? rptSubmissionView(sub)
              : (canEdit ? rptSubmissionForm(weekStart, userEmail)
                         : '<div style="font-size:13px;color:var(--muted);padding:8px 0">No update was submitted for this week, and it is now closed.</div>')}
          </div>
        </div>
      </div>`;
    }

    // If CMO or Admin — show all submissions as a table
    if (isCMO || isAdmin) {
      html += `
      <div class="card">
        <div style="font-size:14px;font-weight:700;margin-bottom:14px;display:flex;align-items:center;justify-content:space-between">
          <span>Team Submissions — Week of ${formatDate(weekStart)}</span>
          <button onclick="rptCompileNow()" class="btn btn-primary btn-sm">Compile PPT</button>
        </div>
        <table class="table">
          <thead><tr><th>Team Member</th><th>Status</th><th>Work Done</th><th>KPI / Impact</th><th>Next Week Plan</th><th>Submitted</th></tr></thead>
          <tbody>`;

      // Show all team members, submitted or not
      const allMembers = weeklyTeamMembers.length > 0 ? weeklyTeamMembers :
        [{name:'Soumya',email:'soumya@qnulabs.com'},{name:'Sumanth',email:'sumanth@qnulabs.com'},{name:'Bilal',email:'bilal@qnulabs.com'},{name:'Aditya',email:'aditya.p@qnulabs.com'}];

      allMembers.forEach(m => {
        const s = weeklySubmissions.find(x => x.user_email === m.email);
        if (s) {
          const statusColors = {'in-progress':'var(--accent)','to-do':'#F59E0B','done':'var(--green)','blocked':'#EF4444'};
          html += `<tr>
            <td style="font-weight:600">${esc(m.name)}</td>
            <td><span style="font-size:11px;font-weight:600;color:${statusColors[s.status]||'var(--muted)'};background:rgba(0,0,0,0.05);padding:2px 8px;border-radius:20px">${(s.status||'').replace('-',' ').toUpperCase()}</span></td>
            <td style="font-size:12px;max-width:200px">${esc(s.work_done||'—')}</td>
            <td style="font-size:12px;max-width:150px">${esc(s.kpi_impact||'—')}</td>
            <td style="font-size:12px;max-width:150px">${esc(s.plans_next_week||s.work_done||'—')}</td>
            <td style="font-size:11px;color:var(--muted)">${s.submitted_at ? formatDate(s.submitted_at) : '—'}</td>
          </tr>`;
        } else {
          html += `<tr>
            <td style="font-weight:600">${esc(m.name)}</td>
            <td><span style="font-size:11px;color:var(--muted);background:#F3F4F6;padding:2px 8px;border-radius:20px">NOT SUBMITTED</span></td>
            <td colspan="4" style="font-size:12px;color:var(--muted)">Pending</td>
          </tr>`;
        }
      });

      html += `</tbody></table>
      </div>`;
    }

    if (c) c.innerHTML = html;
  } catch(e) {
    if (c) c.innerHTML = `<div class="empty-state"><div class="empty-title">Could not load weekly reports</div><div class="empty-sub">${esc(e.message)}</div></div>`;
  }
}

const WK_KPI_OPTIONS = [
  {group:"1. Brand, Marcom & Event", items:["Brand Awareness & Visibility","Integrated Marketing & Campaign Effectiveness","Event Reach & Engagement","Corporate & Media Visibility","Brand Reputation & Consistency"]},
  {group:"2. Digital & Marketing Excellence", items:["Digital Presence & Engagement","Demand Generation & Lead Conversion","Marketing Pipeline Contribution","GTM & Product Launch Effectiveness","Marketing ROI & Operational Efficiency"]},
  {group:"3. Design & Creative", items:["Creative Delivery & Productivity","Creative Quality & Effectiveness","Brand Consistency","Digital Experience Performance","Creative Engagement & Impact"]},
  {group:"4. Content & Thought Leadership", items:["Content Production & Quality","Organic Search Performance","Thought Leadership & Industry Positioning","Content-Driven Lead Generation","Customer Advocacy & Success Stories"]},
];

function rptKpiOptionsHTML() {
  let html = '<option value="">Select KPI...</option>';
  WK_KPI_OPTIONS.forEach(g => {
    html += `<optgroup label="${rptEsc(g.group)}">`;
    g.items.forEach(i => { html += `<option value="${rptEsc(i)}">${rptEsc(i)}</option>`; });
    html += '</optgroup>';
  });
  html += '<option value="__other__">Other (specify below)...</option>';
  return html;
}

function rptTaskRowHTML(idx) {
  return `<div class="wk-task-row" id="wkTask_${idx}" style="background:var(--surface2);border:1.5px solid var(--border);border-radius:8px;padding:12px 14px;margin-bottom:8px">
    <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px">
      <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;color:var(--accent)">Task ${idx+1}</div>
      ${idx>0?`<button onclick="wkRemoveTask(${idx})" style="background:none;border:none;color:var(--muted);font-size:16px;cursor:pointer;line-height:1">x</button>`:''}
    </div>
    <div style="display:grid;gap:10px">
      <div>
        <div class="field-label">What was done <span style="color:var(--accent)">*</span></div>
        <textarea class="field-textarea wk-work" rows="2" placeholder="Describe the work completed..."></textarea>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
        <div>
          <div class="field-label">Status</div>
          <select class="field-select wk-status">
            <option value="in-progress">In Progress</option>
            <option value="done">Done</option>
            <option value="to-do">To Do</option>
            <option value="blocked">Blocked</option>
          </select>
        </div>
        <div>
          <div class="field-label">KPI</div>
          <select class="field-select wk-kpi" onchange="wkKpiChange(this)">${rptKpiOptionsHTML()}</select>
        </div>
      </div>
      <div class="wk-kpi-other-wrap" style="display:none">
        <input class="field-input wk-kpi-other" placeholder="Specify KPI..."/>
      </div>
    </div>
  </div>`;
}

function wkKpiChange(sel) {
  const wrap = sel.closest('.wk-task-row').querySelector('.wk-kpi-other-wrap');
  if (wrap) wrap.style.display = sel.value === '__other__' ? 'block' : 'none';
}

function wkRemoveTask(idx) {
  const el = document.getElementById('wkTask_'+idx);
  if (el) el.remove();
}

function wkAddTask() {
  const wrap = document.getElementById('wkTasksWrap');
  if (!wrap) return;
  const idx = wrap.querySelectorAll('.wk-task-row').length;
  const div = document.createElement('div');
  div.innerHTML = rptTaskRowHTML(idx);
  wrap.appendChild(div.firstElementChild);
}

function wkDownloadTemplate() {
  // Simple: just headers + 5 blank rows. KPI is selected via dropdown after upload.
  const csv = [
    '"Task #","What Was Done","Status","Plans for Next Week"',
    '"1","","In Progress",""',
    '"2","","In Progress",""',
    '"3","","In Progress",""',
    '"4","","In Progress",""',
    '"5","","In Progress",""',
  ].join('\n');

  const blob = new Blob(['\uFEFF' + csv], {type:'text/csv;charset=utf-8'});
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'QNu_Weekly_Report_Template.csv';
  document.body.appendChild(a); a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  toast('Template downloaded. Fill it in and upload — KPI can be selected after upload.');
}

async function wkUploadExcel(input) {
  const file = input?.files?.[0];
  if (!file) return;
  const ext = file.name.split('.').pop().toLowerCase();

  // Parse CSV or Excel via SheetJS if available
  const reader = new FileReader();
  reader.onload = function(e) {
    try {
      let rows = [];
      if (typeof XLSX !== 'undefined' && (ext === 'xlsx' || ext === 'xls')) {
        const wb = XLSX.read(e.target.result, {type:'array'});
        const ws = wb.Sheets[wb.SheetNames[0]];
        rows = XLSX.utils.sheet_to_json(ws, {header:1, defval:''});
      } else {
        // Parse CSV
        const text = new TextDecoder('utf-8').decode(new Uint8Array(e.target.result));
        rows = text.split('\n').map(r => {
          const cells = []; let cur = ''; let inQ = false;
          for (let i = 0; i < r.length; i++) {
            if (r[i] === '"') { inQ = !inQ; }
            else if (r[i] === ',' && !inQ) { cells.push(cur.trim()); cur = ''; }
            else cur += r[i];
          }
          cells.push(cur.trim()); return cells;
        });
      }

      // Skip header row and any rows where What Was Done (col B) is empty
      const dataRows = rows.slice(1).filter(r => String(r[1]||'').trim());

      if (!dataRows.length) { toast('No task data found in file. Check the template format.', 'error'); return; }

      // Clear existing task rows and populate from file
      const wrap = document.getElementById('wkTasksWrap');
      if (!wrap) return;
      wrap.innerHTML = '';

      dataRows.forEach((r, i) => {
        const work   = String(r[1]||'').trim();
        const status = String(r[2]||'in-progress').trim().toLowerCase().replace(/\s+/g,'-');
        const plans  = String(r[3]||'').trim();
        const kpi    = ''; // KPI selected via dropdown after upload

        const div = document.createElement('div');
        div.innerHTML = rptTaskRowHTML(i);
        const node = div.firstElementChild;
        wrap.appendChild(node);

        // Fill values
        const taskRow = document.getElementById('wkTask_'+i);
        if (!taskRow) return;
        const workEl   = taskRow.querySelector('.wk-work');
        const statusEl = taskRow.querySelector('.wk-status');
        const kpiEl    = taskRow.querySelector('.wk-kpi');

        if (workEl)   workEl.value = work;
        if (statusEl) {
          const validStatuses = ['in-progress','done','to-do','blocked'];
          statusEl.value = validStatuses.includes(status) ? status : 'in-progress';
        }
        if (kpiEl) {
          // Try to match KPI option
          const opts = Array.from(kpiEl.options).map(o=>o.value.toLowerCase());
          const matchIdx = opts.findIndex(o => o && kpi.toLowerCase().includes(o.split(' ')[0].toLowerCase()));
          if (matchIdx > 0) kpiEl.selectedIndex = matchIdx;
          else if (kpi) {
            kpiEl.value = '__other__';
            const otherWrap = taskRow.querySelector('.wk-kpi-other-wrap');
            const otherInput = taskRow.querySelector('.wk-kpi-other');
            if (otherWrap) otherWrap.style.display = 'block';
            if (otherInput) otherInput.value = kpi;
          }
        }

        // If plans found in last column, fill plans textarea
        if (plans && i === 0) {
          const plansEl = document.getElementById('wk_plans');
          if (plansEl && !plansEl.value) plansEl.value = plans;
        }
      });

      toast(`${dataRows.length} task(s) loaded from file. Review and submit.`);
    } catch(err) {
      toast('Could not read file: ' + err.message, 'error');
    }
  };
  reader.readAsArrayBuffer(file);
  input.value = ''; // reset so same file can be re-uploaded
}

function rptSubmissionForm(weekStart, userEmail) {
  return `
  <div style="display:grid;gap:16px">

    <!-- Excel upload strip -->
    <div style="display:flex;align-items:center;gap:10px;padding:10px 14px;
      background:var(--surface2);border:1.5px dashed var(--border);border-radius:8px;flex-wrap:wrap">
      <div style="font-size:12px;color:var(--muted);flex:1">
        Fill using Excel / CSV template for faster submission
      </div>
      <button onclick="wkDownloadTemplate()" class="btn btn-secondary btn-sm">
        Download Template
      </button>
      <label class="btn btn-secondary btn-sm" style="cursor:pointer;margin:0">
        Upload Filled Template
        <input type="file" accept=".csv,.xlsx,.xls" onchange="wkUploadExcel(this)"
          style="display:none"/>
      </label>
    </div>

    <!-- Box 1: Tasks this week (multi-task) -->
    <div>
      <div style="font-size:12px;font-weight:700;color:var(--text);margin-bottom:8px;display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap">
        <span>1. What work was done this week <span style="color:var(--accent)">*</span></span>
        <button onclick="wkOpenTrackerPicker()" class="btn btn-secondary btn-sm">Add from Project Tracker</button>
      </div>
      <div id="wkTasksWrap">${rptTaskRowHTML(0)}</div>
      <button onclick="wkAddTask()" class="btn btn-secondary btn-sm" style="margin-top:4px">+ Add Another Task</button>
    </div>

    <!-- Box 2: Plans for next week -->
    <div>
      <div class="field-label">2. What will you be working on next week
        <span style="font-size:11px;font-weight:400;color:var(--muted)">— leave blank to carry forward In Progress tasks</span>
      </div>
      <textarea id="wk_plans" class="field-textarea" rows="3"
        placeholder="Describe your plans for next week. If blank, all In Progress tasks above will be carried forward automatically."></textarea>
    </div>

    <div style="display:flex;gap:10px;justify-content:flex-end">
      <button onclick="rptSubmitWeekly('${weekStart}','${userEmail}')" class="btn btn-primary">Submit Update</button>
    </div>
  </div>`;
}

function rptSubmissionView(s) {
  const statusColors = {'in-progress':'var(--accent)','to-do':'#F59E0B','done':'var(--green)','blocked':'#EF4444'};
  return `
  <div style="display:grid;gap:10px">
    <div style="display:flex;align-items:center;gap:8px;padding:10px 14px;background:rgba(16,185,129,0.08);border-radius:8px;font-size:13px">
      ✓ Submitted on ${formatDate(s.submitted_at)}
    </div>
    <table style="width:100%;font-size:13px">
      <tr><td style="font-weight:600;padding:6px 0;width:160px;color:var(--muted)">Work Done</td><td style="padding:6px 0">${esc(s.work_done||'—')}</td></tr>
      <tr><td style="font-weight:600;padding:6px 0;color:var(--muted)">Status</td><td><span style="font-size:11px;font-weight:700;color:${statusColors[s.status]||'var(--muted)'}">${(s.status||'').replace('-',' ').toUpperCase()}</span></td></tr>
      <tr><td style="font-weight:600;padding:6px 0;color:var(--muted)">KPI / Impact</td><td style="padding:6px 0">${esc(s.kpi_impact||'—')}</td></tr>
      <tr><td style="font-weight:600;padding:6px 0;color:var(--muted)">Next Week Plan</td><td style="padding:6px 0">${esc(s.plans_next_week||s.work_done||'—')}</td></tr>
    </table>
  </div>`;
}

function rptEditSubmission() {
  const myEmail = SESSION?.email || '';
  const weekStart = _rptWeek || getReportingWeek();
  const sub = weeklySubmissions.find(s => s.user_email === myEmail);
  const wrap = $('weeklyFormWrap');
  if (!wrap) return;
  wrap.innerHTML = rptSubmissionForm(weekStart, myEmail);
  if (sub) {
    if ($('wk_work_done')) $('wk_work_done').value = sub.work_done || '';
    if ($('wk_status'))    $('wk_status').value    = sub.status    || 'in-progress';
    if ($('wk_kpi'))       $('wk_kpi').value       = sub.kpi_impact || '';
    if ($('wk_plans'))     $('wk_plans').value     = sub.plans_next_week || '';
  }
}

async function rptSubmitWeekly(weekStart, userEmail) {
  // Collect all task rows
  const taskRows = document.querySelectorAll('#wkTasksWrap .wk-task-row');
  const tasks = [];
  taskRows.forEach(row => {
    const work   = (row.querySelector('.wk-work')?.value || '').trim();
    const status = row.querySelector('.wk-status')?.value || 'in-progress';
    const kpiSel = row.querySelector('.wk-kpi');
    const kpiVal = kpiSel?.value === '__other__'
      ? (row.querySelector('.wk-kpi-other')?.value.trim() || '')
      : (kpiSel?.value || '');
    if (work) tasks.push({ work, status, kpi: kpiVal });
  });

  if (!tasks.length) { toast('Please fill in at least one task.', 'error'); return; }

  // Build combined work_done string
  const workDone = tasks.map((t,i) => `${i+1}. ${t.work} [${t.status.replace('-',' ')}]${t.kpi?' | KPI: '+t.kpi:''}`).join('\n');
  const statusSummary = tasks.some(t=>t.status==='blocked') ? 'blocked'
    : tasks.every(t=>t.status==='done') ? 'done'
    : tasks.some(t=>t.status==='in-progress') ? 'in-progress' : 'to-do';
  const kpiSummary = tasks.map(t=>t.kpi).filter(Boolean).join(', ');

  // Auto-fill plans from in-progress tasks if blank
  const plansInput = ($('wk_plans')?.value || '').trim();
  const inProgressWork = tasks.filter(t=>t.status==='in-progress').map(t=>t.work).join('\n');
  const plans = plansInput || inProgressWork || workDone;

  const name = weeklyTeamMembers.find(m => m.email === userEmail)?.name || SESSION?.full_name || userEmail;

  const payload = {
    user_email: userEmail,
    user_name: name,
    week_start: weekStart,
    work_done: workDone,
    status: statusSummary,
    kpi_impact: kpiSummary,
    plans_next_week: plans,
    submitted_at: new Date().toISOString()
  };

  try {
    // Upsert — update if exists, insert if not
    const existing = weeklySubmissions.find(s => s.user_email === userEmail);
    if (existing) {
      await sbFetch(`weekly_submissions?id=eq.${existing.id}`, {
        method: 'PATCH',
        headers: {'Content-Type':'application/json','Prefer':'return=minimal'},
        body: JSON.stringify(payload)
      });
    } else {
      await sbFetch('weekly_submissions', {
        method: 'POST',
        headers: {'Content-Type':'application/json','Prefer':'return=minimal'},
        body: JSON.stringify(payload)
      });
    }
    toast('Weekly update submitted ✓');
    await loadWeeklyReports();
  } catch(e) {
    toast('Submit failed: ' + e.message, 'error');
  }
}

// ── Admin: Manage team members ────────────────────────────────────
async function rptManageTeam() {
  const overlay = document.createElement('div');
  overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.55);z-index:99999;display:flex;align-items:center;justify-content:center;padding:20px';

  const members = await sbFetch('weekly_team_members?order=name.asc&select=*').catch(() => []) || [];

  overlay.innerHTML = `
    <div style="background:var(--surface);border-radius:12px;max-width:600px;width:100%;box-shadow:0 8px 40px rgba(0,0,0,0.25)">
      <div style="padding:16px 20px;border-bottom:1px solid var(--border);display:flex;align-items:center;justify-content:space-between">
        <div style="font-size:15px;font-weight:700">Manage Weekly Report Team</div>
        <button onclick="this.closest('[style*=fixed]').remove()" style="background:none;border:none;font-size:20px;cursor:pointer;color:var(--muted)">✕</button>
      </div>
      <div style="padding:20px;max-height:80vh;overflow-y:auto">
        <table class="table" style="margin-bottom:16px">
          <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Active</th><th></th></tr></thead>
          <tbody id="teamMemberRows">
          ${members.map(m => `<tr id="tmRow_${m.id}">
            <td style="font-weight:600">${rptEsc(m.name)}</td>
            <td style="font-size:12px;color:var(--muted)">${rptEsc(m.email)}</td>
            <td id="tmRoleCell_${m.id}">
              <div style="display:flex;align-items:center;gap:6px">
                <span id="tmRoleText_${m.id}" style="font-size:12px">${rptEsc(m.role||'—')}</span>
                <button onclick="rptEditRole('${m.id}','${rptEsc((m.role||'').replace(/'/g,"\'"))}')"
                  class="btn btn-secondary btn-xs" style="padding:2px 8px;font-size:11px">Edit</button>
              </div>
            </td>
            <td style="text-align:center">${m.active
              ? '<span style="color:var(--green);font-weight:700">Active</span>'
              : '<span style="color:var(--muted)">Inactive</span>'}</td>
            <td style="white-space:nowrap">
              <button onclick="rptToggleMember('${m.id}',${!m.active})"
                class="btn btn-secondary btn-xs"
                style="${m.active?'color:#DC2626':'color:var(--green)'}">
                ${m.active?'Deactivate':'Activate'}
              </button>
            </td>
          </tr>`).join('') || '<tr><td colspan="5" style="text-align:center;color:var(--muted)">No members yet</td></tr>'}
          </tbody>
        </table>
        <div style="border-top:1px solid var(--border);padding-top:14px">
          <div style="font-size:13px;font-weight:600;margin-bottom:10px">Add Team Member</div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:10px">
            <input id="newMemberName" class="field-input" placeholder="Full name"/>
            <input id="newMemberEmail" class="field-input" placeholder="email@qnulabs.com" type="email"/>
          </div>
          <input id="newMemberRole" class="field-input" placeholder="Role (e.g. Content Manager)" style="margin-bottom:10px"/>
          <div style="display:flex;gap:10px;justify-content:flex-end">
            <button onclick="this.closest('[style*=fixed]').remove()" class="btn btn-secondary">Done</button>
            <button onclick="rptAddMember()" class="btn btn-primary">Add Member</button>
          </div>
        </div>
      </div>
    </div>`;
  overlay.onclick = e => { if(e.target===overlay) overlay.remove(); };
  document.body.appendChild(overlay);
}

function rptEditRole(id, currentRole) {
  const cell = document.getElementById('tmRoleCell_'+id);
  if (!cell) return;
  cell.innerHTML = `
    <div style="display:flex;align-items:center;gap:6px">
      <input id="tmRoleInput_${id}" class="field-input" value="${rptEsc(currentRole)}"
        style="font-size:12px;padding:4px 8px;width:160px"
        onkeydown="if(event.key==='Enter') rptSaveRole('${id}');if(event.key==='Escape') rptManageTeam()"/>
      <button onclick="rptSaveRole('${id}')" class="btn btn-primary btn-xs">Save</button>
      <button onclick="rptManageTeam()" class="btn btn-secondary btn-xs">Cancel</button>
    </div>`;
  setTimeout(() => document.getElementById('tmRoleInput_'+id)?.focus(), 50);
}

async function rptSaveRole(id) {
  const input = document.getElementById('tmRoleInput_'+id);
  const role = (input?.value || '').trim();
  if (!role) { toast('Role cannot be empty.', 'error'); return; }
  try {
    await sbFetch(`weekly_team_members?id=eq.${id}`, {
      method: 'PATCH',
      headers: {'Content-Type':'application/json','Prefer':'return=minimal'},
      body: JSON.stringify({ role })
    });
    // Update inline without full reload
    const textEl = document.getElementById('tmRoleText_'+id);
    const cell = document.getElementById('tmRoleCell_'+id);
    if (cell) cell.innerHTML = `
      <div style="display:flex;align-items:center;gap:6px">
        <span id="tmRoleText_${id}" style="font-size:12px">${rptEsc(role)}</span>
        <button onclick="rptEditRole('${id}','${rptEsc(role.replace(/'/g,"\'"))}')"
          class="btn btn-secondary btn-xs" style="padding:2px 8px;font-size:11px">Edit</button>
      </div>`;
    toast('Role updated.');
  } catch(e) { toast('Failed: ' + e.message, 'error'); }
}

async function rptAddMember() {
  const name  = ($('newMemberName')?.value || '').trim();
  const email = ($('newMemberEmail')?.value || '').trim();
  const role  = ($('newMemberRole')?.value || '').trim();
  if (!name || !email) { toast('Name and email required.', 'error'); return; }
  try {
    await sbFetch('weekly_team_members', {
      method: 'POST',
      headers: {'Content-Type':'application/json','Prefer':'return=minimal'},
      body: JSON.stringify({ name, email, role, active: true })
    });
    toast(`${name} added to weekly reports team.`);
    document.querySelector('[style*="position:fixed"][style*="z-index:99999"]')?.remove();
    rptManageTeam();
  } catch(e) { toast('Failed: ' + e.message, 'error'); }
}

async function rptToggleMember(id, active) {
  await sbFetch(`weekly_team_members?id=eq.${id}`, {
    method: 'PATCH',
    headers: {'Content-Type':'application/json','Prefer':'return=minimal'},
    body: JSON.stringify({ active })
  });
  document.querySelector('[style*="position:fixed"][style*="z-index:99999"]')?.remove();
  rptManageTeam();
}

// ── Compile PPT ───────────────────────────────────────────────────
async function rptCompileNow() {
  const weekStart = _rptWeek || getReportingWeek();
  const subs = await sbFetch(`weekly_submissions?week_start=eq.${weekStart}&select=*`).catch(()=>[]) || [];

  const members = weeklyTeamMembers.length > 0 ? weeklyTeamMembers :
    [{name:'Soumya',email:'soumya@qnulabs.com'},{name:'Sumanth',email:'sumanth@qnulabs.com'},{name:'Bilal',email:'bilal@qnulabs.com'},{name:'Aditya',email:'aditya.p@qnulabs.com'}];

  if (subs.length === 0) { toast('No submissions yet for this week.', 'error'); return; }

  toast('Compiling PPT...');
  await rptGenerateWeeklyPPT(subs, members, weekStart);
}

async function rptGenerateWeeklyPPT(subs, members, weekStart) {
  const compiledDate = new Date().toLocaleDateString('en-IN', {day:'2-digit',month:'short',year:'numeric'});
  const weekLabel    = formatDate(weekStart);

  function qnuSlide(memberName, sub) {
    const hasData   = !!sub;
    const workLines = hasData ? (sub.work_done||'').split('\n').filter(Boolean) : [];
    const kpi       = hasData ? (sub.kpi_impact||'') : '';
    const plans     = hasData ? (sub.plans_next_week || sub.work_done || '') : '';
    const planLines = plans.split('\n').filter(Boolean);
    const statusMap = {'in-progress':'#FF4801','done':'#2EC27E','to-do':'#F5B83D','blocked':'#FF5A5F'};
    const statusLabel = hasData ? (sub.status||'').replace('-',' ').toUpperCase() : '';
    const statusColor = hasData ? (statusMap[sub.status] || '#6E7178') : '#6E7178';

    const workHTML = workLines.length
      ? workLines.map(l => `<div style="display:flex;gap:7px;margin-bottom:4px"><span style="color:#FF4801;flex-shrink:0">&#8227;</span><span style="font-size:11px;color:#1A1C20;line-height:1.45">${rptEsc(l)}</span></div>`).join('')
      : '<span style="font-size:11px;color:#6E7178;font-style:italic">No submission received</span>';

    const plansHTML = planLines.length
      ? planLines.map(l => `<div style="display:flex;gap:7px;margin-bottom:4px"><span style="color:rgba(255,255,255,0.65);flex-shrink:0">&#8227;</span><span style="font-size:11px;color:#fff;line-height:1.45">${rptEsc(l)}</span></div>`).join('')
      : '<span style="font-size:11px;color:rgba(255,255,255,0.65);font-style:italic">Carry forward In Progress tasks</span>';

    return `
    <div class="qnu-slide">
      <div class="qnu-band">
        <img src="data:image/png;base64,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" alt="QNu Labs" style="height:22px"/>
        <div class="qnu-band-title">Weekly Marketing Report &middot; ${rptEsc(weekLabel)}</div>
      </div>
      <div class="qnu-headline">
        <span class="qnu-ink">${rptEsc(memberName)}</span><span class="qnu-orange">&mdash; Weekly Update</span>
      </div>
      <div class="qnu-cards">
        <div class="qnu-card qnu-card-wide">
          <div class="qnu-card-label">Work Done This Week</div>
          ${workHTML}
        </div>
        <div class="qnu-card">
          <div class="qnu-card-label">KPI / Impact</div>
          <div style="font-size:11px;color:#1A1C20;line-height:1.5">${kpi ? rptEsc(kpi) : '<span style="color:#6E7178;font-style:italic">Not specified</span>'}</div>
          ${hasData ? `<div style="margin-top:8px;display:inline-block;padding:3px 10px;border-radius:20px;font-size:10px;font-weight:700;color:#fff;background:${statusColor}">${statusLabel}</div>` : ''}
        </div>
        <div class="qnu-card qnu-card-highlight">
          <div class="qnu-card-label" style="color:rgba(255,255,255,0.7)">Plans for Next Week</div>
          ${plansHTML}
        </div>
      </div>
      <div class="qnu-baseline"></div>
    </div>`;
  }

  const slidesHTML = members.map(m => qnuSlide(m.name, subs.find(x => x.user_email === m.email) || null)).join('');

  const pptHTML = `<!DOCTYPE html>
<html lang="en"><head>
<meta charset="UTF-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>QNu Labs Weekly Marketing Report</title>
<link rel="preconnect" href="https://fonts.googleapis.com"/>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap" rel="stylesheet"/>
<style>
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:'Inter',system-ui,sans-serif;background:#CBCBCB;padding:32px 24px 80px;color:#1A1C20}
/* Cover */
.qnu-cover{width:960px;margin:0 auto 20px;background:#F4F4F4;border-radius:4px;padding:0;position:relative;overflow:hidden;box-shadow:0 2px 16px rgba(0,0,0,0.12)}
.qnu-cover-band{background:#E8E8E8;height:46px;display:flex;align-items:center;padding:0 36px;border-bottom:1px solid #D8D8D8}
.qnu-cover-body{padding:36px 60px 40px}
.qnu-cover::after{content:'';position:absolute;bottom:0;left:0;right:0;height:4px;background:#FF4801}
.qnu-cover-eyebrow{font-size:10px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:#6E7178;margin-bottom:20px}
.qnu-cover-title{font-size:34px;font-weight:800;color:#1A1C20;line-height:1.2;margin-bottom:6px}
.qnu-cover-orange{color:#FF4801}
.qnu-cover-sub{font-size:12px;color:#6E7178;margin-top:16px;border-top:1px solid #E8E8E8;padding-top:16px}
/* Slide */
.qnu-slide{width:960px;height:540px;margin:0 auto 20px;background:#F4F4F4;border-radius:4px;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 2px 16px rgba(0,0,0,0.15)}
/* Band */
.qnu-band{background:#E8E8E8;height:46px;display:flex;align-items:center;justify-content:space-between;padding:0 24px;flex-shrink:0;border-bottom:1px solid #D8D8D8}
.qnu-logo{font-size:14px;font-weight:800;color:#1A1C20;letter-spacing:-0.02em}
.qnu-band-title{font-size:10px;font-weight:700;color:#4D5057;text-align:right;text-transform:uppercase;letter-spacing:0.06em}
/* Headline */
.qnu-headline{padding:12px 24px 8px;font-size:19px;font-weight:800;line-height:1.2;flex-shrink:0}
.qnu-ink{color:#1A1C20}
.qnu-orange{color:#FF4801}
/* Cards */
.qnu-cards{flex:1;display:grid;grid-template-columns:1fr 1fr;gap:8px;padding:0 24px 12px;min-height:0}
.qnu-card-wide{grid-column:1/-1}
.qnu-card{background:rgba(255,72,1,0.07);border:1px solid #FF4801;border-radius:3px;padding:9px 11px;overflow:hidden}
.qnu-card-highlight{background:#FF4801;border-color:#FF4801}
.qnu-card-label{font-size:8.5px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;color:#FF4801;margin-bottom:6px}
/* Baseline */
.qnu-baseline{height:4px;background:#FF4801;flex-shrink:0}
/* Print */
@media print{
  body{background:white;padding:0}
  .qnu-cover,.qnu-slide{box-shadow:none;border-radius:0;page-break-after:always;break-after:page;margin:0;width:100%}
  .print-btn{display:none!important}
}
</style>
</head><body>
<div class="qnu-cover">
  <div class="qnu-cover-band">
    <img src="data:image/png;base64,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" alt="QNu Labs" style="height:36px;margin-bottom:20px;display:block"/>
  </div>
  <div class="qnu-cover-body">
    <div class="qnu-cover-eyebrow">QNu Labs Marketing Team &middot; Confidential</div>
    <div class="qnu-cover-title">Weekly Marketing<br><span class="qnu-cover-orange">Report</span></div>
    <div class="qnu-cover-sub">Week of ${weekLabel} &middot; Compiled ${compiledDate} &middot; qnulabs.com</div>
  </div>
</div>
${slidesHTML}
<button class="print-btn" onclick="window.print()" style="position:fixed;bottom:24px;right:24px;background:#FF4801;color:#fff;border:none;padding:12px 24px;border-radius:6px;font-size:13px;font-weight:700;cursor:pointer;font-family:inherit;box-shadow:0 4px 20px rgba(255,72,1,0.5)">Print / Save as PDF</button>
</body></html>`;

  const win = window.open('', '_blank');
  if (win) { win.document.write(pptHTML); win.document.close(); }
  else toast('Pop-up blocked. Please allow pop-ups and try again.', 'error');
}

// ── Date helpers ──────────────────────────────────────────────────
// The week the team is currently reporting on. Monday and Tuesday still belong to the
// previous week (reminder on Monday, compile on Tuesday 10 AM); Wed-Sun belong to the current one.
function getReportingWeek() {
  const now = new Date();
  const dow = now.getDay(); // 0 Sun .. 6 Sat
  if (dow === 1 || dow === 2) {
    const lastWeek = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 7);
    return getWeekStart(lastWeek);
  }
  return getWeekStart();
}

function getWeekStart(date) {
  // Monday of the week containing `date`, as YYYY-MM-DD in LOCAL time
  // (toISOString() would shift to UTC and give Sunday for IST users before 5:30 AM).
  const d = date ? new Date(date) : new Date();
  const mon = new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7));
  return mon.getFullYear() + '-' + String(mon.getMonth() + 1).padStart(2, '0') + '-' + String(mon.getDate()).padStart(2, '0');
}

function getWeekEnd(weekStart) {
  const d = new Date(weekStart);
  d.setDate(d.getDate() + 6);
  return d.toISOString().slice(0,10);
}

// ── November 2026 HTML Report ─────────────────────────────────────
function buildNovemberReportHTML() {
  // Open the full report in a new window using existing module data
  return `<!DOCTYPE html>
<html><head><meta charset="UTF-8"/><title>QNu Labs · Monthly Marketing Report · November 2026</title>
<style>body{font-family:system-ui,sans-serif;background:#f3f4f6;padding:20px;color:#111}
.wrap{max-width:1000px;margin:0 auto}
.header{background:#0E2841;border-radius:8px;padding:24px 28px;color:#fff;margin-bottom:16px;display:flex;align-items:center;justify-content:space-between}
h1{font-size:22px;font-weight:800;margin:0}
p{font-size:12px;color:rgba(255,255,255,0.6);margin:4px 0 0}
.kpi-row{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin-bottom:16px}
.kpi{background:#fff;border:1.5px solid #E5E7EB;border-radius:8px;padding:16px}
.kpi-num{font-size:26px;font-weight:800;color:#E8460A}
.kpi-label{font-size:12px;font-weight:600;margin-top:2px}
.kpi-sub{font-size:11px;color:#6B7280}
.section{background:#fff;border-radius:8px;padding:16px;margin-bottom:12px}
.section-title{font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;color:#E8460A;margin-bottom:12px;padding-bottom:6px;border-bottom:1.5px solid #FCD9CC}
table{width:100%;border-collapse:collapse;font-size:12px}
th{background:#0E2841;color:#fff;padding:7px 10px;text-align:left;font-size:11px}
td{padding:7px 10px;border-bottom:1px solid #E5E7EB}
tr:hover td{background:#FFF3EE}
.badge{display:inline-block;font-size:10px;font-weight:600;padding:2px 8px;border-radius:20px}
.hot{background:#FEE2E2;color:#DC2626}
.intl{background:#DBEAFE;color:#1E40AF}
</style></head><body>
<div class="wrap">
  <div class="header">
    <div><h1>Monthly Marketing Report — November 2026</h1><p>QNu Labs · Strictly Private & Confidential · qnulabs.com</p></div>
    <div style="font-size:30px;font-weight:800;color:#E8460A">₹39 Cr</div>
  </div>
  <div class="kpi-row">
    <div class="kpi"><div class="kpi-num">₹39 Cr</div><div class="kpi-label">International Pipeline</div><div class="kpi-sub">Cannes ₹35 Cr + Luxembourg ₹4 Cr</div></div>
    <div class="kpi"><div class="kpi-num">9</div><div class="kpi-label">Hot Enterprise Accounts</div><div class="kpi-sub">From events this month</div></div>
    <div class="kpi"><div class="kpi-num">96,813</div><div class="kpi-label">LinkedIn Impressions</div><div class="kpi-sub">▲ 26.8% QoQ · Zero paid</div></div>
    <div class="kpi"><div class="kpi-num">80</div><div class="kpi-label">November Leads</div><div class="kpi-sub">Event & digital combined</div></div>
  </div>
  <div class="section">
    <div class="section-title">Cannes Festival — ₹35 Cr Pipeline Leads</div>
    <table><thead><tr><th>#</th><th>Company</th><th>Sector</th><th>Country</th><th>Est. Pipeline</th><th>Signal</th></tr></thead><tbody>
    <tr><td>1</td><td><strong>Schneider Electric</strong></td><td>Energy / Industrial</td><td><span class="badge intl">France</span></td><td style="color:#E8460A;font-weight:700">₹5 Cr</td><td>Critical infrastructure</td></tr>
    <tr><td>2</td><td><strong>TotalEnergies</strong></td><td>Energy</td><td><span class="badge intl">France</span></td><td style="color:#E8460A;font-weight:700">₹5 Cr</td><td>OT/IT convergence</td></tr>
    <tr><td>3</td><td><strong>Jefferies</strong></td><td>Investment Banking</td><td><span class="badge intl">USA/UK</span></td><td style="color:#E8460A;font-weight:700">₹7 Cr</td><td>BFSI regulatory driver</td></tr>
    <tr><td>4</td><td><strong>Intesa Sanpaolo</strong></td><td>Banking</td><td><span class="badge intl">Italy</span></td><td style="color:#E8460A;font-weight:700">₹6 Cr</td><td>PQC migration mandate</td></tr>
    <tr><td>5</td><td><strong>UBS</strong></td><td>Banking / Wealth Mgmt</td><td><span class="badge intl">Switzerland</span></td><td style="color:#E8460A;font-weight:700">₹6 Cr</td><td>NIST PQC adoption</td></tr>
    <tr><td>6</td><td><strong>Capgemini</strong></td><td>IT Services</td><td><span class="badge intl">France</span></td><td style="color:#E8460A;font-weight:700">₹4 Cr</td><td>QKD deployment</td></tr>
    <tr><td>7</td><td><strong>France Quantum Institute</strong></td><td>Research / Government</td><td><span class="badge intl">France</span></td><td style="color:#E8460A;font-weight:700">₹2 Cr</td><td>Research partnership</td></tr>
    </tbody></table>
  </div>
  <div class="section">
    <div class="section-title">LinkedIn Performance</div>
    <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:12px">
    ${[['96,813','Total Impressions','▲ 26.8%'],['+ 194.8%','Reactions Growth','Zero paid'],['+ 355.6%','Comments Surge','Organic']].map(([n,l,s])=>`<div style="background:#FFF7F5;border:1.5px solid #FCD9CC;border-radius:6px;padding:12px;text-align:center"><div style="font-size:20px;font-weight:800;color:#E8460A">${n}</div><div style="font-size:12px;font-weight:600">${l}</div><div style="font-size:11px;color:#6B7280">${s}</div></div>`).join('')}
    </div>
  </div>
  <div style="text-align:center;padding:16px;font-size:11px;color:#9CA3AF">Monthly Marketing Report · November 2026 · QNu Labs</div>
</div>
</body></html>`;
}

// ── Modal helper (reused) ─────────────────────────────────────────
function buildRptModal() {
  return `<div id="rptOverlay" style="position:fixed;inset:0;background:rgba(0,0,0,0.6);z-index:99999;display:none;align-items:flex-start;justify-content:center;padding:40px 16px;overflow-y:auto" onclick="if(event.target===this)rptCloseModal()">
    <div style="background:#fff;border-radius:10px;width:100%;max-width:980px;margin:auto;box-shadow:0 24px 64px rgba(0,0,0,0.3)">
      <div style="background:#0E2841;padding:16px 20px;display:flex;align-items:center;justify-content:space-between;border-radius:10px 10px 0 0;border-bottom:3px solid var(--accent)">
        <div><div id="rptMTitle" style="font-size:15px;font-weight:700;color:#fff"></div><div id="rptMSub" style="font-size:12px;color:rgba(255,255,255,0.55);margin-top:2px"></div></div>
        <button onclick="rptCloseModal()" style="width:30px;height:30px;border-radius:50%;background:rgba(255,255,255,0.12);border:none;color:#fff;font-size:16px;cursor:pointer;display:flex;align-items:center;justify-content:center">✕</button>
      </div>
      <div id="rptMBody" style="padding:20px;max-height:72vh;overflow-y:auto"></div>
    </div>
  </div>`;
}

function rptCloseModal() {
  const o = $('rptOverlay');
  if (o) o.style.display = 'none';
  document.body.style.overflow = '';
}


/* ═══════════════════════════════════════════════════
   EMAIL SETTINGS (admin / CMO)
   Schedule, extra recipients and message text for the weekly report emails.
   Needs oneview_mail_admin.sql (tables mail_schedule and email_templates).
═══════════════════════════════════════════════════ */
const RPT_DAY_NAMES = ['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];

const RPT_MAIL_JOBS = [
  { job:'friday_notify',   tpl:'reports.weekly_friday',   title:'Friday reminder',
    who:'every active team member', weekNote:'for the current week' },
  { job:'monday_remind',   tpl:'reports.weekly_monday',   title:'Monday reminder',
    who:'team members who have not submitted yet', weekNote:'for the previous week' },
  { job:'tuesday_compile', tpl:'reports.weekly_compiled', title:'Compiled report to the CMO',
    who:'the CMO (and publishes the report under CMO Reports)', weekNote:'for the previous week' },
];

// These must match DEFAULTS in send-oneview-mail.js. Blank line = new paragraph, **text** = bold.
const RPT_MAIL_DEFAULTS = {
  'reports.weekly_friday': {
    label: 'Friday reminder',
    vars: ['user_name','week_label'],
    subject: 'Weekly report due: week of {{week_label}}',
    body:
      'Hi {{user_name}},\n\n' +
      'Please submit your weekly marketing update for the week of **{{week_label}}**. For each task, add what was done, its status and the KPI it supports, then add your plan for next week.\n\n' +
      'You can fill the form directly or upload the Excel template. Please submit by end of day Monday. The compiled report goes to the CMO on Tuesday at 10 AM.',
  },
  'reports.weekly_monday': {
    label: 'Monday reminder',
    vars: ['user_name','week_label'],
    subject: 'Reminder: weekly report pending for the week of {{week_label}}',
    body:
      'Hi {{user_name}},\n\n' +
      'We have not received your weekly update for the week of **{{week_label}}** yet.\n\n' +
      'The compiled report goes to the CMO tomorrow at 10 AM, so please submit it today.',
  },
  'reports.weekly_compiled': {
    label: 'Compiled report to the CMO',
    vars: ['user_name','week_label','submitted_count','total_count','html_missing_block'],
    subject: 'Weekly marketing report ready: week of {{week_label}}',
    body:
      'Hi {{user_name}},\n\n' +
      'The weekly marketing report for the week of **{{week_label}}** has been compiled. **{{submitted_count}} of {{total_count}}** team updates were received.\n\n' +
      '{{html_missing_block}}\n\n' +
      'You can open it under Reports, then CMO Reports.',
  },
};

const RPT_VAR_HELP = {
  user_name: 'Recipient name',
  week_label: 'Week dates',
  submitted_count: 'Updates received',
  total_count: 'Team size',
  html_missing_block: 'List of people yet to submit',
};

let _rptMail = { schedule: {}, templates: {}, tab: 'sched' };

// Blank line = new paragraph, **bold**. Everything typed is HTML-escaped first.
function rptMailTextToHtml(text) {
  const e = s => String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  return String(text || '').replace(/\r/g,'').trim().split(/\n{2,}/).map(par => {
    par = par.trim();
    if (!par) return '';
    if (/^\{\{\s*html_\w+\s*\}\}$/.test(par)) return par;      // a block the system fills in
    return '<p>' + e(par).replace(/\*\*(.+?)\*\*/g,'<strong>$1</strong>').replace(/\n/g,'<br>') + '</p>';
  }).join('');
}

function rptMailSampleWeek() {
  const d = new Date(); const day = d.getDay();
  d.setDate(d.getDate() + (day === 0 ? -6 : 1 - day));
  const end = new Date(d); end.setDate(end.getDate() + 6);
  const f = x => x.toLocaleDateString('en-GB', { day:'2-digit', month:'short', year:'numeric' });
  return f(d) + ' to ' + f(end);
}

function rptMailSample(forHtml) {
  const first = String(SESSION?.full_name || SESSION?.email || 'there').split(/[ @]/)[0];
  return {
    user_name: first, week_label: rptMailSampleWeek(), submitted_count: 3, total_count: 4,
    html_missing_block: forHtml ? '<p>Not yet received from: <strong>Sample Name</strong>.</p>' : 'Not yet received from: Sample Name.',
  };
}

function rptMailRender(str, vars, asHtml) {
  return String(str || '').replace(/\{\{\s*(\w+)\s*\}\}/g, (_, k) => {
    const v = vars[k];
    if (v === undefined || v === null) return '';
    if (!asHtml) return String(v);
    return k.startsWith('html_') ? String(v) : rptEsc(v);
  });
}

async function rptEmailSettings() {
  if (!(SESSION?.role === 'admin' || SESSION?.role === 'cmo')) return;
  let sched, tpls;
  try {
    [sched, tpls] = await Promise.all([ sbFetch('mail_schedule?select=*'), sbFetch('email_templates?select=*') ]);
  } catch (e) {
    toast('Email settings are not set up yet. Run oneview_mail_admin.sql in Supabase first. (' + e.message + ')', 'error');
    return;
  }
  _rptMail = { schedule: {}, templates: {}, tab: 'sched' };
  (sched || []).forEach(r => { _rptMail.schedule[r.job_key] = r; });
  (tpls || []).forEach(r => { _rptMail.templates[r.template_key] = r; });

  const old = document.getElementById('rptMailOverlay'); if (old) old.remove();
  const overlay = document.createElement('div');
  overlay.id = 'rptMailOverlay';
  overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.55);z-index:99999;display:flex;align-items:center;justify-content:center;padding:20px';
  overlay.innerHTML = `
    <div style="background:var(--surface);border-radius:12px;max-width:780px;width:100%;max-height:92vh;display:flex;flex-direction:column;box-shadow:0 8px 40px rgba(0,0,0,0.25)">
      <div style="padding:16px 20px;border-bottom:1px solid var(--border);display:flex;align-items:center;justify-content:space-between">
        <div>
          <div style="font-size:15px;font-weight:700">Weekly report emails</div>
          <div style="font-size:12px;color:var(--muted)">Sent from oneview@qnulabs.com. Nobody can reply to these.</div>
        </div>
        <button onclick="document.getElementById('rptMailOverlay').remove()" style="background:none;border:none;font-size:20px;cursor:pointer;color:var(--muted)">✕</button>
      </div>
      <div style="display:flex;gap:6px;padding:12px 20px 0">
        <button id="rptTabSched" class="btn btn-primary btn-sm" onclick="rptMailTab('sched')">Schedule and recipients</button>
        <button id="rptTabMsg" class="btn btn-secondary btn-sm" onclick="rptMailTab('msg')">Message text</button>
      </div>
      <div id="rptMailBody" style="padding:16px 20px 20px;overflow-y:auto"></div>
    </div>`;
  document.body.appendChild(overlay);
  rptMailTab('sched');
}

function rptMailTab(tab) {
  _rptMail.tab = tab;
  const a = document.getElementById('rptTabSched'), b = document.getElementById('rptTabMsg');
  if (a) a.className = 'btn btn-sm ' + (tab === 'sched' ? 'btn-primary' : 'btn-secondary');
  if (b) b.className = 'btn btn-sm ' + (tab === 'msg' ? 'btn-primary' : 'btn-secondary');
  const body = document.getElementById('rptMailBody'); if (!body) return;
  if (tab === 'sched') { body.innerHTML = rptMailSchedHtml(); }
  else { body.innerHTML = rptMailMsgHtml(); rptMailLoadTpl(RPT_MAIL_JOBS[0].tpl); }
}

function rptMailSchedHtml() {
  const rows = RPT_MAIL_JOBS.map(j => {
    const s = _rptMail.schedule[j.job] || { day_of_week: 1, send_time: '10:00', enabled: true, extra_recipients: [] };
    const dayOpts = RPT_DAY_NAMES.map((n, i) => `<option value="${i + 1}"${Number(s.day_of_week) === i + 1 ? ' selected' : ''}>${n}</option>`).join('');
    return `
      <div style="border:1px solid var(--border);border-radius:10px;padding:14px;margin-bottom:12px">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:4px">
          <div style="font-size:14px;font-weight:700">${j.title}</div>
          <label style="display:flex;align-items:center;gap:6px;font-size:12px;font-weight:600;cursor:pointer">
            <input type="checkbox" id="ms_en_${j.job}"${s.enabled ? ' checked' : ''}/> On
          </label>
        </div>
        <div style="font-size:12px;color:var(--muted);margin-bottom:10px">Goes to ${j.who}, ${j.weekNote}.</div>
        <div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:10px">
          <div>
            <div style="font-size:11px;font-weight:600;margin-bottom:4px">Day</div>
            <select id="ms_day_${j.job}" class="field-input" style="min-width:140px">${dayOpts}</select>
          </div>
          <div>
            <div style="font-size:11px;font-weight:600;margin-bottom:4px">Time (IST)</div>
            <input type="time" id="ms_time_${j.job}" class="field-input" value="${rptEsc(String(s.send_time || '10:00').slice(0, 5))}"/>
          </div>
        </div>
        <div style="font-size:11px;font-weight:600;margin-bottom:4px">Also send to (extra email addresses, separated by commas)</div>
        <input type="text" id="ms_extra_${j.job}" class="field-input" style="width:100%"
          placeholder="e.g. head.marketing@qnulabs.com, ceo@qnulabs.com"
          value="${rptEsc((s.extra_recipients || []).join(', '))}"/>
        <div style="display:flex;justify-content:flex-end;margin-top:10px">
          <button class="btn btn-secondary btn-sm" onclick="rptMailSendNow('${j.job}')">Send now…</button>
        </div>
      </div>`;
  }).join('');
  return `
    ${rows}
    <div style="font-size:12px;color:var(--muted);line-height:1.6;margin-bottom:14px">
      Emails go out within 15 minutes of the time you pick. Only @qnulabs.com addresses are allowed.
      Team members who receive the Friday and Monday emails are managed under <a href="#" onclick="event.preventDefault();rptManageTeam()" style="color:var(--accent);font-weight:600">Manage Team</a>.
      The compiled report goes to everyone with the CMO role.
    </div>
    <div style="display:flex;justify-content:flex-end"><button class="btn btn-primary" onclick="rptMailSaveSchedule()">Save schedule</button></div>`;
}

async function rptMailSaveSchedule() {
  const rows = [];
  for (const j of RPT_MAIL_JOBS) {
    const time = document.getElementById('ms_time_' + j.job).value;
    if (!/^\d{2}:\d{2}$/.test(time)) { toast('Pick a valid time for the ' + j.title + '.', 'error'); return; }
    const extras = document.getElementById('ms_extra_' + j.job).value.split(/[,;\s]+/).map(s => s.trim().toLowerCase()).filter(Boolean);
    const bad = extras.filter(e => !/^[^@\s]+@qnulabs\.com$/.test(e));
    if (bad.length) { toast('Only @qnulabs.com addresses can receive One View emails: ' + bad.join(', '), 'error'); return; }
    rows.push({
      job: j.job,
      patch: {
        day_of_week: Number(document.getElementById('ms_day_' + j.job).value),
        send_time: time,
        enabled: document.getElementById('ms_en_' + j.job).checked,
        extra_recipients: Array.from(new Set(extras)),
        last_run_date: null,   // a changed time can fire again today; the send log stops anyone getting a duplicate
        updated_by: SESSION.email,
        updated_at: new Date().toISOString(),
      },
    });
  }
  try {
    for (const r of rows) {
      const upd = await sbFetch('mail_schedule?job_key=eq.' + encodeURIComponent(r.job), { method: 'PATCH', body: JSON.stringify(r.patch) });
      if (!upd || !upd.length) await sbFetch('mail_schedule', { method: 'POST', body: JSON.stringify(Object.assign({ job_key: r.job }, r.patch)) });
      _rptMail.schedule[r.job] = Object.assign({}, _rptMail.schedule[r.job], r.patch);
    }
    toast('Schedule saved.');
    logActivity('updated', 'Weekly report email schedule changed');
  } catch (e) { toast('Save failed: ' + e.message, 'error'); }
}

function rptMailMsgHtml() {
  const opts = RPT_MAIL_JOBS.map(j => `<option value="${j.tpl}">${j.title}</option>`).join('');
  return `
    <div style="display:flex;gap:10px;align-items:flex-end;flex-wrap:wrap;margin-bottom:12px">
      <div>
        <div style="font-size:11px;font-weight:600;margin-bottom:4px">Email</div>
        <select id="mm_tpl" class="field-input" style="min-width:240px" onchange="rptMailLoadTpl(this.value)">${opts}</select>
      </div>
    </div>
    <div style="font-size:11px;font-weight:600;margin-bottom:4px">Subject</div>
    <input type="text" id="mm_subject" class="field-input" style="width:100%;margin-bottom:12px" oninput="rptMailPreview()"/>
    <div style="font-size:11px;font-weight:600;margin-bottom:4px">Message</div>
    <div style="font-size:11px;color:var(--muted);margin-bottom:6px">Leave a blank line between paragraphs. Put **two stars** around words to make them bold. Click a name below to insert it where your cursor is.</div>
    <div id="mm_vars" style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px"></div>
    <textarea id="mm_body" class="field-textarea" rows="11" style="width:100%" oninput="rptMailPreview()"></textarea>
    <div style="font-size:11px;font-weight:600;margin:14px 0 6px">Preview (sample names and dates)</div>
    <div style="background:#F4F4F4;border-radius:8px;padding:14px">
      <div style="background:#fff;border:1px solid #E8E8E8;border-radius:6px;max-width:560px;margin:0 auto">
        <div style="background:#E8E8E8;padding:10px 16px;font-size:11px;font-weight:700;letter-spacing:.08em;color:#4D5057;border-radius:6px 6px 0 0">ONE VIEW · REPORTS</div>
        <div style="padding:6px 16px 4px;font-size:12px;color:#6E7178" id="mm_prev_subject"></div>
        <div id="mm_preview" style="padding:8px 16px 4px;font-size:14px;line-height:1.65;color:#1A1C20"></div>
        <div style="padding:8px 16px 18px"><span style="display:inline-block;background:#FF4801;color:#fff;font-weight:700;font-size:13px;padding:9px 16px;border-radius:6px">Open One View</span></div>
        <div style="height:4px;background:#FF4801;border-radius:0 0 6px 6px"></div>
      </div>
    </div>
    <div style="display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;margin-top:14px">
      <button class="btn btn-secondary btn-sm" onclick="rptMailResetTpl()">Reset to original</button>
      <button class="btn btn-secondary btn-sm" onclick="rptMailSendTest()">Send test to me</button>
      <button class="btn btn-primary" onclick="rptMailSaveTpl()">Save message</button>
    </div>`;
}

function rptMailLoadTpl(key) {
  const def = RPT_MAIL_DEFAULTS[key]; if (!def) return;
  const sel = document.getElementById('mm_tpl'); if (sel) sel.value = key;
  const saved = _rptMail.templates[key];
  let bodyText = def.body;
  if (saved) {
    if (saved.body_text) bodyText = saved.body_text;
    else { const t = document.createElement('div'); t.innerHTML = String(saved.body_html || '').replace(/<\/p>/g, '\n\n').replace(/<br\s*\/?>/g, '\n'); bodyText = t.textContent.trim(); }
  }
  document.getElementById('mm_subject').value = saved && saved.subject ? saved.subject : def.subject;
  document.getElementById('mm_body').value = bodyText;
  document.getElementById('mm_vars').innerHTML = def.vars.map(v =>
    `<button type="button" class="btn btn-secondary btn-xs" onclick="rptMailInsert('${v}')" title="${rptEsc(RPT_VAR_HELP[v] || v)}">${rptEsc(RPT_VAR_HELP[v] || v)}</button>`).join('');
  rptMailPreview();
}

function rptMailInsert(name) {
  const ta = document.getElementById('mm_body'); if (!ta) return;
  const tag = '{{' + name + '}}';
  const s = ta.selectionStart ?? ta.value.length, e = ta.selectionEnd ?? ta.value.length;
  ta.value = ta.value.slice(0, s) + tag + ta.value.slice(e);
  ta.focus(); ta.selectionStart = ta.selectionEnd = s + tag.length;
  rptMailPreview();
}

function rptMailPreview() {
  const subj = document.getElementById('mm_subject'), body = document.getElementById('mm_body');
  if (!subj || !body) return;
  document.getElementById('mm_prev_subject').textContent = 'Subject: ' + rptMailRender(subj.value, rptMailSample(false), false);
  document.getElementById('mm_preview').innerHTML = rptMailRender(rptMailTextToHtml(body.value), rptMailSample(true), true);
}

async function rptMailSaveTpl(silent) {
  const key = document.getElementById('mm_tpl').value;
  const subject = document.getElementById('mm_subject').value.trim();
  const body = document.getElementById('mm_body').value.trim();
  if (!subject || !body) { toast('The subject and message cannot be empty.', 'error'); return false; }
  const allowed = new Set(RPT_MAIL_DEFAULTS[key].vars);
  const used = Array.from((subject + ' ' + body).matchAll(/\{\{\s*(\w+)\s*\}\}/g)).map(m => m[1]);
  const unknown = Array.from(new Set(used.filter(v => !allowed.has(v))));
  if (unknown.length) { toast('Unknown placeholder {{' + unknown.join('}}, {{') + '}}. Use the buttons above the message box.', 'error'); return false; }
  const row = {
    template_key: key, subject, body_text: body, body_html: rptMailTextToHtml(body),
    updated_by: SESSION.email, updated_at: new Date().toISOString(),
  };
  try {
    const upd = await sbFetch('email_templates?template_key=eq.' + encodeURIComponent(key), { method: 'PATCH', body: JSON.stringify(row) });
    if (!upd || !upd.length) await sbFetch('email_templates', { method: 'POST', body: JSON.stringify(row) });
    _rptMail.templates[key] = row;
    if (!silent) toast('Message saved. The next email will use it.');
    logActivity('updated', 'Weekly report email text changed: ' + key);
    return true;
  } catch (e) { toast('Save failed: ' + e.message, 'error'); return false; }
}

async function rptMailResetTpl() {
  const key = document.getElementById('mm_tpl').value;
  if (!(await cConfirm('Go back to the original wording for this email?<br><span style="font-size:12px;color:var(--muted)">Your edited version will be discarded.</span>', 'Reset', '#DC2626'))) return;
  try {
    await sbFetch('email_templates?template_key=eq.' + encodeURIComponent(key), { method: 'DELETE' });
    delete _rptMail.templates[key];
    rptMailLoadTpl(key);
    toast('Original wording restored.');
  } catch (e) { toast('Reset failed: ' + e.message, 'error'); }
}

async function rptMailSendTest() {
  if (!(await rptMailSaveTpl(true))) return;
  const key = document.getElementById('mm_tpl').value;
  const parts = key.split('.');
  try {
    const token = await getToken();
    const r = await fetch(SUPA_URL + '/functions/v1/send-oneview-mail', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: SUPA_KEY, Authorization: 'Bearer ' + token },
      body: JSON.stringify({ module: parts[0], event: parts[1], to: SESSION.email, data: rptMailSample(false) }),
    });
    const d = await r.json().catch(() => ({}));
    const res = d.results && d.results[0];
    if (res && res.status === 'sent') toast('Test email sent to ' + SESSION.email + '.');
    else toast('Test failed: ' + ((res && res.error) || d.error || ('HTTP ' + r.status)), 'error');
  } catch (e) { toast('Test failed: ' + e.message, 'error'); }
}


/* ═══════════════════════════════════════════════════
   ADD TASKS FROM THE PROJECT TRACKER
   Lists the signed-in user's tracker tasks so they can be pulled into the weekly update.
═══════════════════════════════════════════════════ */
const WK_TRACKER_STATUS = { todo:'to-do', inprogress:'in-progress', review:'in-progress', done:'done', blocked:'blocked' };
const WK_TRACKER_LABEL  = { todo:'To Do', inprogress:'In Progress', review:'Review', done:'Done', blocked:'Blocked' };
let _wkTrackerItems = [];

async function wkOpenTrackerPicker() {
  const weekStart = _rptWeek || getReportingWeek();
  const norm = n => (typeof normaliseName === 'function' ? normaliseName(n || '') : String(n || '')).toLowerCase().trim();
  const myName = norm(SESSION?.full_name);
  // "Aditya" on a task should match "Aditya P Vastrad" on the profile, and the other way round
  const sameName = (x, y) => {
    const a = norm(x), b = norm(y);
    if (!a || !b) return false;
    if (a === b) return true;
    const ta = a.split(/\s+/), tb = b.split(/\s+/);
    return ta[0] === tb[0] && (ta.length === 1 || tb.length === 1);
  };
  let tasks, projects;
  try {
    [tasks, projects] = await Promise.all([ sbFetch('project_tasks?select=*'), sbFetch('projects?select=*') ]);
  } catch (e) { toast('Could not load the Project Tracker: ' + e.message, 'error'); return; }

  const start = new Date(weekStart + 'T00:00:00');
  const end = new Date(start); end.setDate(end.getDate() + 7);
  const items = [], meta = {};
  const clip = (t, n) => { t = String(t || '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1) + '…' : t; };

  (projects || []).forEach(pr => {
    const owner = (pr.owner_id && pr.owner_id === SESSION?.user_id) || sameName(pr.owner_name, myName);
    const pt = pr.title || 'Untitled project';
    const rel = (tasks || []).filter(t => String(t.project_id) === String(pr.id)).map(t => {
      const mine = (t.assignee_id && t.assignee_id === SESSION?.user_id) || sameName(t.assignee_name, myName);
      return { t, mine };
    }).filter(x => {
      // Primary owner sees every task in the project; everyone else only their own
      if (!owner && !x.mine) return false;
      if (x.t.status !== 'done') return true;                       // still open
      const done = x.t.completed_at ? new Date(x.t.completed_at) : null;
      return !!done && done >= start && done < end;                 // finished in the selected week
    });
    if (!owner && !rel.length) return;

    meta[pt] = { type: pr.type, priority: pr.priority, due: pr.due_date, desc: pr.description, owner: pr.owner_name, isOwner: owner, status: pr.status };

    // Owned project with no tasks yet: offer the project itself, with its details
    if (owner && !rel.length && pr.status !== 'done') {
      items.push({ kind: 'project', project: pt, title: pt, status: pr.status || 'inprogress', due: pr.due_date || '',
        role: 'Primary owner', desc: pr.description || '' });
    }
    rel.forEach(({ t, mine }) => items.push({
      kind: 'task', project: pt, title: t.title || '(untitled)', status: t.status || 'todo', due: t.due_date || '',
      priority: t.priority || '', assignee: t.assignee_name || '', desc: t.description || '',
      role: owner && mine ? 'Primary owner · assignee' : (owner ? 'Primary owner' : 'Assignee'),
    }));
  });
  _wkTrackerItems = items;

  const old = document.getElementById('wkTrkOverlay'); if (old) old.remove();
  const overlay = document.createElement('div');
  overlay.id = 'wkTrkOverlay';
  overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.55);z-index:99999;display:flex;align-items:center;justify-content:center;padding:20px';

  let body;
  if (!_wkTrackerItems.length) {
    body = `<div style="padding:24px 4px;font-size:13px;color:var(--muted)">Nothing was found for <strong>${rptEsc(SESSION?.full_name || SESSION?.email || 'you')}</strong> in the Project Tracker. Projects are matched by the Primary Owner name and tasks by the Assignee name.</div>`;
  } else {
    const groups = {};
    _wkTrackerItems.forEach((it, i) => { (groups[it.project] = groups[it.project] || []).push([it, i]); });
    body = Object.keys(groups).map(proj => {
      const m = meta[proj] || {};
      const bits = [m.type, m.priority ? m.priority + ' priority' : '', m.due ? 'due ' + formatDate(m.due) : '', m.owner ? 'owner: ' + m.owner : ''].filter(Boolean);
      return `
      <div style="margin-bottom:16px">
        <div style="font-size:13px;font-weight:700;color:var(--accent)">${rptEsc(proj)}</div>
        <div style="font-size:11px;color:var(--muted);margin:2px 0 ${m.desc ? '2px' : '8px'}">${rptEsc(bits.join(' · '))}</div>
        ${m.desc ? `<div style="font-size:12px;color:var(--muted);margin-bottom:8px">${rptEsc(clip(m.desc, 180))}</div>` : ''}
        ${groups[proj].map(([it, i]) => `
          <label style="display:flex;align-items:flex-start;gap:10px;padding:8px 10px;border:1px solid var(--border);border-radius:8px;margin-bottom:6px;cursor:pointer">
            <input type="checkbox" class="wk-trk-chk" data-i="${i}" ${it.status === 'done' || it.status === 'inprogress' || it.status === 'review' ? 'checked' : ''} style="margin-top:3px"/>
            <span style="flex:1;font-size:13px">
              ${it.kind === 'project' ? `<strong>${rptEsc(it.title)}</strong><span style="display:block;font-size:12px;color:var(--muted)">No tasks added to this project yet</span>` : rptEsc(it.title)}
              ${it.kind === 'task' && it.desc ? `<span style="display:block;font-size:11px;color:var(--muted)">${rptEsc(clip(it.desc, 140))}</span>` : ''}
              <span style="display:block;font-size:11px;color:var(--muted)">${rptEsc(it.role)}${it.kind === 'task' && it.assignee ? ' · assigned to ' + rptEsc(it.assignee) : ''}${it.priority ? ' · ' + rptEsc(it.priority) : ''}</span>
            </span>
            <span style="font-size:11px;font-weight:600;color:var(--muted);white-space:nowrap">${WK_TRACKER_LABEL[it.status] || rptEsc(it.status)}${it.due ? ' · due ' + rptEsc(formatDate(it.due)) : ''}</span>
          </label>`).join('')}
      </div>`;
    }).join('');
  }

  overlay.innerHTML = `
    <div style="background:var(--surface);border-radius:12px;max-width:680px;width:100%;max-height:88vh;display:flex;flex-direction:column;box-shadow:0 8px 40px rgba(0,0,0,0.25)">
      <div style="padding:16px 20px;border-bottom:1px solid var(--border);display:flex;align-items:center;justify-content:space-between">
        <div>
          <div style="font-size:15px;font-weight:700">Add from Project Tracker</div>
          <div style="font-size:12px;color:var(--muted)">Every task in projects you own, plus tasks assigned to you elsewhere. Open tasks, or ones finished in ${rptEsc(rptWeekShort(weekStart))}. Tick the ones to add.</div>
        </div>
        <button onclick="document.getElementById('wkTrkOverlay').remove()" style="background:none;border:none;font-size:20px;cursor:pointer;color:var(--muted)">✕</button>
      </div>
      <div style="padding:16px 20px;overflow-y:auto">${body}</div>
      <div style="padding:12px 20px;border-top:1px solid var(--border);display:flex;justify-content:flex-end;gap:8px">
        <button class="btn btn-secondary" onclick="document.getElementById('wkTrkOverlay').remove()">Cancel</button>
        ${_wkTrackerItems.length ? '<button class="btn btn-primary" onclick="wkAddTrackerTasks()">Add selected</button>' : ''}
      </div>
    </div>`;
  document.body.appendChild(overlay);
}

function wkAddTrackerTasks() {
  const wrap = document.getElementById('wkTasksWrap');
  if (!wrap) return;
  const picked = Array.from(document.querySelectorAll('.wk-trk-chk:checked')).map(c => _wkTrackerItems[Number(c.dataset.i)]).filter(Boolean);
  if (!picked.length) { toast('Tick at least one task.', 'error'); return; }

  // Drop empty starter rows, and skip tasks that are already in the form
  Array.from(wrap.querySelectorAll('.wk-task-row')).forEach(r => {
    if (!(r.querySelector('.wk-work')?.value || '').trim()) r.remove();
  });
  const existing = Array.from(wrap.querySelectorAll('.wk-work')).map(e => e.value.toLowerCase());
  let added = 0;

  picked.forEach(it => {
    const text = it.kind === 'project'
      ? it.title + (it.desc ? ' – ' + String(it.desc).replace(/\s+/g, ' ').trim().slice(0, 200) : '')
      : it.project + ': ' + it.title;
    if (existing.some(v => v.includes(it.title.toLowerCase()))) return;
    const ids = Array.from(wrap.querySelectorAll('.wk-task-row')).map(r => Number(String(r.id).replace('wkTask_', '')));
    const idx = ids.length ? Math.max.apply(null, ids) + 1 : 0;
    const div = document.createElement('div');
    div.innerHTML = rptTaskRowHTML(idx);
    const node = div.firstElementChild;
    wrap.appendChild(node);
    node.querySelector('.wk-work').value = text;
    node.querySelector('.wk-status').value = WK_TRACKER_STATUS[it.status] || 'in-progress';
    added++;
  });

  if (!wrap.querySelector('.wk-task-row')) wrap.innerHTML = rptTaskRowHTML(0);
  document.getElementById('wkTrkOverlay')?.remove();
  toast(added ? added + ' task' + (added > 1 ? 's' : '') + ' added. Choose a KPI for each, then submit.' : 'Those tasks are already in your update.');
}


/* ═══════════════════════════════════════════════════
   SEND NOW (admin / CMO): send one of the weekly emails on demand
═══════════════════════════════════════════════════ */
async function rptMailCron(payload) {
  const token = await getToken();
  const r = await fetch(SUPA_URL + '/functions/v1/weekly-reports-cron', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: SUPA_KEY, Authorization: 'Bearer ' + token },
    body: JSON.stringify(payload),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || ('HTTP ' + r.status));
  return d;
}

async function rptMailSendNow(job) {
  const j = RPT_MAIL_JOBS.find(x => x.job === job); if (!j) return;
  let pre;
  try { pre = await rptMailCron({ action: job, dry_run: true }); }
  catch (e) { toast('Could not prepare this email: ' + e.message, 'error'); return; }

  const who = pre.would_email || [];
  const old = document.getElementById('rptSendNowOverlay'); if (old) old.remove();
  const overlay = document.createElement('div');
  overlay.id = 'rptSendNowOverlay';
  overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.55);z-index:100000;display:flex;align-items:center;justify-content:center;padding:20px';
  overlay.innerHTML = `
    <div style="background:var(--surface);border-radius:12px;max-width:520px;width:100%;max-height:88vh;display:flex;flex-direction:column;box-shadow:0 8px 40px rgba(0,0,0,0.25)">
      <div style="padding:16px 20px;border-bottom:1px solid var(--border)">
        <div style="font-size:15px;font-weight:700">Send now: ${rptEsc(j.title)}</div>
        <div style="font-size:12px;color:var(--muted)">For the week of ${rptEsc(rptWeekShort(pre.week))}. Uses the message text saved under Message text.</div>
      </div>
      <div style="padding:16px 20px;overflow-y:auto">
        ${who.length ? `
          <div style="font-size:12px;font-weight:700;margin-bottom:6px">Will be emailed (${who.length})</div>
          <div style="font-size:12px;color:var(--muted);line-height:1.7;margin-bottom:12px;word-break:break-all">${who.map(rptEsc).join('<br>')}</div>`
        : `<div style="font-size:13px;color:var(--muted);margin-bottom:12px">Nobody to email right now${job === 'monday_remind' ? ' (everyone has already submitted)' : ''}.</div>`}
        ${job === 'tuesday_compile' ? '<div style="font-size:12px;color:var(--muted);margin-bottom:12px">This also publishes the week to CMO Reports.</div>' : ''}
        <label style="display:flex;align-items:center;gap:8px;font-size:13px;margin-bottom:8px;cursor:pointer">
          <input type="radio" name="sn_target" value="all" checked/> Send to everyone listed
        </label>
        <label style="display:flex;align-items:center;gap:8px;font-size:13px;margin-bottom:12px;cursor:pointer">
          <input type="radio" name="sn_target" value="me"/> Send a copy to me only (${rptEsc(SESSION?.email || '')})
        </label>
        <label style="display:flex;align-items:flex-start;gap:8px;font-size:12px;color:var(--muted);cursor:pointer">
          <input type="checkbox" id="sn_resend" style="margin-top:2px"/>
          <span>Send again even to people who already received it this week. Leave this off to skip them.</span>
        </label>
      </div>
      <div style="padding:12px 20px;border-top:1px solid var(--border);display:flex;justify-content:flex-end;gap:8px">
        <button class="btn btn-secondary" onclick="document.getElementById('rptSendNowOverlay').remove()">Cancel</button>
        <button class="btn btn-primary" id="snGo" ${who.length ? '' : 'disabled'} onclick="rptMailSendNowGo('${job}')">Send now</button>
      </div>
    </div>`;
  document.body.appendChild(overlay);
}

async function rptMailSendNowGo(job) {
  const btn = document.getElementById('snGo');
  const toMe = (document.querySelector('input[name="sn_target"]:checked') || {}).value === 'me';
  const resend = !!document.getElementById('sn_resend')?.checked;
  if (btn) { btn.disabled = true; btn.textContent = 'Sending...'; }
  try {
    const d = await rptMailCron({ action: job, resend, test_to: toMe ? SESSION.email : undefined });
    const list = d.results || d.emails || [];
    const n = st => list.filter(r => r.status === st).length;
    const sent = n('sent'), skipped = n('skipped_duplicate'), failed = n('failed') + n('rejected');
    document.getElementById('rptSendNowOverlay')?.remove();
    toast(`Sent ${sent}` + (skipped ? `, ${skipped} skipped (already received it)` : '') + (failed ? `, ${failed} failed` : '') + '.', failed ? 'error' : undefined);
    logActivity('sent', 'Weekly report email sent on demand: ' + job + (toMe ? ' (to self)' : ''));
  } catch (e) {
    if (btn) { btn.disabled = false; btn.textContent = 'Send now'; }
    toast('Send failed: ' + e.message, 'error');
  }
}

/* ═══════════════════════════════════════════════════
   CEO MONTHLY REPORT — slide generators (HTML view + PowerPoint)
   Pure functions: they only read the data object `d`.
═══════════════════════════════════════════════════ */
const CEO_LOGO = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAXQAAABsCAYAAAB6kUkRAAAWfmNhQlgAABZ+anVtYgAAAB5qdW1kYzJwYQARABCAAACqADibcQNjMnBhAAAAFlhqdW1iAAAAR2p1bWRjMm1hABEAEIAAAKoAOJtxA3VybjpjMnBhOjlmYmViNWE1LWY0NDQtNDRmNy04MmJlLTY1MWJhYTcyYjc5NwAAAAOTanVtYgAAAClqdW1kYzJhcwARABCAAACqADibcQNjMnBhLmFzc2VydGlvbnMAAAAAuGp1bWIAAABEanVtZGNib3IAEQAQgAAAqgA4m3ETYzJwYS5pbmdyZWRpZW50LnYzAAAAABhjMnNoRIJ8Ig5JlWKzvMcJEVsCnQAAAGxjYm9yo2lkYzpmb3JtYXRpaW1hZ2UvcG5namluc3RhbmNlSUR4LHhtcDppaWQ6ODBmYjM1MWUtODc1OC00NTdhLTk0YTMtOTVhODhmOTc5Y2M1bHJlbGF0aW9uc2hpcGhwYXJlbnRPZgAAAeJqdW1iAAAAQWp1bWRjYm9yABEAEIAAAKoAOJtxE2MycGEuYWN0aW9ucy52MgAAAAAYYzJzaMC6AIT3tstVuaciUptwYYoAAAGZY2JvcqJnYWN0aW9uc4KiZmFjdGlvbmtjMnBhLm9wZW5lZGpwYXJhbWV0ZXJzoWtpbmdyZWRpZW50c4GiY3VybHgtc2VsZiNqdW1iZj1jMnBhLmFzc2VydGlvbnMvYzJwYS5pbmdyZWRpZW50LnYzZGhhc2hYIBdgXyij32du2Gc2zQwigFAnUI8zy0t5qb3Q/FlEyULKpGZhY3Rpb254HWNvbS5hbnRocm9waWMuY2xhdWRlLnByb3ZpZGVkanBhcmFtZXRlcnOheB9jb20uYW50aHJvcGljLm9yaWdpbi1jb25maWRlbmNlZ3Vua25vd25rZGVzY3JpcHRpb254ZkNsYXVkZSBwcm92aWRlZCB0aGlzIGZpbGUgYXQgdGhlIHJlcXVlc3Qgb2YgYSB1c2VyIGFuZCBtYXkgaGF2ZSBjcmVhdGVkIG9yIG1vZGlmaWVkIHRoZSBmaWxlIGNvbnRlbnRzLm1zb2Z0d2FyZUFnZW50oWRuYW1lZkNsYXVkZXJhbGxBY3Rpb25zSW5jbHVkZWT1AAAAyGp1bWIAAABAanVtZGNib3IAEQAQgAAAqgA4m3ETYzJwYS5oYXNoLmRhdGEAAAAAGGMyc2jIxFeU7brRZvR9zJZpMTdpAAAAgGNib3KlY2FsZ2ZzaGEyNTZjcGFkTQAAAAAAAAAAAAAAAABkaGFzaFggkWW3eSbK999D9GAJsmArDBtzvOHrjfPXNBbfO7+hJLhkbmFtZW5qdW1iZiBtYW5pZmVzdGpleGNsdXNpb25zgaJlc3RhcnQYIWZsZW5ndGgZFooAAAI+anVtYgAAACdqdW1kYzJjbAARABCAAACqADibcQNjMnBhLmNsYWltLnYyAAAAAg9jYm9ypWNhbGdmc2hhMjU2aXNpZ25hdHVyZXhNc2VsZiNqdW1iZj0vYzJwYS91cm46YzJwYTo5ZmJlYjVhNS1mNDQ0LTQ0ZjctODJiZS02NTFiYWE3MmI3OTcvYzJwYS5zaWduYXR1cmVqaW5zdGFuY2VJRHgseG1wOmlpZDo2OTg1MTk0Yy01ZDFjLTQ4Y2QtYTJiYS1lZDY3NTdmMzU1MTlyY3JlYXRlZF9hc3NlcnRpb25zg6JjdXJseC1zZWxmI2p1bWJmPWMycGEuYXNzZXJ0aW9ucy9jMnBhLmluZ3JlZGllbnQudjNkaGFzaFggF2BfKKPfZ27YZzbNDCKAUCdQjzPLS3mpvdD8WUTJQsqiY3VybHgqc2VsZiNqdW1iZj1jMnBhLmFzc2VydGlvbnMvYzJwYS5hY3Rpb25zLnYyZGhhc2hYINGtGQ3hRH8aUdqWhXJiXiLIX8qBhPEVcYWqbM1I6eSbomN1cmx4KXNlbGYjanVtYmY9YzJwYS5hc3NlcnRpb25zL2MycGEuaGFzaC5kYXRhZGhhc2hYIFopYWolEwhv5xh0r3f3mUV9wWaNRE8peX0Rtnxnh8Y0dGNsYWltX2dlbmVyYXRvcl9pbmZvo2RuYW1lb0FudGhyb3BpYyBGaWxlc2d2ZXJzaW9uZTEuMC4wa3NwZWNWZXJzaW9uZTIuNC4wAAAQOGp1bWIAAAAoanVtZGMyY3MAEQAQgAAAqgA4m3EDYzJwYS5zaWduYXR1cmUAAAAQCGNib3LShFkCEqIBJhghWQIKMIICBjCCAY2gAwIBAgIUQOWgCu7COdC+uIP6BkIFPWdVEwAwCgYIKoZIzj0EAwMwSTEXMBUGA1UEChMOQW50aHJvcGljLCBQQkMxLjAsBgNVBAMTJUFudGhyb3BpYyBDb250ZW50IENyZWRlbnRpYWxzIFJvb3QgQ0EwHhcNMjYwODA3MTg0MzU2WhcNMjgwODA2MTk0MzU2WjBEMRcwFQYDVQQKEw5BbnRocm9waWMsIFBCQzEpMCcGA1UEAxMgQW50aHJvcGljIENsYXVkZSBDb250ZW50IFNpZ25pbmcwWTATBgcqhkjOPQIBBggqhkjOPQMBBwNCAASYegpry1AYBRTVNL1CpTlbROnY3dey+UrsF9C3phYrATN3ZHf93Mo8RQN0KOUuOn19P4oWNFWe5n2/She9N7eTo1gwVjAOBgNVHQ8BAf8EBAMCB4AwFQYDVR0lBA4wDAYKKwYBBAGD6F4CATAMBgNVHRMBAf8EAjAAMB8GA1UdIwQYMBaAFM5R4gSBTmRbI/jjxM+aPpzB11zCMAoGCCqGSM49BAMDA2cAMGQCMDFzHRSeAXrSy1WOzkbhPZ6Km2wGTmZ/2gK18k8BQGXyqz88Rdrz6CTX9flAnYNVxgIwcF9c3fVhqmJKpi+UhasNUMko69cyX6STPfta3Q8EjyzDjzoyrol46FP6VFHhvUcJoWNwYWRZDZ4AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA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';

function ceoEsc(s) {
  return String(s == null ? '' : s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}
// **word** turns orange
function ceoMarkHtml(s) {
  return ceoEsc(s).replace(/\*\*(.+?)\*\*/g, '<span class="o">$1</span>');
}
// For PowerPoint: split into runs, **word** orange
function ceoMarkRuns(s, base) {
  const out = [], re = /\*\*(.+?)\*\*/g; let last = 0, m;
  s = String(s == null ? '' : s);
  while ((m = re.exec(s))) {
    if (m.index > last) out.push({ text: s.slice(last, m.index), options: Object.assign({}, base) });
    out.push({ text: m[1], options: Object.assign({}, base, { color: 'FF4801' }) });
    last = m.index + m[0].length;
  }
  if (last < s.length) out.push({ text: s.slice(last), options: Object.assign({}, base) });
  return out.length ? out : [{ text: '', options: Object.assign({}, base) }];
}
function ceoLines(s) {
  return String(s == null ? '' : s).split(/\r?\n/).map(x => x.replace(/^\s*[•\-–*]\s*/, '').trim()).filter(Boolean);
}
function ceoG(o, path, def) {
  let v = o;
  for (const k of String(path).split('.')) { if (v == null) return def === undefined ? '' : def; v = v[k]; }
  return v == null || v === '' ? (def === undefined ? '' : def) : v;
}
function ceoPrepare(d) {
  d = d || {};
  const leads = Object.assign({}, (d.events || {}).leads);
  const num = x => { const n = parseInt(String(x == null ? '' : x).replace(/[^\d-]/g, ''), 10); return Number.isFinite(n) ? n : null; };
  // Unclassified defaults to whatever is left after hot, warm and cold
  if (!String(leads.unclassified || '').trim() && num(leads.curr_value) !== null) {
    const rest = num(leads.curr_value) - (num(leads.hot) || 0) - (num(leads.warm) || 0) - (num(leads.cold) || 0);
    leads.unclassified = String(Math.max(rest, 0));
  }
  return { d, leads };
}

/* ── HTML slides (view in a new tab, Print / Save as PDF) ─────────── */
function ceoSlidesHTML(d) {
  const P = ceoPrepare(d); d = P.d;
  const month = ceoG(d, 'month_label', 'Month Year');
  const L = P.leads;
  const bullets = s => '<ul>' + ceoLines(s).map(x => `<li>${ceoEsc(x)}</li>`).join('') + '</ul>';
  const stat = (v, l, sub, solid) => `<div class="card stat ${solid ? 'solid' : ''}"><div class="v">${ceoEsc(v)}</div><div class="l">${ceoEsc(l)}</div>${sub ? `<div class="sub">${ceoEsc(sub)}</div>` : ''}</div>`;
  const shell = (n, title, body) => `
  <section class="s">
    <div class="hd"><img src="${CEO_LOGO}" alt="QNu"/><div class="t">${ceoEsc(title)}</div></div>
    ${body}
    <div class="ft">Strictly Private &amp; Confidential &nbsp;·&nbsp; qnulabs.com</div><div class="pg">${n}</div>
  </section>`;

  const s = d.summary || {}, ev = d.events || {}, dg = d.digital || {}, ct = d.content || {}, nx = d.next || {};
  const sst = s.stats || [], seg = s.segments || [], cst = ct.stats || [];

  const slide1 = `
  <section class="s dark cover">
    <div class="wm"><span>Q</span><span class="o">→</span><span>NU</span></div>
    <div class="ct">${ceoEsc(ceoG(d, 'cover.title', 'Monthly Marketing Report'))}</div>
    <div class="cm">${ceoEsc(month)}</div>
    <div class="chips">${[0,1,2].map(i => `<div>${ceoEsc(ceoG(d, 'cover.tags.' + i, ['Quantum First','Nation First','Future Ready'][i]))}</div>`).join('')}</div>
    <div class="cu">qnulabs.com</div>
  </section>`;

  const slide2 = shell(2, 'Summary', `
    <div class="body">
      <div class="hl">${ceoMarkHtml(s.headline)}</div>
      <div class="row4">${[0,1,2,3].map(i => stat((sst[i]||{}).value, (sst[i]||{}).label, (sst[i]||{}).sub, i === 0)).join('')}</div>
      <div class="card sw"><div class="k">SO, WHAT</div><div class="tx">${ceoEsc(s.sowhat)}</div></div>
      <div class="row3 seg">${[0,1,2].map(i => `<div class="card"><div class="k">${ceoEsc((seg[i]||{}).name)}</div><div class="b">${ceoEsc((seg[i]||{}).sub)}</div></div>`).join('')}</div>
    </div>`);

  const items = (ev.items || []).filter(x => x && (x.name || x.meta || x.tag));
  const slide3 = shell(3, 'Events & leads', `
    <div class="body ev">
      <div class="card evl"><div class="k">${ceoEsc(month.split(' ')[0].toUpperCase())} EVENTS</div>
        ${items.map(x => `<div class="evi"><div><div class="n">${ceoEsc(x.name)}</div><div class="m">${ceoEsc(x.meta)}</div></div><div class="tg">${ceoEsc(x.tag)}</div></div>`).join('')}
      </div>
      <div class="evr">
        ${stat(L.prev_value, L.prev_label)}${stat(L.curr_value, L.curr_label, '', true)}
        ${stat(L.hot, 'Hot')}${stat(L.warm, 'Warm')}
        ${stat(L.cold, 'Cold / spam')}${stat(L.unclassified, 'Unclassified')}
        <div class="card note">${ceoEsc(L.note)}</div>
      </div>
    </div>`);

  const slide4 = shell(4, 'Digital & AI search', `
    <div class="body">
      <div class="hl">${ceoMarkHtml(dg.headline)}</div>
      <div class="row2">
        <div class="card big"><div class="k">${ceoEsc(ceoG(dg, 'left_title', 'DIGITAL MARKETING AND PARTNERS'))}</div>
          <div class="bs"><span class="o bv">${ceoEsc(dg.left_value)}</span><span class="bl">${ceoEsc(dg.left_label)}</span></div>${bullets(dg.left_bullets)}</div>
        <div class="card big solid"><div class="k">${ceoEsc(ceoG(dg, 'right_title', 'AEO / SEO / GEO'))}</div>
          <div class="bs"><span class="bv">${ceoEsc(dg.right_value)}</span><span class="bl">${ceoEsc(dg.right_label)}</span></div>${bullets(dg.right_bullets)}</div>
      </div>
    </div>`);

  const cols = ct.cols || [];
  const slide5 = shell(5, 'Content & product', `
    <div class="body">
      <div class="hl">${ceoMarkHtml(ct.headline)}</div>
      <div class="row4 sm">${[0,1,2,3].map(i => stat((cst[i]||{}).value, (cst[i]||{}).label, '', i === 0)).join('')}</div>
      <div class="row3 cols">${[0,1,2].map(i => `<div class="card"><div class="k">${ceoEsc(ceoG(cols[i] || {}, 'title', ['CEO POSITIONING','PRODUCT & DESIGN','AUTOMATION & STRATEGY'][i]))}</div>${bullets((cols[i]||{}).bullets)}</div>`).join('')}</div>
    </div>`);

  const ncols = nx.cols || [];
  const slide6 = shell(6, 'Next steps', `
    <div class="body">
      <div class="hl">${ceoMarkHtml(nx.headline)}</div>
      <div class="card solid ask"><div class="k">KEY ASK</div><div class="tx">${ceoEsc(nx.key_ask)}</div></div>
      <div class="row3 cols">${[0,1,2].map(i => `<div class="card"><div class="k">${ceoEsc(ceoG(ncols[i] || {}, 'title', ['EVENTS','MARKETING','PRODUCT & AUTOMATION'][i]))}</div>${bullets((ncols[i]||{}).bullets)}</div>`).join('')}</div>
    </div>`);

  const slide7 = `<section class="s dark thanks"><div class="ty">${ceoEsc(ceoG(d, 'closing', 'Thank you'))}</div></section>`;

  return `<!DOCTYPE html><html><head><meta charset="UTF-8"/><title>${ceoEsc(ceoG(d, 'cover.title', 'Monthly Marketing Report'))} · ${ceoEsc(month)}</title>
<style>
@page{size:1280px 720px;margin:0}
*{box-sizing:border-box}
body{margin:0;background:#5a5c61;font-family:Inter,"Segoe UI",Arial,sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.bar{position:sticky;top:0;z-index:5;background:#1A1C20;color:#fff;padding:10px 20px;display:flex;gap:12px;align-items:center;font-size:13px}
.bar button{background:#FF4801;color:#fff;border:0;border-radius:6px;padding:8px 16px;font-weight:700;cursor:pointer}
.s{width:1280px;height:720px;position:relative;overflow:hidden;margin:24px auto;background:#F4F4F4;color:#1A1C20;page-break-after:always;break-after:page}
.o{color:#FF4801}
.hd{position:absolute;left:0;right:0;top:0;height:112px;background:#E8E8E8}
.hd img{position:absolute;left:48px;top:28px;height:56px}
.hd .t{position:absolute;right:48px;top:34px;font-size:34px;font-weight:700}
.ft{position:absolute;left:48px;bottom:22px;font-size:13px;color:#6E7178}
.pg{position:absolute;right:48px;bottom:22px;font-size:13px;color:#6E7178}
.body{position:absolute;left:48px;right:48px;top:128px;bottom:56px;display:flex;flex-direction:column;gap:14px}
.hl{text-align:center;font-size:34px;font-weight:800;line-height:1.15;padding:6px 0 4px}
.card{border:2px solid #FF4801;background:rgba(255,72,1,.09);border-radius:4px;padding:14px 18px;min-width:0}
.card.solid{background:#FF4801;color:#fff}
.k{font-size:12px;letter-spacing:.04em;color:#FF4801;text-transform:uppercase;margin-bottom:8px}
.solid .k{color:#fff}
.row4,.row3,.row2{display:grid;gap:16px}
.row4{grid-template-columns:repeat(4,1fr)}.row3{grid-template-columns:repeat(3,1fr)}.row2{grid-template-columns:1fr 1fr;flex:1}
.stat .v{font-size:40px;font-weight:800;color:#FF4801;line-height:1.1}
.stat .l{font-size:17px;font-weight:700;margin-top:6px}
.stat .sub{font-size:13px;color:#6E7178;margin-top:6px}
.solid.stat .v,.solid.stat .l{color:#fff}.solid.stat .sub{color:#fff;opacity:.9}
.sm .stat .l{font-weight:500;font-size:16px}
.sw .tx{font-size:19px;line-height:1.5;font-weight:500}
.seg .b{font-size:20px;font-weight:700}
.seg .k{margin-bottom:6px}
.ev{flex-direction:row;gap:16px;top:128px}
.evl{flex:1.9;padding:16px 20px;display:flex;flex-direction:column}
.evi{display:flex;justify-content:space-between;align-items:center;gap:16px;flex:1;border-top:0}
.evi .n{font-size:20px;font-weight:800}.evi .m{font-size:14px;color:#6E7178;margin-top:3px;line-height:1.35}
.evi .tg{font-size:20px;font-weight:800;color:#FF4801;white-space:nowrap}
.evr{flex:1;display:grid;grid-template-columns:1fr 1fr;grid-auto-rows:1fr;gap:12px}
.evr .stat .v{font-size:38px}.evr .stat .l{font-size:14px;font-weight:500;color:#6E7178;margin-top:4px}.evr .solid.stat .l{color:#fff}
.evr .note{grid-column:1/3;font-weight:700;font-size:15px;line-height:1.35}
.big{padding:20px 24px}.big .bs{display:flex;align-items:center;gap:22px;margin:6px 0 16px}
.bv{font-size:48px;font-weight:800;line-height:1}.bl{font-size:17px;font-weight:700}
.big ul{font-size:17px;line-height:1.45}
ul{margin:0;padding-left:20px}li{margin:0 0 8px}
.cols{flex:1}.cols .card{padding:16px 20px}.cols ul{font-size:16px;line-height:1.4}
.ask{padding:16px 22px}.ask .tx{font-size:20px;font-weight:800;line-height:1.35}
.dark{background:#0A0A0A;color:#fff}
.cover .wm{position:absolute;top:92px;left:0;right:0;text-align:center;font-size:64px;font-weight:800;letter-spacing:.04em}
.cover .ct{position:absolute;top:238px;left:0;right:0;text-align:center;font-size:66px;font-weight:500}
.cover .cm{position:absolute;top:340px;left:0;right:0;text-align:center;font-size:42px;color:#FF4801}
.cover .chips{position:absolute;top:430px;left:0;right:0;display:flex;justify-content:center;gap:14px}
.cover .chips div{width:220px;padding:12px 0;text-align:center;border:1px solid #333;background:#141414;font-size:17px}
.cover .cu{position:absolute;bottom:34px;left:0;right:0;text-align:center;font-size:14px;color:#aaa}
.thanks .ty{position:absolute;top:290px;left:0;right:0;text-align:center;font-size:56px}
@media print{.bar{display:none}.s{margin:0}body{background:#fff}}
</style></head><body>
<div class="bar"><button onclick="window.print()">Print / Save as PDF</button><span>Choose "Save as PDF", landscape, margins none, background graphics on.</span></div>
${slide1}${slide2}${slide3}${slide4}${slide5}${slide6}${slide7}
</body></html>`;
}

/* ── PowerPoint (.pptx) via PptxGenJS ───────────────────────────── */
function ceoBuildPptx(pres, d) {
  const P = ceoPrepare(d); d = P.d;
  const L = P.leads, month = ceoG(d, 'month_label', 'Month Year');
  const px = v => v * 0.010417;                      // 1280px design grid → inches
  const OR = 'FF4801', INK = '1A1C20', MUTED = '6E7178', FONT = 'Arial';
  pres.layout = 'LAYOUT_WIDE';                        // 13.333 x 7.5 in
  pres.title = ceoG(d, 'cover.title', 'Monthly Marketing Report') + ' · ' + month;

  const rect = (sl, x, y, w, h, solid) => sl.addShape(pres.ShapeType.rect, {
    x: px(x), y: px(y), w: px(w), h: px(h),
    fill: solid ? { color: OR } : { color: OR, transparency: 91 }, line: { color: OR, width: 1.5 },
  });
  const text = (sl, t, x, y, w, h, o) => sl.addText(t, Object.assign({
    x: px(x), y: px(y), w: px(w), h: px(h), fontFace: FONT, color: INK, fontSize: 14, valign: 'top', margin: 0, fit: 'shrink',
  }, o || {}));
  const bulletRuns = (s, size, color) => ceoLines(s).map(l => ({ text: l, options: { bullet: { indent: 14 }, breakLine: true, fontSize: size, color: color || INK, paraSpaceAfter: 6 } }));
  const shell = (n, title) => {
    const sl = pres.addSlide(); sl.background = { color: 'F4F4F4' };
    sl.addShape(pres.ShapeType.rect, { x: 0, y: 0, w: 13.333, h: px(112), fill: { color: 'E8E8E8' }, line: { color: 'E8E8E8', width: 0 } });
    sl.addImage({ data: CEO_LOGO, x: px(48), y: px(28), w: px(56 * 372 / 108), h: px(56) });
    text(sl, title, 640, 30, 592, 52, { fontSize: 26, bold: true, align: 'right', fit: 'none' });
    text(sl, 'Strictly Private & Confidential  ·  qnulabs.com', 48, 676, 600, 22, { fontSize: 9, color: MUTED, fit: 'none' });
    text(sl, String(n), 1180, 676, 52, 22, { fontSize: 9, color: MUTED, align: 'right', fit: 'none' });
    return sl;
  };
  const headline = (sl, t) => text(sl, ceoMarkRuns(t, { bold: true, fontSize: 26, color: INK, fontFace: FONT }), 48, 136, 1184, 56, { align: 'center', valign: 'middle', fontSize: 26, bold: true });
  const stat = (sl, x, y, w, h, v, l, sub, solid, small) => {
    rect(sl, x, y, w, h, solid);
    text(sl, String(v || ''), x + 16, y + 12, w - 32, 50, { fontSize: 30, bold: true, color: solid ? 'FFFFFF' : OR });
    text(sl, String(l || ''), x + 16, y + 66, w - 32, h - 76, { fontSize: small ? 12 : 13, bold: !small, color: solid ? 'FFFFFF' : INK });
    if (sub) text(sl, String(sub), x + 16, y + h - 40, w - 32, 32, { fontSize: 10, color: solid ? 'FFFFFF' : MUTED });
  };
  const card = (sl, x, y, w, h, label, bulletsStr, solid, size) => {
    rect(sl, x, y, w, h, solid);
    text(sl, String(label).toUpperCase(), x + 16, y + 10, w - 32, 20, { fontSize: 9, color: solid ? 'FFFFFF' : OR });
    text(sl, bulletRuns(bulletsStr, size || 12, solid ? 'FFFFFF' : INK), x + 16, y + 36, w - 32, h - 46, {});
  };

  // 1 · cover
  let sl = pres.addSlide(); sl.background = { color: '0A0A0A' };
  text(sl, [{ text: 'Q', options: { color: 'FFFFFF' } }, { text: '→', options: { color: OR } }, { text: 'NU', options: { color: 'FFFFFF' } }], 0, 86, 1280, 80, { fontSize: 44, bold: true, align: 'center', fit: 'none' });
  text(sl, ceoG(d, 'cover.title', 'Monthly Marketing Report'), 0, 236, 1280, 80, { fontSize: 44, color: 'FFFFFF', align: 'center', fit: 'none' });
  text(sl, month, 0, 336, 1280, 60, { fontSize: 30, color: OR, align: 'center', fit: 'none' });
  [0, 1, 2].forEach(i => {
    const x = 330 + i * 234;
    sl.addShape(pres.ShapeType.rect, { x: px(x), y: px(430), w: px(220), h: px(46), fill: { color: '141414' }, line: { color: '333333', width: 1 } });
    text(sl, ceoG(d, 'cover.tags.' + i, ['Quantum First', 'Nation First', 'Future Ready'][i]), x, 430, 220, 46, { fontSize: 12, color: 'FFFFFF', align: 'center', valign: 'middle', fit: 'none' });
  });
  text(sl, 'qnulabs.com', 0, 670, 1280, 24, { fontSize: 10, color: 'AAAAAA', align: 'center', fit: 'none' });

  // 2 · summary
  const s = d.summary || {}, st = s.stats || [], seg = s.segments || [];
  sl = shell(2, 'Summary'); headline(sl, s.headline);
  [0, 1, 2, 3].forEach(i => stat(sl, 48 + i * 299, 226, 284, 184, (st[i] || {}).value, (st[i] || {}).label, (st[i] || {}).sub, i === 0));
  rect(sl, 48, 426, 1184, 132, false);
  text(sl, 'SO, WHAT', 64, 436, 300, 18, { fontSize: 9, color: OR });
  text(sl, s.sowhat || '', 64, 460, 1152, 90, { fontSize: 14, bold: true });
  [0, 1, 2].forEach(i => {
    rect(sl, 48 + i * 400, 574, 384, 100, false);
    text(sl, String((seg[i] || {}).name || '').toUpperCase(), 64 + i * 400, 584, 352, 18, { fontSize: 9, color: OR });
    text(sl, (seg[i] || {}).sub || '', 64 + i * 400, 612, 352, 52, { fontSize: 15, bold: true });
  });

  // 3 · events & leads
  const ev = d.events || {}, items = (ev.items || []).filter(x => x && (x.name || x.meta || x.tag));
  sl = shell(3, 'Events & leads');
  rect(sl, 48, 150, 760, 520, false);
  text(sl, month.split(' ')[0].toUpperCase() + ' EVENTS', 66, 162, 400, 18, { fontSize: 9, color: OR });
  const eh = items.length ? Math.min(118, (520 - 56) / items.length) : 100;
  items.forEach((x, i) => {
    const y = 190 + i * eh;
    text(sl, x.name || '', 66, y, 520, 26, { fontSize: 15, bold: true, fit: 'none' });
    text(sl, x.meta || '', 66, y + 28, 520, eh - 36, { fontSize: 11, color: MUTED });
    text(sl, x.tag || '', 600, y, 190, 40, { fontSize: 15, bold: true, color: OR, align: 'right', fit: 'shrink' });
  });
  const cells = [[L.prev_value, L.prev_label], [L.curr_value, L.curr_label], [L.hot, 'Hot'], [L.warm, 'Warm'], [L.cold, 'Cold / spam'], [L.unclassified, 'Unclassified']];
  cells.forEach((c, i) => {
    const x = 824 + (i % 2) * 211, y = 150 + Math.floor(i / 2) * 124;
    stat(sl, x, y, 197, 112, c[0], c[1], '', i === 1, true);
  });
  rect(sl, 824, 526, 408, 144, false);
  text(sl, L.note || '', 840, 540, 376, 118, { fontSize: 13, bold: true });

  // 4 · digital
  const dg = d.digital || {};
  sl = shell(4, 'Digital & AI search'); headline(sl, dg.headline);
  rect(sl, 48, 214, 584, 460, false);
  text(sl, ceoG(dg, 'left_title', 'DIGITAL MARKETING AND PARTNERS').toUpperCase(), 66, 226, 540, 18, { fontSize: 9, color: OR });
  text(sl, dg.left_value || '', 66, 252, 170, 60, { fontSize: 36, bold: true, color: OR, fit: 'none' });
  text(sl, dg.left_label || '', 240, 262, 376, 44, { fontSize: 13, bold: true });
  text(sl, bulletRuns(dg.left_bullets, 13), 66, 330, 548, 330, {});
  rect(sl, 648, 214, 584, 460, true);
  text(sl, ceoG(dg, 'right_title', 'AEO / SEO / GEO').toUpperCase(), 666, 226, 540, 18, { fontSize: 9, color: 'FFFFFF' });
  text(sl, dg.right_value || '', 666, 252, 170, 60, { fontSize: 36, bold: true, color: 'FFFFFF', fit: 'none' });
  text(sl, dg.right_label || '', 840, 262, 376, 44, { fontSize: 13, bold: true, color: 'FFFFFF' });
  text(sl, bulletRuns(dg.right_bullets, 13, 'FFFFFF'), 666, 330, 548, 330, {});

  // 5 · content & product
  const ct = d.content || {}, cs = ct.stats || [], cc = ct.cols || [];
  sl = shell(5, 'Content & product'); headline(sl, ct.headline);
  [0, 1, 2, 3].forEach(i => stat(sl, 48 + i * 299, 214, 284, 128, (cs[i] || {}).value, (cs[i] || {}).label, '', i === 0, true));
  [0, 1, 2].forEach(i => card(sl, 48 + i * 400, 362, 384, 312, ceoG(cc[i] || {}, 'title', ['CEO POSITIONING', 'PRODUCT & DESIGN', 'AUTOMATION & STRATEGY'][i]), (cc[i] || {}).bullets, false, 12));

  // 6 · next steps
  const nx = d.next || {}, nc = nx.cols || [];
  sl = shell(6, 'Next steps'); headline(sl, nx.headline);
  rect(sl, 48, 214, 1184, 116, true);
  text(sl, 'KEY ASK', 66, 224, 300, 18, { fontSize: 9, color: 'FFFFFF' });
  text(sl, nx.key_ask || '', 66, 250, 1148, 70, { fontSize: 15, bold: true, color: 'FFFFFF' });
  [0, 1, 2].forEach(i => card(sl, 48 + i * 400, 350, 384, 324, ceoG(nc[i] || {}, 'title', ['EVENTS', 'MARKETING', 'PRODUCT & AUTOMATION'][i]), (nc[i] || {}).bullets, false, 13));

  // 7 · thank you
  sl = pres.addSlide(); sl.background = { color: '0A0A0A' };
  text(sl, ceoG(d, 'closing', 'Thank you'), 0, 280, 1280, 80, { fontSize: 40, color: 'FFFFFF', align: 'center', fit: 'none' });
  return pres;
}

/* ═══════════════════════════════════════════════════
   CEO MONTHLY REPORT — builder form
   reports_library: kind='monthly', form_data jsonb
═══════════════════════════════════════════════════ */
const CEO_MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
let _ceoEditId = null;
let _ceoEvents = [];

const CEO_EXAMPLE = {
  cover: { title: 'Monthly Marketing Report', tags: ['Quantum First', 'Nation First', 'Future Ready'] },
  summary: {
    headline: '**₹39 Cr International pipeline** built',
    stats: [
      { value: '₹39 Cr', label: 'International pipeline', sub: 'Cannes ₹35 Cr + Luxembourg ₹4 Cr' },
      { value: '9', label: 'Hot enterprise accounts', sub: 'From events this month' },
      { value: '96,813', label: 'LinkedIn impressions', sub: '▲ 26.8% QoQ' },
      { value: '80', label: 'Leads generated', sub: 'Event & digital combined' }],
    sowhat: '',
    segments: [{ name: 'BFSI', sub: 'International banks' }, { name: 'ACADEMY', sub: 'UAE, Maharashtra' }, { name: 'TELECOM', sub: 'India GTM approved' }]
  },
  events: {
    items: [{ name: '', meta: '', tag: '₹35 Cr' }, { name: '', meta: '', tag: '₹4 Cr' }, { name: '', meta: '', tag: 'Brand + PR' }, { name: '', meta: '', tag: 'SEA entry' }],
    leads: { prev_value: '345', prev_label: 'October leads (CISO6 Mumbai: 239)', curr_value: '80', curr_label: 'November leads', hot: '15', warm: '4', cold: '2', unclassified: '59', note: '' }
  },
  digital: { headline: '**Engagement** and AI visibility up', left_title: 'DIGITAL MARKETING AND PARTNERS', left_value: '22', left_label: 'companies clicked through to Contact Us', left_bullets: '', right_title: 'AEO / SEO / GEO', right_value: '+17%', right_label: 'AI impressions, 24K → 28K', right_bullets: '' },
  content: {
    headline: '**Content and product** delivered on time',
    stats: [{ value: '96,813', label: 'LinkedIn impressions (+26.8%)' }, { value: '+194.8%', label: 'Reactions, zero paid' }, { value: '+355.6%', label: 'Comments' }, { value: '12 pages', label: 'Enterprise website pages live' }],
    cols: [{ title: 'CEO POSITIONING', bullets: '' }, { title: 'PRODUCT & DESIGN', bullets: '' }, { title: 'AUTOMATION & STRATEGY', bullets: '' }]
  },
  next: { headline: '', key_ask: '', cols: [{ title: 'EVENTS', bullets: '' }, { title: 'MARKETING', bullets: '' }, { title: 'PRODUCT & AUTOMATION', bullets: '' }] },
  closing: 'Thank you'
};

function ceoSet(o, path, val) {
  const k = path.split('.');
  for (let i = 0; i < k.length - 1; i++) {
    const nxt = /^\d+$/.test(k[i + 1]);
    if (o[k[i]] == null) o[k[i]] = nxt ? [] : {};
    o = o[k[i]];
  }
  o[k[k.length - 1]] = val;
}

function ceoCollect() {
  const d = {};
  document.querySelectorAll('#ceoForm [data-ceo]').forEach(el => ceoSet(d, el.dataset.ceo, el.value));
  d.events = d.events || {};
  d.events.items = (d.events.items || []).filter(Boolean);
  const m = $('ceoMonth').value, y = $('ceoYear').value;
  d.month = m; d.year = y; d.month_label = m + ' ' + y;
  return d;
}

function ceoFill(d) {
  document.querySelectorAll('#ceoForm [data-ceo]').forEach(el => {
    let v = d; for (const k of el.dataset.ceo.split('.')) { if (v == null) break; v = v[k]; }
    if (v != null) el.value = v;
  });
}

function ceoIn(path, label, o) {
  o = o || {};
  const ph = o.ph ? ` placeholder="${rptEsc(o.ph)}"` : '';
  const f = o.area
    ? `<textarea class="input" rows="${o.rows || 4}" data-ceo="${path}"${ph} style="width:100%"></textarea>`
    : `<input class="input" data-ceo="${path}"${ph} style="width:100%"/>`;
  return `<label style="display:block;font-size:11px;font-weight:600;color:var(--muted);margin:0 0 4px">${label}${f}</label>`;
}
function ceoRow(cols, inner) { return `<div style="display:grid;grid-template-columns:repeat(${cols},1fr);gap:10px;margin-bottom:10px">${inner}</div>`; }
function ceoSec(n, title, hint, inner) {
  return `<div style="background:var(--surface);border:1px solid var(--border);border-radius:10px;padding:16px;margin-bottom:14px">
    <div style="font-weight:700;font-size:14px;margin-bottom:2px">${n} · ${title}</div>
    ${hint ? `<div style="font-size:11.5px;color:var(--muted);margin-bottom:12px">${hint}</div>` : '<div style="height:10px"></div>'}${inner}</div>`;
}
function ceoStat4(base, withSub) {
  return ceoRow(4, [0, 1, 2, 3].map(i => `<div>${ceoIn(`${base}.${i}.value`, 'Value ' + (i + 1))}${ceoIn(`${base}.${i}.label`, 'Label')}${withSub ? ceoIn(`${base}.${i}.sub`, 'Small text') : ''}</div>`).join(''));
}
function ceoCols3(base, def) {
  return ceoRow(3, [0, 1, 2].map(i => `<div>${ceoIn(`${base}.${i}.title`, 'Column title')}${ceoIn(`${base}.${i}.bullets`, 'Bullets (one per line)', { area: true, rows: 6 })}</div>`).join(''));
}

function ceoEventsHtml() {
  return _ceoEvents.map((e, i) => `
    <div style="display:grid;grid-template-columns:1.2fr 2fr 0.8fr auto;gap:8px;margin-bottom:8px;align-items:end">
      ${ceoIn(`events.items.${i}.name`, 'Event name')}${ceoIn(`events.items.${i}.meta`, 'Meta line (date, place, result)')}${ceoIn(`events.items.${i}.tag`, 'Right tag (₹35 Cr…)')}
      <button class="btn btn-secondary btn-xs" onclick="ceoRemoveEvent(${i})" title="Remove">✕</button>
    </div>`).join('');
}
function ceoRerenderEvents() {
  const box = $('ceoEventsBox'); if (!box) return;
  box.innerHTML = ceoEventsHtml();
  ceoFill({ events: { items: _ceoEvents } });
}
function ceoAddEvent(e) { _ceoEvents = (ceoCollect().events.items || []); _ceoEvents.push(e || { name: '', meta: '', tag: '' }); ceoRerenderEvents(); }
function ceoRemoveEvent(i) { _ceoEvents = (ceoCollect().events.items || []); _ceoEvents.splice(i, 1); ceoRerenderEvents(); }

function ceoOpenForm(id) {
  _ceoEditId = id || null;
  const now = new Date(), prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const c = $('pg-reports');
  c.innerHTML = `
    <div class="page-header">
      <div style="display:flex;align-items:center;gap:10px">
        <button onclick="loadReportType('ceo')" class="btn btn-secondary btn-sm">← Back</button>
        <div><div class="page-title">CEO Monthly Report</div><div class="page-sub">Fill the boxes · pull numbers from CRM · wrap a word in **stars** to make it orange</div></div>
      </div>
      <div class="page-actions">
        <button onclick="ceoLoadExample()" class="btn btn-secondary btn-sm">Load November example</button>
        <button onclick="ceoPreview()" class="btn btn-secondary btn-sm">Preview slides</button>
        <button onclick="ceoDownloadPptx()" class="btn btn-secondary btn-sm">PowerPoint</button>
        <button onclick="ceoSave()" class="btn btn-primary btn-sm">Save report</button>
      </div>
    </div>
    <div id="ceoForm" style="max-width:1100px">
      ${ceoSec('Setup', 'Month', 'Choose the month this report covers.', `
        <div style="display:flex;gap:10px;align-items:end;flex-wrap:wrap">
          <label style="font-size:11px;font-weight:600;color:var(--muted)">Month<br><select id="ceoMonth" class="input">${CEO_MONTHS.map((m, i) => `<option ${i === prev.getMonth() ? 'selected' : ''}>${m}</option>`).join('')}</select></label>
          <label style="font-size:11px;font-weight:600;color:var(--muted)">Year<br><select id="ceoYear" class="input">${[2026, 2027, 2028].map(y => `<option ${y === prev.getFullYear() ? 'selected' : ''}>${y}</option>`).join('')}</select></label>
          <button class="btn btn-primary btn-sm" onclick="ceoPullCrm()">⟳ Pull from CRM</button>
          <button class="btn btn-secondary btn-sm" onclick="ceoPullAnalytics()">⟳ Pull from Analytics</button>
        </div>
        <div id="ceoCrmBox" style="margin-top:12px"></div>
        <div id="ceoAnxBox" style="margin-top:12px"></div>`)}
      ${ceoSec('1', 'Cover', '', ceoRow(4, ceoIn('cover.title', 'Title') + [0, 1, 2].map(i => ceoIn('cover.tags.' + i, 'Tag ' + (i + 1))).join('')))}
      ${ceoSec('2', 'Summary', 'Headline, four stat cards (the first is highlighted), the “So what” and three segments.', `
        ${ceoIn('summary.headline', 'Headline (**orange part**)', { ph: '**₹39 Cr International pipeline** built' })}<div style="height:10px"></div>
        ${ceoStat4('summary.stats', true)}
        ${ceoIn('summary.sowhat', 'SO, WHAT', { area: true, rows: 3 })}<div style="height:10px"></div>
        ${ceoRow(3, [0, 1, 2].map(i => `<div>${ceoIn(`summary.segments.${i}.name`, 'Segment name')}${ceoIn(`summary.segments.${i}.sub`, 'Segment text')}</div>`).join(''))}`)}
      ${ceoSec('3', 'Events &amp; leads', 'Event list on the left, lead numbers on the right. Hot / Warm / Cold are typed for now. Unclassified fills itself if left empty.', `
        <div id="ceoEventsBox"></div>
        <button class="btn btn-secondary btn-xs" onclick="ceoAddEvent()">＋ Add event</button>
        <div style="height:14px"></div>
        ${ceoRow(4, ceoIn('events.leads.prev_value', 'Previous month total') + ceoIn('events.leads.prev_label', 'Previous month label') + ceoIn('events.leads.curr_value', 'This month total') + ceoIn('events.leads.curr_label', 'This month label'))}
        ${ceoRow(4, ceoIn('events.leads.hot', 'Hot') + ceoIn('events.leads.warm', 'Warm') + ceoIn('events.leads.cold', 'Cold / spam') + ceoIn('events.leads.unclassified', 'Unclassified (auto if empty)'))}
        ${ceoIn('events.leads.note', 'Footnote box', { area: true, rows: 3 })}`)}
      ${ceoSec('4', 'Digital &amp; AI search', '', `
        ${ceoIn('digital.headline', 'Headline (**orange part**)')}<div style="height:10px"></div>
        ${ceoRow(2, `<div>${ceoIn('digital.left_title', 'Left card title')}${ceoRow(2, ceoIn('digital.left_value', 'Big number') + ceoIn('digital.left_label', 'Big number label'))}${ceoIn('digital.left_bullets', 'Bullets (one per line)', { area: true, rows: 6 })}</div>
          <div>${ceoIn('digital.right_title', 'Right card title')}${ceoRow(2, ceoIn('digital.right_value', 'Big number') + ceoIn('digital.right_label', 'Big number label'))}${ceoIn('digital.right_bullets', 'Bullets (one per line)', { area: true, rows: 6 })}</div>`)}`)}
      ${ceoSec('5', 'Content &amp; product', '', `
        ${ceoIn('content.headline', 'Headline (**orange part**)')}<div style="height:10px"></div>
        ${ceoRow(4, [0, 1, 2, 3].map(i => `<div>${ceoIn(`content.stats.${i}.value`, 'Value ' + (i + 1))}${ceoIn(`content.stats.${i}.label`, 'Label')}</div>`).join(''))}
        ${ceoCols3('content.cols')}`)}
      ${ceoSec('6', 'Next steps', '', `
        ${ceoIn('next.headline', 'Headline (**orange part**)')}<div style="height:10px"></div>
        ${ceoIn('next.key_ask', 'KEY ASK', { area: true, rows: 3 })}<div style="height:10px"></div>
        ${ceoCols3('next.cols')}`)}
      ${ceoSec('7', 'Closing slide', '', ceoIn('closing', 'Text'))}
      <div style="display:flex;gap:8px;margin-bottom:40px">
        <button onclick="ceoPreview()" class="btn btn-secondary">Preview slides</button>
        <button onclick="ceoDownloadPptx()" class="btn btn-secondary">PowerPoint</button>
        <button onclick="ceoSave()" class="btn btn-primary">Save report</button>
      </div>
    </div>`;
  _ceoEvents = [{ name: '', meta: '', tag: '' }];
  ceoRerenderEvents();
  if (id) ceoLoadSaved(id);
  else { ceoFill({ cover: { title: 'Monthly Marketing Report', tags: CEO_EXAMPLE.cover.tags }, closing: 'Thank you' }); }
}

async function ceoLoadSaved(id) {
  try {
    const rows = await sbFetch(`reports_library?id=eq.${id}&select=*`);
    const d = rows && rows[0] && rows[0].form_data;
    if (!d) return;
    if (d.month) $('ceoMonth').value = d.month;
    if (d.year) $('ceoYear').value = d.year;
    _ceoEvents = (d.events && d.events.items) || [];
    ceoRerenderEvents(); ceoFill(d);
  } catch (e) { toast('Could not load report: ' + e.message, 'error'); }
}

function ceoLoadExample() {
  if (!confirm('Fill the form with the November example? Your current text will be replaced.')) return;
  _ceoEvents = CEO_EXAMPLE.events.items.map(x => Object.assign({}, x));
  ceoRerenderEvents(); ceoFill(CEO_EXAMPLE);
}

/* ── CRM pull ─────────────────────────────────────────────────── */
async function ceoZoho(action, page) {
  const token = await getToken();
  const r = await fetch(ZOHO_CRM_EDGE, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token, apikey: SUPA_KEY },
    body: JSON.stringify({ action, page, per_page: 200 })
  });
  const j = await r.json();
  if (!j.success) throw new Error(j.error || 'Zoho request failed');
  return j;
}
async function ceoZohoAll(action, key, stopBefore) {
  let all = [];
  for (let p = 1; p <= 20; p++) {
    const j = await ceoZoho(action, p), rows = j[key] || [];
    all = all.concat(rows);
    const last = rows[rows.length - 1];
    if (rows.length < 200 || !last || new Date(last.Created_Time) < stopBefore) break;
  }
  return all;
}

async function ceoPullCrm() {
  const box = $('ceoCrmBox');
  const mi = CEO_MONTHS.indexOf($('ceoMonth').value), y = parseInt($('ceoYear').value, 10);
  const start = new Date(y, mi, 1), end = new Date(y, mi + 1, 1), pstart = new Date(y, mi - 1, 1);
  const pm = CEO_MONTHS[(mi + 11) % 12];
  box.innerHTML = '<div class="loading-row"><span class="spinner"></span> Reading Zoho CRM and business cards…</div>';
  try {
    const [leads, deals, cards] = await Promise.all([
      ceoZohoAll('get_leads', 'leads', pstart),
      ceoZohoAll('get_deals', 'deals', start).catch(() => []),
      sbFetch(`business_cards?created_at=gte.${start.toISOString()}&created_at=lt.${end.toISOString()}&select=event_name,created_at`).catch(() => [])
    ]);
    const inR = (r, a, b) => { const t = new Date(r.Created_Time); return t >= a && t < b; };
    // Count only leads whose SP Source is empty (anything in SP Source is excluded)
    const noSp = r => { const v = r.SP_Source; return v == null || (typeof v === 'string' ? v.trim() === '' : (typeof v === 'object' ? !(v.name || v.value || v.id) : false)); };
    const cur = leads.filter(r => inR(r, start, end) && noSp(r)).length, prv = leads.filter(r => inR(r, pstart, start) && noSp(r)).length;
    const excl = leads.filter(r => inR(r, start, end) && !noSp(r)).length;
    const dl = deals.filter(r => inR(r, start, end));
    const cr = dl.reduce((s, r) => s + (parseFloat(r.Amount_In_Crores) || 0), 0);
    const ev = {}; (cards || []).forEach(c => { const n = (c.event_name || '').trim() || 'No event name'; ev[n] = (ev[n] || 0) + 1; });
    window._ceoCrm = { cur, prv, excl, pm, deals: dl.length, cr, ev, mname: CEO_MONTHS[mi] };
    const evRows = Object.entries(ev).sort((a, b) => b[1] - a[1]);
    box.innerHTML = `
      <div style="border:1px dashed var(--border);border-radius:8px;padding:12px;font-size:13px;line-height:1.9">
        <div><b>${cur}</b> leads created in ${CEO_MONTHS[mi]} · <b>${prv}</b> in ${pm} <span style="color:var(--muted)">(only leads with empty SP Source; ${excl} with an SP Source left out this month)</span>
          <button class="btn btn-secondary btn-xs" onclick="ceoUseLeads()">Use in Events &amp; leads</button></div>
        <div><b>${dl.length}</b> new deals worth <b>₹${cr.toFixed(2)} Cr</b> (all, no domestic/international split in CRM — type that split yourself)
          <button class="btn btn-secondary btn-xs" onclick="ceoUsePipeline()">Use as first stat card</button></div>
        <div>Events from scanned business cards: ${evRows.length ? evRows.map(([n, c]) => `${rptEsc(n)} <b>(${c})</b>`).join(' · ') : '<span style="color:var(--muted)">none this month</span>'}
          ${evRows.length ? '<button class="btn btn-secondary btn-xs" onclick="ceoUseEvents()">Add to event list</button>' : ''}</div>
      </div>`;
  } catch (e) { box.innerHTML = `<div style="color:#c0392b;font-size:13px">Could not read CRM: ${rptEsc(e.message)}</div>`; }
}
function ceoSetVal(path, v) { const el = document.querySelector(`#ceoForm [data-ceo="${path}"]`); if (el) el.value = v; }
function ceoUseLeads() {
  const c = window._ceoCrm; if (!c) return;
  ceoSetVal('events.leads.curr_value', c.cur); ceoSetVal('events.leads.curr_label', c.mname + ' leads');
  ceoSetVal('events.leads.prev_value', c.prv); ceoSetVal('events.leads.prev_label', c.pm + ' leads');
  ceoSetVal('summary.stats.3.value', c.cur); ceoSetVal('summary.stats.3.label', 'Leads generated');
  toast('Lead counts filled in', 'success');
}
function ceoUsePipeline() {
  const c = window._ceoCrm; if (!c) return;
  ceoSetVal('summary.stats.0.value', '₹' + c.cr.toFixed(0) + ' Cr'); ceoSetVal('summary.stats.0.label', 'Pipeline created');
  toast('Pipeline filled in. Edit it if you only want the international part.', 'success');
}
function ceoUseEvents() {
  const c = window._ceoCrm; if (!c) return;
  const cur = ceoCollect().events.items.filter(x => x.name || x.meta || x.tag);
  Object.entries(c.ev).forEach(([n, k]) => { if (!cur.some(x => x.name === n)) cur.push({ name: n, meta: k + ' leads captured', tag: '' }); });
  _ceoEvents = cur; ceoRerenderEvents();
}

/* ── Outputs ──────────────────────────────────────────────────── */
function ceoPreview() {
  const w = window.open('', '_blank');
  if (!w) { toast('Allow pop-ups to preview', 'error'); return; }
  w.document.write(ceoSlidesHTML(ceoCollect())); w.document.close();
}
async function ceoLoadPptxLib() {
  if (window.PptxGenJS) return;
  await new Promise((ok, no) => {
    const s = document.createElement('script');
    s.src = 'https://cdnjs.cloudflare.com/ajax/libs/PptxGenJS/3.12.0/pptxgen.bundle.js';
    s.onload = ok; s.onerror = () => no(new Error('Could not load the PowerPoint library'));
    document.head.appendChild(s);
  });
}
async function ceoPptxFor(d) {
  await ceoLoadPptxLib();
  const pres = new PptxGenJS();
  ceoBuildPptx(pres, d);
  return pres;
}
async function ceoDownloadPptx(id) {
  try {
    let d;
    if (id) { const r = await sbFetch(`reports_library?id=eq.${id}&select=form_data`); d = r && r[0] && r[0].form_data; if (!d) throw new Error('No saved data'); }
    else d = ceoCollect();
    toast('Building PowerPoint…', 'info');
    const pres = await ceoPptxFor(d);
    await pres.writeFile({ fileName: 'QNu Labs Marketing Report ' + d.month_label + '.pptx' });
  } catch (e) { toast('PowerPoint failed: ' + e.message, 'error'); }
}
async function ceoViewSaved(id) {
  try {
    const r = await sbFetch(`reports_library?id=eq.${id}&select=form_data`);
    const d = r && r[0] && r[0].form_data; if (!d) throw new Error('No saved data');
    const w = window.open('', '_blank'); w.document.write(ceoSlidesHTML(d)); w.document.close();
  } catch (e) { toast(e.message, 'error'); }
}
async function ceoSave() {
  const d = ceoCollect();
  const row = { type: 'ceo', kind: 'monthly', month: d.month, year: parseInt(d.year, 10), title: 'Monthly Marketing Report — ' + d.month_label, form_data: d, has_html: false };
  try {
    if (_ceoEditId) {
      await sbFetch(`reports_library?id=eq.${_ceoEditId}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' }, body: JSON.stringify(row) });
    } else {
      const ex = await sbFetch(`reports_library?type=eq.ceo&kind=eq.monthly&month=eq.${encodeURIComponent(d.month)}&year=eq.${row.year}&select=id`);
      if (ex && ex[0] && !confirm('A report for ' + d.month_label + ' already exists. Replace it?')) return;
      if (ex && ex[0]) { _ceoEditId = ex[0].id; await sbFetch(`reports_library?id=eq.${_ceoEditId}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' }, body: JSON.stringify(row) }); }
      else {
        row.created_by = SESSION?.email || '';
        await sbFetch('reports_library', { method: 'POST', headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' }, body: JSON.stringify(row) });
      }
    }
    toast('Report saved', 'success');
  } catch (e) { toast('Save failed: ' + e.message, 'error'); }
}

/* ═══════════════════════════════════════════════════
   DAILY QUANTUM SECURITY BRIEFS  (table: daily_briefs)
═══════════════════════════════════════════════════ */
let _dbList = [];

// small markdown: ## heading, - bullets, **bold**, [text](url), blank line = paragraph
function dbMd(src) {
  const inl = t => rptEsc(t)
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener" style="color:#FF4801">$1</a>');
  const out = []; let ul = false;
  String(src || '').split(/\r?\n/).forEach(l => {
    const li = l.match(/^\s*[-•*]\s+(.*)/), h = l.match(/^(#{1,3})\s+(.*)/);
    if (li) { if (!ul) { out.push('<ul style="margin:6px 0 10px 20px;padding:0">'); ul = true; } out.push('<li style="margin:3px 0">' + inl(li[1]) + '</li>'); return; }
    if (ul) { out.push('</ul>'); ul = false; }
    if (h) out.push(`<div style="font-weight:800;font-size:${h[1].length === 1 ? 20 : 16}px;margin:16px 0 6px">${inl(h[2])}</div>`);
    else if (l.trim()) out.push('<p style="margin:6px 0;line-height:1.6">' + inl(l) + '</p>');
  });
  if (ul) out.push('</ul>');
  return out.join('');
}
function dbFmt(d) { return new Date(d + 'T00:00:00').toLocaleDateString('en-IN', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' }); }
function dbCanEdit() { return ['admin', 'cmo'].includes((SESSION?.role || SESSION?.profile?.role || '').toLowerCase()); }

async function loadDailyBriefs() {
  const c = $('pg-reports'); if (!c) return;
  c.innerHTML = `
    <div class="page-header">
      <div style="display:flex;align-items:center;gap:10px">
        <button onclick="loadReports()" class="btn btn-secondary btn-sm">← Back</button>
        <div><div class="page-title">Daily Quantum Security Briefs</div><div class="page-sub">One brief per day · newest first</div></div>
      </div>
      <div class="page-actions">
        <input id="dbSearch" class="input" placeholder="Search briefs…" oninput="dbRender()" style="width:200px"/>
        ${dbCanEdit() ? `<button onclick="dbRecipients()" class="btn btn-secondary btn-sm">Recipients</button><button onclick="dbLogOpen()" class="btn btn-secondary btn-sm">Activity log</button><button onclick="dbSendNow()" class="btn btn-secondary btn-sm">Send now</button>` : ''}
        <button onclick="dbOpenForm()" class="btn btn-primary btn-sm">＋ Add brief</button>
      </div>
    </div>
    <div id="dbUnsubBox"></div>
    <div id="dbBody"><div class="loading-row"><span class="spinner"></span> Loading briefs…</div></div>`;
  dbuBanner();
  try {
    _dbList = await sbFetch('daily_briefs?order=brief_date.desc&select=*') || [];
    dbRender();
  } catch (e) {
    $('dbBody').innerHTML = `<div class="empty-state"><div class="empty-title">Could not load briefs</div><div class="empty-sub">${rptEsc(e.message)}<br>Run daily_briefs.sql in Supabase first.</div></div>`;
  }
}

function dbRender() {
  const q = (($('dbSearch') || {}).value || '').toLowerCase();
  const rows = _dbList.filter(r => !q || (r.title + ' ' + r.summary + ' ' + r.body).toLowerCase().includes(q));
  if (!rows.length) { $('dbBody').innerHTML = `<div class="empty-state"><div class="empty-title">${_dbList.length ? 'No briefs match' : 'No briefs yet'}</div><div class="empty-sub">${_dbList.length ? '' : 'Click “＋ Add brief” to create the first one.'}</div></div>`; return; }
  const by = {};
  rows.forEach(r => { const k = new Date(r.brief_date + 'T00:00:00').toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }); (by[k] = by[k] || []).push(r); });
  $('dbBody').innerHTML = Object.entries(by).map(([m, list]) => `
    <div class="rpt-year-label">${m}</div>
    <table class="table"><thead><tr><th style="width:150px">Date</th><th>Brief</th><th style="width:210px">Actions</th></tr></thead><tbody>
    ${list.map(r => `<tr>
      <td style="font-weight:700;white-space:nowrap">${dbFmt(r.brief_date)}</td>
      <td><div style="font-weight:600">${rptEsc(r.title || 'Daily Quantum Security Brief')}</div>${r.summary ? `<div style="font-size:12px;color:var(--muted);margin-top:2px">${rptEsc(r.summary)}</div>` : ''}</td>
      <td><div style="display:flex;gap:6px">
        <button class="btn btn-primary btn-xs" onclick="dbView('${r.id}')">View</button>
        ${dbCanEdit() ? `<button class="btn btn-secondary btn-xs" onclick="dbOpenForm('${r.id}')">Edit</button><button class="btn btn-secondary btn-xs" onclick="dbbDelete('${r.id}')">Delete</button>` : ''}
      </div></td></tr>`).join('')}
    </tbody></table>`).join('');
}

function dbView(id) {
  const r = _dbList.find(x => x.id === id); if (!r) return;
  const srcs = String(r.sources || '').split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  const ov = document.createElement('div');
  ov.id = 'dbViewOv';
  ov.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:99999;display:flex;align-items:flex-start;justify-content:center;padding:30px 16px;overflow:auto';
  ov.innerHTML = `<div style="background:var(--surface);border-radius:12px;max-width:820px;width:100%;box-shadow:0 8px 40px rgba(0,0,0,.25)">
    <div style="padding:16px 22px;border-bottom:1px solid var(--border);display:flex;justify-content:space-between;align-items:center;gap:10px">
      <div><div style="font-size:12px;color:#FF4801;font-weight:700">${dbFmt(r.brief_date)}</div><div style="font-size:18px;font-weight:800">${rptEsc(r.title || 'Daily Quantum Security Brief')}</div></div>
      <div style="display:flex;gap:6px"><button class="btn btn-secondary btn-xs" onclick="window.print()">Print</button><button class="btn btn-secondary btn-xs" onclick="document.getElementById('dbViewOv').remove()">✕</button></div>
    </div>
    <div style="padding:18px 22px">
      ${r.summary ? `<div style="background:rgba(255,72,1,.08);border-left:3px solid #FF4801;padding:10px 14px;border-radius:4px;margin-bottom:12px;font-weight:600">${rptEsc(r.summary)}</div>` : ''}
      ${dbMd(r.body)}
      ${srcs.length ? `<div style="margin-top:18px;font-size:12px;color:var(--muted)"><b>Sources</b><br>${srcs.map(s => /^https?:\/\//.test(s) ? `<a href="${rptEsc(s)}" target="_blank" rel="noopener" style="color:#FF4801">${rptEsc(s)}</a>` : rptEsc(s)).join('<br>')}</div>` : ''}
    </div></div>`;
  document.body.appendChild(ov);
}

function dbOpenForm(id) {
  const r = id ? _dbList.find(x => x.id === id) : null;
  const today = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
  const ov = document.createElement('div');
  ov.id = 'dbFormOv';
  ov.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:99999;display:flex;align-items:flex-start;justify-content:center;padding:30px 16px;overflow:auto';
  const lab = (t, inner) => `<label style="display:block;font-size:11px;font-weight:600;color:var(--muted);margin-bottom:10px">${t}${inner}</label>`;
  ov.innerHTML = `<div style="background:var(--surface);border-radius:12px;max-width:760px;width:100%;box-shadow:0 8px 40px rgba(0,0,0,.25)">
    <div style="padding:16px 22px;border-bottom:1px solid var(--border);font-weight:800;font-size:16px">${r ? 'Edit' : 'New'} daily brief</div>
    <div style="padding:18px 22px">
      ${lab('Date', `<input id="dbfDate" type="date" class="input" value="${r ? r.brief_date : today}" style="width:100%"/>`)}
      ${lab('Title', `<input id="dbfTitle" class="input" value="${rptEsc(r ? r.title : '')}" placeholder="Daily Quantum Security Brief" style="width:100%"/>`)}
      ${lab('Summary (one line)', `<input id="dbfSum" class="input" value="${rptEsc(r ? r.summary : '')}" style="width:100%"/>`)}
      ${lab('Brief (## headings, - bullets, **bold**, [text](url))', `<textarea id="dbfBody" class="input" rows="14" style="width:100%">${rptEsc(r ? r.body : '')}</textarea>`)}
      ${lab('Sources (one link per line)', `<textarea id="dbfSrc" class="input" rows="4" style="width:100%">${rptEsc(r ? r.sources : '')}</textarea>`)}
      <div style="display:flex;justify-content:flex-end;gap:8px"><button class="btn btn-secondary btn-sm" onclick="document.getElementById('dbFormOv').remove()">Cancel</button><button class="btn btn-primary btn-sm" onclick="dbSave('${id || ''}')">Save</button></div>
    </div></div>`;
  document.body.appendChild(ov);
}

async function dbSave(id) {
  const row = { brief_date: $('dbfDate').value, title: $('dbfTitle').value.trim(), summary: $('dbfSum').value.trim(), body: $('dbfBody').value, sources: $('dbfSrc').value, updated_at: new Date().toISOString() };
  if (!row.brief_date) { toast('Pick a date', 'error'); return; }
  const H = { 'Content-Type': 'application/json', Prefer: 'return=minimal' };
  try {
    if (id) await sbFetch(`daily_briefs?id=eq.${id}`, { method: 'PATCH', headers: H, body: JSON.stringify(row) });
    else {
      const ex = await sbFetch(`daily_briefs?brief_date=eq.${row.brief_date}&select=id`);
      if (ex && ex[0]) { if (!confirm('A brief for this date already exists. Replace it?')) return; await sbFetch(`daily_briefs?id=eq.${ex[0].id}`, { method: 'PATCH', headers: H, body: JSON.stringify(row) }); }
      else { row.created_by = SESSION?.email || ''; await sbFetch('daily_briefs', { method: 'POST', headers: H, body: JSON.stringify(row) }); }
    }
    $('dbFormOv').remove(); toast('Brief saved', 'success'); loadDailyBriefs();
  } catch (e) { toast('Save failed: ' + e.message, 'error'); }
}

async function dbbDelete(id) {
  if (!confirm('Delete this brief?')) return;
  try { await sbFetch(`daily_briefs?id=eq.${id}`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } }); toast('Deleted', 'success'); loadDailyBriefs(); }
  catch (e) { toast('Delete failed: ' + e.message, 'error'); }
}


/* ── Daily brief e-mail: recipients and send now ───────────────── */
async function dbRecipients() {
  const ov = document.createElement('div');
  ov.id = 'dbRecOv';
  ov.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:99999;display:flex;align-items:flex-start;justify-content:center;padding:40px 16px;overflow:auto';
  ov.innerHTML = `<style>
    .dbr-t{width:100%;border-collapse:collapse;table-layout:fixed;font-size:13px}
    .dbr-t th{background:var(--surface-2,#f5f6f8);color:var(--muted);font-size:11px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;text-align:left;padding:9px 10px;border-bottom:1px solid var(--border)}
    .dbr-t td{padding:10px;border-bottom:1px solid var(--border);vertical-align:middle}
    .dbr-t tr:last-child td{border-bottom:none}
    .dbr-t .c{text-align:center}.dbr-t .r{text-align:right}
    .dbr-t input[type=checkbox]{width:16px;height:16px;accent-color:#FF4801;cursor:pointer}
    .dbr-cc{width:100%;box-sizing:border-box;font-size:12px;padding:6px 8px;border:1px solid var(--border);border-radius:6px;background:var(--surface)}
    .dbr-add{display:grid;grid-template-columns:1fr 200px auto;gap:8px;margin-top:14px}
    .dbr-add input{box-sizing:border-box;width:100%;padding:8px 10px;border:1px solid var(--border);border-radius:8px;font-size:13px;background:var(--surface)}
    @media(max-width:640px){.dbr-add{grid-template-columns:1fr}.dbr-t .hide-sm{display:none}}
  </style>
  <div style="background:var(--surface);border-radius:12px;max-width:860px;width:100%;box-shadow:0 8px 40px rgba(0,0,0,.25);overflow:hidden">
    <div style="padding:16px 22px;border-bottom:1px solid var(--border);display:flex;justify-content:space-between;align-items:center;gap:12px">
      <div><div style="font-weight:800;font-size:16px">Daily brief recipients</div><div style="font-size:12px;color:var(--muted)">Sent every morning by 8:00 AM IST from the One View mailbox, with the Word file attached.</div></div>
      <button class="btn btn-secondary btn-xs" onclick="document.getElementById('dbRecOv').remove()">✕</button></div>
    <div style="padding:16px 22px"><div id="dbRecList" style="border:1px solid var(--border);border-radius:10px;overflow:hidden"><div class="loading-row" style="padding:14px"><span class="spinner"></span> Loading…</div></div>
      <div style="font-weight:700;font-size:13px;margin-top:16px">Add a recipient</div>
      <div class="dbr-add">
        <input id="dbRecEmail" placeholder="name@qnulabs.com" onkeydown="if(event.key==='Enter')dbRecAdd()"/>
        <input id="dbRecName" placeholder="Name (optional)" onkeydown="if(event.key==='Enter')dbRecAdd()"/>
        <button class="btn btn-primary btn-sm" onclick="dbRecAdd()">Add</button></div>
      <ul style="font-size:11.5px;color:var(--muted);margin:12px 0 0 16px;padding:0;line-height:1.6">
        <li>Only qnulabs.com addresses are accepted.</li>
        <li><b>Active:</b> gets the brief every morning. <b>Alert:</b> also gets a note if the brief did not generate.</li>
        <li><b>CC:</b> addresses copied on that person's email; separate several with commas. Saved when you click outside the box.</li>
        <li>Someone who clicks Unsubscribe in the email stops getting the brief at once and stays off until an admin or the CMO clicks Approve.</li></ul>
    </div></div>`;
  ov.addEventListener('click', e => { if (e.target === ov) ov.remove(); });
  document.body.appendChild(ov);
  dbRecLoad();
}
async function dbRecLoad() {
  const box = $('dbRecList'); if (!box) return;
  try {
    const rows = await sbFetch('brief_recipients?order=created_at.asc&select=*') || [];
    _dbuRows = rows;
    const act = rows.filter(r => r.active).length;
    box.innerHTML = rows.length ? `<table class="dbr-t"><colgroup><col style="width:36%"><col style="width:34%"><col style="width:9%"><col style="width:9%"><col style="width:12%"></colgroup>
      <thead><tr><th>Recipient</th><th title="Also copied on this person's brief">CC</th><th class="c">Active</th><th class="c">Alert</th><th class="r"></th></tr></thead><tbody>${rows.map(r => { const un = r.unsub_status === 'unsubscribed'; return `<tr>
      <td><div style="font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${rptEsc(r.name || r.email.split('@')[0])}</div>
        <div style="font-size:12px;color:var(--muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${rptEsc(r.email)}">${rptEsc(r.email)}</div>
        ${un ? `<div style="font-size:11px;font-weight:700;color:#c0392b;margin-top:2px">Unsubscribed ${r.unsub_at ? dbuWhen(r.unsub_at) : ''}</div>` : ''}</td>
      <td><input class="dbr-cc" placeholder="Add CC (optional)" value="${rptEsc(r.cc_emails || '')}" title="${rptEsc(r.cc_emails || 'Addresses copied on this person\'s brief, separated by commas')}" onchange="dbRecSetCc('${r.id}',this)"></td>
      <td class="c"><input type="checkbox" ${r.active ? 'checked' : ''} ${un ? 'disabled title="Unsubscribed: approve first"' : 'title="Gets the brief every morning"'} onchange="dbRecSet('${r.id}','active',this.checked)"></td>
      <td class="c"><input type="checkbox" ${r.alert ? 'checked' : ''} title="Also told if the brief did not generate" onchange="dbRecSet('${r.id}','alert',this.checked)"></td>
      <td class="r" style="white-space:nowrap">${un ? `<button class="btn btn-primary btn-xs" onclick="dbuApprove('${r.id}')">Approve</button> ` : ''}<button class="btn btn-secondary btn-xs" onclick="dbRecDel('${r.id}')">Remove</button></td></tr>`; }).join('')}</tbody></table>
      <div style="padding:8px 12px;font-size:11.5px;color:var(--muted);background:var(--surface-2,#f5f6f8);border-top:1px solid var(--border)">${rows.length} recipient${rows.length === 1 ? '' : 's'} · ${act} active</div>`
      : '<div style="color:var(--muted);font-size:13px;padding:14px">No recipients yet. Add one below.</div>';
  } catch (e) { box.innerHTML = `<div style="color:#c0392b;font-size:13px">${rptEsc(e.message)}<br>Run daily_brief_mail.sql in Supabase first.</div>`; }
}
let _dbuRows = [];
function dbuWhen(iso) { return new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: true }); }
async function dbRecSetCc(id, el) {
  const list = (el.value || '').split(/[,;\s]+/).map(x => x.trim().toLowerCase()).filter(Boolean);
  const bad = list.find(x => !/^[^@\s]+@qnulabs\.com$/.test(x));
  if (bad) { toast('CC must be qnulabs.com addresses: ' + bad, 'error'); dbRecLoad(); return; }
  await dbRecSet(id, 'cc_emails', [...new Set(list)].join(', '));
  toast('CC saved', 'success');
}
// Admin or CMO approves a person who unsubscribed: they receive the brief again from the next send.
async function dbuApprove(id) {
  let r = _dbuRows.find(x => x.id === id);
  if (!r) { try { r = (await sbFetch(`brief_recipients?id=eq.${id}&select=*`) || [])[0]; } catch (_) {} }
  if (!r) return;
  if (!confirm(`Approve ${r.email} to receive the daily brief again?`)) return;
  const now = new Date().toISOString(), by = SESSION?.email || '';
  try {
    await sbFetch(`brief_recipients?id=eq.${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' }, body: JSON.stringify({ active: true, unsub_status: 'none', approved_by: by, approved_at: now }) });
    sbFetch('email_log', { method: 'POST', headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' }, body: JSON.stringify({ module: 'reports', event: 'daily_brief_unsub', to_email: r.email, subject: 'Approved again by ' + by, status: 'approved', dedupe_key: `unsub-approve:${id}:${Date.now()}`, sent_by: by, sent_at: now }) }).catch(() => {});
    toast('Approved. They will get the next brief.', 'success');
    if ($('dbRecList')) dbRecLoad();
    dbuBanner();
  } catch (e) { toast('Could not approve: ' + e.message, 'error'); }
}
// Banner on the briefs page: who has unsubscribed and is waiting for approval
async function dbuBanner() {
  const box = $('dbUnsubBox'); if (!box || !dbCanEdit()) return;
  try {
    const rows = await sbFetch('brief_recipients?unsub_status=eq.unsubscribed&select=id,email,name,unsub_at&order=unsub_at.desc') || [];
    _dbuRows = rows.length ? rows : _dbuRows;
    box.innerHTML = rows.length ? `<div style="background:#FFF4EC;border:1px solid #F5C9A8;border-left:4px solid #F26522;border-radius:8px;padding:12px 16px;margin-bottom:14px">
      <div style="font-weight:800;font-size:14px;margin-bottom:6px">${rows.length} unsubscribe request${rows.length > 1 ? 's' : ''} waiting for approval</div>
      <div style="font-size:12px;color:var(--muted);margin-bottom:8px">These people clicked Unsubscribe in the daily brief email. They get no brief until an admin or the CMO approves.</div>
      ${rows.map(r => `<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;padding:5px 0;border-top:1px solid #F5C9A8;font-size:13px"><span><b>${rptEsc(r.name || r.email)}</b>${r.name ? ` (${rptEsc(r.email)})` : ''} <span style="color:var(--muted);font-size:12px">· ${r.unsub_at ? dbuWhen(r.unsub_at) + ' IST' : ''}</span></span><button class="btn btn-primary btn-xs" onclick="dbuApprove('${r.id}')">Approve again</button></div>`).join('')}
    </div>` : '';
  } catch (_) { box.innerHTML = ''; }
}

async function dbRecAdd() {
  const email = ($('dbRecEmail').value || '').trim().toLowerCase();
  if (!/^[^@\s]+@qnulabs\.com$/.test(email)) { toast('Enter a valid qnulabs.com address', 'error'); return; }
  try {
    await sbFetch('brief_recipients', { method: 'POST', headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' }, body: JSON.stringify({ email, name: ($('dbRecName').value || '').trim(), added_by: SESSION?.email || '' }) });
    $('dbRecEmail').value = ''; $('dbRecName').value = ''; dbRecLoad();
  } catch (e) { toast(/duplicate|unique/i.test(e.message) ? 'Already on the list' : 'Could not add: ' + e.message, 'error'); }
}
async function dbRecSet(id, field, val) {
  try { await sbFetch(`brief_recipients?id=eq.${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' }, body: JSON.stringify({ [field]: val }) }); }
  catch (e) { toast('Could not save: ' + e.message, 'error'); dbRecLoad(); }
}
async function dbRecDel(id) {
  if (!confirm('Remove this recipient?')) return;
  try { await sbFetch(`brief_recipients?id=eq.${id}`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } }); dbRecLoad(); }
  catch (e) { toast('Could not remove: ' + e.message, 'error'); }
}

/* ── Activity log: every daily-brief email (who, when, status), filtered by date ── */
let _dblRows = [];
const DBL_TYPES = [['brief:', 'Daily brief'], ['nonews:', 'No-news notice'], ['brief-missing:', 'Not-ready alert'], ['unsub-notice:', 'Unsubscribe notice to admins'], ['unsub-approve:', 'Approved again'], ['unsub:', 'Unsubscribed']];
function dblType(r) { const k = String(r.dedupe_key || ''); const t = DBL_TYPES.find(x => k.startsWith(x[0])); return t ? t[1] : (r.event === 'daily_brief_unsub' ? 'Unsubscribe' : 'Daily brief'); }
function dblDay(d) { return new Date(d + 'T00:00:00+05:30').toISOString(); }
function dblWhen(r) { return new Date(r.sent_at || r.created_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true }); }
function dbLogOpen() {
  const istToday = new Date(Date.now() + 5.5 * 3600e3), iso = d => d.toISOString().slice(0, 10);
  const ov = document.createElement('div');
  ov.id = 'dbLogOv';
  ov.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:99999;display:flex;align-items:flex-start;justify-content:center;padding:30px 16px;overflow:auto';
  ov.innerHTML = `<div style="background:var(--surface);border-radius:12px;max-width:1080px;width:100%;box-shadow:0 8px 40px rgba(0,0,0,.25)">
    <div style="padding:16px 22px;border-bottom:1px solid var(--border);display:flex;justify-content:space-between;align-items:center;gap:10px">
      <div><div style="font-weight:800;font-size:16px">Daily brief activity log</div><div style="font-size:12px;color:var(--muted)">Every daily CI brief email: who it went to, who was copied, when, and whether it was delivered. Times are IST.</div></div>
      <div style="display:flex;gap:6px"><button class="btn btn-secondary btn-xs" onclick="dblCsv()">Download CSV</button><button class="btn btn-secondary btn-xs" onclick="document.getElementById('dbLogOv').remove()">✕</button></div></div>
    <div style="padding:14px 22px;display:flex;flex-wrap:wrap;gap:10px;align-items:flex-end;border-bottom:1px solid var(--border)">
      <label style="font-size:11px;font-weight:600;color:var(--muted)">From<br><input id="dblFrom" type="date" class="input" value="${iso(new Date(istToday.getTime() - 6 * 864e5))}"></label>
      <label style="font-size:11px;font-weight:600;color:var(--muted)">To<br><input id="dblTo" type="date" class="input" value="${iso(istToday)}"></label>
      <label style="font-size:11px;font-weight:600;color:var(--muted)">Type<br><select id="dblType" class="input" onchange="dblRender()"><option value="">All</option>${DBL_TYPES.map(t => `<option>${t[1]}</option>`).join('')}</select></label>
      <label style="font-size:11px;font-weight:600;color:var(--muted)">Status<br><select id="dblStatus" class="input" onchange="dblRender()"><option value="">All</option><option>sent</option><option>failed</option><option>unsubscribed</option><option>approved</option><option>pending</option></select></label>
      <label style="font-size:11px;font-weight:600;color:var(--muted);flex:1;min-width:160px">Search<br><input id="dblQ" class="input" placeholder="Email address…" oninput="dblRender()" style="width:100%"></label>
      <button class="btn btn-primary btn-sm" onclick="dblLoad()">Show</button>
    </div>
    <div style="padding:10px 22px 4px;font-size:12px;color:var(--muted)" id="dblSum"></div>
    <div style="padding:0 22px 20px;overflow:auto" id="dblBody"><div class="loading-row"><span class="spinner"></span> Loading…</div></div></div>`;
  document.body.appendChild(ov);
  dblLoad();
}
async function dblLoad() {
  const f = $('dblFrom').value, t = $('dblTo').value; if (!f || !t) return;
  const next = new Date(new Date(t + 'T00:00:00+05:30').getTime() + 864e5).toISOString();
  $('dblBody').innerHTML = '<div class="loading-row"><span class="spinner"></span> Loading…</div>';
  try {
    _dblRows = await sbFetch(`email_log?event=in.(daily_brief,daily_brief_unsub)&created_at=gte.${encodeURIComponent(dblDay(f))}&created_at=lt.${encodeURIComponent(next)}&order=created_at.desc&limit=3000&select=id,created_at,sent_at,to_email,cc_emails,subject,status,error,sent_by,dedupe_key,event`) || [];
    dblRender();
  } catch (e) { $('dblBody').innerHTML = `<div style="color:#c0392b;font-size:13px">${rptEsc(e.message)}<br>Run daily_brief_v2.sql in Supabase first.</div>`; }
}
function dblFiltered() {
  const ty = ($('dblType') || {}).value || '', st = ($('dblStatus') || {}).value || '', q = ((($('dblQ') || {}).value) || '').toLowerCase();
  return _dblRows.filter(r => (!ty || dblType(r) === ty) && (!st || r.status === st) && (!q || (r.to_email + ' ' + (r.cc_emails || '')).toLowerCase().includes(q)));
}
function dblRender() {
  const rows = dblFiltered(), n = s => rows.filter(r => r.status === s).length;
  $('dblSum').textContent = `${rows.length} entr${rows.length === 1 ? 'y' : 'ies'} · ${n('sent')} sent · ${n('failed')} failed${n('unsubscribed') ? ' · ' + n('unsubscribed') + ' unsubscribed' : ''}`;
  const col = s => s === 'sent' || s === 'approved' ? '#1a7f37' : s === 'failed' ? '#c0392b' : s === 'unsubscribed' ? '#b45309' : 'var(--muted)';
  $('dblBody').innerHTML = rows.length ? `<table class="table" style="font-size:12.5px"><thead><tr><th>Date and time (IST)</th><th>Type</th><th>Sent to</th><th>CC</th><th>Status</th><th>By</th><th>Details</th></tr></thead><tbody>${rows.map(r => `<tr>
    <td style="white-space:nowrap">${dblWhen(r)}</td><td>${rptEsc(dblType(r))}</td><td>${rptEsc(r.to_email)}</td><td>${rptEsc(r.cc_emails || '')}</td>
    <td style="font-weight:700;color:${col(r.status)}">${rptEsc(r.status)}</td><td>${rptEsc(r.sent_by || '')}</td>
    <td style="max-width:260px;color:var(--muted)">${rptEsc(r.error || r.subject || '')}</td></tr>`).join('')}</tbody></table>` : '<div style="padding:24px 0;color:var(--muted);font-size:13px">Nothing logged for these filters.</div>';
}
function dblCsv() {
  const rows = dblFiltered(); if (!rows.length) { toast('Nothing to download', 'error'); return; }
  const q = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
  const csv = ['Date and time (IST)', 'Type', 'Sent to', 'CC', 'Status', 'By', 'Details'].map(q).join(',') + '\n' + rows.map(r => [dblWhen(r), dblType(r), r.to_email, r.cc_emails || '', r.status, r.sent_by || '', r.error || r.subject || ''].map(q).join(',')).join('\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv' }));
  a.download = `daily-brief-activity-${$('dblFrom').value}-to-${$('dblTo').value}.csv`; a.click();
}

function dbSendNow() {
  const today = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
  const ov = document.createElement('div');
  ov.id = 'dbSendOv';
  ov.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:99999;display:flex;align-items:flex-start;justify-content:center;padding:60px 16px';
  ov.innerHTML = `<div style="background:var(--surface);border-radius:12px;max-width:460px;width:100%;box-shadow:0 8px 40px rgba(0,0,0,.25);padding:20px 22px">
    <div style="font-weight:800;font-size:16px;margin-bottom:4px">Send a brief now</div>
    <div style="font-size:12px;color:var(--muted);margin-bottom:14px">Uses the brief already saved for that date (committed by the morning task).</div>
    <label style="display:block;font-size:11px;font-weight:600;color:var(--muted);margin-bottom:10px">Date<input id="dbsDate" type="date" class="input" value="${today}" style="width:100%"/></label>
    <label style="display:block;font-size:11px;font-weight:600;color:var(--muted);margin-bottom:10px">Test: send only to these addresses, separated by commas (leave empty to send to everyone)<input id="dbsTo" class="input" placeholder="name@qnulabs.com" style="width:100%"/></label>
    <label style="display:block;font-size:11px;font-weight:600;color:var(--muted);margin-bottom:10px">CC (optional): copied on every email in this send, separated by commas<input id="dbsCc" class="input" placeholder="name@qnulabs.com" style="width:100%"/></label>
    <label style="display:flex;gap:6px;align-items:center;font-size:12px;margin-bottom:14px"><input id="dbsResend" type="checkbox"> Send again even if already sent today</label>
    <div id="dbsMsg" style="font-size:12px;margin-bottom:10px"></div>
    <div style="display:flex;justify-content:flex-end;gap:8px"><button class="btn btn-secondary btn-sm" onclick="document.getElementById('dbSendOv').remove()">Close</button><button id="dbsGo" class="btn btn-primary btn-sm" onclick="dbSendNowGo()">Send</button></div></div>`;
  document.body.appendChild(ov);
}
async function dbSendNowGo() {
  const btn = $('dbsGo'), msg = $('dbsMsg'); btn.disabled = true; msg.style.color = 'var(--muted)'; msg.textContent = 'Sending…';
  try {
    const token = await getToken();
    const r = await fetch(SUPA_URL + '/functions/v1/daily-brief-mail', {
      method: 'POST', headers: { 'Content-Type': 'application/json', apikey: SUPA_KEY, Authorization: 'Bearer ' + token },
      body: JSON.stringify({ action: 'send_now', date: $('dbsDate').value, test_to: ($('dbsTo').value || '').trim() || undefined, cc: ($('dbsCc').value || '').trim() || undefined, resend: $('dbsResend').checked })
    });
    const j = await r.json();
    if (j.error) throw new Error(j.error);
    if (j.status === 'missing_alert' || j.status === 'not_ready') throw new Error('No brief found for that date yet.');
    const lines = (j.results || []).map(x => `${x.to}: ${x.status}${x.error ? ' (' + x.error + ')' : ''}`);
    msg.style.color = j.ok ? '#1a7f37' : '#c0392b'; msg.innerHTML = lines.map(rptEsc).join('<br>') || 'Done';
    loadDailyBriefs();
  } catch (e) { msg.style.color = '#c0392b'; msg.textContent = e.message; }
  btn.disabled = false;
}


/* CEO report: pull LinkedIn / GA4 / GSC figures for the chosen month from analytics_daily */
async function ceoPullAnalytics() {
  const box = $('ceoAnxBox');
  const mi = CEO_MONTHS.indexOf($('ceoMonth').value), y = parseInt($('ceoYear').value, 10);
  const iso = d => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const a = iso(new Date(y, mi, 1)), b = iso(new Date(y, mi + 1, 1)), pa = iso(new Date(y, mi - 1, 1));
  box.innerHTML = '<div class="loading-row"><span class="spinner"></span> Reading analytics…</div>';
  try {
    const rows = await sbFetch(`analytics_daily?metric_date=gte.${pa}&metric_date=lt.${b}&select=source,metric_date,metric,value&limit=50000`);
    const sum = (src, m, from, to) => { const f = (rows || []).filter(r => r.source === src && r.metric === m && r.metric_date >= from && r.metric_date < to); return f.length ? f.reduce((t, r) => t + Number(r.value), 0) : null; };
    const pct = (c, p) => (c != null && p) ? ((c - p) / Math.abs(p) * 100) : null;
    const sg = v => v == null ? '' : ' (' + (v >= 0 ? '+' : '') + v.toFixed(1) + '%)';
    const n = v => v == null ? '–' : Math.round(v).toLocaleString('en-IN');
    const li = {};
    ['impressions', 'reactions', 'comments'].forEach(m => { li[m] = { c: sum('linkedin', m, a, b), p: sum('linkedin', m, pa, a) }; });
    let filled = '';
    if (li.impressions.c != null) {
      ceoSetVal('content.stats.0.value', n(li.impressions.c)); ceoSetVal('content.stats.0.label', 'LinkedIn impressions' + sg(pct(li.impressions.c, li.impressions.p)));
      ceoSetVal('content.stats.1.value', n(li.reactions.c)); ceoSetVal('content.stats.1.label', 'Reactions' + sg(pct(li.reactions.c, li.reactions.p)));
      ceoSetVal('content.stats.2.value', n(li.comments.c)); ceoSetVal('content.stats.2.label', 'Comments' + sg(pct(li.comments.c, li.comments.p)));
      filled = '<div style="color:#1a7f37;font-weight:600">LinkedIn figures filled into the Content stats (cards 1–3).</div>';
    } else filled = '<div style="color:var(--muted)">No LinkedIn data for this month yet.</div>';
    const line = (l, src, m) => { const c = sum(src, m, a, b), p = sum(src, m, pa, a); return c == null ? '' : `<div>${l}: <b>${n(c)}</b>${sg(pct(c, p))}</div>`; };
    const hints = line('Website sessions', 'ga4', 'sessions') + line('Website users', 'ga4', 'users') + line('Key events (conversions)', 'ga4', 'key_events') +
      line('Search clicks', 'gsc', 'clicks') + line('Search impressions', 'gsc', 'impressions') + line('X impressions', 'x', 'impressions');
    box.innerHTML = `<div style="border:1px dashed var(--border);border-radius:8px;padding:12px;font-size:13px;line-height:1.8">${filled}
      ${hints ? '<div style="margin-top:8px;font-weight:700">For reference (type into any card you like):</div>' + hints : ''}</div>`;
  } catch (e) { box.innerHTML = `<div style="color:#c0392b;font-size:13px">Could not read analytics: ${esc(e.message)}</div>`; }
}
