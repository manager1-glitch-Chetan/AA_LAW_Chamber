'use strict';
/* Grouped, collapsible sidebar + in-group tab strip.  Documents / Proceedings / Calendar / Tasks live under "Case Work". */
const NAV_GROUPS = [
  { id: 'main', label: '', items: ['dashboard'] },
  { id: 'case', label: 'Case Work', icon: 'briefcase', items: ['clients', 'cases'], strip: ['cases', 'documents', 'proceedings', 'calendar', 'tasks'], stripLabels: { cases: 'Cases', documents: 'Documents', proceedings: 'Proceedings', calendar: 'Hearing Calendar', tasks: 'Tasks' } },
  { id: 'hr', label: 'Staff & Salary', icon: 'users-round', items: ['checklist', 'attendance', 'payroll'], strip: ['checklist', 'attendance', 'payroll'], stripLabels: { checklist: 'Daily Checklist', attendance: 'Attendance', payroll: 'Salary & Slips' } },
  { id: 'comm', label: 'WhatsApp', icon: 'message-circle', items: ['whatsapp'] },
  { id: 'bill', label: 'Billing', icon: 'indian-rupee', items: ['quotations', 'invoicing', 'payments'], strip: ['quotations', 'invoicing', 'payments'], stripLabels: { quotations: 'Quotations', invoicing: 'Invoices', payments: 'Payments' } },
  { id: 'rep', label: 'Reports', icon: 'chart-column', items: ['reports'] },
  { id: 'adm', label: 'Admin', icon: 'settings', items: ['users', 'settings'], strip: ['users', 'settings'], stripLabels: { users: 'Users & Access', settings: 'Masters & Settings' } }
];
const Nav = {
  groupOf(id) { return NAV_GROUPS.find(g => g.items.includes(id) || (g.strip || []).includes(id)); },
  closed() { try { return JSON.parse(localStorage.getItem('aalc_grp') || '[]'); } catch (e) { return []; } },
  build() {
    const f = getSettings().firm, closed = this.closed(), item = n => `<a href="#/${n.id}" data-nav="${n.id}" title="${n.label}"><i data-lucide="${n.icon}"></i><span>${n.label}</span></a>`;
    const html = NAV_GROUPS.map(g => {
      const its = g.items.map(id => NAV.find(n => n.id === id)).filter(n => n && can(n.id, 'view')); if (!its.length) return '';
      if (!g.label) return its.map(item).join('');
      return `<div class="sb-grp ${closed.includes(g.id) ? 'shut' : ''}" data-g="${g.id}"><button type="button" class="sb-gh"><i data-lucide="${g.icon}"></i><span>${g.label}</span><i data-lucide="chevron-down" class="sb-chev"></i></button><div class="sb-gi">${its.map(item).join('')}</div></div>`;
    }).join('');
    document.getElementById('sidebar').innerHTML = `<div class="brand">${App.logoHtml()}<div class="brand-text"><b>${esc(f.name)}</b><small>${esc(f.tagline)}</small></div></div>
      <nav class="grouped">${html}</nav>
      <button class="collapse-btn" id="collapse-btn" title="Collapse sidebar"><i data-lucide="chevrons-left"></i><span>Collapse</span></button>`;
    document.getElementById('collapse-btn').onclick = () => { const a = document.getElementById('app'); a.classList.toggle('collapsed'); localStorage.setItem('aalc_collapsed', a.classList.contains('collapsed') ? '1' : '0'); };
    const sb = document.getElementById('sidebar');
    sb.addEventListener('click', e => {
      const h = e.target.closest('.sb-gh'); if (h) { const g = h.parentElement, shut = g.classList.toggle('shut'), c = new Set(this.closed()); shut ? c.add(g.dataset.g) : c.delete(g.dataset.g); localStorage.setItem('aalc_grp', JSON.stringify([...c])); return; }
      if (e.target.closest('a')) document.getElementById('app').classList.remove('nav-open');
    });
    UI.icons();
  },
  /* after each page render: open the active group and show the strip of sibling pages */
  after(host, name) {
    const g = this.groupOf(name); document.querySelectorAll('#sidebar .sb-grp').forEach(x => { if (g && x.dataset.g === g.id) x.classList.remove('shut'); });
    if (!g || !g.strip || g.strip.length < 2 || !g.strip.includes(name)) return;
    const links = g.strip.filter(id => Router.routes[id] && can(Router.routes[id].mod, 'view')); if (links.length < 2) return;
    const el = document.createElement('div'); el.className = 'subnav';
    el.innerHTML = `<span class="sn-lbl">${esc(g.label)}</span>` + links.map(id => `<a href="#/${id}" class="${id === name ? 'on' : ''}">${esc(g.stripLabels[id])}</a>`).join('');
    host.prepend(el);
  },
  init() {
    ['documents', 'proceedings', 'calendar', 'tasks'].forEach(k => { if (Router.routes[k]) Router.routes[k].nav = 'cases'; });
    App.buildSidebar = () => Nav.build();
  }
};
Nav.init();
