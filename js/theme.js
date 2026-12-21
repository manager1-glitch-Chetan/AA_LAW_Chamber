'use strict';
/* =====================================================================
   Ivory & Gold theme – Agarwal & Agarwal Law Chambers
   - firm name / tagline from the new logo (only if still the old default)
   - animated, light login screen with Staff / Client switch and demo IDs
   ===================================================================== */
(function () {
  DEFAULT_SETTINGS.firm.name = 'Agarwal & Agarwal Law Chambers';
  DEFAULT_SETTINGS.firm.tagline = 'Access to Justice · Advocates';
  const migrate = () => { const f = getSettings().firm; let ch = false; if (!f.name || f.name === 'AA LAW CHAMBERS') { f.name = DEFAULT_SETTINGS.firm.name; ch = true; } if (!f.tagline || f.tagline === 'Legal Case Management System') { f.tagline = DEFAULT_SETTINGS.firm.tagline; ch = true; } if (ch) saveSettings(); };
  const baseExtras = Seed.extras.bind(Seed);
  Seed.extras = function () { baseExtras(); try { migrate(); } catch (e) { console.error(e); } };

  const RI = { 'Super Admin': 'shield-check', 'Managing Advocate': 'scale', 'Advocate': 'gavel', 'Junior Advocate': 'graduation-cap', 'Office Staff': 'building-2', 'Accounts Staff': 'indian-rupee', 'Client': 'user-round-check' };
  const LINES = ['Access to Justice', 'Har case, har tareekh – ek jagah', 'Clients ke liye live case status', 'Business report, WhatsApp aur AI assistant', 'Knowledge R&D – naye kanoon par nazar'];
  const FEATS = [['calendar-range', 'Date-wise case tracking', 'Aaj, kal, is hafte – sab hearings ek nazar me'], ['user-round-check', 'Client portal', 'Client apna case status khud dekhe'], ['file-bar-chart', 'Business report', 'Kya kaam hua, kya pending – roz ka hisaab'], ['message-circle', 'WhatsApp suite', 'Inbox, templates aur campaigns'], ['sparkles', 'AI Assistant', 'Bol kar ya likh kar sawaal poochiye'], ['library', 'Knowledge R&D', 'Naye Acts, rules aur judgments']];

  App.showLogin = function () {
    try { Seed.passwords(); } catch (e) { /* ignore */ }
    const el = document.getElementById('login-screen'), f = getSettings().firm; el.classList.remove('hidden', 'lg-exit'); el.classList.add('lx');
    const users = DB.all('users').filter(u => u.active !== false), show = getSettings().prefs.showDemoLogins !== false;
    let mode = 'staff';
    const h = new Date().getHours(), greet = h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
    const floats = ['scale', 'gavel', 'landmark', 'book-open-text', 'file-text', 'shield-check', 'briefcase', 'calendar-days', 'scroll-text'].map((ic, i) => `<span class="lx-float" style="left:${4 + i * 11}%;animation-duration:${18 + (i % 4) * 6}s;animation-delay:-${i * 3.3}s"><i data-lucide="${ic}"></i></span>`).join('');
    const sparks = [...Array(18)].map((_, i) => `<i class="lx-spark" style="left:${(i * 53) % 100}%;top:${(i * 37) % 100}%;animation-delay:-${(i * 0.7).toFixed(1)}s"></i>`).join('');
    el.innerHTML = `<div class="lx-bg"><span class="lx-blob b1"></span><span class="lx-blob b2"></span><span class="lx-blob b3"></span><div class="lx-pattern"></div>${floats}${sparks}</div>
      <div class="lx-shell">
        <section class="lx-hero">
          <div class="lx-logo lx-in" style="--d:0"><img src="${BRAND.full}" alt="${esc(f.name)}"><span class="lx-shine"></span></div>
          <p class="lx-type lx-in" style="--d:1"><span id="lx-tw"></span><b class="lx-caret"></b></p>
          <div class="lx-clock lx-in" style="--d:2"><i data-lucide="clock-3"></i><span id="lx-clock"></span></div>
          <ul class="lx-feats">${FEATS.map((x, i) => `<li class="lx-in ${i === 0 ? 'on' : ''}" style="--d:${3 + i}" data-i="${i}"><span class="lx-fi"><i data-lucide="${x[0]}"></i></span><div><b>${x[1]}</b><small>${x[2]}</small></div></li>`).join('')}</ul>
        </section>
        <section class="lx-card lx-in" style="--d:2" id="lx-card"><div class="lx-card-in">
          <div class="lx-ch"><span class="lx-emb"><img src="${BRAND.emblem}" alt=""></span><div><small>${greet} 👋</small><h2>Welcome back</h2></div></div>
          <div class="lx-seg" role="tablist"><button type="button" class="on" data-m="staff"><i data-lucide="briefcase"></i> Admin / Staff</button><button type="button" data-m="client"><i data-lucide="user-round-check"></i> Client</button><span class="lx-seg-ink"></span></div>
          <p class="lx-hint" id="lx-hint">Apne office User ID aur password se login karein.</p>
          <form id="login-form" autocomplete="on" novalidate>
            <label class="lx-field"><i data-lucide="user"></i><input id="login-id" name="username" autocomplete="username" autocapitalize="none" spellcheck="false" placeholder=" "><span>User ID</span></label>
            <label class="lx-field"><i data-lucide="lock"></i><input id="login-pw" name="password" type="password" autocomplete="current-password" placeholder=" "><span>Password</span><button type="button" class="lx-eye" id="lg-eye" aria-label="Show password"><i data-lucide="eye"></i></button></label>
            <div class="lg-err" id="login-err" role="alert"></div>
            <button class="lx-btn" id="login-btn" type="submit"><span class="lx-bt">Login</span><i data-lucide="arrow-right" class="lx-ar"></i><b class="lx-sp"></b><i data-lucide="check" class="lx-ok"></i></button>
          </form>
          ${show && users.length ? `<div class="lx-demos"><div class="lx-dh"><i data-lucide="key-round"></i><b>Demo login IDs</b><small>Tap karein – ID aur password apne aap bhar jayega</small></div><div class="lx-dl" id="lx-dl"></div></div>` : ''}
          <p class="lx-note"><i data-lucide="shield-check"></i> Password bhool gaye? Admin se User Management me reset karwayein.</p>
        </div></section>
      </div>`;
    UI.icons();
    const $ = s => el.querySelector(s), id = $('#login-id'), pw = $('#login-pw'), err = $('#login-err'), card = $('#lx-card');
    /* demo list for the chosen side */
    const drawDemos = () => {
      const box = $('#lx-dl'); if (!box) return;
      const list = users.filter(u => mode === 'client' ? u.role === 'Client' : u.role !== 'Client');
      box.innerHTML = list.length ? list.map((u, i) => { const p = u.username + '@123', ok = Auth.check(u, p); return `<button type="button" class="lx-demo" style="--i:${i}" data-u="${esc(u.username)}" data-p="${ok ? esc(p) : ''}"><span class="ld-ic"><i data-lucide="${RI[u.role] || 'user'}"></i></span><span class="ld-t"><b>${esc(u.role)}</b><small>${esc(u.name)}</small></span><span class="ld-c"><code>${esc(u.username)}</code><code>${ok ? esc(p) : '••••••'}</code></span></button>`; }).join('') : '<p class="muted small">Koi demo login nahi.</p>';
      UI.icons();
      box.querySelectorAll('.lx-demo').forEach(b => b.onclick = () => {
        id.value = b.dataset.u; pw.value = b.dataset.p; [id, pw].forEach(x => x.dispatchEvent(new Event('input')));
        err.textContent = b.dataset.p ? '' : 'Is user ka password badla ja chuka hai – naya password dalein.';
        box.querySelectorAll('.lx-demo').forEach(x => x.classList.toggle('on', x === b));
        const lb = $('#login-btn'); lb.classList.remove('pulse'); void lb.offsetWidth; lb.classList.add('pulse');
        if (!b.dataset.p) pw.focus(); else if (window.innerWidth < 900) lb.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
    };
    el.querySelectorAll('[data-m]').forEach(b => b.onclick = () => {
      mode = b.dataset.m; el.querySelectorAll('[data-m]').forEach(x => x.classList.toggle('on', x === b)); $('.lx-seg').classList.toggle('right', mode === 'client');
      $('#lx-hint').textContent = mode === 'client' ? 'Office se mila Client ID aur password dalein – apne case ki agli tareekh, history aur bills dekhein.' : 'Apne office User ID aur password se login karein.';
      card.classList.toggle('client', mode === 'client'); drawDemos();
    });
    drawDemos();
    /* typewriter */
    let li = 0, ci = 0, del = false; const tw = $('#lx-tw');
    const type = () => { if (!tw.isConnected) return; const s = LINES[li]; ci += del ? -1 : 1; tw.textContent = s.slice(0, ci); let d = del ? 28 : 55; if (!del && ci === s.length) { del = true; d = 1800; } else if (del && ci === 0) { del = false; li = (li + 1) % LINES.length; d = 350; } setTimeout(type, d); };
    setTimeout(type, 700);
    /* clock + rotating feature highlight */
    const tick = () => { const c = $('#lx-clock'); if (!c) return false; c.textContent = new Date().toLocaleString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' }); return true; };
    tick(); let fi = 0;
    const iv = setInterval(() => { if (!tick()) return clearInterval(iv); }, 1000);
    const fv = setInterval(() => { const items = el.querySelectorAll('.lx-feats li'); if (!items.length || !el.isConnected || el.classList.contains('hidden')) return clearInterval(fv); fi = (fi + 1) % items.length; items.forEach((x, i) => x.classList.toggle('on', i === fi)); }, 2600);
    /* subtle 3D tilt (desktop) */
    if (matchMedia('(hover:hover) and (min-width:900px)').matches && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const ti = card.querySelector('.lx-card-in'); card.addEventListener('mousemove', e => { const r = card.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - .5, y = (e.clientY - r.top) / r.height - .5; ti.style.transform = `perspective(1200px) rotateY(${x * 5}deg) rotateX(${-y * 5}deg)`; card.style.setProperty('--mx', (x + .5) * 100 + '%'); card.style.setProperty('--my', (y + .5) * 100 + '%'); });
      card.addEventListener('mouseleave', () => { ti.style.transform = ''; });
      el.addEventListener('mousemove', e => { const x = e.clientX / innerWidth - .5, y = e.clientY / innerHeight - .5; el.querySelectorAll('.lx-blob').forEach((b, i) => { b.style.translate = `${x * (20 + i * 14)}px ${y * (20 + i * 14)}px`; }); });
    }
    $('#lg-eye').onclick = e => { const s = pw.type === 'password'; pw.type = s ? 'text' : 'password'; e.currentTarget.innerHTML = `<i data-lucide="${s ? 'eye-off' : 'eye'}"></i>`; UI.icons(); };
    $('#login-form').onsubmit = e => {
      e.preventDefault(); err.textContent = '';
      if (!id.value.trim() || !pw.value) { err.textContent = 'User ID aur password dono bharein.'; card.classList.remove('shake'); void card.offsetWidth; card.classList.add('shake'); return; }
      const r = Auth.attempt(id.value, pw.value);
      if (r.err) { err.textContent = r.err; card.classList.remove('shake'); void card.offsetWidth; card.classList.add('shake'); pw.value = ''; pw.focus(); return; }
      if (r.user.role === 'Client' && !Q.client(r.user.clientId)) { err.textContent = 'Ye login kisi client se linked nahi hai. Office se sampark karein.'; return; }
      const btn = $('#login-btn'); btn.classList.add('busy');
      setTimeout(() => { btn.classList.remove('busy'); btn.classList.add('done'); }, 450);
      setTimeout(() => { el.classList.add('lg-exit'); setTimeout(() => { el.classList.remove('lx'); Auth.login(r.user.id); location.hash = r.user.role === 'Client' ? '#/portal' : '#/dashboard'; App.start(); }, 420); }, 900);
    };
    if (window.innerWidth >= 900) setTimeout(() => id.focus(), 500);
  };
})();
