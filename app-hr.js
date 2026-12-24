/* ═══════════════════════════════════════════════════
   HR MODULE — Job Postings + Applications
   HR posts directly to Webflow (no designer needed)
═══════════════════════════════════════════════════ */

const HR_WEBFLOW_COLLECTION = '6afec0ac4612e299b5a39967';
const HR_CAREERS_URL = 'https://staging-qnu.webflow.io/job-listings/';

let hrPosts = [], hrFilter = 'all', hrActive = null, hrPublishMode = 'draft';
let hrApplications = [], hrActiveJobId = null;
let hrEmailSettings = {};

// Department names exactly as the careers page on qnulabs.com shows them (Webflow field "Department", slug department-2).
// "Others" lets HR type any other name; that name is saved and sent to the website as it is.
const HR_DEPARTMENTS = ['Product & Engineering','Technology & Innovation','Sales & Marketing','Marketing','Corporate','Production'];
const HR_DEPT_OTHERS = 'Others';
const HR_DEPT_OLD = ['Engineering','Product','Sales','Operations','HR','Finance','Legal','Design'];   // One View's earlier list
const hrDeptKey = v => String(v || '').toLowerCase().replace(/\band\b/g, '&').replace(/[^a-z0-9&]+/g, '');
// A website name written another way ("product and engineering") becomes the website's spelling; anything else is kept as typed
function hrDeptCanon(v) {
  v = String(v || '').replace(/\s+/g, ' ').trim();
  if (!v || /^others?$/i.test(v)) return '';
  return HR_DEPARTMENTS.find(d => hrDeptKey(d) === hrDeptKey(v)) || v;
}
// Fill the Department dropdown and the "Others" box for a job (or a new one)
function hrDeptFill(value) {
  const sel = $('hrfs_department'), box = $('hrfs_department_other'), wrap = $('hrfs_dept_other_wrap');
  if (!sel) return;
  sel.innerHTML = '<option value="">Select...</option>' + HR_DEPARTMENTS.map(d => `<option value="${esc(d)}">${esc(d)}</option>`).join('') + `<option value="${HR_DEPT_OTHERS}">${HR_DEPT_OTHERS}</option>`;
  const v = hrDeptCanon(value), std = HR_DEPARTMENTS.includes(v);
  sel.value = !v ? '' : std ? v : HR_DEPT_OTHERS;
  if (box) box.value = v && !std ? v : '';
  if (wrap) wrap.style.display = v && !std ? 'block' : 'none';
}
function hrDeptToggle() {
  const sel = $('hrfs_department'), wrap = $('hrfs_dept_other_wrap'), box = $('hrfs_department_other');
  const on = sel && sel.value === HR_DEPT_OTHERS;
  if (wrap) wrap.style.display = on ? 'block' : 'none';
  if (on && box) box.focus();
}
// The department to save: a website name, or the name typed under "Others". null when "Others" is picked but nothing is typed.
function hrDeptRead() {
  const sel = ($('hrfs_department')?.value || '').trim(), typed = ($('hrfs_department_other')?.value || '').replace(/\s+/g, ' ').trim();
  if (sel !== HR_DEPT_OTHERS) return { department: sel, department_other: '' };
  if (!typed || /^others?$/i.test(typed)) return null;
  const v = hrDeptCanon(typed);
  return { department: v, department_other: HR_DEPARTMENTS.includes(v) ? '' : v };
}
const HR_WORK_MODES  = ['Onsite','Remote','Hybrid'];
const HR_EMP_TYPES   = ['Full-time','Part-time','Contract','Internship'];
// Webflow stores Work Mode and Employment Type as option IDs: show and save their names instead
const HR_WF_OPTIONS = {
  '790e2423f9b608de39dd9e713fadc31f':'Onsite', '2a32715329676fd10e5bc1ff0d72f39e':'Hybrid', '4b10b82fd5cd649b4b3ab836784eb26b':'Remote',
  'b06fb6b01a9ebe4500032563b7efe2af':'Full-time', 'efdeb734c8630c1fdb63f08a627e943d':'Part-time', 'aaeeed9e897a46860e6fa6c60d3339f9':'Contract', 'd813e4f44adb4a55eb1eca259480d2f4':'Internship'
};
const hrOpt = v => HR_WF_OPTIONS[String(v || '')] || v || '';
const hrIsOptId = v => /^[0-9a-f]{32}$/i.test(String(v || ''));


// ── Live URL preview ──────────────────────────────────────────────
function hrUpdateUrlPreview() {
  const title = $('hrfs_title')?.value || '';
  const preview = $('hrfsUrlPreview');
  if (!preview) return;
  if (!title.trim()) { preview.textContent = 'Fill in job title to preview URL'; return; }
  const slug = title.toLowerCase().trim().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
  preview.textContent = HR_CAREERS_URL + slug;
  preview.style.color = 'var(--accent)';
}


// ── Excel Template Download ───────────────────────────────────────
function hrDownloadTemplate() {
  const headers = [
    'Name (Job Title)*',
    'Job ID',
    'Department (Product & Engineering / Technology & Innovation / Sales & Marketing / Marketing / Corporate / Production, or another name)',
    'Location',
    'Work Mode (Onsite/Remote/Hybrid)',
    'Employment Type (Full-time/Part-time/Contract/Internship)',
    'Experience',
    'Short Description',
    'About the Role',
    'Responsibilities',
    'Qualifications',
    'Benefits and Culture',
    'Reports To',
    'Team Size',
    'Works With',
    'Major Requirement',
    'Closing Line',
    'Show New Badge (true/false)',
    'Posted Date (YYYY-MM-DD)'
  ];
  const sampleRow = [
    'Software Engineer, Backend',
    'QNU-0002',
    'Product & Engineering',
    'Bengaluru',
    'Onsite',
    'Full-time',
    '3-5 years',
    'Build secure backend systems at QNu Labs.',
    'QNu Labs is hiring a Backend Engineer to work on quantum-safe systems.',
    '• Design and build REST APIs • Write clean, testable code • Collaborate with product team',
    '• 3+ years backend experience • Python or Go • Experience with distributed systems',
    '• Competitive salary • Work on cutting-edge quantum tech • Great team culture',
    'VP Engineering',
    '~10 engineers',
    'Product, QA, Security',
    'Hands-on experience with cryptographic protocols is a must.',
    'We build the future of secure communications.',
    'true',
    new Date().toISOString().slice(0,10)
  ];
  const ws = XLSX.utils.aoa_to_sheet([headers, sampleRow]);
  // Style header row width
  ws['!cols'] = headers.map(() => ({ wch: 30 }));
  const _wb = {SheetNames:['Job Postings Template'], Sheets:{}};
  _wb.Sheets['Job Postings Template'] = ws;
  const _o=XLSX.write(_wb,{bookType:'xlsx',type:'binary'});
  const _b=new ArrayBuffer(_o.length), _v=new Uint8Array(_b);
  for(let i=0;i<_o.length;i++) _v[i]=_o.charCodeAt(i)&0xFF;
  const _a=document.createElement('a');
  _a.href=URL.createObjectURL(new Blob([_b],{type:'application/octet-stream'}));
  _a.download='HR_Job_Postings_Template.xlsx';
  document.body.appendChild(_a); _a.click();
  document.body.removeChild(_a);
  setTimeout(()=>URL.revokeObjectURL(_a.href),1500);
  toast('Template downloaded.');
}

// ── Bulk Upload from Excel ────────────────────────────────────────
async function hrBulkUploadExcel(input) {
  const file = input.files[0]; if (!file) return;
  input.value = '';
  const reader = new FileReader();
  reader.onload = async function(e) {
    try {
      const wb = XLSX.read(e.target.result, {type:'binary'});
      const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], {defval:''});
      if (!rows.length) { toast('No data found in file.','error'); return; }
      hrShowBulkPreview(rows);
    } catch(err) { toast('Could not read file: '+err.message,'error'); }
  };
  reader.readAsBinaryString(file);
}

