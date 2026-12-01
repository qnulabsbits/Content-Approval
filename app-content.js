const CONTENT_TABLE = 'content_approvals';
const MAIN_SLUG = { Blog:'blog-content', Whitepaper:'whitepaper-content', Newsletter:'pr-description', Other:'casestudy-content' };
const IMAGE_SLUG = { Blog:'blog-Image', Whitepaper:'whitepaper-image', Newsletter:'pr-bg-img', Other:'whitepaper-image' };
const SECTION_NAMES = { Blog:'Blogs', Whitepaper:'Whitepapers', Newsletter:'Newsroom', Other:'Case Studies' };
const BELL_SVG = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>';
const CONTENT_REMIND = { 'with-seo':{to:'seo',label:'SEO team'}, 'with-cmo':{to:'cmo',label:'CMO'}, 'with-designer':{to:'designer',label:'Designer'}, 'ready':{to:'designer',label:'Designer'} };

const COLLECTION_FIELDS = {
  Blog:[
    {label:'Title (Name)',slug:'name',type:'text',required:true},
    {label:'Meta Title',slug:'meta-title',type:'text'},
    {label:'Meta Description',slug:'meta-description',type:'textarea'},
    {label:'Author Name',slug:'author-name',type:'text'},
    {label:'Blog Content',slug:'blog-content',type:'richtext'},
    {label:'Blog Image',slug:'blog-Image',type:'image'},
    {label:'Date',slug:'date-and-Time',type:'date'},
    {label:'FAQ 1 Question',slug:'faq01',type:'text'},
    {label:'FAQ 1 Answer',slug:'faqdes01',type:'textarea'},
    {label:'FAQ 2 Question',slug:'faq02',type:'text'},
    {label:'FAQ 2 Answer',slug:'faqdes02',type:'textarea'}
  ],
  Whitepaper:[
    {label:'Title (Name)',slug:'name',type:'text',required:true},
    {label:'Meta Title',slug:'meta-title',type:'text'},
    {label:'Meta Description',slug:'meta-description',type:'textarea'},
    {label:'Short Para',slug:'short-para',type:'textarea'},
    {label:'Whitepaper Content',slug:'whitepaper-content',type:'richtext'},
    {label:'Whitepaper Image',slug:'whitepaper-image',type:'image'},
    {label:'FAQ 1 Question',slug:'faq01',type:'text'},
    {label:'FAQ 1 Answer',slug:'faq-descp',type:'textarea'},
    {label:'FAQ 2 Question',slug:'faq02',type:'text'},
    {label:'FAQ 2 Answer',slug:'faq-descp2',type:'textarea'},
    {label:'FAQ 3 Question',slug:'faq03',type:'text'},
    {label:'FAQ 3 Answer',slug:'faq-descp3',type:'textarea'},
    {label:'FAQ 4 Question',slug:'faq04',type:'text'},
    {label:'FAQ 4 Answer',slug:'faq-descp4',type:'textarea'}
  ],
  Newsletter:[
    {label:'Title (Name)',slug:'name',type:'text',required:true},
    {label:'News PR Name',slug:'news-pr-name',type:'text'},
    {label:'PR Description',slug:'pr-description',type:'textarea'},
    {label:'PR Source Link',slug:'pr-source-link',type:'text'},
    {label:'Description (Internal)',slug:'description---internal',type:'textarea'},
    {label:'PR PDF Link',slug:'pr-pdf-link',type:'text'},
    {label:'PR Published Date',slug:'pr-published-date',type:'date'},
    {label:'PR Background Image',slug:'pr-bg-img',type:'image'},
    {label:'FAQ 1 Question',slug:'faq1',type:'text'},
    {label:'FAQ 1 Answer',slug:'faq-descp',type:'textarea'},
    {label:'FAQ 2 Question',slug:'faq2',type:'text'},
    {label:'FAQ 2 Answer',slug:'faq-descp2',type:'textarea'}
  ],
  Other:[
    {label:'Title (Name)',slug:'name',type:'text',required:true},
    {label:'Meta Title',slug:'meta-title',type:'text'},
    {label:'Meta Description',slug:'meta-description',type:'textarea'},
    {label:'Small Info',slug:'small-info',type:'text'},
    {label:'Case Study Content',slug:'casestudy-content',type:'richtext'},
    {label:'Case Study Image',slug:'whitepaper-image',type:'image'},
    {label:'About the Client',slug:'about-the-client',type:'textarea'},
    {label:'Testimonial',slug:'testimonial',type:'text'},
    {label:'Testimonial Name',slug:'testimonial-name',type:'text'},
    {label:'FAQ 1 Question',slug:'faq01',type:'text'},
    {label:'FAQ 1 Answer',slug:'faq-t01',type:'textarea'},
    {label:'FAQ 2 Question',slug:'faq02',type:'text'},
    {label:'FAQ 2 Answer',slug:'faq-t02',type:'textarea'}
  ]
};

const CONTENT_ROLE_CFG = {
  writer: {label:'Writer',field:'writer_approved',toggleCls:'',approveCls:'accent',approveLabel:'Approve for SEO Review',approveSub:'SEO team will be notified.',readOnly:false,canOpen:()=>true,fieldsTitle:'All Webflow Fields'},
  seo: {label:'SEO',field:'seo_approved',toggleCls:'seo',approveCls:'yellow',approveLabel:'Approve for CMO Review',approveSub:'Save edits first, then approve.',readOnly:false,canOpen:r=>!!r.writer_approved,fieldsTitle:'All Webflow Fields - Edit'},
  cmo: {label:'CMO',field:'cmo_approved',toggleCls:'cmo',approveCls:'purple',approveLabel:'Approve for Designer',approveSub:'Designer will post to Webflow.',readOnly:false,canOpen:r=>!!r.seo_approved,fieldsTitle:'All Webflow Fields - SEO Version'},
  designer: {label:'Designer',field:'designer_approved',toggleCls:'designer',approveCls:'blue',approveLabel:'Designer Approval',approveSub:'Edit fields, approve, then post to Webflow.',readOnly:false,canOpen:r=>!!r.cmo_approved||!!r.posted_to_webflow||!!r.webflow_item_id,fieldsTitle:'All Webflow Fields (Designer Edit)'}
};

// Content state
let contentRows=[], contentFilter='all', contentActive=null, contentPendingImages={}, contentPublishMode='draft';
let contentFetchSeq=0, contentPolling=null;

// ── Review/Comment state ──
let reviewComments = [];      // loaded comments for current content
let reviewMode = false;       // SEO review mode active

function contentGetStatus(row) {
  if (row.posted_to_webflow && row.webflow_status === 'live') return 'posted';
  if (row.posted_to_webflow) return 'posted'; // draft in webflow
  if (row.webflow_item_id && !row.posted_to_webflow) return 'unpublished'; // was live, now unpublished
  if (row.designer_approved) return 'ready';
  if (row.cmo_approved) return 'with-designer';
  if (row.seo_approved) return 'with-cmo';
  if (row.needs_revision) return 'needs-revision';
  if (row.writer_approved) return 'with-seo';
  if (row.content && String(row.content).trim()) return 'submitted';
  return 'draft';
}

function contentBadge(s) {
  const styles={
    draft:         'background:#F3F4F6;color:#6B7280;border-color:#D1D5DB',
    submitted:     'background:#EFF6FF;color:#3B82F6;border-color:#BFDBFE',
    'needs-revision':'background:#FEF3C7;color:#D97706;border-color:#FCD34D',
    'with-seo':    'background:#FFFBEB;color:#D97706;border-color:#FDE68A',
    'with-cmo':    'background:#F5F3FF;color:#7C3AED;border-color:#DDD6FE',
    'with-designer':'background:#EFF6FF;color:#2563EB;border-color:#BFDBFE',
    ready:         'background:#D1FAE5;color:#059669;border-color:#6EE7B7',
    posted:        'background:#D1FAE5;color:#059669;border-color:#6EE7B7',
    unpublished:   'background:#F3F4F6;color:#6B7280;border-color:#D1D5DB'
  };
  const labels={
    draft:'Draft', submitted:'Submitted',
    'needs-revision':'Needs Revision',
    'with-seo':'With SEO', 'with-cmo':'With CMO',
    'with-designer':'With Designer', ready:'Ready to Post',
    posted:'Posted', unpublished:'Unpublished'
  };
  const st = styles[s] || styles.draft;
  return `<span style="display:inline-flex;align-items:center;gap:5px;font-size:11px;font-weight:700;padding:3px 10px;border-radius:20px;border:1px solid;${st}"><span style="width:6px;height:6px;border-radius:50%;background:currentColor;display:inline-block"></span>${labels[s]||'Draft'}</span>`;
}

function contentTypePill(row) {
  const label = row.content_type==='Other'?(row.content_type_other||'Case Study'):(row.content_type||'');
  if (!label) return '<span class="td-muted">-</span>';
  const cls={Blog:'blog',Whitepaper:'whitepaper',Newsletter:'newsletter',Other:'other'}[row.content_type]||'other';
  return `<span class="type-pill ${cls}">${esc(label)}</span>`;
}

function contentGetFields(row) {
  const ct = row.content_type||'Blog';
  const ef = safeJSON(row.extra_fields,'{}');
  ef.name = row.title||'';
  ef[MAIN_SLUG[ct]||'blog-content'] = row.content||'';
  if (row.image_url && !ef[IMAGE_SLUG[ct]]) ef[IMAGE_SLUG[ct]] = row.image_url;
  return ef;
}

function contentBuildForm(ct, data, readOnly, prefix) {
  const fields = COLLECTION_FIELDS[ct]||COLLECTION_FIELDS.Blog;
  let html='', inFaq=false;
  fields.forEach(f => {
    const isFaq = f.slug.indexOf('faq')===0;
    if (isFaq&&!inFaq) { html+='<div class="field-group full" style="margin-top:8px"><div style="font-size:12px;font-weight:700;padding:8px 0 6px;border-bottom:1px solid var(--border);margin-bottom:10px;">FAQ Section</div></div>'; inFaq=true; }
    const val = data[f.slug]==null?'':String(data[f.slug]);
    const req = f.required?'<span class="req">*</span>':'';
    const ro = readOnly?' readonly disabled':'';
    const ss = safeId(f.slug);
    if (f.type==='richtext') {
      const tb = readOnly?'':'<div class="richtext-toolbar">'+['bold|<b>B</b>','italic|<i>I</i>','underline|<u>U</u>','formatBlock|H2|h2','insertUnorderedList|List','removeFormat|Clear'].map(s=>{const p=s.split('|');return `<button type="button" class="rt-btn" data-target="${prefix}rtf_${ss}" data-cmd="${p[0]}"${p[2]?' data-val="'+p[2]+'"':''}>${p[1]}</button>`;}).join('')+'</div>';
      html+=`<div class="field-group full"><div class="field-label">${esc(f.label)}${req}</div><div class="richtext-wrap">${tb}<div class="richtext-editor" id="${prefix}rtf_${ss}"${readOnly?'':' contenteditable="true"'}>${val}</div></div></div>`;
    } else if (f.type==='textarea') {
      html+=`<div class="field-group full"><div class="field-label">${esc(f.label)}${req}</div><textarea class="field-textarea" id="${prefix}ff_${ss}"${ro}>${esc(val)}</textarea></div>`;
    } else if (f.type==='image') {
      html+=`<div class="field-group full"><div class="field-label">${esc(f.label)}</div><div id="${prefix}slot_${ss}">${val?`<img style="max-height:140px;border-radius:8px;object-fit:cover;max-width:100%;margin-bottom:8px" src="${esc(val)}" alt=""/>`:''}</div>${readOnly?'':
        `<div class="upload-area" style="border:2px dashed var(--border);border-radius:8px;padding:12px;text-align:center;cursor:pointer;" data-pick="${prefix}img_${ss}"><input type="file" id="${prefix}img_${ss}" accept="image/*" data-imgslug="${esc(f.slug)}" data-prefix="${prefix}" style="display:none"/><span style="font-size:12px;color:var(--muted)">Click to <span style="color:var(--accent);font-weight:600">upload image</span></span></div>`
      }</div>`;
    } else if (f.type==='date') {
      html+=`<div class="field-group"><div class="field-label">${esc(f.label)}${req}</div><input type="date" class="field-date" id="${prefix}ff_${ss}" value="${esc(dateInput(val))}"${ro}/></div>`;
    } else {
      const wide = f.slug==='name'||f.slug.includes('title')||f.slug.includes('description');
      html+=`<div class="field-group${wide?' full':''}"><div class="field-label">${esc(f.label)}${req}</div><input type="text" class="field-input" id="${prefix}ff_${ss}" value="${esc(val)}"${ro}/></div>`;
    }
  });
  return html;
}

