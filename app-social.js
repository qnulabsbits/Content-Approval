/* ═══════════════════════════════════════════════════
   SOCIAL MEDIA: write once, publish the same text everywhere from One View
   X and the Instagram post use the LinkedIn text exactly as written (no shortening or rewriting);
   it can still be changed per channel by editing that channel's box.
   Instagram (post / story) posts directly through the social-publish function once connected.
   LinkedIn and X open with the text ready (free routes); you press Post there.
   Tables: social_posts, social_post_log, social_settings (social_media.sql)
═══════════════════════════════════════════════════ */
const SOC_FN = SUPA_URL + '/functions/v1/social-publish';
const SOC_CH = [
  ['linkedin', 'LinkedIn', 3000, '#0A66C2'],
  ['x', 'X', 25000, '#111111'],                 // the QNu Labs X account has X Premium: posts up to 25,000 characters
  ['ig_post', 'Instagram post', 2200, '#C13584'],   // Instagram's own caption limit
  ['ig_story', 'Instagram story', 0, '#E1306C']];
let socX = null, socLi = null, socPost = null, socEdited = {}, socSettings = {}, socIg = null, socList = [], socTab = 'compose';

function socCanPublish() { return ['admin', 'cmo'].includes(String((typeof SESSION !== 'undefined' && SESSION && SESSION.role) || '').toLowerCase()); }
function socBlank() { return { id: null, title: '', base_text: '', link: '', hashtags: '', media_url: '', media_type: '', channels: { linkedin: true, x: true, ig_post: true, ig_story: false }, texts: {}, status: 'draft' }; }

async function socCall(body) {
  const token = await getToken();
  const r = await fetch(SOC_FN, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: SUPA_KEY, Authorization: 'Bearer ' + token }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error(j.error || ('Error ' + r.status));
  return j;
}

async function loadSocial() {
  const pg = $('pg-social'); if (!pg) return;
  if (!socPost) socPost = socBlank();
  pg.innerHTML = `<div class="page-header"><div><div class="page-title">Social Media</div>
      <div class="page-sub">Write one post, check how it reads on each channel, then publish.</div></div>
      <div class="page-actions" style="display:flex;gap:8px">
        <button class="btn btn-sm ${socTab === 'compose' ? 'btn-primary' : 'btn-secondary'}" onclick="socShowTab('compose')">Compose</button>
        ${socCanPublish() ? `<button class="btn btn-sm ${socTab === 'schedule' ? 'btn-primary' : 'btn-secondary'}" onclick="socShowTab('schedule')">Scheduled</button>` : ''}
        ${socCanPublish() ? `<button class="btn btn-sm ${socTab === 'youtube' ? 'btn-primary' : 'btn-secondary'}" onclick="socShowTab('youtube')">YouTube</button>` : ''}
        <button class="btn btn-sm ${socTab === 'posts' ? 'btn-primary' : 'btn-secondary'}" onclick="socShowTab('posts')">Posts and activity log</button>
        ${socCanPublish() ? `<button class="btn btn-sm ${socTab === 'comments' ? 'btn-primary' : 'btn-secondary'}" onclick="socShowTab('comments')">Comments</button>` : ''}
        ${socCanPublish() && SOC_SHOW_MESSAGES ? `<button class="btn btn-sm ${socTab === 'messages' ? 'btn-primary' : 'btn-secondary'}" onclick="socShowTab('messages')">Messages</button>` : ''}
        ${socCanPublish() ? `<button class="btn btn-sm ${socTab === 'setup' ? 'btn-primary' : 'btn-secondary'}" onclick="socShowTab('setup')">Connections</button>` : ''}
      </div></div><div id="socBody"><div class="loading-row"><span class="spinner"></span> Loading…</div></div>`;
  try { (await sbFetch('social_settings?select=*') || []).forEach(r => socSettings[r.key] = r.value); } catch (e) { $('socBody').innerHTML = `<div class="card card-pad" style="color:#c0392b">The Social Media tables are not set up yet (${esc(e.message)}).</div>`; return; }
  if (socCanPublish() && socIg === null) { try { socIg = (await socCall({ action: 'status' })).instagram; } catch (_) { socIg = { connected: false, error: true }; } }
  if (SOC_SHOW_MESSAGES && socCanPublish() && socDmSt === null && socTab === 'setup') { try { socDmSt = await socCall({ action: 'dm_status' }); } catch (_) { socDmSt = { connected: false }; } }
  if (socCanPublish() && socLi === null) { try { socLi = await socCall({ action: 'li_status' }); } catch (_) { socLi = { connected: false, error: true }; } }
  if (socCanPublish() && socX === null) { try { socX = await socCall({ action: 'x_status' }); } catch (_) { socX = { connected: false, error: true }; } }
  socRender();
}
function socShowTab(t) { socTab = t; loadSocial(); }
function socRender() {
  if (socTab === 'posts') return socRenderPosts();
  if (socTab === 'comments' && socCanPublish()) return socRenderComments();
  if (socTab === 'messages' && socCanPublish() && SOC_SHOW_MESSAGES) return socRenderMessages();
  if (socTab === 'setup') return socRenderSetup();
  if (socTab === 'schedule' && socCanPublish() && typeof socRenderSchedule === 'function') return socRenderSchedule();
  if (socTab === 'youtube' && socCanPublish() && typeof socRenderYt === 'function') return socRenderYt();
  socRenderCompose();
}

/* ── Adjusting one text for each channel ── */
function socTags(max) {
  return String(socPost.hashtags || '').split(/[\s,]+/).map(t => t.replace(/^#*/, '').replace(/[^\p{L}\p{N}_]/gu, '')).filter(Boolean).slice(0, max).map(t => '#' + t);
}
function socAuto(ch) {
  const base = String(socPost.base_text || '').trim(), link = String(socPost.link || '').trim();
  if (ch === 'linkedin') return [base, link, socTags(5).join(' ')].filter(Boolean).join('\n\n');
  if (ch === 'x' || ch === 'ig_post') return socText('linkedin');   // the LinkedIn post as it is
  return '';
}
function socText(ch) { if (socEdited[ch]) return socPost.texts[ch] || ''; return socAuto(ch); }
function socLen(ch, t) { return ch === 'x' ? t.replace(/https?:\/\/\S+/g, 'x'.repeat(23)).length : t.length; }

function socRenderCompose() {
  const p = socPost, can = socCanPublish();
  const chk = ([k, l, , col]) => `<label style="display:inline-flex;gap:6px;align-items:center;font-size:13px;font-weight:600;margin-right:14px;color:${col}"><input type="checkbox" ${p.channels[k] ? 'checked' : ''} onchange="socSet('ch',this.checked,'${k}')"> ${l}</label>`;
  const media = p.media_url ? (p.media_type === 'video'
      ? `<video src="${esc(p.media_url)}" style="max-width:100%;max-height:220px;border-radius:8px" controls></video>`
      : `<img src="${esc(p.media_url)}" style="max-width:100%;max-height:220px;border-radius:8px">`) : '';
  $('socBody').innerHTML = `<div style="display:grid;grid-template-columns:minmax(320px,1fr) minmax(360px,1.3fr);gap:18px;align-items:start">
    <div class="card card-pad">
      <div style="font-weight:800;margin-bottom:10px">${p.id ? 'Editing post #' + p.id : 'New post'}</div>
      <label class="field-label">Title (only for One View)</label><input class="field-input" value="${esc(p.title)}" oninput="socSet('title',this.value)" placeholder="e.g. ET front-page ad">
      <label class="field-label" style="margin-top:10px">LinkedIn post (main text)</label>
      <textarea class="field-input" rows="9" oninput="socSet('base_text',this.value)" placeholder="Write the LinkedIn post. X and Instagram post the same text as it is.">${esc(p.base_text)}</textarea>
      <label class="field-label" style="margin-top:10px">Link (optional)</label><input class="field-input" value="${esc(p.link)}" oninput="socSet('link',this.value)" placeholder="https://qnulabs.com/…">
      <label class="field-label" style="margin-top:10px">Hashtags</label><input class="field-input" value="${esc(p.hashtags)}" oninput="socSet('hashtags',this.value)" placeholder="QuantumSecurity PQC QNuLabs">
      <label class="field-label" style="margin-top:10px">Image or video</label>
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><input type="file" accept="image/*,video/mp4,video/quicktime" onchange="socUpload(this)" style="font-size:12px">
        ${p.media_url ? `<button class="btn btn-secondary btn-xs" onclick="socSet('media','')">Remove</button>` : ''}<span id="socUp" style="font-size:12px;color:var(--muted)"></span></div>
      <div style="margin-top:8px">${media}</div>
      <div style="font-size:11px;color:var(--muted);margin-top:4px">Instagram always needs an image or video. Stories look best upright (9:16). Images are converted to JPEG, which Instagram requires. Videos (MP4 or MOV, up to 95 MB) are posted to Instagram, LinkedIn and X; LinkedIn takes videos of 3 seconds to 30 minutes.</div>
      <div style="margin-top:14px;padding-top:12px;border-top:1px solid var(--border)">${SOC_CH.map(chk).join('')}</div>
      <div style="display:flex;gap:8px;margin-top:14px;flex-wrap:wrap">
        <button class="btn btn-secondary btn-sm" onclick="socSave()">Save draft</button>
        ${can ? `<button class="btn btn-primary btn-sm" onclick="socPublish()">Publish to selected channels</button>` : '<span style="font-size:12px;color:var(--muted)">Admin or CMO publishes saved drafts.</span>'}
        <button class="btn btn-secondary btn-sm" onclick="socNew()">New post</button>
      </div>
      <div id="socMsg" style="margin-top:10px;font-size:13px"></div>
    </div>
    <div id="socPreviews"></div></div>`;
  socRenderPreviews();
}
function socRenderPreviews() {
  const box = $('socPreviews'); if (!box) return;
  const p = socPost;
  box.innerHTML = SOC_CH.filter(([k]) => p.channels[k]).map(([k, l, max, col]) => {
    if (k === 'ig_story') return `<div class="card card-pad" style="margin-bottom:12px;border-top:3px solid ${col}"><div style="font-weight:800;color:${col}">${l}</div>
      <div style="font-size:12px;color:var(--muted);margin-top:4px">A story is the image or video only; Instagram does not take a caption for stories.${p.media_url ? '' : ' <b style="color:#c0392b">Add an image or video.</b>'}</div></div>`;
    const t = socText(k), n = socLen(k, t), over = max && n > max;
    return `<div class="card card-pad" style="margin-bottom:12px;border-top:3px solid ${col}">
      <div style="display:flex;justify-content:space-between;align-items:center"><div style="font-weight:800;color:${col}">${l}</div>
        <div style="display:flex;gap:8px;align-items:center">${k !== 'ig_story' ? `<button class="btn btn-secondary btn-xs" onclick="socSuggest('${k}')" ${socSug[k] && socSug[k].busy ? 'disabled' : ''} title="Get 3 versions of this post written for ${l} by AI (Gemini). Nothing changes until you pick one.">${socSug[k] && socSug[k].busy ? 'Writing…' : 'Suggest'}</button>` : ''}<div id="socCnt_${k}" style="font-size:11px;color:${over ? '#c0392b' : 'var(--muted)'};font-weight:${over ? 700 : 400}">${n.toLocaleString('en-IN')} / ${max.toLocaleString('en-IN')}${socEdited[k] ? ' · changed for ' + l + ' <a href="#" onclick="socReset(\'' + k + '\');return false">' + (k === 'linkedin' ? 'reset' : 'use the LinkedIn text') + '</a>' : k === 'linkedin' ? '' : ' · same as LinkedIn'}</div></div></div>
      <textarea id="socTa_${k}" class="field-input" rows="7" style="margin-top:6px;font-size:13px" oninput="socEdit('${k}',this.value)">${esc(t)}</textarea>
      ${socSugHtml(k, l, max)}
      ${k === 'ig_post' && over ? '<div style="font-size:12px;color:#c0392b;margin-top:4px">Instagram allows at most 2,200 characters. Shorten the LinkedIn post, or shorten the text in this box for Instagram only.</div>' : ''}
      ${k === 'ig_post' && !p.media_url ? '<div style="font-size:12px;color:#c0392b">Add an image or video for Instagram.</div>' : ''}</div>`;
  }).join('') || '<div class="card card-pad" style="color:var(--muted)">Tick at least one channel.</div>';
}
/* ── AI suggestions (Gemini): 3 versions of the post for one channel; nothing changes until one is picked ── */
let socSug = {};   // channel → { src, busy, items, error, model, needsKey }
async function socSuggest(k) {
  const src = socText('linkedin');
  if (String(socPost.base_text || '').trim().length < 20) return toast('Write the post first', 'error');
  socSug[k] = { src, busy: true }; socRenderPreviews();
  try {
    const r = await socCall({ action: 'suggest_post', channel: k, text: src, link: socPost.link || '', hashtags: socTags(15).join(' ') });
    socSug[k] = r.ok === false ? { src, error: r.error, needsKey: !!r.needs_key } : { src, items: r.versions || [], model: r.model || '' };
    if (r.ok !== false && !(r.versions || []).length) socSug[k].error = 'No suggestions came back. Try again.';
  } catch (e) { socSug[k] = { src, error: e.message }; }
  socRenderPreviews();
}
function socSugHtml(k, label, max) {
  const S = socSug[k]; if (!S) return '';
  if (S.busy) return `<div style="font-size:12px;color:var(--muted);margin-top:8px"><span class="spinner"></span> Writing 3 versions for ${label}…</div>`;
  const close = `<a href="#" onclick="delete socSug['${k}'];socRenderPreviews();return false" style="font-size:11px">close</a>`;
  if (S.error) return `<div style="font-size:12px;color:#c0392b;margin-top:8px">${esc(S.error)}${S.needsKey && socCanPublish() ? ' Open the Connections tab for the steps.' : ''} ${close}</div>`;
  const stale = S.src !== socText('linkedin');
  return `<div style="display:flex;justify-content:space-between;align-items:baseline;margin:10px 0 6px"><div style="font-size:11px;font-weight:700;color:var(--muted);text-transform:uppercase;letter-spacing:.04em">Suggestions for ${label}</div>${close}</div>
    ${stale ? '<div style="font-size:11.5px;color:#B45309;margin-bottom:6px">These were written for an earlier version of the post. Press Suggest again for new ones.</div>' : ''}
    <div style="display:grid;grid-template-columns:repeat(${Math.min(3, S.items.length)},1fr);gap:8px">${S.items.map((v, i) => {
      const on = socText(k) === v.text;
      return `<div style="border:${on ? '2px solid #FF4801' : '1px solid var(--border)'};background:${on ? 'rgba(255,72,1,.05)' : 'var(--surface2)'};border-radius:10px;padding:8px 10px;display:flex;flex-direction:column;min-width:0">
        <div style="font-size:12px;font-weight:800">${i + 1}. ${esc(v.name || 'Version ' + (i + 1))}${on ? ' <span style="color:#FF4801">✓ in use</span>' : ''}</div>
        <div style="font-size:10.5px;color:${v.too_long ? '#c0392b' : 'var(--muted)'};margin:2px 0 4px">${esc(v.note || '')} · ${Number(v.length || 0).toLocaleString('en-IN')} / ${max.toLocaleString('en-IN')}</div>
        ${v.check ? `<div style="font-size:10.5px;color:#B45309;margin-bottom:4px">${esc(v.check)}</div>` : ''}
        <div style="font-size:11.5px;line-height:1.4;white-space:pre-wrap;max-height:150px;overflow:auto;margin-bottom:6px">${esc(v.text)}</div>
        <button class="btn btn-xs ${on ? 'btn-secondary' : 'btn-primary'}" style="margin-top:auto;align-self:flex-start" ${on || v.too_long ? 'disabled' : ''} onclick="socUseSug('${k}',${i})">${on ? 'In use' : v.too_long ? 'Too long' : 'Use this'}</button></div>`;
    }).join('')}</div>
    <div style="font-size:10.5px;color:var(--muted);margin-top:5px">Written by AI (Google Gemini${S.model ? ', ' + esc(S.model) : ''}). Read it before publishing: it is told to keep your facts and figures, and figures that are not in your post are pointed out.${k === 'linkedin' ? ' X and Instagram follow the LinkedIn text, so a LinkedIn version you pick is used there too unless you change them.' : ''}</div>`;
}
function socUseSug(k, i) {
  const v = socSug[k] && socSug[k].items[i]; if (!v) return;
  socEdited[k] = true; socPost.texts[k] = v.text; socRenderPreviews();
  toast('Using suggestion ' + (i + 1) + ' for ' + SOC_CH.find(c => c[0] === k)[1] + '. You can still edit it.', 'success');
}
function socSet(f, v, k) {
  if (f === 'ch') { socPost.channels[k] = v; socRenderPreviews(); return; }
  if (f === 'media') { socPost.media_url = v; socPost.media_type = ''; socRenderCompose(); return; }
  socPost[f] = v; socRenderPreviewsSoft();
}
// Keep the cursor in the field being typed in: only redraw previews that were not edited by hand
let socTimer = null;
function socRenderPreviewsSoft() { clearTimeout(socTimer); socTimer = setTimeout(socRenderPreviews, 250); }
function socEdit(k, v) {
  socEdited[k] = true; socPost.texts[k] = v;
  if (k === 'linkedin') socSyncFollowers();
}
// Refresh the X and Instagram boxes that follow the LinkedIn text, without redrawing the box being typed in
function socSyncFollowers() {
  ['x', 'ig_post'].forEach(k => {
    if (socEdited[k]) return;
    const box = $('socTa_' + k), cnt = $('socCnt_' + k);
    if (!box) return;
    box.value = socText(k);
    const max = SOC_CH.find(c => c[0] === k)[2], n = socLen(k, box.value), over = n > max;
    if (cnt) { cnt.textContent = `${n.toLocaleString('en-IN')} / ${max.toLocaleString('en-IN')} · same as LinkedIn`; cnt.style.color = over ? '#c0392b' : 'var(--muted)'; cnt.style.fontWeight = over ? 700 : 400; }
  });
}
function socReset(k) { delete socEdited[k]; delete socPost.texts[k]; socRenderPreviews(); }
function socNew() { socPost = socBlank(); socEdited = {}; socSug = {}; socTab = 'compose'; socRenderCompose(); }

async function socUpload(input) {
  let file = input.files[0]; if (!file) return;
  const msg = $('socUp'); msg.textContent = 'Uploading…';
  try {
    let type = file.type.startsWith('video') ? 'video' : 'image', body = file, ct = file.type || 'application/octet-stream', ext = (file.name.split('.').pop() || '').toLowerCase();
    if (type === 'image' && !/jpe?g/i.test(file.type)) {      // Instagram accepts JPEG only
      const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = URL.createObjectURL(file); });
      const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0);
      body = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.92)); ct = 'image/jpeg'; ext = 'jpg';
    }
    if (body.size > 95 * 1024 * 1024) throw new Error('File is over 95 MB');
    const name = `${new Date().toISOString().slice(0, 10)}/${Date.now()}_${file.name.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40)}.${ext || (type === 'video' ? 'mp4' : 'jpg')}`;
    const r = await fetch(`${SUPA_URL}/storage/v1/object/social-media/${name}`, { method: 'POST', headers: { apikey: SUPA_KEY, Authorization: 'Bearer ' + await getToken(), 'Content-Type': ct }, body });
    if (!r.ok) throw new Error(await r.text());
    socPost.media_url = `${SUPA_URL}/storage/v1/object/public/social-media/${name}`; socPost.media_type = type;
    socRenderCompose();
  } catch (e) { msg.textContent = 'Upload failed: ' + e.message; }
}