function hrParseBulkRow(row) {
  const get = (keys) => {
    for (const k of keys) {
      const v = row[k] || row[k.toLowerCase()] || row[k.replace(/[^a-zA-Z]/g,'').toLowerCase()];
      if (v !== undefined && v !== '') return String(v).trim();
    }
    return '';
  };
  return {
    title:              get(['Name (Job Title)*','Name','Job Title','Title','name']),
    job_id:             get(['Job ID','job_id','JobID']),
    department:         hrDeptCanon(get(['Department (Product & Engineering / Technology & Innovation / Sales & Marketing / Marketing / Corporate / Production, or another name)','Department','department'])),
    location:           get(['Location','location']),
    work_mode:          get(['Work Mode (Onsite/Remote/Hybrid)','Work Mode','work_mode','WorkMode']),
    employment_type:    get(['Employment Type (Full-time/Part-time/Contract/Internship)','Employment Type','employment_type']),
    experience:         get(['Experience','experience']),
    short_description:  get(['Short Description','short_description','ShortDescription']),
    about_the_role:     get(['About the Role','about_the_role','About']),
    responsibilities:   get(['Responsibilities','responsibilities']),
    qualifications:     get(['Qualifications','qualifications']),
    benefits_and_culture: get(['Benefits and Culture','benefits_and_culture','Benefits']),
    reports_to:         get(['Reports To','reports_to']),
    team_size:          get(['Team Size','team_size']),
    works_with:         get(['Works With','works_with']),
    major_requirement:  get(['Major Requirement','major_requirement']),
    closing_line:       get(['Closing Line','closing_line']),
    show_new_badge:     get(['Show New Badge (true/false)','Show New Badge','show_new_badge']) === 'true',
    posted_date:        get(['Posted Date (YYYY-MM-DD)','Posted Date','posted_date']) || new Date().toISOString(),
    slug:               slugify(get(['Name (Job Title)*','Name','Title','name'])),
    submitted_by:       SESSION?.user_id,
    submitted_by_name:  SESSION?.full_name||SESSION?.email,
    posted_to_webflow:  false, hr_approved:false, designer_approved:false
  };
}

function hrShowBulkPreview(rows) {
  const parsed = rows.map(hrParseBulkRow).filter(r => r.title);
  if (!parsed.length) { toast('No valid rows found. Make sure "Name (Job Title)*" column is filled.','error'); return; }

  const overlay = document.createElement('div');
  overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.6);z-index:99999;display:flex;align-items:center;justify-content:center;padding:20px';
  overlay.innerHTML = `<div style="background:var(--surface);border-radius:14px;max-width:960px;width:100%;max-height:88vh;display:flex;flex-direction:column;box-shadow:0 8px 40px rgba(0,0,0,0.3)">
    <div style="padding:18px 24px;border-bottom:1px solid var(--border);display:flex;align-items:center;justify-content:space-between;flex-shrink:0">
      <div>
        <div style="font-size:15px;font-weight:700">Bulk Upload Preview</div>
        <div style="font-size:12px;color:var(--muted)">${parsed.length} job posting(s) found — select which to import</div>
      </div>
      <button onclick="this.closest('[style*=fixed]').remove()" style="background:none;border:none;font-size:20px;cursor:pointer;color:var(--muted)">✕</button>
    </div>
    <div style="padding:12px 24px;border-bottom:1px solid var(--border);display:flex;align-items:center;gap:12px;flex-shrink:0">
      <label style="display:flex;align-items:center;gap:6px;font-size:13px;cursor:pointer;font-weight:600">
        <input type="checkbox" id="hrBulkSelectAll" onchange="document.querySelectorAll('.hr-bulk-chk').forEach(c=>c.checked=this.checked);hrBulkUpdateCount()" checked/>
        Select All
      </label>
      <span style="font-size:12px;color:var(--muted)" id="hrBulkSelectedCount">${parsed.length} of ${parsed.length} selected</span>
    </div>
    <div style="overflow-y:auto;flex:1;padding:0 24px 8px">
      <table style="margin-top:8px">
        <thead><tr>
          <th style="width:36px"><input type="checkbox" checked disabled style="opacity:0.3"/></th>
          <th>#</th><th>Title</th><th>Job ID</th><th>Dept</th><th>Location</th>
          <th>Work Mode</th><th>Type</th>
        </tr></thead>
        <tbody>${parsed.map((r,i) => `<tr>
          <td><input type="checkbox" class="hr-bulk-chk" data-idx="${i}" checked onchange="hrBulkUpdateCount()"/></td>
          <td class="td-num">${i+1}</td>
          <td style="font-weight:700;max-width:200px">${esc(r.title)}</td>
          <td style="font-size:12px">${esc(r.job_id||'-')}</td>
          <td style="font-size:12px">${esc(r.department||'-')}</td>
          <td style="font-size:12px">${esc(r.location||'-')}</td>
          <td style="font-size:12px">${esc(r.work_mode||'-')}</td>
          <td style="font-size:12px">${esc(r.employment_type||'-')}</td>
        </tr>`).join('')}</tbody>
      </table>
    </div>
    <div style="padding:14px 24px;border-top:1px solid var(--border);display:flex;justify-content:flex-end;gap:10px;flex-shrink:0">
      <button onclick="this.closest('[style*=fixed]').remove()" class="btn btn-secondary">Cancel</button>
      <button onclick="hrImportBulk(this)" class="btn btn-primary">Import Selected</button>
    </div>
  </div>`;
  overlay._parsedRows = parsed;
  overlay.onclick = e => { if(e.target===overlay) overlay.remove(); };
  document.body.appendChild(overlay);
}

function hrBulkUpdateCount() {
  const all = document.querySelectorAll('.hr-bulk-chk');
  const checked = document.querySelectorAll('.hr-bulk-chk:checked');
  const countEl = document.getElementById('hrBulkSelectedCount');
  if (countEl) countEl.textContent = checked.length + ' of ' + all.length + ' selected';
  const selectAll = document.getElementById('hrBulkSelectAll');
  if (selectAll) selectAll.checked = checked.length === all.length;
}

async function hrImportBulk(btn) {
  const overlay = btn.closest('[style*=fixed]');
  const allRows = overlay._parsedRows;
  if (!allRows?.length) return;
  // Only import checked rows
  const checked = Array.from(overlay.querySelectorAll('.hr-bulk-chk:checked')).map(c=>parseInt(c.dataset.idx));
  const rows = allRows.filter((_,i)=>checked.includes(i));
  if (!rows.length) { toast('Please select at least one row to import.','error'); return; }
  btn.disabled = true;
  let done = 0, errors = 0;
  btn.textContent = `Importing 0/${rows.length}...`;
  for (const row of rows) {
    try {
      await dbInsert('hr_posts', row);
      done++;
    } catch(e) {
      console.error('Import row failed:', e.message);
      errors++;
    }
    btn.textContent = `Importing ${done+errors}/${rows.length}...`;
  }
  overlay.remove();
  toast(`${done} job posting(s) imported${errors?' ('+errors+' failed)':''}.`);
  await loadHR();
}


// ── Table bulk action helpers ─────────────────────────────────────

function hrToggleMultiSelect() {
  window._hrMultiSelect = !window._hrMultiSelect;
  renderHRTable();
}

function hrUpdateBulkBar() {
  const checked = document.querySelectorAll('.hr-row-chk:checked');
  const all = document.querySelectorAll('.hr-row-chk');
  const bar = document.getElementById('hrBulkBar');
  const count = document.getElementById('hrBulkCount');
  const selectAll = document.getElementById('hrSelectAll');
  if (bar) bar.style.display = checked.length ? 'flex' : 'none';
  if (count) count.textContent = checked.length + ' selected';
  if (selectAll) selectAll.checked = checked.length === all.length && all.length > 0;
}