function stripReviewSpans(html) {
  // Remove all review-anchor highlight spans before saving/posting to Webflow
  return (html||'').replace(/<span class="review-anchor"[^>]*>(.*?)<\/span>/gi, '$1');
}

function contentCollect(ct, prefix) {
  const fields = COLLECTION_FIELDS[ct]||COLLECTION_FIELDS.Blog, data={};
  fields.forEach(f => {
    if (f.type==='image') return;
    const ss=safeId(f.slug);
    if (f.type==='richtext'){const el=$(prefix+'rtf_'+ss);if(el)data[f.slug]=stripReviewSpans(el.innerHTML);}
    else{const el=$(prefix+'ff_'+ss);if(el)data[f.slug]=el.value||'';}
  });
  return data;
}

async function loadContent() {
  // Show Email Settings button for admin and designer
  const emailBtn = $('contentEmailSettingsBtn');
  if (emailBtn) {
    const r2 = SESSION?.role;
    emailBtn.style.display = (r2==='admin'||r2==='designer') ? 'block' : 'none';
  }
  const writerForm=$('contentWriterForm');
  if(writerForm){
    const r=SESSION?.role;
    if(r==='writer'||r==='admin'){
      writerForm.style.display='block';
      const wi=$('contentNewWriter');
      if(wi&&!wi.value&&SESSION) wi.value=SESSION.full_name||'';
    } else { writerForm.style.display='none'; }
  }
  const c = $('contentTable');
  if (c) c.innerHTML='<div class="loading-row"><span class="spinner"></span> Loading...</div>';
  const seq=++contentFetchSeq;
  try {
    contentRows = await sbFetch(CONTENT_TABLE+'?order=created_at.asc&select=*')||[];
    if (seq!==contentFetchSeq) return;
    contentUpdateStats();
    contentRenderTable();
    const lu=$('contentLastUpdated');
    if (lu) lu.textContent='Updated '+new Date().toLocaleTimeString();
    if(SESSION?.role==='admin'){const b=$('contentBulkBar');if(b)b.style.display='flex';}
    if (!contentPolling) contentPolling=setInterval(()=>loadContent(),20000);
  } catch(e) {
    if (c) c.innerHTML=`<div class="empty-state"><div class="empty-title">Could not load</div><div class="empty-sub">${esc(e.message)}</div></div>`;
  }
}

function contentUpdateStats() {
  const r=contentRows;
  const s=(id,v)=>{const el=$(id);if(el)el.textContent=v;};
  s('cs0',r.length);
  s('cs1',r.filter(x=>x.writer_approved&&!x.seo_approved&&!x.needs_revision).length);
  s('cs2',r.filter(x=>x.seo_approved&&!x.cmo_approved).length);
  s('cs3',r.filter(x=>x.cmo_approved&&!x.posted_to_webflow).length);
  s('cs4',r.filter(x=>x.posted_to_webflow).length);
}

function contentRenderTable() {
  const c=$('contentTable'); if(!c) return;
  const role=SESSION?.role;
  const cfg=CONTENT_ROLE_CFG[role];
  const filterMap={
    pending:r=>!r.writer_approved&&!r.needs_revision,
    review:r=>r.writer_approved&&!r.posted_to_webflow,
    needs:r=>(role==='seo'?r.writer_approved&&!r.seo_approved:role==='cmo'?r.seo_approved&&!r.cmo_approved:r.cmo_approved&&!r.posted_to_webflow),
    posted:r=>!!r.posted_to_webflow,ready:r=>r.cmo_approved&&!r.posted_to_webflow
  };
  const rows=contentFilter==='all'?contentRows:contentRows.filter(filterMap[contentFilter]||Boolean);
  if (!rows.length){c.innerHTML='<div class="empty-state"><div class="empty-icon">📄</div><div class="empty-title">Nothing here yet</div><div class="empty-sub">No content matches this filter.</div></div>';return;}
  const status=r=>contentGetStatus(r);
  const infoForRemind=s=>CONTENT_REMIND[s];
  const isAdminView=SESSION?.role==='admin';
  let h='<table><thead><tr>'+(isAdminView?'<th></th>':'');
  const cols=['#','Title','Type','Writer','Date','Approve','Download','Status'];
  if (role==='cmo') cols.splice(4,0,'SEO');
  if (role==='designer') { cols.splice(3,1,'Section'); cols.splice(4,0,'Webflow'); }
  h+=cols.map(x=>`<th>${x}</th>`).join('')+'</tr></thead><tbody>';
  rows.forEach((row,i)=>{
    const can=cfg?cfg.canOpen(row):true;
    const s=status(row);
    const info=infoForRemind(s);
    const bell=info?`<button class="bell-btn" data-act="bell" data-id="${row.id}" title="Remind ${esc(info.label)}">${BELL_SVG}</button>`:'';
    const dl=`<button class="btn btn-secondary btn-xs" data-act="cdl" data-id="${row.id}">Word</button>`;
    // Show revision badge if needs revision
    const revBadge = row.needs_revision ? ' <span style="font-size:10px;background:#FEF3C7;color:#92400E;border:1px solid #FCD34D;border-radius:10px;padding:1px 7px;font-weight:700">Revision</span>' : '';
    let cells=`<td class="td-num">${i+1}</td><td style="font-weight:600">${esc(row.title||'-')}${revBadge}</td><td>${contentTypePill(row)}</td>`;
    if (role!=='designer') cells+=`<td class="td-muted">${esc(row.writer_name||'-')}</td>`;
    else cells+=`<td style="font-size:12px;font-weight:600;color:var(--blue)">${esc(SECTION_NAMES[row.content_type]||'Case Studies')}</td>`;
    cells+=`<td class="td-muted">${formatDate(row.created_at)}</td>`;
    if (role==='cmo') cells+=`<td>${row.seo_approved?'<span style="color:var(--green);font-size:12px;font-weight:600">Done</span>':'<span class="td-muted">Pending</span>'}</td>`;
    if (!cfg) { cells+=`<td>-</td>`; }
    else if (can) {
      cells+=`<td data-noopen="1"><div class="toggle-wrap"><label class="toggle ${cfg.toggleCls}" id="ctog_${row.id}"><input type="checkbox" data-ctoggle="${role}" data-id="${row.id}"${row[cfg.field]?' checked':''}/><span class="toggle-slider"></span></label><span class="toggle-label">${row[cfg.field]?'Approved':'Pending'}</span></div></td>`;
    } else {
      cells+=`<td data-noopen="1"><span class="td-muted" style="font-size:11px">Awaiting prev.</span></td>`;
    }
    cells+=`<td data-noopen="1">${dl}</td>`;
    if (role==='designer') {
      let wfLabel = '';
      if (row.posted_to_webflow && row.webflow_status==='live') wfLabel = '<span style="color:var(--green);font-size:12px;font-weight:600">● Live</span>';
      else if (row.posted_to_webflow) wfLabel = '<span style="color:var(--yellow);font-size:12px;font-weight:600">● Draft</span>';
      else if (row.webflow_item_id) wfLabel = '<span style="color:var(--muted);font-size:12px;font-weight:600">↓ Unpublished</span>';
      else wfLabel = '<span class="td-muted">Not posted</span>';
      cells += `<td>${wfLabel}</td>`;
    }
    cells+=`<td><div style="display:flex;align-items:center;gap:6px">${contentBadge(s)}${bell}</div></td>`;
    const chkCell=isAdminView?`<td data-noopen="1"><input type="checkbox" class="contentChk" value="${row.id}"/></td>`:'';
    h+=`<tr${can?` data-copen="${row.id}"`:' class="disabled-row"'}>${chkCell}${cells}</tr>`;
  });
  h+='</tbody></table>';
  c.innerHTML=h;
}

// Content table clicks
document.addEventListener('click', e => {
  if (!$('pg-content')?.classList.contains('active')) return;
  const act=e.target.closest('[data-act]');
  if (act) {
    e.stopPropagation();
    const a=act.getAttribute('data-act'), id=act.getAttribute('data-id');
    if (a==='cdl') contentDownloadRow(id);
    else if (a==='bell') contentSendReminder(id);
    return;
  }
  if (e.target.closest('[data-noopen]')) return;
  const tr=e.target.closest('tr[data-copen]');
  if (tr) contentOpenModal(tr.getAttribute('data-copen'));
});
document.addEventListener('change', e => {
  const inp=e.target.closest('input[data-ctoggle]');
  if (inp) contentHandleToggle(inp);
  const imgInp=e.target.closest('input[data-imgslug]');
  if (imgInp) contentHandleImage(imgInp);
});
document.addEventListener('click', e => {
  const pick=e.target.closest('[data-pick]');
  if (pick&&!e.target.closest('input')) { const inp=$(pick.getAttribute('data-pick'));if(inp)inp.click(); }
  const rtBtn=e.target.closest('.rt-btn');
  if (rtBtn) { const ed=$(rtBtn.getAttribute('data-target'));if(ed){ed.focus();document.execCommand(rtBtn.getAttribute('data-cmd'),false,rtBtn.getAttribute('data-val')||null);} }
});
document.addEventListener('mousedown', e => { if(e.target.closest('.rt-btn')) e.preventDefault(); });

async function contentHandleToggle(input) {
  const id=input.getAttribute('data-id'), role=input.getAttribute('data-ctoggle');
  const cfg=CONTENT_ROLE_CFG[role]; if(!cfg) return;
  const row=contentRows.find(r=>String(r.id)===id), lbl=$('ctog_'+id);
  if (!row) return;
  if (lbl) lbl.classList.add('saving');
  try {
    const data={}; data[cfg.field]=input.checked;
    if (role==='writer'&&input.checked&&row.content) data.original_content=row.content;
    await dbUpdate(CONTENT_TABLE, id, data);
    toast(input.checked?'Approved.':'Approval removed.');
    logActivity(input.checked?'approved':'unapproved', cfg.label+' approval', row.id, row.title);
    await loadContent();
  } catch(e) { input.checked=!input.checked; toast('Could not save: '+e.message,'error'); }
  finally { if(lbl) lbl.classList.remove('saving'); }
}

async function contentHandleImage(input) {
  const file=input.files[0]; if(!file) return;
  const slug=input.getAttribute('data-imgslug'), prefix=input.getAttribute('data-prefix');
  try {
    toast('Uploading image...');
    const url=await uploadImage(file);
    const slot=$(prefix+'slot_'+safeId(slug));
    if (slot) slot.innerHTML=`<img style="max-height:140px;border-radius:8px;object-fit:cover;max-width:100%;margin-bottom:8px" src="${esc(url)}" alt=""/>`;
    if (prefix==='cm_'&&contentActive) {
      const ef=safeJSON(contentActive.extra_fields,'{}'); ef[slug]=url;
      await dbUpdate(CONTENT_TABLE, contentActive.id, {extra_fields:JSON.stringify(ef),image_url:url});
      contentActive.extra_fields=JSON.stringify(ef); contentActive.image_url=url;
    } else { contentPendingImages[slug]=url; }
    toast('Image uploaded.');
  } catch(e) { toast('Image upload failed: '+e.message,'error'); }
  input.value='';
}

