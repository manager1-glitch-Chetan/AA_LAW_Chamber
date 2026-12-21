'use strict';
/* Court Proceedings + Next Hearing Date logic.
   Proceedings are append-only (never overwritten). Saving one updates the case's next hearing date
   and the central Hearing Calendar, and keeps a change history. */
const Hearings = {
  setNext(caseId, date, purpose, reason) {
    const c = Q.case(caseId), old = c.nextHearing || '';
    DB.where('hearings', h => h.caseId === caseId && h.status === 'Scheduled' && h.date !== date).forEach(h => DB.update('hearings', h.id, { status: 'Rescheduled' }));
    if (date) {
      const ex = DB.all('hearings').find(h => h.caseId === caseId && h.date === date && h.status === 'Scheduled');
      if (ex) DB.update('hearings', ex.id, { purpose: purpose || ex.purpose }); else DB.insert('hearings', { caseId, date, purpose: purpose || '', status: 'Scheduled', proceedingId: '' });
    }
    if (old !== (date || '')) DB.insert('hearingChanges', { caseId, oldDate: old, newDate: date || '', reason: reason || '', by: Auth.user.name, at: new Date().toISOString() });
    DB.update('cases', caseId, { nextHearing: date || '', nextHearingPurpose: date ? (purpose || '') : '' });
  },
  isUrgent(h) { const d = diffDays(h.date, todayStr()); return h.status === 'Scheduled' && d >= 0 && d <= getSettings().reminder.urgentDays; },
  history(b, caseId) {
    const hs = DB.all('hearings').filter(h => h.caseId === caseId).sort((x, y) => y.date.localeCompare(x.date)), ch = DB.all('hearingChanges').filter(h => h.caseId === caseId).sort((x, y) => y.at.localeCompare(x.at));
    b.innerHTML = `<div class="card flush"><div class="card-h"><h3>Hearings</h3></div>${hs.length ? `<div class="table-scroll"><table class="tbl"><thead><tr><th>Date</th><th>Purpose</th><th>Status</th><th>Proceeding</th><th></th></tr></thead><tbody>${hs.map(h => `<tr><td>${fmtDate(h.date)} ${Hearings.isUrgent(h) ? '<span class="badge b-red">Urgent</span>' : ''}</td><td>${esc(h.purpose)}</td><td>${UI.badge(h.status === 'Scheduled' && h.date < todayStr() ? 'Missed' : h.status)}</td><td>${h.proceedingId ? `<span class="idc">${h.proceedingId}</span>` : '—'}</td><td class="r">${h.status === 'Scheduled' && h.date <= todayStr() && can('proceedings', 'create') ? UI.btn('Record proceeding', 'gavel', `data-rec="${h.date}"`, 'btn-primary btn-sm') : ''}</td></tr>`).join('')}</tbody></table></div>` : UI.emptyState('calendar-days', 'No hearings yet', 'Hearings appear when a next date is fixed.')}</div>
      <div class="card flush"><div class="card-h"><h3>Next-date change history</h3></div>${ch.length ? `<div class="table-scroll"><table class="tbl"><thead><tr><th>Changed on</th><th>From</th><th>To</th><th>Reason</th><th>By</th></tr></thead><tbody>${ch.map(x => `<tr><td>${fmtDateTime(x.at)}</td><td>${fmtDate(x.oldDate)}</td><td>${fmtDate(x.newDate)}</td><td>${esc(x.reason)}</td><td>${esc(x.by)}</td></tr>`).join('')}</tbody></table></div>` : UI.emptyState('history', 'No changes recorded', '')}</div>`;
    UI.icons(); b.querySelectorAll('[data-rec]').forEach(x => x.onclick = () => Proceedings.form(caseId, x.dataset.rec));
  }
};

