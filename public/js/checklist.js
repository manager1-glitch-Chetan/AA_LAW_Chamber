'use strict';
/* Daily Checklist – roz ki routine ke templates, aaj ki tick-list, team progress aur history */
const Checklist = {
  DAYS: [['1', 'Mon'], ['2', 'Tue'], ['3', 'Wed'], ['4', 'Thu'], ['5', 'Fri'], ['6', 'Sat'], ['0', 'Sun']],
  templatesFor(u, date) {
    const wd = new Date(date + 'T00:00:00').getDay();
    return DB.all('checklistTemplates').filter(t => t.active !== false && (t.days || [1, 2, 3, 4, 5, 6]).includes(wd) && ((t.roles || []).includes(u.role) || (t.userIds || []).includes(u.id)));
  },
  /* Creates today's list from the templates the first time a person (or a manager) opens it */
  ensure(userId, date) {
    const u = DB.find('users', userId); if (!u || u.active === false) return [];
    this.templatesFor(u, date).forEach(t => {
      if (!DB.all('checklists').some(r => r.userId === userId && r.date === date && r.templateId === t.id))
        DB.insert('checklists', { userId, userName: u.name, date, templateId: t.id, title: t.title, items: (t.items || []).map((x, i) => ({ id: i + 1, text: x, done: false, doneAt: '' })), completedAt: '' });
    });
    return DB.all('checklists').filter(r => r.userId === userId && r.date === date);
  },
  pct(r) { const n = r.items.length; return n ? Math.round(100 * r.items.filter(i => i.done).length / n) : 100; },
  bar(p) { return `<div class="progress"><i style="width:${p}%;${p === 100 ? 'background:var(--green)' : ''}"></i></div>`; },
  canTick(r) { return r.userId === Auth.user.id || can('checklist', 'approve'); },
  toggle(runId, itemId) {
    const r = DB.find('checklists', runId); if (!r || !this.canTick(r)) return;
    const items = r.items.map(i => i.id === itemId ? Object.assign({}, i, { done: !i.done, doneAt: !i.done ? new Date().toISOString() : '', doneBy: !i.done ? Auth.user.name : '' }) : i);
    const all = items.every(i => i.done); DB.update('checklists', runId, { items, completedAt: all ? new Date().toISOString() : '' });
    if (all) { Log('Record Updated', 'checklist', runId, `Checklist "${r.title}" completed`); UI.toast('Checklist complete – well done!'); }
  },
  addItem(runId, text) {
    const r = DB.find('checklists', runId); if (!r || !this.canTick(r) || !text.trim()) return;
    DB.update('checklists', runId, { items: r.items.concat([{ id: Math.max(0, ...r.items.map(i => i.id)) + 1, text: text.trim(), done: false, doneAt: '', custom: true }]), completedAt: '' });
  },
  runCard(r, editable) {
    const p = this.pct(r), t = r.items.filter(i => i.done).length;
    return `<div class="card ck-card" data-run="${r.id}"><div class="card-h"><h3>${esc(r.title)}</h3><span class="muted small">${t}/${r.items.length} done · ${p}%</span></div>
      <div class="card-b">${this.bar(p)}<ul class="ck-list">${r.items.map(i => `<li class="${i.done ? 'done' : ''}"><label class="ck-row"><input type="checkbox" data-item="${i.id}" ${i.done ? 'checked' : ''} ${editable ? '' : 'disabled'}><span>${esc(i.text)}${i.custom ? ' <span class="tag">added today</span>' : ''}</span></label>${i.done && i.doneAt ? `<small class="muted">${fmtDateTime(i.doneAt).slice(11)}${i.doneBy && i.doneBy !== r.userName ? ' · ' + esc(i.doneBy) : ''}</small>` : ''}</li>`).join('') || '<li class="muted">No items in this checklist.</li>'}</ul>
      ${editable ? `<div class="ck-add"><input class="input" placeholder="Add an item for today…" data-new><button class="btn btn-outline btn-sm" data-addbtn><i data-lucide="plus"></i> Add</button></div>` : ''}</div></div>`;
  },
  templateForm(id) {
    if (!guard('checklist', 'edit')) return; const ex = id ? DB.find('checklistTemplates', id) : null;
    UI.formModal({
      title: ex ? 'Edit checklist template' : 'New checklist template', size: 'lg', saveLabel: 'Save template',
      values: ex ? Object.assign({}, ex, { days: (ex.days || []).map(String), items: (ex.items || []).join('\n'), active: ex.active !== false }) : { days: ['1', '2', '3', '4', '5', '6'], active: true, roles: [], userIds: [] },
      fields: [{ name: 'title', label: 'Checklist name', required: true, full: true, placeholder: 'e.g. Advocate – daily routine' },
        { name: 'roles', label: 'Applies to roles', type: 'multi', options: ROLES }, { name: 'userIds', label: 'Plus these people', type: 'multi', options: DB.staff().filter(u => u.active !== false).map(u => ({ v: u.id, l: u.name })) },
        { name: 'days', label: 'Runs on', type: 'multi', options: this.DAYS.map(d => ({ v: d[0], l: d[1] })), hint: 'A fresh list is created automatically on these days.' },
        { name: 'active', label: 'Status', type: 'checkbox', checkLabel: 'Active' },
        { name: 'items', label: 'Checklist items (one per line)', type: 'textarea', rows: 8, required: true, full: true }],
      onSave: v => {
        const items = v.items.split('\n').map(x => x.trim()).filter(Boolean); if (!items.length) throw new Error('Add at least one item');
        if (!(v.roles || []).length && !(v.userIds || []).length) throw new Error('Choose at least one role or person');
        if (!(v.days || []).length) throw new Error('Choose at least one day');
        const rec = { title: v.title, roles: v.roles || [], userIds: v.userIds || [], days: v.days.map(Number), items, active: !!v.active };
        if (ex) { DB.update('checklistTemplates', ex.id, rec); Log('Record Updated', 'checklist', ex.id, rec.title); } else { const t = DB.insert('checklistTemplates', rec); Log('Record Created', 'checklist', t.id, rec.title); }
        UI.toast('Template saved. It applies from the next new daily list.'); Router.resolve();
      }
    });
  },
  viewRun(id) {
    const r = DB.find('checklists', id); if (!r) return;
    UI.modal({ title: `${esc(r.title)} – ${esc(r.userName)} · ${fmtDate(r.date)}`, size: 'md', body: this.runCard(r, false), footer: '<button class="btn btn-outline" data-close>Close</button>' });
  }
};