async function contentSendReminder(id) {
  const row=contentRows.find(r=>String(r.id)===id); if(!row) return;
  const info=CONTENT_REMIND[contentGetStatus(row)];
  if(!info){toast('Nothing to remind for this item.','error');return;}
  logActivity('reminder','Reminder sent to '+info.label, row.id, row.title);
  try { await fetch(REMINDER_EDGE,{method:'POST',headers:{apikey:SUPA_KEY,Authorization:'Bearer '+(await getToken()),'Content-Type':'application/json'},body:JSON.stringify({type:'reminder',stage:info.to,row_id:row.id,row_title:row.title,sent_by:SESSION.email})}); toast('Reminder sent to '+info.label+'.'); }
  catch(_) { toast('Reminder logged.'); }
}

function contentDownloadRow(id) {
  const row=contentRows.find(r=>String(r.id)===id); if(!row) return;
  const ef=contentGetFields(row), fields=COLLECTION_FIELDS[row.content_type||'Blog']||[];
  let body=`<h1>${esc(row.title||'Untitled')}</h1><p style="color:#666">Type: ${esc(row.content_type||'-')} | Writer: ${esc(row.writer_name||'-')} | Date: ${formatDate(row.created_at)}</p><hr>`;
  fields.forEach(f=>{ if(f.type==='image') return; const v=String(ef[f.slug]||'').trim(); if(v) body+=`<label>${esc(f.label.toUpperCase())}:</label><p>${esc(v)}</p>`; });
  saveBlob(toWord(row.title,body),'application/msword',slugify(row.title)+'.doc');
  toast('Word file downloaded.');
}

// ═══════════════════════════════════════════════════════════════════
// REVIEW & COMMENT SYSTEM
// ═══════════════════════════════════════════════════════════════════

async function reviewLoadComments(contentId) {
  try {
    reviewComments = await sbFetch('content_comments?content_id=eq.'+contentId+'&order=created_at.asc&select=*') || [];
  } catch(e) { reviewComments = []; }
}

function reviewRenderPanel() {
  const panel = $('reviewCommentPanel');
  if (!panel) return;
  if (!reviewComments.length) {
    panel.innerHTML = '<div style="padding:20px;text-align:center;font-size:12px;color:var(--muted)">No comments yet.</div>';
    return;
  }
  const role = SESSION?.role;
  const isWriter = role === 'writer' || role === 'admin';
  panel.innerHTML = reviewComments.map(c => {
    const isOpen = c.status === 'open';
    const bgColor = isOpen ? '#FEF9C3' : '#D1FAE5';
    const borderColor = isOpen ? '#FCD34D' : '#6EE7B7';
    const statusDot = isOpen
      ? '<span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:#F59E0B;margin-right:5px"></span>'
      : '<span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:#10B981;margin-right:5px"></span>';
    return `<div id="comment_card_${c.id}" style="background:${bgColor};border:1.5px solid ${borderColor};border-radius:10px;padding:12px 14px;margin-bottom:10px;transition:all 0.2s">
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px">
        <div style="font-size:11px;font-weight:700;color:#374151">${statusDot}${esc(c.created_by_name||'SEO')} · ${formatDate(c.created_at)}</div>
        ${isOpen&&isWriter?`<button onclick="reviewScrollToAnchor('${esc(c.id)}')" style="background:none;border:none;cursor:pointer;font-size:11px;color:var(--accent);font-weight:600">Go to text ↗</button>`:''}
      </div>
      ${c.text_anchor?`<div style="font-size:11px;color:#6B7280;font-style:italic;background:rgba(0,0,0,0.05);border-radius:5px;padding:4px 8px;margin-bottom:6px">"${esc(c.text_anchor.slice(0,80))}${c.text_anchor.length>80?'…':''}"</div>`:''}
      <div style="font-size:13px;color:#1F2937;line-height:1.5">${esc(c.comment_text)}</div>
      ${c.reply_text?`<div style="margin-top:8px;padding:8px 10px;background:rgba(255,255,255,0.7);border-radius:7px;border-left:3px solid #10B981">
        <div style="font-size:10px;font-weight:700;color:#065F46;margin-bottom:3px">↩ ${esc(c.reply_by||'Writer')} replied:</div>
        <div style="font-size:12px;color:#374151">${esc(c.reply_text)}</div>
      </div>`:''}
      ${isOpen&&isWriter&&!c.reply_text?`<div style="margin-top:8px">
        <textarea id="reply_input_${c.id}" placeholder="Type your correction or reply..." style="width:100%;font-size:12px;border:1px solid #D1D5DB;border-radius:6px;padding:6px 8px;resize:none;font-family:Inter,sans-serif;min-height:60px;box-sizing:border-box"></textarea>
        <div style="display:flex;gap:6px;margin-top:6px">
          <button onclick="reviewReplyComment(${c.id})" class="btn btn-primary btn-xs">Send Reply & Mark Done</button>
          <button onclick="reviewResolveComment(${c.id})" class="btn btn-secondary btn-xs">Mark Resolved</button>
        </div>
      </div>`:''}
      ${isOpen&&(role==='seo'||role==='admin')?`<div style="margin-top:8px">
        <button onclick="reviewDeleteComment(${c.id})" class="btn btn-secondary btn-xs" style="color:var(--accent)">Remove Comment</button>
      </div>`:''}
    </div>`;
  }).join('');
}

function reviewApplyHighlights() {
  // Only show highlights to writer and SEO — designer/CMO see clean content
  const role = SESSION?.role;
  const showHighlights = (role === 'writer' || role === 'seo' || role === 'admin');
  // Always strip first (cleans any leftover spans for designer/CMO)
  document.querySelectorAll('.richtext-editor').forEach(editor => {
    let html = editor.innerHTML;
    html = html.replace(/<span class="review-anchor[^"]*"[^>]*>(.*?)<\/span>/gi, '$1');
    editor.innerHTML = html;
  });
  if (!showHighlights || !reviewComments.length) return;
  // Apply highlights for writer and SEO only
  document.querySelectorAll('.richtext-editor').forEach(editor => {
    reviewComments.forEach(c => {
      if (!c.text_anchor) return;
      const color = c.status === 'open' ? '#FEF3C7' : '#D1FAE5';
      const border = c.status === 'open' ? '#F59E0B' : '#10B981';
      const escaped = c.text_anchor.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      try {
        editor.innerHTML = editor.innerHTML.replace(
          new RegExp(escaped, 'g'),
          `<span class="review-anchor" data-comment-id="${c.id}" style="background:${color};border-bottom:2px solid ${border};border-radius:2px;cursor:pointer" title="${esc(c.comment_text)}">${c.text_anchor}</span>`
        );
      } catch(_) {}
    });
  });
  // Click on highlight → scroll to comment card
  document.querySelectorAll('.review-anchor').forEach(span => {
    span.addEventListener('click', function() {
      reviewScrollToComment(this.getAttribute('data-comment-id'));
    });
  });
}

function reviewScrollToComment(commentId) {
  const card = document.getElementById('comment_card_'+commentId);
  if (card) { card.scrollIntoView({behavior:'smooth',block:'center'}); card.style.boxShadow='0 0 0 3px var(--accent)'; setTimeout(()=>card.style.boxShadow='',2000); }
}

function reviewScrollToAnchor(commentId) {
  const span = document.querySelector(`.review-anchor[data-comment-id="${commentId}"]`);
  if (span) { span.scrollIntoView({behavior:'smooth',block:'center'}); }
}

// SEO: add a comment by selecting text
function reviewEnableSelectionMode() {
  reviewMode = true;
  document.querySelectorAll('.richtext-editor').forEach(ed => {
    ed.style.cursor = 'text';
    ed.setAttribute('data-review-mode', '1');
  });
  toast('Select any text in the content to add a comment.');
}

function reviewDisableSelectionMode() {
  reviewMode = false;
  document.querySelectorAll('.richtext-editor').forEach(ed => {
    ed.removeAttribute('data-review-mode');
    ed.style.cursor = '';
  });
  const addBox = $('reviewAddBox');
  if (addBox) addBox.style.display = 'none';
}

// When SEO selects text in review mode
document.addEventListener('mouseup', function(e) {
  const editor = e.target.closest('[data-review-mode]');
  if (!editor) return;
  const sel = window.getSelection();
  const selectedText = sel ? sel.toString().trim() : '';
  if (!selectedText || selectedText.length < 2) return;
  const addBox = $('reviewAddBox');
  if (!addBox) return;
  addBox.setAttribute('data-anchor', selectedText);
  addBox.style.display = 'block';
  $('reviewNewCommentText').value = '';
  $('reviewNewCommentText').focus();
});

async function reviewSaveNewComment() {
  if (!contentActive) return;
  const addBox = $('reviewAddBox');
  const anchor = addBox ? addBox.getAttribute('data-anchor') : '';
  const text = ($('reviewNewCommentText')?.value || '').trim();
  if (!text) { toast('Please enter a comment.', 'error'); return; }
  const btn = $('reviewSaveCommentBtn');
  if (btn) { btn.disabled = true; btn.textContent = 'Saving...'; }
  try {
    await dbInsert('content_comments', {
      content_id: contentActive.id,
      created_by: SESSION.user_id,
      created_by_name: SESSION.full_name || SESSION.email,
      role: SESSION.role,
      text_anchor: anchor || '',
      comment_text: text,
      status: 'open'
    });
    if (addBox) addBox.style.display = 'none';
    toast('Comment added.');
    await reviewLoadComments(contentActive.id);
    reviewRenderPanel();
    reviewApplyHighlights();
    // Update open count badge
    reviewUpdateBadge();
  } catch(e) { toast('Could not save comment: '+e.message, 'error'); }
  finally { if(btn) { btn.disabled=false; btn.textContent='Add Comment'; } }
}

async function reviewReplyComment(commentId) {
  const replyText = ($('reply_input_'+commentId)?.value || '').trim();
  if (!replyText) { toast('Please type a reply.', 'error'); return; }
  try {
    await sbFetch('content_comments?id=eq.'+commentId, {method:'PATCH', body:JSON.stringify({
      reply_text: replyText,
      reply_by: SESSION.full_name || SESSION.email,
      reply_at: new Date().toISOString(),
      status: 'resolved'
    })});
    toast('Reply sent.');
    await reviewLoadComments(contentActive.id);
    reviewRenderPanel();
    reviewApplyHighlights();
    reviewUpdateBadge();
    // Check if all resolved → show re-submit button
    reviewCheckAllResolved();
  } catch(e) { toast('Error: '+e.message, 'error'); }
}

async function reviewResolveComment(commentId) {
  try {
    await sbFetch('content_comments?id=eq.'+commentId, {method:'PATCH', body:JSON.stringify({status:'resolved'})});
    toast('Marked resolved.');
    await reviewLoadComments(contentActive.id);
    reviewRenderPanel();
    reviewApplyHighlights();
    reviewUpdateBadge();
    reviewCheckAllResolved();
  } catch(e) { toast('Error: '+e.message, 'error'); }
}


