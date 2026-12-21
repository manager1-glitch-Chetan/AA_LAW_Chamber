'use strict';
/* Task Management */
const Tasks = {
  eff(t) { return t.status !== 'Completed' && t.dueDate && t.dueDate < todayStr() ? 'Overdue' : t.status; },
  fields() {
    return [
      { name: 'title', label: 'Task title', required: true, full: true }, { name: 'caseId', label: 'Linked case', type: 'search', options: Opt.cases() }, { name: 'clientId', label: 'Client', type: 'search', options: Opt.clients() },
      { name: 'description', label: 'Task description', type: 'textarea', full: true, rows: 2 }, { name: 'assignedTo', label: 'Assigned to', type: 'select', options: Opt.users(), required: true }, { name: 'priority', label: 'Priority', type: 'select', options: Opt.master('priorities'), required: true, placeholder: false },
      { name: 'startDate', label: 'Start date', type: 'date', required: true }, { name: 'dueDate', label: 'Due date', type: 'date', required: true, validate: (v, all) => all.startDate && v < all.startDate ? 'Due date cannot be before the start date' : '' },
      { name: 'status', label: 'Status', type: 'select', options: ['Pending', 'In Progress', 'Completed'], placeholder: false }, { name: 'attach', label: 'Attachment (optional)', type: 'file' }
    ];
  },
  form(id, defaults) {
    const ex = id ? DB.find('tasks', id) : null; if (!guard('tasks', ex ? 'edit' : 'create')) return;
    UI.formModal({
      title: ex ? 'Edit Task' : 'Assign New Task', fields: this.fields(), values: ex || Object.assign({ startDate: todayStr(), dueDate: addDays(todayStr(), 3), priority: 'Medium', status: 'Pending', assignedTo: Auth.user.name }, defaults || {}),
      onOpen: ctx => { if (defaults && defaults.caseId) { const c = Q.case(defaults.caseId); if (c) { ctx.set('clientId', c.clientId); ctx.set('assignedTo', c.advocate); } } },
      onChange: (n, ctx) => { if (n === 'caseId') { const c = Q.case(ctx.get('caseId')); if (c) { ctx.set('clientId', c.clientId); } } },
      onSave: async v => {
        let attachKey = ex ? ex.attachKey : '', attachName = ex ? ex.attachName : '';
        if (v.attach.length) { if (v.attach[0].size > DOC_MAX) throw new Error('Attachment is larger than 25 MB'); attachKey = await Files.save(v.attach[0], 'task'); attachName = v.attach[0].name; }
        const rec = { title: v.title, caseId: v.caseId, clientId: v.clientId, description: v.description, assignedTo: v.assignedTo, startDate: v.startDate, dueDate: v.dueDate, priority: v.priority, attachKey, attachName };
        if (ex) {
          const hist = (ex.history || []).concat([{ at: new Date().toISOString(), by: Auth.user.name, action: 'Edited' }]);
          Object.assign(rec, { history: hist }); if (v.status !== ex.status) { Tasks.applyStatus(rec, v.status, hist); }
          DB.update('tasks', id, rec); Log('Record Updated', 'tasks', id, v.title, v.caseId); UI.toast('Task updated');
        } else {
          Object.assign(rec, { status: 'Pending', completedAt: '', history: [{ at: new Date().toISOString(), by: Auth.user.name, action: 'Created and assigned to ' + v.assignedTo }] }); if (v.status !== 'Pending') this.applyStatus(rec, v.status, rec.history);
          const t = DB.insert('tasks', rec); Log('Record Created', 'tasks', t.id, `${v.title} → ${v.assignedTo}`, v.caseId); UI.toast('Task ' + t.id + ' assigned');
        }
        Router.resolve();
      }
    });
  },
  applyStatus(rec, status, hist) { rec.status = status; rec.completedAt = status === 'Completed' ? new Date().toISOString() : ''; (hist || rec.history).push({ at: new Date().toISOString(), by: Auth.user.name, action: 'Status → ' + status }); },
  setStatus(id, status) {
    const t = DB.find('tasks', id); if (!can('tasks', 'edit') && t.assignedTo !== Auth.user.name) return UI.toast('You can only update tasks assigned to you.', 'error');
    const rec = { history: (t.history || []).slice() }; this.applyStatus(rec, status, rec.history); DB.update('tasks', id, rec);
    Log(status === 'Completed' ? 'Task Completed' : 'Record Updated', 'tasks', id, `${t.title} → ${status}`, t.caseId); UI.toast('Task marked ' + status); Router.resolve();
  },
  async remove(id) {
    if (!guard('tasks', 'delete')) return; const t = DB.find('tasks', id);
    if (!await UI.confirm(`Delete task <b>${esc(t.title)}</b>?`, { danger: true, ok: 'Delete' })) return;
    Files.remove(t.attachKey); DB.remove('tasks', id); Log('Record Deleted', 'tasks', id, t.title, t.caseId); UI.toast('Task deleted'); Router.resolve();
  },
  table(host, scope = {}) {
    const rows = () => DB.all('tasks').filter(t => (!scope.caseId || t.caseId === scope.caseId) && (!scope.clientId || t.clientId === scope.clientId) && (!scope.assignedTo || t.assignedTo === scope.assignedTo)).map(t => Object.assign({}, t, { es: Tasks.eff(t) }));
    const t = UI.table(host, {
      module: 'tasks', csvName: 'tasks', title: 'Task List', rows, filters: [{ k: 'es', l: 'Status' }, ...(scope.assignedTo ? [] : [{ k: 'assignedTo', l: 'Assignees' }]), { k: 'priority', l: 'Priorities' }],
      searchExtra: r => Q.caseNo(r.caseId) + ' ' + Q.clientName(r.clientId),
      cols: [{ k: 'id', l: 'ID', fmt: r => `<span class="idc">${r.id}</span>` }, { k: 'title', l: 'Task', fmt: r => `<b>${esc(r.title)}</b>${r.attachName ? ` <a href="javascript:void(0)" data-act="att" data-id="${r.id}" title="${esc(r.attachName)}"><i data-lucide="paperclip"></i></a>` : ''}${r.description ? `<div class="muted small">${esc(r.description).slice(0, 80)}</div>` : ''}` },
        ...(scope.caseId ? [] : [{ k: 'caseId', l: 'Case', csv: r => Q.caseNo(r.caseId), fmt: r => r.caseId ? `<a href="#/case/${r.caseId}">${esc(Q.caseNo(r.caseId))}</a>` : '—' }]),
        { k: 'assignedTo', l: 'Assigned to' }, { k: 'dueDate', l: 'Due', csv: r => r.dueDate, fmt: r => `<span style="${r.es === 'Overdue' ? 'color:var(--red);font-weight:600' : ''}">${fmtDate(r.dueDate)}</span>` }, { k: 'priority', l: 'Priority', fmt: r => UI.badge(r.priority) }, { k: 'es', l: 'Status', fmt: r => UI.badge(r.es) }],
      toolbar: can('tasks', 'create') ? UI.btn('Assign task', 'plus', 'data-newtask', 'btn-gold btn-sm') : '',
      actions: r => Tasks._actions(r),
      rowClass: r => r.es === 'Overdue' ? 'row-urgent' : '',
      onAction: (a, id) => ({ start: () => Tasks.setStatus(id, 'In Progress'), done: () => Tasks.setStatus(id, 'Completed'), reopen: () => Tasks.setStatus(id, 'In Progress'), edit: () => Tasks.form(id), del: () => Tasks.remove(id), att: () => { const t = DB.find('tasks', id); Files.download(t.attachKey, t.attachName); } }[a]()),
      empty: { icon: 'list-checks', title: 'No tasks', text: 'Assign tasks to advocates and staff.' }
    });
    host.querySelectorAll('[data-newtask]').forEach(b => b.onclick = () => Tasks.form(null, scope.caseId ? { caseId: scope.caseId } : undefined));
    return t;
  }
};
Tasks._actions = r => {
  const mine = r.assignedTo === (Auth.user && Auth.user.name), canUpd = can('tasks', 'edit') || mine; let h = '';
  if (canUpd && r.status === 'Pending') h += UI.iconBtn('play', 'Start', `data-act="start" data-id="${r.id}"`);
  if (canUpd && r.status !== 'Completed') h += UI.iconBtn('circle-check', 'Mark complete', `data-act="done" data-id="${r.id}"`);
  if (canUpd && r.status === 'Completed') h += UI.iconBtn('rotate-ccw', 'Reopen', `data-act="reopen" data-id="${r.id}"`);
  if (can('tasks', 'edit')) h += UI.iconBtn('pencil', 'Edit', `data-act="edit" data-id="${r.id}"`);
  if (can('tasks', 'delete')) h += UI.iconBtn('trash-2', 'Delete', `data-act="del" data-id="${r.id}"`, 'danger');
  return h;
};