async function hrBulkPublish(mode) {
  const checked = Array.from(document.querySelectorAll('.hr-row-chk:checked'));
  if (!checked.length) return;
  const ids = checked.map(c => c.dataset.id);
  const posts = hrPosts.filter(p => ids.includes(String(p.id)));
  if (!(await cConfirm(`Post <strong>${posts.length}</strong> job posting(s) as <strong>${mode==='live'?'Live':'Draft'}</strong> to Webflow?`, 'Post', '#3B82F6'))) return;
  let done=0, errors=0;
  toast(`Posting ${posts.length} job(s)...`);
  for (const post of posts) {
    try {
      hrActive = post;
      hrPublishMode = mode;
      await hrPost();
      done++;
    } catch(e) {
      errors++;
      console.error('Bulk post failed:', post.title, e.message);
    }
  }
  hrActive = null;
  toast(`${done} posted${errors?' ('+errors+' failed)':''}.`);
  await loadHR();
}

async function hrBulkDelete() {
  const checked = Array.from(document.querySelectorAll('.hr-row-chk:checked'));
  if (!checked.length) return;
  const ids = checked.map(c => c.dataset.id);
  const posts = hrPosts.filter(p => ids.includes(String(p.id)));
  if (!(await cConfirm(`Delete <strong>${posts.length}</strong> job posting(s)?<br><span style="font-size:12px;color:var(--muted)">This cannot be undone.</span>`, 'Delete', '#DC2626'))) return;
  let done=0;
  for (const post of posts) {
    try {
      const keepsLink = hrPosts.some(p => !posts.includes(p) && p.webflow_item_id === post.webflow_item_id);
      if (post.webflow_item_id && !keepsLink) {
        await fetch(WEBFLOW_EDGE,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+SUPA_KEY,apikey:SUPA_KEY},
          body:JSON.stringify({action:'delete',item_id:post.webflow_item_id,collection:HR_WEBFLOW_COLLECTION,row:post})}).catch(()=>{});
      }
      await sbFetch('hr_posts?id=eq.'+post.id,{method:'DELETE'});
      done++;
    } catch(e) { console.error('Bulk delete failed:', e.message); }
  }
  toast(done+' job posting(s) deleted.');
  await loadHR();
}

// ── Load ──────────────────────────────────────────────────────────
async function loadHR() {
  const c=$('hrTable');
  if(c) c.innerHTML='<div class="loading-row"><span class="spinner"></span> Loading...</div>';
  try {
    hrPosts = await sbFetch('hr_posts?order=created_at.desc&select=*') || [];
    renderHRStats();
    renderHRTable();
    hrStartAutoSync();
    await hrSyncFromWebflow();
  } catch(e) {
    if(c) c.innerHTML=`<div class="empty-state"><div class="empty-title">Could not load</div><div class="empty-sub">${esc(e.message)}</div></div>`;
  }
}

// ── Sync with Webflow ─────────────────────────────────────────────
// Two-way reconcile: (1) jobs created or published directly in Webflow are ADDED here,
// (2) live/draft status is refreshed. Runs on opening the module, every 3 minutes while
// the HR page is open, when the browser tab is focused again, and from the Sync button.
let _hrSyncBusy = false, _hrLastSync = null, _hrSyncErr = '', _hrAutoTimer = null;
let _hrWfDept = {}, _hrDeptDiff = -1;   // Webflow item id → department on the careers page

function hrFromWebflowItem(it) {
  const f = it.fields || {};
  const t = v => { if (v == null) return ''; if (typeof v === 'object') return v.name || v.url || ''; v = String(v); if (HR_WF_OPTIONS[v]) return HR_WF_OPTIONS[v]; return /^[0-9a-f]{24}$/i.test(v) || hrIsOptId(v) ? '' : v; };
  const live = !it.isDraft && !!it.lastPublished;
  return {
    title: t(f.name) || it.name || 'Untitled job', slug: t(f.slug) || it.slug || slugify(t(f.name)),
    job_id: t(f['job-id']), department: hrDeptCanon(t(f['department-2']) || t(f.department)), location: t(f.location), work_mode: t(f['work-mode']),
    employment_type: t(f['employment-type']), experience: t(f.experience), short_description: t(f['short-description']),
    about_the_role: t(f['about-the-role']), responsibilities: t(f.responsibilities), qualifications: t(f.qualifications),
    benefits_and_culture: t(f['benefits-and-culture']), reports_to: t(f['reports-to']), team_size: t(f['team-size']),
    works_with: t(f['works-with']), major_requirement: t(f['major-requirement']), closing_line: t(f['closing-line']),
    show_new_badge: !!f['show-new-badge'], posted_date: t(f['posted-date']) || it.lastPublished || new Date().toISOString(),
    apply_link: t(f['apply-link']),
    submitted_by: SESSION?.user_id, submitted_by_name: 'Imported from Webflow',
    posted_to_webflow: true, webflow_item_id: it.id, webflow_status: live ? 'live' : 'draft', hr_approved: true, designer_approved: true
  };
}

function hrSyncUI(msg, isErr) {
  const el = $('hrSyncStatus'); if (!el) return;
  el.textContent = msg; el.style.color = isErr ? '#DC2626' : 'var(--muted)';
  const b = $('hrSyncBtn'); if (b) b.disabled = _hrSyncBusy;
}