Router.register('checklist', host => {
  const me = Auth.user, ST = Checklist._st || (Checklist._st = { date: todayStr(), from: addDays(todayStr(), -6), to: todayStr(), uid: '' });
  host.innerHTML = UI.pageHead('Daily Checklist', 'Roz ki routine ko tick karke complete karein – har din nayi list apne aap banti hai', can('checklist', 'edit') ? UI.btn('New template', 'plus', 'id="ck-new"', 'btn-gold') : '') + '<div id="ck-tabs"></div>';
  const nb = host.querySelector('#ck-new'); if (nb) nb.onclick = () => Checklist.templateForm();
  const tabs = [
    {
      id: 'today', label: 'My Today', icon: 'clipboard-check', render: b => {
        const draw = () => {
          const runs = Checklist.ensure(me.id, todayStr()), tot = runs.reduce((s, r) => s + r.items.length, 0), dn = runs.reduce((s, r) => s + r.items.filter(i => i.done).length, 0);
          b.innerHTML = runs.length ? `<div class="callout info"><b>${fmtDate(todayStr())}</b> · ${dn} of ${tot} items done (${tot ? Math.round(100 * dn / tot) : 100}%)</div><div class="grid g2">${runs.map(r => Checklist.runCard(r, true)).join('')}</div>`
            : UI.emptyState('clipboard-list', 'No checklist for you today', can('checklist', 'edit') ? 'Create a template under the Templates tab and assign it to your role.' : 'Ask your manager to assign a daily checklist to your role.');
          UI.icons();
        };
        b.onchange = e => { const c = e.target.closest('[data-item]'); if (!c) return; Checklist.toggle(c.closest('[data-run]').dataset.run, +c.dataset.item); draw(); };
        b.onclick = e => { const a = e.target.closest('[data-addbtn]'); if (!a) return; const card = a.closest('[data-run]'), inp = card.querySelector('[data-new]'); Checklist.addItem(card.dataset.run, inp.value); draw(); };
        b.onkeydown = e => { if (e.key === 'Enter' && e.target.matches('[data-new]')) { e.preventDefault(); Checklist.addItem(e.target.closest('[data-run]').dataset.run, e.target.value); draw(); } };
        draw();
      }
    }
  ];
  if (can('checklist', 'approve')) tabs.push({
    id: 'team', label: 'Team Progress', icon: 'users', render: b => {
      const draw = () => {
        b.innerHTML = `<div class="card"><div class="card-b" style="display:flex;gap:10px;align-items:center"><label><b>Date</b></label><input type="date" class="input" id="ck-d" value="${ST.date}" max="${todayStr()}" style="width:auto"></div></div><div class="card flush"><div id="ck-tt"></div></div>`;
        b.querySelector('#ck-d').onchange = e => { ST.date = e.target.value || todayStr(); draw(); };
        const users = DB.staff().filter(u => u.active !== false); if (ST.date <= todayStr()) users.forEach(u => Checklist.ensure(u.id, ST.date));
        UI.table(b.querySelector('#ck-tt'), {
          module: 'checklist', csvName: 'team-checklist-' + ST.date, title: 'Team checklist – ' + fmtDate(ST.date), search: false,
          rows: () => users.map(u => { const rs = DB.all('checklists').filter(r => r.userId === u.id && r.date === ST.date), n = rs.reduce((s, r) => s + r.items.length, 0), d = rs.reduce((s, r) => s + r.items.filter(i => i.done).length, 0); return { id: u.id, name: u.name, role: u.role, lists: rs.length, done: d, total: n, pct: n ? Math.round(100 * d / n) : -1 }; }),
          cols: [{ k: 'name', l: 'Staff', fmt: r => `<b>${esc(r.name)}</b><div class="muted small">${esc(r.role)}</div>`, csv: r => r.name }, { k: 'lists', l: 'Lists' }, { k: 'done', l: 'Done', fmt: r => `${r.done}/${r.total}`, csv: r => `${r.done}/${r.total}` },
            { k: 'pct', l: 'Progress', fmt: r => r.pct < 0 ? '<span class="muted">No list</span>' : `<div style="min-width:120px">${Checklist.bar(r.pct)}<small>${r.pct}%</small></div>`, csv: r => r.pct < 0 ? '' : r.pct + '%' }],
          actions: r => r.lists ? UI.iconBtn('eye', 'View', `data-act="v" data-id="${r.id}"`) : '',
          onAction: (a, id) => { const rs = DB.all('checklists').filter(r => r.userId === id && r.date === ST.date); if (rs.length) UI.modal({ title: `${esc(rs[0].userName)} · ${fmtDate(ST.date)}`, size: 'lg', body: `<div class="grid g2">${rs.map(r => Checklist.runCard(r, false)).join('')}</div>`, footer: '<button class="btn btn-outline" data-close>Close</button>' }); }
        });
      }; draw();
    }
  });
  if (can('checklist', 'edit')) tabs.push({
    id: 'templates', label: 'Templates', icon: 'list-plus', render: b => {
      b.innerHTML = '<div class="card flush"><div id="ck-tp"></div></div>';
      UI.table(b.querySelector('#ck-tp'), {
        module: 'checklist', csvName: 'checklist-templates', title: 'Checklist templates', filters: [{ k: 'state', l: 'Status' }],
        rows: () => DB.all('checklistTemplates').map(t => ({ id: t.id, title: t.title, who: [...(t.roles || []), ...(t.userIds || []).map(i => (DB.find('users', i) || {}).name)].join(', '), days: (t.days || []).map(d => Checklist.DAYS.find(x => +x[0] === d)[1]).join(' '), count: (t.items || []).length, state: t.active !== false ? 'Active' : 'Inactive' })),
        cols: [{ k: 'title', l: 'Checklist', fmt: r => `<b>${esc(r.title)}</b>` }, { k: 'who', l: 'Assigned to' }, { k: 'days', l: 'Days' }, { k: 'count', l: 'Items' }, { k: 'state', l: 'Status', fmt: r => UI.badge(r.state) }],
        actions: r => UI.iconBtn('pencil', 'Edit', `data-act="e" data-id="${r.id}"`) + UI.iconBtn('power', 'Activate / deactivate', `data-act="t" data-id="${r.id}"`),
        onAction: (a, id) => { if (a === 'e') Checklist.templateForm(id); else { const t = DB.find('checklistTemplates', id); DB.update('checklistTemplates', id, { active: t.active === false }); Router.resolve(); } },
        empty: { icon: 'list-plus', title: 'No templates yet', text: 'Create a daily routine and assign it to a role.' }
      });
    }
  });
  tabs.push({
    id: 'history', label: 'History', icon: 'history', render: b => {
      const mine = !can('checklist', 'approve');
      const draw = () => {
        b.innerHTML = `<div class="card"><div class="card-b" style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><label><b>From</b></label><input type="date" class="input" id="ck-f" value="${ST.from}" style="width:auto"><label><b>To</b></label><input type="date" class="input" id="ck-t" value="${ST.to}" style="width:auto">
          ${mine ? '' : `<select class="input" id="ck-u" style="width:auto"><option value="">All staff</option>${DB.staff().map(u => `<option value="${u.id}" ${u.id === ST.uid ? 'selected' : ''}>${esc(u.name)}</option>`).join('')}</select>`}</div></div><div class="card flush"><div id="ck-ht"></div></div>`;
        b.querySelector('#ck-f').onchange = e => { ST.from = e.target.value; draw(); }; b.querySelector('#ck-t').onchange = e => { ST.to = e.target.value; draw(); }; const u = b.querySelector('#ck-u'); if (u) u.onchange = e => { ST.uid = e.target.value; draw(); };
        UI.table(b.querySelector('#ck-ht'), {
          module: 'checklist', csvName: 'checklist-history', title: `Checklist history ${fmtDate(ST.from)} – ${fmtDate(ST.to)}`, filters: [{ k: 'title', l: 'Checklists' }],
          rows: () => DB.all('checklists').filter(r => r.date >= ST.from && r.date <= ST.to && (mine ? r.userId === me.id : (!ST.uid || r.userId === ST.uid))).sort((x, y) => x.date < y.date ? 1 : -1).map(r => ({ id: r.id, date: r.date, name: r.userName, title: r.title, done: r.items.filter(i => i.done).length, total: r.items.length, pct: Checklist.pct(r) })),
          cols: [{ k: 'date', l: 'Date', fmt: r => fmtDate(r.date), csv: r => r.date }, { k: 'name', l: 'Staff' }, { k: 'title', l: 'Checklist' }, { k: 'done', l: 'Done', fmt: r => `${r.done}/${r.total}`, csv: r => `${r.done}/${r.total}` }, { k: 'pct', l: 'Completion', fmt: r => `<div style="min-width:110px">${Checklist.bar(r.pct)}<small>${r.pct}%</small></div>`, csv: r => r.pct + '%' }],
          onRow: r => Checklist.viewRun(r.id),
          summary: rows => rows.length ? `<tr><td colspan="4">Average completion</td><td>${Math.round(rows.reduce((s, r) => s + r.pct, 0) / rows.length)}%</td></tr>` : ''
        });
      }; draw();
    }
  });
  UI.tabs(host.querySelector('#ck-tabs'), tabs, { key: 'checklist' });
});