Router.register('tasks', host => {
  host.innerHTML = UI.pageHead('Task Management', 'Assign, track and complete work across cases', can('tasks', 'create') ? UI.btn('Assign task', 'plus', 'id="add-task"', 'btn-gold') : '') + '<div id="tk-tabs"></div>';
  const a = host.querySelector('#add-task'); if (a) a.onclick = () => Tasks.form();
  const all = DB.all('tasks'), me = Auth.user.name, cnt = s => all.filter(t => Tasks.eff(t) === s).length;
  UI.tabs(host.querySelector('#tk-tabs'), [
    { id: 'all', label: 'All Tasks', icon: 'list-checks', badge: all.length, render: b => { b.innerHTML = `<div class="grid g4" style="margin-bottom:14px">${[['Pending', 'k-orange', 'clock'], ['In Progress', 'k-blue', 'loader'], ['Completed', 'k-green', 'circle-check'], ['Overdue', 'k-red', 'triangle-alert']].map(([s, k, i]) => `<div class="kpi"><div class="kpi-ic ${k}"><i data-lucide="${i}"></i></div><div><b>${cnt(s)}</b><span>${s}</span></div></div>`).join('')}</div><div class="card flush"><div id="tk-all"></div></div>`; Tasks.table(b.querySelector('#tk-all')); } },
    { id: 'mine', label: 'My Tasks', icon: 'user-check', badge: all.filter(t => t.assignedTo === me && t.status !== 'Completed').length, render: b => { b.innerHTML = '<div class="card flush"><div id="tk-me"></div></div>'; Tasks.table(b.querySelector('#tk-me'), { assignedTo: me }); } },
    { id: 'plan', label: 'Daily Planner', icon: 'calendar-check', render: b => Tasks.planner(b) },
    { id: 'staff', label: 'Staff-wise Report', icon: 'chart-column', render: b => Tasks.staffReport(b) },
    { id: 'hist', label: 'Completion History', icon: 'history', render: b => Tasks.completionHistory(b) }
  ], { key: 'tasks' });
});