async function hrSyncFromWebflow(manual) {
  if (_hrSyncBusy) { if (manual) toast('A sync is already running…'); return; }
  _hrSyncBusy = true; hrSyncUI('Syncing with Webflow…');
  let changed = 0, added = 0, failed = 0, unlinked = 0;
  try {
    // start from the latest rows in the database, not from when this page was opened (another person may have synced since)
    if (!hrActive) { try { hrPosts = await sbFetch('hr_posts?order=created_at.desc&select=*') || hrPosts; } catch (_) {} }
    const r = await fetch(WEBFLOW_EDGE, {
      method:'POST',
      headers:{'Content-Type':'application/json',Authorization:'Bearer '+SUPA_KEY,apikey:SUPA_KEY},
      body:JSON.stringify({action:'list', collection:HR_WEBFLOW_COLLECTION})
    });
    const d = await r.json();
    if (!d.success) throw new Error(d.error||'Webflow list failed');
    const norm = t => String(t||'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
    const byId = {}, bySlug = {}, byName = {};
    d.items.forEach(it => { byId[it.id]=it; if(it.slug) bySlug[it.slug]=it; if(it.name) byName[norm(it.name)]=it; });
    const matched = new Set();
    let removedDup = 0;
    // (0) the same Webflow job linked to more than one row here: keep one row, remove the extra rows from One View only
    //     (never from Webflow). Keeps the row created in One View, otherwise the oldest.
    const canFix = ['admin','hr','cmo'].includes(String(SESSION?.role||'').toLowerCase());
    if (canFix) {
      const groups = {};
      hrPosts.forEach(p => { if (p.webflow_item_id) (groups[p.webflow_item_id] = groups[p.webflow_item_id] || []).push(p); });
      for (const g of Object.values(groups)) {
        if (g.length < 2) continue;
        g.sort((x, y) => ((x.submitted_by_name === 'Imported from Webflow') - (y.submitted_by_name === 'Imported from Webflow')) || String(x.created_at).localeCompare(String(y.created_at)));
        for (const dup of g.slice(1)) {
          try { await sbFetch('hr_posts?id=eq.' + dup.id, { method: 'DELETE' }); hrPosts = hrPosts.filter(p => p !== dup); removedDup++; } catch (_) {}
        }
      }
    }
    // (2) refresh status of jobs we already have: first by their linked Webflow ID, then by slug or title for unlinked rows
    const pairs = [];
    for (const p of hrPosts) { const it = p.webflow_item_id && byId[p.webflow_item_id]; if (it) { pairs.push([p, it]); matched.add(it.id); } }
    for (const p of hrPosts) {
      if (pairs.some(x => x[0] === p)) continue;
      let it = bySlug[slugify(p.title||'')] || byName[norm(p.title)];
      if (it && matched.has(it.id)) it = null;           // already linked to another row: do not link a second one
      if (it) { pairs.push([p, it]); matched.add(it.id); continue; }
      // removed in Webflow: only unlink on a manual sync, so a job posted a moment ago is never mistaken for a missing one
      if (manual && p.webflow_item_id && p.posted_to_webflow) {
        try { const w = { posted_to_webflow:false, webflow_status:null, webflow_item_id:null }; await dbUpdate('hr_posts', p.id, w); Object.assign(p, w); unlinked++; } catch(_) {}
      }
    }
    for (const [p, it] of pairs) {
      if (it.isArchived) continue;
      const live = !it.isDraft && !!it.lastPublished;
      const want = { posted_to_webflow:true, webflow_item_id:it.id, webflow_status: live?'live':'draft' };
      const fresh = hrFromWebflowItem(it);
      // fill fields that are empty here (or still hold a Webflow option code) from Webflow; never overwrite what HR typed
      // Department: One View takes the website's value when it has none, or still has one of One View's old built-in names
      // (Engineering, Product, Sales, ...). A website name or a name typed under Others in One View is never overwritten.
      const curDept = hrDeptCanon(p.department);
      let dept = curDept;
      if (fresh.department && fresh.department !== curDept && (!curDept || HR_DEPT_OLD.includes(curDept))) dept = fresh.department;
      if (dept !== (p.department || '')) { want.department = dept; want.department_other = HR_DEPARTMENTS.includes(dept) ? '' : dept; }
      if ((!p.work_mode || hrIsOptId(p.work_mode)) && fresh.work_mode) want.work_mode = fresh.work_mode;
      if ((!p.employment_type || hrIsOptId(p.employment_type)) && fresh.employment_type) want.employment_type = fresh.employment_type;
      if (Object.keys(want).some(k => p[k] !== want[k])) {
        try { await dbUpdate('hr_posts', p.id, want); Object.assign(p, want); changed++; } catch(_) {}
      }
    }
    // (1) add jobs that exist in Webflow but not here
    for (const it of d.items) {
      if (matched.has(it.id) || it.isArchived) continue;
      if (hrPosts.some(p => p.webflow_item_id === it.id)) continue;
      try { await dbInsert('hr_posts', hrFromWebflowItem(it)); added++; }
      catch (e) { if (/duplicate key|23505/i.test(e.message)) continue;      // another tab or user imported it a moment ago
        failed++; console.warn('HR import from Webflow failed for', it.name, e.message); }
    }
    if (added || removedDup) hrPosts = await sbFetch('hr_posts?order=created_at.desc&select=*') || hrPosts;
    _hrWfDept = {}; d.items.forEach(it => { _hrWfDept[it.id] = hrFromWebflowItem(it).department || ''; });
    const deptDiff = hrPosts.filter(p => p.webflow_item_id && _hrWfDept[p.webflow_item_id] && _hrWfDept[p.webflow_item_id] !== (p.department || '')).length;
    if (deptDiff !== _hrDeptDiff) { _hrDeptDiff = deptDiff; renderHRTable(); }
    _hrLastSync = new Date(); _hrSyncErr = failed ? `${failed} job(s) could not be imported` : '';
    const parts = [added && `${added} new`, changed && `${changed} updated`, unlinked && `${unlinked} removed in Webflow`, removedDup && `${removedDup} duplicate${removedDup === 1 ? '' : 's'} removed`].filter(Boolean);
    hrSyncUI(`Webflow sync ${_hrLastSync.toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit'})}${parts.length ? ' · ' + parts.join(', ') : ' · up to date'}${_hrSyncErr ? ' · ' + _hrSyncErr : ''}`, !!_hrSyncErr);
    if (manual) toast(parts.length ? `Webflow sync: ${parts.join(', ')}.` : 'Already in sync with Webflow.', failed ? 'error' : 'success');
    else if (added) toast(`${added} new job posting(s) found in Webflow and added.`);
  } catch(e) {
    console.warn('HR Webflow sync failed:', e.message);
    _hrSyncErr = e.message; hrSyncUI('Webflow sync failed: ' + e.message, true);
    if (manual) toast('Webflow sync failed: '+e.message,'error');
  }
  _hrSyncBusy = false; hrSyncUI($('hrSyncStatus')?.textContent || '', !!_hrSyncErr);
  if (manual || added || changed || unlinked || removedDup) { renderHRStats(); renderHRTable(); }
}

// Keep the list fresh without anyone clicking: every 3 minutes while HR is open, and when the tab is focused again
function hrStartAutoSync() {
  if (_hrAutoTimer) return;
  const active = () => document.visibilityState === 'visible' && $('pg-hr')?.classList.contains('active');
  _hrAutoTimer = setInterval(() => { if (active() && !hrActive) hrSyncFromWebflow(false); }, 180000);
  document.addEventListener('visibilitychange', () => { if (active() && !hrActive && (!_hrLastSync || Date.now() - _hrLastSync > 60000)) hrSyncFromWebflow(false); });
}

async function hrUnpublishOne(p) {
  if (p.webflow_item_id) {
    const r = await fetch(WEBFLOW_EDGE,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+SUPA_KEY,apikey:SUPA_KEY},
      body:JSON.stringify({action:'unpublish',item_id:p.webflow_item_id,collection:HR_WEBFLOW_COLLECTION,row:p})});
    const d = await r.json();
    if (!d.success) throw new Error(d.error||'Webflow rejected the unpublish.');
  }
  await dbUpdate('hr_posts', p.id, {posted_to_webflow:false, webflow_status:null});
  p.posted_to_webflow=false; p.webflow_status=null;
}

async function hrUnpublishRow(id, e) {
  if (e) e.stopPropagation();
  const p = hrPosts.find(x=>String(x.id)===String(id)); if (!p) return;
  if (!(await cConfirm('Unpublish "'+esc(p.title)+'" from the website?<br><span style="font-size:12px;color:var(--muted)">It will be taken off the careers page. You can re-publish later.</span>','Unpublish','#DC2626'))) return;
  try {
    await hrUnpublishOne(p);
    toast('Job unpublished.');
    logActivity('unpublished','HR job unpublished',p.id,p.title);
    renderHRStats(); renderHRTable();
  } catch(err) { toast('Error: '+err.message,'error'); }
}

async function hrBulkUnpublish() {
  const ids=[...document.querySelectorAll('.hr-row-chk:checked')].map(c=>c.dataset.id);
  const targets=ids.map(id=>hrPosts.find(x=>String(x.id)===String(id))).filter(p=>p&&p.posted_to_webflow);
  if (!targets.length) { toast('None of the selected jobs are published.','error'); return; }
  if (!(await cConfirm('Unpublish '+targets.length+' job(s) from the website?','Unpublish','#DC2626'))) return;
  let ok=0, fail=0;
  for (const p of targets) { try { await hrUnpublishOne(p); ok++; } catch(_) { fail++; } }
  toast(`Unpublished ${ok}${fail?`, ${fail} failed`:''}.`, fail?'error':undefined);
  renderHRStats(); renderHRTable();
}