// ── Clean confirm modal (replaces browser confirm()) ──────────────
function cConfirm(msg, okLabel, okColor) {
  return new Promise(function(resolve) {
    var overlay = document.createElement('div');
    overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.55);z-index:999999;display:flex;align-items:center;justify-content:center';
    var box = document.createElement('div');
    box.style.cssText = 'background:var(--surface);border-radius:14px;padding:28px 28px 20px;max-width:400px;width:90%;box-shadow:0 8px 40px rgba(0,0,0,0.25);font-family:Inter,sans-serif';
    box.innerHTML = '<div style="font-size:15px;font-weight:700;color:var(--text);margin-bottom:10px">One View</div>'
      + '<div style="font-size:14px;color:var(--text);line-height:1.6;margin-bottom:22px">' + msg + '</div>'
      + '<div style="display:flex;justify-content:flex-end;gap:10px">'
      + '<button id="cconf_cancel" style="padding:9px 20px;border-radius:8px;border:1.5px solid var(--border);background:var(--surface);cursor:pointer;font-size:13px;font-weight:600;font-family:Inter,sans-serif;color:var(--text)">Cancel</button>'
      + '<button id="cconf_ok" style="padding:9px 20px;border-radius:8px;border:none;background:'+(okColor||'var(--accent)')+';color:#fff;cursor:pointer;font-size:13px;font-weight:700;font-family:Inter,sans-serif">'+(okLabel||'OK')+'</button>'
      + '</div>';
    overlay.appendChild(box);
    document.body.appendChild(overlay);
    function done(val) { document.body.removeChild(overlay); resolve(val); }
    box.querySelector('#cconf_ok').onclick = function() { done(true); };
    box.querySelector('#cconf_cancel').onclick = function() { done(false); };
    overlay.addEventListener('click', function(e) { if(e.target===overlay) done(false); });
  });
}

async function reviewDeleteComment(commentId) {
  if (!(await cConfirm('Remove this comment?', 'Remove', '#DC2626'))) return;
  try {
    await sbFetch('content_comments?id=eq.'+commentId, {method:'DELETE'});
    toast('Comment removed.');
    await reviewLoadComments(contentActive.id);
    reviewRenderPanel();
    reviewApplyHighlights();
    reviewUpdateBadge();
  } catch(e) { toast('Error: '+e.message, 'error'); }
}

function reviewUpdateBadge() {
  const open = reviewComments.filter(c => c.status === 'open').length;
  const badge = $('reviewCommentBadge');
  if (badge) {
    badge.textContent = open > 0 ? open+' open' : '✓ All resolved';
    badge.style.background = open > 0 ? '#FEF3C7' : '#D1FAE5';
    badge.style.color = open > 0 ? '#92400E' : '#065F46';
    badge.style.border = open > 0 ? '1px solid #FCD34D' : '1px solid #6EE7B7';
  }
}

function reviewCheckAllResolved() {
  const openCount = reviewComments.filter(c => c.status === 'open').length;
  const resubBtn = $('reviewResubmitBtn');
  if (resubBtn) {
    if (openCount === 0 && reviewComments.length > 0) {
      resubBtn.style.display = 'inline-flex';
    } else {
      resubBtn.style.display = 'none';
    }
  }
}

// SEO: send content back to writer for revision
async function reviewSendBackToWriter() {
  if (!contentActive) return;
  const openCount = reviewComments.filter(c => c.status === 'open').length;
  if (!openCount) { toast('No open comments to send back. Add at least one comment first.', 'error'); return; }
  if (!(await cConfirm('Send back to writer with <strong>'+openCount+' comment(s)</strong>?<br><span style="font-size:12px;color:var(--muted)">Writer will be notified to make corrections.</span>', 'Send Back', '#DC2626'))) return;
  try {
    await dbUpdate(CONTENT_TABLE, contentActive.id, {
      needs_revision: true,
      writer_approved: false,
      revision_round: (contentActive.revision_round || 0) + 1
    });
    // Notify writer
    const writers = await sbFetch('user_profiles?role=eq.writer&select=id,full_name').catch(()=>null) || [];
    for (const w of writers) {
      await sendNotification(w.id, 'Content Revision Needed',
        'SEO has reviewed "'+contentActive.title+'" and left '+openCount+' comment(s). Please review and correct.',
        'info', 'content', contentActive.id);
    }
    toast('Sent back to writer with '+openCount+' comment(s).');
    logActivity('revision_sent', 'Sent back to writer: '+contentActive.title, contentActive.id, contentActive.title);
    reviewDisableSelectionMode();
    $('contentFS').classList.remove('show');
    document.body.style.overflow = '';
    contentActive = null;
    await loadContent();
  } catch(e) { toast('Error: '+e.message, 'error'); }
}

// Writer: re-submit after addressing all comments
async function reviewResubmitToSEO() {
  if (!contentActive) return;
  const openCount = reviewComments.filter(c => c.status === 'open').length;
  if (openCount > 0) { toast('Please resolve all '+openCount+' open comment(s) first.', 'error'); return; }
  if (!(await cConfirm('Re-submit to SEO?<br><span style="font-size:12px;color:var(--muted)">All comments are marked resolved. SEO will review your corrections.</span>', 'Re-submit', 'var(--green)'))) return;
  const ok = await contentSaveEdits(true);
  if (!ok) return;
  try {
    await dbUpdate(CONTENT_TABLE, contentActive.id, {
      writer_approved: true,
      needs_revision: false
    });
    toast('Re-submitted to SEO with corrections. ✓');
    logActivity('resubmitted', 'Writer resubmitted after revision: '+contentActive.title, contentActive.id, contentActive.title);
    $('contentFS').classList.remove('show');
    document.body.style.overflow = '';
    contentActive = null;
    await loadContent();
  } catch(e) { toast('Error: '+e.message, 'error'); }
}

// ═══════════════════════════════════════════════════════════════════
// FULLSCREEN OVERLAY
// ═══════════════════════════════════════════════════════════════════

async function contentOpenModal(id) {
  const row = contentRows.find(r => String(r.id) === id);
  if (!row) return;
  const role = SESSION?.role, cfg = CONTENT_ROLE_CFG[role];
  const ct = row.content_type || 'Blog';  // needed throughout this function
  contentActive = row;
  reviewMode = false;

  // Load comments
  await reviewLoadComments(row.id);

  $('cfsTitle').textContent = row.title || 'Untitled';
  $('cfsSub').textContent = 'By '+(row.writer_name||'-')+' - '+formatDate(row.created_at);
  $('cfsMeta1').innerHTML = contentTypePill(row);
  $('cfsMeta2').innerHTML = contentBadge(contentGetStatus(row));
  $('cfsFieldsTitle').textContent = cfg ? cfg.fieldsTitle : 'All Fields';
  $('cfsFieldsWrap').innerHTML = contentBuildForm(row.content_type||'Blog', contentGetFields(row), cfg?cfg.readOnly:true, 'cm_');

  // Apply highlights from existing comments
  setTimeout(() => { reviewApplyHighlights(); cfsSyncDateToPanelField(); }, 100);

  // Approve section
  if (cfg) {
    $('cfsApproveSection').style.display = 'block';
    const inner = $('cfsApproveInner');
    inner.className = 'approve-inner '+cfg.approveCls;
    $('cfsApproveLabel').className = 'approve-label '+cfg.approveCls;
    $('cfsApproveLabel').textContent = cfg.approveLabel;
    $('cfsApproveSub').textContent = cfg.approveSub;
    const toggleWrap=$('cfsToggleWrap'); if(toggleWrap) toggleWrap.className='toggle '+cfg.toggleCls;
    // Set checkbox without triggering onchange (prevents premature save on modal open)
    const toggleInput = $('cfsToggleInput');
    if (toggleInput) {
      toggleInput.setAttribute('data-loading', '1');
      toggleInput.checked = !!row[cfg.field];
      setTimeout(() => toggleInput.removeAttribute('data-loading'), 50);
    }
    $('cfsToggleLabel').textContent = row[cfg.field] ? 'Approved' : 'Pending';
  } else { $('cfsApproveSection').style.display = 'none'; }

  // Show/hide revision-specific UI
  const isWriter = role === 'writer' || role === 'admin';
  const isSEO = role === 'seo' || role === 'admin';
  const hasRevision = row.needs_revision;

  // Revision notice for writer
  const revNotice = $('cfsRevisionNotice');
  if (revNotice) {
    if (hasRevision && isWriter) {
      revNotice.style.display = 'block';
      revNotice.innerHTML = `<div style="background:#FEF3C7;border:2px solid #FCD34D;border-radius:10px;padding:14px 16px;margin-bottom:16px">
        <div style="font-size:13px;font-weight:700;color:#92400E;margin-bottom:4px">⚠️ Revision Requested by SEO</div>
        <div style="font-size:12px;color:#78350F">SEO has left ${reviewComments.filter(c=>c.status==='open').length} comment(s) on this content. 
        Review each highlighted section, make corrections, and re-submit when done.</div>
      </div>`;
    } else {
      revNotice.style.display = 'none';
    }
  }

  // SEO review toolbar
  const reviewToolbar = $('cfsReviewToolbar');
  if (reviewToolbar) {
    if (isSEO && row.writer_approved && !row.seo_approved) {
      reviewToolbar.style.display = 'block';
    } else {
      reviewToolbar.style.display = 'none';
    }
  }

  // Comment panel
  const commentPanel = $('cfsCommentSidebar');
  if (commentPanel) {
    const showPanel = reviewComments.length > 0 || (isSEO && row.writer_approved && !row.seo_approved) || hasRevision;
    commentPanel.style.display = showPanel ? 'flex' : 'none';
    if (showPanel) {
      reviewRenderPanel();
      reviewUpdateBadge();
    }
  }

  // Re-submit button (writer)
  const resubBtn = $('reviewResubmitBtn');
  if (resubBtn) {
    const showResub = isWriter && hasRevision;
    resubBtn.style.display = 'none'; // hidden until all resolved
    if (showResub) {
      reviewCheckAllResolved();
    }
  }

  // Add comment box — hidden by default
  const addBox = $('reviewAddBox');
  if (addBox) addBox.style.display = 'none';

  // Designer post section
  const isDesigner = role === 'designer';
  $('cfsPostSection').style.display = isDesigner ? 'block' : 'none';
  $('cfsSaveBtn').style.display = cfg&&!cfg.readOnly ? 'inline-flex' : 'none';
  $('cfsUploadBtn').style.display = cfg&&!cfg.readOnly ? 'inline-flex' : 'none';

  if (isDesigner) {
    $('cfsSection').textContent = SECTION_NAMES[row.content_type] || 'Case Studies';
    // Load email template and restricted domains for designer
    const restrictedSection = $('cfsRestrictedDomainsSection');
    if (ct === 'Whitepaper') {
      if (restrictedSection) restrictedSection.style.display = 'block';
      setTimeout(() => { cfsLoadDesignerEmailTemplate(); loadRestrictedDomains(); }, 200);
    } else {
      const etw = $('cfsEmailTemplateWrap'); if(etw) etw.style.display='none';
      if (restrictedSection) restrictedSection.style.display = 'none';
    }
    // Show PDF upload only for Whitepapers
    const pdfRow = $('cfsPdfUploadRow');
    if (pdfRow) {
      pdfRow.style.display = (ct === 'Whitepaper') ? 'block' : 'none';
      // Show existing PDF if already uploaded
      const ef2 = safeJSON(row.extra_fields, {});
      const pdfStatus = $('cfsPdfStatus');
      const pdfName = $('cfsPdfName');
      if (ef2.whitepaper_pdf_url && pdfStatus) {
        pdfStatus.style.display = 'flex';
        if (pdfName) pdfName.textContent = ef2.whitepaper_pdf_name || 'PDF uploaded';
      } else if (pdfStatus) {
        pdfStatus.style.display = 'none';
      }
    }
    // Post button: enabled when approved and NOT currently live
    // After unpublish, designer_approved stays true so they can re-post
    const isLive = !!row.posted_to_webflow && row.webflow_status === 'live';
    const isDraft = !!row.posted_to_webflow && row.webflow_status !== 'live';
    const postBtn = $('cfsPostBtn');
    if (row.posted_to_webflow && isLive) {
      postBtn.disabled = true;
      postBtn.textContent = 'Live on Webflow';
    } else if (row.posted_to_webflow && isDraft) {
      postBtn.disabled = false;
      postBtn.textContent = 'Re-publish Live';
    } else if (!row.designer_approved) {
      postBtn.disabled = true;
      postBtn.textContent = 'Post to Webflow';
    } else {
      postBtn.disabled = false;
      postBtn.textContent = row.webflow_item_id ? 'Re-publish to Webflow' : 'Post to Webflow';
    }
    const pr = $('cfsPostResult');
    if (row.posted_to_webflow) {
      pr.textContent = isLive ? '✓ Live on website.' : '✓ Saved as draft.';
      pr.style.color = isLive ? 'var(--green)' : 'var(--yellow)';
    } else if (row.webflow_item_id && !row.posted_to_webflow) {
      pr.textContent = 'Currently unpublished — click to re-publish.';
      pr.style.color = 'var(--muted)';
    } else {
      pr.textContent = '';
    }
    contentSelectPublish('draft');
    // Unpublish button: only visible when live
    const unpBtn = $('cfsUnpublishBtn');
    if (unpBtn) unpBtn.style.display = isLive ? 'inline-flex' : 'none';
    // Show Zoho form status for Whitepapers/Case Studies
    const zohoStatus = $('cfsZohoFormStatus');
    if (zohoStatus) {
      const ef2 = safeJSON(row.extra_fields, {});
      if ((ct === 'Whitepaper' || ct === 'Other') && ef2.zoho_form_link) {
        zohoStatus.style.display = 'block';
        const nameEl = $('cfsZohoFormName');
        const linkEl = $('cfsZohoFormLink');
        if (nameEl) nameEl.textContent = ef2.zoho_form_name || ('Form: ' + ef2.zoho_form_link);
        if (linkEl) {
          linkEl.href = 'https://forms.zoho.in/qnulabs/form/' + ef2.zoho_form_link;
        }
      } else if ((ct === 'Whitepaper' || ct === 'Other') && row.posted_to_webflow) {
        zohoStatus.style.display = 'block';
        const nameEl = $('cfsZohoFormName');
        if (nameEl) nameEl.textContent = 'No Zoho form yet — will be created on next publish.';
        const linkEl = $('cfsZohoFormLink');
        if (linkEl) linkEl.style.display = 'none';
      } else {
        zohoStatus.style.display = 'none';
      }
    }
  }

  $('contentFS').classList.add('show');
  document.body.style.overflow = 'hidden';
}

