'use strict';
/* =====================================================================
   Business report – what got done and what is pending for any period
   (Today / Yesterday / 7 days / This month / Last month / Custom).
   Shown on the dashboard with date filters; full report can be printed
   or shared on WhatsApp. Also used by the AI assistant.
   ===================================================================== */
const BizReport = {
  period: 'today', from: '', to: '',
  PERIODS: [['today', 'Aaj'], ['yesterday', 'Kal (beeta)'], ['week', 'Last 7 din'], ['month', 'Is mahine'], ['lastmonth', 'Pichla mahina'], ['custom', 'Custom']],
  range(p) {
    const t = todayStr(), d = new Date(t + 'T00:00:00');
    switch (p || this.period) {
      case 'yesterday': return [addDays(t, -1), addDays(t, -1)];
      case 'week': return [addDays(t, -6), t];
      case 'month': return [t.slice(0, 8) + '01', t];
      case 'lastmonth': { const a = new Date(d.getFullYear(), d.getMonth() - 1, 1), b = new Date(d.getFullYear(), d.getMonth(), 0); return [toStr(a), toStr(b)]; }
      case 'custom': return [this.from || t, this.to || t];
      default: return [t, t];
    }
  },
  label(from, to) { return from === to ? (from === todayStr() ? 'Aaj · ' : from === addDays(todayStr(), -1) ? 'Kal · ' : '') + fmtDate(from) : `${fmtDate(from)} – ${fmtDate(to)}`; },

  build(from, to) {
    const t = todayStr(), inP = s => { s = String(s || '').slice(0, 10); return s && s >= from && s <= to; }, staff = DB.staff().filter(u => u.active !== false);
    const live = c => !['Closed', 'Disposed'].includes(c.status), R = { from, to, label: this.label(from, to), done: [], pending: [], kpi: {} };
    const sec = (arr, key, mod, icon, title, items, opts) => { if (mod && !can(mod, 'view')) return; arr.push(Object.assign({ key, icon, title, items, count: items.length }, opts || {})); };
    /* ---------------- done ---------------- */
    const procs = DB.all('proceedings').filter(p => inP(p.hearingDate)).sort((a, b) => a.hearingDate.localeCompare(b.hearingDate));
    sec(R.done, 'procs', 'proceedings', 'gavel', 'Hearings attended / proceedings recorded', procs.map(p => ({ t: `${Q.caseNo(p.caseId)} – ${p.type || 'Hearing'}`, s: `${fmtDate(p.hearingDate)} · ${p.outcome || ''}${p.nextDate ? ' · Next ' + fmtDate(p.nextDate) : ''}`, h: '#/case/' + p.caseId })));
    const newCases = DB.all('cases').filter(c => inP(c.created_at));
    sec(R.done, 'cases', 'cases', 'briefcase', 'Naye cases registered', newCases.map(c => ({ t: `${c.caseNo} – ${c.title}`, s: `${Q.clientName(c.clientId)} · ${c.court}`, h: '#/case/' + c.id })));
    const newCl = DB.all('clients').filter(c => inP(c.regDate || c.created_at));
    sec(R.done, 'clients', 'clients', 'user-plus', 'Naye clients', newCl.map(c => ({ t: c.name, s: `${c.id} · ${c.mobile || ''}`, h: '#/client/' + c.id })));
    const tDone = DB.all('tasks').filter(k => k.status === 'Completed' && inP(k.completedAt || k.updated_at));
    sec(R.done, 'tasks', 'tasks', 'circle-check', 'Tasks completed', tDone.map(k => ({ t: k.title, s: `${k.assignedTo}${k.caseId ? ' · ' + Q.caseNo(k.caseId) : ''}`, h: '#/tasks' })));
    const pays = DB.all('payments').filter(p => p.status === 'Valid' && inP(p.date)), coll = round2(pays.reduce((s, p) => s + num(p.amount), 0));
    sec(R.done, 'pays', 'payments', 'indian-rupee', 'Payments received', pays.map(p => ({ t: `${Q.clientName(p.clientId)} – ${fmtINR(p.amount)}`, s: `${p.receiptNo} · ${fmtDate(p.date)} · ${p.mode || ''}`, h: '#/payments/' + p.id })), { amount: coll });
    const invs = DB.all('invoices').filter(i => inP(i.date) && !['Draft', 'Cancelled'].includes(i.status)), billed = round2(invs.reduce((s, i) => s + num(i.total), 0));
    sec(R.done, 'invs', 'invoicing', 'file-text', 'Invoices issued', invs.map(i => ({ t: `${i.number} – ${fmtINR(i.total)}`, s: `${Q.clientName(i.clientId)} · ${fmtDate(i.date)}`, h: '#/invoicing/' + i.id })), { amount: billed });
    const qts = DB.all('quotations').filter(q => inP(q.date));
    sec(R.done, 'qts', 'quotations', 'file-signature', 'Quotations banaye', qts.map(q => ({ t: `${q.number} – ${q.subject}`, s: `${q.clientId ? Q.clientName(q.clientId) : q.prospectName || ''} · ${q.status}`, h: '#/quotations/' + q.id })));
    const docs = DB.all('documents').filter(d => inP(d.created_at));
    sec(R.done, 'docs', 'documents', 'folder-up', 'Documents uploaded', docs.map(d => ({ t: d.name, s: `${Q.caseNo(d.caseId)} · ${d.category}`, h: '#/case/' + d.caseId })));
    const msgs = DB.all('messages').filter(m => inP(m.at)), out = msgs.filter(m => m.dir !== 'in'), inc = msgs.filter(m => m.dir === 'in');
    sec(R.done, 'wa', 'whatsapp', 'message-circle', 'WhatsApp messages bheje', out.map(m => ({ t: Q.clientName(m.clientId), s: `${(getSettings().waTemplates[m.template] || {}).name || 'Custom'} · ${fmtDateTime(m.at)} · ${m.by || ''}`, h: '#/whatsapp' })), { extra: inc.length ? inc.length + ' replies aaye' : '' });
    const kb = DB.all('knowledge').filter(k => inP(k.created_at));
    sec(R.done, 'kb', 'knowledge', 'library', 'Knowledge updates add kiye', kb.map(k => ({ t: k.title, s: k.type, h: '#/knowledge' })));
    const ck = DB.all('checklists').filter(r => inP(r.date)), ckT = ck.reduce((s, r) => s + r.items.length, 0), ckD = ck.reduce((s, r) => s + r.items.filter(i => i.done).length, 0);
    const att = DB.all('attendance').filter(a => inP(a.date)), pres = att.filter(a => ['Present', 'Half Day'].includes(a.status));
    /* ---------------- pending (as on today) ---------------- */
    const hs = (typeof Tracker !== 'undefined' ? Tracker.entries() : []).filter(x => x.status === 'Scheduled');
    const missed = hs.filter(x => x.date < t).sort((a, b) => a.date.localeCompare(b.date));
    sec(R.pending, 'missed', 'cases', 'triangle-alert', 'Hearing nikal gayi – proceeding update baaki', missed.map(x => ({ t: `${x.c.caseNo} – ${x.c.title}`, s: `Listed ${fmtDate(x.date)} · ${x.c.advocate || ''}`, h: '#/case/' + x.c.id, k: 'red' })));
    const upto = to < t ? t : to, upc = hs.filter(x => x.date >= t && x.date <= addDays(upto, 7)).sort((a, b) => a.date.localeCompare(b.date));
    sec(R.pending, 'upcoming', 'calendar', 'calendar-clock', 'Aane wali hearings (7 din)', upc.map(x => ({ t: `${fmtDate(x.date)} · ${x.c.caseNo}`, s: `${Q.clientName(x.c.clientId)} · ${x.c.court} · ${x.purpose || ''}`, h: '#/case/' + x.c.id, k: x.date === t ? 'red' : x.date === addDays(t, 1) ? 'orange' : '' })));
    const tOpen = DB.all('tasks').filter(k => k.status !== 'Completed').sort((a, b) => (a.dueDate || '9').localeCompare(b.dueDate || '9'));
    sec(R.pending, 'tasks', 'tasks', 'list-checks', 'Pending tasks', tOpen.map(k => ({ t: k.title, s: `${k.assignedTo} · due ${fmtDate(k.dueDate)}${k.caseId ? ' · ' + Q.caseNo(k.caseId) : ''}`, h: '#/tasks', k: Tasks.eff(k) === 'Overdue' ? 'red' : '' })), { extra: tOpen.filter(k => Tasks.eff(k) === 'Overdue').length + ' overdue' });
    const osInv = DB.all('invoices').filter(i => Inv.outstanding(i) > 0).sort((a, b) => Inv.outstanding(b) - Inv.outstanding(a)), os = round2(osInv.reduce((s, i) => s + Inv.outstanding(i), 0));
    sec(R.pending, 'fees', 'invoicing', 'hourglass', 'Fees outstanding', osInv.map(i => ({ t: `${Q.clientName(i.clientId)} – ${fmtINR(Inv.outstanding(i))}`, s: `${i.number} · due ${fmtDate(i.dueDate)}`, h: '#/invoicing/' + i.id, k: Inv.isOverdue(i) ? 'red' : '' })), { amount: os });
    const noDate = DB.all('cases').filter(c => live(c) && !c.nextHearing);
    sec(R.pending, 'nodate', 'cases', 'calendar-x2', 'Active cases – next date set nahi', noDate.map(c => ({ t: `${c.caseNo} – ${c.title}`, s: Q.clientName(c.clientId), h: '#/case/' + c.id })));
    let pd = []; try { pd = Documents.pending(); } catch (e) { /* ignore */ }
    sec(R.pending, 'pdocs', 'documents', 'folder-x', 'Zaroori documents missing', pd.map(x => ({ t: x.c.caseNo, s: 'Missing: ' + x.miss.join(', '), h: '#/case/' + x.c.id })));
    const qPend = DB.all('quotations').filter(q => q.status === 'Sent');
    sec(R.pending, 'qts', 'quotations', 'file-signature', 'Quotations – client ka jawab baaki', qPend.map(q => ({ t: `${q.number} – ${q.subject}`, s: q.clientId ? Q.clientName(q.clientId) : q.prospectName || '', h: '#/quotations/' + q.id })));
    const unread = DB.all('messages').filter(m => m.dir === 'in' && !m.readAt), cmp = DB.all('campaigns').reduce((s, c) => s + (c.recipients || []).filter(r => r.status === 'Pending').length, 0);
    sec(R.pending, 'wa', 'whatsapp', 'message-circle', 'WhatsApp – reply / bhejna baaki', unread.map(m => ({ t: Q.clientName(m.clientId) + ' ne reply kiya', s: m.text.slice(0, 80), h: '#/whatsapp' })), { extra: cmp ? cmp + ' campaign messages pending' : '' });
    const ckToday = DB.all('checklists').filter(r => r.date === t), ckLeft = ckToday.reduce((s, r) => s + r.items.filter(i => !i.done).length, 0);
    sec(R.pending, 'ck', 'checklist', 'clipboard-check', 'Aaj ki checklist – items baaki', ckToday.filter(r => r.items.some(i => !i.done)).map(r => ({ t: (DB.find('users', r.userId) || {}).name || r.userId, s: `${r.title} · ${r.items.filter(i => !i.done).length} baaki`, h: '#/checklist' })), { count: ckLeft });
    const notIn = staff.filter(u => !DB.all('attendance').some(a => a.userId === u.id && a.date === t));
    sec(R.pending, 'att', 'attendance', 'user-x', 'Aaj check-in nahi hua', notIn.map(u => ({ t: u.name, s: u.role, h: '#/attendance' })));
    R.kpi = { procs: procs.length, newCases: newCases.length, newClients: newCl.length, tasksDone: tDone.length, collected: coll, billed, docs: docs.length, waOut: out.length, waIn: inc.length, ckPct: ckT ? Math.round(ckD * 100 / ckT) : null, attPct: att.length ? Math.round(pres.length * 100 / Math.max(att.length, 1)) : null, missed: missed.length, upcoming: upc.length, tasksOpen: tOpen.length, overdue: tOpen.filter(k => Tasks.eff(k) === 'Overdue').length, outstanding: os, noDate: noDate.length, unread: unread.length };
    return R;
  },
  text(R) {
    const k = R.kpi, f = getSettings().firm.name, L = [];
    L.push(`*${f} – Business Report*`, `_${R.label}_`, '', '*✅ Kaam hua*');
    R.done.filter(s => s.count || s.amount).forEach(s => L.push(`• ${s.title}: ${s.count}${s.amount ? ' (' + fmtINR(s.amount) + ')' : ''}`));
    if (!R.done.some(s => s.count)) L.push('• Is period me koi entry nahi');
    L.push('', '*⏳ Pending*');
    R.pending.filter(s => s.count || s.amount).forEach(s => L.push(`• ${s.title}: ${s.count}${s.amount ? ' (' + fmtINR(s.amount) + ')' : ''}`));
    return L.join('\n');
  },
  sectionHtml(s, open) {
    return `<details class="br-sec" ${open ? 'open' : ''}><summary><span class="br-si"><i data-lucide="${s.icon}"></i></span><b>${esc(s.title)}</b>${s.extra ? `<small>${esc(s.extra)}</small>` : ''}${s.amount ? `<em class="br-amt">${fmtINR(s.amount)}</em>` : ''}<span class="br-c">${s.count}</span></summary>
      ${s.items.length ? `<ul>${s.items.slice(0, 40).map(i => `<li class="${i.k ? 'k-' + i.k : ''}"><a href="${i.h}" data-close><b>${esc(i.t)}</b><small>${esc(i.s)}</small></a></li>`).join('')}${s.items.length > 40 ? `<li class="muted">+${s.items.length - 40} aur</li>` : ''}</ul>` : '<p class="muted small">Kuch nahi.</p>'}</details>`;
  },
  open(from, to) {
    if (!from) [from, to] = this.range(); const R = this.build(from, to), k = R.kpi;
    const m = UI.modal({
      title: `<i data-lucide="file-bar-chart"></i> Business report · ${esc(R.label)}`, size: 'xl',
      body: `<div class="br-full">${this.tiles(R)}<div class="br-cols"><div><h4 class="br-h ok"><i data-lucide="circle-check-big"></i> Kaam hua</h4>${R.done.map(s => this.sectionHtml(s, s.count > 0 && s.count <= 8)).join('')}</div>
        <div><h4 class="br-h pend"><i data-lucide="hourglass"></i> Pending</h4>${R.pending.map(s => this.sectionHtml(s, s.count > 0 && s.count <= 6 && ['missed', 'upcoming', 'tasks'].includes(s.key))).join('')}</div></div></div>`,
      footer: `<button class="btn btn-outline" id="br-copy"><i data-lucide="copy"></i> Copy</button><button class="btn btn-wa" id="br-wa"><i data-lucide="message-circle"></i> WhatsApp</button><button class="btn btn-primary" id="br-print"><i data-lucide="printer"></i> Print / PDF</button>`
    });
    m.el.addEventListener('click', e => { if (e.target.closest('.br-sec a')) m.close(); });
    m.el.querySelector('#br-wa').onclick = () => window.open('https://wa.me/?text=' + encodeURIComponent(this.text(R)), '_blank', 'noopener');
    m.el.querySelector('#br-copy').onclick = async () => { try { await navigator.clipboard.writeText(this.text(R)); UI.toast('Report copy ho gayi'); } catch (e) { UI.toast('Copy nahi ho paya', 'error'); } };
    m.el.querySelector('#br-print').onclick = () => this.print(R);
    Log('Report Viewed', 'reports', '', 'Business report ' + R.label);
  },
  print(R) {
    const f = getSettings().firm, sec = s => `<h3>${esc(s.title)} (${s.count}${s.amount ? ' · ' + fmtINR(s.amount) : ''})</h3>${s.items.length ? UI.plainTable(['Detail', 'Info'], s.items.map(i => [i.t, i.s])) : '<p class="muted">—</p>'}`;
    UI.printHtml('Business report ' + R.label, `<div class="inv-head"><div style="display:flex;align-items:center">${logoPlate(f)}<div><div class="inv-title">${esc(f.name)}</div><div class="muted">${esc(f.address || '')}</div></div></div><div style="text-align:right"><b>BUSINESS REPORT</b><br>${esc(R.label)}<br><span class="muted">Generated ${fmtDateTime(new Date().toISOString())} by ${esc(Auth.user.name)}</span></div></div>
      <h2 class="gold">Kaam hua (Done)</h2>${R.done.map(sec).join('')}<h2 class="gold">Pending</h2>${R.pending.map(sec).join('')}`);
  },
  tiles(R) {
    const k = R.kpi, T = (ic, v, l, cls, mod) => mod && !can(mod, 'view') ? '' : `<div class="br-t ${cls || ''}"><i data-lucide="${ic}"></i><b>${v}</b><span>${l}</span></div>`;
    return `<div class="br-tiles"><div class="br-grp ok"><span class="br-gl">Kaam hua</span>${T('gavel', k.procs, 'Hearings attended', '', 'proceedings')}${T('briefcase', k.newCases, 'Naye cases', '', 'cases')}${T('circle-check', k.tasksDone, 'Tasks done', '', 'tasks')}${T('indian-rupee', fmtINR(k.collected), 'Collection', 'money', 'payments')}${T('file-text', fmtINR(k.billed), 'Billed', 'money', 'invoicing')}${T('message-circle', k.waOut, 'WhatsApp bheje', '', 'whatsapp')}${T('folder-up', k.docs, 'Docs uploaded', '', 'documents')}${k.attPct !== null ? T('user-check', k.attPct + '%', 'Attendance', '', 'attendance') : ''}</div>
      <div class="br-grp pend"><span class="br-gl">Pending</span>${T('triangle-alert', k.missed, 'Update baaki', k.missed ? 'hot' : '', 'cases')}${T('calendar-clock', k.upcoming, 'Hearings (7 din)', '', 'calendar')}${T('list-checks', k.tasksOpen, `Tasks (${k.overdue} overdue)`, k.overdue ? 'hot' : '', 'tasks')}${T('hourglass', fmtINR(k.outstanding), 'Fees baaki', 'money hot', 'invoicing')}${T('calendar-x2', k.noDate, 'Next date nahi', '', 'cases')}${T('mail-warning', k.unread, 'WA replies unread', k.unread ? 'hot' : '', 'whatsapp')}</div></div>`;
  },
  mount(host) {
    const el = document.createElement('section'); el.className = 'card br-card';
    const draw = () => {
      const [f, t] = this.range(), R = this.build(f, t);
      el.innerHTML = `<div class="card-h"><h3><i data-lucide="file-bar-chart"></i> Business report <small class="muted">${esc(R.label)}</small></h3>
        <div class="br-acts"><button class="btn btn-sm btn-outline" data-wa><i data-lucide="message-circle"></i><span>Share</span></button><button class="btn btn-sm btn-gold" data-full><i data-lucide="file-bar-chart"></i> Poori report</button></div></div>
        <div class="br-filter">${this.PERIODS.map(p => `<button class="kb-chip ${this.period === p[0] ? 'on' : ''}" data-p="${p[0]}">${p[1]}</button>`).join('')}
          <span class="br-custom ${this.period === 'custom' ? '' : 'hidden'}"><input type="date" class="input" data-f value="${f}"><span>to</span><input type="date" class="input" data-t value="${t}"></span></div>
        <div class="card-b">${this.tiles(R)}</div>`;
      UI.icons(); Live.countUp && Live.countUp(el);
    };
    el.addEventListener('click', e => {
      const p = e.target.closest('[data-p]'); if (p) { this.period = p.dataset.p; if (this.period === 'custom' && !this.from) { this.from = addDays(todayStr(), -6); this.to = todayStr(); } draw(); return; }
      if (e.target.closest('[data-full]')) { const [f, t] = this.range(); this.open(f, t); return; }
      if (e.target.closest('[data-wa]')) { const [f, t] = this.range(); window.open('https://wa.me/?text=' + encodeURIComponent(this.text(this.build(f, t))), '_blank', 'noopener'); return; }
      if (e.target.closest('.br-t')) { const [f, t] = this.range(); this.open(f, t); }
    });
    el.addEventListener('change', e => { if (e.target.matches('[data-f]')) { this.from = e.target.value; draw(); } if (e.target.matches('[data-t]')) { this.to = e.target.value; draw(); } });
    const head = host.querySelector(':scope > .page-head'); if (head) head.after(el); else host.prepend(el);
    draw();
  }
};
(function () {
  const base = Dash.render.bind(Dash);
  Dash.render = function (host) { base(host); try { BizReport.mount(host); } catch (e) { console.error('report', e); } };
  /* "Today report" button in the dashboard header */
  const baseHead = UI.pageHead;
  UI.pageHead = function (title, sub, actions) { if (/^Welcome,/.test(String(title))) actions = UI.btn('Aaj ki report', 'file-bar-chart', 'onclick="BizReport.open(todayStr(), todayStr())"', 'btn-primary') + (actions || ''); return baseHead.call(UI, title, sub, actions); };
})();