function renderHRStats() {
  const s=(id,v)=>{const el=$(id);if(el)el.textContent=v;};
  s('hrs0', hrPosts.length);
  s('hrs1', hrPosts.filter(p=>p.posted_to_webflow&&p.webflow_status==='live').length);
  s('hrs2', hrPosts.filter(p=>p.posted_to_webflow&&p.webflow_status!=='live').length);
  s('hrs3', hrPosts.filter(p=>!p.posted_to_webflow).length);
}

function hrGetStatus(p) {
  if (p.posted_to_webflow && p.webflow_status==='live') return 'live';
  if (p.posted_to_webflow) return 'draft';
  if (p.webflow_item_id) return 'unpublished';
  return 'draft-local';
}

function hrStatusBadge(s) {
  const map = {
    'live':         { label:'● Live',        color:'#059669', bg:'#D1FAE5' },
    'draft':        { label:'◉ Draft',       color:'#D97706', bg:'#FEF3C7' },
    'unpublished':  { label:'↓ Unpublished', color:'#6B7280', bg:'#F3F4F6' },
    'draft-local':  { label:' Not Posted',  color:'#3B82F6', bg:'#EFF6FF' },
  };
  const st = map[s] || map['draft-local'];
  return `<span style="background:${st.bg};color:${st.color};border:1px solid ${st.color}44;border-radius:12px;padding:3px 10px;font-size:11px;font-weight:700">${st.label}</span>`;
}

function renderHRTable() {
  const c=$('hrTable'); if(!c) return;
  const role = SESSION?.role;
  const isHR = role==='hr'||role==='admin';

  const filterMap = {
    live:   p=>p.posted_to_webflow&&p.webflow_status==='live',
    draft:  p=>p.posted_to_webflow&&p.webflow_status!=='live',
    local:  p=>!p.posted_to_webflow
  };
  const rows = hrFilter==='all' ? hrPosts : hrPosts.filter(filterMap[hrFilter]||Boolean);

  if (!rows.length) {
    c.innerHTML='<div class="empty-state"><div class="empty-icon"></div><div class="empty-title">No job postings yet</div><div class="empty-sub">Click "+ New Job Posting" to create one.</div></div>';
    return;
  }

  const multiOn = window._hrMultiSelect === true;
  let h=`<div style="display:flex;align-items:center;gap:10px;margin-bottom:10px;flex-wrap:wrap">
    <button onclick="hrToggleMultiSelect()" class="btn btn-secondary btn-sm" id="hrMultiSelectBtn">
      ${multiOn ? '✕ Exit Multi-Select' : ' Multi Select'}
    </button>
    <button onclick="hrSyncFromWebflow(true)" class="btn btn-secondary btn-sm" title="Pull live/draft status from Webflow">⟳ Sync with Webflow</button>
    ${multiOn ? `
    <label style="display:flex;align-items:center;gap:6px;font-size:12px;cursor:pointer;font-weight:600">
      <input type="checkbox" id="hrSelectAll" onchange="document.querySelectorAll('.hr-row-chk').forEach(c=>c.checked=this.checked);hrUpdateBulkBar()"/>
      Select All
    </label>
    <div id="hrBulkBar" style="display:none;align-items:center;gap:8px">
      <span id="hrBulkCount" style="font-size:12px;color:var(--muted)"></span>
      <button onclick="hrBulkPublish('draft')" class="btn btn-secondary btn-sm">Save as Draft</button>
      <button onclick="hrBulkPublish('live')" class="btn btn-primary btn-sm">Publish Live</button>
      <button onclick="hrBulkUnpublish()" class="btn btn-secondary btn-sm">Unpublish</button>
      <button onclick="hrBulkDelete()" class="btn btn-sm" style="background:#DC2626;color:#fff">Delete</button>
    </div>` : ''}
  </div>`;
  h+=`<table><thead><tr>${multiOn?'<th style="width:36px"></th>':''}<th>#</th><th>Job Title</th><th>Dept</th><th>Location</th><th>Work Mode</th><th>Type</th><th>Posted</th><th>Status</th><th>Applications</th><th>Actions</th></tr></thead><tbody>`;
  rows.forEach((p,i)=>{
    const st=hrGetStatus(p);
    const appCount = hrApplications.filter(a=>a.webflow_item_id===p.webflow_item_id||a.job_title===p.title).length;
    h+=`<tr data-hrid="${p.id}" style="cursor:pointer">
      ${multiOn?`<td><input type="checkbox" class="hr-row-chk" data-id="${p.id}" onchange="hrUpdateBulkBar()" onclick="event.stopPropagation()"/></td>`:''}
      <td class="td-num">${i+1}</td>
      <td style="font-weight:700">${esc(p.title||'-')}</td>
      <td style="font-size:12px">${esc(p.department||'-')}${(() => { const w = p.webflow_item_id && _hrWfDept[p.webflow_item_id]; return w && w !== (p.department || '') ? `<div style="font-size:10.5px;color:#B45309;margin-top:2px" title="The careers page shows a different department. Post the job to Webflow again to update the website, or choose ${esc(w)} here.">Website: ${esc(w)}</div>` : ''; })()}</td>
      <td style="font-size:12px">${esc(p.location||'-')}</td>
      <td style="font-size:12px">${esc(hrOpt(p.work_mode)||'-')}</td>
      <td style="font-size:12px">${esc(hrOpt(p.employment_type)||'-')}</td>
      <td style="font-size:12px;color:var(--muted)">${formatDate(p.posted_date||p.created_at)}</td>
      <td>${hrStatusBadge(st)}</td>
      <td><button onclick="hrViewApplications('${p.id}',event)" class="btn btn-secondary btn-xs"${appCount?'':' style="color:var(--muted)"'}>
        ${appCount?' '+appCount+' application'+(appCount!==1?'s':'') : '0 applications'}
      </button></td>
      <td><div style="display:flex;gap:6px">
        <button onclick="openHRModal('${p.id}',event)" class="btn btn-primary btn-xs">Edit & Post</button>
        ${st==='live'||st==='draft'?`<button onclick="hrUnpublishRow('${p.id}',event)" class="btn btn-secondary btn-xs">Unpublish</button>`:''}
        <button onclick="hrDeletePost('${p.id}',event)" class="btn btn-secondary btn-xs" style="color:var(--accent)">Delete</button>
      </div></td>
    </tr>`;
  });
  h+='</tbody></table>';
  c.innerHTML=h;
}

// ── Applications ──────────────────────────────────────────────────
async function hrLoadApplications() {
  try {
    hrApplications = await sbFetch('job_applications?order=applied_at.desc&select=*') || [];
    renderHRTable();
  } catch(_) {}
}