async function contentSaveEdits(quiet) {
  if(!contentActive) return true;
  const role=SESSION?.role, cfg=CONTENT_ROLE_CFG[role];
  if(!cfg||cfg.readOnly) return true;
  const ct=contentActive.content_type||'Blog';
  const collected=contentCollect(ct,'cm_');
  const ef=Object.assign({},safeJSON(contentActive.extra_fields,'{}'),collected);
  const content=collected[MAIN_SLUG[ct]]||'';
  const title=String(collected.name||contentActive.title||'').trim();
  if(!title){toast('Title cannot be empty.','error');return false;}
  try {
    await dbUpdate(CONTENT_TABLE,contentActive.id,{title,content,extra_fields:JSON.stringify(ef)});
    contentActive.title=title; contentActive.content=content; contentActive.extra_fields=JSON.stringify(ef);
    $('cfsTitle').textContent=title;
    if(!quiet) toast('Saved.');
    return true;
  } catch(e){toast('Save failed: '+e.message,'error');return false;}
}

async function cfsBack() {
  const role=SESSION?.role, cfg=CONTENT_ROLE_CFG[role];
  if(cfg&&!cfg.readOnly){const ok=await contentSaveEdits(true);if(!ok&&!(await cConfirm('Changes could not be saved. Leave anyway?','Leave','#DC2626')))return;}
  reviewDisableSelectionMode();
  $('contentFS').classList.remove('show'); document.body.style.overflow='';
  contentActive=null; reviewComments=[]; await loadContent();
}

function cfsDownloadWord() {
  if(!contentActive) return;
  const ct=contentActive.content_type||'Blog', fields=COLLECTION_FIELDS[ct]||[];
  let body=`<h1>${esc(contentActive.title||'Untitled')}</h1><hr>`;
  fields.forEach(f=>{
    if(f.type==='image') return;
    const ss=safeId(f.slug);
    let v='';
    if(f.type==='richtext'){const el=$('cm_rtf_'+ss);v=el?el.innerText:'';}
    else{const el=$('cm_ff_'+ss);v=el?el.value:'';}
    if(v.trim()) body+=`<label>${esc(f.label.toUpperCase())}:</label><p>${esc(v)}</p>`;
  });
  saveBlob(toWord(contentActive.title,body),'application/msword',slugify(contentActive.title)+'.doc');
  toast('Word downloaded.');
}

async function cfsUploadWord(input) {
  const file=input.files[0]; if(!file||!contentActive) return;
  const reader=new FileReader();
  reader.onload=function(){
    const ct=contentActive.content_type||'Blog', fields=COLLECTION_FIELDS[ct]||[];
    const text=new DOMParser().parseFromString(String(reader.result),'text/html').body?.textContent||'';
    let filled=0;
    fields.forEach((f,i)=>{
      if(f.type==='image') return;
      const label=f.label.toUpperCase()+':';
      const nf=fields.slice(i+1).find(x=>x.type!=='image');
      const nextLabel=nf?nf.label.toUpperCase()+':':null;
      const start=text.indexOf(label); if(start===-1) return;
      const vs=start+label.length;
      const end=nextLabel?text.indexOf(nextLabel,vs):text.length;
      const v=text.substring(vs,end!==-1?end:undefined).trim(); if(!v) return;
      const ss=safeId(f.slug);
      if(f.type==='richtext'){const el=$('cm_rtf_'+ss);if(el){el.innerHTML=esc(v).replace(/\n/g,'<br>');filled++;}}
      else{const el=$('cm_ff_'+ss);if(el){el.value=f.type==='text'?v.replace(/\s*\n\s*/g,' '):v;filled++;}}
    });
    toast(filled?filled+' field(s) loaded from Word.':'No labelled fields found in this file.', filled?'success':'error');
  };
  reader.readAsText(file); input.value='';
}

async function cfsToggle() {
  if(!contentActive) return;
  const role=SESSION?.role, cfg=CONTENT_ROLE_CFG[role]; if(!cfg) return;
  const box=$('cfsToggleInput');
  // Skip if this change was triggered programmatically during modal open
  if(box && box.getAttribute('data-loading')) return;
  const checked=box.checked, wrap=$('cfsToggle');
  $('cfsToggleLabel').textContent=checked?'Approved':'Pending';
  const wrap2=$('cfsToggleWrap'); if(wrap2) wrap2.classList.add('saving');
  try {
    if(!cfg.readOnly){const ok=await contentSaveEdits(true);if(!ok)throw new Error('Could not save edits.');}
    const data={}; data[cfg.field]=checked;
    if(role==='writer'&&checked&&contentActive.content) data.original_content=contentActive.content;
    await dbUpdate(CONTENT_TABLE,contentActive.id,data);
    contentActive[cfg.field]=checked;
    toast(checked?'Approved.':'Approval removed.');
    logActivity(checked?'approved':'unapproved',cfg.label+' approval',contentActive.id,contentActive.title);
    $('cfsMeta2').innerHTML=contentBadge(contentGetStatus(contentActive));
    if(role==='designer') {
      const postBtn=$('cfsPostBtn');
      if(postBtn) {
        postBtn.disabled=!checked;
        postBtn.textContent=checked?(contentActive.webflow_item_id?'Re-publish to Webflow':'Post to Webflow'):'Post to Webflow';
      }
    }
    await loadContent();
  } catch(e){box.checked=!checked;$('cfsToggleLabel').textContent=!checked?'Approved':'Pending';toast('Could not save: '+e.message,'error');}
  finally{const wrap2=$('cfsToggleWrap');if(wrap2)wrap2.classList.remove('saving');}
}



// ── Designer PDF upload for Whitepapers ──────────────────────────
async function cfsUploadPDF(input) {
  const file = input.files[0];
  if (!file) return;
  if (file.type !== 'application/pdf') { toast('Please select a PDF file.', 'error'); return; }
  if (file.size > 50 * 1024 * 1024) { toast('PDF must be under 50MB.', 'error'); return; }
  const btn = $('cfsPdfUploadBtn');
  const status = $('cfsPdfStatus');
  const nameEl = $('cfsPdfName');
  if (btn) { btn.disabled = true; btn.textContent = 'Uploading...'; }
  try {
    toast('Uploading PDF to storage...');
    // Upload to Supabase Storage
    const fileName = 'whitepapers/' + Date.now() + '_' + file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
    const token = await getToken();
    const uploadRes = await fetch(SUPA_URL + '/storage/v1/object/whitepaper-pdfs/' + fileName, {
      method: 'POST',
      headers: {
        'Authorization': 'Bearer ' + token,
        'apikey': SUPA_KEY,
        'Content-Type': 'application/pdf',
        'x-upsert': 'true'
      },
      body: file
    });
    if (!uploadRes.ok) {
      const err = await uploadRes.text();
      throw new Error('Upload failed: ' + err);
    }
    // Get public URL
    const pdfUrl = SUPA_URL + '/storage/v1/object/public/whitepaper-pdfs/' + fileName;
    // Save to content extra_fields
    if (contentActive) {
      const ef = safeJSON(contentActive.extra_fields, {});
      ef.whitepaper_pdf_url = pdfUrl;
      ef.whitepaper_pdf_name = file.name;
      await dbUpdate(CONTENT_TABLE, contentActive.id, { extra_fields: JSON.stringify(ef) });
      contentActive.extra_fields = JSON.stringify(ef);
    }
    // Update UI
    if (status) status.style.display = 'flex';
    if (nameEl) nameEl.textContent = file.name;
    toast('PDF uploaded successfully.');
    // Update post button state
    cfsPDFUploadCheck();
  } catch(e) {
    toast('PDF upload failed: ' + e.message, 'error');
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = 'Upload PDF'; }
    input.value = '';
  }
}

function cfsPDFUploadCheck() {
  // For Whitepapers: Post button requires PDF to be uploaded
  if (!contentActive) return;
  const ct = contentActive.content_type || 'Blog';
  if (ct !== 'Whitepaper') return;
  const ef = safeJSON(contentActive.extra_fields, {});
  const hasPdf = !!ef.whitepaper_pdf_url;
  const hasDate = !!($('cfsDateRequired')?.value);
  const postBtn = $('cfsPostBtn');
  if (postBtn && contentActive.designer_approved) {
    postBtn.disabled = !hasPdf || !hasDate;
    if (!hasPdf) postBtn.title = 'Please upload the whitepaper PDF first';
    else if (!hasDate) postBtn.title = 'Please set the publication date first';
    else postBtn.title = '';
  }
}

// ── Designer date field sync ──────────────────────────────────
// The cfsDateRequired input in the post panel syncs to the
// actual date field in the content form so both are always in sync
function cfsValidateDateField() {
  const dateInput = $('cfsDateRequired');
  const msg = $('cfsDateRequiredMsg');
  if (!dateInput || !contentActive) return;
  const val = dateInput.value;
  // Sync to the actual date field in the content form
  const ct = contentActive.content_type || 'Blog';
  // Publication date is always driven by cfsDateRequired (unified field)
  const target = $('cfsDateRequired');
  if (target && val) target.value = val;
  if (msg) msg.style.display = val ? 'none' : 'inline';
  // Enable/disable post button based on date + approval
  const postBtn = $('cfsPostBtn');
  if (postBtn && contentActive?.designer_approved) {
    postBtn.disabled = !val;
  }
}

