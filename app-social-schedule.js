// ── Social Media → Scheduled: posts from an Excel sheet, posted automatically at their date and time (IST) ──
// One row per post: Date, Time, Title, LinkedIn text, X text, Instagram caption, Image file.
// A channel's text left empty means that channel is skipped. The pictures are chosen together with the Excel file and
// matched by file name. Each channel of each post becomes one row in social_schedule; social-publish's schedule_tick
// posts what is due every 5 minutes.
const SCH_HEAD = ['Date', 'Time', 'Title', 'LinkedIn text', 'X text', 'Instagram caption', 'Image file'];
const SCH_KEYS = { date: /^date$/, time: /^time$/, title: /^title$/, linkedin: /^linked\s*in( (text|post))?$/, x: /^(x|twitter)( (text|post))?$/,
  instagram: /^instagram( (caption|text|post))?$/, image: /^(image|picture|photo)( ?file)?( ?name)?$/ };
const SCH_CH = [['linkedin', 'LinkedIn', 3000, '#0A66C2'], ['x', 'X', 25000, '#111111'], ['instagram', 'Instagram', 2200, '#C13584']];
let schRows = [], schImgs = {}, schFile = '', schList = null, schFilter = 'upcoming';

function socRenderSchedule() {
  $('socBody').innerHTML = `<div class="card card-pad" style="margin-bottom:16px">
      <div style="display:flex;justify-content:space-between;gap:12px;align-items:flex-start;flex-wrap:wrap">
        <div><div style="font-size:15px;font-weight:800">Schedule posts from an Excel sheet</div>
          <div style="font-size:12.5px;color:var(--muted);margin-top:4px;max-width:720px;line-height:1.55">One row per post. Fill in the date and time (India time), the text for each channel you want, and the picture's file name. Leave a channel's text empty to skip that channel; Instagram always needs a picture. One View posts each one automatically within 5 minutes of its time.</div></div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button class="btn btn-secondary btn-sm" onclick="schTemplate()">Download the template</button>
          <label class="btn btn-primary btn-sm" style="cursor:pointer">Choose the Excel and its pictures<input type="file" multiple accept=".xlsx,.xls,.csv,image/jpeg,image/png,image/webp" style="display:none" onchange="schPick(this)"></label>
        </div></div>
      <div style="font-size:11.5px;color:var(--muted);margin-top:8px">Tip: put the Excel file and all its pictures in one folder, then select them all at once (Ctrl+A or Cmd+A in the file window).</div>
      <div id="schPreview"></div></div>
    <div class="card card-pad"><div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
        <div style="font-size:15px;font-weight:800">Scheduled posts</div>
        <div style="display:flex;gap:6px">${[['upcoming', 'Upcoming'], ['failed', 'Failed'], ['posted', 'Posted'], ['all', 'All']].map(([k, l]) =>
          `<button class="btn btn-xs ${schFilter === k ? 'btn-primary' : 'btn-secondary'}" onclick="schFilter='${k}';schRenderList()">${l}</button>`).join('')}
          <button class="btn btn-xs btn-secondary" onclick="schLoad()">\u21BB Refresh</button></div></div>
      <div id="schList" style="margin-top:10px"><div class="loading-row"><span class="spinner"></span> Loading\u2026</div></div></div>`;
  if (schRows.length) schRenderPreview();
  schLoad();
}