async function hrViewApplications(jobId, e) {
  if(e) e.stopPropagation();
  const post = hrPosts.find(p=>String(p.id)===String(jobId));
  if (!post) return;
  hrActiveJobId = jobId;
  const apps = hrApplications.filter(a=>a.job_title===post.title||a.webflow_item_id===post.webflow_item_id);

  const overlay = document.createElement('div');
  overlay.style.cssText='position:fixed;inset:0;background:var(--bg);z-index:99999;display:flex;flex-direction:column;overflow:hidden';
  overlay.innerHTML=`<div style="display:flex;flex-direction:column;height:100%">
    <div style="padding:14px 24px;border-bottom:1px solid var(--border);display:flex;align-items:center;justify-content:space-between;background:var(--surface);flex-shrink:0">
      <div style="display:flex;align-items:center;gap:12px">
        <button onclick="this.closest('[style*=fixed]').remove()" class="fs-back">← Back</button>
        <div>
          <div style="font-size:15px;font-weight:700">Applications — ${esc(post.title)}</div>
          <div style="font-size:12px;color:var(--muted)">${apps.length} application(s) received</div>
        </div>
      </div>
      <button onclick="hrExportApplications('${esc(post.title)}')" class="btn btn-secondary btn-sm">Export Excel</button>
    </div>
    <div style="flex:1;overflow-y:auto;padding:20px 24px">
      ${ (function(){
        if(!apps.length) return '<div class="empty-state"><div class="empty-icon"></div><div class="empty-title">No applications yet</div><div class="empty-sub">Applications submitted via the careers page will appear here.</div></div>';
        return '<table><thead><tr><th>#</th><th>Name</th><th>Email</th><th>Phone</th><th>Location</th><th>Notice</th><th>Current CTC</th><th>Expected CTC</th><th>LinkedIn</th><th>Applied</th><th>Resume</th></tr></thead><tbody>'
          + apps.map((a,i)=>'<tr>'
            +'<td class="td-num">'+(i+1)+'</td>'
            +'<td style="font-weight:600">'+esc(a.full_name||'-')+'</td>'
            +'<td><a href="mailto:'+esc(a.email||'')+'" style="color:var(--accent)">'+esc(a.email||'-')+'</a></td>'
            +'<td>'+esc(a.phone||'-')+'</td>'
            +'<td>'+esc(a.location||'-')+'</td>'
            +'<td>'+esc(a.notice_period||'-')+'</td>'
            +'<td>'+esc(a.current_ctc||'-')+'</td>'
            +'<td>'+esc(a.expected_ctc||'-')+'</td>'
            +'<td>'+(a.linkedin?'<a href="'+esc(a.linkedin)+'" target="_blank" style="color:var(--accent);font-size:12px">LinkedIn</a>':'—')+'</td>'
            +'<td style="font-size:11px;color:var(--muted)">'+formatDate(a.applied_at)+'</td>'
            +'<td>'+(a.resume_url?'<a href="'+esc(a.resume_url)+'" target="_blank" class="btn btn-secondary btn-xs">View CV</a>':'—')+'</td>'
          +'</tr>').join('')
          +'</tbody></table>';
      })() }
    </div>
  </div>`;
  document.body.appendChild(overlay);
}

function hrExportApplications(jobTitle) {
  const apps = hrApplications.filter(a=>a.job_title===jobTitle);
  if(!apps.length){toast('No applications to export','error');return;}
  const rows=apps.map(a=>({'Job':a.job_title||'','Name':a.full_name||'','Email':a.email||'','Phone':a.phone||'','Location':a.location||'','Notice Period':a.notice_period||'','Current CTC':a.current_ctc||'','Expected CTC':a.expected_ctc||'','LinkedIn':a.linkedin||'','Cover Note':a.cover_note||'','Resume':a.resume_url||'','Applied':formatDate(a.applied_at)}));
  const ws=XLSX.utils.json_to_sheet(rows);
  const _wb={SheetNames:['Applications'],Sheets:{}}; _wb.Sheets['Applications']=ws;
  const _o=XLSX.write(_wb,{bookType:'xlsx',type:'binary'}),_b=new ArrayBuffer(_o.length),_v=new Uint8Array(_b);
  for(let i=0;i<_o.length;i++) _v[i]=_o.charCodeAt(i)&0xFF;
  const _a=document.createElement('a'); _a.href=URL.createObjectURL(new Blob([_b],{type:'application/octet-stream'})); _a.download=jobTitle.replace(/[^a-z0-9]/gi,'_').slice(0,40)+'_Applications.xlsx';
  document.body.appendChild(_a); _a.click(); document.body.removeChild(_a); setTimeout(()=>URL.revokeObjectURL(_a.href),1500);
  toast('Applications exported.');
}

// ── Open/Edit Modal ───────────────────────────────────────────────
async function openHRModal(id, e) {
  if(e) e.stopPropagation();
  const post = hrPosts.find(p=>String(p.id)===String(id));
  if (!post) return;
  hrActive = post;

  // Fill all fields
  const set=(id,v)=>{const el=$(id);if(el)el.value=v||'';};
  const setRich=(id,v)=>{const el=$(id);if(el)el.innerHTML=v||'';};
  const setChk=(id,v)=>{const el=$(id);if(el)el.checked=!!v;};

  set('hrfs_title',       post.title);
  set('hrfs_job_id',      post.job_id);
  hrDeptFill(post.department);
  const siteDept = post.webflow_item_id && _hrWfDept[post.webflow_item_id], hint = $('hrfs_dept_site');
  if (hint) { hint.textContent = siteDept && siteDept !== (post.department || '') ? 'The careers page shows ' + siteDept + '. Posting this job again updates the website.' : ''; hint.style.display = hint.textContent ? 'block' : 'none'; }
  set('hrfs_location',    post.location);
  set('hrfs_work_mode',   hrOpt(post.work_mode));
  set('hrfs_emp_type',    hrOpt(post.employment_type));
  set('hrfs_experience',  post.experience);
  set('hrfs_short_desc',  post.short_description);
  set('hrfs_reports_to',  post.reports_to);
  set('hrfs_team_size',   post.team_size);
  set('hrfs_works_with',  post.works_with);
  set('hrfs_closing',     post.closing_line);
  setRich('hrfs_major_req', post.major_requirement||'');
  set('hrfs_posted_date', dateInput(post.posted_date));
  setChk('hrfs_new_badge', post.show_new_badge);
  setRich('hrfs_about',          post.about_the_role||'');
  setRich('hrfs_responsibilities', post.responsibilities||'');
  setRich('hrfs_qualifications',   post.qualifications||'');
  setRich('hrfs_benefits',         post.benefits_and_culture||'');

  // Post section state
  const st = hrGetStatus(post);
  const isLive = st==='live';
  const postBtn=$('hrfsPostBtn');
  if(postBtn){
    postBtn.disabled = isLive;
    postBtn.textContent = isLive?'Live on Webflow': (post.webflow_item_id?'Re-publish to Webflow':'Post to Webflow');
  }
  const unpBtn=$('hrfsUnpublishBtn');
  if(unpBtn) unpBtn.style.display = isLive?'inline-flex':'none';
  const result=$('hrfsPostResult');
  if(result){
    result.textContent = st==='live'?'✓ Live on website.':st==='draft'?'✓ Saved as draft.':st==='unpublished'?'Currently unpublished.':'';
    result.style.color = st==='live'?'var(--green)':st==='draft'?'var(--yellow)':'var(--muted)';
  }
  hrSelectPublish('draft');

  $('hrFS').classList.add('show');
  document.body.style.overflow='hidden';
}

function closeHRFS() {
  $('hrFS').classList.remove('show');
  document.body.style.overflow='';
  hrActive=null;
  loadHR();
  hrLoadApplications();
}

