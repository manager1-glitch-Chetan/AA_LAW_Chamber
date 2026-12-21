'use strict';
/* Live layer: animated counters, "today" widgets on the dashboard, floating quick actions and Ctrl+K command bar */
const Live = {
  timers: [],
  clear() { this.timers.forEach(clearInterval); this.timers = []; },
  /* called by Router after every page render */
  after(host) {
    this.clear(); this.countUp(host);
    if (location.hash === '' || /^#\/dashboard/.test(location.hash)) this.today(host);
    this.fab(); const f = document.getElementById('fab'); if (f) { f.style.display = /^#\/whatsapp/.test(location.hash) ? 'none' : ''; f.classList.remove('open'); }
  },
  countUp(root) {
    root.querySelectorAll('.kpi b').forEach(el => {
      const raw = el.textContent.trim(), money = raw.startsWith('₹'), n = parseFloat(raw.replace(/[₹,\s]/g, ''));
      if (!isFinite(n) || n === 0 || !/^[₹\d,.\s]+$/.test(raw)) return;
      const t0 = performance.now(), dur = 700, ease = x => 1 - Math.pow(1 - x, 3);
      const fmt = v => money ? fmtINR(v) : Math.round(v).toLocaleString('en-IN');
      const step = now => { const p = Math.min(1, (now - t0) / dur); el.textContent = fmt(n * ease(p)); if (p < 1) requestAnimationFrame(step); else el.textContent = raw; };
      requestAnimationFrame(step);
    });
  },
  ring(pct, label, sub, color) {
    const r = 26, c = 2 * Math.PI * r;
    return `<div class="lv-ring"><svg viewBox="0 0 64 64"><circle cx="32" cy="32" r="${r}" class="bg"/><circle cx="32" cy="32" r="${r}" class="fg" style="stroke:${color};stroke-dasharray:${c};stroke-dashoffset:${c * (1 - pct / 100)}"/></svg><b>${pct}%</b></div><div class="lv-t"><b>${label}</b><span>${sub}</span></div>`;
  },
  today(host) {
    const head = host.querySelector('.page-head'); if (!head || host.querySelector('.lv-strip')) return;
    const t = todayStr(), users = DB.staff().filter(u => u.active !== false), att = DB.all('attendance').filter(a => a.date === t);
    const present = att.filter(a => ['Present', 'Half Day'].includes(a.status)).length;
    const me = att.find(a => a.userId === Auth.user.id);
    const ck = DB.all('checklists').filter(r => r.userId === Auth.user.id && r.date === t);
    const tot = ck.reduce((s, r) => s + r.items.length, 0), dn = ck.reduce((s, r) => s + r.items.filter(i => i.done).length, 0), cp = tot ? Math.round(dn * 100 / tot) : 0;
    const hs = DB.all('hearings').filter(h => h.status === 'Scheduled' && h.date === t).map(h => ({ h, c: Q.case(h.caseId) })).filter(x => x.c);
    const next = DB.all('hearings').filter(h => h.status === 'Scheduled' && h.date > t).sort((a, b) => a.date.localeCompare(b.date))[0];
    let wa = 0; try { wa = WAPro.Bulk.rows().filter(r => !r.done).length; } catch (e) { /* ignore */ }
    const ap = users.length ? Math.round(present * 100 / users.length) : 0;
    const el = document.createElement('div'); el.className = 'lv-strip';
    el.innerHTML = `
      <div class="lv-card lv-clock"><i data-lucide="clock-3"></i><div><b id="lv-time">--:--</b><span id="lv-date"></span></div></div>
      <a class="lv-card" href="#/attendance">${this.ring(ap, 'Staff present', `${present} of ${users.length} aaj`, '#15803d')}<em class="lv-me ${me ? 'in' : ''}">${me ? 'Aap: ' + esc(me.checkIn || 'present') : 'Aapka check-in baaki'}</em></a>
      <a class="lv-card" href="#/checklist">${this.ring(cp, 'Meri checklist', `${dn}/${tot} kaam ho gaye`, '#b8923a')}</a>
      <a class="lv-card" href="#/calendar"><div class="lv-big ${hs.length ? 'hot' : ''}">${hs.length}</div><div class="lv-t"><b>Aaj ki hearings</b><span>${hs.length ? esc(hs[0].c.caseNo) + (hs.length > 1 ? ' +' + (hs.length - 1) + ' aur' : '') : (next ? 'Agli: ' + esc(fmtDate(next.date)) : 'Koi hearing nahi')}</span></div></a>
      <a class="lv-card" href="#/whatsapp"><div class="lv-big wa"><i data-lucide="message-circle"></i></div><div class="lv-t"><b>${wa} reminders</b><span>${wa ? 'WhatsApp bhejne baaki' : 'WhatsApp: sab bhej diye'}</span></div></a>`;
    head.after(el);
    const tick = () => { const d = new Date(), a = document.getElementById('lv-time'); if (!a) return; a.textContent = d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' }); document.getElementById('lv-date').textContent = d.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'short' }); };
    tick(); this.timers.push(setInterval(tick, 1000)); UI.icons();
  },
  actions() {
    const a = [];
    const add = (mod, act, label, icon, fn) => { if (can(mod, act)) a.push({ label, icon, fn }); };
    add('cases', 'create', 'New case', 'briefcase', () => Cases.form());
    add('clients', 'create', 'New client', 'user-plus', () => Clients.form());
    add('tasks', 'create', 'New task', 'list-plus', () => Tasks.form());
    add('quotations', 'create', 'New quotation', 'file-signature', () => Qt.form());
    add('whatsapp', 'view', 'WhatsApp inbox', 'message-circle', () => { location.hash = '#/whatsapp'; });
    add('attendance', 'view', 'Check-in (face scan)', 'scan-face', () => { if (typeof Att !== 'undefined') Att.checkIn(); });
    return a;
  },
  fab() {
    if (document.getElementById('fab')) return;
    const f = document.createElement('div'); f.id = 'fab'; f.className = 'fab';
    f.innerHTML = '<div class="fab-menu" id="fab-menu"></div><button class="fab-btn" id="fab-btn" title="Quick actions"><i data-lucide="plus"></i></button>';
    document.getElementById('app').appendChild(f);
    const menu = f.querySelector('#fab-menu'), btn = f.querySelector('#fab-btn');
    const draw = () => { menu.innerHTML = this.actions().map((x, i) => `<button class="fab-it" style="--i:${i}" data-i="${i}"><span>${esc(x.label)}</span><i data-lucide="${x.icon}"></i></button>`).join('') + `<button class="fab-it" style="--i:6" data-k="1"><span>Search / commands <kbd>Ctrl K</kbd></span><i data-lucide="command"></i></button>`; UI.icons(); };
    btn.onclick = e => { e.stopPropagation(); if (!f.classList.contains('open')) draw(); f.classList.toggle('open'); };
    menu.onclick = e => { const b = e.target.closest('.fab-it'); if (!b) return; f.classList.remove('open'); if (b.dataset.k) return this.palette(); this.actions()[+b.dataset.i].fn(); };
    document.addEventListener('click', e => { if (!f.contains(e.target)) f.classList.remove('open'); });
  },
  palette() {
    if (document.getElementById('cmdk')) return;
    const pages = NAV.filter(n => { const r = Router.routes[n.id]; return r && can(r.mod, 'view'); }).map(n => ({ g: 'Go to', icon: n.icon, label: n.label, run: () => { location.hash = '#/' + n.id; } }));
    const acts = this.actions().map(x => ({ g: 'Action', icon: x.icon, label: x.label, run: x.fn }));
    acts.push({ g: 'Action', icon: 'moon', label: 'Toggle dark / light theme', run: () => Theme.toggle() });
    const ov = document.createElement('div'); ov.id = 'cmdk'; ov.className = 'cmdk';
    ov.innerHTML = '<div class="cmdk-box"><div class="cmdk-in"><i data-lucide="search"></i><input id="cmdk-q" placeholder="Page kholo, action chalao, client / case dhundo…" autocomplete="off"><kbd>Esc</kbd></div><div class="cmdk-list" id="cmdk-l"></div></div>';
    document.body.appendChild(ov); UI.icons();
    const q = ov.querySelector('#cmdk-q'), list = ov.querySelector('#cmdk-l'); let items = [], idx = 0;
    const close = () => { ov.remove(); document.removeEventListener('keydown', key, true); };
    const find = s => {
      const has = x => String(x || '').toLowerCase().includes(s), out = [];
      if (can('clients', 'view')) DB.all('clients').filter(c => has(c.name) || has(c.mobile)).slice(0, 4).forEach(c => out.push({ g: 'Clients', icon: 'user', label: c.name, sub: c.mobile, run: () => { location.hash = '#/client/' + c.id; } }));
      if (can('cases', 'view')) DB.all('cases').filter(c => has(c.caseNo) || has(c.title)).slice(0, 4).forEach(c => out.push({ g: 'Cases', icon: 'briefcase', label: c.caseNo, sub: c.title, run: () => { location.hash = '#/case/' + c.id; } }));
      return out;
    };
    const draw = () => {
      const s = q.value.trim().toLowerCase();
      items = (s ? pages.concat(acts).filter(x => x.label.toLowerCase().includes(s)).concat(find(s)) : pages.slice(0, 5).concat(acts)).slice(0, 14); idx = Math.min(idx, Math.max(0, items.length - 1));
      let g = ''; list.innerHTML = items.length ? items.map((x, i) => { const h = x.g !== g ? `<div class="cmdk-g">${x.g}</div>` : ''; g = x.g; return h + `<button class="cmdk-it ${i === idx ? 'on' : ''}" data-i="${i}"><i data-lucide="${x.icon}"></i><span>${esc(x.label)}</span>${x.sub ? `<small>${esc(x.sub)}</small>` : ''}</button>`; }).join('') : '<p class="muted" style="padding:18px">Kuch nahi mila.</p>'; UI.icons();
      const on = list.querySelector('.on'); if (on) on.scrollIntoView({ block: 'nearest' });
    };
    const run = i => { const x = items[i]; if (!x) return; close(); setTimeout(x.run, 30); };
    const key = e => {
      if (e.key === 'Escape') { e.preventDefault(); close(); } else if (e.key === 'ArrowDown') { e.preventDefault(); idx = Math.min(items.length - 1, idx + 1); draw(); } else if (e.key === 'ArrowUp') { e.preventDefault(); idx = Math.max(0, idx - 1); draw(); } else if (e.key === 'Enter') { e.preventDefault(); run(idx); }
    };
    document.addEventListener('keydown', key, true); q.oninput = () => { idx = 0; draw(); }; list.onclick = e => { const b = e.target.closest('.cmdk-it'); if (b) run(+b.dataset.i); }; ov.onclick = e => { if (e.target === ov) close(); };
    draw(); q.focus();
  },
  init() {
    document.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && Auth.user) { e.preventDefault(); this.palette(); } });
  }
};
Live.init();