// ── Template ──
function schTemplate() {
  const d = new Date(Date.now() + 5.5 * 3600e3 + 86400e3), dd = n => String(n).padStart(2, '0');
  const day = (k) => { const x = new Date(d.getTime() + k * 86400e3); return `${dd(x.getUTCDate())}/${dd(x.getUTCMonth() + 1)}/${x.getUTCFullYear()}`; };
  const rows = [SCH_HEAD,
    [day(0), '10:30', 'PQC readiness', 'Harvest now, decrypt later is already happening. Is your encryption ready for quantum computers?\n\n#PQC #QuantumSecurity', 'Harvest now, decrypt later is already happening. Is your encryption ready? #PQC', 'Harvest now, decrypt later is already happening. Is your encryption ready for quantum computers? #PQC #QuantumSecurity', 'pqc-readiness.jpg'],
    [day(2), '17:00', 'Webinar reminder', 'Join our webinar on quantum-safe networks this Thursday. Register: https://www.qnulabs.com', '', '', 'webinar.jpg']];
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = [{ wch: 12 }, { wch: 8 }, { wch: 22 }, { wch: 60 }, { wch: 45 }, { wch: 50 }, { wch: 24 }];
  const help = XLSX.utils.aoa_to_sheet([['How to fill in the Posts sheet'], [''],
    ['Date', 'Day of posting, DD/MM/YYYY (for example 05/01/2027).'],
    ['Time', 'India time, 24-hour HH:MM (for example 17:30). One View posts within 5 minutes of this time.'],
    ['Title', 'Only for One View, to recognise the post. Not posted.'],
    ['LinkedIn text', 'The LinkedIn post. Leave empty to skip LinkedIn. Up to 3,000 characters.'],
    ['X text', 'The X post. Leave empty to skip X. Links make an X post cost more API credit.'],
    ['Instagram caption', 'The Instagram caption. Leave empty to skip Instagram. Instagram needs a picture. Up to 2,200 characters.'],
    ['Image file', 'The picture\u2019s file name, exactly as in your folder (for example pqc-readiness.jpg). Optional for LinkedIn and X.'],
    [''], ['Then: Social Media \u2192 Scheduled \u2192 Choose the Excel and its pictures, and select the Excel file and all the pictures together.']]);
  help['!cols'] = [{ wch: 20 }, { wch: 100 }];
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Posts'); XLSX.utils.book_append_sheet(wb, help, 'How to fill in');
  XLSX.writeFile(wb, 'One View - scheduled posts template.xlsx');
}