// ── Save edits ────────────────────────────────────────────────────
let _hrSaving = false;
async function hrSaveEdits(quiet) {
  if (_hrSaving) return false;                      // a second click while the first save is still running
  _hrSaving = true;
  try { return await hrSaveEditsInner(quiet); } finally { _hrSaving = false; }
}
async function hrSaveEditsInner(quiet) {
  const get=(id)=>$(id)?.value?.trim()||'';
  const getRich=(id)=>$(id)?.innerHTML||'';
  const title = get('hrfs_title');
  if (!title) { toast('Job title is required.','error'); return false; }

  const dept = hrDeptRead();
  if (!dept) { toast('You chose Others under Department: type the department name.','error'); $('hrfs_department_other')?.focus(); return false; }
  const data = {
    title,
    job_id:          get('hrfs_job_id'),
    department:      dept.department,
    department_other: dept.department_other,
    location:        get('hrfs_location'),
    work_mode:       get('hrfs_work_mode')||'Onsite',
    employment_type: get('hrfs_emp_type')||'Full-time',
    experience:      get('hrfs_experience'),
    short_description: get('hrfs_short_desc'),
    about_the_role:    getRich('hrfs_about'),
    responsibilities:  getRich('hrfs_responsibilities'),
    qualifications:    getRich('hrfs_qualifications'),
    benefits_and_culture: getRich('hrfs_benefits'),
    reports_to:      get('hrfs_reports_to'),
    team_size:       get('hrfs_team_size'),
    works_with:      get('hrfs_works_with'),
    closing_line:    get('hrfs_closing'),
    major_requirement: getRich('hrfs_major_req'),
    posted_date:     get('hrfs_posted_date')||new Date().toISOString(),
    show_new_badge:  !!$('hrfs_new_badge')?.checked,
    slug:            slugify(title),
  };

  try {
    if (!hrActive) {
      // New posting — create in Supabase
      const inserted = await dbInsert('hr_posts', {
        ...data,
        submitted_by: SESSION?.user_id,
        submitted_by_name: SESSION?.full_name||SESSION?.email,
        posted_to_webflow: false, hr_approved: false, designer_approved: false
      });
      await loadHR();
      // Set hrActive to the newly created post
      const insRow = Array.isArray(inserted) ? inserted[0] : inserted;
      hrActive = (insRow && insRow.id && hrPosts.find(p=>String(p.id)===String(insRow.id)))
              || hrPosts.find(p=>p.title===title&&!p.posted_to_webflow) || hrPosts[0];
      logActivity('created','New job posting: '+title);
      if(!quiet) toast('Job posting created.');
    } else {
      // Update existing
      await dbUpdate('hr_posts', hrActive.id, data);
      Object.assign(hrActive, data);
      if(!quiet) toast('Saved.');
    }
    return true;
  } catch(e) { toast('Save failed: '+e.message,'error'); return false; }
}

// ── Post to Webflow ───────────────────────────────────────────────
let _hrPosting = false;
async function hrPost() {
  if (_hrPosting) return;                            // ignore double clicks: they created duplicate jobs before
  _hrPosting = true;
  try { await hrPostInner(); } finally { _hrPosting = false; }
}
async function hrPostInner() {
  // hrActive is null for a brand-new job; hrSaveEdits creates the row and sets hrActive
  const ok = await hrSaveEdits(true);
  if (!ok) return;
  if (!hrActive) { toast('Could not find the saved job. Please save it first, then post.','error'); return; }
  const btn=$('hrfsPostBtn'), result=$('hrfsPostResult');
  btn.disabled=true; btn.textContent='Posting...'; result.textContent='';

  try {
    // Build Webflow payload with all CMS fields
    const jobSlug = slugify(hrActive.title);
    const applyLink = HR_CAREERS_URL + jobSlug;
    const existingItemId = hrActive.webflow_item_id || null;

    const payload = {
      action: existingItemId ? 'update' : 'create',
      item_id: existingItemId,
      collection: HR_WEBFLOW_COLLECTION,
      publish_mode: hrPublishMode,
      row: { ...hrActive },
      fields: {
        'name':                hrActive.title,
        'job-id':              hrActive.job_id||'',
        // Department: the website's field is "department-2" (plain text). "department" is still sent too, as before.
        ...(hrDeptCanon(hrActive.department) ? { 'department-2': hrDeptCanon(hrActive.department), 'department': hrDeptCanon(hrActive.department) } : {}),
        'location':            hrActive.location||'',
        'work-mode':           hrActive.work_mode||'',
        'employment-type':     hrActive.employment_type||'',
        'experience':          hrActive.experience||'',
        'short-description':   hrActive.short_description||'',
        'about-the-role':      hrActive.about_the_role||'',
        'responsibilities':    hrActive.responsibilities||'',
        'qualifications':      hrActive.qualifications||'',
        'benefits-and-culture': hrActive.benefits_and_culture||'',
        'apply-link':          applyLink,
        'posted-date':         hrActive.posted_date ? new Date(hrActive.posted_date).toISOString() : new Date().toISOString(),
        'show-new-badge':      !!hrActive.show_new_badge,
        'reports-to':          hrActive.reports_to||'',
        'team-size':           hrActive.team_size||'',
        'works-with':          hrActive.works_with||'',
        'closing-line':        hrActive.closing_line||'',
        'major-requirement':   hrActive.major_requirement||'',
      }
    };

    const r = await fetch(WEBFLOW_EDGE, {
      method:'POST',
      headers:{'Content-Type':'application/json',Authorization:'Bearer '+SUPA_KEY,apikey:SUPA_KEY},
      body:JSON.stringify(payload)
    });
    const d = await r.json();
    if(!d.success) throw new Error(d.error||'Webflow rejected the post.');

    const finalItemId = d.item_id || existingItemId;
    await dbUpdate('hr_posts', hrActive.id, {
      posted_to_webflow: true,
      webflow_item_id: finalItemId,
      webflow_status: d.status,
      apply_link: applyLink
    });
    hrActive.posted_to_webflow=true;
    hrActive.webflow_item_id=finalItemId;
    hrActive.webflow_status=d.status;
    hrActive.apply_link=applyLink;

    const live=d.status==='live';
    toast(live?'Job posted live on Webflow. ✓':'Job saved as draft in Webflow. ✓');
    result.textContent=live?'✓ Live on website.':'✓ Saved as draft.';
    result.style.color=live?'var(--green)':'var(--yellow)';
    btn.disabled=true;
    btn.textContent=live?'Live on Webflow':'Re-publish to Webflow';
    const unpBtn=$('hrfsUnpublishBtn');
    if(unpBtn&&live) unpBtn.style.display='inline-flex';
    logActivity('posted','HR job posted to Webflow: '+d.status,hrActive.id,hrActive.title);
    await loadHR();
  } catch(e) {
    console.error('hrPost failed:', e);
    toast('Webflow error: '+e.message,'error');
    if(result){ result.textContent='✗ '+e.message; result.style.color='var(--red,#DC2626)'; }
    btn.disabled=false; btn.textContent=(hrActive&&hrActive.webflow_item_id)?'Re-publish to Webflow':'Post to Webflow';
  }
}

async function hrUnpublish() {
  if(!hrActive) return;
  if(!(await cConfirm('Unpublish this job posting from Webflow?<br><span style="font-size:12px;color:var(--muted)">It will be removed from the careers page. You can re-post later.</span>','Unpublish','#DC2626'))) return;
  const btn=$('hrfsUnpublishBtn');
  if(btn){btn.disabled=true;btn.textContent='Unpublishing...';}
  try {
    if(hrActive.webflow_item_id) {
      const ur = await fetch(WEBFLOW_EDGE,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+SUPA_KEY,apikey:SUPA_KEY},
        body:JSON.stringify({action:'unpublish',item_id:hrActive.webflow_item_id,collection:HR_WEBFLOW_COLLECTION,row:hrActive})});
      const ud = await ur.json();
      if(!ud.success) throw new Error(ud.error||'Webflow did not unpublish the job.');
    }
    await dbUpdate('hr_posts',hrActive.id,{posted_to_webflow:false,webflow_status:null});
    hrActive.posted_to_webflow=false; hrActive.webflow_status=null;
    const postBtn=$('hrfsPostBtn');
    if(postBtn){postBtn.disabled=false;postBtn.textContent='Re-publish to Webflow';}
    if(btn){btn.style.display='none';btn.disabled=false;btn.textContent='Unpublish from Webflow';}
    const result=$('hrfsPostResult');
    if(result){result.textContent='Unpublished — click Re-publish to restore.';result.style.color='var(--muted)';}
    toast('Job unpublished from Webflow.');
    await loadHR();
  } catch(e){toast('Error: '+e.message,'error');if(btn){btn.disabled=false;btn.textContent='Unpublish from Webflow';}}
}

function hrSelectPublish(mode) {
  hrPublishMode=mode;
  const od=$('hrfsOptDraft'); if(od) od.className='publish-opt'+(mode==='draft'?' selected-draft':'');
  const ol=$('hrfsOptLive'); if(ol) ol.className='publish-opt'+(mode==='live'?' selected-live':'');
  const pm=$('hrfsPublishMode'); if(pm) pm.textContent=mode==='draft'?'Save as Draft':'Publish Live';
}

