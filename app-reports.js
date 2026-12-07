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
        <div class="page-sub">CEO · CMO · Weekly Marketing Team</div>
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
        <button onclick="rptUploadDialog('${type}')" class="btn btn-primary btn-sm">+ Upload Report</button>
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
                ${f.type === 'pptx' ? '' : f.type === 'docx' ? '📄' : f.type === 'pdf' ? '📋' : '📁'} ${f.type?.toUpperCase() || 'File'}
              </a>`).join('')}
              ${files.length === 0 ? '<span style="font-size:12px;color:var(--muted)">No files yet</span>' : ''}
            </div>
          </td>
          <td>
            <div style="display:flex;gap:6px;flex-wrap:wrap">
              ${r.kind==='weekly' ? `<button onclick="rptViewWeeklyCompiled('${r.week_start}')" class="btn btn-primary btn-xs">View Slides</button>` : (hasHtml ? `<button onclick="rptOpenHtmlReport('${r.id}')" class="btn btn-primary btn-xs">View Report</button>` : '')}
              ${r.kind==='weekly' ? '' : `<button onclick="rptUploadToMonth('${r.id}','${r.month}','${r.year}')" class="btn btn-secondary btn-xs">+ Upload File</button>`}
              ${files.length > 0 ? `<button onclick="rptDownloadAll('${r.id}')" class="btn btn-secondary btn-xs">⬇ All</button>` : ''}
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
  const years = [2026, 2027];
  showModal('rptUploadModal');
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
                ${months.map(m=>`<option value="${m}"${m==='November'?' selected':''}>${m}</option>`).join('')}
              </select>
            </div>
            <div>
              <div class="field-label">Year *</div>
              <select id="rptUpYear" class="field-select">
                ${years.map(y=>`<option value="${y}"${y===2026?' selected':''}>${y}</option>`).join('')}
              </select>
            </div>
          </div>
          <div style="margin-bottom:14px">
            <div class="field-label">Report Title</div>
            <input id="rptUpTitle" class="field-input" placeholder="e.g. Monthly Marketing Report — November 2026" value="Monthly Marketing Report — November 2026"/>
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
        ${isAdmin ? `<button onclick="rptEmailSettings()" class="btn btn-secondary btn-sm">✉ Email Settings</button>` : ''}
        ${isAdmin ? `<button onclick="rptManageTeam()" class="btn btn-secondary btn-sm">⚙ Manage Team</button>` : ''}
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
        ${curSelected ? '<span style="color:var(--muted)"> (this week)</span>' : (canEdit ? '<span style="color:var(--muted)"> (still open until the Tuesday compile)</span>' : '<span style="color:var(--muted)"> (closed)</span>')}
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
          <button onclick="rptCompileNow()" class="btn btn-primary btn-sm"> Compile PPT</button>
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
        <span style="font-size:11px;font-weight:400;color:var(--muted)"> — leave blank to carry forward In Progress tasks</span>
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
        <img src="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAMgAAABMCAYAAAAoefhQAAAfHUlEQVR42u2de5xcZZnnv8/7nqrqThNuIVyidHeaCNLMKhgUYZhtggIhsIrudGTUHUUHnVVGxOuIOk2PKzOjqyt+mPl8ZMfrek27g2KIMaDQKzCDGHF0CApJh064mGDIrS9Vdc77PPvHOVVd3emkO51uNHiez+f9nNOnT52qOuf5vc/vub0FueSSSy655JJLLrnkkksuueSSSy655JJLLrnkkksuv59iIAaS34lccpkDyZGVy4Fn4B4cdLkZX+CM442VfSpgv5PPfxnHEGEMY9zJHnpSnZdeNAdILr/f4DOEld2Ozu370cMLlBt6TWRm4DJwLOdleE6jzC9wHCN38CNbwTkoA7KWpw3kQODNAZLLfi2H9KJ2y4tOpeBfwnCsiE1PXwRBXUJkTTiJSGSNvOMX280QbkBSi3SBSm+vTu+z9DjAccMNQUQOGix2ERfKHfzILuHNFHmUCqdS5Huymt9OBZAoV4VcDuTgUg5fo8WfTXDgMlWS8SchjKmYAMGgxcPeZITAuxmdt9d6uiL6jjfp7QvQr9CP3XjFAlx4AeoXI3piUOZ7MUNkD2JPUWwZoOXIR+XtvbsBpbcXW7XK89BDNm1wvYkmtnOMgUeIiXiUKieg09P9HCCHuaxatcovXLhQli1blswaMFZ1e1nZF+ymzuU0ubPZUa2COWwKxiEYSEKza2JXvI4hfZN8YMNvrKfH1RTaei7rwMkVOFmBhjNxfgFNHlwBLw2o8wWQAphtsy9esz4Um1b7ONwmK1c+kdKzVR5W6pT0a4QY+CWgKOvlVrbbJfyMFoZyHySXQ6NX/+v0H9Psz6ccAogfpzWTqqUltEQRo+EL7NhwtfSiZogIZh+9eClOrkPkNTQV54FAUDAMJ6rOGSJpUNYXoNgsFJuca54nzGuBYglNZJcrFL9VMf+Zple971cpUMyJiE77u01BqSaKy9Xh8JSelJezZs2aK7///e9fv2rVKp8pzCFNeraq20svajedtoyiO5+RRDE8ZtSHNuzXj2lCs48YSm6Wd214K4uWpoB6z8uPsesv/Ccs3E8kbyCEeQxXEsqVQFAzQUzEixCJEIn3kZSaImlq9tLULBqVTImCapS4ppajOfrYt5fmH7ne7v78jbbqU80ioqk1mYIqNoDjYPIiOUAOUznjjDNqD/nqKIo+3tHRMTvP8qG+dHaN+QgYqBmagWJ/I2hCs4sYir8s1z38V3bTkpK8fX1s1523jKbSAxTkv1NNHEOjgRAMQoSZNyybzLMJXQSiAhRK6Sg2IaVmkdI8L03zIi02mwaXUGiex3HHf4iOjn+1e79+lsjKYHfdFR2AJtlk2xwgfwASQthVLpd3z47vQWo9PnHqHxPJhXXrcWBwBIouYjjcy8m/fqv1dBbl2o0Vu+68q4ncnYTQwZ7hhBALGjyaCCFgGsA0nc9rtM1lAIkKUCjWQZKOZqQ0T6TUEmmpxbRKwpHHvJgFi35sD669QpYtSw4EkplKDpDDHyA+hDA7itFXu6h9GAHU9MDWQxWHUAnPMJr8GQ/1mPRuqNq7z72WoruFuAqjZUWTiBBDiCFJQBPQAKopSOoWxIGPIIoykBQgKtbBIsUmKDUjTS0izfMjtUKgdEQLx514q22498q5AEkexTrcHWozzA49SW3dePpQu/HUlxKxnJFEU8fcDvzmJecZDtfKRzdthV7sXee8kaL7DKOjCSF4TIVQsxA+VX4h9dzVgbkxP8YJeJ+CxEeps14HyxhQKDRBoRlXKHlcQYkKcFzL1+yRB3bIqS+9w2yVF1kZcoDkQghh1q4lYBaSD1OKBLWQ6oftz/MNNDnPUPIj+cimrwLYe849C+HzVCqBOPFYSqfq7rH3Y/tOwPyYBRED58aG9xPAUgNMzZqUoDAPCs0OcUrkhKPdN+2J/zgLzth6sNGtnGI9R0VVUT00Pahbj79rfzGRXM5ooqh5VPdPrzAhUQX9kBliPV1NGP8HsSJJAhaEJIG4CtUyVCvpfhJDSEAVqfkg1uCki0stTR0otb89lm1T4GRgKTVDy9EOVwocdcyxVMMXRcTo65uVFEYOkBwgY5GeilyPwxNMUZP9gsMsoSCOsq6Vj2z+iQjG3vBemgtnUI4TzDwaUiAkFaiMpiBJYggNvofVIlgNjrpIqpVOMsDImMWpHSMb9f958D5iz1DCsUdfaL++789l5cpgZj4HSA4QVJX169fPzHr04KSPYH/bdjqO1zAaMuuxn3yHGQQTgkHQm80Qe/95ixD5AOVEkZrfYikIVFNgJMkEUDSQN5G6zo/LUNSPNQKpBq4MgHEFynuhMgxJxTG016hWPmY/vW0eoIeaF8oB8hzwQQ7JDzkjU8lY/oaiFFBzSIOaZjqZDoNgihfPaBjAcVda6lF4G82FI1FTRGSMKmW+RKGURqSc39cy1MGRvaUYJoaJZsDQMVBoyCJgMRaqkIxCZQhGd8PoXohHnO7drbQUW0nCn4mIcffdh2RFZtNJn1jClsth4KTLSoKBYMmNVKO/RwUSE7x5zCWgV1ByN1DWgOAxFG+Oqq6W3q1l61k6jxF5M7Ea4lzqfGd+gy9kWlbInPRC6mw7jzk3Rptq+xiGMs4C1axFBgyCr1e9mAbEVVPVCwlWLeOqoxAnRnnobQZf4O679XcJEN8F0g9hAiikiy7fT39t7snl9zjMK2D8j8d/Oen1P/z8PwJJM+qSnR4bKHcCUDnyfEpRG+Wq4pxDPTiD2rzt3PgoVpSFbr1vcMZTkJhkoCCMDUvzJqYxElxmaSy1Ji7GJAsTJyndsmrZS2XESEbPZs1Np8uKazeY9TiRXn02AVJjh6E/O/CiE05o2d3UVAghVB5//PHRfvqTBhpns2VV0g636XeENYJ5Mgp/gM/lJ1hEnea1pzpXJlBbPZR7M1th3tp9naAbCVWaCJk/IhiCZzSMEJV+nj3ei4m8IU4Rc4gf0456KDfbdx6iDCR+IkhcxkFCajEImCWIxqAegtRmhBQcEmeWRMb8nLia+SSjgUgjRnZfBGzgbtxMJ+qZAKT2Zrb45MV/4p2tNHj5MCyKoOR9NLqkvX0rJveYuW9t2rJp/YTXHdJDrAGjcX+6unSwujdH59oMPsucWpDJJhzrQaUXtQ+qoZKFdjGKIiS2meiNT0AvIC9HERxp+KnmE9eiS7W5scEnsciPWRHvxqyIuPF0SqtYcCAu89M1/V8SZeBw2XQUII4hqaYgqZTBBRgZPg+4iafPmPENimYwC4f2E9vbopLchPBqETculp1Z4eeLk3Mxfd+StsVfddXyex556qnfHgpIjKwE+2KWIZj0crd1EUk/U/VBCGAdbYs/6cQ61CyIiUds70i1+o6nnnpqtEFxa4Xc0tHaerM4d6IgqMn/HRgc+Hp3d7fv6+sLjdcF5JTW9k+LyEmkz/eeTVs231y7VxMnlo6TO8523j6kqkGc+MTsI4ODgw/P9N7ULIhkTm5tO3thMsaiWaAgDrNB6e1Ve/958xHpSMHjUi2WLCM+rs4qpVg2LgHYMJzLAJS9LlQhKaTHaKBUmtQth+HSBkdTSMJYjiWuQqUiWIyO7jndQGTlzLPq0UFajtDW1namF7ldRBaFEGInUhDnUo5g6Y0QEVQVw0Lko/8Wik0va21tvXTLli2bZ6IIltE0u4QLcLIacHaxvULWcd80QYJgr/bOv0Cyh+aco9nkIeCTXRD1M+4aIiJ/6p0/XkTQOHkM+Pr27ZP2TgtwpfPuRBEhDnETcDP7llRLdhdP9t6/tvYZkkpyM/AwM+zNqQEkiuaoKCLQkBysURyeAqBYOh6VBWiWBacxJOvGwrn1/EaW+JsIjsyC1Bs1QpzmTWq3RAPmEsQVUsshmaUyS3tKkjizIEm6rZaFpAoje0/gH151BB+8bW+tL2WuwrwOYPHixSdEyGoHi0IIFe99weAR1XC9anhFCPIyw5aHoB8HnvTORyEJZefktEjc6s7OziMmiXhNLT1AD4LI31BgHhARyVpbzvnST2Jd0wL6rqCaqGocQoiTJElE+OALFy1a0J8CduJn2qmqSVBNRGRkimvvDGPn7p0C7dWgmphaWVUT73w8G3mQOQyTTUwSgtnuTPOPwkuxzqnGZcInq6mKxnyPGrUSVw/31hsWVSEuQzwK1RGoplurDGVh3b0wugdGdsPILhjelW5HdsPIbnR4jzC0Gzeyt4W4csSzEcUSILhgn/bePS9JwVFS0y8OlUf/atu2bcMTzv9BR0fHZ031y8675SGEShRFneWhoRuA901CPw4svRnyl9vriOV2PC8lYR5Ovm+X2Ar5AT+eypJY+kgiAxURZ1gSOb+gWij8NfD+bvB9DZbNwAtEaVGrTTGRmBckknSCdQfGh4kgkWImSGQcWiIrhDD7tGpfFI5ZkDQXkoJafa1P1pAse1IfrmG/MRPuxhz2uu8xIUNgpEnAyki69TG4KGV3db9jEuuRZL5ItQLVCjoyErmQpLHmG/bfB3moFsQBYUlrayfClUkIsfe+pBru2PTYY2/Ztm3b8FKWFjKld4BfunRpYWBgYHts9pqg+pBzrhhCSETcX7a2tp6UgWPaT7Xe6LKWpwm2nISfEuFRmvGyxi7iPx+EJcHMqoJEQdUEeUdbW1t7Bo7DLnFqZnNrQbTRgmgNLKnSuRDvQ5ZrVkTGchxSp1ETnfIxcNQputYy8JYqf3k4sxjZyKwEw7uw4Z3YUDaGM0syvAuGd8PwbtzwnoSdO+IMIDNy1KdUiK5s0TATWemcc4CoarDg31uzQutZH9fYKhDWr18fL4XC4OBg2VQ+JCJiZuqcayng/kt23YPKcAqYdeNlHc/g7WICD9RBUpA1tpyuqUCSRhvFCfJtgw0ignNunjd6Aevq6jrsevRDCHNMsWgAh6Urlpgelfkbu1GtZrZjfCdrHSgTqZQbc75l7LmMK00JmlK7ENLIVGU4zZY3gIPhnTD0TDqGdyLDu2AoA8jQrtp5wyRPD82A1E8fIFmyD5DzzQznXAT24MDjA7/MXj8prVmfHpfY4juD6lMiUgTMxM6vXXmC8spUgz7UuojkdnYSbHkdJMY8RNbYxSybCiSZp7bZmfQ45ySEkDjn3tDe3v7i/v7+cLhZETMjSZK5fRMdV4cFqicBUK1sx3RH1ult6TmTWJRx/KuBhllqNcQyAJo1lJSEBpDEacHjyG4YyoCx9xnYswP27kgBMZSBZu9O3NBOZXgnOrxnG1/YMdTIQmYbIEKNepi1jimY/ByQrv2/voZXefzxx0cFNjgRzEwE2jN46EQLMa2R+RmyjmfYaV0E7s4+YzORrLaLuFD6SSZJfDXGchds3LL52yEkjzrnnIh4r9zIYVgiM+cWpLHkPZgjUVDarBsvn7xvL6abcJmm1wsaG2sbbd8scf2A1UEhqkhoAEVIsmrgBOJsVKtQHkkp1NAzsPe3sPcZZGhnCpi9Kb3Skb1GtYwLycM15jGnTnpbW1vRoJksVibYTsDo6oL+/omAa7wftUD2rtp6Eoa0MBYwdAJq57OQFunDUcKwKddfShHlMGKU+Tg8SsAzj0i+Z8vtVdLLD7Nk4j5Kb2Lp91b5iETyrcyKrDilrW3ZpsHBuzo7O4vl4eHDBiBz+wbjwrxCAgRbzHGLFsGTW7FwPxL9MUEN58aceclqsmoJPmr5sobpTiUtS6nhWwwRy/SksTgxA0otz1Ed6zGRkDnrQaG+b2k4xvQ+ALbPfHmraQGkfXAw2drWXh1b10uOAGQCS6qllTjttNPml8vleHBwsJqBpdQY5pwk/VjCkRKjmczhCSB4QgYSk7W23BbTyxOTrYMkJgnApq2Pfbujrf0+59y5GVv5e+DlCxcu1K2HCUDm1HrUw7y+VmoiJBYoyjyqlTOBrWi8jqp7L2auDgAsm78a+JQzUDdmw03GptMJJe1WL1CsUa04K5nPMuXVClSrKTjqAYQUyBIwUfNaVnXYHQBcgE6iq7NCsQxw/ZAIPDlmBawTsDH/JDVhp7S2vnNJ++J7tRI/GplcDdDZ2Vk07IWWWh9DbOs+711AUXaSMErCSLadapSz7e5a/HSM5tq1jPIbeqZcJExN5a9rgQfv/csWt7a+tr+/PxGT6HCxIHNuRcYpYe1+Jq8AYE/lHirVx3AmhKBpJjxMMrIykUYKlTSMOE3yWVyrqcrCt9WaxUhBQSUN4UoSxluMzIqoquIMl4Sf0jf0cK0CY6ZfffpRLOMBETE1CyLysiXPe97za9eoR39ETvTen4dwgglXAlodGTnXiVuiqjEgmNyTXVekZlyPYRvBzkTsdJx14uz0A45gZxCy8+BnpItiJkR4EvtLWcs/0Z/WEh3ou3V2dhY3b938Y1W9zXsfmZk65ONtbW1NiE03gTeRYsuBYiZ+An0U5JD8ntmqxdpH7m7gBDUHOg3zOqoKQS+3N7U1yS3rRwjJl1OAxJq206YAkJry1wExCTBqeYy4Oh4cdVBUGsBRRiplJE4aIl2670gXirhFwOg6tKDLlLNkP/0p+RTrM7PrzCx475vVF3qBt3ZB1N/fn/oaqt9MkuR60nDqeR1tbStMucZ5QUQkhFAh8t8ZHx0D6SMAWw5aOZbLF/AsIxATUaBqb5d13GJLKch6plTwarWaprFMr1eVFYaJ9/60KNhfGPrMFPm3sdotYW/NqzI4iUkqervokn76nYmdmPUjiZlhEXtojHb+viUKg9JQrJhOqrEFCnIKyc4LDH5AUr2FYb0O548gqCLOIamPIS5bvaSeKGRsK43ziyGNjVG1jsE6vYrTSt2QjNWHNeZngmHB1KGOUd1CGP6GpW7AIZnX6aArAG7T4OC/mtmPvPfFEELVOXlLR3v7B7Iapipgm7ZufQjjO845Z2ZBkO8hXBo0BO99hPCVgYGBrRkl0wna5qYc3XjrIrIenC2Xb1Hkqjo4Yrv6YMAB8LyNG0M3uE1btz5k2Je8815VFfQjgrTZFFNzV0YtDflVZl0V4SWnnnTScXXymKnE051Pu+yxrsiigd5gh4gMHgpAzOxZpFj1YVkd1DUCJv/44JPE1U/g1RHHOl6pYySu7oc21Y5n1qJSSStxq2Uol9P9chnKo+moxpDYvhYjSbcuqIIJah+V1YzQXV+Pfk4BUp/oPfZOMxtxzhWDadWL+4dTWtvXnNLe/upTW1sXL168+ARBvmlm9ZWQAHXiXAjhkYHBwXewn36JLKax3wEYfSj9BH4iX6PASmIqeAok9lb5Af98MOCoSV9mCVxS6FXVLKkkJyCcmIJ8GjdGWJ1ZhNg7d2RSLN6Yfce49n03bNhQXXJy+8XOyeUhhNg5B2b3DAwM7M4mjBlbkGcvk14fEWVVhEvtDUe+1AxhZNenGBr5D1yIiKuhESBUq0gjZYobqFMNFI2jDo4MGOVy6qPUfI1k/JCgSBISnEWU9Udy28hXrBufMZNDkuk6ogr4RwYHf9XR1tYtyL948aXUkrhLBS4N4kYlaKJQEqu1fRHMajE+Wk5pb/8yZj/bNDj4GQ6iFssaU0vL5RtEvI6ECo4Ssb1F1vHFmYCj9t26IOp/YuPjHa3tn428uz7REAtSmJp+piUzidl3vYWN3rklIYSqd+7qU1rbW0D/kUJhq0uSI4LJ5Sb0kNZ1JSmg3KdmK4o100UbpsUfvDVSrLHH4vGE+O9EeCUMlu0tS/4c8/+GeI+Sdhg2uFxpAl2yIJY1GM7G1towFt4Nmf9Sq89qXDg724oampg6MU9sz6B6lYHQOTs5LXewt2pgcHBNELoM+5n3vpgV8yHQ7ETmi0hRRJxzzjvnvPe+ICJeRJ7nnX+9Ie9k8urZ/Uv2u3KktOp1VDNwJHbVdMGRWaFaL6dOouguiH0yhLBN0kdZK58JB1iAzAA3ODhYRv1VBolzrhhUq86514vz95KEhxX5pffuE0AzQBRFxaDhf27euvnHHGzh5rNtQQL7W/rHU9FAJK+wP216A4B8YeODlKtvRSueUFGqZUurcsup1ahkSwCVR5FG6jRxjI7A6ChUqlkBYtbzkYynVJIoxKou7T0xVF4nq8tb6D60yNVMAVIHyWOPPXb/xsc2n2PB3qhm3wMeV7OKpUHAshmDqvrtoOG/BtN3Y/aAmY1kZWmPMtYwcFB0G7Mfkq73VyK2N8kP+NJ0LYeZza+BFpg38d9dqaLvMuTGyHsvIgXnXMk5582seSofbWDrwD1JsMsw2xJ5X7RaFkCkRUR8VqbjRMSSJHx8YHDw/ZP5YtOmhn19dQsytz5IYNIlgNJjQlUVx2ftNc3Ptx6cfGXzVxkqvxurRsQVo1JW4gp1oFTKKUhGR5AJg5FsVCoppUp0HCgkDulI6uAIYA6HI9Y3yG3Dd1oX0WxQq4OlWPsoBJBs3LL5a8DXlp500rwdpdLCEjTF3o2GELYPDg6WG15z06mtrYsV14nZrsak4rScn140y4p/zi4xQVBZx1eyEvfp0Srh/6nqU2kBqf0C4PgG3l+jS64YfS6Jkz8RkePUNAlKJMivAI4//ng7EAV9bOtj61pbW88sqrzZsMvAlhjSIhALPKnGvYJ+aWDL4IPZPTzkB6mqcxPmZWKYd1IvyZEQKHAsTr/BBi6wboryjSduspXHDePkc4g4YktAGpYxtYbF48ZqsKQWJG8oZBwLpDeswJhWWyQUKKAME9sb5fbyd6bbPHcwIof4Wsf+FynwDefNyoc+xJ70Z0PG0aUlS5aU4jhubmlpSTZs2DC0v/NmIrX232uuueY7wCur1eoxt9xySwwz63tgX5MaST+JXVF4C0X5PDHJASbUhCIRVb4kt1avsuWUZC0Ve1XLMrz8MxEdxPU1fdJ2QJssfTStnFPKIYpAYv+OylVy28iDcwGOmVqQiR92suTYZAsTNDQYz0yxpRetFZ5J70ErmDtAco8pEn3TXZUlkBZx+n7QjRs3VoBKQ1g46h/zhWZF5ixRuE+Ydwo9KpNQ5M326sIe+W58rb2NgtwyfJddzEtpKn4M3NvTRK6AZcVB0LBInR2AWqPZiioRkUQEGyHmJoqjH5M+RrOI1ZyUNM9WOcV0FGhWZvtD4Jc6i9/lgK9v6G+X/RyfPQ9hznMgIa2h0mnoUgqSd9mr/DxuCW8DYB07heo77fJ5nyeE9yC8hoLMq0+hmk2YE/vF0x7FFEARHgFi20Wwb5HoZ2R19VcNTGLObkL+8wdzK3NePj/nxYqKoZagUyihZbagTJkCf8Hl7vkm+mb5HttSJR75GfBGe22pg5grgBWYnYmTBXjxTKwGMMvsrG0jYT1OVhPkNrltNP2V22xF+rmm2TlADnOplZo4N0d9XoESJYsIRNP0WCMSoMhyKm6TrdBr2cDXrYuY4zHpqwwAnwY+bVfMX0BIXoDYYpQTUZufUinZg7OnMBmg1Pyo9O2s/8ScdePpxObSauQAeQ5JzYLMOkBqNUxO11Hl9SRp6m/ar48JOJoAzy7mSz/bDcR6cNyN4wJUevfuAHYA/7b/C41Sf00/YTZDuDlA/oAAMttSXyjjdgaAgVm7Zm/mc/RnFRLduP02NF2A0otlNOp3ErHMAfIcoVhz6EQJXTNvWeX4tIZusqJBSevrwgGs2O9ccoAc7lGAOV72R8DoJ/lDvb85QJ4DFiSXuZP8F6YOfx8kqOqcz/ATV4mxHty4JZkyOlY7r3GRrMn293ndhORsw7XdJMdk4rH9vFYm/m0HWT2SW5DD34Ic7b0/aq7fZ2K+YbL8Q80Jn7hQxsT9A/1/kmPTPW+/xw6laSoHyGEqnZ2dllmQ/62qP9y5c+ecOSLWg+N+LuMcbqc3W1d9OSsI9AMteObLWjbZxZyM41RZyw/tUs7mCB6UPoIt5yzO4d+5nwLwIlnLA3YZHVQxuYPNdgkvoYmFVNkh3+enBsJyLsTTgrFF1vBz66KJEuciHIPxAOt4XMDsYl5IxFGyhvsBrIujaWYZRiDwU7mTJ205ZxHxa5QjSThC1rFxstVucor1HJLe3vQnxW699dZv3nrrrTc2/G6JzSowAO6jDWjnfhbL2EqhJ+NZgXAswomZNhVBLrQVtGGcxN5sAjZewAZKrKWKscQuooWEPwKGs/8vImYXMdsB6MYBx1Chn8DZABQoIZyG8ggFhhrMw6kETrWlpA1uzSzAsQPjESLOSc0suwh0YZxFM7+dLjhygDwHpLu723d1dc0ZE7B0xbHzKPIUcG6dxwubUQaAV9aXXoISYmsInAkcxWg9hJvUqY7wEzyX4tghd2SAgASPUGzwEQRPkSsxHgAgpkLgh3gWY/ynzHqcjHECQoGFnJ5xohjlBQjnM8pd1oOTO9iMUiCwQ77LrnoDXg6Q57709fWF/v7+ZC6AIb0oyzkO+I3cxrcxfsNFLMxm30jWsR5hBxFNmVInJOzOloM9pl5+LgyRVVbJWjZhLMjAVZMKRgvKsQJGJ4bxG5R/wXF0BpomIl6Ia+j/cXQgrGaUr6MsyoDk8NyP516aOEF667+uOIhkgOzNf4U5l9kCyoR1bWt/T4gSuf1FuyZGsSZ9jy4i62ahvYIF+7xPF1H9fbposks4abL3GreffR57G4WJUbf8ieby7AJoEqWbLUXc33Wmc/0cDLk854CWK34uueSSSy655JJLLrnkkksuueSSSy655JJLLrnkkksuueTyeyH/H+XakSKCTnoVAAAAAElFTkSuQmCC" alt="QNu Labs" style="height:22px"/>
        <div class="qnu-band-title">Weekly Marketing Report &middot; ${rptEsc(weekLabel)}</div>
      </div>
      <div class="qnu-headline">
        <span class="qnu-ink">${rptEsc(memberName)}</span><span class="qnu-orange"> &mdash; Weekly Update</span>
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
