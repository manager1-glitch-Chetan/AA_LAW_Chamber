'use strict';
/* =====================================================================
   Client Portal – what a client sees after logging in with a Client ID.
   Read-only, limited to the client's own cases. Each section is shown
   only if the Client role has "view" on that module in Role Permissions.
   Staff can preview it from a client profile (#/portal/<clientId>).
   ===================================================================== */
const Portal = {
  isClient() { return !!(Auth.user && Auth.user.role === 'Client'); },
  cid(arg) {
    if (this.isClient()) return Auth.user.clientId;
    if (arg && Q.client(arg)) this._pv = arg;
    return this._pv || ((DB.all('clients').find(c => c.status !== 'Inactive') || {}).id);
  },
  cases(cid) { return DB.all('cases').filter(x => x.clientId === cid || (x.parties || []).includes(cid)); },
  rel(date) {
    if (!date) return { t: 'Tareekh tay nahi', k: 'grey' };
    const n = diffDays(date, todayStr());
    if (n === 0) return { t: 'Aaj', k: 'red' }; if (n === 1) return { t: 'Kal', k: 'orange' };
    if (n > 1) return { t: n + ' din baaki', k: n <= 7 ? 'orange' : 'blue' };
    return { t: 'Update aana baaki', k: 'grey' };
  },
  procs(caseId) { return DB.all('proceedings').filter(p => p.caseId === caseId).sort((a, b) => b.hearingDate.localeCompare(a.hearingDate)); },
  dateTile(d) { if (!d) return '<div class="pt-tile none"><b>–</b><span>No date</span></div>'; const x = new Date(d + 'T00:00:00'); return `<div class="pt-tile"><b>${x.getDate()}</b><span>${MONTHS[x.getMonth()]} ${String(x.getFullYear()).slice(2)}</span><em>${x.toLocaleDateString('en-IN', { weekday: 'short' })}</em></div>`; },

  caseCard(cs) {
    const ps = this.procs(cs.id), last = ps[0], r = this.rel(cs.nextHearing), done = ['Closed', 'Disposed'].includes(cs.status), seeP = can('proceedings', 'view'), seeD = can('documents', 'view');
    const docs = seeD ? Documents.latest().filter(d => d.caseId === cs.id) : [];
    const steps = [['Filed', fmtDate(cs.filingDate), true], ['Hearings', ps.length + ' ho chuki', ps.length > 0], ['Next date', done ? '—' : fmtDate(cs.nextHearing), !!cs.nextHearing && !done], ['Result', done ? cs.status : 'Pending', done]];
    return `<article class="pt-case ${done ? 'done' : ''}">
      <header><span class="pt-cno">${esc(cs.caseNo)}</span>${UI.badge(cs.status)}</header>
      <h3>${esc(cs.title)}</h3>
      <div class="pt-meta"><span><i data-lucide="landmark"></i>${esc(cs.court)}</span><span><i data-lucide="user"></i>${esc(cs.advocate || '—')}</span>${cs.cnr ? `<span><i data-lucide="hash"></i>CNR ${esc(cs.cnr)}</span>` : ''}</div>
      <div class="pt-two">
        <div class="pt-box next k-${r.k}"><small>Agli tareekh (next hearing)</small><b>${done ? '—' : fmtDate(cs.nextHearing)}</b><em class="badge b-${r.k}">${done ? 'Case ' + esc(cs.status) : r.t}</em><span>${esc(cs.nextHearingPurpose || '')}</span></div>
        <div class="pt-box"><small>Pichli tareekh par kya hua</small><b>${last ? fmtDate(last.hearingDate) : '—'}</b><span>${seeP ? esc(last ? last.outcome || last.details || '' : 'Abhi tak koi hearing record nahi hui.') : '<i class="muted">Details office se poochein</i>'}</span></div>
      </div>
      <ol class="pt-steps">${steps.map(s => `<li class="${s[2] ? 'on' : ''}"><i></i><b>${s[0]}</b><small>${esc(s[1])}</small></li>`).join('')}</ol>
      ${(seeP && ps.length) || docs.length ? `<button class="pt-more-btn" data-more><span>Poori history ${seeP ? `(${ps.length} hearings)` : ''}${docs.length ? ` · ${docs.length} documents` : ''}</span><i data-lucide="chevron-down"></i></button>
      <div class="pt-more hidden">${seeP ? `<ul class="pt-tl">${ps.map(p => `<li><span class="dot"></span><div><b>${fmtDate(p.hearingDate)} · ${esc(p.type || 'Hearing')}</b><p>${esc(p.outcome || '')}</p>${p.nextDate ? `<small>Next date: ${fmtDate(p.nextDate)}${p.nextPurpose ? ' – ' + esc(p.nextPurpose) : ''}</small>` : ''}</div></li>`).join('')}</ul>` : ''}
        ${docs.length ? `<div class="pt-docs">${docs.map(d => this.docRow(d)).join('')}</div>` : ''}</div>` : ''}
    </article>`;
  },
  docRow(d) { return `<div class="pt-doc"><span class="pt-dic"><i data-lucide="file-text"></i></span><div><b>${esc(d.name)}</b><small>${esc(d.category)} · ${fmtDate(d.uploadDate || (d.created_at || '').slice(0, 10))}${d.caseId ? ' · ' + esc(Q.caseNo(d.caseId)) : ''}</small></div>${d.fileKey ? `<button class="btn-icon" title="Download" data-dl="${esc(d.fileKey)}" data-n="${esc(d.fileName || d.name)}"><i data-lucide="download"></i></button>` : ''}</div>`; },

  render(host, arg) {
    const isC = this.isClient();
    const tabArg = isC ? arg : '';
    const cid = this.cid(isC ? '' : arg), c = Q.client(cid), f = getSettings().firm;
    document.title = 'Client Portal · ' + f.name; const tt = document.getElementById('top-title'); if (tt) tt.textContent = isC ? 'Mera Case Portal' : 'Client Portal (preview)';
    if (!c) { host.innerHTML = UI.emptyState('user-x', 'Client linked nahi hai', 'Aapka login kisi client record se linked nahi hai. Kripya office se sampark karein.'); return; }
    const cs = this.cases(cid), live = cs.filter(x => !['Closed', 'Disposed'].includes(x.status)), t = todayStr();
    const next = live.filter(x => x.nextHearing && x.nextHearing >= t).sort((a, b) => a.nextHearing.localeCompare(b.nextHearing))[0];
    const invs = DB.all('invoices').filter(i => i.clientId === cid && !['Draft', 'Cancelled'].includes(i.status)).map(i => Inv.rowOf(i));
    const out = round2(invs.reduce((s, i) => s + i.out, 0)), seeBill = can('invoicing', 'view') || can('payments', 'view');
    const docs = can('documents', 'view') ? Documents.latest().filter(d => d.clientId === cid || cs.some(x => x.id === d.caseId)) : [];
    const r = next ? this.rel(next.nextHearing) : null;
    const preview = isC ? '' : `<div class="callout info pt-pv"><i data-lucide="monitor-smartphone"></i><span><b>Preview:</b> client login karne par use bilkul aisa dikhega.</span><select class="input sel-sm" id="pt-sel">${DB.all('clients').map(x => `<option value="${x.id}" ${x.id === cid ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></div>`;
    host.innerHTML = preview + `<section class="pt-hero">
        <div class="pt-hi"><small>Namaste,</small><h1>${esc(c.name)}</h1><p>Client ID ${esc(c.id)}${c.mobile ? ' · ' + esc(c.mobile) : ''}</p></div>
        <div class="pt-nextcard">${next ? `${this.dateTile(next.nextHearing)}<div><small>Aapki agli hearing</small><b>${esc(next.caseNo)}</b><span>${esc(next.court)}</span><em class="badge b-${r.k}">${r.t}</em></div>` : `<div class="pt-tile none"><b><i data-lucide="calendar-check"></i></b></div><div><small>Agli hearing</small><b>Koi upcoming hearing nahi</b><span>Nayi tareekh aate hi yahan dikhegi</span></div>`}</div>
      </section>
      <div class="pt-stats"><div><b>${live.length}</b><span>Active cases</span></div><div><b>${cs.length - live.length}</b><span>Closed / disposed</span></div>${can('documents', 'view') ? `<div><b>${docs.length}</b><span>Documents</span></div>` : ''}${seeBill ? `<div class="${out ? 'due' : ''}"><b>${fmtINR(out)}</b><span>Baaki fees</span></div>` : ''}</div>
      <div id="pt-tabs"></div>`;
    const sel = host.querySelector('#pt-sel'); if (sel) sel.onchange = () => { location.hash = '#/portal/' + sel.value; };
    const tabs = [{ id: 'cases', label: 'Mere Cases', icon: 'briefcase', badge: cs.length, render: b => this.tabCases(b, cs) }];
    if (can('calendar', 'view')) tabs.push({ id: 'hearings', label: 'Hearings', icon: 'calendar-days', render: b => this.tabHearings(b, cs) });
    if (can('documents', 'view')) tabs.push({ id: 'docs', label: 'Documents', icon: 'folder-open', badge: docs.length, render: b => this.tabDocs(b, docs) });
    if (seeBill) tabs.push({ id: 'bills', label: 'Bills & Payments', icon: 'indian-rupee', render: b => this.tabBills(b, cid, invs, out) });
    if (can('knowledge', 'view')) tabs.push({ id: 'updates', label: 'Legal Updates', icon: 'library', render: b => this.tabUpdates(b, cs) });
    tabs.push({ id: 'contact', label: 'Contact', icon: 'phone', render: b => this.tabContact(b, cs) });
    UI.tabs(host.querySelector('#pt-tabs'), tabs, isC ? { active: tabArg || 'cases' } : { key: 'portal' });
    host.querySelector('#pt-tabs').addEventListener('click', e => {
      const m = e.target.closest('[data-more]'); if (m) { const box = m.nextElementSibling; box.classList.toggle('hidden'); m.classList.toggle('open'); return; }
      const dl = e.target.closest('[data-dl]'); if (dl) Files.download(dl.dataset.dl, dl.dataset.n);
    });
    document.querySelectorAll('#bottom-nav [data-pt]').forEach(a => a.classList.toggle('active', a.dataset.pt === (tabArg || 'cases')));
  },
  tabCases(b, cs) {
    const order = cs.slice().sort((a, b2) => (['Closed', 'Disposed'].includes(a.status) - ['Closed', 'Disposed'].includes(b2.status)) || (a.nextHearing || '9').localeCompare(b2.nextHearing || '9'));
    b.innerHTML = cs.length ? `<div class="pt-cases">${order.map(x => this.caseCard(x)).join('')}</div>` : UI.emptyState('briefcase', 'Koi case nahi', 'Aapke naam par abhi koi case registered nahi hai.');
  },
  tabHearings(b, cs) {
    const t = todayStr(), ids = cs.map(c => c.id);
    let up = DB.all('hearings').filter(h => ids.includes(h.caseId) && h.status === 'Scheduled' && h.date >= t).map(h => ({ date: h.date, purpose: h.purpose, c: Q.case(h.caseId) }));
    cs.filter(c => c.nextHearing && c.nextHearing >= t && !up.some(u => u.c.id === c.id && u.date === c.nextHearing)).forEach(c => up.push({ date: c.nextHearing, purpose: c.nextHearingPurpose, c }));
    up.sort((a, b2) => a.date.localeCompare(b2.date));
    const past = can('proceedings', 'view') ? DB.all('proceedings').filter(p => ids.includes(p.caseId)).sort((a, b2) => b2.hearingDate.localeCompare(a.hearingDate)).slice(0, 12) : [];
    const row = (d, title, sub, extra) => `<div class="pt-hrow">${this.dateTile(d)}<div><b>${title}</b><span>${sub}</span>${extra || ''}</div></div>`;
    b.innerHTML = `<div class="grid g2"><div class="card"><div class="card-h"><h3><i data-lucide="calendar-clock"></i> Aane wali hearings</h3><span class="badge b-blue">${up.length}</span></div><div class="card-b">${up.length ? up.map(x => { const r = this.rel(x.date); return row(x.date, esc(x.c.caseNo) + ' · ' + esc(x.c.court), esc(x.purpose || 'As listed'), `<em class="badge b-${r.k}">${r.t}</em>`); }).join('') : '<p class="muted">Koi upcoming hearing nahi.</p>'}</div></div>
      ${can('proceedings', 'view') ? `<div class="card"><div class="card-h"><h3><i data-lucide="history"></i> Pichli hearings – kya hua</h3></div><div class="card-b">${past.length ? past.map(p => row(p.hearingDate, esc(Q.caseNo(p.caseId)) + ' · ' + esc(p.type || ''), esc(p.outcome || ''), p.nextDate ? `<small class="muted">Next: ${fmtDate(p.nextDate)}</small>` : '')).join('') : '<p class="muted">Abhi koi record nahi.</p>'}</div></div>` : ''}</div>`;
  },
  tabDocs(b, docs) {
    b.innerHTML = docs.length ? `<div class="card"><div class="card-b pt-docs">${docs.sort((a, c) => (c.created_at || '').localeCompare(a.created_at || '')).map(d => this.docRow(d)).join('')}</div></div><p class="muted small">Note: file download tabhi hoga jab file is device par uploaded ho. Kisi document ki copy ke liye office se WhatsApp par maang sakte hain.</p>` : UI.emptyState('folder-open', 'Koi document nahi', 'Aapke cases ke documents yahan dikhenge.');
  },
  tabBills(b, cid, invs, out) {
    const f = getSettings().firm, pays = can('payments', 'view') ? DB.all('payments').filter(p => p.clientId === cid && p.status === 'Valid').sort((a, c) => c.date.localeCompare(a.date)) : [];
    const upi = f.upi && out > 0 ? `upi://pay?pa=${encodeURIComponent(f.upi)}&pn=${encodeURIComponent(f.name)}&am=${out.toFixed(2)}&cu=INR` : '';
    b.innerHTML = `<div class="pt-billsum"><div><span>Total billed</span><b>${fmtINR(invs.reduce((s, i) => s + i.total, 0))}</b></div><div><span>Paid</span><b>${fmtINR(invs.reduce((s, i) => s + i.paid, 0))}</b></div><div class="due"><span>Baaki</span><b>${fmtINR(out)}</b></div>${upi ? `<a class="btn btn-gold" href="${upi}"><i data-lucide="smartphone"></i> UPI se pay karein</a>` : ''}</div>
      ${can('invoicing', 'view') ? `<h4 class="pt-h4">Invoices</h4><div class="pt-list">${invs.length ? invs.map(i => `<div class="pt-li"><div><b>${esc(i.number)}</b><small>${fmtDate(i.date)}${i.caseId ? ' · ' + esc(Q.caseNo(i.caseId)) : ''} · due ${fmtDate(i.dueDate)}</small></div><div class="r"><b>${fmtINR(i.total)}</b>${UI.badge(i.st)}${i.out ? `<small class="due">Baaki ${fmtINR(i.out)}</small>` : ''}</div></div>`).join('') : '<p class="muted">Koi invoice nahi.</p>'}</div>` : ''}
      ${can('payments', 'view') ? `<h4 class="pt-h4">Payment receipts</h4><div class="pt-list">${pays.length ? pays.map(p => `<div class="pt-li"><div><b>${esc(p.receiptNo)}</b><small>${fmtDate(p.date)} · ${esc(p.mode || '')}</small></div><div class="r"><b class="ok">${fmtINR(p.amount)}</b></div></div>`).join('') : '<p class="muted">Koi payment record nahi.</p>'}</div>` : ''}`;
  },
  tabUpdates(b, cs) {
    const ids = cs.map(c => c.id), list = DB.all('knowledge').filter(k => k.clientVisible && k.status !== 'Archived').sort((a, c) => (c.publishedDate || '').localeCompare(a.publishedDate || ''));
    b.innerHTML = list.length ? `<div class="kb-grid">${list.map(k => `<div class="kb-card imp-${(k.impact || 'Low').toLowerCase()}"><div class="kb-top"><span class="kb-type"><i data-lucide="${KB.icon(k.type)}"></i>${esc(k.type)}</span>${(k.caseIds || []).some(x => ids.includes(x)) ? '<span class="badge b-orange">Aapke case se juda</span>' : ''}</div><h3>${esc(k.title)}</h3><p class="kb-law">${esc(k.law || '')}</p><p class="kb-sum">${esc(k.summary || '')}</p><div class="kb-foot"><span>${k.effectiveDate ? 'Lagoo: ' + fmtDate(k.effectiveDate) : 'Published ' + fmtDate(k.publishedDate)}</span></div></div>`).join('')}</div><p class="muted small">Ye general jaankari hai. Apne case par asar ke liye apne advocate se baat karein.</p>` : UI.emptyState('library', 'Abhi koi update nahi', 'Naye kanoon / niyam jo aapke liye zaroori honge, yahan dikhenge.');
  },
  tabContact(b, cs) {
    const f = getSettings().firm, ph = String(f.phone || '').replace(/\D/g, ''), advs = uniq(cs.map(c => c.advocate).filter(Boolean));
    const msg = encodeURIComponent(`Namaste, main ${Auth.user.role === 'Client' ? Auth.user.name : 'client'} bol raha/rahi hoon. Mere case ke baare me jaankari chahiye.`);
    b.innerHTML = `<div class="grid g2"><div class="card pt-contact"><div class="card-b"><img src="${f.logo || BRAND.emblem}" alt="" class="pt-logo"><h3>${esc(f.name)}</h3><p class="muted">${esc(f.proprietor || '')}</p><p>${esc(f.address || '')}</p>
      <div class="pt-cbtns">${ph ? `<a class="btn btn-primary" href="tel:+${ph}"><i data-lucide="phone"></i> Call</a><a class="btn btn-wa" href="https://wa.me/${ph}?text=${msg}" target="_blank" rel="noopener"><i data-lucide="message-circle"></i> WhatsApp</a>` : ''}${f.email ? `<a class="btn btn-outline" href="mailto:${esc(f.email)}"><i data-lucide="mail"></i> Email</a>` : ''}</div></div></div>
      <div class="card"><div class="card-h"><h3>Aapke advocate</h3></div><div class="card-b">${advs.length ? `<ul class="list">${advs.map(a => `<li><span><b>${esc(a)}</b><small>${cs.filter(c => c.advocate === a).map(c => esc(c.caseNo)).join(', ')}</small></span></li>`).join('')}</ul>` : '<p class="muted">—</p>'}</div></div></div>`;
  }
};
Router.register('portal', (host, arg) => Portal.render(host, arg), { mod: 'cases', nav: 'portal' });

/* ---------- client-only shell: sidebar, bottom nav, routing lock, notifications ---------- */
(function () {
  const baseResolve = Router.resolve.bind(Router);
  Router.resolve = function () {
    if (Portal.isClient() && !/^#\/portal(\/|$)/.test(location.hash)) { location.replace('#/portal'); return; }
    return baseResolve();
  };
  const baseStart = App.start.bind(App);
  App.start = function () { document.getElementById('app').classList.toggle('is-client', Portal.isClient()); baseStart(); };
  const baseBuild = Nav.build.bind(Nav);
  Nav.build = function () {
    if (!Portal.isClient()) return baseBuild();
    const f = getSettings().firm, items = [['portal', 'briefcase', 'Mere Cases', 'cases'], ['portal/hearings', 'calendar-days', 'Hearings', 'hearings', 'calendar'], ['portal/docs', 'folder-open', 'Documents', 'docs', 'documents'], ['portal/bills', 'indian-rupee', 'Bills & Payments', 'bills', 'invoicing'], ['portal/updates', 'library', 'Legal Updates', 'updates', 'knowledge'], ['portal/contact', 'phone', 'Contact Office', 'contact']]
      .filter(x => !x[4] || can(x[4], 'view') || (x[4] === 'invoicing' && can('payments', 'view')));
    document.getElementById('sidebar').innerHTML = `<div class="brand">${App.logoHtml()}<div class="brand-text"><b>${esc(f.name)}</b><small>Client Portal</small></div></div><nav>${items.map(x => `<a href="#/${x[0]}" data-pt="${x[3]}"><i data-lucide="${x[1]}"></i><span>${x[2]}</span></a>`).join('')}</nav>`;
    document.getElementById('sidebar').onclick = e => { if (e.target.closest('a')) document.getElementById('app').classList.remove('nav-open'); };
    UI.icons();
  };
  App.buildSidebar = () => Nav.build();
  const baseBottom = App.buildBottomNav.bind(App);
  App.buildBottomNav = function () {
    if (!Portal.isClient()) return baseBottom();
    const it = [['portal', 'briefcase', 'Cases', 'cases'], ['portal/hearings', 'calendar-days', 'Hearings', 'hearings', 'calendar'], ['portal/docs', 'folder-open', 'Docs', 'docs', 'documents'], ['portal/bills', 'indian-rupee', 'Bills', 'bills', 'invoicing'], ['portal/contact', 'phone', 'Contact', 'contact']].filter(x => !x[4] || can(x[4], 'view'));
    document.getElementById('bottom-nav').innerHTML = it.map(x => `<a href="#/${x[0]}" data-pt="${x[3]}"><i data-lucide="${x[1]}"></i><span>${x[2]}</span></a>`).join('');
    UI.icons();
  };
  /* sidebar highlight for portal sub-tabs */
  window.addEventListener('hashchange', () => { if (!Portal.isClient()) return; const t = (location.hash.split('/')[2] || 'cases'); document.querySelectorAll('#sidebar [data-pt]').forEach(a => a.classList.toggle('active', a.dataset.pt === t)); });

  const baseCompute = Notif.compute.bind(Notif);
  Notif.compute = function () {
    if (!Portal.isClient()) return baseCompute();
    const cid = Auth.user.clientId, cs = Portal.cases(cid), ids = cs.map(c => c.id), t = todayStr(), out = [], weekAgo = addDays(t, -7);
    cs.forEach(c => { if (!c.nextHearing || ['Closed', 'Disposed'].includes(c.status)) return; const n = diffDays(c.nextHearing, t); if (n >= 0 && n <= 7) out.push({ key: `pc-${c.id}-${c.nextHearing}`, ic: 'gavel', col: n <= 1 ? 'red' : 'orange', title: n === 0 ? 'Aaj aapki hearing hai' : n === 1 ? 'Kal aapki hearing hai' : `Hearing ${n} din me`, text: `${c.caseNo} · ${fmtDate(c.nextHearing)} · ${c.court}`, link: '#/portal/hearings', date: c.nextHearing, pr: 1 }); });
    if (can('proceedings', 'view')) DB.all('proceedings').filter(p => ids.includes(p.caseId) && (p.timestamp || '').slice(0, 10) >= weekAgo).forEach(p => out.push({ key: `pp-${p.id}`, ic: 'file-text', col: 'green', title: 'Case update', text: `${Q.caseNo(p.caseId)} · ${p.outcome || ''}`.slice(0, 110), link: '#/portal', date: p.timestamp.slice(0, 10), pr: 2 }));
    if (can('invoicing', 'view')) DB.all('invoices').filter(i => i.clientId === cid && Inv.outstanding(i) > 0).forEach(i => out.push({ key: `pi-${i.id}-${monthKey(t)}`, ic: 'indian-rupee', col: 'orange', title: 'Fees baaki', text: `${i.number} · ${fmtINR(Inv.outstanding(i))}`, link: '#/portal/bills', date: i.dueDate, pr: 3 }));
    if (can('knowledge', 'view')) DB.all('knowledge').filter(k => k.clientVisible && (k.created_at || '').slice(0, 10) >= addDays(t, -30)).forEach(k => out.push({ key: `pk-${k.id}`, ic: 'library', col: 'blue', title: 'Naya legal update', text: k.title, link: '#/portal/updates', date: k.publishedDate, pr: 4 }));
    return out.sort((a, b) => a.pr - b.pr);
  };
})();
