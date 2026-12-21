'use strict';
/* Notification centre – computed live from application records; read-state kept per user. */
const Notif = {
  compute() {
    const out = [], t = todayStr(), R = getSettings().reminder, weekAgo = addDays(t, -7);
    DB.all('hearings').filter(h => h.status === 'Scheduled').forEach(h => {
      const c = Q.case(h.caseId); if (!c) return; const diff = diffDays(h.date, t);
      if (diff === 0) out.push({ key: `ht-${h.id}-${t}`, ic: 'gavel', col: 'red', title: "Today's hearing", text: `${c.caseNo} · ${c.court} · ${h.purpose || ''}`, link: '#/case/' + c.id, date: h.date, pr: 1 });
      else if (diff > 0 && diff <= R.hearingDays) out.push({ key: `hu-${h.id}`, ic: 'calendar-days', col: 'orange', title: `Upcoming hearing in ${diff} day${diff > 1 ? 's' : ''}`, text: `${c.caseNo} · ${fmtDate(h.date)} · ${c.court}`, link: '#/case/' + c.id, date: h.date, pr: 2 });
      else if (diff < 0) out.push({ key: `hm-${h.id}`, ic: 'triangle-alert', col: 'red', title: 'Hearing date passed – update proceeding', text: `${c.caseNo} · listed ${fmtDate(h.date)}`, link: '#/case/' + c.id, date: h.date, pr: 2 });
    });
    DB.all('tasks').forEach(k => { if (Tasks.eff(k) === 'Overdue') out.push({ key: `to-${k.id}-${t}`, ic: 'list-checks', col: 'red', title: 'Overdue task', text: `${k.title} · ${k.assignedTo} · due ${fmtDate(k.dueDate)}`, link: '#/tasks', date: k.dueDate, pr: 3 }); });
    DB.all('invoices').forEach(i => { const st = Inv.status(i); if ((st === 'Overdue' || st === 'Partially Paid') && Inv.outstanding(i) > 0 && i.dueDate <= addDays(t, R.taskDays)) out.push({ key: `ip-${i.id}-${t}`, ic: 'indian-rupee', col: 'orange', title: 'Pending payment', text: `${i.number} · ${Q.clientName(i.clientId)} · ${fmtINR(Inv.outstanding(i))} due ${fmtDate(i.dueDate)}`, link: '#/invoicing/' + i.id, date: i.dueDate, pr: 4 }); });
    DB.all('cases').filter(c => (c.created_at || '').slice(0, 10) >= weekAgo).forEach(c => out.push({ key: `nc-${c.id}`, ic: 'briefcase', col: 'blue', title: 'New case registered', text: `${c.caseNo} – ${c.title}`, link: '#/case/' + c.id, date: c.created_at.slice(0, 10), pr: 5 }));
    DB.all('documents').filter(d => (d.created_at || '').slice(0, 10) >= weekAgo).forEach(d => out.push({ key: `nd-${d.id}`, ic: 'folder-open', col: 'blue', title: 'New document uploaded', text: `${d.name} · ${Q.caseNo(d.caseId)}`, link: '#/case/' + d.caseId, date: d.created_at.slice(0, 10), pr: 6 }));
    DB.all('proceedings').filter(p => (p.timestamp || '').slice(0, 10) >= weekAgo).forEach(p => out.push({ key: `pu-${p.id}`, ic: 'gavel', col: 'green', title: 'Case update – proceeding recorded', text: `${Q.caseNo(p.caseId)} · ${p.outcome || ''}`.slice(0, 110), link: '#/case/' + p.caseId, date: p.timestamp.slice(0, 10), pr: 7 }));
    if (typeof Checklist !== 'undefined') DB.all('checklists').filter(r => r.userId === Auth.user.id && r.date === t && r.items.some(i => !i.done)).forEach(r => out.push({ key: `cl-${r.id}-${t}`, ic: 'clipboard-check', col: 'orange', title: 'Daily checklist pending', text: `${r.title} · ${r.items.filter(i => !i.done).length} item(s) left`, link: '#/checklist', date: t, pr: 3 }));
    return out.sort((a, b) => a.pr - b.pr || (a.date < b.date ? 1 : -1)).slice(0, 60);
  },
  _rk() { return 'aalc_read_' + (Auth.user ? Auth.user.id : ''); },
  readSet() { try { return new Set(JSON.parse(localStorage.getItem(this._rk()) || '[]')); } catch (e) { return new Set(); } },
  markRead(keys) { const s = this.readSet(); keys.forEach(k => s.add(k)); localStorage.setItem(this._rk(), JSON.stringify([...s].slice(-500))); this.updateBadge(); },
  unread() { const s = this.readSet(); return this.compute().filter(n => !s.has(n.key)); },
  updateBadge() {
    const n = this.unread().length, d = document.getElementById('bell-dot'); if (!d) return;
    d.textContent = n > 99 ? '99+' : n; d.classList.toggle('hidden', n === 0);
  },
  renderPanel(panel) {
    const list = this.compute(), s = this.readSet(), unread = list.filter(n => !s.has(n.key)).length;
    panel.innerHTML = `<div class="notif-h"><b>Notifications ${unread ? `<span class="badge b-red">${unread} new</span>` : ''}</b><button class="btn btn-outline btn-sm" id="n-all">Mark all read</button></div>` +
      (list.length ? list.map(n => `<a class="notif-i ${s.has(n.key) ? '' : 'unread'}" href="${n.link}" data-k="${esc(n.key)}"><span class="notif-ic ni-${n.col}"><i data-lucide="${n.ic}"></i></span><span><b>${esc(n.title)}</b><small>${esc(n.text)}</small></span></a>`).join('') : UI.emptyState('bell-off', 'All caught up', 'No notifications right now.'));
    UI.icons();
    panel.querySelector('#n-all').onclick = e => { e.stopPropagation(); this.markRead(list.map(n => n.key)); this.renderPanel(panel); };
    panel.querySelectorAll('.notif-i').forEach(a => a.addEventListener('click', () => this.markRead([a.dataset.k])));
  }
};
