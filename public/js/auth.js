'use strict';
/* ID + password sign-in.
   NOTE: this is a browser-only app, so the password check happens on this device. It stops casual access but is NOT server security;
   real production use needs a backend (e.g. Supabase Auth). Passwords are stored only as salted SHA-256 hashes. */
(function () {
  function sha256(str) {
    const K = [0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2];
    const b = new TextEncoder().encode(str), l = b.length, n = ((l + 9 + 63) >> 6) << 6, m = new Uint8Array(n); m.set(b); m[l] = 0x80;
    const dv = new DataView(m.buffer); dv.setUint32(n - 4, (l * 8) >>> 0); dv.setUint32(n - 8, Math.floor(l * 8 / 4294967296));
    let h = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]; const w = new Array(64), R = (x, k) => (x >>> k) | (x << (32 - k));
    for (let o = 0; o < n; o += 64) {
      for (let i = 0; i < 16; i++) w[i] = dv.getUint32(o + i * 4);
      for (let i = 16; i < 64; i++) { const s0 = R(w[i - 15], 7) ^ R(w[i - 15], 18) ^ (w[i - 15] >>> 3), s1 = R(w[i - 2], 17) ^ R(w[i - 2], 19) ^ (w[i - 2] >>> 10); w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0; }
      let [a, bb, c, d, e, f, g, hh] = h;
      for (let i = 0; i < 64; i++) { const S1 = R(e, 6) ^ R(e, 11) ^ R(e, 25), ch = (e & f) ^ (~e & g), t1 = (hh + S1 + ch + K[i] + w[i]) >>> 0, S0 = R(a, 2) ^ R(a, 13) ^ R(a, 22), mj = (a & bb) ^ (a & c) ^ (bb & c), t2 = (S0 + mj) >>> 0; hh = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = bb; bb = a; a = (t1 + t2) >>> 0; }
      h = [a, bb, c, d, e, f, g, hh].map((x, i) => (h[i] + x) >>> 0);
    }
    return h.map(x => x.toString(16).padStart(8, '0')).join('');
  }
  Auth.sha256 = sha256;
  Auth.hash = (pw, salt) => sha256(salt + '|' + pw + '|aalc');
  Auth.setPassword = function (id, pw) { const salt = DB.newId ? Math.random().toString(36).slice(2, 12) : 'x'; DB.update('users', id, { pwSalt: salt, pwHash: Auth.hash(pw, salt), pwChanged: new Date().toISOString() }); };
  Auth.check = function (u, pw) { return !!(u && u.pwHash && Auth.hash(pw, u.pwSalt) === u.pwHash); };
  Auth.weak = pw => (pw.length < 6 ? 'Password kam se kam 6 characters ka rakhein.' : '');
  Auth.attempt = function (username, pw) {
    const lock = +localStorage.getItem('aalc_lock') || 0; if (lock > Date.now()) return { err: `Bahut galat koshish. ${Math.ceil((lock - Date.now()) / 1000)} second baad try karein.` };
    const u = DB.all('users').find(x => x.username.toLowerCase() === String(username).trim().toLowerCase());
    if (u && u.active !== false && Auth.check(u, pw)) { localStorage.removeItem('aalc_fails'); return { user: u }; }
    const f = (+localStorage.getItem('aalc_fails') || 0) + 1; localStorage.setItem('aalc_fails', f);
    if (f >= 5) { localStorage.setItem('aalc_lock', Date.now() + 30000); localStorage.setItem('aalc_fails', 0); return { err: 'Bahut galat koshish – 30 second ke liye lock.' }; }
    return { err: u && u.active === false ? 'Ye user deactivate hai. Admin se baat karein.' : 'ID ya password galat hai.' };
  };
  /* first run / old data: give every user without a password the default  <username>@123  */
  Seed.passwords = function () { DB.all('users').forEach(u => { if (!u.pwHash) Auth.setPassword(u.id, u.username + '@123'); }); };
  Auth.login = function (id) { this.user = DB.find('users', id); sessionStorage.setItem('aalc_uid', id); Log('User Login', 'users', id, 'Password login'); };
  Auth.changeMine = function () {
    UI.formModal({
      title: 'Password badlein', size: 'sm', saveLabel: 'Update password',
      fields: [{ name: 'cur', label: 'Current password', type: 'password', required: true, full: true }, { name: 'n1', label: 'New password', type: 'password', required: true, full: true }, { name: 'n2', label: 'Confirm new password', type: 'password', required: true, full: true }],
      onSave: v => {
        const u = DB.find('users', Auth.user.id); if (!Auth.check(u, v.cur)) throw new Error('Current password galat hai.');
        if (Auth.weak(v.n1)) throw new Error(Auth.weak(v.n1)); if (v.n1 !== v.n2) throw new Error('Dono naye passwords match nahi karte.');
        Auth.setPassword(u.id, v.n1); Log('Record Updated', 'users', u.id, 'Password changed'); UI.toast('Password badal gaya.');
      }
    });
  };
  Users.resetPassword = function (id) {
    if (!guard('users', 'edit')) return; const u = DB.find('users', id);
    UI.formModal({
      title: 'Reset password – ' + u.name, size: 'sm', saveLabel: 'Set password',
      fields: [{ name: 'pw', label: 'New password', type: 'text', required: true, full: true, hint: 'User ko ye password batayein; wo login ke baad badal sakta hai.' }],
      values: { pw: u.username + '@123' },
      onSave: v => { if (Auth.weak(v.pw)) throw new Error(Auth.weak(v.pw)); Auth.setPassword(id, v.pw); Log('Record Updated', 'users', id, 'Password reset by admin'); UI.toast('Password set ho gaya.'); }
    });
  };

  /* ----- new login screen ----- */
  App.showLogin = function () {
    const el = document.getElementById('login-screen'), f = getSettings().firm; el.classList.remove('hidden', 'lg-exit');
    const feats = [['briefcase', 'Clients, cases and court dates in one place'], ['folder-open', 'Case-wise digital documents with versions'], ['indian-rupee', 'Quotations, invoices and receipts'], ['scan-face', 'Face-scan attendance and salary slips'], ['message-circle', 'WhatsApp reminders in one click']];
    const floats = ['scale', 'gavel', 'file-text', 'landmark', 'shield-check', 'briefcase', 'calendar-days'].map((ic, i) => `<span class="lg-float" style="left:${8 + i * 13}%;animation-duration:${16 + (i % 4) * 5}s;animation-delay:-${i * 3}s"><i data-lucide="${ic}"></i></span>`).join('');
    el.innerHTML = `<div class="lg-bg"><span class="orb o1"></span><span class="orb o2"></span><span class="orb o3"></span><div class="lg-grid"></div>${floats}</div>
      <div class="lg-shell">
        <section class="lg-hero"><div class="lg-in" style="--d:0"><span class="lg-mark"><img src="${f.logo || BRAND.emblem}" alt=""></span></div>
          <div class="lg-txt"><h1 class="lg-in" style="--d:1"><span class="shine">${esc(f.name)}</span></h1><p class="lg-tag lg-in" style="--d:2">${esc(f.tagline)}</p></div>
          <ul class="lg-feat">${feats.map((x, i) => `<li class="lg-in" style="--d:${3 + i}"><span class="fi"><i data-lucide="${x[0]}"></i></span>${x[1]}</li>`).join('')}</ul></section>
        <section class="lg-card lg-in" style="--d:3"><h2>Welcome back</h2><p>Apna User ID aur password dalkar login karein.</p>
          <form id="login-form" autocomplete="on" novalidate>
            <label class="lg-label" for="login-id">User ID</label>
            <div class="lg-field"><i data-lucide="user"></i><input class="input" id="login-id" name="username" autocomplete="username" autocapitalize="none" spellcheck="false" placeholder="jaise: admin"></div>
            <label class="lg-label" for="login-pw">Password</label>
            <div class="lg-field"><i data-lucide="lock"></i><input class="input" id="login-pw" name="password" type="password" autocomplete="current-password" placeholder="Password"><button type="button" class="lg-eye" id="lg-eye" aria-label="Show password"><i data-lucide="eye"></i></button></div>
            <div class="lg-err" id="login-err" role="alert"></div>
            <button class="lg-btn" id="login-btn" type="submit"><span>Login</span><i data-lucide="arrow-right"></i><b class="sp"></b></button>
          </form>
          <p class="lg-note">Password bhool gaye? Admin se User Management me reset karwayein.</p></section>
      </div>`;
    UI.icons();
    const id = el.querySelector('#login-id'), pw = el.querySelector('#login-pw'), err = el.querySelector('#login-err'), card = el.querySelector('.lg-card');
    el.querySelector('#lg-eye').onclick = e => { const show = pw.type === 'password'; pw.type = show ? 'text' : 'password'; e.currentTarget.innerHTML = `<i data-lucide="${show ? 'eye-off' : 'eye'}"></i>`; UI.icons(); };
    el.querySelector('#login-form').onsubmit = e => {
      e.preventDefault(); err.textContent = '';
      if (!id.value.trim() || !pw.value) { err.textContent = 'User ID aur password dono bharein.'; return; }
      const r = Auth.attempt(id.value, pw.value);
      if (r.err) { err.textContent = r.err; card.classList.remove('shake'); void card.offsetWidth; card.classList.add('shake'); pw.value = ''; pw.focus(); return; }
      const btn = el.querySelector('#login-btn'); btn.classList.add('busy');
      setTimeout(() => { el.classList.add('lg-exit'); setTimeout(() => { Auth.login(r.user.id); location.hash = '#/dashboard'; App.start(); }, 380); }, 400);
    };
    setTimeout(() => id.focus(), 300);
  };
  window.addEventListener('DOMContentLoaded', () => { Seed.passwords(); });
})();
