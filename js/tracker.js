'use strict';
/* =====================================================================
   Date-wise case tracking on the dashboard:
   - date strip (with hearing counts) → cases listed for the chosen day
   - status buckets: update pending / today / tomorrow / this week / 30 days / no date
   - custom date range with CSV export
   Plus a "Legal updates" card from Knowledge R&D.
   ===================================================================== */
const Tracker = {
  start: null, sel: null, mode: 'day', bucket: 'today', from: '', to: '',
  live: c => !['Closed', 'Disposed'].includes(c.status),
  entries() {
    const hs = DB.all('hearings').map(h => ({ date: h.date, purpose: h.purpose, status: h.status, c: Q.case(h.caseId) })).filter(x => x.c);
    DB.all('cases').filter(c => c.nextHearing && this.live(c) && !hs.some(x => x.c.id === c.id && x.date === c.nextHearing)).forEach(c => hs.push({ date: c.nextHearing, purpose: c.nextHearingPurpose, status: 'Scheduled', c }));
    return hs;
  },
  buckets() {
    const t = todayStr(), e = this.entries().filter(x => x.status === 'Scheduled'), within = (x, a, b) => x.date >= addDays(t, a) && x.date <= addDays(t, b);
    return [
      { id: 'over', l: 'Update pending', ic: 'triangle-alert', k: 'red', hint: 'Hearing ki tareekh nikal gayi, proceeding record nahi hui', rows: e.filter(x => x.date < t) },
      { id: 'today', l: 'Aaj', ic: 'gavel', k: 'red', rows: e.filter(x => x.date === t) },
      { id: 'tom', l: 'Kal', ic: 'alarm-clock', k: 'orange', rows: e.filter(x => x.date === addDays(t, 1)) },
      { id: 'week', l: 'Is hafte (2–7 din)', ic: 'calendar-range', k: 'blue', rows: e.filter(x => within(x, 2, 7)) },
      { id: 'month', l: '8–30 din', ic: 'calendar-days', k: 'navy', rows: e.filter(x => within(x, 8, 30)) },
      { id: 'none', l: 'Next date nahi', ic: 'calendar-x2', k: 'grey', hint: 'Active cases jinki agli tareekh set nahi', rows: DB.all('cases').filter(c => this.live(c) && !c.nextHearing).map(c => ({ date: '', purpose: 'Next date update karein', status: 'No date', c })) }
    ];
  },
  rel(d) { if (!d) return ''; const n = diffDays(d, todayStr()); return n === 0 ? 'Aaj' : n === 1 ? 'Kal' : n === -1 ? 'Kal tha' : n > 0 ? `${n} din me` : `${-n} din pehle`; },
  card(x) {
    const c = x.c, t = todayStr(), st = !x.date ? 'none' : x.status !== 'Scheduled' ? 'held' : x.date < t ? 'over' : x.date === t ? 'today' : diffDays(x.date, t) <= 2 ? 'soon' : 'later';
    const last = DB.all('proceedings').filter(p => p.caseId === c.id).sort((a, b) => b.hearingDate.localeCompare(a.hearingDate))[0];
    const d = x.date ? new Date(x.date + 'T00:00:00') : null;
    return `<div class="tk-card s-${st}"><a class="tk-date" href="#/case/${c.id}">${d ? `<b>${d.getDate()}</b><span>${MONTHS[d.getMonth()]}</span><em>${d.toLocaleDateString('en-IN', { weekday: 'short' })}</em>` : '<b>?</b><span>No date</span>'}</a>
      <div class="tk-main"><div class="tk-top"><a href="#/case/${c.id}"><b>${esc(c.caseNo)}</b></a>${UI.badge(x.status === 'Scheduled' ? c.status : x.status)}${x.date ? `<span class="tk-rel">${this.rel(x.date)}</span>` : ''}</div>
        <div class="tk-title">${esc(c.title)}</div>
        <div class="tk-meta"><span><i data-lucide="user"></i>${esc(Q.clientName(c.clientId))}</span><span><i data-lucide="landmark"></i>${esc(c.court)}</span><span><i data-lucide="scale"></i>${esc(c.advocate || '—')}</span></div>
        ${x.purpose ? `<div class="tk-purpose"><i data-lucide="target"></i>${esc(x.purpose)}</div>` : ''}
        ${last ? `<div class="tk-last"><b>Last (${fmtDate(last.hearingDate)}):</b> ${esc((last.outcome || '').slice(0, 110))}</div>` : ''}</div>
      <div class="tk-act"><a class="btn btn-sm btn-outline" href="#/case/${c.id}">Open</a>${can('whatsapp', 'create') && x.date && x.date >= t ? `<button class="btn btn-sm btn-wa" data-twa="${c.id}" title="Client ko reminder"><i data-lucide="message-circle"></i></button>` : ''}</div></div>`;
  },
  dayList(d) {
    const rows = this.entries().filter(x => x.date === d).sort((a, b) => a.c.caseNo.localeCompare(b.c.caseNo));
    const procs = DB.all('proceedings').filter(p => p.hearingDate === d && !rows.some(r => r.c.id === p.caseId)).map(p => ({ date: d, purpose: p.type + ' – recorded', status: 'Held', c: Q.case(p.caseId) })).filter(x => x.c);
    const tasks = can('tasks', 'view') ? DB.all('tasks').filter(k => k.dueDate === d && k.status !== 'Completed') : [];
    const all = rows.concat(procs);
    return (all.length ? all.map(x => this.card(x)).join('') : `<div class="tk-empty"><i data-lucide="calendar-check"></i><span>${fmtDate(d)} ko koi hearing nahi.</span></div>`) +
      (tasks.length ? `<div class="tk-sub">Is din ke due tasks</div>${tasks.map(k => `<a class="tk-task" href="#/tasks"><i data-lucide="list-checks"></i><span><b>${esc(k.title)}</b><small>${esc(k.assignedTo)}${k.caseId ? ' · ' + esc(Q.caseNo(k.caseId)) : ''}</small></span>${UI.badge(Tasks.eff(k))}</a>`).join('')}` : '');
  },
  draw(root) {
    const t = todayStr(); if (!this.sel) this.sel = t; if (!this.start) this.start = addDays(t, -3);
    const ents = this.entries(), cnt = {}; ents.forEach(x => { cnt[x.date] = (cnt[x.date] || 0) + 1; });
    const bs = this.buckets(), body = root.querySelector('.tk-body'), days = [...Array(21)].map((_, i) => addDays(this.start, i));
    root.querySelector('.tk-buckets').innerHTML = bs.map(b => `<button class="tk-bk k-${b.k} ${this.mode === 'bucket' && this.bucket === b.id ? 'on' : ''}" data-bk="${b.id}" title="${esc(b.hint || '')}"><i data-lucide="${b.ic}"></i><b>${b.rows.length}</b><span>${b.l}</span></button>`).join('');
    root.querySelectorAll('[data-md]').forEach(x => x.classList.toggle('on', x.dataset.md === this.mode));
    if (this.mode === 'day') {
      body.innerHTML = `<div class="tk-nav"><button class="btn-icon" data-sh="-7" title="Pichla hafta"><i data-lucide="chevron-left"></i></button><div class="tk-strip">${days.map(d => { const x = new Date(d + 'T00:00:00'), n = cnt[d] || 0; return `<button class="tk-day ${d === this.sel ? 'on' : ''} ${d === t ? 'today' : ''} ${x.getDay() === 0 ? 'sun' : ''}" data-d="${d}"><small>${x.toLocaleDateString('en-IN', { weekday: 'short' })}</small><b>${x.getDate()}</b><small>${MONTHS[x.getMonth()]}</small>${n ? `<i>${n}</i>` : ''}</button>`; }).join('')}</div><button class="btn-icon" data-sh="7" title="Agla hafta"><i data-lucide="chevron-right"></i></button>
        <input type="date" class="input tk-jump" value="${this.sel}" title="Kisi bhi tareekh par jaayein"><button class="btn btn-sm btn-outline" data-today>Aaj</button></div>
        <div class="tk-dh"><b>${new Date(this.sel + 'T00:00:00').toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</b><span class="muted">${this.rel(this.sel) || ''}</span></div><div class="tk-list">${this.dayList(this.sel)}</div>`;
      const on = body.querySelector('.tk-day.on'); if (on) on.scrollIntoView({ block: 'nearest', inline: 'center' });
    } else if (this.mode === 'bucket') {
      const b = bs.find(x => x.id === this.bucket) || bs[1], rows = b.rows.slice().sort((a, c) => (a.date || '9').localeCompare(c.date || '9'));
      body.innerHTML = `<div class="tk-dh"><b>${esc(b.l)}</b><span class="muted">${rows.length} case(s)${b.hint ? ' · ' + esc(b.hint) : ''}</span></div><div class="tk-list">${rows.length ? rows.map(x => this.card(x)).join('') : '<div class="tk-empty"><i data-lucide="circle-check"></i><span>Is group me kuch nahi.</span></div>'}</div>`;
    } else {
      if (!this.from) { this.from = t; this.to = addDays(t, 30); }
      const rows = ents.filter(x => x.date >= this.from && x.date <= this.to).sort((a, b) => a.date.localeCompare(b.date)); let last = '';
      body.innerHTML = `<div class="tk-range"><label>From <input type="date" class="input" data-rf value="${this.from}"></label><label>To <input type="date" class="input" data-rt value="${this.to}"></label>
        <div class="tk-quick">${[['Last 30 din', -30, 0], ['Next 7 din', 0, 7], ['Next 30 din', 0, 30], ['Next 90 din', 0, 90]].map(q => `<button class="kb-chip" data-q="${q[1]},${q[2]}">${q[0]}</button>`).join('')}</div><span class="spacer"></span><span class="muted small">${rows.length} hearing(s)</span>${rows.length ? '<button class="btn btn-sm btn-outline" data-csv><i data-lucide="download"></i> CSV</button>' : ''}</div>
        <div class="tk-list">${rows.length ? rows.map(x => { const h = x.date !== last ? `<div class="tk-sub">${new Date(x.date + 'T00:00:00').toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}</div>` : ''; last = x.date; return h + this.card(x); }).join('') : '<div class="tk-empty"><i data-lucide="calendar-search"></i><span>Is range me koi hearing nahi.</span></div>'}</div>`;
      this._rows = rows;
    }
    UI.icons();
  },
  mount(host) {
    if (!can('cases', 'view')) return;
    const el = document.createElement('section'); el.className = 'card tk-wrap';
    el.innerHTML = `<div class="card-h"><h3><i data-lucide="calendar-search"></i> Case tracking – date wise</h3><div class="tk-mode"><button data-md="day">Calendar</button><button data-md="bucket">Status</button><button data-md="range">Date range</button></div></div><div class="tk-buckets"></div><div class="card-b tk-body"></div>`;
    const grids = host.querySelectorAll(':scope > .grid.g6'), anchor = grids[grids.length - 1];
    if (anchor) anchor.after(el); else host.appendChild(el);
    el.addEventListener('click', e => {
      const g = s => e.target.closest(s);
      if (g('[data-md]')) { this.mode = g('[data-md]').dataset.md; this.draw(el); return; }
      if (g('[data-bk]')) { this.mode = 'bucket'; this.bucket = g('[data-bk]').dataset.bk; this.draw(el); return; }
      if (g('[data-d]')) { this.sel = g('[data-d]').dataset.d; this.draw(el); return; }
      if (g('[data-sh]')) { this.start = addDays(this.start, +g('[data-sh]').dataset.sh); this.draw(el); return; }
      if (g('[data-today]')) { this.sel = todayStr(); this.start = addDays(this.sel, -3); this.draw(el); return; }
      if (g('[data-q]')) { const [a, b] = g('[data-q]').dataset.q.split(',').map(Number); this.from = addDays(todayStr(), a); this.to = addDays(todayStr(), b); this.draw(el); return; }
      if (g('[data-csv]')) { UI.csv('hearings_' + this.from + '_to_' + this.to, ['Date', 'Case No', 'Title', 'Client', 'Court', 'Advocate', 'Purpose', 'Status'], (this._rows || []).map(x => [x.date, x.c.caseNo, x.c.title, Q.clientName(x.c.clientId), x.c.court, x.c.advocate, x.purpose || '', x.status])); return; }
      if (g('[data-twa]')) { const c = Q.case(g('[data-twa]').dataset.twa); WA.compose({ clientId: c.clientId, caseId: c.id, template: c.nextHearing === addDays(todayStr(), 1) ? 'hearing_tomorrow' : 'hearing_reminder' }); }
    });
    el.addEventListener('change', e => {
      if (e.target.matches('.tk-jump') && e.target.value) { this.sel = e.target.value; this.start = addDays(this.sel, -3); this.draw(el); }
      if (e.target.matches('[data-rf]')) { this.from = e.target.value; this.draw(el); }
      if (e.target.matches('[data-rt]')) { this.to = e.target.value; this.draw(el); }
    });
    this.draw(el);
  },
  kbCard(host) {
    if (!can('knowledge', 'view') || typeof KB === 'undefined') return;
    const col = host.querySelector('.g-main > div:last-child'); if (!col) return;
    const list = DB.all('knowledge').filter(k => k.status !== 'Archived').sort((a, b) => (b.created_at || '').localeCompare(a.created_at || '')).slice(0, 4), un = KB.unread().length;
    const el = document.createElement('div');
    el.innerHTML = UI.card(`<i data-lucide="library"></i> Legal updates ${un ? `<span class="badge b-red">${un} new</span>` : ''}`, list.length ? list.map(k => `<button class="kb-iu" data-kb="${k.id}"><i data-lucide="${KB.icon(k.type)}"></i><span><b>${esc(k.title)}</b><small>${esc(k.type)} · ${k.effectiveDate ? 'lagoo ' + fmtDate(k.effectiveDate) : fmtDate(k.publishedDate)}</small></span>${KB.isRead(k) ? '' : '<span class="kb-new">NEW</span>'}</button>`).join('') : '<p class="muted">Abhi koi update nahi.</p>', '<a href="#/knowledge" class="btn btn-outline btn-sm">Knowledge R&D</a>', 'kb-dash');
    const card = el.firstElementChild; col.prepend(card);
    card.addEventListener('click', e => { const c = e.target.closest('[data-kb]'); if (c) KB.view(c.dataset.kb); });
  }
};
(function () {
  const base = Dash.render.bind(Dash);
  Dash.render = function (host) { base(host); try { Tracker.mount(host); Tracker.kbCard(host); UI.icons(); } catch (e) { console.error('tracker', e); } };
})();
