'use strict';
/* =====================================================================
   Knowledge R&D – new Acts, amendments, rules, circulars, judgments and
   internal research notes. Every update can be linked to cases, marked
   read per user, tracked to "Implemented" and optionally shown to clients.
   ===================================================================== */
const KB = {
  TYPES: ['New Act', 'Amendment', 'Rules', 'Notification / Circular', 'Judgment', 'Practice Direction', 'Research Note'],
  ICONS: { 'New Act': 'scroll-text', 'Amendment': 'file-diff', 'Rules': 'list-ordered', 'Notification / Circular': 'megaphone', 'Judgment': 'gavel', 'Practice Direction': 'landmark', 'Research Note': 'lightbulb' },
  STATUS: ['New', 'Under Review', 'Implemented', 'Archived'],
  AUTH: ['Parliament of India', 'State Legislature', 'Supreme Court of India', 'High Court of Chhattisgarh', 'Central Government', 'State Government', 'Bar Council', 'Internal research'],
  st: { type: '', q: '', impact: '', status: '', area: '', unread: false, sort: 'new' },
  icon(t) { return this.ICONS[t] || 'file-text'; },
  all() { return DB.all('knowledge'); },
  isRead(k) { return (k.readBy || []).includes(Auth.user.id); },
  markRead(id, quiet) { const k = DB.find('knowledge', id); if (!k || this.isRead(k)) return; DB.update('knowledge', id, { readBy: (k.readBy || []).concat(Auth.user.id) }); if (!quiet) UI.toast('Marked as read'); },
  unread() { return this.all().filter(k => k.status !== 'Archived' && !this.isRead(k)); },
  effLabel(k) {
    if (!k.effectiveDate) return ''; const n = diffDays(k.effectiveDate, todayStr());
    return n > 0 ? `<span class="badge b-orange">${n} din me lagoo</span>` : `<span class="muted">Lagoo ${fmtDate(k.effectiveDate)}</span>`;
  },

  form(id, preset) {
    const ex = id ? DB.find('knowledge', id) : null; if (!guard('knowledge', ex ? 'edit' : 'create')) return;
    UI.formModal({
      title: ex ? 'Edit update' : 'Add law / rule / research update', size: 'lg', saveLabel: ex ? 'Save' : 'Add update',
      values: ex ? Object.assign({}, ex) : Object.assign({ type: 'Amendment', impact: 'Medium', status: 'New', publishedDate: todayStr(), authority: '' }, preset || {}),
      fields: [
        { section: 'What is new' },
        { name: 'title', label: 'Title', required: true, full: true, placeholder: 'e.g. Amendment to Order XXXIX CPC notified' },
        { name: 'type', label: 'Type', type: 'select', options: this.TYPES, required: true, placeholder: false },
        { name: 'impact', label: 'Impact on our practice', type: 'select', options: ['High', 'Medium', 'Low'], placeholder: false },
        { name: 'law', label: 'Act / Rule / Section', placeholder: 'e.g. Code of Civil Procedure, 1908 – Order XXXIX' },
        { name: 'authority', label: 'Issued by (court / authority)', type: 'search', options: this.AUTH.concat(M.names('courts')).filter((x, i, a) => a.indexOf(x) === i), hint: 'List se chuniye' },
        { name: 'publishedDate', label: 'Published / decided on', type: 'date', required: true },
        { name: 'effectiveDate', label: 'Effective from (lagoo tareekh)', type: 'date' },
        { name: 'summary', label: 'Short summary (2–3 lines)', type: 'textarea', rows: 3, required: true, full: true },
        { name: 'details', label: 'Details / key changes', type: 'textarea', rows: 5, full: true },
        { section: 'Research & action' },
        { name: 'actionPoints', label: 'Action points for our office (one per line)', type: 'textarea', rows: 3, full: true, placeholder: 'Templates update karein\nPending cases me application file karein' },
        { name: 'areas', label: 'Practice areas', type: 'multi', options: M.names('categories'), full: true },
        { name: 'caseIds', label: 'Affected cases', type: 'multi', options: DB.all('cases').filter(c => !['Closed'].includes(c.status)).map(c => ({ v: c.id, l: c.caseNo })), full: true },
        { name: 'status', label: 'Status', type: 'select', options: this.STATUS, placeholder: false },
        { name: 'tags', label: 'Tags (comma separated)', placeholder: 'BNS, bail, limitation' },
        { name: 'sourceUrl', label: 'Source link (Gazette / judgment PDF)', type: 'url', full: true, validate: v => !v || /^https?:\/\//.test(v) ? '' : 'Link http:// ya https:// se shuru hona chahiye' },
        { name: 'file', label: ex && ex.fileName ? `Attachment (current: ${ex.fileName})` : 'Attachment (PDF / image)', type: 'file', accept: '.pdf,image/*,.doc,.docx,.txt', full: true },
        { name: 'clientVisible', label: 'Client portal', type: 'checkbox', checkLabel: 'Clients ko bhi dikhayein (Legal Updates section me)', full: true }
      ],
      onSave: async v => {
        const file = (v.file || [])[0]; delete v.file;
        if (file) { if (file.size > 15 * 1048576) throw new Error('File 15 MB se badi hai.'); if (ex && ex.fileKey) Files.remove(ex.fileKey); v.fileKey = await Files.save(file, 'kb'); v.fileName = file.name; v.fileType = file.type; }
        if (ex) { DB.update('knowledge', id, v); Log('Record Updated', 'knowledge', id, v.title); UI.toast('Update saved'); }
        else { const r = DB.insert('knowledge', Object.assign({ readBy: [Auth.user.id] }, v)); Log('Record Created', 'knowledge', r.id, v.title); UI.toast('Knowledge update added – team ko "New" dikhega'); }
        Router.resolve();
      }
    });
  },
  async remove(id) {
    if (!guard('knowledge', 'delete')) return; const k = DB.find('knowledge', id);
    if (!await UI.confirm(`Delete <b>${esc(k.title)}</b>?`, { danger: true, ok: 'Delete' })) return;
    Files.remove(k.fileKey); DB.remove('knowledge', id); Log('Record Deleted', 'knowledge', id, k.title); UI.toast('Deleted'); Router.resolve();
  },
  shareText(k) { return `*${k.title}*\n${k.law ? k.law + '\n' : ''}${k.effectiveDate ? 'Effective: ' + fmtDate(k.effectiveDate) + '\n' : ''}\n${k.summary}\n${k.sourceUrl ? '\nSource: ' + k.sourceUrl : ''}\n– ${getSettings().firm.name}`; },
  view(id) {
    const k = DB.find('knowledge', id); if (!k) return; this.markRead(id, true);
    const cases = (k.caseIds || []).map(Q.case).filter(Boolean), pts = String(k.actionPoints || '').split('\n').map(x => x.trim()).filter(Boolean);
    const m = UI.modal({
      title: `<span class="kb-type"><i data-lucide="${this.icon(k.type)}"></i>${esc(k.type)}</span>`, size: 'lg',
      body: `<div class="kb-view imp-${(k.impact || 'low').toLowerCase()}"><h2>${esc(k.title)}</h2>
        <div class="kb-chips">${UI.badge(k.status)} <span class="badge b-${k.impact === 'High' ? 'red' : k.impact === 'Medium' ? 'orange' : 'grey'}">${esc(k.impact)} impact</span> ${(k.areas || []).map(a => `<span class="tag">${esc(a)}</span>`).join('')} ${k.clientVisible ? '<span class="badge b-blue">Client portal par visible</span>' : ''}</div>
        <div class="kv-grid">${UI.kv('Act / rule', esc(k.law))}${UI.kv('Issued by', esc(k.authority))}${UI.kv('Published', fmtDate(k.publishedDate))}${UI.kv('Effective from', k.effectiveDate ? fmtDate(k.effectiveDate) : '')}</div>
        <h4>Summary</h4><p>${esc(k.summary)}</p>
        ${k.details ? `<h4>Details</h4><div class="preview-box">${esc(k.details).replace(/\n/g, '<br>')}</div>` : ''}
        ${pts.length ? `<h4>Action points</h4><ul class="kb-pts">${pts.map(p => `<li><i data-lucide="circle-check"></i>${esc(p)}</li>`).join('')}</ul>` : ''}
        ${cases.length ? `<h4>Affected cases (${cases.length})</h4><div class="kb-cases">${cases.map(c => `<a href="#/case/${c.id}" data-close class="kb-case"><b>${esc(c.caseNo)}</b><small>${esc(Q.clientName(c.clientId))} · next ${fmtDate(c.nextHearing)}</small></a>`).join('')}</div>` : ''}
        ${k.tags ? `<p class="small muted">Tags: ${esc(k.tags)}</p>` : ''}
        <p class="small muted">Added by ${esc(k.created_by)} · ${fmtDateTime(k.created_at)} · Read by ${(k.readBy || []).length} team member(s)</p></div>`,
      footer: `${k.sourceUrl ? `<a class="btn btn-outline" href="${esc(k.sourceUrl)}" target="_blank" rel="noopener"><i data-lucide="external-link"></i> Source</a>` : ''}${k.fileKey ? `<button class="btn btn-outline" id="kb-file"><i data-lucide="paperclip"></i> ${esc(k.fileName || 'Attachment')}</button>` : ''}
        <button class="btn btn-outline" id="kb-wa"><i data-lucide="share-2"></i> WhatsApp share</button>${can('knowledge', 'edit') ? `<button class="btn btn-outline" id="kb-ed"><i data-lucide="pencil"></i> Edit</button>` : ''}${can('knowledge', 'edit') && k.status !== 'Implemented' ? `<button class="btn btn-gold" id="kb-done"><i data-lucide="check"></i> Mark implemented</button>` : '<button class="btn btn-primary" data-close>Close</button>'}`
    });
    const $ = s => m.el.querySelector(s);
    if ($('#kb-file')) $('#kb-file').onclick = () => Files.preview(k.fileKey, k.fileName, k.fileType || '');
    $('#kb-wa').onclick = () => window.open('https://wa.me/?text=' + encodeURIComponent(this.shareText(k)), '_blank', 'noopener');
    if ($('#kb-ed')) $('#kb-ed').onclick = () => { m.close(); this.form(id); };
    if ($('#kb-done')) $('#kb-done').onclick = () => { DB.update('knowledge', id, { status: 'Implemented' }); Log('Record Updated', 'knowledge', id, 'Marked implemented'); m.close(); UI.toast('Status: Implemented'); Router.resolve(); };
    m.el.addEventListener('click', e => { if (e.target.closest('.kb-case')) m.close(); });
  },
  card(k) {
    const unread = !this.isRead(k), n = (k.caseIds || []).length;
    return `<article class="kb-card imp-${(k.impact || 'low').toLowerCase()} ${unread ? 'unread' : ''}" data-kb="${k.id}" tabindex="0">
      <div class="kb-top"><span class="kb-type"><i data-lucide="${this.icon(k.type)}"></i>${esc(k.type)}</span>${unread ? '<span class="kb-new">NEW</span>' : ''}${UI.badge(k.status)}</div>
      <h3>${esc(k.title)}</h3>${k.law ? `<p class="kb-law">${esc(k.law)}</p>` : ''}
      <p class="kb-sum">${esc(k.summary || '')}</p>
      <div class="kb-foot"><span><i data-lucide="calendar"></i>${fmtDate(k.publishedDate)}</span>${this.effLabel(k)}${n ? `<span class="kb-cn"><i data-lucide="briefcase"></i>${n} case${n > 1 ? 's' : ''}</span>` : ''}${k.clientVisible ? '<span title="Client portal par visible"><i data-lucide="eye"></i></span>' : ''}</div>
    </article>`;
  },
  filtered(research) {
    const s = this.st, q = s.q.toLowerCase();
    let rows = this.all().filter(k => research ? k.type === 'Research Note' : k.type !== 'Research Note');
    if (s.type && !research) rows = rows.filter(k => k.type === s.type);
    if (s.impact) rows = rows.filter(k => k.impact === s.impact);
    if (s.status) rows = rows.filter(k => k.status === s.status); else rows = rows.filter(k => k.status !== 'Archived');
    if (s.area) rows = rows.filter(k => (k.areas || []).includes(s.area));
    if (s.unread) rows = rows.filter(k => !this.isRead(k));
    if (q) rows = rows.filter(k => [k.title, k.law, k.summary, k.details, k.tags, k.authority].join(' ').toLowerCase().includes(q));
    const imp = { High: 0, Medium: 1, Low: 2 };
    rows.sort(s.sort === 'impact' ? (a, b) => (imp[a.impact] - imp[b.impact]) || b.publishedDate.localeCompare(a.publishedDate) : s.sort === 'eff' ? (a, b) => (b.effectiveDate || '').localeCompare(a.effectiveDate || '') : (a, b) => (b.publishedDate || '').localeCompare(a.publishedDate || '') || b.created_at.localeCompare(a.created_at));
    return rows;
  },
  listView(b, research) {
    const s = this.st;
    b.innerHTML = `<div class="kb-bar"><div class="search-box"><i data-lucide="search"></i><input type="search" class="input" placeholder="Search title, act, section, tag…" value="${esc(s.q)}" data-kq></div>
      <select class="input sel-sm" data-kf="impact"><option value="">All impact</option>${['High', 'Medium', 'Low'].map(x => `<option ${s.impact === x ? 'selected' : ''}>${x}</option>`).join('')}</select>
      <select class="input sel-sm" data-kf="status"><option value="">Active (not archived)</option>${this.STATUS.map(x => `<option ${s.status === x ? 'selected' : ''}>${x}</option>`).join('')}</select>
      <select class="input sel-sm" data-kf="area"><option value="">All areas</option>${M.names('categories').map(x => `<option ${s.area === x ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select>
      <select class="input sel-sm" data-kf="sort"><option value="new" ${s.sort === 'new' ? 'selected' : ''}>Newest first</option><option value="impact" ${s.sort === 'impact' ? 'selected' : ''}>High impact first</option><option value="eff" ${s.sort === 'eff' ? 'selected' : ''}>By effective date</option></select>
      <label class="chk kb-ur"><input type="checkbox" data-ku ${s.unread ? 'checked' : ''}> Sirf unread</label></div>
      ${research ? '' : `<div class="kb-types"><button class="kb-chip ${!s.type ? 'on' : ''}" data-kt="">All</button>${this.TYPES.filter(t => t !== 'Research Note').map(t => `<button class="kb-chip ${s.type === t ? 'on' : ''}" data-kt="${esc(t)}"><i data-lucide="${this.icon(t)}"></i>${esc(t)}</button>`).join('')}</div>`}
      <div class="kb-list"></div>`;
    const draw = () => {
      const rows = this.filtered(research), el = b.querySelector('.kb-list');
      el.innerHTML = rows.length ? `<div class="kb-grid">${rows.map(k => this.card(k)).join('')}</div>` : UI.emptyState(research ? 'lightbulb' : 'library', research ? 'Koi research note nahi' : 'Koi update nahi mila', 'Filters badal kar dekhein ya naya update add karein.', can('knowledge', 'create') ? UI.btn(research ? 'Add research note' : 'Add update', 'plus', 'data-kadd', 'btn-gold') : '');
      UI.icons(); const a = el.querySelector('[data-kadd]'); if (a) a.onclick = () => this.form(null, research ? { type: 'Research Note', authority: 'Internal research', impact: 'Medium' } : null);
    };
    let tm; b.querySelector('[data-kq]').oninput = e => { clearTimeout(tm); tm = setTimeout(() => { s.q = e.target.value; draw(); }, 120); };
    b.querySelectorAll('[data-kf]').forEach(x => x.onchange = () => { s[x.dataset.kf] = x.value; draw(); });
    b.querySelector('[data-ku]').onchange = e => { s.unread = e.target.checked; draw(); };
    b.querySelectorAll('[data-kt]').forEach(x => x.onclick = () => { s.type = x.dataset.kt; b.querySelectorAll('[data-kt]').forEach(y => y.classList.toggle('on', y === x)); draw(); });
    b.addEventListener('click', e => { const c = e.target.closest('[data-kb]'); if (c) this.view(c.dataset.kb); });
    b.addEventListener('keydown', e => { const c = e.target.closest('[data-kb]'); if (c && e.key === 'Enter') this.view(c.dataset.kb); });
    draw();
  },
  impactView(b) {
    const map = {}; this.all().filter(k => k.status !== 'Archived').forEach(k => (k.caseIds || []).forEach(id => (map[id] = map[id] || []).push(k)));
    const rows = Object.keys(map).map(Q.case).filter(Boolean).sort((a, c) => (a.nextHearing || '9').localeCompare(c.nextHearing || '9'));
    b.innerHTML = rows.length ? `<div class="callout info small">Jin cases par naye kanoon / judgment ka asar hai – agli hearing se pehle inko check karein.</div><div class="kb-imp">${rows.map(c => `<div class="kb-impc"><div class="kb-ih"><a href="#/case/${c.id}"><b>${esc(c.caseNo)}</b></a>${UI.badge(c.status)}<span class="muted small">${esc(Q.clientName(c.clientId))} · next ${fmtDate(c.nextHearing)}</span></div>${map[c.id].map(k => `<button class="kb-iu" data-kb="${k.id}"><i data-lucide="${this.icon(k.type)}"></i><span>${esc(k.title)}</span>${UI.badge(k.status)}</button>`).join('')}</div>`).join('')}</div>` : UI.emptyState('briefcase', 'Koi case linked nahi', 'Update add karte samay "Affected cases" chunein.');
    b.addEventListener('click', e => { const c = e.target.closest('[data-kb]'); if (c) this.view(c.dataset.kb); });
  },
  timelineView(b) {
    const rows = this.all().slice().sort((a, c) => (c.effectiveDate || c.publishedDate || '').localeCompare(a.effectiveDate || a.publishedDate || ''));
    let last = '';
    b.innerHTML = rows.length ? `<div class="kb-tl">${rows.map(k => { const d = k.effectiveDate || k.publishedDate, y = String(d).slice(0, 4); const h = y !== last ? `<div class="kb-ty">${y}</div>` : ''; last = y; return h + `<button class="kb-tli" data-kb="${k.id}"><span class="kb-td">${fmtDate(d)}</span><span class="kb-dot imp-${(k.impact || 'low').toLowerCase()}"></span><span class="kb-tt"><b>${esc(k.title)}</b><small>${esc(k.type)} · ${esc(k.law || k.authority || '')}</small></span></button>`; }).join('')}</div>` : UI.emptyState('calendar', 'Timeline khaali hai', '');
    b.addEventListener('click', e => { const c = e.target.closest('[data-kb]'); if (c) this.view(c.dataset.kb); });
  },
  fresh(b) { const d = document.createElement('div'); b.appendChild(d); return d; },
  render(host) {
    const all = this.all(), t = todayStr(), mStart = t.slice(0, 7);
    const unread = this.unread().length, month = all.filter(k => (k.created_at || '').slice(0, 7) === mStart || (k.publishedDate || '').slice(0, 7) === mStart).length;
    const high = all.filter(k => k.impact === 'High' && !['Implemented', 'Archived'].includes(k.status)).length, upcoming = all.filter(k => k.effectiveDate && k.effectiveDate > t).length;
    host.innerHTML = UI.pageHead('Knowledge R&D', 'Naye kanoon, amendments, rules, circulars, judgments aur hamare research notes – ek jagah', (can('knowledge', 'create') ? UI.btn('Research note', 'lightbulb', 'id="kb-rn"') + UI.btn('Add update', 'plus', 'id="kb-add"', 'btn-gold') : '') + (all.length && unread ? UI.btn('Mark all read', 'check-check', 'id="kb-all"') : '')) +
      `<div class="grid g4 kb-kpis"><div class="kpi"><div class="kpi-ic k-navy"><i data-lucide="library"></i></div><div><b>${all.length}</b><span>Total updates</span></div></div><div class="kpi"><div class="kpi-ic k-red"><i data-lucide="bell-dot"></i></div><div><b>${unread}</b><span>Unread (aapke liye)</span></div></div><div class="kpi"><div class="kpi-ic k-orange"><i data-lucide="flame"></i></div><div><b>${high}</b><span>High impact – action baaki</span></div></div><div class="kpi"><div class="kpi-ic k-blue"><i data-lucide="calendar-clock"></i></div><div><b>${upcoming}</b><span>Jaldi lagoo honge</span></div></div></div><div id="kb-tabs"></div>`;
    const $ = s => host.querySelector(s);
    if ($('#kb-add')) $('#kb-add').onclick = () => this.form();
    if ($('#kb-rn')) $('#kb-rn').onclick = () => this.form(null, { type: 'Research Note', authority: 'Internal research' });
    if ($('#kb-all')) $('#kb-all').onclick = () => { this.unread().forEach(k => this.markRead(k.id, true)); UI.toast('Sab read mark ho gaye'); Router.resolve(); };
    UI.tabs($('#kb-tabs'), [
      { id: 'upd', label: 'Law Updates', icon: 'newspaper', badge: all.filter(k => k.type !== 'Research Note' && k.status !== 'Archived').length, render: b => this.listView(this.fresh(b), false) },
      { id: 'rn', label: 'Research Notes', icon: 'lightbulb', badge: all.filter(k => k.type === 'Research Note').length, render: b => this.listView(this.fresh(b), true) },
      { id: 'imp', label: 'Case Impact', icon: 'briefcase', render: b => this.impactView(this.fresh(b)) },
      { id: 'tl', label: 'Timeline', icon: 'calendar-range', render: b => this.timelineView(this.fresh(b)) }
    ], { key: 'knowledge' });
  }
};
Router.register('knowledge', host => KB.render(host));

/* related updates on the case page */
(function () {
  const base = Cases.profile.bind(Cases);
  Cases.profile = function (host, id) {
    base(host, id);
    if (!can('knowledge', 'view')) return;
    const rel = DB.all('knowledge').filter(k => (k.caseIds || []).includes(id) && k.status !== 'Archived'); if (!rel.length) return;
    const el = document.createElement('section'); el.className = 'card kb-rel';
    el.innerHTML = `<div class="card-h"><h3><i data-lucide="library"></i> Is case se jude legal updates</h3><a class="btn btn-outline btn-sm" href="#/knowledge">Knowledge R&D</a></div><div class="card-b">${rel.map(k => `<button class="kb-iu" data-kb="${k.id}"><i data-lucide="${KB.icon(k.type)}"></i><span><b>${esc(k.title)}</b><small>${esc(k.summary.slice(0, 120))}</small></span>${UI.badge(k.status)}</button>`).join('')}</div>`;
    const head = host.querySelector('.page-head, .case-head'); (head ? head.parentNode : host).insertBefore(el, head ? head.nextSibling : host.firstChild);
    el.addEventListener('click', e => { const c = e.target.closest('[data-kb]'); if (c) KB.view(c.dataset.kb); }); UI.icons();
  };
})();
