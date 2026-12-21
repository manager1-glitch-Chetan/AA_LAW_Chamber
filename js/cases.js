'use strict';
/* Case Management – registration, tracking and the Case Profile workspace */
const Cases = {
  fields() {
    return [
      { section: 'Basic details' }, { name: 'caseNo', label: 'Case number', required: true, placeholder: 'e.g. CS/124/2025' }, { name: 'title', label: 'Case title', required: true },
      { name: 'clientId', label: 'Client (from Client Master)', type: 'search', options: Opt.clients(), required: true, full: true },
      { name: 'parties', label: 'Additional parties / linked clients', type: 'multi', options: Opt.clients(), full: true, hint: 'Optional – other clients who are parties to this matter.' },
      { name: 'category', label: 'Case category', type: 'select', options: Opt.master('categories'), required: true }, { name: 'type', label: 'Case type', type: 'select', options: Opt.master('caseTypes'), required: true },
      { name: 'priority', label: 'Case priority', type: 'select', options: Opt.master('priorities'), required: true }, { name: 'description', label: 'Case description', type: 'textarea', full: true, rows: 2 },
      { section: 'Court details' }, { name: 'court', label: 'Court name', type: 'select', options: Opt.master('courts'), required: true }, { name: 'courtLocation', label: 'Court location' }, { name: 'courtNo', label: 'Court number' }, { name: 'bench', label: 'Bench' },
      { name: 'judge', label: 'Judge name' }, { name: 'filingNo', label: 'Filing number' }, { name: 'cnr', label: 'CNR number', hint: '16-character E-Courts CNR (optional)', validate: v => /^[A-Za-z0-9]{16}$/.test(v) ? '' : 'CNR must be 16 letters/digits' },
      { name: 'oppParty', label: 'Opposite party name' }, { name: 'oppAdvocate', label: 'Opposite advocate' },
      { section: 'Case management' }, { name: 'filingDate', label: 'Filing date', type: 'date' }, { name: 'startDate', label: 'Case start date', type: 'date' }, { name: 'advocate', label: 'Assigned advocate', type: 'select', options: Opt.master('advocates'), required: true },
      { name: 'staff', label: 'Supporting staff', type: 'multi', options: Opt.master('staff') }, { name: 'status', label: 'Case status', type: 'select', options: Opt.master('caseStatuses'), required: true, placeholder: false },
      { name: 'nextHearing', label: 'Next hearing date', type: 'date', hint: 'Normally updated automatically from Court Proceedings.' }, { name: 'nextHearingPurpose', label: 'Next hearing purpose' }, { name: 'notes', label: 'Notes', type: 'textarea', full: true, rows: 2 }
    ];
  },
  form(id, defaults) {
    const ex = id ? Q.case(id) : null;
    if (!guard('cases', ex ? 'edit' : 'create')) return;
    if (!DB.all('clients').length) return UI.toast('Register a client first – every case must be linked to a client.', 'warning');
    UI.formModal({
      title: ex ? `Edit Case – ${esc(ex.caseNo)}` : 'Register New Case', size: 'xl', fields: this.fields(),
      values: ex || Object.assign({ status: 'New', priority: 'Medium', filingDate: todayStr(), startDate: todayStr() }, defaults || {}),
      onSave: v => {
        if (DB.all('cases').some(c => c.id !== id && c.caseNo.toLowerCase() === v.caseNo.toLowerCase() && c.court === v.court)) throw new Error('This case number is already registered for the selected court.');
        v.parties = (v.parties || []).filter(p => p !== v.clientId);
        if (v.nextHearing && ex && ex.nextHearing !== v.nextHearing && v.nextHearing < todayStr() && !['Disposed', 'Closed'].includes(v.status)) throw new Error('Next hearing date cannot be in the past for an open case.');
        const nh = v.nextHearing, np = v.nextHearingPurpose; let c;
        if (ex) {
          const old = ex.nextHearing; delete v.nextHearing; delete v.nextHearingPurpose; c = DB.update('cases', id, v);
          if ((old || '') !== (nh || '')) Hearings.setNext(id, nh, np, 'Changed on case edit'); else if (np !== ex.nextHearingPurpose) DB.update('cases', id, { nextHearingPurpose: np });
          Log('Record Updated', 'cases', id, `${ex.caseNo} updated`, id); UI.toast('Case updated');
        } else {
          delete v.nextHearing; delete v.nextHearingPurpose;
          c = DB.insert('cases', Object.assign(v, { nextHearing: '', nextHearingPurpose: '', eCourts: { lastChecked: '', lastCheckedBy: '', status: '', link: 'https://services.ecourts.gov.in/ecourtindia_v6/' } }));
          if (nh) Hearings.setNext(c.id, nh, np, 'Case registered');
          Log('Record Created', 'cases', c.id, `${c.caseNo} registered`, c.id); UI.toast(`Case ${c.id} registered`);
          setTimeout(() => location.hash = '#/case/' + c.id, 50); return;
        }
        Router.resolve();
      }
    });
  },
  links(id) {
    return {
      documents: DB.all('documents').filter(d => d.caseId === id).length, proceedings: DB.all('proceedings').filter(p => p.caseId === id).length, tasks: DB.all('tasks').filter(t => t.caseId === id).length,
      invoices: DB.all('invoices').filter(i => i.caseId === id).length, payments: DB.all('payments').filter(p => p.caseId === id).length
    };
  },
  async remove(id) {
    if (!guard('cases', 'delete')) return; const c = Q.case(id), l = this.links(id), used = Object.entries(l).filter(([, n]) => n > 0);
    if (used.length) return UI.toast(`Cannot delete ${c.caseNo}: it has ${used.map(([k, n]) => n + ' ' + k).join(', ')}. Close the case instead – history is always preserved.`, 'warning');
    if (!await UI.confirm(`Delete case <b>${esc(c.caseNo)}</b>? This cannot be undone.`, { danger: true, ok: 'Delete' })) return;
    DB.where('hearings', h => h.caseId === id).forEach(h => DB.remove('hearings', h.id)); DB.remove('cases', id); Log('Record Deleted', 'cases', id, c.caseNo); UI.toast('Case deleted'); location.hash = '#/cases'; Router.resolve();
  },
  hearingCell(c) {
    if (!c.nextHearing) return ['Disposed', 'Closed'].includes(c.status) ? '<span class="muted">—</span>' : '<span class="muted">Not fixed</span>';
    const d = diffDays(c.nextHearing, todayStr()), u = getSettings().reminder.urgentDays;
    const tag = d < 0 ? `<span class="badge b-red">Date passed</span>` : d === 0 ? `<span class="badge b-red">Today</span>` : d <= u ? `<span class="badge b-orange">In ${d} d</span>` : '';
    return `${fmtDate(c.nextHearing)} ${tag}`;
  },
  table(host, scope = {}) {
    const rows = () => DB.all('cases').filter(c => (!scope.clientId || c.clientId === scope.clientId || (c.parties || []).includes(scope.clientId)));
    return UI.table(host, {
      module: 'cases', csvName: 'cases', title: 'Case Register', rows,
      filters: scope.clientId ? [{ k: 'status', l: 'Status' }] : [{ k: 'status', l: 'Status' }, { k: 'category', l: 'Categories' }, { k: 'advocate', l: 'Advocates' }, { k: 'court', l: 'Courts' }, { k: 'priority', l: 'Priorities' }],
      searchExtra: r => Q.clientName(r.clientId) + ' ' + r.cnr + ' ' + r.oppParty,
      cols: [{ k: 'caseNo', l: 'Case No.', fmt: r => `<a href="#/case/${r.id}"><b>${esc(r.caseNo)}</b></a><div class="idc">${r.id}</div>` }, { k: 'title', l: 'Title', fmt: r => esc(r.title) },
        { k: 'clientId', l: 'Client', csv: r => Q.clientName(r.clientId), sortVal: r => Q.clientName(r.clientId), fmt: r => `<a href="#/client/${r.clientId}">${esc(Q.clientName(r.clientId))}</a>` }, { k: 'category', l: 'Category' },
        { k: 'court', l: 'Court' }, { k: 'advocate', l: 'Advocate' }, { k: 'priority', l: 'Priority', fmt: r => UI.badge(r.priority) }, { k: 'status', l: 'Status', fmt: r => UI.badge(r.status) },
        { k: 'nextHearing', l: 'Next hearing', csv: r => r.nextHearing, fmt: r => Cases.hearingCell(r) }],
      toolbar: !scope.clientId && can('cases', 'create') ? UI.btn('Register case', 'plus', 'data-newcase', 'btn-gold btn-sm') : '',
      actions: r => UI.iconBtn('eye', 'Open case profile', `data-act="view" data-id="${r.id}"`) + (can('cases', 'edit') ? UI.iconBtn('pencil', 'Edit', `data-act="edit" data-id="${r.id}"`) : '') + (can('cases', 'delete') ? UI.iconBtn('trash-2', 'Delete', `data-act="del" data-id="${r.id}"`, 'danger') : ''),
      rowClass: r => r.nextHearing && !['Disposed', 'Closed'].includes(r.status) && diffDays(r.nextHearing, todayStr()) >= 0 && diffDays(r.nextHearing, todayStr()) <= getSettings().reminder.urgentDays ? 'row-urgent' : '',
      onAction: (a, id) => a === 'view' ? location.hash = '#/case/' + id : a === 'edit' ? Cases.form(id) : Cases.remove(id), onRow: r => location.hash = '#/case/' + r.id,
      empty: { icon: 'briefcase', title: 'No cases found', text: 'Register a case to start tracking hearings, documents and fees.' }
    });
  },

  /* ---------- Case profile ---------- */
  profile(host, id) {
    const c = Q.case(id); if (!c) { host.innerHTML = UI.emptyState('briefcase', 'Case not found', '<a href="#/cases">Back to cases</a>'); return; }
    const l = this.links(id), hc = DB.all('hearings').filter(h => h.caseId === id).length;
    host.innerHTML = `<div class="case-head"><div class="crumb"><a href="#/cases">Cases</a> / ${c.id} · ${esc(c.category)} · ${esc(c.type)}</div><h1>${esc(c.title)}</h1>
      <div class="ch-grid"><div><span>Case number</span><b>${esc(c.caseNo)}</b></div><div><span>Client</span><b><a href="#/client/${c.clientId}" style="color:#fff;text-decoration:underline">${esc(Q.clientName(c.clientId))}</a></b></div><div><span>Court</span><b>${esc(c.court)}</b></div>
      <div><span>Assigned advocate</span><b>${esc(c.advocate)}</b></div><div><span>Case status</span><b>${UI.badge(c.status)}</b></div><div><span>Next hearing</span><b>${c.nextHearing ? fmtDate(c.nextHearing) + (c.nextHearingPurpose ? ' · ' + esc(c.nextHearingPurpose) : '') : '—'}</b></div></div></div>
      <div class="page-actions" style="margin-bottom:14px">${can('proceedings', 'create') ? UI.btn('Add proceeding', 'gavel', 'id="ca-proc"', 'btn-primary') : ''}${can('documents', 'create') ? UI.btn('Upload document', 'upload', 'id="ca-doc"') : ''}${can('tasks', 'create') ? UI.btn('Assign task', 'list-checks', 'id="ca-task"') : ''}${can('invoicing', 'create') ? UI.btn('Create invoice', 'file-text', 'id="ca-inv"') : ''}${can('whatsapp', 'create') ? UI.btn('WhatsApp', 'message-circle', 'id="ca-wa"') : ''}${can('cases', 'edit') ? UI.btn('Edit case', 'pencil', 'id="ca-edit"') : ''}${can('cases', 'delete') ? UI.btn('Delete', 'trash-2', 'id="ca-del"') : ''}</div><div id="case-tabs"></div>`;
    const on = (s, fn) => { const e = host.querySelector(s); if (e) e.onclick = fn; };
    on('#ca-proc', () => Proceedings.form(id)); on('#ca-doc', () => Documents.uploadForm({ caseId: id })); on('#ca-task', () => Tasks.form(null, { caseId: id })); on('#ca-inv', () => Inv.form(null, { caseId: id, clientId: c.clientId }));
    on('#ca-wa', () => WA.compose({ clientId: c.clientId, caseId: id })); on('#ca-edit', () => this.form(id)); on('#ca-del', () => this.remove(id));
    UI.tabs(host.querySelector('#case-tabs'), [
      { id: 'overview', label: 'Overview', icon: 'layout-list', render: b => this.tabOverview(b, c) },
      { id: 'parties', label: 'Client & Parties', icon: 'users', render: b => this.tabParties(b, c) },
      { id: 'docs', label: 'Documents', icon: 'folder-open', badge: l.documents, render: b => Documents.table(b, { caseId: id }) },
      { id: 'proc', label: 'Court Proceedings', icon: 'gavel', badge: l.proceedings, render: b => Proceedings.caseView(b, id) },
      { id: 'hear', label: 'Hearing History', icon: 'calendar-days', badge: hc, render: b => Hearings.history(b, id) },
      { id: 'tasks', label: 'Tasks', icon: 'list-checks', badge: l.tasks, render: b => Tasks.table(b, { caseId: id }) },
      { id: 'inv', label: 'Invoices', icon: 'file-text', badge: l.invoices, render: b => { Inv.expenseSummary(b, id); const d = document.createElement('div'); b.appendChild(d); Inv.table(d, { caseId: id }); } },
      { id: 'pay', label: 'Payments', icon: 'indian-rupee', badge: l.payments, render: b => Pay.table(b, { caseId: id }) },
      { id: 'qt', label: 'Quotations', icon: 'file-signature', badge: DB.all('quotations').filter(q => q.caseId === id).length, render: b => this.tabQuotes(b, id) },
      { id: 'wa', label: 'WhatsApp', icon: 'message-circle', badge: DB.all('messages').filter(m => m.caseId === id).length, render: b => WA.historyList(b, { clientId: c.clientId, caseId: id }) },
      { id: 'time', label: 'Activity Timeline', icon: 'history', render: b => this.tabTimeline(b, id) }
    ], { key: 'case_' + id });
  },
  tabQuotes(b, id) {
    b.innerHTML = '<div class="card flush"><div id="cq"></div></div>';
    UI.table(b.querySelector('#cq'), { module: 'quotations', csvName: 'case-quotations', title: 'Quotations for this case', rows: () => DB.all('quotations').filter(q => q.caseId === id).map(q => ({ id: q.id, number: q.number, date: q.date, subject: q.subject, total: Qt.calc(q).total, status: Qt.eff(q) })),
      cols: [{ k: 'number', l: 'Quotation no.', fmt: r => `<b>${esc(r.number)}</b>` }, { k: 'date', l: 'Date', fmt: r => fmtDate(r.date) }, { k: 'subject', l: 'Matter', fmt: r => esc(r.subject) }, { k: 'total', l: 'Amount', cls: 'r', fmt: r => fmtINR(r.total) }, { k: 'status', l: 'Status', fmt: r => UI.badge(r.status) }],
      actions: r => UI.iconBtn('eye', 'View', `data-act="view" data-id="${r.id}"`), onAction: (a, qid) => Qt.view(qid), empty: { icon: 'file-signature', title: 'No quotations for this case', text: 'Create one from Quotations and link this case.' } });
  },
  tabOverview(b, c) {
    const last = Proceedings.latest(c.id), ec = c.eCourts || {};
    b.innerHTML = `${last ? `<div class="callout"><b>Latest proceeding – ${fmtDate(last.hearingDate)}</b> (${esc(last.type)})<br>${esc(last.outcome || last.details || '')}<br><span class="muted small">Next: ${last.nextDate ? fmtDate(last.nextDate) + ' – ' + esc(last.nextPurpose || '') : 'not fixed'}</span></div>` : '<div class="callout info">No proceedings recorded yet. Use <b>Add proceeding</b> after the first hearing.</div>'}
      <div class="grid g2"><div>${UI.card('Basic details', `<div class="kv-grid" style="grid-template-columns:1fr 1fr">${UI.kv('Case ID', c.id)}${UI.kv('Case number', esc(c.caseNo))}${UI.kv('Category', esc(c.category))}${UI.kv('Type', esc(c.type))}${UI.kv('Priority', UI.badge(c.priority))}${UI.kv('Status', UI.badge(c.status))}<div class="kv" style="grid-column:1/-1"><span>Description</span><b>${esc(c.description) || '—'}</b></div></div>`)}
      ${UI.card('Case management', `<div class="kv-grid" style="grid-template-columns:1fr 1fr">${UI.kv('Filing date', fmtDate(c.filingDate))}${UI.kv('Case start date', fmtDate(c.startDate))}${UI.kv('Assigned advocate', esc(c.advocate))}${UI.kv('Supporting staff', (c.staff || []).map(s => `<span class="tag">${esc(s)}</span>`).join('') || '—')}${UI.kv('Created by', esc(c.created_by))}${UI.kv('Created on', fmtDateTime(c.created_at))}${UI.kv('Last updated', fmtDateTime(c.updated_at))}${UI.kv('Updated by', esc(c.updated_by))}<div class="kv" style="grid-column:1/-1"><span>Notes</span><b>${esc(c.notes) || '—'}</b></div></div>`)}</div>
      <div>${UI.card('Court details', `<div class="kv-grid" style="grid-template-columns:1fr 1fr">${UI.kv('Court', esc(c.court))}${UI.kv('Location', esc(c.courtLocation))}${UI.kv('Court no.', esc(c.courtNo))}${UI.kv('Bench', esc(c.bench))}${UI.kv('Judge', esc(c.judge))}${UI.kv('Filing no.', esc(c.filingNo))}${UI.kv('CNR number', `<span class="idc">${esc(c.cnr) || '—'}</span>`)}${UI.kv('Opposite party', esc(c.oppParty))}${UI.kv('Opposite advocate', esc(c.oppAdvocate))}</div>`)}
      ${UI.card('E-Courts reference (manual)', `<div class="callout info small">Status below is entered manually by staff. This application does <b>not</b> synchronise automatically with E-Courts.</div><div class="kv-grid" style="grid-template-columns:1fr 1fr">${UI.kv('CNR', `<span class="idc">${esc(c.cnr) || '—'}</span>`)}${UI.kv('Case number', esc(c.caseNo))}${UI.kv('Court', esc(c.court))}${UI.kv('Last checked', fmtDate(ec.lastChecked))}${UI.kv('Last checked by', esc(ec.lastCheckedBy))}${UI.kv('Latest manual status', esc(ec.status))}</div><br>
      <a class="btn btn-outline btn-sm" target="_blank" rel="noopener noreferrer" href="${esc(ec.link || 'https://services.ecourts.gov.in/ecourtindia_v6/')}"><i data-lucide="external-link"></i> Open E-Courts</a> ${can('cases', 'edit') ? UI.btn('Record manual check', 'check', 'id="ec-upd"', 'btn-primary btn-sm') : ''}`)}</div></div>`;
    UI.icons(); const u = b.querySelector('#ec-upd'); if (u) u.onclick = () => this.ecourtsForm(c.id);
  },
  ecourtsForm(id) {
    const c = Q.case(id), ec = c.eCourts || {};
    UI.formModal({
      title: 'E-Courts manual status – ' + esc(c.caseNo), size: 'md', values: { lastChecked: todayStr(), lastCheckedBy: Auth.user.name, status: ec.status || '', link: ec.link || 'https://services.ecourts.gov.in/ecourtindia_v6/' },
      fields: [{ name: 'lastChecked', label: 'Last checked date', type: 'date', required: true }, { name: 'lastCheckedBy', label: 'Checked by', required: true }, { name: 'status', label: 'Latest status (as seen on E-Courts)', full: true, required: true }, { name: 'link', label: 'External E-Courts link', full: true }],
      onSave: v => { DB.update('cases', id, { eCourts: v }); Log('Record Updated', 'cases', id, 'E-Courts manual status recorded', id); UI.toast('E-Courts reference updated'); Router.resolve(); }
    });
  },
  tabParties(b, c) {
    const others = (c.parties || []).map(Q.client).filter(Boolean), cl = Q.client(c.clientId) || {};
    b.innerHTML = `<div class="grid g2">${UI.card('Primary client', `<div class="kv-grid" style="grid-template-columns:1fr 1fr">${UI.kv('Name', `<a href="#/client/${cl.id}">${esc(cl.name)}</a>`)}${UI.kv('Client ID', cl.id)}${UI.kv('Mobile', esc(cl.mobile))}${UI.kv('Email', esc(cl.email))}${UI.kv('City', esc(cl.city))}${UI.kv('Type', esc(cl.type))}</div>`)}
      ${UI.card('Opposite side', `<div class="kv-grid" style="grid-template-columns:1fr 1fr">${UI.kv('Opposite party', esc(c.oppParty))}${UI.kv('Opposite advocate', esc(c.oppAdvocate))}</div>`)}</div>
      ${UI.card('Additional parties / linked clients', others.length ? `<ul class="list">${others.map(o => `<li><span><a href="#/client/${o.id}"><b>${esc(o.name)}</b></a><small>${o.id} · ${esc(o.mobile)}</small></span>${UI.badge(o.status)}</li>`).join('')}</ul>` : '<p class="muted">No additional parties linked. Use <b>Edit case</b> to link more clients.</p>')}
      ${UI.card('Our team', `<ul class="list"><li><span><b>${esc(c.advocate)}</b><small>Assigned advocate</small></span></li>${(c.staff || []).map(s => `<li><span><b>${esc(s)}</b><small>Supporting staff</small></span></li>`).join('')}</ul>`)}`;
  },
  tabTimeline(b, id) {
    const ids = new Set([id, ...DB.all('documents').filter(d => d.caseId === id).map(d => d.id), ...DB.all('proceedings').filter(p => p.caseId === id).map(p => p.id), ...DB.all('invoices').filter(i => i.caseId === id).map(i => i.id), ...DB.all('payments').filter(p => p.caseId === id).map(p => p.id), ...DB.all('tasks').filter(t => t.caseId === id).map(t => t.id)]);
    const ev = DB.all('activity').filter(a => a.caseId === id || ids.has(a.recordId)).sort((x, y) => y.at.localeCompare(x.at));
    b.innerHTML = ev.length ? `<div class="card"><div class="card-b"><div class="timeline">${ev.map(a => `<div class="tl-i"><b>${esc(a.action)}</b> <span class="tag">${esc(a.module)}</span><div>${esc(a.detail)}</div><small>${esc(a.userName)} · ${fmtDateTime(a.at)}</small></div>`).join('')}</div></div></div>` : UI.emptyState('history', 'No activity yet', 'Actions on this case will appear here.');
  }
};
Router.register('cases', host => {
  host.innerHTML = UI.pageHead('Case Management', 'Register, track and manage every matter', can('cases', 'create') ? UI.btn('Register case', 'plus', 'id="add-case"', 'btn-gold') : '') + '<div class="card flush"><div id="cs-table"></div></div>';
  Cases.table(host.querySelector('#cs-table')); const b = host.querySelector('#add-case'); if (b) b.onclick = () => Cases.form();
  host.querySelectorAll('[data-newcase]').forEach(x => x.onclick = () => Cases.form());
});
Router.register('case', (host, id) => Cases.profile(host, id), { mod: 'cases', nav: 'cases' });