Tasks.planner = function (b) {
  const st = Tasks._pd || (Tasks._pd = { d: todayStr(), who: '' });
  const draw = () => {
    const prio = { Urgent: 0, High: 1, Medium: 2, Low: 3 };
    const tasks = DB.all('tasks').filter(t => t.startDate <= st.d && (t.dueDate >= st.d || (t.status !== 'Completed' && t.dueDate < st.d && st.d === todayStr())) && (t.status !== 'Completed' || (t.completedAt || '').slice(0, 10) === st.d) && (!st.who || t.assignedTo === st.who)).sort((x, y) => (prio[x.priority] ?? 9) - (prio[y.priority] ?? 9));
    const hs = DB.all('hearings').filter(h => h.date === st.d && h.status !== 'Rescheduled').map(h => ({ h, c: Q.case(h.caseId) })).filter(x => x.c && (!st.who || x.c.advocate === st.who));
    b.innerHTML = `<div class="card"><div class="card-b" style="display:flex;gap:10px;flex-wrap:wrap;align-items:center"><button class="btn btn-outline btn-sm" id="pl-prev"><i data-lucide="chevron-left"></i></button><input type="date" class="input" id="pl-d" value="${st.d}" style="width:auto"><button class="btn btn-outline btn-sm" id="pl-next"><i data-lucide="chevron-right"></i></button><button class="btn btn-outline btn-sm" id="pl-today">Today</button><select class="input sel-sm" id="pl-who"><option value="">Everyone</option>${Opt.users().map(u => `<option ${u === st.who ? 'selected' : ''}>${esc(u)}</option>`).join('')}</select><b style="margin-left:auto">${new Date(st.d + 'T00:00:00').toLocaleString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}</b></div></div>
      <div class="grid g2"><div class="card"><div class="card-h"><h3>Court hearings (${hs.length})</h3></div><div class="card-b">${hs.length ? `<ul class="list">${hs.map(x => `<li><span><a href="#/case/${x.c.id}"><b>${esc(x.c.caseNo)}</b></a><small>${esc(x.c.court)} · ${esc(x.h.purpose || '')} · ${esc(x.c.advocate)}</small></span>${UI.badge(x.h.status)}</li>`).join('')}</ul>` : '<p class="muted">No hearings.</p>'}</div></div>
      <div class="card"><div class="card-h"><h3>Work to do (${tasks.length})</h3></div><div class="card-b">${tasks.length ? `<ul class="list">${tasks.map(t => `<li><span><b>${esc(t.title)}</b><small>${esc(t.assignedTo)} · ${t.caseId ? esc(Q.caseNo(t.caseId)) + ' · ' : ''}due ${fmtDate(t.dueDate)}</small></span><span>${UI.badge(t.priority)} ${UI.badge(Tasks.eff(t))}</span></li>`).join('')}</ul>` : '<p class="muted">Nothing planned.</p>'}</div></div></div>`;
    UI.icons();
    b.querySelector('#pl-d').onchange = e => { st.d = e.target.value || todayStr(); draw(); }; b.querySelector('#pl-prev').onclick = () => { st.d = addDays(st.d, -1); draw(); }; b.querySelector('#pl-next').onclick = () => { st.d = addDays(st.d, 1); draw(); }; b.querySelector('#pl-today').onclick = () => { st.d = todayStr(); draw(); };
    b.querySelector('#pl-who').onchange = e => { st.who = e.target.value; draw(); };
  };
  draw();
};
Tasks.staffReport = function (b) {
  b.innerHTML = '<div class="card flush"><div id="sr"></div></div>';
  UI.table(b.querySelector('#sr'), {
    module: 'tasks', csvName: 'staff-wise-tasks', title: 'Staff-wise Task Report', search: false,
    rows: () => DB.staff().map(u => { const t = DB.all('tasks').filter(x => x.assignedTo === u.name), c = s => t.filter(x => Tasks.eff(x) === s).length; return { id: u.id, name: u.name, role: u.role, total: t.length, pending: c('Pending'), prog: c('In Progress'), done: c('Completed'), over: c('Overdue'), pct: t.length ? Math.round(c('Completed') * 100 / t.length) : 0 }; }),
    cols: [{ k: 'name', l: 'Staff', fmt: r => `<b>${esc(r.name)}</b><div class="muted small">${esc(r.role)}</div>`, csv: r => r.name }, { k: 'total', l: 'Assigned' }, { k: 'pending', l: 'Pending' }, { k: 'prog', l: 'In progress' }, { k: 'done', l: 'Completed' }, { k: 'over', l: 'Overdue', fmt: r => r.over ? `<span class="badge b-red">${r.over}</span>` : '0' },
      { k: 'pct', l: 'Completion', fmt: r => `<div class="progress" style="min-width:90px"><i style="width:${r.pct}%"></i></div><small>${r.pct}%</small>`, csv: r => r.pct + '%' }]
  });
};
Tasks.completionHistory = function (b) {
  b.innerHTML = '<div class="card flush"><div id="ch"></div></div>';
  UI.table(b.querySelector('#ch'), {
    module: 'tasks', csvName: 'task-completion-history', title: 'Task Completion History', rows: () => DB.all('tasks').filter(t => t.status === 'Completed').sort((a, c) => (c.completedAt || '').localeCompare(a.completedAt || '')), filters: [{ k: 'assignedTo', l: 'Assignees' }],
    cols: [{ k: 'title', l: 'Task', fmt: r => `<b>${esc(r.title)}</b>` }, { k: 'caseId', l: 'Case', csv: r => Q.caseNo(r.caseId), fmt: r => r.caseId ? `<a href="#/case/${r.caseId}">${esc(Q.caseNo(r.caseId))}</a>` : '—' }, { k: 'assignedTo', l: 'Completed by / assignee' }, { k: 'dueDate', l: 'Due', fmt: r => fmtDate(r.dueDate), csv: r => r.dueDate },
      { k: 'completedAt', l: 'Completed on', csv: r => r.completedAt, fmt: r => fmtDateTime(r.completedAt) }, { k: 'ot', l: 'Timeliness', csv: r => (r.completedAt || '').slice(0, 10) <= r.dueDate ? 'On time' : 'Late', fmt: r => (r.completedAt || '').slice(0, 10) <= r.dueDate ? '<span class="badge b-green">On time</span>' : '<span class="badge b-red">Late</span>' }]
  });
};
