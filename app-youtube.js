/* ═══════════════════════════════════════════════════
   SOCIAL MEDIA → YOUTUBE: upload videos from One View with every detail YouTube takes
   (title, description shown under the video, hashtags, chapters, tags, thumbnail, playlists, category,
   audience, AI / altered content, visibility or schedule, language, captions, licence and more),
   and edit the details of videos already on the channel.
   The video is sent to YouTube in 4 MB pieces through the social-publish function, so no Google key reaches the browser.
═══════════════════════════════════════════════════ */
const YT_PIECE = 4 * 1024 * 1024;                 // must be a multiple of 256 KB
const YT_LANGS = [['en', 'English'], ['en-IN', 'English (India)'], ['hi', 'Hindi'], ['ta', 'Tamil'], ['te', 'Telugu'], ['kn', 'Kannada'], ['ml', 'Malayalam'], ['mr', 'Marathi'], ['bn', 'Bengali'], ['gu', 'Gujarati'], ['ar', 'Arabic'], ['fr', 'French'], ['de', 'German'], ['es', 'Spanish'], ['ja', 'Japanese']];
const YT_CATS = [['28', 'Science & Technology'], ['27', 'Education'], ['25', 'News & Politics'], ['22', 'People & Blogs'], ['24', 'Entertainment'], ['2', 'Autos & Vehicles'], ['10', 'Music'], ['17', 'Sports'], ['19', 'Travel & Events'], ['26', 'Howto & Style'], ['29', 'Nonprofits & Activism']];
let socYt = { st: null, meta: null, view: 'upload', f: null, file: null, fileUrl: '', dur: 0, thumb: null, thumbUrl: '', cap: null, up: null, list: null, next: '', loadingList: false, edit: null };

// YouTube attribution (YouTube Branding Guidelines): the official logo, at least 20 px tall, next to every YouTube feature,
// linking to the QNu Labs channel on YouTube
function ytBrand(chId, h) {
  const url = chId ? 'https://www.youtube.com/channel/' + encodeURIComponent(chId) : 'https://www.youtube.com/@QNuLabs';
  return `<a href="${url}" target="_blank" rel="noopener" title="Open the QNu Labs channel on YouTube" style="display:inline-flex;align-items:center;line-height:0;flex:none"><img src="yt-logo.svg" alt="YouTube" style="height:${Math.max(20, h || 20)}px;width:auto"></a>`;
}
const YT_LEGAL = `<a href="https://www.youtube.com/t/terms" target="_blank" rel="noopener">YouTube Terms of Service</a>`;
const YT_PRIVACY_LINKS = `<a href="privacy.html" target="_blank" rel="noopener">One View Privacy Policy</a> · <a href="terms.html" target="_blank" rel="noopener">Terms</a> · <a href="https://policies.google.com/privacy" target="_blank" rel="noopener">Google Privacy Policy</a>`;

