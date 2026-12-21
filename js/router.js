'use strict';
/* Hash router: #/module or #/module/argument. Modules register a render(host, arg) function. */
const Router = {
  routes: {}, last: '', onLeave: null,
  register(name, fn, opts = {}) { this.routes[name] = { fn, mod: opts.mod || name, nav: opts.nav || name, title: opts.title }; },
  start() {
    window.addEventListener('hashchange', () => this.resolve());
    if (!location.hash || location.hash === '#') location.hash = '#/dashboard';
    this.resolve();
  },
  go(h) { if (location.hash === h) this.resolve(); else location.hash = h; },
  resolve() {
    if (!Auth.user) return;
    const parts = location.hash.replace(/^#\/?/, '').split('/'); let name = parts[0] || 'dashboard';
    const arg = decodeURIComponent(parts.slice(1).join('/'));
    if (!this.routes[name]) { name = 'dashboard'; }
    const r = this.routes[name], host = document.getElementById('content');
    if (typeof this.onLeave === 'function') { try { this.onLeave(); } catch (e) { /* ignore */ } this.onLeave = null; }
    document.querySelectorAll('#sidebar [data-nav], #bottom-nav [data-nav]').forEach(a => a.classList.toggle('active', a.dataset.nav === r.nav));
    const nav = NAV.find(n => n.id === name) || NAV.find(n => n.id === r.nav); document.title = (nav ? nav.label : 'Dashboard') + ' · ' + getSettings().firm.name;
    const tt = document.getElementById('top-title'); if (tt) tt.textContent = (nav ? nav.label : 'Dashboard').replace(' Management', '');
    if (!can(r.mod, 'view')) { host.innerHTML = UI.emptyState('lock', 'Access restricted', 'Your role (' + esc(Auth.user.role) + ') does not have permission to view this module.'); UI.icons(); return; }
    const sameView = this.last === location.hash; this.last = location.hash;
    const scroll = sameView ? document.querySelector('.main-wrap').scrollTop : 0;
    host.innerHTML = UI.spinner();
    setTimeout(() => {
      try { r.fn(host, arg); }
      catch (e) { console.error(e); host.innerHTML = UI.emptyState('triangle-alert', 'Something went wrong', esc(e.message)); }
      UI.icons(); document.querySelector('.main-wrap').scrollTop = scroll;
      try { if (typeof Nav !== 'undefined') Nav.after(host, name); } catch (e) { console.error(e); }
      try { if (typeof Live !== 'undefined') Live.after(host); } catch (e) { console.error(e); }
    }, 0);
  },
  refresh() { this.resolve(); }
};