function socRow() {
  const texts = {}; SOC_CH.forEach(([k]) => { if (k !== 'ig_story') texts[k] = socText(k); });
  texts.edited = Object.keys(socEdited).filter(k => socEdited[k]);      // channels whose text was changed by hand
  return { title: socPost.title, base_text: socPost.base_text, link: socPost.link, hashtags: socPost.hashtags, media_url: socPost.media_url, media_type: socPost.media_type,
    channels: socPost.channels, texts, status: socPost.status || 'draft', updated_at: new Date().toISOString() };
}
async function socSave(quiet) {
  if (!String(socPost.base_text || '').trim()) { if (!quiet) toast('Write the post text first', 'error'); return false; }
  try {
    const row = socRow();
    if (socPost.id) await sbFetch('social_posts?id=eq.' + socPost.id, { method: 'PATCH', body: JSON.stringify(row) });
    else { row.created_by = (SESSION && SESSION.email) || ''; const r = await sbFetch('social_posts', { method: 'POST', body: JSON.stringify(row) }); socPost.id = r && r[0] && r[0].id; }
    if (!quiet) { toast('Draft saved', 'success'); socRenderCompose(); }
    return true;
  } catch (e) { toast('Could not save: ' + e.message, 'error'); return false; }
}

/* ── Publishing ── */
async function socLog(ch, status, permalink, message) {
  try { await sbFetch('social_post_log', { method: 'POST', body: JSON.stringify({ post_id: socPost.id, channel: ch, status, by_email: (SESSION && SESSION.email) || '', permalink: permalink || '', message: message || '' }) }); } catch (_) {}
}
async function socPublish() {
  const p = socPost, sel = SOC_CH.filter(([k]) => p.channels[k]);
  if (!sel.length) return toast('Tick at least one channel', 'error');
  if ((p.channels.ig_post || p.channels.ig_story) && !p.media_url) return toast('Instagram needs an image or video', 'error');
  const over = sel.find(([k, , max]) => max && socLen(k, socText(k)) > max); if (over) return toast(over[1] + ' text is too long', 'error');
  if (!(await socConfirm(sel))) return;
  if (!(await socSave(true))) { socModalClose(); return; }
  const out = [];
  socModalBody('<div style="padding:30px 0;text-align:center;color:var(--muted)"><span class="spinner"></span> <span id="socPubMsg">Publishing…</span></div>', '');
  // Instagram: posted directly by the server once connected
  for (const k of ['ig_post', 'ig_story']) {
    if (!p.channels[k]) continue;
    if (!socIg || !socIg.connected) { out.push([k, 'manual']); continue; }
    try {
      const r = await socCall({ action: 'ig_publish', kind: k === 'ig_story' ? 'story' : 'post', media_url: p.media_url, media_type: p.media_type || 'image', caption: k === 'ig_post' ? socText('ig_post') : '', post_id: p.id });
      out.push([k, 'posted', r.permalink]);
    } catch (e) { out.push([k, 'failed', '', e.message]); }
  }
  const isVid = p.media_url && p.media_type === 'video';
  if (p.channels.linkedin) {
    if (socLi && socLi.connected) {
      try {
        const extra = isVid ? { video: await socVideoLinkedIn(p.media_url) } : { media_url: p.media_url, media_type: p.media_type };
        socPubMsg('Posting on LinkedIn\u2026');
        const r = await socCall({ action: 'li_publish', text: socText('linkedin'), ...extra, alt: p.title, title: p.title, post_id: p.id }); out.push(['linkedin', 'posted', r.permalink]);
      }
      catch (e) { out.push(['linkedin', 'failed', '', e.message]); }
    } else out.push(['linkedin', 'manual']);
  }
  if (p.channels.x) {
    if (socX && socX.connected) {
      try {
        const extra = isVid ? { media_id: await socVideoX(p.media_url) } : { media_url: p.media_url, media_type: p.media_type };
        socPubMsg('Posting on X\u2026');
        const r = await socCall({ action: 'x_publish', text: socText('x'), ...extra, post_id: p.id }); out.push(['x', 'posted', r.permalink]);
      }
      catch (e) { out.push(['x', 'failed', '', e.message + (/long|length|shorter|186|too many/i.test(e.message) ? ' (X refused the length: check that the connected X account still has X Premium)' : '')]); }
    } else out.push(['x', 'manual']);
  }
  const done = out.filter(o => o[1] === 'posted').length, failed = out.filter(o => o[1] === 'failed').length;
  socPost.status = failed || out.some(o => o[1] === 'manual') ? 'partly published' : 'published';
  await socSave(true);
  const lab = k => SOC_CH.find(c => c[0] === k)[1];
  const icon = k => `<span style="width:30px;height:30px;border-radius:8px;background:${SOC_CH.find(c => c[0] === k)[3]};color:#fff;display:inline-flex;align-items:center;justify-content:center;font-weight:800;font-size:12px;flex:none">${{ linkedin: 'in', x: 'X', ig_post: 'IG', ig_story: 'IG' }[k]}</span>`;
  const row = (k, right, sub) => `<div style="display:flex;align-items:center;gap:12px;padding:12px 0;border-bottom:1px solid var(--border)">${icon(k)}<div style="flex:1"><div style="font-weight:700">${lab(k)}</div>${sub ? `<div style="font-size:12px;color:var(--muted);margin-top:2px">${sub}</div>` : ''}</div>${right}</div>`;
  const html = out.map(([k, st, link, err]) => {
    if (st === 'posted') return row(k, `<span style="font-size:12px;font-weight:700;color:#10B981;background:#10B98118;border-radius:20px;padding:4px 12px">Posted</span>${link ? ` <a class="btn btn-secondary btn-xs" href="${esc(link)}" target="_blank" rel="noopener">View</a>` : ''}`, '');
    if (st === 'failed') return row(k, `<span style="font-size:12px;font-weight:700;color:#EF4444;background:#EF444418;border-radius:20px;padding:4px 12px">Failed</span>`, esc(err));
    if (k === 'x') return row(k, `${socCanShare() ? `<button class="btn btn-sm" style="background:#111;color:#fff" onclick="socShare('x',this)">Share to X app</button> ` : ''}<button class="btn btn-sm ${socCanShare() ? 'btn-secondary' : ''}" style="${socCanShare() ? '' : 'background:#111;color:#fff'}" onclick="socOpenX(this)">Open X</button>`, p.media_url && p.media_type !== 'video' ? 'Text is ready and the image is copied: press Ctrl+V in the X post box, then Post.' : 'Text is ready; press Post on X.');
    if (k === 'linkedin') return row(k, `<button class="btn btn-sm" style="background:#0A66C2;color:#fff" onclick="socOpenLinkedIn(this)">Copy and open</button>`, 'Paste into the post box, add the image, press Post.');
    return row(k, `<button class="btn btn-sm" style="background:#C13584;color:#fff" onclick="socOpenInstagram('${k}',this)">Copy and open</button>`, 'Instagram is not connected yet: caption is copied and media downloaded.');
  }).join('');
  const head = failed ? `${done} posted, ${failed} failed` : out.some(o => o[1] === 'manual') ? (done ? `${done} posted. Finish the rest below.` : 'Finish posting below.') : 'All posted';
  if ($('socModalT')) $('socModalT').textContent = failed ? 'Publishing finished' : 'Post published'; if ($('socModal')) delete $('socModal').dataset.busy;
  socModalBody(`<div style="font-size:13px;color:var(--muted);margin-bottom:4px">${head}</div>${html}`, '<button class="btn btn-primary btn-sm" onclick="socModalClose();socTab=\'posts\';loadSocial()">Done</button>');
  $('socMsg').innerHTML = '';
  if (done) toast(`Posted to ${done} channel${done === 1 ? '' : 's'}`, 'success');
}
/* ── Clean pop-up used for confirming and showing results ── */
function socModal(title, body, foot) {
  socModalClose();
  const o = document.createElement('div'); o.id = 'socModal';
  o.style.cssText = 'position:fixed;inset:0;background:rgba(15,23,42,.55);backdrop-filter:blur(2px);z-index:99999;display:flex;align-items:center;justify-content:center;padding:20px';
  o.innerHTML = `<div style="background:var(--surface,#fff);border-radius:16px;width:100%;max-width:520px;max-height:88vh;display:flex;flex-direction:column;box-shadow:0 20px 60px rgba(0,0,0,.3);overflow:hidden">
    <div style="padding:18px 22px;border-bottom:1px solid var(--border);display:flex;align-items:center;justify-content:space-between"><div id="socModalT" style="font-size:16px;font-weight:800">${title}</div>
      <button onclick="socModalClose()" style="background:none;border:none;font-size:20px;cursor:pointer;color:var(--muted);line-height:1">✕</button></div>
    <div id="socModalB" style="padding:14px 22px;overflow:auto;flex:1">${body}</div>
    <div id="socModalF" style="padding:14px 22px;border-top:1px solid var(--border);display:flex;justify-content:flex-end;gap:8px">${foot}</div></div>`;
  o.addEventListener('click', e => { if (e.target === o && !o.dataset.busy) socModalClose(); });
  document.body.appendChild(o);
}
function socPubMsg(t) { const m = $('socPubMsg'); if (m) m.textContent = t; }
// Videos for LinkedIn and X: One View sends the video in parts, then waits until the platform has processed it
async function socVideoLinkedIn(url) {
  socPubMsg('Sending the video to LinkedIn\u2026');
  const { video } = await socCall({ action: 'li_video_upload', media_url: url });
  for (let i = 0; i < 90; i++) {   // up to about 6 minutes
    const s = await socCall({ action: 'li_video_status', video });
    if (s.status === 'AVAILABLE') return video;
    if (s.status === 'PROCESSING_FAILED') throw new Error('LinkedIn could not process the video' + (s.error ? ': ' + s.error : '') + '. LinkedIn takes MP4 videos of 3 seconds to 30 minutes.');
    socPubMsg('LinkedIn is processing the video\u2026 (' + (i + 1) * 4 + ' s)');
    await new Promise(r => setTimeout(r, 4000));
  }
  throw new Error('LinkedIn is still processing the video. Try publishing to LinkedIn again in a few minutes.');
}
async function socVideoX(url) {
  socPubMsg('Sending the video to X\u2026');
  const up = await socCall({ action: 'x_video_upload', media_url: url });
  let st = up.state, wait = up.wait || 3, t = 0;
  while (st !== 'succeeded') {
    if (st === 'failed') throw new Error('X could not process the video. X takes MP4 or MOV videos (H.264 video, AAC sound).');
    if (t > 360) throw new Error('X is still processing the video. Try publishing to X again in a few minutes.');
    await new Promise(r => setTimeout(r, Math.min(Math.max(wait, 2), 15) * 1000)); t += Math.min(Math.max(wait, 2), 15);
    const s = await socCall({ action: 'x_video_status', media_id: up.media_id });
    if (s.error) throw new Error(s.error);
    st = s.state; wait = s.wait;
    socPubMsg('X is processing the video\u2026' + (s.progress ? ' ' + s.progress + '%' : ''));
  }
  return up.media_id;
}
function socModalBody(body, foot) { const b = $('socModalB'), f = $('socModalF'); if (b) b.innerHTML = body; if (f) f.innerHTML = foot; }
function socModalClose() { const o = $('socModal'); if (o) o.remove(); if (window._socResolve) { const r = window._socResolve; window._socResolve = null; r(false); } }
function socAsk(title, text, okLabel, okColor) {
  return new Promise(res => {
    socModal(title, `<div style="font-size:14px;line-height:1.5">${text}</div>`,
      `<button class="btn btn-secondary btn-sm" onclick="socModalClose()">Cancel</button><button class="btn btn-sm" style="background:${okColor || 'var(--accent,#FF4801)'};color:#fff" id="socOk">${okLabel}</button>`);
    window._socResolve = res;
    $('socOk').onclick = () => { window._socResolve = null; socModalClose(); res(true); };
  });
}
function socConfirm(sel) {
  return new Promise(res => {
    const auto = k => ((k === 'ig_post' || k === 'ig_story') && socIg && socIg.connected) || (k === 'linkedin' && socLi && socLi.connected) || (k === 'x' && socX && socX.connected);
    const xCost = () => /https?:\/\/|www\.|\b[a-z0-9-]+\.(com|in|io|org|net|co|ai)\b/i.test(socText('x')) ? 'X charges about $0.20 for this post because it has a link' : 'X charges about $0.015 for this post';
    const rows = sel.map(([k, l, , col]) => `<div style="display:flex;align-items:center;gap:12px;padding:11px 0;border-bottom:1px solid var(--border)">
      <span style="width:30px;height:30px;border-radius:8px;background:${col};color:#fff;display:inline-flex;align-items:center;justify-content:center;font-weight:800;font-size:12px;flex:none">${{ linkedin: 'in', x: 'X', ig_post: 'IG', ig_story: 'IG' }[k]}</span>
      <div style="flex:1"><div style="font-weight:700">${l}</div><div style="font-size:12px;color:var(--muted);margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:330px">${k === 'ig_story' ? 'Image or video only' : esc(socText(k).replace(/\s+/g, ' ').slice(0, 90))}</div>${k === 'x' && auto('x') ? `<div style="font-size:11px;color:#B45309;margin-top:2px">${xCost()} (paid from X API credits)</div>` : ''}</div>
      <span style="font-size:11px;font-weight:700;border-radius:20px;padding:3px 10px;${auto(k) ? 'color:#10B981;background:#10B98118' : 'color:#B45309;background:#F59E0B1f'}">${auto(k) ? 'Posts now' : 'You press Post'}</span></div>`).join('');
    const media = socPost.media_url ? (socPost.media_type === 'video' ? `<video src="${esc(socPost.media_url)}" style="width:72px;height:72px;object-fit:cover;border-radius:10px"></video>` : `<img src="${esc(socPost.media_url)}" style="width:72px;height:72px;object-fit:cover;border-radius:10px">`) : '';
    socModal('Publish this post?', `<div style="display:flex;gap:12px;align-items:center;margin-bottom:6px">${media}<div style="font-size:13px;color:var(--muted)">${esc(socPost.title || String(socPost.base_text || '').slice(0, 120))}</div></div>${rows}
      <div style="font-size:12px;color:var(--muted);margin-top:10px">"You press Post" channels open with the text ready in the next step.</div>`,
      `<button class="btn btn-secondary btn-sm" onclick="socModalClose()">Cancel</button><button class="btn btn-primary btn-sm" id="socOk">Publish</button>`);
    window._socResolve = res;
    $('socOk').onclick = () => { window._socResolve = null; $('socModal').dataset.busy = '1'; $('socModalT').textContent = 'Publishing'; res(true); };
  });
}
async function socCopy(t) { try { await navigator.clipboard.writeText(t); return true; } catch (_) { return false; } }
function socDoneBtn(b) { if (b) { b.textContent = 'Opened'; b.style.background = '#6B7280'; } }
// On a phone (and some computers) the system share sheet can hand the X / LinkedIn / Instagram app the text AND the picture together.
async function socShareFile() {
  if (!socPost.media_url) return null;
  try {
    const blob = await (await fetch(socPost.media_url)).blob();
    const ext = socPost.media_type === 'video' ? 'mp4' : 'jpg';
    return new File([blob], 'qnu-post.' + ext, { type: blob.type || (ext === 'mp4' ? 'video/mp4' : 'image/jpeg') });
  } catch (_) { return null; }
}
function socCanShare() { return !!(navigator.share && navigator.canShare); }
async function socShare(k, b) {
  const text = k === 'ig_story' ? '' : socText(k), f = await socShareFile();
  const data = f && navigator.canShare({ files: [f] }) ? { files: [f], text } : { text };
  try { await navigator.clipboard.writeText(text); } catch (_) {}   // some apps ignore shared text: it is on the clipboard too
  try { await navigator.share(data); socDoneBtn(b); socLog(k, 'opened', '', 'shared from device'); }
  catch (e) { if (e && e.name !== 'AbortError') toast('Sharing is not available here: use Open instead', 'error'); }
}
// X's "post" link can carry the text but not a picture, so the picture is put on the clipboard: press Ctrl+V in X's post box.
async function socCopyImage() {
  if (!socPost.media_url || socPost.media_type === 'video' || !window.ClipboardItem) return false;
  try {
    const png = (async () => {
      const blob = await (await fetch(socPost.media_url)).blob();
      const img = await createImageBitmap(blob);
      const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; c.getContext('2d').drawImage(img, 0, 0);
      return await new Promise(r => c.toBlob(r, 'image/png'));
    })();
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);
    return true;
  } catch (_) { return false; }
}
async function socOpenX(b) {
  socDoneBtn(b);
  const t = socText('x');
  if (t.length > 1500) {                 // too long to pass in a link: copy it and open the X post box instead
    const ok = await socCopy(t);
    window.open('https://x.com/compose/post', '_blank', 'noopener');
    toast(ok ? 'X text copied: paste it into the post box' + (socPost.media_url ? ', then add the image or video with the media button' : '') : 'Could not copy automatically: copy the X text from the preview', ok ? 'success' : 'error');
    socLog('x', 'opened'); return;
  }
  const w = window.open('https://x.com/intent/post?text=' + encodeURIComponent(t), '_blank', 'noopener');
  const img = await socCopyImage();
  if (socPost.media_url) toast(img ? 'Image copied: click in the X post box and press Ctrl+V to add it' : (socPost.media_type === 'video' ? 'Add the video on X: use the media button there' : 'Could not copy the image: add it on X with the media button'), img ? 'success' : 'error');
  socLog('x', 'opened');
}
async function socOpenLinkedIn(b) {
  socDoneBtn(b);
  const ok = await socCopy(socText('linkedin'));
  window.open(socSettings.linkedin_page_url || 'https://www.linkedin.com/feed/', '_blank', 'noopener');
  toast(ok ? 'LinkedIn text copied: paste it into the post box' : 'Could not copy automatically: copy the LinkedIn text from the preview', ok ? 'success' : 'error');
  socLog('linkedin', 'opened');
}
async function socOpenInstagram(k, b) {
  socDoneBtn(b);
  if (k === 'ig_post') await socCopy(socText('ig_post'));
  if (socPost.media_url) { const a = document.createElement('a'); a.href = socPost.media_url + '?download='; a.download = ''; document.body.appendChild(a); a.click(); a.remove(); }
  window.open('https://www.instagram.com/', '_blank', 'noopener');
  socLog(k, 'opened');
}