function socYtBlank() {
  return { post: null, title: '', description: '', hashtags: '', tags: '', categoryId: '28', privacy: 'private', schedule: false, publishAt: '', madeForKids: false, synthetic: false,
    language: 'en', recordingDate: '', license: 'youtube', embeddable: true, publicStats: true, notify: true, playlists: [], capLang: 'en', capName: '' };
}
async function socYtCall(body) { return await socCall(body); }
async function socYtBin(action, params, extraHeaders, body, ct) {
  const r = await fetch(SOC_FN + '?' + new URLSearchParams(Object.assign({ action }, params || {})), { method: 'POST',
    headers: Object.assign({ apikey: SUPA_KEY, Authorization: 'Bearer ' + await getToken(), 'Content-Type': ct || 'application/octet-stream' }, extraHeaders || {}), body });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) { const e = new Error(j.error || ('Error ' + r.status)); e.retry = !!j.retry || r.status >= 500 || r.status === 429; throw e; }
  return j;
}
function socYtFmtBytes(n) { return n >= 1073741824 ? (n / 1073741824).toFixed(2) + ' GB' : n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.round(n / 1024) + ' KB'; }
function socYtFmtDur(s) { if (!s) return ''; s = Math.round(s); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0'); }

async function socRenderYt() {
  const b = $('socBody');
  if (!socYt.f) socYt.f = socYtBlank();
  if (!socYt.st) {
    b.innerHTML = '<div class="loading-row"><span class="spinner"></span> Checking the YouTube connection…</div>';
    try { socYt.st = await socYtCall({ action: 'yt_status' }); } catch (e) { socYt.st = { connected: false, error: e.message }; }
    if (socYt.st.connected && !socYt.meta) { try { socYt.meta = await socYtCall({ action: 'yt_meta' }); } catch (e) { socYt.meta = { playlists: [], categories: [], error: e.message }; } }
  }
  const st = socYt.st;
  const tab = (k, l) => `<button class="btn btn-sm ${socYt.view === k ? 'btn-primary' : 'btn-secondary'}" onclick="socYtView('${k}')">${l}</button>`;
  let head = `<div class="card card-pad" style="margin-bottom:14px;display:flex;gap:10px;align-items:center;flex-wrap:wrap">
    ${ytBrand(st.channel_id, 22)}
    <span style="font-size:12.5px;color:var(--muted)">${st.connected ? `Channel: <b style="color:var(--text)">${esc(st.channel || '')}</b>` : 'Not connected'}</span>
    <span style="flex:1"></span>${st.connected ? tab('upload', 'Upload a video') + tab('videos', 'Our videos') : ''}
    <div style="width:100%;font-size:11px;color:var(--muted)">These features use YouTube API Services. By using them you agree to the ${YT_LEGAL}. ${YT_PRIVACY_LINKS}</div></div>`;
  if (!st.connected) {
    $('socBody').innerHTML = head + `<div class="card card-pad"><div class="empty-state"><div class="empty-title">Connect YouTube first</div>
      <div class="empty-sub" style="max-width:620px;margin:0 auto">${st.error ? esc(st.error) + '<br><br>' : ''}Press Connect YouTube, sign in with the Google account that manages the QNu Labs channel, pick the channel, and allow One View to manage videos.</div>
      <button class="btn btn-sm" style="background:#FF0000;color:#fff;margin-top:14px" onclick="socYtConnect(this)">Connect YouTube</button>
      <div style="font-size:11px;color:var(--muted);margin-top:8px">By connecting, you agree to the ${YT_LEGAL} and the <a href="privacy.html" target="_blank" rel="noopener">One View Privacy Policy</a>.</div></div></div>`;
    return;
  }
  if (!st.canPublish) head += `<div class="card card-pad" style="margin-bottom:14px;background:#FFF7ED;border-color:#FED7AA;font-size:13px">The current YouTube sign-in was made for Analytics and can only read. To upload and edit videos, press
    <button class="btn btn-xs" style="background:#FF0000;color:#fff" onclick="socYtConnect(this)">Connect YouTube again</button> and allow "manage your YouTube videos". Analytics keeps working.</div>`;
  if (!st.audited) head += `<div class="card card-pad" style="margin-bottom:14px;background:#FEF2F2;border-color:#FECACA;font-size:13px;line-height:1.55">
    <b>Before uploading real videos:</b> Google locks every video uploaded through an app that has not passed YouTube's API audit to <b>private</b>, and it cannot be made public later.
    Until our Google project is approved, upload from One View only as a private test, or upload in YouTube Studio and use <b>Our videos → Edit details</b> here to set the title, description, tags, thumbnail and playlists.
    Apply for the free audit at <a href="https://support.google.com/youtube/contact/yt_api_form" target="_blank" rel="noopener" style="color:#c0392b">support.google.com/youtube/contact/yt_api_form</a>; once approved, tick it under Connections.</div>`;
  socYt.head = head;
  if (socYt.view === 'videos') return socYtRenderList(head);
  if (socYt.view === 'edit' && socYt.edit) return socYtRenderForm(head, true);
  socYtRenderForm(head, false);
}
function socYtView(v) { if (socYt.up && socYt.up.running) return toast('Wait for the upload to finish', 'error'); socYt.view = v; socYt.edit = null; socRenderYt(); }

/* ── The form (new upload, or edit details of an existing video) ── */
function socYtRenderForm(head, edit) {
  const f = edit ? socYt.edit : socYt.f, m = socYt.meta || {}, can = socYt.st.canPublish, up = socYt.up;
  const cats = (m.categories && m.categories.length ? m.categories.map(c => [c.id, c.title]) : YT_CATS);
  const lab = (t, sub) => `<label class="field-label" style="margin-top:12px">${t}${sub ? ` <span style="font-weight:400;color:var(--muted)">${sub}</span>` : ''}</label>`;
  const cnt = (id, n, max) => `<span id="${id}" style="float:right;font-size:11px;color:${n > max ? '#c0392b' : 'var(--muted)'}">${n} / ${max}</span>`;
  const radio = (name, val, cur, text) => `<label style="display:flex;gap:8px;align-items:flex-start;font-size:13px;margin:4px 0;cursor:pointer"><input type="radio" name="${name}" ${cur === val ? 'checked' : ''} onchange="socYtSet('${name}',${JSON.stringify(val).replace(/"/g, '&quot;')})" style="margin-top:3px"> <span>${text}</span></label>`;
  const chk = (k, text) => `<label style="display:flex;gap:8px;align-items:flex-start;font-size:13px;margin:5px 0;cursor:pointer"><input type="checkbox" ${f[k] ? 'checked' : ''} onchange="socYtSet('${k}',this.checked)" style="margin-top:3px"> <span>${text}</span></label>`;
  const desc = socYtDescription(f, edit), tagLen = socYtTagLen(f.tags);
  const fileBox = edit ? `<div style="display:flex;gap:12px;align-items:center">${f.thumb ? `<img src="${esc(f.thumb)}" style="width:160px;border-radius:8px">` : ''}<div style="font-size:13px"><b>Editing:</b> ${esc(f.title)}<br>
      <a href="https://youtu.be/${esc(f.id)}" target="_blank" rel="noopener" style="color:#FF0000">Watch</a> · <a href="https://studio.youtube.com/video/${esc(f.id)}/edit" target="_blank" rel="noopener" style="color:#FF0000">Open in YouTube Studio</a></div></div>`
    : `<div style="border:2px dashed var(--border2);border-radius:10px;padding:14px;text-align:center">
      ${socYt.file ? `<video src="${esc(socYt.fileUrl)}" controls style="max-width:100%;max-height:260px;border-radius:8px;background:#000" onloadedmetadata="socYtDur(this)"></video>
        <div style="font-size:12.5px;margin-top:6px"><b>${esc(socYt.file.name)}</b> · ${socYtFmtBytes(socYt.file.size)}${socYt.dur ? ' · ' + socYtFmtDur(socYt.dur) : ''}
        ${up && up.running ? '' : ` · <a href="#" onclick="socYtClearFile();return false">change</a>`}</div>
        ${socYt.dur && socYt.dur <= 180 ? `<div style="font-size:11.5px;color:var(--muted);margin-top:4px">Up to 3 minutes and upright (9:16) or square: YouTube shows it as a Short.</div>` : ''}
        ${socYt.dur > 900 && m.channel && m.channel.longUploads !== 'allowed' ? `<div style="font-size:11.5px;color:#c0392b;margin-top:4px">Videos over 15 minutes need a verified channel (youtube.com/verify).</div>` : ''}`
      : `<label style="cursor:pointer;display:block;padding:18px 0"><input type="file" accept="video/*" style="display:none" onchange="socYtPickFile(this)">
        <div style="font-size:15px;font-weight:700">Choose the video file</div><div style="font-size:12px;color:var(--muted);margin-top:4px">MP4, MOV, WebM… any size; it is sent to YouTube in pieces and can resume if the connection drops</div></label>`}</div>`;
  const pls = (m.playlists || []);
  $('socBody').innerHTML = head + `<div style="display:grid;grid-template-columns:minmax(340px,1.35fr) minmax(300px,1fr);gap:18px;align-items:start">
    <div class="card card-pad">
      <div style="font-weight:800;margin-bottom:10px">${edit ? 'Edit video details' : 'Upload a video'}${f.post ? ` <span style="font-weight:400;font-size:12px;color:var(--muted)">(draft #${f.post})</span>` : ''}</div>
      ${fileBox}
      ${lab('Title (heading)', 'required, shown above the video')}${cnt('ytTc', f.title.length, 100)}
      <input class="field-input" value="${esc(f.title)}" maxlength="100" oninput="socYtSet('title',this.value,1)" placeholder="e.g. What is Quantum Key Distribution? | QNu Labs">
      ${lab('Description', 'the info shown below the video')}${cnt('ytDc', desc.length, 5000)}
      <textarea class="field-input" rows="12" oninput="socYtSet('description',this.value,1)" placeholder="Start with 1–2 sentences that say what the video is about (they show before 'more').&#10;&#10;Add links, chapters and contact details below.">${esc(f.description)}</textarea>
      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px">
        <button class="btn btn-secondary btn-xs" onclick="socYtAdd('chapters')">+ Chapters</button>
        <button class="btn btn-secondary btn-xs" onclick="socYtAdd('links')">+ Links</button>
        <button class="btn btn-secondary btn-xs" onclick="socYtAdd('footer')">+ Standard footer</button>
        <button class="btn btn-secondary btn-xs" onclick="socYtAdd('fromPost')">Use the text of a Compose post</button></div>
      <div id="ytChap" style="font-size:11.5px;margin-top:4px">${socYtChapterNote(f.description)}</div>
      ${edit ? '' : `${lab('Hashtags', 'the first 3 show above the title')}<input class="field-input" value="${esc(f.hashtags)}" oninput="socYtSet('hashtags',this.value,1)" placeholder="QuantumSecurity PQC QKD QNuLabs">`}
      ${lab('Tags', 'help YouTube understand the topic; comma separated')}${cnt('ytTg', tagLen, 500)}
      <input class="field-input" value="${esc(f.tags)}" oninput="socYtSet('tags',this.value,1)" placeholder="quantum key distribution, post quantum cryptography, QNu Labs, quantum security">
      <div style="margin-top:14px;border-top:1px solid var(--border);padding-top:12px">
        <div style="font-weight:700;font-size:13px;margin-bottom:6px">How it will look below the video</div><div id="ytPrev">${socYtPreview(f, edit)}</div></div>
    </div>
    <div>
      <div class="card card-pad" style="margin-bottom:14px">
        <div style="font-weight:700">Thumbnail</div>
        <div style="font-size:11.5px;color:var(--muted);margin:2px 0 8px">JPG or PNG, 1280 × 720, under 2 MB. Needs a verified channel.</div>
        ${socYt.thumbUrl ? `<img src="${esc(socYt.thumbUrl)}" style="width:100%;aspect-ratio:16/9;object-fit:cover;border-radius:8px;border:1px solid var(--border)"><div style="font-size:12px;margin-top:4px"><a href="#" onclick="socYtThumb(null);return false">remove</a></div>`
          : `<label class="btn btn-secondary btn-sm" style="cursor:pointer">Choose image<input type="file" accept="image/jpeg,image/png" style="display:none" onchange="socYtThumb(this.files[0])"></label>`}
      </div>
      <div class="card card-pad" style="margin-bottom:14px">
        <div style="font-weight:700;margin-bottom:4px">Visibility</div>
        ${radio('privacy', 'private', f.schedule ? '' : f.privacy, '<b>Private</b> <span style="color:var(--muted)">only you and people you choose</span>')}
        ${radio('privacy', 'unlisted', f.schedule ? '' : f.privacy, '<b>Unlisted</b> <span style="color:var(--muted)">anyone with the link</span>')}
        ${radio('privacy', 'public', f.schedule ? '' : f.privacy, '<b>Public</b> <span style="color:var(--muted)">everyone</span>')}
        ${radio('privacy', 'schedule', f.schedule ? 'schedule' : '', '<b>Schedule</b> <span style="color:var(--muted)">goes public at a date and time</span>')}
        ${f.schedule ? `<input type="datetime-local" class="field-input" style="margin-top:4px" value="${esc(f.publishAt)}" onchange="socYtSet('publishAt',this.value)"><div style="font-size:11px;color:var(--muted)">Your computer's time zone. Stays private until then.</div>` : ''}
        ${!edit ? chk('notify', 'Tell subscribers (publish to their feed)') : ''}
      </div>
      <div class="card card-pad" style="margin-bottom:14px">
        <div style="font-weight:700;margin-bottom:4px">Audience <span style="font-weight:400;font-size:11.5px;color:var(--muted)">(required by law)</span></div>
        ${radio('madeForKids', false, f.madeForKids, 'No, it is not made for kids')}${radio('madeForKids', true, f.madeForKids, 'Yes, it is made for kids')}
        <div style="font-weight:700;margin:10px 0 4px">Altered or AI-made content</div>
        ${radio('synthetic', false, f.synthetic, 'No')}${radio('synthetic', true, f.synthetic, 'Yes: it shows realistic people, places or events that were altered or made with AI')}
      </div>
      <div class="card card-pad" style="margin-bottom:14px">
        <div style="display:flex;justify-content:space-between;align-items:center"><div style="font-weight:700">Playlists</div><a href="#" style="font-size:12px;color:#FF0000" onclick="socYtNewPlaylist();return false">+ New playlist</a></div>
        ${pls.length ? `<div style="max-height:170px;overflow:auto;margin-top:6px">${pls.map(p => `<label style="display:flex;gap:8px;align-items:center;font-size:13px;margin:4px 0;cursor:pointer"><input type="checkbox" ${f.playlists.includes(p.id) ? 'checked' : ''} onchange="socYtPl('${esc(p.id)}',this.checked)"> ${esc(p.title)} <span style="color:var(--muted);font-size:11px">${p.count} videos</span></label>`).join('')}</div>`
          : '<div style="font-size:12px;color:var(--muted);margin-top:4px">No playlists on the channel yet.</div>'}
        ${edit ? '<div style="font-size:11px;color:var(--muted)">Ticked playlists get this video added (it is not removed from others).</div>' : ''}
      </div>
      <div class="card card-pad" style="margin-bottom:14px">
        <div style="font-weight:700;margin-bottom:2px">More details</div>
        ${lab('Category')}<select class="field-select" onchange="socYtSet('categoryId',this.value)">${cats.map(([id, t]) => `<option value="${id}" ${String(f.categoryId) === String(id) ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>
        ${lab('Language of the video')}<select class="field-select" onchange="socYtSet('language',this.value)">${YT_LANGS.map(([id, t]) => `<option value="${id}" ${f.language === id ? 'selected' : ''}>${t}</option>`).join('')}</select>
        ${lab('Recording date', 'optional')}<input type="date" class="field-input" value="${esc(f.recordingDate)}" onchange="socYtSet('recordingDate',this.value)">
        ${lab('Licence')}<select class="field-select" onchange="socYtSet('license',this.value)"><option value="youtube" ${f.license !== 'creativeCommon' ? 'selected' : ''}>Standard YouTube licence</option><option value="creativeCommon" ${f.license === 'creativeCommon' ? 'selected' : ''}>Creative Commons (reuse allowed)</option></select>
        <div style="margin-top:8px">${chk('embeddable', 'Allow embedding on other websites')}${chk('publicStats', 'Show how many people liked the video')}</div>
        ${lab('Captions / subtitles', 'optional .srt or .vtt file')}
        ${socYt.cap ? `<div style="font-size:12.5px">${esc(socYt.cap.name)} · <a href="#" onclick="socYt.cap=null;socRenderYt();return false">remove</a></div>` : `<input type="file" accept=".srt,.vtt,.sbv,.txt" onchange="socYt.cap=this.files[0]||null;socRenderYt()" style="font-size:12px">`}
        ${socYt.cap ? `<div style="display:flex;gap:6px;margin-top:6px"><select class="field-select" style="flex:1" onchange="socYtSet('capLang',this.value)">${YT_LANGS.map(([id, t]) => `<option value="${id}" ${f.capLang === id ? 'selected' : ''}>${t}</option>`).join('')}</select><input class="field-input" style="flex:1" placeholder="Track name (optional)" value="${esc(f.capName)}" oninput="socYtSet('capName',this.value,1)"></div>` : ''}
      </div>
      <div class="card card-pad">
        <div id="ytUp">${socYtProgressHtml()}</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px">
          ${edit ? `<button class="btn btn-primary btn-sm" style="background:#FF0000;border-color:#FF0000" onclick="socYtSaveEdit(this)" ${can ? '' : 'disabled'}>Save details to YouTube</button><button class="btn btn-secondary btn-sm" onclick="socYtView('videos')">Back to videos</button>`
            : `<button class="btn btn-primary btn-sm" style="background:#FF0000;border-color:#FF0000" onclick="socYtUpload()" ${can && !(up && up.running) ? '' : 'disabled'}>Upload to YouTube</button>
               <button class="btn btn-secondary btn-sm" onclick="socYtSaveDraft()" ${up && up.running ? 'disabled' : ''}>Save details as draft</button>
               <button class="btn btn-secondary btn-sm" onclick="socYtReset()" ${up && up.running ? 'disabled' : ''}>Clear</button>`}
        </div>
        ${!edit && !socYt.st.audited ? '<div style="font-size:11.5px;color:#c0392b;margin-top:8px">Until the YouTube audit is approved, uploads go up as private and stay locked private.</div>' : ''}
      </div>
    </div></div>`;
}
function socYtSet(k, v, soft) {
  const f = socYt.view === 'edit' ? socYt.edit : socYt.f;
  if (k === 'privacy') { if (v === 'schedule') { f.schedule = true; f.privacy = 'private'; } else { f.schedule = false; f.privacy = v; f.publishAt = ''; } }
  else f[k] = v;
  if (soft) { socYtSoft(); return; }
  socRenderYt();
}
function socYtSoft() {
  const edit = socYt.view === 'edit', f = edit ? socYt.edit : socYt.f, d = socYtDescription(f, edit), tl = socYtTagLen(f.tags);
  const set = (id, n, max) => { const el = $(id); if (el) { el.textContent = n + ' / ' + max; el.style.color = n > max ? '#c0392b' : 'var(--muted)'; } };
  set('ytTc', f.title.length, 100); set('ytDc', d.length, 5000); set('ytTg', tl, 500);
  const p = $('ytPrev'); if (p) p.innerHTML = socYtPreview(f, edit);
  const c = $('ytChap'); if (c) c.innerHTML = socYtChapterNote(f.description);
}
function socYtPl(id, on) { const f = socYt.view === 'edit' ? socYt.edit : socYt.f; f.playlists = f.playlists.filter(x => x !== id); if (on) f.playlists.push(id); }
function socYtTags(t) { return String(t || '').split(',').map(x => x.trim()).filter(Boolean); }
function socYtTagLen(t) { return socYtTags(t).reduce((a, x, i) => a + x.length + (x.includes(' ') ? 2 : 0) + (i ? 1 : 0), 0); }
function socYtHashtags(h) { return String(h || '').split(/[\s,]+/).map(t => t.replace(/^#*/, '').replace(/[^\p{L}\p{N}_]/gu, '')).filter(Boolean).slice(0, 15).map(t => '#' + t); }
function socYtDescription(f, edit) { const tags = edit ? [] : socYtHashtags(f.hashtags); return [String(f.description || '').trim(), tags.join(' ')].filter(Boolean).join('\n\n'); }
function socYtChapterNote(d) {
  const ts = String(d || '').split('\n').map(l => l.match(/^\s*\(?(\d{1,2}:)?\d{1,2}:\d{2}\)?\s+\S/)).filter(Boolean);
  if (!ts.length) return '';
  const first = String(d).split('\n').find(l => /^\s*\(?(\d{1,2}:)?\d{1,2}:\d{2}/.test(l)) || '';
  const ok = ts.length >= 3 && /^\s*\(?0?0:00/.test(first);
  return ok ? `<span style="color:#1a7f37">✓ ${ts.length} chapters: YouTube will show them on the progress bar.</span>` : `<span style="color:#B45309">Chapters need at least 3 timestamps, the first one 0:00, each at least 10 seconds long.</span>`;
}
function socYtPreview(f, edit) {
  const tags = edit ? [] : socYtHashtags(f.hashtags).slice(0, 3), d = socYtDescription(f, edit);
  const lines = d.split('\n'), short = lines.slice(0, 3).join('\n');
  const linkify = (t) => esc(t).replace(/(https?:\/\/[^\s<]+)/g, '<span style="color:#065fd4">$1</span>').replace(/(^|\s)(#[\p{L}\p{N}_]+)/gu, '$1<span style="color:#065fd4">$2</span>')
    .replace(/^(\(?(?:\d{1,2}:)?\d{1,2}:\d{2}\)?)/gm, '<span style="color:#065fd4">$1</span>');
  return `<div style="background:#0f0f0f0a;border-radius:12px;padding:12px 14px;font-family:Roboto,Arial,sans-serif">
    ${tags.length ? `<div style="font-size:12px;color:#065fd4;margin-bottom:2px">${tags.map(esc).join(' ')}</div>` : ''}
    <div style="font-size:17px;font-weight:700;line-height:1.3">${esc(f.title) || '<span style="color:#9CA3AF">Your title</span>'}</div>
    <div style="font-size:12.5px;color:#606060;margin:6px 0">${esc((socYt.st && socYt.st.channel) || 'QNu Labs')} · ${f.schedule ? 'Scheduled' : ({ public: 'Public', unlisted: 'Unlisted', private: 'Private' }[f.privacy] || '')}</div>
    <div style="background:#0000000d;border-radius:10px;padding:10px 12px;font-size:13px;line-height:1.5;white-space:pre-wrap">${d ? linkify(short) + (lines.length > 3 ? '\n<b style="color:#0f0f0f">…more</b>' : '') : '<span style="color:#9CA3AF">Description</span>'}</div></div>`;
}
function socYtAdd(kind) {
  const f = socYt.view === 'edit' ? socYt.edit : socYt.f;
  const add = (t) => { f.description = (String(f.description || '').replace(/\s+$/, '') + (f.description ? '\n\n' : '') + t).slice(0, 5000); socRenderYt(); };
  if (kind === 'chapters') return add('Chapters:\n0:00 Introduction\n0:30 Second topic\n1:30 Third topic\n2:30 Summary');
  if (kind === 'links') return add('Learn more: https://www.qnulabs.com\nTalk to us: https://www.qnulabs.com/request-a-demo\nLinkedIn: https://www.linkedin.com/company/qnu-labs');
  if (kind === 'footer') {
    const ft = (socYt.st && socYt.st.footer) || socSettings.yt_footer || '';
    if (!ft) return toast('No standard footer yet: write one under Connections → YouTube', 'error');
    return add(ft);
  }
  if (kind === 'fromPost') {
    const p = (typeof socPost !== 'undefined' && socPost && socPost.base_text) ? socPost : null;
    if (!p) return toast('Open or write a post under Compose first', 'error');
    if (!f.title && p.title) f.title = p.title.slice(0, 100);
    if (!f.hashtags && p.hashtags && socYt.view !== 'edit') f.hashtags = p.hashtags;
    return add(String(p.base_text).trim() + (p.link ? '\n\n' + p.link : ''));
  }
}
function socYtPickFile(input) {
  const file = input.files && input.files[0]; if (!file) return;
  if (!/^video\//.test(file.type) && !/\.(mp4|mov|m4v|webm|mkv|avi|wmv|flv|3gp|mpeg|mpg)$/i.test(file.name)) return toast('Pick a video file', 'error');
  if (socYt.fileUrl) URL.revokeObjectURL(socYt.fileUrl);
  socYt.file = file; socYt.fileUrl = URL.createObjectURL(file); socYt.dur = 0; socYt.up = null;
  if (!socYt.f.title) socYt.f.title = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').slice(0, 100);
  socRenderYt();
}
function socYtDur(v) { if (!socYt.dur && v.duration && isFinite(v.duration)) { socYt.dur = v.duration; socRenderYt(); } }
function socYtClearFile() { if (socYt.fileUrl) URL.revokeObjectURL(socYt.fileUrl); socYt.file = null; socYt.fileUrl = ''; socYt.dur = 0; socYt.up = null; socRenderYt(); }
function socYtThumb(file) {
  if (socYt.thumbUrl) URL.revokeObjectURL(socYt.thumbUrl);
  if (!file) { socYt.thumb = null; socYt.thumbUrl = ''; return socRenderYt(); }
  if (!/image\/(jpeg|png)/.test(file.type)) return toast('Use a JPG or PNG image', 'error');
  if (file.size > 2 * 1024 * 1024) return toast('The thumbnail must be under 2 MB', 'error');
  socYt.thumb = file; socYt.thumbUrl = URL.createObjectURL(file); socRenderYt();
}
function socYtReset() { socYt.f = socYtBlank(); socYtClearFile(); socYt.thumb = null; socYt.thumbUrl = ''; socYt.cap = null; socRenderYt(); }
async function socYtNewPlaylist() {
  const name = prompt('Name of the new playlist'); if (!name || !name.trim()) return;
  try { const r = await socYtCall({ action: 'yt_playlist_create', title: name.trim(), privacy: 'public' }); (socYt.meta.playlists = socYt.meta.playlists || []).unshift(r.playlist);
    (socYt.view === 'edit' ? socYt.edit : socYt.f).playlists.push(r.playlist.id); toast('Playlist created', 'success'); socRenderYt(); }
  catch (e) { toast(e.message, 'error'); }
}
function socYtMeta(f, edit) {
  return { id: f.id, title: f.title.trim(), description: socYtDescription(f, edit), tags: socYtTags(f.tags), categoryId: f.categoryId, privacy: f.schedule ? 'private' : f.privacy,
    publishAt: f.schedule && f.publishAt ? new Date(f.publishAt).toISOString() : '', madeForKids: !!f.madeForKids, synthetic: !!f.synthetic, language: f.language,
    recordingDate: f.recordingDate, license: f.license, embeddable: f.embeddable !== false, publicStats: f.publicStats !== false, notify: f.notify !== false };
}
function socYtCheck(f, edit) {
  if (!f.title.trim()) return 'Add a title.';
  if (f.title.length > 100) return 'The title is over 100 characters.';
  if (/[<>]/.test(f.title + f.description)) return 'YouTube does not allow < or > in the title or description.';
  if (new TextEncoder().encode(socYtDescription(f, edit)).length > 5000) return 'The description is over YouTube\'s 5,000 limit.';
  if (socYtTagLen(f.tags) > 500) return 'Tags are over 500 characters.';
  if (f.schedule && (!f.publishAt || new Date(f.publishAt) <= new Date(Date.now() + 15 * 60e3))) return 'Pick a schedule time at least 15 minutes from now.';
  return '';
}

/* ── Upload ── */
function socYtProgressHtml() {
  const u = socYt.up; if (!u) return '';
  if (u.error && !u.running) return `<div style="font-size:13px;color:#c0392b"><b>Upload stopped:</b> ${esc(u.error)}</div>${u.url && u.next < (u.total || 1) ? `<button class="btn btn-secondary btn-xs" style="margin-top:6px" onclick="socYtUpload(true)">Resume upload</button>` : ''}`;
  const pct = u.total ? Math.min(100, u.next / u.total * 100) : 0;
  const speed = u.speed ? socYtFmtBytes(u.speed) + '/s' : '', eta = u.speed && u.total ? Math.max(0, Math.round((u.total - u.next) / u.speed)) : 0;
  return `<div style="font-size:13px;font-weight:700">${esc(u.stage || '')}</div>
    <div style="height:10px;background:#F3F4F6;border-radius:6px;overflow:hidden;margin:6px 0"><div style="height:100%;width:${pct.toFixed(1)}%;background:#FF0000;transition:width .3s"></div></div>
    <div style="font-size:11.5px;color:var(--muted)">${socYtFmtBytes(u.next || 0)} of ${socYtFmtBytes(u.total || 0)} · ${pct.toFixed(0)}%${speed ? ' · ' + speed : ''}${eta ? ' · about ' + socYtFmtDur(eta) + ' left' : ''}${u.running ? ' · keep this tab open' : ''}</div>`;
}
function socYtProg(patch) { Object.assign(socYt.up, patch); const el = $('ytUp'); if (el) el.innerHTML = socYtProgressHtml(); }
function socYtLeave(e) { if (socYt.up && socYt.up.running) { e.preventDefault(); e.returnValue = ''; } }
async function socYtUpload(resume) {
  const f = socYt.f, file = socYt.file;
  if (!resume) {
    if (!file) return toast('Choose the video file first', 'error');
    const bad = socYtCheck(f, false); if (bad) return toast(bad, 'error');
    let meta = socYtMeta(f, false);
    const audited = socYt.st.audited;
    const vis = meta.publishAt ? 'Scheduled for ' + new Date(meta.publishAt).toLocaleString('en-IN') : { public: 'Public', unlisted: 'Unlisted', private: 'Private' }[meta.privacy];
    const ok = await socAsk('Upload to YouTube?', `<div style="font-size:13px;line-height:1.6"><b>${esc(meta.title)}</b><br>${esc(file.name)} · ${socYtFmtBytes(file.size)}<br>
      Channel: <b>${esc(socYt.st.channel || '')}</b> · Visibility: <b>${audited ? vis : 'Private (locked until the audit is approved)'}</b><br>
      Made for kids: ${meta.madeForKids ? 'yes' : 'no'} · Altered / AI content: ${meta.synthetic ? 'yes' : 'no'}${f.playlists.length ? ' · ' + f.playlists.length + ' playlist(s)' : ''}${socYt.thumb ? ' · custom thumbnail' : ''}${socYt.cap ? ' · captions' : ''}
      ${audited ? '' : '<div style="margin-top:8px;padding:8px 10px;background:#FEF2F2;border-radius:8px;color:#991B1B">Google has not approved One View\'s project yet, so YouTube will lock this upload to private. Use this for a test, or upload real videos in YouTube Studio for now.</div>'}
      <div style="margin-top:10px;font-size:11.5px;color:var(--muted)">By uploading, you confirm QNu Labs has the rights to this video, its thumbnail and captions, and you agree to the ${YT_LEGAL} and <a href="https://www.youtube.com/howyoutubeworks/policies/community-guidelines/" target="_blank" rel="noopener">Community Guidelines</a>.</div></div>`, audited ? 'Upload to YouTube' : 'Upload as private test', '#FF0000');
    if (!ok) return;
    if (!audited) { meta.privacy = 'private'; meta.publishAt = ''; }
    socYt.up = { running: true, total: file.size, next: 0, stage: 'Starting…', meta };
    socRenderYt();
    window.addEventListener('beforeunload', socYtLeave);
    try {
      await socYtSaveDraft(true, 'uploading');
      const r = await socYtCall({ action: 'yt_upload_start', meta, size: file.size, mime: file.type || 'video/mp4' });
      socYt.up.url = r.upload;
    } catch (e) { socYtProg({ running: false, error: e.message }); window.removeEventListener('beforeunload', socYtLeave); return; }
  } else {
    if (!socYt.up || !socYt.up.url) return;
    socYt.up.running = true; socYt.up.error = ''; window.addEventListener('beforeunload', socYtLeave);
    try { const s = await socYtBin('yt_chunk', {}, { 'x-upload-url': socYt.up.url, 'x-start': '-1', 'x-total': String(file.size) }, new Uint8Array(0)); if (s.done) socYt.up.video = s.video; else socYt.up.next = s.next; }
    catch (e) { socYtProg({ running: false, error: e.message }); window.removeEventListener('beforeunload', socYtLeave); return; }
  }
  const u = socYt.up; let t0 = Date.now(), b0 = u.next, fails = 0;
  while (!u.video && u.next < file.size) {
    socYtProg({ stage: 'Uploading to YouTube…' });
    const piece = file.slice(u.next, Math.min(u.next + YT_PIECE, file.size));
    try {
      const r = await socYtBin('yt_chunk', { post_id: String(f.post || '') }, { 'x-upload-url': u.url, 'x-start': String(u.next), 'x-total': String(file.size) }, piece);
      fails = 0;
      if (r.done) { u.video = r.video; u.next = file.size; break; }
      u.next = r.next || (u.next + piece.size);
      const secs = (Date.now() - t0) / 1000; if (secs > 1) socYtProg({ speed: (u.next - b0) / secs });
    } catch (e) {
      if (++fails > 6 || (!e.retry && !/fetch|network|Failed/i.test(e.message))) { socYtProg({ running: false, error: e.message }); window.removeEventListener('beforeunload', socYtLeave); return; }
      socYtProg({ stage: `Connection problem, retrying (${fails} of 6)…` });
      await new Promise(r => setTimeout(r, Math.min(30000, 1500 * 2 ** fails)));
      try { const s = await socYtBin('yt_chunk', {}, { 'x-upload-url': u.url, 'x-start': '-1', 'x-total': String(file.size) }, new Uint8Array(0)); if (s.done) { u.video = s.video; break; } u.next = s.next; } catch (_) { /* try the piece again */ }
    }
  }
  // After the video: thumbnail, captions, playlists
  const id = u.video.id, notes = [];
  socYtProg({ stage: 'Video received by YouTube. Adding the rest…', next: file.size });
  if (socYt.thumb) { try { await socYtBin('yt_thumb', { video: id }, {}, socYt.thumb, socYt.thumb.type); notes.push(['Thumbnail', true]); } catch (e) { notes.push(['Thumbnail', false, e.message]); } }
  if (socYt.cap) { try { await socYtBin('yt_caption', { video: id, lang: f.capLang || 'en', name: f.capName || '' }, {}, socYt.cap, 'application/octet-stream'); notes.push(['Captions', true]); } catch (e) { notes.push(['Captions', false, e.message]); } }
  if (f.playlists.length) { try { const r = await socYtCall({ action: 'yt_after_upload', video: id, playlists: f.playlists }); r.playlists.forEach(p => { const pl = (socYt.meta.playlists || []).find(x => x.id === p.id); notes.push(['Playlist: ' + (pl ? pl.title : p.id), p.ok, p.error]); }); } catch (e) { notes.push(['Playlists', false, e.message]); } }
  socYt.f.videoId = id;
  await socYtSaveDraft(true, notes.some(n => !n[1]) ? 'partly published' : 'published');
  socYtProg({ running: false, stage: 'Uploaded' }); window.removeEventListener('beforeunload', socYtLeave);
  socYt.list = null;
  socModal('Video uploaded', `<div style="font-size:13.5px;line-height:1.6"><b>${esc(u.meta.title)}</b> is on YouTube (${esc(u.video.privacy || u.meta.privacy)}). YouTube now processes it; HD versions can take a while.</div>
    ${notes.length ? `<div style="margin-top:10px">${notes.map(([l, ok, err]) => `<div style="font-size:12.5px;padding:4px 0">${ok ? '<span style="color:#1a7f37">✓</span>' : '<span style="color:#c0392b">✗</span>'} ${esc(l)}${err ? ` <span style="color:#c0392b">${esc(err)}</span>` : ''}</div>`).join('')}</div>` : ''}`,
    `<a class="btn btn-secondary btn-sm" href="https://studio.youtube.com/video/${esc(id)}/edit" target="_blank" rel="noopener">Open in YouTube Studio</a><a class="btn btn-sm" style="background:#FF0000;color:#fff" href="https://youtu.be/${esc(id)}" target="_blank" rel="noopener">Watch</a>
     <button class="btn btn-primary btn-sm" onclick="socModalClose();socYtReset()">Done</button>`);
  toast('Uploaded to YouTube', 'success');
}
// Details are kept as a Social Media post (channel YouTube), so they appear under Posts and can be finished later
async function socYtSaveDraft(quiet, status) {
  const f = socYt.f;
  const row = { title: f.title, base_text: socYtDescription(f, false), link: f.videoId ? 'https://youtu.be/' + f.videoId : '', hashtags: f.hashtags, media_url: '', media_type: 'video',
    channels: { youtube: true }, texts: { youtube_meta: Object.assign({}, f, { post: undefined }) }, status: status || 'draft', updated_at: new Date().toISOString() };
  try {
    if (f.post) await sbFetch('social_posts?id=eq.' + f.post, { method: 'PATCH', body: JSON.stringify(row) });
    else { row.created_by = (SESSION && SESSION.email) || ''; const r = await sbFetch('social_posts', { method: 'POST', body: JSON.stringify(row) }); f.post = r && r[0] && r[0].id; }
    if (!quiet) { toast('Details saved as a draft (the video file is not saved)', 'success'); socRenderYt(); }
  } catch (e) { if (!quiet) toast('Could not save: ' + e.message, 'error'); }
}
function socYtOpenDraft(p) {
  const m = (p.texts && p.texts.youtube_meta) || {};
  socYt.f = Object.assign(socYtBlank(), m, { post: p.id }); socYt.view = 'upload'; socYt.edit = null;
  socTab = 'youtube'; loadSocial();
}

/* ── Our videos ── */
async function socYtRenderList(head, more) {
  const b = $('socBody');
  if (!socYt.list || more) {
    if (!more) b.innerHTML = head + '<div class="card card-pad"><div class="loading-row"><span class="spinner"></span> Loading the channel\'s videos…</div></div>';
    try {
      const r = await socYtCall({ action: 'yt_videos', uploads: (socYt.meta && socYt.meta.channel && socYt.meta.channel.uploads) || '', page: more ? socYt.next : '' });
      socYt.list = more ? (socYt.list || []).concat(r.videos) : r.videos; socYt.next = r.next || '';
    } catch (e) { b.innerHTML = head + `<div class="card card-pad" style="color:#c0392b">${esc(e.message)}</div>`; return; }
  }
  const chip = (p) => { const c = { public: ['Public', '#1a7f37'], unlisted: ['Unlisted', '#B45309'], private: ['Private', '#6B7280'] }[p] || [p, '#6B7280']; return `<span style="font-size:10.5px;font-weight:700;color:${c[1]};background:${c[1]}1a;border-radius:20px;padding:2px 8px">${c[0]}</span>`; };
  const dt = (v) => v ? new Date(v).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
  b.innerHTML = head + `<div class="card card-pad"><div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px"><div style="font-weight:800">Our videos</div>
      <button class="btn btn-secondary btn-sm" onclick="socYt.list=null;socRenderYt()">Refresh</button></div>
    ${(socYt.list || []).length ? `<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:14px">${socYt.list.map((v, i) => `<div style="border:1px solid var(--border);border-radius:10px;overflow:hidden;display:flex;flex-direction:column">
        <div style="position:relative">${v.thumb ? `<img src="${esc(v.thumb)}" style="width:100%;aspect-ratio:16/9;object-fit:cover;display:block">` : '<div style="aspect-ratio:16/9;background:#F3F4F6"></div>'}
          ${v.duration ? `<span style="position:absolute;right:6px;bottom:6px;background:#000c;color:#fff;font-size:11px;font-weight:700;border-radius:4px;padding:1px 5px">${esc(v.duration)}</span>` : ''}</div>
        <div style="padding:10px 12px;flex:1;display:flex;flex-direction:column;gap:4px">
          <div style="font-weight:700;font-size:13px;line-height:1.35;max-height:2.7em;overflow:hidden">${esc(v.title)}</div>
          <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;font-size:11.5px;color:var(--muted)">${chip(v.privacy)}${v.publishAt ? '<span>scheduled ' + dt(v.publishAt) + '</span>' : '<span>' + dt(v.publishedAt) + '</span>'}</div>
          <div style="font-size:11.5px;color:var(--muted)">${v.views.toLocaleString('en-IN')} views · ${v.likes.toLocaleString('en-IN')} likes · ${v.comments.toLocaleString('en-IN')} comments</div>
          ${v.uploadStatus && v.uploadStatus !== 'processed' ? `<div style="font-size:11.5px;color:${v.rejection ? '#c0392b' : '#B45309'}">${esc(v.rejection ? 'Rejected: ' + v.rejection : 'YouTube status: ' + v.uploadStatus)}</div>` : ''}
          <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:auto;padding-top:6px">
            <button class="btn btn-primary btn-xs" style="background:#FF0000;border-color:#FF0000" onclick="socYtEdit(${i})">Edit details</button>
            <a class="btn btn-secondary btn-xs" href="https://youtu.be/${esc(v.id)}" target="_blank" rel="noopener">Watch</a>
            <a class="btn btn-secondary btn-xs" href="https://studio.youtube.com/video/${esc(v.id)}/edit" target="_blank" rel="noopener">Studio</a></div></div></div>`).join('')}</div>
      ${socYt.next ? `<div style="text-align:center;margin-top:14px"><button class="btn btn-secondary btn-sm" onclick="socYtMore(this)">Load more</button></div>` : ''}`
    : '<div style="color:var(--muted);font-size:13px">No videos on the channel yet.</div>'}</div>`;
}
async function socYtMore(btn) { btn.disabled = true; btn.textContent = 'Loading…'; await socYtRenderList(socYt.head || '', true); }
function socYtLocal(v) { const d = new Date(v); if (isNaN(d)) return ''; const p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; }
function socYtEdit(i) {
  const v = socYt.list[i]; if (!v) return;
  socYt.edit = { id: v.id, thumb: v.thumb, title: v.title, description: v.description, hashtags: '', tags: (v.tags || []).join(', '), categoryId: v.categoryId || '28',
    privacy: v.privacy || 'private', schedule: !!v.publishAt && v.privacy === 'private', publishAt: v.publishAt ? socYtLocal(v.publishAt) : '',
    madeForKids: v.madeForKids, synthetic: v.synthetic, language: v.language || 'en', recordingDate: v.recordingDate || '', license: v.license, embeddable: v.embeddable, publicStats: v.publicStats,
    playlists: [], capLang: v.language || 'en', capName: '' };
  socYt.thumb = null; socYt.thumbUrl = ''; socYt.cap = null; socYt.view = 'edit'; socRenderYt(); window.scrollTo(0, 0);
}
async function socYtSaveEdit(btn) {
  const f = socYt.edit; const bad = socYtCheck(f, true); if (bad) return toast(bad, 'error');
  const meta = socYtMeta(f, true), vis = meta.publishAt ? 'Scheduled for ' + new Date(meta.publishAt).toLocaleString('en-IN') : { public: 'Public', unlisted: 'Unlisted', private: 'Private' }[meta.privacy] || meta.privacy;
  const extra = [f.playlists.length ? f.playlists.length + ' playlist(s)' : '', socYt.thumb ? 'new thumbnail' : '', socYt.cap ? 'captions' : ''].filter(Boolean).join(' · ');
  if (!(await socAsk('Save these details on YouTube?', `<div style="font-size:13px;line-height:1.6">The video <b>${esc(f.title)}</b> on the channel <b>${esc(socYt.st.channel || '')}</b> will be updated on YouTube with the title, description, tags and settings shown in the form.<br>
      Visibility: <b>${esc(vis)}</b> · Made for kids: ${meta.madeForKids ? 'yes' : 'no'}${extra ? ' · ' + esc(extra) : ''}
      <div style="margin-top:8px;font-size:11.5px;color:var(--muted)">You agree to the ${YT_LEGAL}.</div></div>`, 'Save to YouTube', '#FF0000'))) return;
  btn.disabled = true; btn.textContent = 'Saving…';
  const notes = [];
  try {
    const r = await socYtCall({ action: 'yt_update', meta: socYtMeta(f, true), playlists: f.playlists });
    (r.playlists || []).forEach(p => { if (!p.ok) notes.push('Playlist: ' + p.error); });
    if (socYt.thumb) { try { await socYtBin('yt_thumb', { video: f.id }, {}, socYt.thumb, socYt.thumb.type); } catch (e) { notes.push('Thumbnail: ' + e.message); } }
    if (socYt.cap) { try { await socYtBin('yt_caption', { video: f.id, lang: f.capLang || 'en', name: f.capName || '' }, {}, socYt.cap); } catch (e) { notes.push('Captions: ' + e.message); } }
    const i = (socYt.list || []).findIndex(v => v.id === f.id); if (i >= 0) socYt.list[i] = Object.assign(socYt.list[i], r.video);
    toast(notes.length ? 'Saved, with problems: ' + notes.join(' · ') : 'Saved to YouTube', notes.length ? 'error' : 'success');
    socYt.view = 'videos'; socYt.edit = null; socRenderYt();
  } catch (e) { toast(e.message, 'error'); btn.disabled = false; btn.textContent = 'Save details to YouTube'; }
}

/* ── Connections card ── */
async function socYtConnect(btn) {
  if (btn) btn.disabled = true;
  try {
    const state = Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');
    localStorage.setItem('yt_state', state); localStorage.setItem('yt_return', 'social');
    const r = await anxCall({ action: 'yt_auth_url', state }); location.href = r.url;
  } catch (e) { toast(e.message, 'error'); if (btn) btn.disabled = false; }
}
function socYtSetupHtml() {
  const st = socYt.st || {};
  return `<div class="card card-pad" style="max-width:780px;margin-top:16px" id="socYtSetup">
    <div style="display:flex;align-items:center;gap:10px">${ytBrand(st.channel_id, 22)}<span style="font-size:12px;color:var(--muted)">Upload and edit videos, reply to comments, channel analytics</span></div>
    <div style="margin:8px 0;font-size:13px">${st.connected ? `Connected: <b>${esc(st.channel || '')}</b>. ${st.canPublish ? 'One View can upload and edit videos and reply to comments.' : '<span style="color:#B45309">Only reading is allowed (Analytics). Connect again to upload and edit videos.</span>'}` : (st.error ? esc(st.error) : 'Not connected.')}</div>
    <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn btn-sm" style="background:#FF0000;color:#fff" onclick="socYtConnect(this)">${st.connected ? 'Connect again' : 'Connect YouTube'}</button>
    ${st.connected ? '<button class="btn btn-secondary btn-sm" style="color:#c0392b" onclick="socYtDisconnect(this)">Disconnect and delete data</button>' : ''}</div>
    <div style="font-size:11.5px;color:var(--muted);margin-top:6px">One View uses YouTube API Services. By connecting, you agree to the ${YT_LEGAL}; see the ${YT_PRIVACY_LINKS}.
      You can also remove One View's access at any time in <a href="https://security.google.com/settings/security/permissions" target="_blank" rel="noopener">Google's security settings</a>; One View notices at its daily check and deletes the stored YouTube data.</div>
    <div style="font-size:11.5px;color:var(--muted);margin-top:6px">Sign in with the Google account that manages the QNu Labs channel and pick the channel. Google may say the app is not verified yet: choose Advanced → Go to One View. The same sign-in is used by Analytics → YouTube.</div>
    <div style="font-weight:700;font-size:13px;margin-top:14px">YouTube API audit</div>
    <div style="font-size:12.5px;margin:4px 0;line-height:1.5">Google locks videos uploaded through apps it has not audited to private. The audit is free: fill in the form at <a href="https://support.google.com/youtube/contact/yt_api_form" target="_blank" rel="noopener" style="color:#FF0000">support.google.com/youtube/contact/yt_api_form</a> for the Google Cloud project that holds the One View sign-in. Tick this once Google confirms:</div>
    <label style="display:flex;gap:8px;align-items:center;font-size:13px;cursor:pointer"><input type="checkbox" ${st.audited ? 'checked' : ''} onchange="socSaveSetting('yt_audited', this.checked ? 'yes' : '');socYt.st=null"> Google has approved One View for public uploads</label>
    <label class="field-label" style="margin-top:14px">Standard footer for video descriptions</label>
    <textarea id="socYtFoot" class="field-input" rows="6" placeholder="e.g.&#10;About QNu Labs: …&#10;Website: https://www.qnulabs.com&#10;LinkedIn: …&#10;Contact: …">${esc(st.footer || socSettings.yt_footer || '')}</textarea>
    <button class="btn btn-secondary btn-sm" style="margin-top:8px" onclick="socSaveSetting('yt_footer', $('socYtFoot').value);if(socYt.st)socYt.st.footer=$('socYtFoot').value">Save footer</button></div>`;
}
async function socYtDisconnect(btn) {
  if (!(await socAsk('Disconnect YouTube?', `<div style="font-size:13px;line-height:1.6">One View will:<ul style="margin:6px 0 0 18px;padding:0">
      <li>ask Google to cancel One View's access to the channel now</li>
      <li>delete the stored sign-in, the saved YouTube figures and history, the top-videos list, the comment status records and the YouTube activity log</li></ul>
      <div style="margin-top:8px">Uploading, editing, comments and YouTube analytics stop until someone connects again. Video drafts written in One View are kept.</div></div>`, 'Disconnect and delete', '#c0392b'))) return;
  if (btn) btn.disabled = true;
  try {
    const r = await anxCall({ action: 'yt_disconnect' });
    toast(r.revoked ? 'YouTube disconnected and its stored data deleted' : 'Stored YouTube data deleted. Google did not confirm the access was cancelled: remove One View at myaccount.google.com/permissions', r.revoked ? 'success' : 'error');
    socYt.st = null; socYt.meta = null; socYt.list = null;
    await socYtSetupLoad();
  } catch (e) { toast(e.message, 'error'); if (btn) btn.disabled = false; }
}
async function socYtSetupLoad() {
  if (!socYt.st) { try { socYt.st = await socYtCall({ action: 'yt_status' }); } catch (e) { socYt.st = { connected: false, error: e.message }; } }
  const el = $('socYtSetup'); if (el) el.outerHTML = socYtSetupHtml();
}