function cfsSyncDateToPanelField() {
  if (!contentActive) return;
  const ct = contentActive.content_type || 'Blog';
  const slugMap = {Blog:'date-and-Time', Whitepaper:'whitepaper-date', Newsletter:'pr-published-date', Other:'whitepaper-date'};
  const slug = slugMap[ct];
  const formDate = $('cm_ff_'+safeId(slug));
  const panelDate = $('cfsDateRequired');
  if (panelDate && formDate && formDate.value) {
    panelDate.value = formDate.value;
  }
}

function contentSelectPublish(mode) {
  contentPublishMode=mode;
  $('cfsOptDraft').className='publish-opt'+(mode==='draft'?' selected-draft':'');
  $('cfsOptLive').className='publish-opt'+(mode==='live'?' selected-live':'');
  $('cfsOptDraft').querySelector('.publish-opt-title').style.color=mode==='draft'?'var(--blue)':'var(--text)';
  $('cfsOptLive').querySelector('.publish-opt-title').style.color=mode==='live'?'var(--green)':'var(--text)';
  $('cfsPublishMode').textContent=mode==='draft'?'Save as Draft':'Publish Live';
}

async function cfsPost() {
  if(!contentActive?.designer_approved){toast('Please approve first.','error');return;}
  // Validate date field for Whitepapers
  const ct=contentActive.content_type||'Blog';
  if(ct==='Whitepaper'){
    // Publication date comes from cfsDateRequired (the unified date field)
    const dateEl=$('cfsDateRequired');
    if(!dateEl||!dateEl.value){toast('Please set the Publication Date before publishing.','error');if(dateEl)dateEl.focus();return;}
  }
  if(ct==='Newsletter'){
    const dateEl=$('cfsDateRequired');
    if(!dateEl||!dateEl.value){toast('Please set the Publication Date before publishing.','error');if(dateEl)dateEl.focus();return;}
  }
  if(ct==='Blog'){
    const dateEl=$('cfsDateRequired');
    if(!dateEl||!dateEl.value){toast('Please set the Publication Date before publishing.','error');if(dateEl)dateEl.focus();return;}
  }
  const btn=$('cfsPostBtn'), result=$('cfsPostResult');
  btn.disabled=true; btn.textContent='Posting...'; result.textContent='';
  try {
    // Sync date panel field back to form before saving
    cfsValidateDateField();
    // For Whitepapers: validate PDF uploaded
    if (ct === 'Whitepaper') {
      const ef = safeJSON(contentActive.extra_fields, {});
      if (!ef.whitepaper_pdf_url) {
        toast('Please upload the whitepaper PDF before publishing.', 'error');
        btn.disabled = false; btn.textContent = 'Post to Webflow';
        return;
      }
    }
    // Save latest edits first so Webflow gets the most current content
    await contentSaveEdits(true);
    const ef=contentGetFields(contentActive);

    // For Whitepapers: pre-build embed code and include in initial post
    if (ct === 'Whitepaper') {
      const pdfUrl = encodeURIComponent(ef.whitepaper_pdf_url || '');
      const title  = encodeURIComponent(contentActive.title || 'Whitepaper');
      const formSrc = `${ZOHO_MASTER_FORM_URL}?Whitepaper_Title=${title}&Whitepaper_URL=${pdfUrl}`;
      const embedCode = `<div class="iframe-wrapper">
<iframe aria-label="${(contentActive.title||'Whitepaper').replace(/"/g,"'")}" frameborder="0" src="${formSrc}"></iframe>
</div>
<style>
.iframe-wrapper iframe { width:520px; height:600px; border:none; }
@media screen and (max-width:991px){ .iframe-wrapper iframe { width:290px; height:580px; } }
</style>`;
      ef['whitepaper-form'] = embedCode;
      ef.whitepaper_form_embed = embedCode;
    }

    // If item already exists in Webflow → UPDATE it, not create a new one
    const existingItemId=contentActive.webflow_item_id||null;
    const payload={
      extra_fields:ef,
      row:{...contentActive,extra_fields:JSON.stringify(ef)},
      publish_mode:contentPublishMode,
      item_id:existingItemId,       // null = create new, string = update existing
      action: existingItemId ? 'update' : 'create'
    };
    const r=await fetch(WEBFLOW_EDGE,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+SUPA_KEY,apikey:SUPA_KEY},body:JSON.stringify(payload)});
    const d=await r.json();
    if(!d.success) throw new Error(d.error||'Webflow rejected the post.');
    // Always store the item_id so future posts update the same item
    const finalItemId=d.item_id||existingItemId;
    await dbUpdate(CONTENT_TABLE,contentActive.id,{posted_to_webflow:true,webflow_item_id:finalItemId,webflow_status:d.status});
    contentActive.posted_to_webflow=true;
    contentActive.webflow_item_id=finalItemId;
    contentActive.webflow_status=d.status;
    const live=d.status==='live';
    toast(live?'Posted live on Webflow.':'Saved as draft in Webflow.');
    result.textContent=live?'✓ Live on website.':'✓ Saved as draft.';
    result.style.color=live?'var(--green)':'var(--yellow)';
    logActivity('posted','Posted to Webflow as '+d.status+(existingItemId?' (updated)':' (new)'),contentActive.id,contentActive.title);
    $('cfsMeta2').innerHTML=contentBadge(contentGetStatus(contentActive));
    // Update button states: post disabled (already posted), unpublish visible
    btn.disabled=true;
    const unpBtn=$('cfsUnpublishBtn');
    if(unpBtn) unpBtn.style.display='inline-flex';
    // For Whitepapers: generate custom form embed with PDF URL baked in
    if (ct === 'Whitepaper') {
      await cfsGenerateAndPushFormEmbed(contentActive, finalItemId);
    }
    await loadContent();
  } catch(e){toast('Webflow error: '+e.message,'error');result.textContent='Error: '+e.message;result.style.color='var(--accent)';btn.disabled=false;btn.textContent='Post to Webflow';}
}


async function cfsUnpublish() {
  if (!contentActive) return;
  if (!(await cConfirm('Unpublish this content from Webflow?<br><span style="font-size:12px;color:var(--muted)">It will be taken down from the live site. You can re-post it later.</span>', 'Unpublish', '#DC2626'))) return;
  const btn = $('cfsUnpublishBtn');
  if (btn) { btn.disabled = true; btn.textContent = 'Unpublishing...'; }
  try {
    // Tell Webflow to unpublish (move to draft) — keep the item_id so re-post updates same item
    if (contentActive.webflow_item_id) {
      await fetch(WEBFLOW_EDGE, {
        method: 'POST',
        headers: {'Content-Type':'application/json', Authorization:'Bearer '+SUPA_KEY, apikey:SUPA_KEY},
        body: JSON.stringify({action:'unpublish', item_id: contentActive.webflow_item_id, row: contentActive})
      }).catch(() => {}); // best-effort
    }
    // Keep webflow_item_id so next publish UPDATES the same CMS item
    // Set webflow_status to null (not live, not draft in our system) to reflect unpublished state
    await dbUpdate(CONTENT_TABLE, contentActive.id, {
      posted_to_webflow: false,
      webflow_status: null,
      designer_approved: true   // keep designer_approved so they can re-post without re-approving
    });
    contentActive.posted_to_webflow = false;
    contentActive.webflow_status = null;
    // Update UI in-place: show Post button enabled, hide Unpublish
    const postBtn = $('cfsPostBtn');
    if (postBtn) { postBtn.disabled = false; postBtn.textContent = 'Re-publish to Webflow'; }
    if (btn) { btn.style.display = 'none'; btn.disabled = false; btn.textContent = 'Unpublish from Webflow'; }
    const result = $('cfsPostResult');
    if (result) { result.textContent = 'Taken down — click Re-publish to restore.'; result.style.color = 'var(--muted)'; }
    toast('Unpublished. Click "Re-publish to Webflow" to restore it.');
    logActivity('unpublished', 'Unpublished from Webflow: '+contentActive.title, contentActive.id, contentActive.title);
    // Update the row in the content table locally without closing
    await loadContent();
    return; // don't close the overlay — let designer re-post immediately if needed
  } catch(e) {
    toast('Error: '+e.message, 'error');
    if (btn) { btn.disabled = false; btn.textContent = 'Unpublish from Webflow'; }
  }
}


// ═══════════════════════════════════════════════════════════════════
// ZOHO FORMS — Auto-create form when Whitepaper is posted to Webflow
// ═══════════════════════════════════════════════════════════════════
const ZOHO_FORMS_EDGE = (typeof SUPA_URL !== 'undefined' ? SUPA_URL : '') + '/functions/v1/zoho-forms';

async function zohoCreateFormForContent(row, webflowItemId) {
  try {
    const title = row.title || 'Whitepaper';
    // Check if we already have a form for this content
    const existingForm = safeJSON(row.extra_fields, {}).zoho_form_link;
    const token = await getToken();
    const res = await fetch(ZOHO_FORMS_EDGE, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + token,
        'apikey': (typeof SUPA_KEY !== 'undefined' ? SUPA_KEY : '')
      },
      body: JSON.stringify({
        action: 'create_form',
        whitepaper_title: title
      })
    });
    const data = await res.json();
    if (!data.success) throw new Error(data.error || 'Zoho Forms error');

    // Save form link name and embed code into the content's extra_fields
    const ef = safeJSON(row.extra_fields, {});
    ef.zoho_form_link = data.form_link_name;
    ef.zoho_form_embed = data.embed_code;
    ef.zoho_form_name = data.form_name;
    await dbUpdate(CONTENT_TABLE, row.id, { extra_fields: JSON.stringify(ef) });
    row.extra_fields = JSON.stringify(ef);

    // Also update the Webflow CMS item with the form embed code
    if (webflowItemId) {
      await fetch(WEBFLOW_EDGE, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer ' + (typeof SUPA_KEY !== 'undefined' ? SUPA_KEY : ''),
          'apikey': (typeof SUPA_KEY !== 'undefined' ? SUPA_KEY : '')
        },
        body: JSON.stringify({
          action: 'update_field',
          item_id: webflowItemId,
          fields: { 'whitepaper-form': data.embed_code },
          row: row
        })
      }).catch(() => {}); // best-effort Webflow update
    }

    const msg = data.reused ? 'Existing Zoho form linked.' : 'Zoho form created: ' + data.form_name;
    toast(msg);
    logActivity('zoho_form', msg, row.id, row.title);

    // Show form info in the result area
    const result = $('cfsPostResult');
    if (result) {
      result.textContent += ' · ' + (data.reused ? 'Zoho form linked ✓' : 'Zoho form created ✓');
    }
  } catch(e) {
    // Don't block the user — just show a warning
    console.warn('Zoho Forms auto-create failed:', e.message);
    toast('Posted to Webflow. Zoho form could not be auto-created: ' + e.message, 'error');
  }
}

async function zohoGetFormEmbed(formLinkName) {
  try {
    const token = await getToken();
    const res = await fetch(ZOHO_FORMS_EDGE, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + token,
        'apikey': (typeof SUPA_KEY !== 'undefined' ? SUPA_KEY : '')
      },
      body: JSON.stringify({ action: 'get_embed', form_link_name: formLinkName })
    });
    const data = await res.json();
    return data.success ? data.embed_code : null;
  } catch(e) { return null; }
}


// ── Whitepaper form embed generator ──────────────────────────────
const WHITEPAPER_FORM_EDGE = (typeof SUPA_URL !== 'undefined' ? SUPA_URL : '') + '/functions/v1/whitepaper-form';
const ZOHO_MASTER_FORM_URL = 'https://zfrmz.in/C0vXEMkEHJVvLqe2MaFC';