const Proceedings = {
  latest(caseId) { return DB.all('proceedings').filter(p => p.caseId === caseId).sort((a, b) => (b.hearingDate + b.timestamp).localeCompare(a.hearingDate + a.timestamp))[0] || null; },
  form(caseId, hearingDate) {
    if (!guard('proceedings', 'create')) return;
    const c0 = caseId ? Q.case(caseId) : null;
    const fields = [
      { section: 'Case & hearing' }, { name: 'caseId', label: 'Case', type: 'search', options: Opt.cases(), required: true, full: true }, { name: 'hearingDate', label: 'Hearing date', type: 'date', required: true }, { name: 'court', label: 'Court name', type: 'select', options: Opt.master('courts'), required: true },
      { name: 'judge', label: 'Judge name' }, { name: 'type', label: 'Proceeding type', type: 'select', options: Opt.master('proceedingTypes'), required: true }, { name: 'purpose', label: 'Hearing purpose', required: true, full: true },
      { section: 'What happened in court' }, { name: 'details', label: 'Proceedings details', type: 'textarea', required: true, full: true }, { name: 'outcome', label: 'Court order / outcome', type: 'textarea', required: true, full: true, rows: 2 }, { name: 'remarks', label: 'Advocate remarks', type: 'textarea', full: true, rows: 2 },
      { section: 'Next hearing' }, { name: 'nextDate', label: 'Next hearing date', type: 'date', hint: 'Updates the case and the Hearing Calendar automatically.' }, { name: 'nextPurpose', label: 'Next hearing purpose' }, { name: 'nextAction', label: 'Next action required', full: true },
      { name: 'caseStatus', label: 'Update case status (optional)', type: 'select', options: Opt.master('caseStatuses'), placeholder: 'No change' }, { name: 'doc', label: 'Supporting document (court order etc.)', type: 'file', accept: '.pdf,.doc,.docx,.jpg,.jpeg,.png', hint: 'Saved to the case documents as "Court Orders".' },
      { name: 'createTask', label: 'Follow-up', type: 'checkbox', checkLabel: 'Create a follow-up task for the next action', full: true }
    ];
    UI.formModal({
      title: 'Add Court Proceeding', size: 'xl', fields,
      values: { caseId: caseId || '', hearingDate: hearingDate || todayStr(), court: c0 ? c0.court : '', judge: c0 ? c0.judge : '', createTask: true },
      onChange: (n, ctx) => { if (n === 'caseId') { const c = Q.case(ctx.get('caseId')); if (c) { ctx.set('court', c.court); ctx.set('judge', c.judge); } } },
      onSave: async (v, ctx) => {
        const c = Q.case(v.caseId); const final = ['Disposed', 'Closed'].includes(v.caseStatus);
        if (v.hearingDate > todayStr()) return ctx.setError('hearingDate', 'Hearing date cannot be in the future – record it after the hearing.') || false;
        if (DB.all('proceedings').some(p => p.caseId === v.caseId && p.hearingDate === v.hearingDate)) return ctx.setError('hearingDate', 'A proceeding for this case and date already exists. Previous entries are never overwritten.') || false;
        if (!final && !v.nextDate) return ctx.setError('nextDate', 'Next hearing date is required (unless the case is Disposed/Closed).') || false;
        if (v.nextDate && v.nextDate <= v.hearingDate) return ctx.setError('nextDate', 'Next hearing must be after the hearing date.') || false;
        if (v.doc.length) { const e = Documents.validateFile(v.doc[0]); if (e) throw new Error(e); }
        const p = DB.insert('proceedings', { caseId: v.caseId, hearingDate: v.hearingDate, court: v.court, judge: v.judge, type: v.type, purpose: v.purpose, details: v.details, outcome: v.outcome, remarks: v.remarks, nextDate: v.nextDate, nextPurpose: v.nextPurpose, nextAction: v.nextAction, docId: '', enteredBy: Auth.user.name, timestamp: new Date().toISOString() });
        const sch = DB.all('hearings').find(h => h.caseId === v.caseId && h.date === v.hearingDate && h.status === 'Scheduled');
        if (sch) DB.update('hearings', sch.id, { status: 'Held', proceedingId: p.id }); else DB.insert('hearings', { caseId: v.caseId, date: v.hearingDate, purpose: v.purpose, status: 'Held', proceedingId: p.id });
        if (v.doc.length) { const d = await Documents.create({ file: v.doc[0], caseId: v.caseId, category: 'Court Orders', name: `Order dated ${fmtDate(v.hearingDate)}`, description: 'Attached to proceeding ' + p.id }); DB.update('proceedings', p.id, { docId: d.id }); }
        Hearings.setNext(v.caseId, final ? '' : v.nextDate, v.nextPurpose, `Proceeding ${p.id}: hearing held on ${fmtDate(v.hearingDate)}`);
        if (v.caseStatus) DB.update('cases', v.caseId, { status: v.caseStatus }); else if (c.status === 'New') DB.update('cases', v.caseId, { status: 'Active' });
        if (v.createTask && v.nextDate && !final) DB.insert('tasks', { title: v.nextAction || 'Prepare for next hearing', clientId: c.clientId, caseId: c.id, description: `Follow-up from proceeding ${p.id}. Next hearing ${fmtDate(v.nextDate)} – ${v.nextPurpose || ''}`, assignedTo: c.advocate, startDate: todayStr(), dueDate: v.nextDate > todayStr() ? addDays(v.nextDate, -1) : v.nextDate, priority: 'Medium', status: 'Pending', attachName: '', attachKey: '', completedAt: '', history: [{ at: new Date().toISOString(), by: Auth.user.name, action: 'Created from proceeding ' + p.id }] });
        Log('Record Created', 'proceedings', p.id, `${c.caseNo}: ${v.outcome}`.slice(0, 120), c.id);
        UI.toast(final ? 'Proceeding saved. Case updated.' : `Proceeding saved. Next hearing set to ${fmtDate(v.nextDate)}.`); Router.resolve();
      }
    });
  },
  view(id) {
    const p = DB.find('proceedings', id), c = Q.case(p.caseId), d = p.docId ? DB.find('documents', p.docId) : null;
    const m = UI.modal({
      title: `Proceeding ${p.id} – ${esc(c.caseNo)}`, size: 'lg', footer: `<a class="btn btn-outline" href="#/case/${c.id}" data-close>Open case</a><button class="btn btn-primary" data-close>Close</button>`,
      body: `<div class="kv-grid">${UI.kv('Case', esc(Q.caseLabel(c)))}${UI.kv('Client', esc(Q.clientName(c.clientId)))}${UI.kv('Hearing date', fmtDate(p.hearingDate))}${UI.kv('Court', esc(p.court))}${UI.kv('Judge', esc(p.judge))}${UI.kv('Type', esc(p.type))}</div><hr>
      <div class="kv"><span>Purpose</span><b>${esc(p.purpose)}</b></div><br><div class="kv"><span>Proceedings details</span><b>${esc(p.details)}</b></div><br><div class="kv"><span>Court order / outcome</span><b>${esc(p.outcome)}</b></div><br><div class="kv"><span>Advocate remarks</span><b>${esc(p.remarks) || '—'}</b></div><hr>
      <div class="kv-grid">${UI.kv('Next hearing', p.nextDate ? fmtDate(p.nextDate) : 'Not fixed')}${UI.kv('Next purpose', esc(p.nextPurpose))}${UI.kv('Next action', esc(p.nextAction))}${UI.kv('Entered by', esc(p.enteredBy))}${UI.kv('Entry time', fmtDateTime(p.timestamp))}${UI.kv('Supporting document', d ? `<a href="javascript:void(0)" id="pv-doc">${esc(d.name)}</a>` : '—')}</div>`
    });
    const l = m.el.querySelector('#pv-doc'); if (l) l.onclick = () => Files.preview(d.fileKey, d.fileName, d.fileType);
  },
  table(host, scope = {}) {
    return UI.table(host, {
      module: 'proceedings', csvName: 'court-proceedings', title: 'Proceeding Register', rows: () => DB.all('proceedings').filter(p => !scope.caseId || p.caseId === scope.caseId).sort((a, b) => b.hearingDate.localeCompare(a.hearingDate) || b.timestamp.localeCompare(a.timestamp)),
      filters: scope.caseId ? [{ k: 'type', l: 'Types' }] : [{ k: 'court', l: 'Courts' }, { k: 'type', l: 'Types' }, { k: 'adv', l: 'Advocates', get: r => (Q.case(r.caseId) || {}).advocate }, { k: 'enteredBy', l: 'Entered by' }], searchExtra: r => Q.caseNo(r.caseId) + ' ' + Q.clientName((Q.case(r.caseId) || {}).clientId),
      cols: [{ k: 'id', l: 'ID', fmt: r => `<span class="idc">${r.id}</span>` }, { k: 'hearingDate', l: 'Hearing date', csv: r => r.hearingDate, fmt: r => fmtDate(r.hearingDate) },
        ...(scope.caseId ? [] : [{ k: 'caseId', l: 'Case', csv: r => Q.caseNo(r.caseId), fmt: r => `<a href="#/case/${r.caseId}"><b>${esc(Q.caseNo(r.caseId))}</b></a><div class="muted small">${esc(Q.clientName((Q.case(r.caseId) || {}).clientId))}</div>` }, { k: 'court', l: 'Court' }]),
        { k: 'type', l: 'Type' }, { k: 'purpose', l: 'Purpose' }, { k: 'outcome', l: 'Outcome', fmt: r => esc((r.outcome || '').slice(0, 70)) + ((r.outcome || '').length > 70 ? '…' : '') }, { k: 'nextDate', l: 'Next date', csv: r => r.nextDate, fmt: r => r.nextDate ? fmtDate(r.nextDate) : '—' }, { k: 'enteredBy', l: 'Entered by' }],
      actions: r => UI.iconBtn('eye', 'View', `data-act="view" data-id="${r.id}"`), onAction: (a, id) => Proceedings.view(id), onRow: r => Proceedings.view(r.id),
      empty: { icon: 'gavel', title: 'No proceedings recorded', text: 'Add a proceeding after each hearing.' }
    });
  },
  caseView(b, caseId) {
    const l = this.latest(caseId);
    b.innerHTML = `<div class="page-actions" style="margin-bottom:12px;justify-content:space-between"><div>${l ? `<b>Latest:</b> ${fmtDate(l.hearingDate)} – ${esc(l.outcome).slice(0, 90)}` : '<span class="muted">No proceedings yet</span>'}</div>${can('proceedings', 'create') ? UI.btn('Add proceeding', 'plus', 'id="cv-add"', 'btn-primary btn-sm') : ''}</div><div class="card flush"><div id="cv-t"></div></div>`;
    UI.icons(); this.table(b.querySelector('#cv-t'), { caseId }); const a = b.querySelector('#cv-add'); if (a) a.onclick = () => this.form(caseId);
  }
};

