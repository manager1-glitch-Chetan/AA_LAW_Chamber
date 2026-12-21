'use strict';
/* =====================================================================
   Polish layer – richer sidebar (brand, user card, live badges, AI help
   card), dashboard hero banner. Pure presentation; no data changes.
   ===================================================================== */
const Side = {
  counts() {
    if (!Auth.user || Auth.user.role === 'Client') return {};
    const t = todayStr(), c = {};
    try { if (can('cases', 'view')) c.cases = [Tracker.entries().filter(x => x.status === 'Scheduled' && x.date === t).length, 'red', 'Aaj ki hearings']; } catch (e) { /* ignore */ }
    try { if (can('whatsapp', 'view')) c.whatsapp = [DB.all('messages').filter(m => m.dir === 'in' && !m.readAt).length, 'green', 'Unread replies']; } catch (e) { /* ignore */ }
    try { if (can('knowledge', 'view')) c.knowledge = [KB.unread().length, 'violet', 'Naye updates']; } catch (e) { /* ignore */ }
    try { const ck = DB.all('checklists').filter(r => r.userId === Auth.user.id && r.date === t); c.checklist = [ck.reduce((s, r) => s + r.items.filter(i => !i.done).length, 0), 'orange', 'Checklist baaki']; } catch (e) { /* ignore */ }
    try { if (can('tasks', 'view')) c.tasks = [DB.all('tasks').filter(k => Tasks.eff(k) === 'Overdue').length, 'red', 'Overdue tasks']; } catch (e) { /* ignore */ }
    try { if (can('invoicing', 'view')) c.invoicing = [DB.all('invoices').filter(i => Inv.isOverdue(i)).length, 'orange', 'Overdue invoices']; } catch (e) { /* ignore */ }
    return c;
  },
  badges() {
    const c = this.counts();
    document.querySelectorAll('#sidebar nav a[data-nav]').forEach(a => {
      let b = a.querySelector('.sb-badge'); const x = c[a.dataset.nav];
      if (!x || !x[0]) { if (b) b.remove(); return; }
      if (!b) { b = document.createElement('em'); a.appendChild(b); }
      b.className = 'sb-badge c-' + x[1]; b.textContent = x[0] > 99 ? '99+' : x[0]; b.title = x[2];
    });
  },
  enhance() {
    const sb = document.getElementById('sidebar'); if (!sb || !Auth.user) return;
    const f = getSettings().firm, u = Auth.user, client = u.role === 'Client';
    const brand = sb.querySelector('.brand');
    if (brand) brand.outerHTML = `<div class="brand sb-brand"><img class="sb-emb" src="${f.logo || BRAND.emblem}" alt=""><div class="sb-bt"><b>${esc(f.name.replace(/\s*law chambers\s*$/i, ''))}</b><small>${/law chambers/i.test(f.name) ? 'LAW CHAMBERS' : esc(f.tagline)}</small></div></div>`;
    UI.icons(); this.badges();
  }
};
(function () {
  const baseBuild = Nav.build.bind(Nav);
  Nav.build = function () { baseBuild(); try { Side.enhance(); } catch (e) { console.error(e); } };
  App.buildSidebar = () => Nav.build();
  /* topbar "+ New" quick-add menu replaces the floating + button */
  const baseTop = App.buildTopbar.bind(App);
  App.buildTopbar = function () {
    baseTop();
    if (!Auth.user || Auth.user.role === 'Client' || typeof Live === 'undefined' || !Live.actions().length) return;
    const tr = document.querySelector('#topbar .top-right'); if (!tr || tr.querySelector('.qa-dd')) return;
    const w = document.createElement('div'); w.className = 'dd qa-dd';
    w.innerHTML = '<button type="button" class="qa-btn" id="qa-btn" title="Quick add"><i data-lucide="plus"></i><span>New</span></button><div class="dd-panel qa-panel hidden" id="qa-panel"></div>';
    tr.insertBefore(w, tr.querySelector('#theme-btn') || tr.firstChild);
    const p = w.querySelector('#qa-panel');
    w.querySelector('#qa-btn').onclick = e => {
      e.stopPropagation(); const acts = Live.actions();
      p.innerHTML = '<div class="qa-h">Quick add</div>' + acts.map((x, i) => `<button class="dd-item" data-i="${i}"><span class="qa-ic"><i data-lucide="${x.icon}"></i></span>${esc(x.label)}</button>`).join('') + '<button class="dd-item" data-k="1"><span class="qa-ic"><i data-lucide="command"></i></span>Search / commands <kbd>Ctrl K</kbd></button>';
      document.querySelectorAll('#topbar .dd-panel').forEach(x => { if (x !== p) x.classList.add('hidden'); });
      p.classList.toggle('hidden'); UI.icons();
    };
    p.onclick = e => { const b = e.target.closest('.dd-item'); if (!b) return; p.classList.add('hidden'); if (b.dataset.k) return Live.palette(); Live.actions()[+b.dataset.i].fn(); };
    document.addEventListener('click', e => { if (!w.contains(e.target)) p.classList.add('hidden'); });
    UI.icons();
  };
  window.addEventListener('hashchange', () => setTimeout(() => { try { Side.badges(); } catch (e) { /* ignore */ } }, 300));
  /* dashboard hero banner */
  const baseHead = UI.pageHead;
  UI.pageHead = function (title, sub, actions) {
    const html = baseHead.call(UI, title, sub, actions);
    if (!/^Welcome,/.test(String(title))) return html;
    const h = new Date().getHours(), greet = h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
    return html.replace('class="page-head"', 'class="page-head dash-hero"').replace('<h1>', `<small class="dh-greet">${greet} ✨</small><h1>`);
  };
  const baseRender = Dash.render.bind(Dash);
  Dash.render = function (host) {
    baseRender(host);
    const hero = host.querySelector('.dash-hero'); if (hero && !hero.querySelector('.dh-wm')) hero.insertAdjacentHTML('afterbegin', `<img class="dh-wm" src="${BRAND.emblem}" alt="">`);
    try { Side.badges(); } catch (e) { /* ignore */ }
  };
})();