/* ── Posts and activity log ── */
async function socRenderPosts() {
  const b = $('socBody'); b.innerHTML = '<div class="loading-row"><span class="spinner"></span> Loading…</div>';
  try {
    const [posts, log] = await Promise.all([sbFetch('social_posts?select=*&order=updated_at.desc&limit=200'), sbFetch('social_post_log?select=*&order=at.desc&limit=500')]);
    socList = posts || [];
    const dt = v => v ? new Date(v).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
    const lab = k => (SOC_CH.find(c => c[0] === k) || [0, { ig_reply: 'Instagram comment reply', li_reply: 'LinkedIn comment reply', ig_dm: 'Instagram message', youtube: 'YouTube', yt_reply: 'YouTube comment reply' }[k] || k])[1];
    const stCol = { posted: '#10B981', opened: '#F59E0B', failed: '#EF4444', deleted: '#6B7280' }, stLab = { posted: 'Posted', opened: 'Opened to post', failed: 'Failed', deleted: 'Deleted' };
    b.innerHTML = `<div class="card card-pad" style="margin-bottom:16px"><div style="font-weight:800;margin-bottom:8px">Posts</div>
      ${socList.length ? `<div style="overflow-x:auto"><table><thead><tr><th>Updated</th><th>Title / text</th><th>Channels</th><th>Status</th><th>By</th><th></th></tr></thead><tbody>
      ${socList.map(p => `<tr><td style="white-space:nowrap">${dt(p.updated_at)}</td><td style="white-space:normal;max-width:420px"><b>${esc(p.title || '')}</b> ${esc(String(p.base_text || '').slice(0, 120))}</td>
        <td>${Object.keys(p.channels || {}).filter(k => p.channels[k]).map(lab).join(', ')}</td><td>${esc(p.status || '')}</td><td>${esc(p.created_by || '')}</td>
        <td><button class="btn btn-secondary btn-xs" onclick="socOpenPost(${p.id})">Open</button></td></tr>`).join('')}</tbody></table></div>` : '<div style="color:var(--muted);font-size:13px">No posts yet.</div>'}</div>
      <div class="card card-pad"><div style="font-weight:800;margin-bottom:8px">Activity log</div>
      ${(log || []).length ? `<div style="overflow-x:auto"><table><thead><tr><th>When</th><th>Post</th><th>Channel</th><th>Result</th><th>By</th><th>Link / note</th></tr></thead><tbody>
      ${log.map(l => `<tr><td style="white-space:nowrap">${dt(l.at)}</td><td>${l.post_id ? '#' + l.post_id : ''}</td><td>${esc(lab(l.channel))}</td>
        <td><span style="font-size:11px;font-weight:700;color:${stCol[l.status] || '#6B7280'}">${stLab[l.status] || esc(l.status)}</span></td><td>${esc(l.by_email || '')}</td>
        <td style="white-space:normal">${l.permalink ? `<a href="${esc(l.permalink)}" target="_blank" rel="noopener">view post</a>` : ''} ${esc(l.message || '')}</td></tr>`).join('')}</tbody></table></div>`
        : '<div style="color:var(--muted);font-size:13px">Nothing published yet.</div>'}
      <div style="font-size:11px;color:var(--muted);margin-top:8px">"Opened to post" means One View opened LinkedIn, X or Instagram with the text ready; the final Post click happens there.</div></div>`;
  } catch (e) { b.innerHTML = `<div class="card card-pad" style="color:#c0392b">${esc(e.message)}</div>`; }
}
function socOpenPost(id) {
  const p = socList.find(x => x.id === id); if (!p) return;
  if (p.channels && p.channels.youtube && typeof socYtOpenDraft === 'function') return socYtOpenDraft(p);
  socPost = Object.assign(socBlank(), p, { channels: Object.assign({}, p.channels || {}), texts: Object.assign({}, p.texts || {}) });
  socEdited = {}; socSug = {};
  if (Array.isArray(socPost.texts.edited)) socPost.texts.edited.forEach(k => { socEdited[k] = true; });
  else if (socPost.texts.linkedin && socPost.texts.linkedin !== socAuto('linkedin')) socEdited.linkedin = true;   // drafts saved before: X and Instagram follow the LinkedIn text again
  socTab = 'compose'; loadSocial();
}