async function cfsGenerateAndPushFormEmbed(row, webflowItemId) {
  try {
    const ef = safeJSON(row.extra_fields, {});
    const title = encodeURIComponent(row.title || 'Whitepaper');
    const pdfUrl = encodeURIComponent(ef.whitepaper_pdf_url || '');
    // Generate form embed with hidden fields pre-filled via URL params
    const formSrc = `${ZOHO_MASTER_FORM_URL}?Whitepaper_Title=${title}&Whitepaper_URL=${pdfUrl}`;
    const embedCode = `<div class="iframe-wrapper">
<iframe aria-label="${(row.title||'Whitepaper').replace(/"/g,"'")}" frameborder="0" src="${formSrc}"></iframe>
</div>
<style>
.iframe-wrapper iframe { width:520px; height:600px; border:none; }
@media screen and (max-width:991px){ .iframe-wrapper iframe { width:290px; height:580px; } }
@media screen and (max-width:767px){ .iframe-wrapper iframe { width:290px; height:580px; } }
</style>`;

    // Save embed to content extra_fields
    ef.whitepaper_form_embed = embedCode;
    await dbUpdate(CONTENT_TABLE, row.id, { extra_fields: JSON.stringify(ef) });
    row.extra_fields = JSON.stringify(ef);

    // Push embed to Webflow CMS using standard update action
    if (webflowItemId) {
      const embedRow = { ...row, content_type: row.content_type || 'Whitepaper' };
      await fetch(WEBFLOW_EDGE, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer ' + SUPA_KEY,
          'apikey': SUPA_KEY
        },
        body: JSON.stringify({
          action: 'update',
          item_id: webflowItemId,
          publish_mode: 'live',
          row: embedRow,
          // Pass embed as override fields with the correct Webflow slug
          fields: {
            'whitepaper-form': embedCode,
            'embed': embedCode
          }
        })
      }).catch(e => console.warn('Webflow embed update failed:', e.message));
    }
    toast('Form embed generated and pushed to Webflow. ✓');
  } catch(e) {
    console.warn('Form embed generation failed:', e.message);
    toast('Posted to Webflow. Form embed could not be generated: ' + e.message, 'error');
  }
}


// ── Designer: load/save per-whitepaper email template ─────────────
async function cfsLoadDesignerEmailTemplate() {
  if (!contentActive) return;
  const ef = safeJSON(contentActive.extra_fields, {});
  const wrap = $('cfsEmailTemplateWrap'); if (!wrap) return;
  // Load global template as default
  try {
    const rows = await sbFetch('email_templates?template_key=eq.whitepaper_user&select=*') || [];
    const global = rows[0] || {};
    const perWP = ef.custom_email_template || '';
    const $subj = $('cfsEmailSubject');
    const $body = $('cfsEmailBody');
    if ($subj) $subj.value = ef.custom_email_subject || global.subject || 'Download | {{whitepaper_title}}';
    if ($body) $body.value = perWP || global.body_html || '';
    wrap.style.display = 'block';
  } catch(e) { console.warn('Email template load failed:', e); }
}

async function cfsSaveDesignerEmailTemplate() {
  if (!contentActive) return;
  const subj = $('cfsEmailSubject')?.value.trim();
  const body = $('cfsEmailBody')?.value.trim();
  if (!subj || !body) { toast('Subject and body required.','error'); return; }
  try {
    const ef = safeJSON(contentActive.extra_fields, {});
    ef.custom_email_subject = subj;
    ef.custom_email_template = body;
    await dbUpdate(CONTENT_TABLE, contentActive.id, { extra_fields: JSON.stringify(ef) });
    contentActive.extra_fields = JSON.stringify(ef);
    toast('Email template saved for this whitepaper.');
  } catch(e) { toast('Save failed: '+e.message,'error'); }
}

function cfsPreviewEmailTemplate() {
  const body = $('cfsEmailBody')?.value || '';
  const preview = body
    .replace(/\{\{full_name\}\}/g, 'Rahul Sharma')
    .replace(/\{\{whitepaper_title\}\}/g, contentActive?.title || 'Whitepaper Title')
    .replace(/\{\{pdf_url\}\}/g, 'https://example.com/whitepaper.pdf')
    .replace(/\{\{company\}\}/g, 'Infosys')
    .replace(/\{\{designation\}\}/g, 'CTO');
  const win = window.open('','_blank','width=640,height=600');
  win.document.write(preview);
}

// ── Restricted domains management ─────────────────────────────────
let restrictedDomains = [];

async function loadRestrictedDomains() {
  try {
    const rows = await sbFetch('app_settings?setting_key=eq.restricted_email_domains&select=*') || [];
    restrictedDomains = rows[0] ? safeJSON(rows[0].setting_value, []) : [];
    renderRestrictedDomains();
  } catch(e) { console.warn('Load domains failed:', e); }
}

function renderRestrictedDomains() {
  const wrap = $('cfsRestrictedDomainsWrap'); if (!wrap) return;
  wrap.innerHTML = restrictedDomains.map(d =>
    `<span style="display:inline-flex;align-items:center;gap:5px;background:#FEF2F2;border:1px solid #FCA5A5;border-radius:16px;padding:3px 10px;font-size:12px;font-weight:600;color:#DC2626;margin:3px">
      ${esc(d)}
      <button onclick="removeDomain('${esc(d)}')" style="background:none;border:none;cursor:pointer;font-size:14px;color:#DC2626;line-height:1;padding:0">×</button>
    </span>`
  ).join('') + `<span style="display:inline-flex;align-items:center;gap:5px;margin:3px">
    <input id="newDomainInput" type="text" placeholder="add domain..." style="border:1px solid var(--border);border-radius:16px;padding:3px 10px;font-size:12px;width:140px;outline:none" onkeydown="if(event.key==='Enter') addDomain()"/>
    <button onclick="addDomain()" style="background:var(--accent);color:#fff;border:none;border-radius:12px;padding:3px 10px;font-size:12px;cursor:pointer">Add</button>
  </span>`;
}

async function addDomain() {
  const inp = $('newDomainInput'); if (!inp) return;
  const d = inp.value.trim().toLowerCase().replace(/^@/,'');
  if (!d || restrictedDomains.includes(d)) { toast('Domain already exists or empty','error'); return; }
  restrictedDomains.push(d);
  await saveRestrictedDomains();
  inp.value = '';
}

async function removeDomain(d) {
  restrictedDomains = restrictedDomains.filter(x=>x!==d);
  await saveRestrictedDomains();
}

async function saveRestrictedDomains() {
  try {
    const rows = await sbFetch('app_settings?setting_key=eq.restricted_email_domains&select=id') || [];
    if (rows[0]) {
      await sbFetch('app_settings?setting_key=eq.restricted_email_domains', {method:'PATCH', body:JSON.stringify({setting_value:JSON.stringify(restrictedDomains),updated_by:SESSION.full_name||SESSION.email,updated_at:new Date().toISOString()})});
    } else {
      await dbInsert('app_settings',{setting_key:'restricted_email_domains',setting_value:JSON.stringify(restrictedDomains),updated_by:SESSION.full_name||SESSION.email});
    }
    toast('Restricted domains updated.');
    renderRestrictedDomains();
  } catch(e) { toast('Save failed: '+e.message,'error'); }
}


// ═══════════════════════════════════════════════════════════════════
// EMAIL SETTINGS OVERLAY (admin + designer)
// ═══════════════════════════════════════════════════════════════════
let esRestrictedDomains = [];
let esTemplates = {};

async function openEmailSettings() {
  $('emailSettingsFS').classList.add('show');
  document.body.style.overflow = 'hidden';
  await esLoadAll();
}

function closeEmailSettings() {
  $('emailSettingsFS').classList.remove('show');
  document.body.style.overflow = '';
}

async function esLoadAll() {
  // Load restricted domains
  try {
    const rows = await sbFetch('app_settings?setting_key=eq.restricted_email_domains&select=*') || [];
    esRestrictedDomains = rows[0] ? safeJSON(rows[0].setting_value, []) : [];
    esRenderDomains();
  } catch(e) { console.warn('Load domains failed:', e); }

  // Load email templates
  try {
    const rows = await sbFetch('email_templates?select=*') || [];
    rows.forEach(r => esTemplates[r.template_key] = r);
    const user = esTemplates['whitepaper_user'] || {};
    const internal = esTemplates['whitepaper_internal'] || {};
    if ($('esUserSubject')) $('esUserSubject').value = user.subject || 'Download | {{whitepaper_title}}';
    if ($('esUserBody')) $('esUserBody').value = user.body_html || '';
    if ($('esInternalRecipients')) $('esInternalRecipients').value = internal.recipients || '';
    if ($('esInternalSubject')) $('esInternalSubject').value = internal.subject || 'New Whitepaper Download | {{whitepaper_title}}';
    if ($('esInternalBody')) $('esInternalBody').value = internal.body_html || '';
  } catch(e) { console.warn('Load templates failed:', e); }
}

function esRenderDomains() {
  const wrap = $('esRestrictedDomainsWrap'); if (!wrap) return;
  wrap.innerHTML = (esRestrictedDomains.length ? esRestrictedDomains.map(d =>
    `<span style="display:inline-flex;align-items:center;gap:5px;background:#FEF2F2;border:1px solid #FCA5A5;border-radius:16px;padding:4px 12px;font-size:12px;font-weight:600;color:#DC2626;margin:3px">
      ${esc(d)}
      <button onclick="esRemoveDomain('${esc(d)}')" style="background:none;border:none;cursor:pointer;font-size:16px;color:#DC2626;line-height:1;padding:0 0 0 4px">×</button>
    </span>`
  ).join('') : '<span style="font-size:12px;color:var(--muted)">No domains restricted yet.</span>');
}