// ── Reading the sheet ──
function schDate(v) {
  if (v === '' || v == null) return null;
  if (typeof v === 'number' && v > 20000) { const ms = Date.UTC(1899, 11, 30) + Math.round(v * 86400e3); const x = new Date(ms); return { y: x.getUTCFullYear(), m: x.getUTCMonth() + 1, d: x.getUTCDate(), min: v % 1 ? x.getUTCHours() * 60 + x.getUTCMinutes() : null }; }
  const s = String(v).trim(); let m;
  if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) return { y: +m[1], m: +m[2], d: +m[3], min: null };
  if ((m = s.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})/))) return { y: m[3].length === 2 ? 2000 + +m[3] : +m[3], m: +m[2], d: +m[1], min: null };
  const mon = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  if ((m = s.match(/^(\d{1,2})\s*([a-z]{3})[a-z]*\.?,?\s*(\d{4})$/i)) && mon.includes(m[2].toLowerCase())) return { y: +m[3], m: mon.indexOf(m[2].toLowerCase()) + 1, d: +m[1], min: null };
  if ((m = s.match(/^([a-z]{3})[a-z]*\.?\s*(\d{1,2}),?\s*(\d{4})$/i)) && mon.includes(m[1].toLowerCase())) return { y: +m[3], m: mon.indexOf(m[1].toLowerCase()) + 1, d: +m[2], min: null };
  return null;
}
function schTime(v) {
  if (v === '' || v == null) return null;
  if (typeof v === 'number') { if (v < 1) return Math.round(v * 1440) % 1440; if (v <= 2359 && v % 100 < 60) return Math.floor(v / 100) * 60 + v % 100; return null; }
  const s = String(v).trim().toLowerCase(); let m;
  if ((m = s.match(/^(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)?$/))) {
    let h = +m[1]; const mi = +(m[2] || 0), ap = m[3] ? m[3][0] : '';
    if (!m[2] && !ap) return null;
    if (ap === 'p' && h < 12) h += 12; if (ap === 'a' && h === 12) h = 0;
    return h < 24 && mi < 60 ? h * 60 + mi : null;
  }
  return null;
}
const schIst = (y, m, d, min) => new Date(Date.UTC(y, m - 1, d, 0, 0) + min * 60e3 - 330 * 60e3);
function schFmt(iso) { try { return new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }); } catch (_) { return iso; } }
async function schPick(input) {
  const files = [...input.files]; input.value = '';
  const sheet = files.find(f => /\.(xlsx|xls|csv)$/i.test(f.name)), pics = files.filter(f => /^image\//.test(f.type) || /\.(jpe?g|png|webp)$/i.test(f.name));
  pics.forEach(f => { schImgs[f.name.toLowerCase()] = f; });
  if (!sheet && !schRows.length) { toast('Choose the Excel file too', 'error'); return; }
  if (sheet) {
    try {
      const wb = XLSX.read(await sheet.arrayBuffer(), { type: 'array' });
      const ws = wb.Sheets['Posts'] || wb.Sheets[wb.SheetNames[0]];
      const data = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '' });
      const hi = data.findIndex((r, i) => i < 10 && r.some(c => SCH_KEYS.date.test(String(c).trim().toLowerCase())));
      if (hi < 0) throw new Error('No "Date" column found. Use the template (Download the template).');
      const head = data[hi].map(c => String(c).trim().toLowerCase()), col = {};
      Object.entries(SCH_KEYS).forEach(([k, re]) => { const i = head.findIndex(h => re.test(h)); if (i >= 0) col[k] = i; });
      if (col.time === undefined) throw new Error('No "Time" column found. Use the template (Download the template).');
      if (col.linkedin === undefined && col.x === undefined && col.instagram === undefined) throw new Error('No LinkedIn, X or Instagram text columns found. Use the template.');
      schFile = sheet.name;
      schRows = data.slice(hi + 1).map((r, i) => ({ row: hi + i + 2, cells: r })).filter(x => x.cells.some(c => String(c).trim() !== '')).map(x => {
        const g = k => col[k] === undefined ? '' : x.cells[col[k]];
        return { row: x.row, rawDate: g('date'), rawTime: g('time'), title: String(g('title') || '').trim(), image: String(g('image') || '').trim(),
          text: { linkedin: String(g('linkedin') || '').replace(/\r/g, '').trim(), x: String(g('x') || '').replace(/\r/g, '').trim(), instagram: String(g('instagram') || '').replace(/\r/g, '').trim() } };
      });
      if (!schRows.length) throw new Error('The sheet has no posts under the headings.');
    } catch (e) { $('schPreview').innerHTML = `<div style="margin-top:12px;background:#FEE2E2;color:#B91C1C;border-radius:8px;padding:10px 12px;font-size:13px">${esc(e.message)}</div>`; schRows = []; return; }
  }
  schRenderPreview();
}
function schImageFor(name) {
  if (!name) return null; const n = name.toLowerCase().replace(/^.*[\\/]/, '');
  if (schImgs[n]) return schImgs[n];
  const base = n.replace(/\.[a-z0-9]+$/, ''); return Object.entries(schImgs).find(([k]) => k.replace(/\.[a-z0-9]+$/, '') === base)?.[1] || null;
}
function schCheck(r) {
  const errs = [], d = schDate(r.rawDate); let min = schTime(r.rawTime);
  if (min === null && d && d.min !== null) min = d.min;
  if (!d) errs.push(r.rawDate === '' ? 'Date is empty' : 'Date not understood (use DD/MM/YYYY)');
  if (min === null) errs.push(r.rawTime === '' ? 'Time is empty' : 'Time not understood (use HH:MM, 24-hour)');
  const at = d && min !== null ? schIst(d.y, d.m, d.d, min) : null;
  if (at && isNaN(at.getTime())) errs.push('Date not understood');
  else if (at && at.getTime() < Date.now() + 2 * 60e3) errs.push('This time has already passed');
  const chans = SCH_CH.filter(([k]) => r.text[k]);
  if (!chans.length) errs.push('No text for LinkedIn, X or Instagram');
  SCH_CH.forEach(([k, l, max]) => { if (r.text[k] && r.text[k].length > max) errs.push(`${l} text is too long (${r.text[k].length.toLocaleString()} of ${max.toLocaleString()})`); });
  const img = schImageFor(r.image);
  if (r.image && !img) errs.push(`Picture "${r.image}" was not selected`);
  if (r.text.instagram && !r.image) errs.push('Instagram needs a picture');
  return { errs, at, chans, img };
}
function schRenderPreview() {
  const checked = schRows.map(r => ({ r, c: schCheck(r) })), ok = checked.filter(x => !x.c.errs.length), missing = checked.some(x => x.c.errs.some(e => /was not selected/.test(e)));
  const rows = checked.map(({ r, c }) => {
    const thumb = c.img ? `<img src="${URL.createObjectURL(c.img)}" alt="" style="width:64px;height:64px;object-fit:cover;border-radius:8px;border:1px solid var(--border)">` : `<div style="width:64px;height:64px;border-radius:8px;background:var(--surface2,#F3F4F6);display:flex;align-items:center;justify-content:center;font-size:10.5px;color:var(--muted);text-align:center">${r.image ? 'missing' : 'no picture'}</div>`;
    return `<tr style="border-top:1px solid var(--border);vertical-align:top;${c.errs.length ? 'background:#FEF2F2' : ''}">
      <td style="padding:8px;font-size:12px;color:var(--muted)">${r.row}</td>
      <td style="padding:8px;font-size:12.5px;white-space:nowrap">${c.at && !isNaN(c.at) ? esc(schFmt(c.at.toISOString())) : '<span style="color:#B91C1C">\u2014</span>'}${r.title ? `<div style="font-size:11.5px;color:var(--muted);margin-top:2px;white-space:normal;max-width:180px">${esc(r.title)}</div>` : ''}</td>
      <td style="padding:8px">${thumb}</td>
      <td style="padding:8px;font-size:12.5px;min-width:280px">${SCH_CH.filter(([k]) => r.text[k]).map(([k, l, , col]) => `<div style="margin-bottom:6px"><span style="display:inline-block;font-size:10.5px;font-weight:700;color:#fff;background:${col};border-radius:5px;padding:1px 6px;margin-right:6px">${l}</span><span style="white-space:pre-wrap">${esc(r.text[k].length > 160 ? r.text[k].slice(0, 160) + '\u2026' : r.text[k])}</span></div>`).join('')}
        ${c.errs.map(e => `<div style="color:#B91C1C;font-size:12px;font-weight:600">\u26A0 ${esc(e)}</div>`).join('')}</td></tr>`;
  }).join('');
  const nPosts = ok.length, nItems = ok.reduce((a, x) => a + x.c.chans.length, 0);
  $('schPreview').innerHTML = `<div style="margin-top:14px;display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
      <div style="font-size:13px"><b>${esc(schFile)}</b>: ${schRows.length} post${schRows.length === 1 ? '' : 's'} found${checked.length - nPosts ? `, <span style="color:#B91C1C;font-weight:700">${checked.length - nPosts} with a problem (shown in red, not scheduled)</span>` : ''}.</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        ${missing ? `<label class="btn btn-secondary btn-sm" style="cursor:pointer">Add the missing pictures<input type="file" multiple accept="image/jpeg,image/png,image/webp" style="display:none" onchange="schPick(this)"></label>` : ''}
        <button class="btn btn-secondary btn-sm" onclick="schRows=[];schImgs={};$('schPreview').innerHTML=''">Clear</button>
        <button class="btn btn-primary btn-sm" id="schGo" onclick="schSchedule()" ${nPosts ? '' : 'disabled'}>Schedule ${nPosts} post${nPosts === 1 ? '' : 's'} (${nItems} on channels)</button></div></div>
    <div style="overflow:auto;margin-top:10px;border:1px solid var(--border);border-radius:10px"><table style="width:100%;border-collapse:collapse">
      <thead><tr style="background:var(--surface2,#F7F7F8);text-align:left;font-size:11px;text-transform:uppercase;letter-spacing:.04em;color:var(--muted)"><th style="padding:8px">Row</th><th style="padding:8px">When (India time)</th><th style="padding:8px">Picture</th><th style="padding:8px">Text</th></tr></thead>
      <tbody>${rows}</tbody></table></div>`;
}