/* ── Connections (Admin / CMO) ── */
function socRenderSetup() {
  const ig = socIg || {};
  $('socBody').innerHTML = `<div class="card card-pad" style="max-width:780px;margin-bottom:16px">
    <div style="font-weight:800;font-size:15px;color:#C13584">Instagram</div>
    ${ig.connected ? `<div style="margin:8px 0;font-size:13px">Connected as <b>@${esc(ig.username || '')}</b>. ${ig.expires_at ? 'The access key renews itself automatically; current key valid to ' + new Date(ig.expires_at).toLocaleDateString('en-IN') + '.' : 'The access key does not expire.'}</div>
      <button class="btn btn-secondary btn-sm" onclick="socIgDisconnect()">Disconnect</button>
      <details style="margin-top:10px"><summary style="cursor:pointer;font-size:13px;font-weight:600">Update token (for example to allow comments and messages)</summary>
        <div style="font-size:12px;color:var(--muted);margin:6px 0">Meta Business Settings → Users → System users → OneView Publisher → Generate new token → app QNu One View → tick <b>instagram_basic, instagram_content_publish, instagram_manage_comments, instagram_manage_insights, instagram_manage_messages</b> → Generate. Paste it here (never in chat).</div>
        <label class="field-label">New access token</label><input id="socIgTok" class="field-input" type="password" placeholder="Paste the new token">
        <label class="field-label" style="margin-top:8px">Instagram account ID</label><input id="socIgId" class="field-input" value="${esc(String(ig.account_id || '').replace(/^fb\|/, ''))}">
        <div style="display:flex;gap:8px;margin-top:8px"><button class="btn btn-primary btn-sm" onclick="socIgConnect(this)">Update token</button><span id="socIgMsg" style="font-size:12px"></span></div></details>`
      : `<div style="margin:8px 0;font-size:13px">Not connected. Until it is, Publish copies the caption, downloads the media and opens Instagram for you to post.</div>
      <label class="field-label">Access token</label><input id="socIgTok" class="field-input" type="password" placeholder="Paste the token from Meta (Instagram-login token or business system-user token)">
      <label class="field-label" style="margin-top:8px">Instagram account ID (needed for a business system-user token)</label><input id="socIgId" class="field-input" placeholder="e.g. 17841400000000000 (Business Settings → Accounts → Instagram accounts)">
      <div style="display:flex;gap:8px;margin-top:8px"><button class="btn btn-primary btn-sm" onclick="socIgConnect(this)">Connect</button><span id="socIgMsg" style="font-size:12px"></span></div>
      <div style="font-size:11px;color:var(--muted);margin-top:6px">The token is sent straight to the server and stored where only the server can read it. Never paste it in chat or email.</div>`}
    ${SOC_SHOW_MESSAGES ? socDmSetupHtml() : ''}
  </div>
  <div class="card card-pad" style="max-width:780px">
    <div style="font-weight:800;font-size:15px;color:#0A66C2">LinkedIn company page</div>
    ${socLi && socLi.connected ? `<div style="margin:8px 0;font-size:13px">Connected: One View posts to <b>${esc(socLi.org)}</b>${socLi.expires_at ? ' (access valid to ' + new Date(socLi.expires_at).toLocaleDateString('en-IN') + ')' : ''}.</div>
      ${(socLi.orgs || []).length > 1 ? `<label class="field-label">Post to page</label><select class="field-select" onchange="socLiPick(this.value)">${socLi.orgs.map(o => `<option value="${esc(o.id)}"${o.id === socLi.org_id ? ' selected' : ''}>${esc(o.name)}</option>`).join('')}</select>` : ''}
      <div style="display:flex;gap:8px;margin-top:8px"><button class="btn btn-secondary btn-sm" onclick="socLiConnect()">Reconnect</button><button class="btn btn-secondary btn-sm" onclick="socLiDisconnect()">Disconnect</button></div>`
    : `<div style="margin:8px 0;font-size:13px">${socLi && socLi.configured ? 'Ready to connect. Sign in with a LinkedIn account that is an admin of the QNu Labs page.' : 'Waiting for the LinkedIn app: add LINKEDIN_CLIENT_ID and LINKEDIN_CLIENT_SECRET to the Supabase secrets.'} Until it is connected, Publish copies the text and opens the page below.</div>
      ${socLi && socLi.configured ? '<button class="btn btn-sm" style="background:#0A66C2;color:#fff" onclick="socLiConnect()">Connect LinkedIn</button>' : ''}`}
    <div style="font-size:13px;margin:14px 0 6px">Page address used when posting by hand:</div>
    <input id="socLiUrl" class="field-input" value="${esc(socSettings.linkedin_page_url || '')}">
    <button class="btn btn-secondary btn-sm" style="margin-top:8px" onclick="socSaveSetting('linkedin_page_url', $('socLiUrl').value)">Save</button>
    <div style="font-weight:800;font-size:15px;margin-top:18px">X</div>
    ${socX && socX.connected ? `<div style="margin:8px 0;font-size:13px">Connected: One View posts as <b>@${esc(socX.username)}</b>${socX.name ? ' (' + esc(socX.name) + ')' : ''}. Each post is paid from the X API credits in the X Developer Console: about $0.015 a post, or $0.20 if the post contains a link. Videos still open X for you to post.</div>
      <div style="display:flex;gap:8px"><button class="btn btn-secondary btn-sm" onclick="socXConnect()">Reconnect</button><button class="btn btn-secondary btn-sm" onclick="socXDisconnect()">Disconnect</button></div>`
    : `<div style="font-size:13px;margin-top:6px">${socX && socX.configured ? 'Ready to connect. Sign in with the QNu Labs X account. One View never sees the X password.' : 'Not set up: Publish opens X with the text ready in whichever X account is signed in on your browser. To post straight from One View, create an app in the X Developer Console, buy API credits, and add X_CLIENT_ID and X_CLIENT_SECRET to the Supabase secrets.'}</div>
      ${socX && socX.configured ? '<button class="btn btn-sm" style="background:#111;color:#fff;margin-top:8px" onclick="socXConnect()">Connect X</button>' : ''}`}
  </div>
  <div class="card card-pad" style="max-width:780px;margin-top:16px">
    <div style="font-weight:800;font-size:15px">Comment replies</div>
    <div style="font-size:13px;margin:6px 0">Suggested replies: <b>${socIg && socIg.ai ? 'written by AI (Gemini, free tier)' : 'ready-made answers'}</b>. ${socIg && socIg.ai ? '' : 'For replies written for each comment, create a free key at aistudio.google.com → Get API key, and add it in Supabase → Edge Functions → Secrets as <b>GEMINI_API_KEY</b>. On the free tier Google may use the text sent (public comments and our post) to improve its products.'}</div>
    ${SOC_SHOW_MESSAGES ? `<label style="display:flex;gap:8px;align-items:flex-start;font-size:13px;margin:8px 0 10px;cursor:pointer"><input type="checkbox" ${socSettings.ai_for_messages === 'on' ? 'checked' : ''} onchange="socSaveSetting('ai_for_messages', this.checked ? 'on' : '')" style="margin-top:3px"><span>Also use AI for <b>direct message</b> suggestions. Off by default: messages are private, and on Gemini's free tier Google may keep and use the text sent. When off, messages get ready-made suggestions.</span></label>` : ''}
    <label class="field-label">Reply guidelines (tone, what to say and avoid, where to send people)</label>
    <textarea id="socGuide" class="field-input" rows="5" placeholder="Leave empty to use the built-in QNu Labs guidelines">${esc(socSettings.reply_guidelines || '')}</textarea>
    <div style="display:flex;gap:8px;margin-top:8px"><button class="btn btn-secondary btn-sm" onclick="socSaveSetting('reply_guidelines', $('socGuide').value)">Save guidelines</button>
      <button class="btn btn-secondary btn-sm" onclick="socGuideDefault()">Show built-in guidelines</button></div>
  </div>
  <div class="card card-pad" style="max-width:780px;margin-top:16px">
    <div style="font-weight:800;font-size:15px">Post suggestions</div>
    <div style="font-size:13px;margin:6px 0">The <b>Suggest</b> button on each channel in Compose writes 3 versions of the post for that channel with AI: <b>${socIg && socIg.ai ? 'ready (Gemini key is set)' : 'not set up yet'}</b>. ${socIg && socIg.ai ? '' : 'It uses Google Gemini, which is free: sign in at aistudio.google.com with a QNu Labs Google account, choose Get API key, then Create API key, and add it in Supabase → Edge Functions → Secrets with the name <b>GEMINI_API_KEY</b>. Please don\'t paste the key in a chat or email.'} On the free tier Google may keep and use the text sent to improve its products, so avoid using Suggest for announcements that must stay confidential until they are published.</div>
    <label class="field-label">About QNu Labs and our voice, for suggestions (audience, tone, words to use or avoid)</label>
    <textarea id="socPostGuide" class="field-input" rows="4" placeholder="Leave empty to use the built-in description">${esc(socSettings.post_guidelines || '')}</textarea>
    <div style="display:flex;gap:8px;margin-top:8px"><button class="btn btn-secondary btn-sm" onclick="socSaveSetting('post_guidelines', $('socPostGuide').value)">Save</button>
      <button class="btn btn-secondary btn-sm" onclick="socPostGuideDefault()">Show built-in description</button></div>
  </div>${typeof socYtSetupHtml === 'function' ? socYtSetupHtml() : ''}`;
  if (typeof socYtSetupLoad === 'function') socYtSetupLoad();
}
async function socLiConnect() {
  try {
    const st = (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2)); localStorage.setItem('li_state', st);
    const r = await socCall({ action: 'li_auth_url', state: st }); location.href = r.url;
  } catch (e) { toast(e.message, 'error'); }
}
// X sign-in uses PKCE: a one-time secret stays in this browser, and only its fingerprint goes to X
function socB64url(buf) { return btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
async function socXConnect() {
  try {
    const st = crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2);
    const ver = socB64url(crypto.getRandomValues(new Uint8Array(48)));
    const ch = socB64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(ver)));
    localStorage.setItem('x_state', st); localStorage.setItem('x_verifier', ver);
    const r = await socCall({ action: 'x_auth_url', state: st, code_challenge: ch }); location.href = r.url;
  } catch (e) { toast(e.message, 'error'); }
}
async function socXDisconnect() {
  if (!(await socAsk('Disconnect X?', 'One View will cancel its access to the X account and go back to opening X with the text ready for you to post.', 'Disconnect', '#EF4444'))) return;
  try { await socCall({ action: 'x_disconnect' }); socX = await socCall({ action: 'x_status' }); socRenderSetup(); } catch (e) { toast(e.message, 'error'); }
}
async function socLiPick(id) { try { const r = await socCall({ action: 'li_pick_org', org_id: id }); socLi = await socCall({ action: 'li_status' }); toast('Posting to ' + r.org, 'success'); socRenderSetup(); } catch (e) { toast(e.message, 'error'); } }
async function socLiDisconnect() {
  if (!(await socAsk('Disconnect LinkedIn?', 'One View will go back to copying the text and opening the LinkedIn page for you to post.', 'Disconnect', '#EF4444'))) return;
  try { await socCall({ action: 'li_disconnect' }); socLi = await socCall({ action: 'li_status' }); socRenderSetup(); } catch (e) { toast(e.message, 'error'); }
}
async function socIgConnect(btn) {
  const t = $('socIgTok').value.trim(), m = $('socIgMsg'); if (!t) return;
  btn.disabled = true; m.style.color = 'var(--muted)'; m.textContent = 'Checking with Instagram…';
  try { const r = await socCall({ action: 'ig_connect', token: t, ig_account_id: ($('socIgId') || {}).value || '' }); socIg = Object.assign({}, socIg, { connected: true, username: r.username }); socDm.data = null; try { socDmSt = await socCall({ action: 'dm_status' }); } catch (_) { }
    toast('Instagram connected as @' + r.username + (r.account_type && r.account_type !== 'BUSINESS' ? ' (stories need a Business account)' : ''), 'success'); socRenderSetup(); }
  catch (e) { m.style.color = '#c0392b'; m.textContent = e.message; btn.disabled = false; }
}
async function socIgDisconnect() {
  if (!(await socAsk('Disconnect Instagram?', 'One View will stop posting to Instagram until you connect it again.', 'Disconnect', '#EF4444'))) return;
  try { await socCall({ action: 'ig_disconnect' }); socIg = { connected: false }; socRenderSetup(); } catch (e) { toast(e.message, 'error'); }
}
async function socGuideDefault() { try { const r = await socCall({ action: 'guide_default' }); if (!$('socGuide').value.trim()) $('socGuide').value = r.guide; else socAsk('Built-in guidelines', esc(r.guide), 'Close'); } catch (e) { toast(e.message, 'error'); } }
async function socPostGuideDefault() { try { const r = await socCall({ action: 'guide_default' }); if (!$('socPostGuide').value.trim()) $('socPostGuide').value = r.post_guide || ''; else socAsk('Built-in description', esc(r.post_guide || ''), 'Close'); } catch (e) { toast(e.message, 'error'); } }
async function socSaveSetting(k, v) {
  try { await sbFetch('social_settings', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates' }, body: JSON.stringify([{ key: k, value: v }]) }); socSettings[k] = v; toast('Saved', 'success'); }
  catch (e) { toast('Could not save: ' + e.message, 'error'); }
}

/* ── Comments: read comments on our posts, reply from One View, with suggested replies ── */
let socCm = { channel: 'instagram', data: null, filter: 'needs', sugg: {}, drafts: {}, idx: [], err: '', busyAll: false };
function socCmNeeds(c) { return !c.own && !c.hidden && !c.state && !(c.replies || []).some(r => r.own); }
function socAgo(v) {
  if (!v) return '';
  const s = (Date.now() - new Date(v).getTime()) / 1000;
  if (s < 3600) return Math.max(1, Math.round(s / 60)) + ' min ago';
  if (s < 86400) return Math.round(s / 3600) + ' h ago';
  if (s < 86400 * 7) return Math.round(s / 86400) + ' d ago';
  return new Date(v).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}
async function socRenderComments(reload) {
  const b = $('socBody');
  if (!socCm.data || reload) {
    b.innerHTML = '<div class="loading-row"><span class="spinner"></span> Reading comments…</div>';
    socCm.err = ''; socCm.sugg = {}; socCm.idx = [];
    try { socCm.data = await socCall({ action: 'comments', channel: socCm.channel, limit: socCm.channel === 'linkedin' ? 10 : 15 }); }
    catch (e) { socCm.data = null; socCm.err = e.message; }
  }
  const d = socCm.data, chBtn = (k, l, col) => `<button class="btn btn-sm" style="${socCm.channel === k ? `background:${col};color:#fff` : ''}" onclick="socCmChannel('${k}')">${l}</button>`;
  let all = 0, needs = 0;
  if (d) d.posts.forEach(p => p.comments.forEach(c => { if (!c.own) all++; if (socCmNeeds(c)) needs++; }));
  const top = `<div class="card card-pad" style="margin-bottom:14px;display:flex;gap:10px;align-items:center;flex-wrap:wrap">
      ${chBtn('instagram', 'Instagram', '#C13584')}${chBtn('linkedin', 'LinkedIn', '#0A66C2')}${chBtn('youtube', 'YouTube', '#FF0000')}
      <span style="width:1px;height:22px;background:var(--border);margin:0 4px"></span>
      <button class="btn btn-sm ${socCm.filter === 'needs' ? 'btn-primary' : 'btn-secondary'}" onclick="socCmFilter('needs')">Needs reply (${needs})</button>
      <button class="btn btn-sm ${socCm.filter === 'all' ? 'btn-primary' : 'btn-secondary'}" onclick="socCmFilter('all')">All comments (${all})</button>
      <span style="flex:1"></span>
      ${socCm.channel === 'linkedin' && d ? (() => { const n = socCmApprovedQueue().length; return n ? `<button class="btn btn-primary btn-sm" onclick="socCmPostApproved(this)">Post approved replies (${n})</button>` : ''; })() : ''}
      ${socCm.channel === 'linkedin' ? `<button class="btn btn-secondary btn-sm" onclick="socRulesOpen()">Reply types</button>` : ''}
      ${needs && socCm.channel !== 'linkedin' ? `<button class="btn btn-secondary btn-sm" onclick="socCmSuggestAll(this)">Suggest replies for all ${needs}</button>` : ''}
      <button class="btn btn-secondary btn-sm" onclick="socRenderComments(true)">Refresh</button>
      ${socCm.channel === 'youtube' && typeof ytBrand === 'function' ? `<div style="width:100%;display:flex;align-items:center;gap:8px;font-size:11px;color:var(--muted)">${ytBrand(socYt && socYt.st && socYt.st.channel_id, 20)} Comments from YouTube. Replies are posted publicly on YouTube as the QNu Labs channel, only when you press Post reply and confirm.</div>` : ''}
      ${d && socCm.channel === 'linkedin' ? `<div style="width:100%;font-size:11px;color:var(--muted)">LinkedIn: each comment is sorted into a type, and the reply your team approved for that type is filled in. LinkedIn's rules do not allow AI to write replies from people's comments, so no AI is used here. ${(d.rules || []).some(r => r.auto) ? '<b>Automatic replies are on for: ' + esc(d.rules.filter(r => r.auto).map(r => r.label).join(', ')) + '</b> (checked every 4 hours, at most 20 a day).' : 'Automatic replies are off; switch them on per type under Reply types.'} Showing the latest 10 posts.</div>` : ''}
      ${d && socCm.channel !== 'linkedin' ? `<div style="width:100%;font-size:11px;color:var(--muted)">${d.ai ? 'Suggested replies are written by AI (Gemini) using your reply guidelines in Connections. Always read before posting.' : 'Suggested replies come from ready-made answers. Add a free Gemini key to get replies written for each comment (see Connections).'} Showing the latest ${socCm.channel === 'linkedin' ? 10 : 15} posts.</div>` : ''}</div>`;
  if (!d) {
    b.innerHTML = top + `<div class="card card-pad"><div class="empty-state"><div class="empty-title">Could not read comments</div><div class="empty-sub" style="max-width:640px;margin:0 auto">${esc(socCm.err || '')}</div></div></div>`;
    return;
  }
  socCm.idx = [];
  // Comments that could not be read on some posts: say so instead of showing "No comments yet"
  const readErrs = d.posts.filter(p => p.read_error);
  const errNote = readErrs.length ? `<div class="card card-pad" style="margin-bottom:14px;border-left:4px solid #DC2626;background:#FEF2F2">
      <div style="font-weight:700;color:#B91C1C;margin-bottom:4px">${socCm.channel === 'linkedin' ? 'LinkedIn' : 'The platform'} did not return the comments on ${readErrs.length} of ${d.posts.length} posts</div>
      <div style="font-size:12.5px;color:#7F1D1D;word-break:break-word">${esc(readErrs[0].read_error)}</div></div>` : '';
  const chName = { linkedin: 'LinkedIn', instagram: 'Instagram', youtube: 'YouTube' }[socCm.channel] || '';
  const fullDate = v => { try { return new Date(v).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }); } catch (_) { return ''; } };
  const posts = d.posts.map((p, pi) => {
    const list = p.comments.filter(c => !c.own && (socCm.filter === 'all' || socCmNeeds(c)));
    if (!list.length) return '';
    const text = String(p.text || ''), long = text.length > 420 || text.split('\n').length > 8;
    const art = p.article && (p.article.title || p.article.url) ? `<a href="${esc(p.article.url || p.link || '#')}" target="_blank" rel="noopener" style="display:block;border:1px solid var(--border);border-radius:8px;padding:8px 10px;margin-top:8px;text-decoration:none;color:inherit">
        <div style="font-size:12.5px;font-weight:700">${esc(p.article.title || p.article.url)}</div>${p.article.url ? `<div style="font-size:11px;color:var(--muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(p.article.url.replace(/^https?:\/\//, ''))}</div>` : ''}</a>` : '';
    const post = `<div style="position:sticky;top:10px;border:1px solid var(--border);border-radius:10px;padding:12px;background:var(--surface2,#F7F7F8)">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px">
          <div style="font-size:11px;font-weight:700;color:var(--muted);text-transform:uppercase;letter-spacing:.04em">${socCm.channel === 'youtube' ? 'Video' : 'Post'}${p.at ? ' · ' + esc(fullDate(p.at)) : ''}</div>
          ${p.link ? `<a href="${esc(p.link)}" target="_blank" rel="noopener" class="btn btn-secondary btn-xs" style="white-space:nowrap;text-decoration:none">Open on ${chName} \u2197</a>` : ''}</div>
        ${socCmMedia(p, pi)}
        ${p.reshare ? `<div style="font-size:11px;font-weight:700;color:var(--muted);margin-bottom:4px">\u21BB Reshared${p.reshare.own ? ' from our page' : ''} \u00B7 <a href="${esc(p.reshare.link)}" target="_blank" rel="noopener" style="color:inherit">original post</a></div>` : ''}
        <div id="socPt${pi}" style="font-size:13px;line-height:1.5;white-space:pre-wrap;word-break:break-word;${long ? 'max-height:12em;overflow:hidden;' : ''}">${esc(text) || '<i style="color:var(--muted)">No text</i>'}</div>
        ${long ? `<a href="#" style="font-size:12px;color:#FF4801;font-weight:600" onclick="const t=document.getElementById('socPt${pi}');const o=t.style.maxHeight==='none';t.style.maxHeight=o?'12em':'none';this.textContent=o?'Show more':'Show less';return false">Show more</a>` : ''}
        ${p.reshare && p.reshare.text ? `<div style="border-left:3px solid var(--border);padding:4px 0 4px 10px;margin-top:8px;font-size:12.5px;color:var(--muted);white-space:pre-wrap;max-height:9em;overflow:hidden">${esc(p.reshare.text)}</div>` : ''}
        ${art}
        <div style="font-size:11px;color:var(--muted);margin-top:8px">${p.comments_count} comment${p.comments_count === 1 ? '' : 's'}${p.likes ? ' · ' + p.likes + (p.likes === 1 ? ' like' : ' likes') : ''}</div></div>`;
    return `<div class="card card-pad" style="margin-bottom:14px">
      <div class="soc-cm-grid">
        <div style="min-width:0">${post}</div>
        <div style="min-width:0"><div style="font-size:11px;font-weight:700;color:var(--muted);text-transform:uppercase;letter-spacing:.04em;margin-bottom:2px">${list.length} comment${list.length === 1 ? '' : 's'}${socCm.filter === 'needs' ? ' needing a reply' : ''}</div>
          ${list.map(c => socCmCard(p, c)).join('')}</div></div></div>`;
  }).join('');
  b.innerHTML = top + errNote + (posts || `<div class="card card-pad"><div class="empty-state"><div class="empty-title">${socCm.filter === 'needs' ? 'All caught up' : 'No comments yet'}</div>
    <div class="empty-sub">${socCm.filter === 'needs' ? 'Every comment on the latest posts has a reply, or was marked done.' : 'Comments on the latest posts will show here.'}</div></div></div>`);
  socCmDrawDocs();
}
// The post's own pictures: one picture, all pictures of a multi-image post (click a small one to see it large),
// a video's thumbnail, or a document's first page
function socCmMedia(p, pi) {
  const imgs = (p.images && p.images.length ? p.images : (p.image ? [p.image] : []));
  const big = (src, extra) => `<div style="position:relative;margin-bottom:8px"><img id="socPi${pi}" src="${esc(src)}" alt="Picture in the post" style="width:100%;max-height:320px;object-fit:contain;border-radius:8px;background:#fff;display:block" onerror="socImgFallback(this,1)">${extra || ''}</div>`;
  if (p.document) {
    return `<div class="soc-doc" data-url="${esc(p.document.url || '')}" style="position:relative;margin-bottom:8px;border-radius:8px;background:#fff;border:1px solid var(--border);min-height:120px;display:flex;align-items:center;justify-content:center;overflow:hidden">
      <div class="soc-doc-msg" style="font-size:12px;color:var(--muted);padding:20px;text-align:center">${p.document.url ? 'Loading the document\u2026' : 'Document'}</div>
      <span style="position:absolute;left:8px;bottom:8px;background:rgba(0,0,0,.65);color:#fff;font-size:11px;font-weight:700;border-radius:6px;padding:2px 8px;max-width:calc(100% - 16px);overflow:hidden;text-overflow:ellipsis;white-space:nowrap">\u{1F4C4} ${esc(p.document.title || 'Document')}<span class="soc-doc-pages"></span></span>
      ${p.document.url ? `<a href="${esc(p.document.url)}" target="_blank" rel="noopener" style="position:absolute;right:8px;top:8px;background:#fff;border:1px solid var(--border);border-radius:6px;font-size:11px;font-weight:600;padding:2px 8px;text-decoration:none;color:inherit">Open PDF \u2197</a>` : ''}</div>`;
  }
  if (!imgs.length) return '';
  if (p.video) return big(imgs[0], '<span style="position:absolute;left:8px;bottom:8px;background:rgba(0,0,0,.65);color:#fff;font-size:11px;font-weight:700;border-radius:6px;padding:2px 8px">\u25B6 Video</span>');
  if (imgs.length === 1) return big(imgs[0]);
  return big(imgs[0], `<span style="position:absolute;right:8px;top:8px;background:rgba(0,0,0,.65);color:#fff;font-size:11px;font-weight:700;border-radius:6px;padding:2px 8px">${imgs.length} pictures</span>`) +
    `<div style="display:flex;gap:6px;overflow-x:auto;margin:-2px 0 8px">${imgs.map((u, k) => `<img src="${esc(u)}" alt="Picture ${k + 1}" title="Show picture ${k + 1}" onclick="const b=document.getElementById('socPi${pi}');delete b.dataset.via;delete b.dataset.orig;b.parentNode.style.display='';b.src=this.src;[...this.parentNode.children].forEach(x=>x.style.outline='');this.style.outline='2px solid #FF4801'" style="width:58px;height:58px;object-fit:cover;border-radius:6px;cursor:pointer;flex:none;background:#fff;${k === 0 ? 'outline:2px solid #FF4801;' : ''}outline-offset:1px" onerror="socImgFallback(this,0)">`).join('')}</div>`;
}
// If this browser blocks LinkedIn's or Instagram's picture server (tracking protection, a blocker extension),
// fetch the picture through One View instead
async function socMediaViaUs(url) {
  const token = await getToken();
  const r = await fetch(SOC_FN, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: SUPA_KEY, Authorization: 'Bearer ' + token }, body: JSON.stringify({ action: 'media', url }) });
  if (!r.ok) throw new Error('Picture not available (' + r.status + ')');
  return await r.blob();
}
const socViaCache = {};
async function socImgFallback(img, big) {
  const orig = img.dataset.orig || img.getAttribute('src');
  const gone = () => { if (big) img.parentNode.style.display = 'none'; else img.remove(); };
  if (img.dataset.via || !/^https:/.test(orig)) return gone();
  img.dataset.via = '1'; img.dataset.orig = orig;
  try {
    if (!socViaCache[orig]) socViaCache[orig] = socMediaViaUs(orig).then(b => URL.createObjectURL(b));
    img.src = await socViaCache[orig];
  } catch (_) { delete socViaCache[orig]; gone(); }
}
let socPdfLib = null;
function socPdfJs() {
  if (socPdfLib) return socPdfLib;
  socPdfLib = new Promise((ok, bad) => {
    if (window.pdfjsLib) return ok(window.pdfjsLib);
    const sc = document.createElement('script'); sc.src = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
    sc.onload = () => { try { window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js'; ok(window.pdfjsLib); } catch (e) { bad(e); } };
    sc.onerror = () => { socPdfLib = null; bad(new Error('pdf.js did not load')); };
    document.head.appendChild(sc);
  });
  return socPdfLib;
}
const socDocCache = {};
async function socCmDrawDocs() {
  const boxes = [...document.querySelectorAll('.soc-doc[data-url]')].filter(b => b.dataset.url && !b.dataset.done);
  if (!boxes.length) return;
  let lib; try { lib = await socPdfJs(); } catch (_) { boxes.forEach(b => { const m = b.querySelector('.soc-doc-msg'); if (m) m.textContent = 'Press Open PDF to see the document.'; }); return; }
  for (const b of boxes) {
    b.dataset.done = '1';
    const url = b.dataset.url, msg = b.querySelector('.soc-doc-msg');
    try {
      let hit = socDocCache[url];
      if (!hit) {
        let pdf;
        try { pdf = await lib.getDocument({ url, disableAutoFetch: true }).promise; }
        catch (_) { pdf = await lib.getDocument({ data: new Uint8Array(await (await socMediaViaUs(url)).arrayBuffer()) }).promise; }
        const page = await pdf.getPage(1);
        const vp0 = page.getViewport({ scale: 1 }), scale = Math.min(2, 900 / vp0.width), vp = page.getViewport({ scale });
        const cv = document.createElement('canvas'); cv.width = vp.width; cv.height = vp.height;
        await page.render({ canvasContext: cv.getContext('2d'), viewport: vp }).promise;
        hit = socDocCache[url] = { src: cv.toDataURL('image/jpeg', .85), pages: pdf.numPages };
      }
      if (!b.isConnected) continue;
      const im = document.createElement('img'); im.src = hit.src; im.alt = 'First page of the document';
      im.style.cssText = 'width:100%;max-height:320px;object-fit:contain;display:block';
      if (msg) msg.replaceWith(im);
      const pg = b.querySelector('.soc-doc-pages'); if (pg && hit.pages > 1) pg.textContent = ' \u00B7 ' + hit.pages + ' pages';
    } catch (_) { if (msg) msg.textContent = 'Press Open PDF to see the document.'; }
  }
}
function socCmWho(c, ig) {
  const name = String(c.user || ''), letters = name.replace(/^@/, '').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase() || '?';
  const label = esc(ig ? '@' + name : name), nm = c.profile ? `<a href="${esc(c.profile)}" target="_blank" rel="noopener" title="Open their LinkedIn profile" style="color:inherit;text-decoration:none">${label}</a>` : label;
  return `<span style="display:inline-flex;align-items:center;gap:8px;min-width:0"><span aria-hidden="true" style="width:28px;height:28px;border-radius:50%;background:#0A66C21a;color:#0A66C2;font-size:11px;font-weight:700;display:inline-flex;align-items:center;justify-content:center;flex:none">${esc(letters)}</span>
    <span style="min-width:0"><b style="font-size:13px">${nm}</b>${c.headline ? `<span style="display:block;font-size:11px;color:var(--muted);max-width:420px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(c.headline)}</span>` : ''}</span></span>`;
}
function socCmCard(p, c) {
  const i = socCm.idx.push({ p, c }) - 1, ig = socCm.channel === 'instagram', yt = socCm.channel === 'youtube';
  const chip = (t, col) => `<span style="font-size:10px;font-weight:700;border-radius:20px;padding:2px 9px;color:${col};background:${col}1a">${t}</span>`;
  const st = socCmNeeds(c) ? chip('Needs reply', '#B45309') : c.hidden || c.state === 'hidden' ? chip('Hidden', '#6B7280') : c.state === 'done' ? chip('Marked done', '#6B7280') : chip('Replied', '#10B981');
  const reps = (c.replies || []).map(r => `<div style="margin:6px 0 0 18px;padding:7px 10px;border-left:3px solid ${r.own ? '#FF4801' : 'var(--border)'};background:${r.own ? 'rgba(255,72,1,.05)' : 'transparent'};border-radius:0 6px 6px 0;font-size:12.5px">
      <b>${r.own ? 'QNu Labs (you)' : (r.profile ? `<a href="${esc(r.profile)}" target="_blank" rel="noopener" style="color:inherit">${esc(r.user)}</a>` : esc(ig ? '@' + r.user : r.user))}</b> <span style="color:var(--muted);font-size:11px">${socAgo(r.at)}</span>
      ${r.own && (ig || yt) ? `<button class="btn btn-xs btn-secondary" style="float:right" onclick="socCmDelete(${i},'${esc(r.id)}')">Delete</button>` : ''}<div style="margin-top:2px;white-space:pre-wrap">${esc(r.text)}</div></div>`).join('');
  const s = socCm.sugg[i];
  return `<div id="socCm${i}" style="border-top:1px solid var(--border);padding:12px 0">
    <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">${socCmWho(c, ig)}<span style="color:var(--muted);font-size:11px">${socAgo(c.at)}${c.likes ? ' · ' + c.likes + (c.likes === 1 ? ' like' : ' likes') : ''}</span>${st}${socCm.channel === 'linkedin' && c.cat ? socCmTypeChip(c.cat) : ''}${c.emailed && socCmNeeds(c) ? `<span title="Emailed to ${esc((c.emailed.to || []).join(', '))}" style="font-size:10px;color:var(--muted)">emailed for review ${socAgo(c.emailed.at)}</span>` : ''}
      ${c.state_by && c.state ? `<span style="font-size:10px;color:var(--muted)">by ${esc(c.state_by)}</span>` : ''}</div>
    <div style="font-size:13.5px;margin-top:4px;white-space:pre-wrap">${esc(c.text)}</div>${reps}
    <div id="socCmS${i}" style="margin-top:8px">${s ? socCmSuggHtml(i, s) : ''}</div>
    <textarea id="socCmT${i}" class="field-input" rows="2" placeholder="${yt ? 'Your public YouTube reply (posted as QNu Labs). Write it, or press Suggest replies' : 'Write a reply, or press Suggest replies'}" aria-label="${yt ? 'YouTube comment reply' : 'Reply'}" style="margin-top:6px;resize:vertical" oninput="socCm.drafts[socCm.idx[${i}].c.id]=this.value">${esc(socCm.drafts[c.id] != null ? socCm.drafts[c.id] : (socCmNeeds(c) ? socCmApproved(c) : ''))}</textarea>
    <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px">
      <button class="btn btn-primary btn-sm" onclick="socCmReply(${i},this)">Post reply</button>
      <button class="btn btn-secondary btn-sm" onclick="socCmSuggest(${i},this)">${s ? 'Suggest again' : 'Suggest replies'}</button>
      ${ig || yt ? `<button class="btn btn-secondary btn-sm" onclick="socCmHide(${i},${c.hidden || c.state === 'hidden' ? 'false' : 'true'})">${c.hidden || c.state === 'hidden' ? 'Unhide' : 'Hide comment'}</button>` : ''}
      <button class="btn btn-secondary btn-sm" onclick="socCmMark(${i},'${c.state === 'done' ? '' : 'done'}')">${c.state === 'done' ? 'Undo done' : 'No reply needed'}</button></div></div>`;
}
function socCmSuggHtml(i, s) {
  return `<div style="font-size:11px;font-weight:700;color:var(--muted);margin-bottom:4px">${s.source === 'ai' ? 'AI suggestions' : s.source === 'approved' ? 'Approved reply for this type first, then ready-made options' : 'Suggestions'} · click one to use it, then edit if needed${s.note ? ` <span style="font-weight:400" title="${esc(s.note)}">(AI unavailable, showing ready-made replies)</span>` : ''}</div>
    <div style="display:flex;flex-direction:column;gap:6px">${s.replies.map((r, k) => `<button onclick="socCmUse(${i},${k})" style="text-align:left;border:1px solid var(--border);background:var(--surface,#fff);border-radius:8px;padding:8px 10px;font-size:12.5px;cursor:pointer;line-height:1.4"><b style="color:#FF4801">${k + 1}.</b> ${esc(r)}</button>`).join('')}</div>`;
}
// ── Approved replies by type (LinkedIn) ──
const SOC_TYPE_COL = { praise: '#10B981', sales: '#FF4801', question: '#2563EB', careers: '#7C3AED', partnership: '#0891B2', negative: '#DC2626', spam: '#6B7280', other: '#6B7280' };
const SOC_NEVER_AUTO = ['negative', 'spam', 'other'];
function socCmRule(id) { return ((socCm.data && socCm.data.rules) || []).find(r => r.id === id); }
function socCmTypeChip(id) {
  const r = socCmRule(id), col = SOC_TYPE_COL[id] || '#6B7280';
  return `<span title="Comment type" style="font-size:10px;font-weight:700;border-radius:20px;padding:2px 9px;color:${col};border:1px solid ${col}55">${esc(r ? r.label : id)}${r && r.auto ? ' · automatic' : ''}</span>`;
}
function socCmApproved(c) {
  if (socCm.channel !== 'linkedin' || !c.cat) return '';
  const r = socCmRule(c.cat); if (!r || !r.reply) return '';
  return (c.first ? r.reply.replace(/\{name\}/g, c.first) : r.reply.replace(/,?\s*\{name\}/g, '').replace(/\{name\},?\s*/g, '')).trim();
}
function socCmApprovedQueue() {
  return socCm.idx.map((x, i) => [x, i]).filter(([x, i]) => socCmNeeds(x.c) && x.c.cat && !SOC_NEVER_AUTO.includes(x.c.cat) && socCmApproved(x.c)
    && !(socCm.drafts[x.c.id] != null && socCm.drafts[x.c.id].trim() !== socCmApproved(x.c)));
}
async function socCmPostApproved(btn) {
  const q = socCmApprovedQueue(); if (!q.length) return;
  const rows = q.map(([x]) => `<div style="border-top:1px solid var(--border);padding:7px 0;font-size:12px"><div style="color:var(--muted)">${socCmTypeChip(x.c.cat)} ${esc(String(x.c.text).slice(0, 140))}</div>
    <div style="margin-top:3px"><b>Reply:</b> ${esc(socCmApproved(x.c))}</div></div>`).join('');
  if (!(await socAsk(`Post ${q.length} approved repl${q.length === 1 ? 'y' : 'ies'}?`, `<div style="font-size:12px;color:var(--muted);margin-bottom:6px">Each comment gets the reply your team approved for its type, posted publicly on LinkedIn as QNu Labs. Negative comments, spam and unsorted comments are not included.</div><div style="max-height:50vh;overflow:auto">${rows}</div>`, 'Post replies', '#0A66C2'))) return;
  btn.disabled = true; let ok = 0, bad = 0;
  for (let n = 0; n < q.length; n++) {
    const [x] = q[n], msg = socCmApproved(x.c); btn.textContent = `Posting ${n + 1} of ${q.length}…`;
    try {
      const r = await socCall({ action: 'reply', channel: 'linkedin', comment_id: x.c.id, message: msg, post_id: x.p.id, object: x.c.object || x.p.id, link: x.p.link, comment_text: x.c.text });
      (x.c.replies = x.c.replies || []).push({ id: r.id || '', text: msg, user: socCm.data.own, at: new Date().toISOString(), own: true }); x.c.state = 'replied'; ok++;
    } catch (e) { bad++; if (/429|throttl/i.test(e.message)) { toast('LinkedIn asked One View to slow down; try the rest in a minute', 'error'); break; } }
    await new Promise(r => setTimeout(r, 1500));
  }
  toast(`${ok} repl${ok === 1 ? 'y' : 'ies'} posted${bad ? `, ${bad} failed` : ''}`, bad ? 'error' : 'success'); socRenderComments();
}
async function socRulesOpen() {
  let rules = (socCm.data && socCm.data.rules) || null, saved = {};
  try { saved = JSON.parse(socSettings.reply_rules || '[]').reduce((m, r) => (m[r.id] = r, m), {}); } catch (_) {}
  if (!rules) { toast('Open the LinkedIn comments first', 'error'); return; }
  rules = rules.map(r => ({ ...r, approved_by: r.approved_by || (saved[r.id] && saved[r.id].approved_by), approved_at: r.approved_at || (saved[r.id] && saved[r.id].approved_at) }));
  const ov = document.createElement('div'); ov.id = 'socRules';
  ov.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:99999;display:flex;align-items:flex-start;justify-content:center;padding:40px 16px;overflow:auto';
  ov.innerHTML = `<div style="background:var(--surface);border-radius:12px;max-width:860px;width:100%;box-shadow:0 8px 40px rgba(0,0,0,.25)">
    <div style="padding:16px 22px;border-bottom:1px solid var(--border);display:flex;justify-content:space-between;align-items:center;gap:12px">
      <div><div style="font-weight:800;font-size:16px">LinkedIn reply types</div><div style="font-size:12px;color:var(--muted);max-width:640px">One View sorts each LinkedIn comment into a type. Write the reply for each type once; saving it records you as the approver. One View then fills it in, and for types switched to automatic it posts it on its own (checked every 4 hours, at most 20 replies a day, only comments from the last 3 days). LinkedIn does not give apps commenters' names, so write replies that read well without one.</div></div>
      <button class="btn btn-secondary btn-xs" onclick="document.getElementById('socRules').remove()">✕</button></div>
    <div style="padding:8px 22px 4px">${rules.map(r => {
      const never = SOC_NEVER_AUTO.includes(r.id), col = SOC_TYPE_COL[r.id] || '#6B7280';
      return `<div style="border-top:1px solid var(--border);padding:12px 0" data-rule="${esc(r.id)}">
        <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap"><b style="color:${col}">${esc(r.label)}</b>
          ${never ? `<span style="font-size:11px;color:var(--muted)">${r.id === 'spam' ? 'Never answered automatically. Usually best left without a reply.' : 'Always answered by a person.'}</span>`
            : `<label style="font-size:12px;display:flex;align-items:center;gap:6px;margin-left:auto"><input type="checkbox" class="rAuto" ${r.auto ? 'checked' : ''}> Post automatically</label>`}</div>
        ${r.id === 'other' ? '<div style="font-size:12px;color:var(--muted);margin-top:4px">Comments that match no other type. A person replies.</div>' : `
        <textarea class="field-input rReply" rows="2" style="margin-top:6px" placeholder="${r.id === 'spam' ? 'Leave empty: spam gets no reply' : 'The approved reply for this type'}">${esc(r.reply || '')}</textarea>
        <input class="field-input rKw" style="margin-top:6px;font-size:12px" value="${esc((r.keywords || []).join(', '))}" placeholder="Words that put a comment in this type">
        <div style="font-size:11px;color:var(--muted);margin-top:3px">Words that put a comment in this type, separated by commas. Negative and spam are checked first, then the other types from top to bottom. ${r.approved_by ? 'Reply approved by ' + esc(r.approved_by) + (r.approved_at ? ' on ' + esc(new Date(r.approved_at).toLocaleDateString('en-IN')) : '') + '.' : 'Not approved yet: the built-in wording is used until someone saves it.'}</div>`}
      </div>`; }).join('')}</div>
    <div style="padding:12px 22px 14px;border-top:1px solid var(--border);background:var(--bg-soft, rgba(0,0,0,.02))">
      <div style="font-weight:700;font-size:13px">Email comments that need a person</div>
      <div style="font-size:12px;color:var(--muted);margin-top:2px;max-width:700px">Comments that are not answered automatically (questions, negative comments, everything else, and types not switched to automatic) are emailed to these people every 4 hours with the suggested reply. Each comment has a <b>Review, edit and post</b> button that opens a page where the reply can be edited and posted as QNu Labs, without signing in. Whoever acts first answers it. Spam is never emailed. Up to 3 @qnulabs.com addresses.</div>
      <input id="socRvTo" class="field-input" style="margin-top:8px;font-size:13px" value="${esc(socSettings.reply_email_to || '')}" placeholder="name@qnulabs.com, name2@qnulabs.com">
      <div style="display:flex;gap:8px;align-items:center;margin-top:6px;flex-wrap:wrap"><button class="btn btn-secondary btn-xs" onclick="socRvCheckNow(this)">Check comments and send the email now</button><span id="socRvOut" style="font-size:12px;color:var(--muted)"></span></div>
    </div>
    <div style="padding:12px 22px;border-top:1px solid var(--border);display:flex;gap:8px;justify-content:flex-end">
      <button class="btn btn-secondary btn-sm" onclick="document.getElementById('socRules').remove()">Cancel</button>
      <button class="btn btn-primary btn-sm" onclick="socRulesSave(this)">Approve and save</button></div></div>`;
  ov.onclick = e => { if (e.target === ov) ov.remove(); };
  document.body.appendChild(ov);
  socRulesOpen.rules = rules;
}
async function socRulesSave(btn) {
  const who = (typeof SESSION !== 'undefined' && SESSION && SESSION.email) || '', now = new Date().toISOString();
  const out = socRulesOpen.rules.map(r => {
    const el = document.querySelector(`#socRules [data-rule="${r.id}"]`);
    const reply = el && el.querySelector('.rReply') ? el.querySelector('.rReply').value.trim() : (r.reply || '');
    const kwv = el && el.querySelector('.rKw') ? el.querySelector('.rKw').value.split(',').map(x => x.trim()).filter(Boolean) : [];
    const auto = !!(el && el.querySelector('.rAuto') && el.querySelector('.rAuto').checked) && !!reply;
    const o = { id: r.id, label: r.label, reply, auto, approved_by: who, approved_at: now };
    if (kwv.length) o.keywords = kwv;
    return o;
  });
  const autos = out.filter(r => r.auto);
  if (autos.length && !(await socAsk('Turn on automatic replies?', `<div style="font-size:13px;line-height:1.6">One View will post these replies on LinkedIn as QNu Labs without anyone checking each comment first:<ul style="margin:6px 0 0 18px;padding:0">${autos.map(r => `<li><b>${esc(r.label)}:</b> ${esc(r.reply)}</li>`).join('')}</ul>
      <div style="margin-top:8px;color:var(--muted);font-size:12px">Saving records you (${esc(who)}) as the approver. Negative comments, spam and unsorted comments are never answered automatically. At most 20 automatic replies a day.</div></div>`, 'Approve', '#0A66C2'))) return;
  const to = socRvList(); if (to === null) return;
  btn.disabled = true;
  try {
    await sbFetch('social_settings', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates' }, body: JSON.stringify([{ key: 'reply_rules', value: JSON.stringify(out) }, { key: 'reply_email_to', value: to.join(', ') }]) });
    socSettings.reply_rules = JSON.stringify(out); socSettings.reply_email_to = to.join(', ');
    document.getElementById('socRules').remove(); toast('Reply types approved and saved', 'success'); socCm.drafts = {}; socRenderComments(true);
  } catch (e) { toast(e.message, 'error'); btn.disabled = false; }
}
// Up to 3 @qnulabs.com reviewers; returns null (and says why) when the box has a mistake
function socRvList() {
  const el = document.getElementById('socRvTo'); if (!el) return (socSettings.reply_email_to || '').split(/[,;\s]+/).filter(Boolean);
  const list = [...new Set(el.value.split(/[,;\s]+/).map(x => x.trim().toLowerCase()).filter(Boolean))];
  const bad = list.filter(x => !/^[^@\s]+@qnulabs\.com$/.test(x));
  if (bad.length) { toast('Use @qnulabs.com addresses only: ' + bad.join(', '), 'error'); el.focus(); return null; }
  if (list.length > 3) { toast('At most 3 people', 'error'); el.focus(); return null; }
  return list;
}
async function socRvCheckNow(btn) {
  const to = socRvList(); if (to === null) return;
  if ((to.join(', ') !== (socSettings.reply_email_to || ''))) {
    try { await sbFetch('social_settings', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates' }, body: JSON.stringify([{ key: 'reply_email_to', value: to.join(', ') }]) }); socSettings.reply_email_to = to.join(', '); }
    catch (e) { toast(e.message, 'error'); return; }
  }
  const out = document.getElementById('socRvOut'); btn.disabled = true; out.textContent = 'Checking LinkedIn comments…';
  try {
    const r = await socCall({ action: 'review_check_now' });
    out.textContent = r.skipped && typeof r.skipped === 'string' ? r.skipped
      : `${r.posted || 0} automatic repl${r.posted === 1 ? 'y' : 'ies'} posted · ${r.emailed || 0} new comment${r.emailed === 1 ? '' : 's'} emailed${r.recipients ? ' to ' + r.recipients + ' reviewer' + (r.recipients === 1 ? '' : 's') : ''}${r.error ? ' · email problem: ' + r.error : ''}${(r.for_review || 0) > (r.emailed || 0) ? ' (' + ((r.for_review || 0) - (r.emailed || 0)) + ' were emailed before)' : ''}`;
  } catch (e) { out.textContent = e.message; }
  btn.disabled = false;
}
function socCmChannel(k) { if (socCm.channel === k) return; socCm.channel = k; socCm.data = null; socCm.drafts = {}; socRenderComments(true); }
function socCmFilter(f) { socCm.filter = f; socRenderComments(); }
async function socCmSuggest(i, btn) {
  const x = socCm.idx[i]; if (!x) return;
  if (btn) { btn.disabled = true; btn.textContent = 'Thinking…'; }
  try {
    const r = await socCall({ action: 'suggest_replies', channel: socCm.channel, post_text: x.p.text, comment: x.c.text, user: x.c.user });
    socCm.sugg[i] = r; const el = $('socCmS' + i); if (el) el.innerHTML = socCmSuggHtml(i, r);
    if (btn) btn.textContent = 'Suggest again';
  } catch (e) { toast(e.message, 'error'); if (btn) btn.textContent = 'Suggest replies'; }
  if (btn) btn.disabled = false;
}
async function socCmSuggestAll(btn) {
  if (socCm.busyAll) return; socCm.busyAll = true; btn.disabled = true;
  const todo = socCm.idx.map((x, i) => [x, i]).filter(([x, i]) => socCmNeeds(x.c) && !socCm.sugg[i]);
  for (let n = 0; n < todo.length; n++) {
    if (!$('socCm' + todo[n][1])) break;                    // left the tab
    btn.textContent = `Suggesting ${n + 1} of ${todo.length}…`;
    await socCmSuggest(todo[n][1]);
    if (socCm.data && socCm.data.ai && n < todo.length - 1) await new Promise(r => setTimeout(r, 4500));   // stay inside the free AI limits
  }
  socCm.busyAll = false; btn.disabled = false; btn.textContent = 'Suggestions ready';
}
function socCmUse(i, k) {
  const s = socCm.sugg[i], t = $('socCmT' + i); if (!s || !t) return;
  t.value = s.replies[k]; socCm.drafts[socCm.idx[i].c.id] = t.value; t.focus();
}
async function socCmReply(i, btn) {
  const x = socCm.idx[i], t = $('socCmT' + i); if (!x || !t) return;
  const msg = t.value.trim(); if (!msg) return toast('Write a reply first, or pick a suggestion', 'error');
  const ig = socCm.channel === 'instagram', chName = { instagram: 'Instagram', linkedin: 'LinkedIn', youtube: 'YouTube' }[socCm.channel], chCol = { instagram: '#C13584', linkedin: '#0A66C2', youtube: '#FF0000' }[socCm.channel];
  if (!(await socAsk('Post this reply?', `<div style="font-size:12px;color:var(--muted)">Replying on ${chName} to ${esc(ig ? '@' + x.c.user : x.c.user)}:</div>
      <div style="font-size:12.5px;margin:4px 0 10px;padding:8px 10px;border-left:3px solid var(--border);white-space:pre-wrap">${esc(x.c.text)}</div>
      <div style="font-size:12px;color:var(--muted)">Your reply, posted publicly as ${esc(socCm.data.own || 'QNu Labs')}:</div>
      <div style="font-size:13.5px;margin-top:4px;padding:10px 12px;background:rgba(255,72,1,.06);border-radius:8px;white-space:pre-wrap">${esc(msg)}</div>`, 'Post reply', chCol))) return;
  btn.disabled = true; btn.textContent = 'Posting…';
  try {
    const r = await socCall({ action: 'reply', channel: socCm.channel, comment_id: x.c.id, message: msg, post_id: x.p.id, object: x.c.object || x.p.id, link: x.p.link, comment_text: x.c.text });
    (x.c.replies = x.c.replies || []).push({ id: r.id || '', text: msg, user: socCm.data.own, at: new Date().toISOString(), own: true });
    x.c.state = 'replied'; x.c.state_by = (typeof SESSION !== 'undefined' && SESSION && SESSION.email) || '';
    delete socCm.drafts[x.c.id]; delete socCm.sugg[i];
    toast('Reply posted', 'success'); socRenderComments();
  } catch (e) { toast('Reply failed: ' + e.message, 'error'); btn.disabled = false; btn.textContent = 'Post reply'; }
}
async function socCmHide(i, hide) {
  const x = socCm.idx[i]; if (!x) return;
  if (hide && !(await socAsk('Hide this comment?', socCm.channel === 'youtube' ? 'The comment moves to "Held for review" in YouTube Studio and nobody else sees it under the video. You can unhide it later.' : 'Hidden comments stay visible to the person who wrote them, but nobody else sees them on the post. You can unhide it later.', 'Hide', '#6B7280'))) return;
  try { await socCall({ action: 'hide_comment', channel: socCm.channel, comment_id: x.c.id, hide }); x.c.hidden = hide; x.c.state = hide ? 'hidden' : ''; toast(hide ? 'Comment hidden' : 'Comment visible again', 'success'); socRenderComments(); }
  catch (e) { toast(e.message, 'error'); }
}
async function socCmMark(i, status) {
  const x = socCm.idx[i]; if (!x) return;
  try { await socCall({ action: 'mark_comment', channel: socCm.channel, comment_id: x.c.id, status }); x.c.state = status; socRenderComments(); }
  catch (e) { toast(e.message, 'error'); }
}
async function socCmDelete(i, rid) {
  const x = socCm.idx[i]; if (!x) return;
  if (!(await socAsk('Delete this reply?', 'The reply will be removed from ' + ({ instagram: 'Instagram', youtube: 'YouTube' }[socCm.channel] || 'the post') + '.', 'Delete', '#EF4444'))) return;
  try { const left = (x.c.replies || []).filter(r => r.own && r.id !== rid).length;
    await socCall({ action: 'delete_reply', comment_id: rid, parent_id: left ? '' : x.c.id, channel: socCm.channel }); x.c.replies = (x.c.replies || []).filter(r => r.id !== rid); if (!x.c.replies.some(r => r.own) && x.c.state === 'replied') x.c.state = ''; toast('Reply deleted', 'success'); socRenderComments(); }
  catch (e) { toast(e.message, 'error'); }
}

/* ── Instagram direct messages: inbox, message requests, replies with suggestions ── */
// Messages are hidden until Meta grants Advanced Access for instagram_manage_messages (App Review); set to true then.
const SOC_SHOW_MESSAGES = false;
let socDm = { data: null, filter: 'all', sel: null, sugg: {}, drafts: {}, err: '' }, socDmSt = null;
function socDmBytes(t) { return new TextEncoder().encode(t || '').length; }
function socDmLeft(th) {
  if (!th.window_until) return 0;
  return new Date(th.window_until).getTime() - Date.now();
}
async function socRenderMessages(reload) {
  const b = $('socBody');
  if (!socDm.data || reload) {
    b.innerHTML = '<div class="loading-row"><span class="spinner"></span> Reading messages…</div>';
    socDm.err = '';
    try { socDm.data = await socCall({ action: 'dm_list', limit: 25 }); }
    catch (e) { socDm.data = null; socDm.err = e.message; }
  }
  const d = socDm.data;
  if (!d) {
    b.innerHTML = `<div class="card card-pad"><div class="empty-state"><div class="empty-title">Could not read messages</div><div class="empty-sub" style="max-width:640px;margin:0 auto">${esc(socDm.err)}</div>
      <div style="display:flex;gap:8px;justify-content:center;margin-top:12px"><button class="btn btn-primary btn-sm" onclick="socRenderMessages(true)">Refresh</button>
      <button class="btn btn-secondary btn-sm" onclick="socShowTab('setup')">Open Connections</button></div></div></div>`;
    return;
  }
  const th = d.threads.filter(t => !t.error);
  const cnt = { all: th.length, requests: th.filter(t => t.request).length, awaiting: th.filter(t => t.awaiting).length };
  const list = th.filter(t => socDm.filter === 'all' || (socDm.filter === 'requests' ? t.request : t.awaiting));
  if (!socDm.sel || !th.find(t => t.id === socDm.sel)) socDm.sel = (list[0] || {}).id || null;
  const f = (k, l) => `<button class="btn btn-sm ${socDm.filter === k ? 'btn-primary' : 'btn-secondary'}" onclick="socDmFilter('${k}')">${l} (${cnt[k]})</button>`;
  const av = (t, sz) => t.pic ? `<img src="${esc(t.pic)}" alt="" style="width:${sz}px;height:${sz}px;border-radius:50%;object-fit:cover;flex:none" onerror="this.replaceWith(Object.assign(document.createElement('span'),{textContent:'${esc((t.username || '?')[0].toUpperCase())}'}))">`
    : `<span style="width:${sz}px;height:${sz}px;border-radius:50%;background:#C1358422;color:#C13584;display:inline-flex;align-items:center;justify-content:center;font-weight:800;flex:none">${esc((t.username || '?')[0].toUpperCase())}</span>`;
  const items = list.map(t => {
    const last = t.messages[t.messages.length - 1] || {};
    return `<div onclick="socDmOpen('${esc(t.id)}')" style="display:flex;gap:10px;align-items:center;padding:10px 12px;cursor:pointer;border-bottom:1px solid var(--border);background:${t.id === socDm.sel ? 'rgba(193,53,132,.07)' : 'transparent'}">
      ${av(t, 38)}<div style="flex:1;min-width:0"><div style="display:flex;gap:6px;align-items:center"><b style="font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">@${esc(t.username || 'unknown')}</b>
        ${t.request ? '<span style="font-size:9.5px;font-weight:700;color:#B45309;background:#F59E0B1f;border-radius:20px;padding:1px 7px">Request</span>' : ''}
        <span style="margin-left:auto;font-size:10.5px;color:var(--muted);white-space:nowrap">${socAgo(t.updated)}</span></div>
        <div style="font-size:12px;color:${t.awaiting ? 'var(--text)' : 'var(--muted)'};font-weight:${t.awaiting ? 600 : 400};overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${last.mine ? 'You: ' : ''}${esc(last.text || (last.attachments && last.attachments.length ? 'Sent an attachment' : ''))}</div></div>
      ${t.awaiting ? '<span style="width:8px;height:8px;border-radius:50%;background:#C13584;flex:none"></span>' : ''}</div>`;
  }).join('') || `<div style="padding:24px;text-align:center;font-size:13px;color:var(--muted)">${socDm.filter === 'requests' ? 'No message requests.' : socDm.filter === 'awaiting' ? 'Nothing waiting for a reply.' : 'No conversations yet.'}
    ${!th.length && d.diag ? `<div style="margin-top:10px;font-size:10.5px;text-align:left;background:var(--surface-2,#f4f5f7);border-radius:6px;padding:8px">Check: ${d.diag.map(esc).join('<br>')}</div>` : ''}
    ${d.threads.some(t => t.error) ? `<div style="margin-top:8px;font-size:10.5px;color:#c0392b;text-align:left">${esc(d.threads.find(t => t.error).error)}</div>` : ''}</div>`;
  const t = th.find(x => x.id === socDm.sel);
  b.innerHTML = `<div class="card card-pad" style="margin-bottom:14px;display:flex;gap:8px;align-items:center;flex-wrap:wrap">
      ${f('all', 'All')}${f('requests', 'Message requests')}${f('awaiting', 'Awaiting reply')}<span style="flex:1"></span>
      <button class="btn btn-secondary btn-sm" onclick="socRenderMessages(true)">Refresh</button>
      <div style="width:100%;font-size:11px;color:var(--muted)">Message requests are people who do not follow @${esc(d.own)} and have not had a reply yet; replying moves them to your main inbox. Messages opened here stay unread in the Instagram app until you reply. Instagram lets One View reply only within 24 hours of the person's last message.</div></div>
    <div style="display:flex;gap:14px;flex-wrap:wrap;align-items:flex-start">
      <div class="card" style="flex:1 1 280px;max-width:380px;padding:0;overflow:hidden;max-height:72vh;overflow-y:auto">${items}</div>
      <div class="card card-pad" id="socDmPane" style="flex:2 1 420px;min-width:0">${t ? socDmThreadHtml(t) : '<div style="color:var(--muted);font-size:13px;padding:30px;text-align:center">Pick a conversation.</div>'}</div></div>`;
  const sc = $('socDmScroll'); if (sc) sc.scrollTop = sc.scrollHeight;
}
function socDmThreadHtml(t) {
  const left = socDmLeft(t), open = left > 0, h = Math.floor(left / 3600e3), m = Math.floor(left % 3600e3 / 60000);
  const bub = x => `<div style="display:flex;justify-content:${x.mine ? 'flex-end' : 'flex-start'};margin:6px 0"><div style="max-width:78%;padding:8px 12px;border-radius:14px;font-size:13px;line-height:1.45;white-space:pre-wrap;word-break:break-word;
      background:${x.mine ? '#C13584' : 'var(--surface-2,#f1f2f4)'};color:${x.mine ? '#fff' : 'inherit'}">${esc(x.text)}${(x.attachments || []).map(u => /\.(mp4|mov)(\?|$)/i.test(u) ? `<div><a href="${esc(u)}" target="_blank" rel="noopener" style="color:inherit;text-decoration:underline">video</a></div>` : `<div><a href="${esc(u)}" target="_blank" rel="noopener"><img src="${esc(u)}" alt="" style="max-width:220px;border-radius:8px;margin-top:4px" onerror="this.replaceWith('attachment')"></a></div>`).join('')}
      <div style="font-size:10px;opacity:.7;margin-top:3px;text-align:right">${new Date(x.at).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}</div></div></div>`;
  const s = socDm.sugg[t.id];
  return `<div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;padding-bottom:10px;border-bottom:1px solid var(--border)">
      <div style="flex:1;min-width:0"><div style="font-weight:800;font-size:15px">@${esc(t.username || 'unknown')}${t.verified ? ' <span style="font-size:10px;color:#0A66C2">verified</span>' : ''}</div>
        <div style="font-size:11.5px;color:var(--muted)">${[t.name, t.followers != null ? Number(t.followers).toLocaleString('en-IN') + ' followers' : '', t.follows_us === true ? 'follows you' : t.follows_us === false ? 'does not follow you' : ''].filter(Boolean).map(esc).join(' · ')}</div></div>
      ${t.username ? `<a class="btn btn-secondary btn-xs" href="https://www.instagram.com/${encodeURIComponent(t.username)}/" target="_blank" rel="noopener">Profile</a>` : ''}
      <a class="btn btn-secondary btn-xs" href="https://www.instagram.com/direct/inbox/" target="_blank" rel="noopener">Open Instagram inbox</a></div>
    <div id="socDmScroll" style="max-height:46vh;overflow-y:auto;padding:8px 2px">${t.messages.map(bub).join('') || '<div style="color:var(--muted);font-size:12px">No messages could be read.</div>'}
      ${t.messages.length >= 20 ? '<div style="font-size:10.5px;color:var(--muted);text-align:center">Instagram shares only the latest 20 messages of a conversation.</div>' : ''}</div>
    <div style="border-top:1px solid var(--border);padding-top:10px">
      <div style="font-size:11.5px;font-weight:600;margin-bottom:6px;color:${open ? (left < 3 * 3600e3 ? '#B45309' : '#10B981') : '#c0392b'}">${open ? `You can reply from One View for ${h}h ${m}m more.` : 'The 24-hour reply window has closed. Reply from the Instagram app instead.'}</div>
      <div id="socDmS">${s ? socDmSuggHtml(t.id, s) : ''}</div>
      <textarea id="socDmT" class="field-input" rows="3" placeholder="${open ? 'Write a reply, or press Suggest replies' : 'Reply window closed'}" ${open ? '' : 'disabled'} style="margin-top:6px;resize:vertical" oninput="socDm.drafts['${esc(t.id)}']=this.value;socDmCount()">${esc(socDm.drafts[t.id] || '')}</textarea>
      <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin-top:6px">
        <button class="btn btn-sm" style="background:#C13584;color:#fff" ${open ? '' : 'disabled'} onclick="socDmSend('${esc(t.id)}',this)">Send</button>
        <button class="btn btn-secondary btn-sm" onclick="socDmSuggest('${esc(t.id)}',this)">${s ? 'Suggest again' : 'Suggest replies'}</button>
        <span id="socDmN" style="margin-left:auto;font-size:11px;color:var(--muted)"></span></div></div>`;
}
function socDmSuggHtml(id, s) {
  return `<div style="font-size:11px;font-weight:700;color:var(--muted);margin-bottom:4px">${s.source === 'ai' ? 'AI suggestions' : s.source === 'approved' ? 'Approved reply for this type first, then ready-made options' : 'Suggestions'} · click one to use it, then edit if needed${s.note ? ' <span style="font-weight:400">(AI unavailable, showing ready-made replies)</span>' : ''}</div>
    <div style="display:flex;flex-direction:column;gap:6px">${s.replies.map((r, k) => `<button onclick="socDmUse('${esc(id)}',${k})" style="text-align:left;border:1px solid var(--border);background:var(--surface,#fff);border-radius:8px;padding:8px 10px;font-size:12.5px;cursor:pointer;line-height:1.4"><b style="color:#C13584">${k + 1}.</b> ${esc(r)}</button>`).join('')}</div>`;
}
function socDmCount() { const t = $('socDmT'), n = $('socDmN'); if (!t || !n) return; const b = socDmBytes(t.value); n.textContent = b + ' / 1000'; n.style.color = b > 1000 ? '#c0392b' : 'var(--muted)'; }
function socDmFilter(k) { socDm.filter = k; socDm.sel = null; socRenderMessages(); }
function socDmOpen(id) { socDm.sel = id; socRenderMessages(); }
function socDmThread(id) { return ((socDm.data || {}).threads || []).find(t => t.id === id); }
async function socDmSuggest(id, btn) {
  const t = socDmThread(id); if (!t) return;
  const last = [...t.messages].reverse().find(m => !m.mine);
  if (!last) return toast('There is no message from them to reply to yet', 'error');
  btn.disabled = true; btn.textContent = 'Thinking…';
  try {
    const r = await socCall({ action: 'dm_suggest', user: t.username, last: last.text, messages: t.messages.map(m => ({ mine: m.mine, text: m.text })) });
    socDm.sugg[id] = r; if ($('socDmS')) $('socDmS').innerHTML = socDmSuggHtml(id, r); btn.textContent = 'Suggest again';
  } catch (e) { toast(e.message, 'error'); btn.textContent = 'Suggest replies'; }
  btn.disabled = false;
}
function socDmUse(id, k) { const s = socDm.sugg[id], t = $('socDmT'); if (!s || !t || t.disabled) return; t.value = s.replies[k]; socDm.drafts[id] = t.value; socDmCount(); t.focus(); }
async function socDmSend(id, btn) {
  const t = socDmThread(id), box = $('socDmT'); if (!t || !box) return;
  const text = box.value.trim(); if (!text) return toast('Write a message first, or pick a suggestion', 'error');
  if (socDmBytes(text) > 1000) return toast('Instagram allows up to 1000 bytes per message. Shorten it a little.', 'error');
  if (!(await socAsk('Send this message?', `<div style="font-size:12px;color:var(--muted)">To @${esc(t.username)} on Instagram, as @${esc(socDm.data.own)}:</div>
      <div style="font-size:13.5px;margin-top:6px;padding:10px 12px;background:rgba(193,53,132,.07);border-radius:8px;white-space:pre-wrap">${esc(text)}</div>`, 'Send', '#C13584'))) return;
  btn.disabled = true; btn.textContent = 'Sending…';
  try {
    await socCall({ action: 'dm_send', recipient_id: t.user_id, username: t.username, text });
    t.messages.push({ id: '', at: new Date().toISOString(), text, mine: true, attachments: [] });
    t.awaiting = false; t.request = false; t.updated = new Date().toISOString();
    delete socDm.drafts[id]; delete socDm.sugg[id];
    toast('Message sent', 'success'); socRenderMessages();
  } catch (e) { toast('Not sent: ' + e.message, 'error'); btn.disabled = false; btn.textContent = 'Send'; }
}
async function socDmConnect(btn) {
  const tok = ($('socDmTok') || {}).value || '', m = $('socDmMsg'); if (!tok.trim()) return;
  btn.disabled = true; m.style.color = 'var(--muted)'; m.textContent = 'Checking with Instagram…';
  try {
    const r = await socCall({ action: 'dm_connect', token: tok.trim() });
    socDmSt = await socCall({ action: 'dm_status' }); socDm.data = null;
    toast('Messages connected for @' + r.username, 'success');
    if (r.warning) toast(r.warning, 'error');
    socRenderSetup();
  } catch (e) { m.style.color = '#c0392b'; m.textContent = e.message; btn.disabled = false; }
}
async function socDmDisconnect() {
  if (!(await socAsk('Disconnect messages?', 'One View will stop reading and sending Instagram messages. Posting and comments are not affected.', 'Disconnect', '#EF4444'))) return;
  try { await socCall({ action: 'dm_disconnect' }); socDmSt = await socCall({ action: 'dm_status' }); socDm.data = null; socRenderSetup(); } catch (e) { toast(e.message, 'error'); }
}
function socDmSetupHtml() {
  const st = socDmSt || {}, who = esc((socIg && socIg.username) || 'qnu_labs');
  const head = '<div style="font-weight:700;font-size:13px;margin-top:16px;padding-top:14px;border-top:1px solid var(--border)">Direct messages and message requests</div>';
  if (st.connected && st.ok) return head + `<div style="font-size:13px;margin-top:4px;color:#10B981;font-weight:600">Working: One View can read and reply to @${esc(st.username)}'s messages${st.via === 'instagram_dm' ? ' (separate Instagram-login token)' : ''}.</div>
    ${st.via === 'instagram_dm' ? '<button class="btn btn-secondary btn-sm" style="margin-top:8px" onclick="socDmDisconnect()">Disconnect messages token</button>' : ''}`;
  const alt = `<details style="margin-top:10px"><summary style="cursor:pointer;font-size:12.5px;font-weight:600">Other route: an Instagram-login token</summary>
      <div style="font-size:12px;color:var(--muted);margin:6px 0">Only if the business token cannot read messages. Make the token in a Meta app set up with "API setup with Instagram login" (Generate access tokens → Add account → log in as @${who}).</div>
      <label class="field-label">Instagram-login access token</label><input id="socDmTok" class="field-input" type="password" placeholder="Paste the Instagram-login token">
      <div style="display:flex;gap:8px;margin-top:8px;align-items:center"><button class="btn btn-sm" style="background:#C13584;color:#fff" onclick="socDmConnect(this)">Connect messages</button><span id="socDmMsg" style="font-size:12px"></span></div>
      ${st.via === 'instagram_dm' ? '<button class="btn btn-secondary btn-sm" style="margin-top:8px" onclick="socDmDisconnect()">Disconnect messages token</button>' : ''}</details>`;
  return head + `<div style="font-size:13px;margin:4px 0">${st.connected ? '<span style="color:#B45309;font-weight:600">Not working yet.</span> ' : ''}Messages work through the same business token as posting, once it includes <b>instagram_manage_messages</b>:</div>
    <ol style="font-size:12px;color:var(--muted);margin:6px 0 8px 18px;padding:0;line-height:1.6">
      <li>In the Instagram app on @${who}: Settings → Messages and story replies → Message requests (or Message controls) → Connected tools → <b>Allow access to messages</b> on.</li>
      <li>Meta Business Settings → Users → System users → OneView Publisher → Generate new token → QNu One View → tick instagram_basic, instagram_content_publish, instagram_manage_comments, instagram_manage_insights and <b>instagram_manage_messages</b>.</li>
      <li>Paste it in <b>Update token</b> above, then come back here.</li></ol>
    ${st.error ? `<div style="font-size:11px;color:var(--muted);margin-bottom:6px">Instagram said: ${esc(st.error)}</div>` : ''}${alt}`;
}