Router.register('proceedings', host => {
  host.innerHTML = UI.pageHead('Court Proceedings', 'Chronological hearing records – previous entries are never overwritten', can('proceedings', 'create') ? UI.btn('Add proceeding', 'plus', 'id="add-pr"', 'btn-gold') : '') + '<div id="pr-tabs"></div>';
  const a = host.querySelector('#add-pr'); if (a) a.onclick = () => Proceedings.form();
  UI.tabs(host.querySelector('#pr-tabs'), [
    { id: 'reg', label: 'Central Proceeding Register', icon: 'gavel', render: b => { b.innerHTML = '<div class="card flush"><div id="pt"></div></div>'; Proceedings.table(b.querySelector('#pt')); } },
    {
      id: 'case', label: 'Case-wise History', icon: 'briefcase', render: b => {
        b.innerHTML = `<div class="card"><div class="card-b" style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><label><b>Select case:</b></label><select class="input" id="pc-sel" style="max-width:480px"><option value="">— choose a case —</option>${Opt.cases().map(o => `<option value="${o.v}" ${Proceedings._sel === o.v ? 'selected' : ''}>${esc(o.l)}</option>`).join('')}</select></div></div><div id="pc-body"></div>`;
        const draw = () => { const id = b.querySelector('#pc-sel').value; Proceedings._sel = id; const x = b.querySelector('#pc-body'); if (!id) return x.innerHTML = UI.emptyState('briefcase', 'Select a case', 'Choose a case to open its proceeding history.'); Proceedings.caseView(x, id); UI.icons(); };
        b.querySelector('#pc-sel').onchange = draw; draw();
      }
    }
  ], { key: 'proceedings' });
});