// ── Saving the schedule ──
async function schJpeg(file) {   // Instagram takes JPEG only, and X takes pictures up to 5 MB
  if (/jpe?g/i.test(file.type) && file.size <= 4.5 * 1024 * 1024) return file;
  const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('Could not read the picture ' + file.name)); i.src = URL.createObjectURL(file); });
  let scale = Math.min(1, 4096 / Math.max(img.naturalWidth, img.naturalHeight)), q = 0.9, blob;
  for (let k = 0; k < 6; k++) {
    const c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * scale); c.height = Math.round(img.naturalHeight * scale);
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
    blob = await new Promise(r => c.toBlob(r, 'image/jpeg', q));
    if (blob.size <= 4.5 * 1024 * 1024) break;
    q = Math.max(0.6, q - 0.1); scale *= 0.85;
  }
  return blob;
}
async function schSchedule() {
  const btn = $('schGo'), good = schRows.map(r => ({ r, c: schCheck(r) })).filter(x => !x.c.errs.length);
  if (!good.length) return;
  const n = good.reduce((a, x) => a + x.c.chans.length, 0);
  if (!(await socAsk('Schedule these posts?', `${good.length} post${good.length === 1 ? '' : 's'} (${n} on LinkedIn, X and Instagram) will go out automatically at their times, from ${schFmt(good.map(x => x.c.at.toISOString()).sort()[0])}. You can cancel or edit any of them before then.`, 'Schedule'))) return;
  btn.disabled = true;
  try {
    const urls = {}, batch = `${schFile} \u00B7 ${new Date(Date.now() + 330 * 60e3).toISOString().slice(0, 16).replace('T', ' ')} IST`, day = new Date().toISOString().slice(0, 10);
    const pics = [...new Set(good.map(x => x.c.img).filter(Boolean))];
    for (let i = 0; i < pics.length; i++) {
      btn.textContent = `Uploading pictures ${i + 1} of ${pics.length}\u2026`;
      const f = pics[i], body = await schJpeg(f);
      const name = `schedule/${day}/${Date.now()}_${f.name.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40)}.jpg`;
      const r = await fetch(`${SUPA_URL}/storage/v1/object/social-media/${name}`, { method: 'POST', headers: { apikey: SUPA_KEY, Authorization: 'Bearer ' + await getToken(), 'Content-Type': 'image/jpeg' }, body });
      if (!r.ok) throw new Error('Picture upload failed: ' + (await r.text()).slice(0, 160));
      urls[f.name] = `${SUPA_URL}/storage/v1/object/public/social-media/${name}`;
    }
    btn.textContent = 'Saving the schedule\u2026';
    const rows = good.flatMap(({ r, c }) => c.chans.map(([k]) => ({ created_by: (SESSION && SESSION.email) || '', created_by_id: (SESSION && SESSION.user_id) || null, batch, row_no: r.row,
      title: r.title || r.text[k].split('\n')[0].slice(0, 80), run_at: c.at.toISOString(), channel: k, text: r.text[k], media_url: c.img ? urls[c.img.name] : null, media_type: 'image', status: 'scheduled' })));
    await sbFetch('social_schedule', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(rows) });
    toast(`${good.length} post${good.length === 1 ? '' : 's'} scheduled`, 'success');
    schRows = []; schImgs = {}; $('schPreview').innerHTML = ''; schFilter = 'upcoming'; schLoad();
  } catch (e) { toast(e.message, 'error'); btn.disabled = false; schRenderPreview(); }
}

