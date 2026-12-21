'use strict';
/* Hearing Calendar & Court Date Tracker + E-Courts reference register (manual, no auto-sync) */
const Cal = {
  view: window.innerWidth < 700 ? 'list' : 'month', anchor: todayStr(), f: { court: '', advocate: '', clientId: '', caseId: '' }, scope: 'upcoming',
  items() {
    return DB.all('hearings').filter(h => h.status !== 'Rescheduled' && h.status !== 'Cancelled').map(h => ({ h, c: Q.case(h.caseId) })).filter(x => x.c)
      .filter(x => (!this.f.court || x.c.court === this.f.court) && (!this.f.advocate || x.c.advocate === this.f.advocate) && (!this.f.clientId || x.c.clientId === this.f.clientId) && (!this.f.caseId || x.c.id === this.f.caseId));
  },
  mondayOf(s) { const d = new Date(s + 'T00:00:00'); const k = (d.getDay() + 6) % 7; return addDays(s, -k); },
  chip(x) { const cls = x.h.status === 'Held' ? 'held' : Hearings.isUrgent(x.h) ? 'urgent' : ''; return `<a class="chip ${cls}" href="#/case/${x.c.id}" title="${esc(x.c.caseNo + ' · ' + x.c.court + ' · ' + (x.h.purpose || ''))}">${esc(x.c.caseNo)} · ${esc(Q.clientName(x.c.clientId).split(' ')[0])}</a>`; },
  card(x) {
    const st = x.h.status === 'Scheduled' && x.h.date < todayStr() ? 'Missed' : x.h.status, urgent = Hearings.isUrgent(x.h);
    return `<div class="hearing-card ${urgent ? 'urgent' : ''} ${x.h.status === 'Held' ? 'held' : ''}"><div><b><a href="#/case/${x.c.id}">${esc(x.c.caseNo)}</a></b> – ${esc(x.c.title)} ${urgent ? '<span class="badge b-red">Urgent</span>' : ''} ${UI.badge(st)}
      <div class="muted small">${fmtDate(x.h.date)} · ${esc(x.c.court)}${x.c.courtNo ? ' · ' + esc(x.c.courtNo) : ''} · Client: ${esc(Q.clientName(x.c.clientId))} · Advocate: ${esc(x.c.advocate)}</div><div>Purpose: <b>${esc(x.h.purpose || '—')}</b></div></div>
      <div class="page-actions">${x.h.status === 'Scheduled' && x.h.date <= todayStr() && can('proceedings', 'create') ? UI.btn('Record proceeding', 'gavel', `data-rec="${x.c.id}|${x.h.date}"`, 'btn-primary btn-sm') : ''}${x.h.status === 'Scheduled' && can('whatsapp', 'create') ? UI.btn('Reminder', 'message-circle', `data-wa="${x.c.id}"`, 'btn-outline btn-sm') : ''}<a class="btn btn-outline btn-sm" href="#/case/${x.c.id}">Open case</a></div></div>`;
  },
  title() {
    const a = new Date(this.anchor + 'T00:00:00');
    if (this.view === 'month') return a.toLocaleString('en-IN', { month: 'long', year: 'numeric' });
    if (this.view === 'week') { const m = this.mondayOf(this.anchor); return `${fmtDate(m)} – ${fmtDate(addDays(m, 6))}`; }
    if (this.view === 'day') return a.toLocaleString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    return 'Hearing list';
  },
  shift(n) {
    const a = new Date(this.anchor + 'T00:00:00');
    if (this.view === 'month') { a.setMonth(a.getMonth() + n, 1); this.anchor = toStr(a); } else this.anchor = addDays(this.anchor, this.view === 'week' ? 7 * n : n);
  },
  body(el) {
    const items = this.items(), t = todayStr(), by = d => items.filter(x => x.h.date === d);
    if (this.view === 'month') {
      const a = new Date(this.anchor + 'T00:00:00'), first = toStr(new Date(a.getFullYear(), a.getMonth(), 1)), start = this.mondayOf(first); let html = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(d => `<div class="cal-dow">${d}</div>`).join('');
      for (let i = 0; i < 42; i++) {
        const d = addDays(start, i), list = by(d), other = monthKey(d) !== monthKey(first);
        if (i >= 35 && other) break;
        html += `<div class="cal-cell ${other ? 'other' : ''} ${d === t ? 'today' : ''}"><div class="dn"><span>${+d.slice(8)}</span>${list.length ? `<span class="tag">${list.length}</span>` : ''}</div>${list.slice(0, 3).map(x => this.chip(x)).join('')}${list.length > 3 ? `<span class="chip-more" data-day="${d}">+${list.length - 3} more</span>` : ''}</div>`;
      }
      el.innerHTML = `<div class="cal-grid">${html}</div>`;
    } else if (this.view === 'week') {
      const m = this.mondayOf(this.anchor);
      el.innerHTML = `<div class="grid" style="grid-template-columns:repeat(7,minmax(130px,1fr));overflow-x:auto">${[0, 1, 2, 3, 4, 5, 6].map(i => { const d = addDays(m, i), list = by(d); return `<div class="card week-col ${d === t ? 'today' : ''}" style="margin:0;${d === t ? 'border-color:var(--gold)' : ''}"><div class="card-h" style="padding:8px 10px"><b>${new Date(d + 'T00:00:00').toLocaleString('en-IN', { weekday: 'short' })} ${+d.slice(8)}</b>${list.length ? `<span class="tag">${list.length}</span>` : ''}</div><div class="card-b" style="padding:8px">${list.map(x => this.chip(x)).join('') || '<span class="muted small">—</span>'}</div></div>`; }).join('')}</div>`;
    } else if (this.view === 'day') {
      const list = by(this.anchor); el.innerHTML = list.length ? list.map(x => this.card(x)).join('') : UI.emptyState('calendar-days', 'No hearings on this day', 'Use the arrows or Today to navigate.');
    } else {
      el.innerHTML = `<div class="card flush"><div id="cal-list"></div></div>`;
      const scope = this.scope; const keep = x => scope === 'today' ? x.h.date === t : scope === 'upcoming' ? x.h.date >= t && x.h.status === 'Scheduled' : scope === 'past' ? x.h.date < t : true;
      UI.table(el.querySelector('#cal-list'), {
        module: 'calendar', csvName: 'hearings', title: 'Hearing List', rows: () => this.items().filter(keep).map(x => ({ id: x.h.id, ...x.h, c: x.c })).sort((a, b) => scope === 'past' ? b.date.localeCompare(a.date) : a.date.localeCompare(b.date)),
        filters: [{ k: 'status', l: 'Status' }], searchExtra: r => r.c.caseNo + ' ' + r.c.title + ' ' + Q.clientName(r.c.clientId),
        toolbar: `<div class="seg" id="scope-seg">${[['today', 'Today'], ['upcoming', 'Upcoming'], ['past', 'Past'], ['all', 'All']].map(([k, l]) => `<button data-sc="${k}" class="${scope === k ? 'active' : ''}">${l}</button>`).join('')}</div>`,
        cols: [{ k: 'date', l: 'Date', csv: r => r.date, fmt: r => `${fmtDate(r.date)} ${Hearings.isUrgent(r) ? '<span class="badge b-red">Urgent</span>' : ''}` }, { k: 'cn', l: 'Case', csv: r => r.c.caseNo, fmt: r => `<a href="#/case/${r.c.id}"><b>${esc(r.c.caseNo)}</b></a><div class="muted small">${esc(r.c.title)}</div>` }, { k: 'cl', l: 'Client', csv: r => Q.clientName(r.c.clientId), fmt: r => esc(Q.clientName(r.c.clientId)) },
          { k: 'ct', l: 'Court', csv: r => r.c.court, fmt: r => esc(r.c.court) }, { k: 'ad', l: 'Advocate', csv: r => r.c.advocate, fmt: r => esc(r.c.advocate) }, { k: 'purpose', l: 'Purpose' }, { k: 'status', l: 'Status', csv: r => r.status, fmt: r => UI.badge(r.status === 'Scheduled' && r.date < t ? 'Missed' : r.status) }],
        onRow: r => location.hash = '#/case/' + r.c.id, rowClass: r => Hearings.isUrgent(r) ? 'row-urgent' : '',
        empty: { icon: 'calendar-days', title: 'No hearings in this view', text: 'Hearings are created from case registration and court proceedings.' }
      });
      el.querySelectorAll('[data-sc]').forEach(b => b.onclick = () => { Cal.scope = b.dataset.sc; Cal.body(el); });
    }
    UI.icons();
    el.querySelectorAll('[data-day]').forEach(x => x.onclick = () => { Cal.view = 'day'; Cal.anchor = x.dataset.day; Cal.render(); });
    el.querySelectorAll('[data-rec]').forEach(b => b.onclick = () => { const [c, d] = b.dataset.rec.split('|'); Proceedings.form(c, d); });
    el.querySelectorAll('[data-wa]').forEach(b => b.onclick = () => { const c = Q.case(b.dataset.wa); WA.compose({ clientId: c.clientId, caseId: c.id, template: 'hearing_reminder' }); });
  },
  render() {
    const h = this.host, t = todayStr();
    const items = DB.all('hearings').filter(x => x.status === 'Scheduled'), todayN = items.filter(x => x.date === t).length, upN = items.filter(x => x.date > t).length, missed = items.filter(x => x.date < t).length;
    const sel = (k, l, opts) => `<select class="input sel-sm" data-cf="${k}"><option value="">All ${l}</option>${normOpts(opts).map(o => `<option value="${esc(o.v)}" ${this.f[k] === o.v ? 'selected' : ''}>${esc(o.l)}</option>`).join('')}</select>`;
    h.innerHTML = UI.pageHead('Hearing Calendar', 'Central court-date tracker – hearings are created from cases and court proceedings') +
      `<div class="grid g4" style="margin-bottom:16px"><div class="kpi"><div class="kpi-ic k-red"><i data-lucide="gavel"></i></div><div><b>${todayN}</b><span>Today's hearings</span></div></div><div class="kpi"><div class="kpi-ic k-blue"><i data-lucide="calendar-days"></i></div><div><b>${upN}</b><span>Upcoming hearings</span></div></div><div class="kpi"><div class="kpi-ic k-orange"><i data-lucide="triangle-alert"></i></div><div><b>${missed}</b><span>Past dates awaiting proceeding entry</span></div></div><div class="kpi"><div class="kpi-ic k-green"><i data-lucide="circle-check"></i></div><div><b>${DB.all('hearings').filter(x => x.status === 'Held').length}</b><span>Hearings held (history)</span></div></div></div>
      <div class="card"><div class="toolbar"><div class="cal-nav"><button class="btn btn-outline btn-sm" id="c-prev"><i data-lucide="chevron-left"></i></button><button class="btn btn-outline btn-sm" id="c-today">Today</button><button class="btn btn-outline btn-sm" id="c-next"><i data-lucide="chevron-right"></i></button><span class="cal-title">${this.title()}</span></div><span class="spacer"></span>
        <div class="seg" id="c-views">${['month', 'week', 'day', 'list'].map(v => `<button data-v="${v}" class="${this.view === v ? 'active' : ''}">${v[0].toUpperCase() + v.slice(1)}</button>`).join('')}</div></div>
        <div class="toolbar">${sel('court', 'courts', Opt.master('courts'))}${sel('advocate', 'advocates', Opt.master('advocates'))}${sel('clientId', 'clients', Opt.clients())}${sel('caseId', 'cases', Opt.cases())}</div><div class="card-b" id="cal-body"></div></div>
      <div id="ecr"></div>`;
    UI.icons();
    h.querySelector('#c-prev').onclick = () => { this.shift(-1); this.render(); }; h.querySelector('#c-next').onclick = () => { this.shift(1); this.render(); }; h.querySelector('#c-today').onclick = () => { this.anchor = todayStr(); this.render(); };
    h.querySelectorAll('#c-views [data-v]').forEach(b => b.onclick = () => { this.view = b.dataset.v; this.render(); });
    h.querySelectorAll('[data-cf]').forEach(s => s.onchange = () => { this.f[s.dataset.cf] = s.value; this.render(); });
    this.body(h.querySelector('#cal-body')); this.ecourts(h.querySelector('#ecr'));
  },
  ecourts(el) {
    el.innerHTML = `<div class="card flush"><div class="card-h"><h3>E-Courts reference register</h3><span class="muted small">Manual reference only – no automatic synchronisation with E-Courts</span></div><div id="ec-t"></div></div>`;
    UI.table(el.querySelector('#ec-t'), {
      module: 'calendar', csvName: 'ecourts-reference', title: 'E-Courts Reference Register', rows: () => DB.all('cases'), filters: [{ k: 'court', l: 'Courts' }],
      cols: [{ k: 'cnr', l: 'CNR', fmt: r => `<span class="idc">${esc(r.cnr) || '—'}</span>` }, { k: 'caseNo', l: 'Case no.', fmt: r => `<a href="#/case/${r.id}"><b>${esc(r.caseNo)}</b></a>` }, { k: 'court', l: 'Court' }, { k: 'lc', l: 'Last checked', csv: r => (r.eCourts || {}).lastChecked, sortVal: r => (r.eCourts || {}).lastChecked || '', fmt: r => fmtDate((r.eCourts || {}).lastChecked) },
        { k: 'lb', l: 'Checked by', csv: r => (r.eCourts || {}).lastCheckedBy, fmt: r => esc((r.eCourts || {}).lastCheckedBy) || '—' }, { k: 'st', l: 'Latest manual status', csv: r => (r.eCourts || {}).status, fmt: r => esc((r.eCourts || {}).status) || '<span class="muted">Not checked</span>' }],
      actions: r => `<a class="btn-icon" title="Open E-Courts" target="_blank" rel="noopener noreferrer" href="${esc((r.eCourts || {}).link || 'https://services.ecourts.gov.in/ecourtindia_v6/')}"><i data-lucide="external-link"></i></a>` + (can('cases', 'edit') ? UI.iconBtn('check', 'Record manual check', `data-act="chk" data-id="${r.id}"`) : ''),
      onAction: (a, id) => Cases.ecourtsForm(id)
    });
  }
};
Router.register('calendar', host => { Cal.host = host; Cal.render(); });