async function esAddDomain() {
  const inp = $('esNewDomain'); if (!inp) return;
  const d = inp.value.trim().toLowerCase().replace(/^@/,'').replace(/^https?:\/\//,'');
  if (!d) { toast('Please enter a domain.','error'); return; }
  if (esRestrictedDomains.includes(d)) { toast('Domain already in list.','error'); return; }
  esRestrictedDomains.push(d);
  await esSaveDomains();
  inp.value = '';
}

async function esRemoveDomain(d) {
  esRestrictedDomains = esRestrictedDomains.filter(x => x !== d);
  await esSaveDomains();
}

async function esSaveDomains() {
  try {
    const rows = await sbFetch('app_settings?setting_key=eq.restricted_email_domains&select=id') || [];
    if (rows[0]) {
      await sbFetch('app_settings?setting_key=eq.restricted_email_domains', {method:'PATCH', body:JSON.stringify({setting_value:JSON.stringify(esRestrictedDomains),updated_by:SESSION.full_name||SESSION.email,updated_at:new Date().toISOString()})});
    } else {
      await dbInsert('app_settings',{setting_key:'restricted_email_domains',setting_value:JSON.stringify(esRestrictedDomains),updated_by:SESSION.full_name||SESSION.email});
    }
    toast('Domains saved.');
    esRenderDomains();
    // Sync to old renderRestrictedDomains if open
    restrictedDomains = esRestrictedDomains.slice();
    if (typeof renderRestrictedDomains === 'function') renderRestrictedDomains();
  } catch(e) { toast('Save failed: '+e.message,'error'); }
}

async function esSaveUserTemplate() {
  const subject = $('esUserSubject')?.value.trim();
  const body = $('esUserBody')?.value.trim();
  if (!subject || !body) { toast('Subject and body required.','error'); return; }
  try {
    const existing = esTemplates['whitepaper_user'];
    if (existing?.id) {
      await sbFetch('email_templates?id=eq.'+existing.id, {method:'PATCH', body:JSON.stringify({subject,body_html:body,updated_by:SESSION.full_name||SESSION.email,updated_at:new Date().toISOString()})});
    } else {
      await dbInsert('email_templates',{template_key:'whitepaper_user',subject,body_html:body,recipients:'',updated_by:SESSION.full_name||SESSION.email});
    }
    toast('User email template saved. ✓');
    await esLoadAll();
  } catch(e) { toast('Save failed: '+e.message,'error'); }
}

async function esSaveInternalTemplate() {
  const recipients = $('esInternalRecipients')?.value.trim();
  const subject = $('esInternalSubject')?.value.trim();
  const body = $('esInternalBody')?.value.trim();
  if (!subject || !body) { toast('Subject and body required.','error'); return; }
  try {
    const existing = esTemplates['whitepaper_internal'];
    if (existing?.id) {
      await sbFetch('email_templates?id=eq.'+existing.id, {method:'PATCH', body:JSON.stringify({subject,body_html:body,recipients,updated_by:SESSION.full_name||SESSION.email,updated_at:new Date().toISOString()})});
    } else {
      await dbInsert('email_templates',{template_key:'whitepaper_internal',subject,body_html:body,recipients,updated_by:SESSION.full_name||SESSION.email});
    }
    toast('Internal email template saved. ✓');
    await esLoadAll();
  } catch(e) { toast('Save failed: '+e.message,'error'); }
}

function esPreviewTemplate(which) {
  let body = which === 'user' ? ($('esUserBody')?.value || '') : ($('esInternalBody')?.value || '');
  if (!body) { toast('Nothing to preview — paste HTML first.','error'); return; }
  const vars = { full_name:'Rahul Sharma', whitepaper_title:'QKD for Enterprise', pdf_url:'https://qnulabs.com/whitepaper.pdf', company:'Infosys', designation:'CTO', email:'rahul@infosys.com', phone:'+91 99999 99999', how_heard:'LinkedIn' };
  body = body.replace(/\{\{(\w+)\}\}/g, (_,k) => vars[k] || '{{'+k+'}}');
  const win = window.open('','_blank','width=680,height=700');
  if (win) { win.document.open(); win.document.write(body); win.document.close(); }
}

// Writer add form
function contentTypeChange() {
  const t=$('contentNewType').value;
  const wrap=$('contentDynFields'); const inner=$('contentDynFieldsInner');
  contentPendingImages={};
  if(!t){wrap.style.display='none';inner.innerHTML='';return;}
  inner.innerHTML=contentBuildForm(t,{},false,'n_');
  wrap.style.display='block';
}

async function contentSubmitNew() {
  const type=$('contentNewType').value, writer=$('contentNewWriter').value.trim();
  if(!type){toast('Please select a content type.','error');return;}
  if(!writer){toast('Please enter your name.','error');return;}
  const ef=Object.assign(contentCollect(type,'n_'),contentPendingImages);
  const title=String(ef.name||'').trim();
  if(!title){toast('Please enter a title.','error');return;}
  const content=ef[MAIN_SLUG[type]]||'';
  const btn=$('contentSubmitBtn'); btn.disabled=true; btn.textContent='Adding...';
  try {
    await dbInsert(CONTENT_TABLE,{title,content,writer_name:writer,content_type:type,content_type_other:null,extra_fields:JSON.stringify(ef),image_url:ef[IMAGE_SLUG[type]]||null,writer_approved:false,seo_approved:false,cmo_approved:false,designer_approved:false,posted_to_webflow:false,needs_revision:false,revision_round:0});
    toast('Content added.');
    logActivity('created','New content: '+title,null,title);
    $('contentNewType').value=''; $('contentNewWriter').value='';
    contentPendingImages={};
    $('contentDynFields').style.display='none'; $('contentDynFieldsInner').innerHTML='';
    await loadContent();
  } catch(e){toast('Could not add: '+e.message,'error');}
  finally{btn.disabled=false;btn.textContent='Add Content';}
}

// Content bulk download
async function contentBulkWord() {
  const from=$('cdlFrom').value, to=$('cdlTo').value;
  let rows=contentRows.slice();
  if(from) rows=rows.filter(r=>new Date(r.created_at)>=new Date(from+'T00:00:00'));
  if(to) rows=rows.filter(r=>new Date(r.created_at)<=new Date(to+'T23:59:59'));
  if(!rows.length){toast('No content in that date range.','error');return;}
  let body=`<h1>QNu Labs Content Export (${rows.length} items)</h1>`;
  rows.forEach((row,i)=>{
    const ef=contentGetFields(row), fields=COLLECTION_FIELDS[row.content_type||'Blog']||[];
    body+=`<h2>${i+1}. ${esc(row.title||'Untitled')} (${esc(row.content_type||'')})</h2><p style="color:#666">Writer: ${esc(row.writer_name||'-')} | Date: ${formatDate(row.created_at)}</p>`;
    fields.forEach(f=>{if(f.type==='image')return;const v=String(ef[f.slug]||'').trim();if(v)body+=`<label>${esc(f.label.toUpperCase())}:</label><p>${esc(v)}</p>`;});
    body+='<hr>';
  });
  saveBlob(toWord('QNu Labs Content Export',body),'application/msword','QNu_Content_Export_'+new Date().toISOString().slice(0,10)+'.doc');
  toast(`Downloaded ${rows.length} item(s).`);
}

function toggleSelectAll(chk,cls){document.querySelectorAll('.'+cls).forEach(c=>c.checked=chk.checked);}

async function bulkDeleteContent(){
  const ids=[...document.querySelectorAll('.contentChk:checked')].map(c=>c.value);
  if(!ids.length){toast('Select items to delete','error');return;}
  if(!(await cConfirm('Delete <strong>'+ids.length+' content item(s)</strong>?<br><span style="font-size:12px;color:var(--muted)">This cannot be undone.</span>','Delete','#DC2626'))) return;
  for(const id of ids) await sbFetch('content_approvals?id=eq.'+id,{method:'DELETE'}).catch(()=>{});
  toast(ids.length+' item(s) deleted.'); logActivity('bulk_delete','Deleted '+ids.length+' content items'); await loadContent();
}
async function bulkDeleteProjects(){
  const ids=[...document.querySelectorAll('.projectChk:checked')].map(c=>c.value);
  if(!ids.length){toast('Select projects to delete','error');return;}
  if(!(await cConfirm('Delete <strong>'+ids.length+' project(s)</strong> and all their tasks/KPIs?','Delete','#DC2626'))) return;
  for(const id of ids){
    await sbFetch('project_tasks?project_id=eq.'+id,{method:'DELETE'}).catch(()=>{});
    await sbFetch('project_kpis?project_id=eq.'+id,{method:'DELETE'}).catch(()=>{});
    await sbFetch('projects?id=eq.'+id,{method:'DELETE'}).catch(()=>{});
  }
  toast(ids.length+' project(s) deleted.'); await loadProjects();
}
async function bulkDeleteInventory(){
  const ids=[...document.querySelectorAll('.invChk:checked')].map(c=>c.value);
  if(!ids.length){toast('Select items to delete','error');return;}
  if(!(await cConfirm('Delete <strong>'+ids.length+' inventory item(s)</strong>?','Delete','#DC2626'))) return;
  for(const id of ids) await sbFetch('inventory_items?id=eq.'+id,{method:'DELETE'}).catch(()=>{});
  toast(ids.length+' item(s) deleted.'); await loadInventory();
}

/* ── Inventory Excel import ── */
function downloadInventoryTemplate(e) {
  e.preventDefault();
  const ws=XLSX.utils.aoa_to_sheet([
    ['Item Name','Item Type','Quantity'],
    ['QNu Roll-up Banner','banners',5],
    ['Product Brochure','brochures',100],
  ]);
  ws['!cols']=[{wch:30},{wch:20},{wch:12}];
  var _wb1={SheetNames:['Inventory'],Sheets:{}}; _wb1.Sheets['Inventory']=ws;
  var _o1=XLSX.write(_wb1,{bookType:'xlsx',type:'binary'}),_b1=new ArrayBuffer(_o1.length),_v1=new Uint8Array(_b1);
  for(var _i1=0;_i1<_o1.length;_i1++) _v1[_i1]=_o1.charCodeAt(_i1)&0xFF;
  var _a1=document.createElement('a'); _a1.href=URL.createObjectURL(new Blob([_b1],{type:'application/octet-stream'})); _a1.download='Inventory_Import_Template.xlsx';
  document.body.appendChild(_a1); _a1.click(); document.body.removeChild(_a1); setTimeout(function(){URL.revokeObjectURL(_a1.href);},1500);
  toast('Template downloaded.');
}

async function importInventoryExcel(input) {
  const file=input.files[0]; if(!file) return;
  toast('Reading file...');
  const reader=new FileReader();
  reader.onload=async function(e){
    try {
      const wb=XLSX.read(e.target.result,{type:'binary'});
      const ws=wb.Sheets[wb.SheetNames[0]];
      const rows=XLSX.utils.sheet_to_json(ws,{defval:''});
      if(!rows.length){toast('No data found in file.','error');return;}
      const getVal=(row,keys)=>{
        for(const k of keys){const v=row[k]; if(v!==undefined&&v!==null&&String(v).trim()!=='') return String(v).trim();}
        for(const rk of Object.keys(row)){if(keys.some(k=>k.toLowerCase()===rk.toLowerCase())){const v=row[rk]; if(v!==undefined&&v!==null&&String(v).trim()!=='') return String(v).trim();}}
        return '';
      };
      const validCats=['banners','brochures','merchandise','digital','other'];
      const normCat=(s)=>{const sl=s.toLowerCase().trim();return validCats.find(c=>sl.includes(c))||'other';};
      let created=0, skipped=0, errors=0;
      for(const row of rows){
        const name=getVal(row,['Item Name','item name','Name','name']);
        if(!name){skipped++;continue;}
        const catRaw=getVal(row,['Item Type','item type','Category','category','Type','type']);
        const qty=parseInt(getVal(row,['Quantity','quantity','Qty','qty']))||0;
        const cat=normCat(catRaw||'other');
        try{
          const exist=await sbFetch('inventory_items?name=eq.'+encodeURIComponent(name)+'&select=id,quantity').catch(()=>null);
          if(exist&&exist.length){
            await sbFetch('inventory_items?id=eq.'+exist[0].id,{method:'PATCH',body:JSON.stringify({quantity:exist[0].quantity+qty,updated_by:SESSION?.user_id,updated_at:new Date().toISOString()})});
          } else {
            await dbInsert('inventory_items',{name,category:cat,quantity:qty,quantity_min:0,unit:'pcs',location:'',notes:'',created_by:SESSION?.user_id,updated_by:SESSION?.user_id});
          }
          created++;
        }catch(err){console.error('Inv import row error',name,err);errors++;}
      }
      toast(created+' item(s) imported'+(errors?' ('+errors+' errors)':'')+'.',errors&&!created?'error':'success');
      logActivity('import','Imported '+created+' inventory items from Excel');
      await loadInventory();
    } catch(err){toast('Could not read file: '+err.message,'error');}
  };
  reader.readAsBinaryString(file);
  input.value='';
}

async function bulkDeleteHR(){
  const ids=[...document.querySelectorAll('.hrChk:checked')].map(c=>c.value);
  if(!ids.length){toast('Select postings to delete','error');return;}
  if(!(await cConfirm('Delete <strong>'+ids.length+' HR posting(s)</strong>?','Delete','#DC2626'))) return;
  for(const id of ids) await sbFetch('hr_posts?id=eq.'+id,{method:'DELETE'}).catch(()=>{});
  toast(ids.length+' posting(s) deleted.'); await loadHR();
}

function contentSetFilter(f,btn) {
  contentFilter=f;
  document.querySelectorAll('#contentFilterTabs .ftab').forEach(t=>t.classList.remove('active'));
  if(btn) btn.classList.add('active');
  contentRenderTable();
}