// ── Create new job posting — opens fullscreen directly ───────────
function openAddJobPosting() {
  try {
  // Set hrActive to null = new posting mode
  hrActive = null;
  // Clear all fields
  const clear = (id,val='') => { const el=$(id); if(el) el.value=val; };
  const clearRich = id => { const el=$(id); if(el) el.innerHTML=''; };
  clear('hrfs_title'); clear('hrfs_job_id'); clear('hrfs_location');
  clear('hrfs_experience'); clear('hrfs_short_desc'); clear('hrfs_reports_to');
  clear('hrfs_team_size'); clear('hrfs_works_with');
  clear('hrfs_closing');
  clearRich('hrfs_major_req');
  // Set defaults
  hrDeptFill(''); if ($('hrfs_dept_site')) $('hrfs_dept_site').style.display = 'none';
  clear('hrfs_work_mode','Onsite');
  clear('hrfs_emp_type','Full-time');
  // Set today's date
  clear('hrfs_posted_date', new Date().toISOString().slice(0,10));
  const chk = $('hrfs_new_badge'); if(chk) chk.checked = true;
  clearRich('hrfs_about'); clearRich('hrfs_responsibilities');
  clearRich('hrfs_qualifications'); clearRich('hrfs_benefits');
  // Post section
  const postBtn=$('hrfsPostBtn');
  if(postBtn){postBtn.disabled=false;postBtn.textContent='Post to Webflow';}
  const unpBtn=$('hrfsUnpublishBtn');
  if(unpBtn) unpBtn.style.display='none';
  const result=$('hrfsPostResult');
  if(result){result.textContent='';result.style.color='';}
  hrSelectPublish('draft');
  // Open fullscreen
  $('hrFS').classList.add('show');
  document.body.style.overflow='hidden';
  setTimeout(()=>{ $('hrfs_title')?.focus(); hrUpdateUrlPreview(); },100);
  } catch(e) { console.error('openAddJobPosting error:', e); toast('Error opening form: '+e.message,'error'); }
}

async function hrDeletePost(id, e) {
  if(e) e.stopPropagation();
  const post = hrPosts.find(p=>String(p.id)===String(id));
  if(!(await cConfirm(`Delete job posting <strong>${esc(post?.title||'this posting')}</strong>?<br><span style="font-size:12px;color:var(--muted)">This cannot be undone.</span>`,'Delete','#DC2626'))) return;
  try {
    const shared = post?.webflow_item_id && hrPosts.some(p => p !== post && p.webflow_item_id === post.webflow_item_id);
    if(post?.webflow_item_id && !shared) {
      await fetch(WEBFLOW_EDGE,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+SUPA_KEY,apikey:SUPA_KEY},
        body:JSON.stringify({action:'delete',item_id:post.webflow_item_id,row:post})}).catch(()=>{});
    }
    await sbFetch('hr_posts?id=eq.'+id,{method:'DELETE'});
    toast('Job posting deleted.');
    await loadHR();
  } catch(e){toast('Error: '+e.message,'error');}
}

function hrSetFilter(f,btn) {
  hrFilter=f;
  document.querySelectorAll('#hrFilterTabs .ftab').forEach(t=>t.classList.remove('active'));
  if(btn) btn.classList.add('active');
  renderHRTable();
}

// ── HR Email Settings ─────────────────────────────────────────────
let hrEmailSettingsData = {};

async function hrOpenEmailSettings() {
  $('hrEmailSettingsFS').classList.add('show');
  document.body.style.overflow='hidden';
  await hrLoadEmailSettings();
}

function hrCloseEmailSettings() {
  $('hrEmailSettingsFS').classList.remove('show');
  document.body.style.overflow='';
}

async function hrLoadEmailSettings() {
  try {
    const rows = await sbFetch('hr_email_settings?select=*') || [];
    hrEmailSettingsData = {};
    rows.forEach(r => hrEmailSettingsData[r.setting_key] = r);
    const get = (key, def='') => hrEmailSettingsData[key]?.setting_value || def;
    if($('hrEsRecipients')) $('hrEsRecipients').value = get('notification_recipients','["careers@qnulabs.com"]').replace(/[\[\]"]/g,'').replace(/,/g,', ');
    if($('hrEsApplicantSubject')) $('hrEsApplicantSubject').value = get('applicant_subject','Thank you for applying to {{job_title}} at QNu Labs');
    if($('hrEsApplicantBody')) $('hrEsApplicantBody').value = get('applicant_body',
      '<p>Hi {{full_name}},</p><p>Thank you for applying for <strong>{{job_title}}</strong> at QNu Labs.</p><p>Since we have received a high volume of applications, we will get back to you <strong>only if you are shortlisted</strong> for the next stage of the process.</p><p>We appreciate your interest in QNu Labs and wish you all the best.</p><p>Warm regards,<br/>Team QNu Careers</p>');
    if($('hrEsNotifSubject')) $('hrEsNotifSubject').value = get('notification_subject','New Application: {{job_title}} from {{full_name}}');
    if($('hrEsNotifBody')) $('hrEsNotifBody').value = get('notification_body',
      '<p>New application received for <strong>{{job_title}}</strong></p><p>Name: {{full_name}}<br/>Email: {{email}}<br/>Phone: {{phone}}<br/>Location: {{location}}<br/>Notice: {{notice_period}}<br/>Current CTC: {{current_ctc}} LPA<br/>Expected CTC: {{expected_ctc}} LPA<br/>LinkedIn: {{linkedin}}<br/>Resume: {{resume_url}}</p>');
  } catch(e) { console.warn('HR email settings load failed:', e); }
}

async function hrSaveEmailSettings() {
  const recipients = ($('hrEsRecipients')?.value||'').split(',').map(s=>s.trim()).filter(Boolean);
  const updates = {
    notification_recipients: JSON.stringify(recipients),
    applicant_subject: $('hrEsApplicantSubject')?.value.trim()||'',
    applicant_body: $('hrEsApplicantBody')?.value.trim()||'',
    notification_subject: $('hrEsNotifSubject')?.value.trim()||'',
    notification_body: $('hrEsNotifBody')?.value.trim()||''
  };
  try {
    for(const [key, value] of Object.entries(updates)) {
      const existing = hrEmailSettingsData[key];
      if(existing?.id) {
        await sbFetch('hr_email_settings?id=eq.'+existing.id,{method:'PATCH',body:JSON.stringify({setting_value:value,updated_by:SESSION.full_name||SESSION.email,updated_at:new Date().toISOString()})});
      } else {
        await dbInsert('hr_email_settings',{setting_key:key,setting_value:value,updated_by:SESSION.full_name||SESSION.email});
      }
    }
    toast('HR email settings saved. ✓');
    await hrLoadEmailSettings();
  } catch(e) { toast('Save failed: '+e.message,'error'); }
}

function hrPreviewEmailTemplate(which) {
  const bodyEl = which==='applicant' ? $('hrEsApplicantBody') : $('hrEsNotifBody');
  let body = bodyEl?.value || '';
  if(!body){toast('Nothing to preview — paste HTML first.','error');return;}
  const vars = {job_title:'Architect, Secure Communication', full_name:'Rahul Sharma', email:'rahul@example.com', phone:'+91 99999 99999', location:'Bengaluru', notice_period:'30 days', current_ctc:'24', expected_ctc:'30'};
  body = body.replace(/\{\{(\w+)\}\}/g,(_,k)=>vars[k]||'{{'+k+'}}');
  const win=window.open('','_blank','width=680,height=700');
  if(win){win.document.open();win.document.write(body);win.document.close();}
}