// ── The list ──
async function schLoad() {
  try { schList = await sbFetch('social_schedule?select=*&order=run_at.asc&limit=1000') || []; }
  catch (e) { const b = $('schList'); if (b) b.innerHTML = `<div style="color:#B91C1C;font-size:13px">${esc(e.message)}</div>`; return; }
  schRenderList();
}
function schGroups() {
  const g = new Map();
  (schList || []).forEach(x => { const k = x.batch + '|' + x.row_no + '|' + x.run_at; if (!g.has(k)) g.set(k, []); g.get(k).push(x); });
  return [...g.values()];
}
function schRenderList() {
  const box = $('schList'); if (!box || !schList) return;
  document.querySelectorAll('[onclick^="schFilter="]').forEach(b => { const k = (b.getAttribute('onclick').match(/'(\w+)'/) || [])[1]; b.className = 'btn btn-xs ' + (k === schFilter ? 'btn-primary' : 'btn-secondary'); });
  let groups = schGroups();
  if (schFilter === 'upcoming') groups = groups.filter(g => g.some(x => x.status === 'scheduled' || x.status === 'posting'));
  if (schFilter === 'failed') groups = groups.filter(g => g.some(x => x.status === 'failed'));
  if (schFilter === 'posted') groups = groups.filter(g => g.some(x => x.status === 'posted')).reverse();
  if (schFilter === 'all') groups = groups.reverse();
  if (!groups.length) { box.innerHTML = `<div style="font-size:13px;color:var(--muted);padding:14px 0">${{ upcoming: 'Nothing scheduled.', failed: 'No failed posts.', posted: 'Nothing posted from the schedule yet.', all: 'No scheduled posts yet.' }[schFilter]}</div>`; return; }
  const chip = x => {
    const [, l, , col] = SCH_CH.find(c => c[0] === x.channel) || [, x.channel, , '#666'];
    const st = { scheduled: ['Scheduled', '#6B7280'], posting: ['Posting\u2026', '#2563EB'], posted: ['Posted', '#059669'], failed: ['Failed', '#DC2626'], cancelled: ['Cancelled', '#9CA3AF'] }[x.status] || [x.status, '#6B7280'];
    return `<span title="${esc(x.error || '')}" style="display:inline-flex;align-items:center;gap:6px;border:1px solid var(--border);border-radius:8px;padding:3px 8px;font-size:12px;margin:2px 6px 2px 0">
      <b style="color:${col}">${l}</b><span style="color:${st[1]};font-weight:700">${st[0]}</span>${x.permalink ? ` <a href="${esc(x.permalink)}" target="_blank" rel="noopener" style="font-size:11.5px">View</a>` : ''}</span>`;
  };
  box.innerHTML = groups.map(g => {
    const a = g[0], open = g.filter(x => x.status === 'scheduled'), failed = g.filter(x => x.status === 'failed');
    return `<div style="display:flex;gap:12px;padding:12px 0;border-top:1px solid var(--border);align-items:flex-start">
      ${a.media_url ? `<img src="${esc(a.media_url)}" alt="" style="width:56px;height:56px;object-fit:cover;border-radius:8px;flex:none;border:1px solid var(--border)">` : '<div style="width:56px;height:56px;border-radius:8px;background:var(--surface2,#F3F4F6);flex:none"></div>'}
      <div style="flex:1;min-width:0"><div style="font-size:13px;font-weight:700">${esc(schFmt(a.run_at))} <span style="font-weight:400;color:var(--muted)">\u00B7 ${esc(a.title || '')}</span></div>
        <div style="margin-top:4px">${g.map(chip).join('')}</div>
        ${failed.map(x => { const l = (SCH_CH.find(c => c[0] === x.channel) || [, x.channel])[1], e = String(x.error || 'Failed'); return `<div style="font-size:12px;color:#B91C1C;margin-top:3px">${esc(e.toLowerCase().startsWith(String(l).toLowerCase() + ':') ? e : l + ': ' + e)}</div>`; }).join('')}
        <div style="font-size:11px;color:var(--muted);margin-top:3px">From ${esc(a.batch || '')}, row ${a.row_no}${a.created_by ? ' \u00B7 ' + esc(a.created_by) : ''}</div></div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end">
        ${open.length ? `<button class="btn btn-secondary btn-xs" onclick="schEdit('${g.map(x => x.id).join(',')}')">Edit</button><button class="btn btn-secondary btn-xs" onclick="schCancel('${open.map(x => x.id).join(',')}')">Cancel</button>` : ''}
        ${failed.length ? `<button class="btn btn-secondary btn-xs" onclick="schRetry('${failed.map(x => x.id).join(',')}')">Try again</button>` : ''}</div></div>`;
  }).join('');
}
async function schCancel(ids) {
  if (!(await socAsk('Cancel this post?', 'It will not be posted on the channels that are still scheduled.', 'Cancel post', '#DC2626'))) return;
  try { await sbFetch(`social_schedule?id=in.(${ids})&status=eq.scheduled`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ status: 'cancelled', updated_at: new Date().toISOString() }) }); toast('Cancelled', 'success'); schLoad(); }
  catch (e) { toast(e.message, 'error'); }
}
async function schRetry(ids) {
  const rows = (schList || []).filter(x => ids.split(',').includes(String(x.id)));
  const maybe = rows.some(x => /may have gone out/.test(x.error || ''));
  if (!(await socAsk('Try again?', (maybe ? 'Check the channel first: this post may already be live. ' : '') + 'One View will post it within the next 5 minutes.', 'Try again'))) return;
  try { await sbFetch(`social_schedule?id=in.(${ids})&status=eq.failed`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ status: 'scheduled', run_at: new Date().toISOString(), error: null, updated_at: new Date().toISOString() }) }); toast('It will be posted within 5 minutes', 'success'); schLoad(); }
  catch (e) { toast(e.message, 'error'); }
}
function schEdit(ids) {
  const rows = (schList || []).filter(x => ids.split(',').includes(String(x.id))), open = rows.filter(x => x.status === 'scheduled');
  if (!open.length) return;
  const ist = new Date(new Date(open[0].run_at).getTime() + 330 * 60e3).toISOString();
  socModal('Edit scheduled post', `<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
      <div><label class="field-label">Date</label><input type="date" id="schEdD" class="field-input" value="${ist.slice(0, 10)}"></div>
      <div><label class="field-label">Time (India)</label><input type="time" id="schEdT" class="field-input" value="${ist.slice(11, 16)}"></div></div>
    ${open.map(x => { const [, l, max] = SCH_CH.find(c => c[0] === x.channel); return `<label class="field-label" style="margin-top:10px;display:block">${l}</label><textarea id="schEdX${x.id}" class="field-input" rows="5" maxlength="${max}" style="resize:vertical">${esc(x.text || '')}</textarea>`; }).join('')}
    <div style="font-size:11.5px;color:var(--muted);margin-top:8px">Only the channels still waiting can be edited. To change the picture, cancel the post and upload it again.</div>`,
    `<button class="btn btn-secondary btn-sm" onclick="socModalClose()">Close</button><button class="btn btn-primary btn-sm" onclick="schEditSave('${open.map(x => x.id).join(',')}')">Save</button>`);
}
async function schEditSave(ids) {
  const d = $('schEdD').value, t = $('schEdT').value;
  if (!d || !t) return toast('Pick a date and time', 'error');
  const [y, m, dd] = d.split('-').map(Number), [h, mi] = t.split(':').map(Number), at = schIst(y, m, dd, h * 60 + mi);
  if (at.getTime() < Date.now() + 60e3) return toast('That time has already passed', 'error');
  try {
    for (const id of ids.split(',')) {
      const tx = $('schEdX' + id) ? $('schEdX' + id).value.trim() : null;
      const patch = { run_at: at.toISOString(), updated_at: new Date().toISOString() }; if (tx !== null && tx) patch.text = tx;
      await sbFetch(`social_schedule?id=eq.${id}&status=eq.scheduled`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(patch) });
    }
    socModalClose(); toast('Saved', 'success'); schLoad();
  } catch (e) { toast(e.message, 'error'); }
}
