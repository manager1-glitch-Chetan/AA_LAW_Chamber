'use strict';
/* =====================================================================
   v3 upgrade – Client role (client login), Knowledge R&D registration,
   demo ID/password panel on the login page, permission defaults,
   one-time sample data for the new features.
   Loaded after auth.js / nav.js and before the new feature modules.
   ===================================================================== */
(function () {
  /* ---------- new collections, module, role ---------- */
  DB.staff = () => DB.all('users').filter(u => u.role !== 'Client');
  ID_PREFIX.knowledge = 'KB'; ID_PREFIX.campaigns = 'CMP';
  ['knowledge', 'campaigns'].forEach(c => { if (!COLLECTIONS.includes(c)) COLLECTIONS.push(c); });
  if (!MODULES.includes('knowledge')) MODULES.splice(MODULES.indexOf('tasks') + 1, 0, 'knowledge');
  if (!ROLES.includes('Client')) ROLES.push('Client');
  if (!NAV.some(n => n.id === 'knowledge')) NAV.splice(NAV.findIndex(n => n.id === 'tasks') + 1, 0, { id: 'knowledge', label: 'Knowledge R&D', icon: 'library' });
  if (!NAV_GROUPS.some(g => g.id === 'kb')) NAV_GROUPS.splice(NAV_GROUPS.findIndex(g => g.id === 'case') + 1, 0, { id: 'kb', label: 'Knowledge R&D', icon: 'book-open-text', items: ['knowledge'] });

  BADGE_MAP.green.push('Implemented', 'Approved', 'Received', 'Delivered');
  BADGE_MAP.orange.push('Under Review', 'Running', 'Submitted');
  BADGE_MAP.grey.push('Archived', 'Skipped');
  BADGE_MAP.red.push('Failed');

  /* ---------- permission defaults (Client = read-only portal sections) ---------- */
  const baseDP = defaultPermissions;
  defaultPermissions = function () {
    const p = baseDP();
    const kb = { 'Super Admin': ACTIONS.slice(), 'Managing Advocate': ACTIONS.slice(), 'Advocate': ['view', 'create', 'edit', 'export'], 'Junior Advocate': ['view', 'create'], 'Office Staff': ['view'], 'Accounts Staff': ['view'] };
    Object.keys(kb).forEach(r => { if (p[r]) p[r].knowledge = kb[r]; });
    p.Client = Object.fromEntries(MODULES.map(m => [m, []]));
    Object.assign(p.Client, { cases: ['view'], proceedings: ['view'], calendar: ['view'], documents: ['view'], invoicing: ['view'], payments: ['view'], knowledge: ['view'] });
    return p;
  };
  DEFAULT_SETTINGS.permissions = defaultPermissions();
  DEFAULT_SETTINGS.prefs.showDemoLogins = true;

  /* fill gaps in permissions saved by an older version (never overwrites what an admin has set) */
  function ensurePerms() {
    const s = getSettings(), d = defaultPermissions(); let ch = false;
    Object.keys(d).forEach(r => {
      if (!s.permissions[r]) { s.permissions[r] = d[r]; ch = true; return; }
      MODULES.forEach(m => { if (!(m in s.permissions[r])) { s.permissions[r][m] = d[r][m] || []; ch = true; } });
    });
    if (s.prefs.showDemoLogins === undefined) { s.prefs.showDemoLogins = true; ch = true; }
    if (ch) saveSettings();
  }
  globalThis.ensurePerms = ensurePerms;

  /* ---------- one-time sample data for new features ---------- */
  const baseExtras = Seed.extras.bind(Seed);
  Seed.extras = function () { baseExtras(); try { Seed.v3(); } catch (e) { console.error('v3 seed failed', e); } };
  Seed.v3 = function () {
    ensurePerms();
    if (localStorage.getItem(PFX + 'seeded_v3') || !DB.all('users').length) return;
    const now = new Date().toISOString(), t = todayStr(), d = n => addDays(t, n);
    const mk = (col, rec) => { const r = Object.assign({ id: DB.newId(col), created_by: 'System', created_at: now, updated_by: 'System', updated_at: now }, rec); DB.all(col).push(r); return r; };
    const byName = n => DB.all('clients').find(c => c.name === n);

    /* client logins */
    [['ramesh', 'Ramesh Kumar Sahu'], ['vindhya', 'Vindhya Steel Pvt. Ltd.']].forEach(([un, n]) => {
      const c = byName(n); if (!c || DB.all('users').some(u => u.username === un)) return;
      const u = mk('users', { name: c.name, username: un, role: 'Client', clientId: c.id, mobile: c.mobile || '', active: true });
      DB._save('users'); Auth.setPassword(u.id, un + '@123');
    });

    /* knowledge base – sample entries (verify against the official gazette before relying on them) */
    if (!DB.all('knowledge').length) {
      const cases = DB.all('cases'), cid = no => (cases.find(c => c.caseNo === no) || {}).id;
      const K = (o) => mk('knowledge', Object.assign({ readBy: [], caseIds: [], areas: [], tags: '', sourceUrl: '', clientVisible: false, actionPoints: '', details: '', fileKey: '', fileName: '' }, o));
      K({ title: 'Bharatiya Nyaya Sanhita, 2023 replaces the Indian Penal Code', type: 'New Act', law: 'Bharatiya Nyaya Sanhita, 2023 (BNS)', authority: 'Parliament of India', publishedDate: '2023-12-25', effectiveDate: '2024-07-01', impact: 'High', status: 'Implemented', areas: ['Criminal'], tags: 'BNS, IPC, new criminal laws', summary: 'BNS replaced the IPC for offences committed on or after 1 July 2024. Offences committed earlier continue under the IPC.', details: 'Section numbers have changed throughout. Drafts, complaints and bail applications must cite BNS sections for offences on/after 01-07-2024 and IPC sections for earlier offences.', actionPoints: 'Keep an IPC → BNS section mapping chart in every criminal file.\nCheck the date of offence before drafting.', clientVisible: true, caseIds: [cid('CRL.A/56/2025')].filter(Boolean) });
      K({ title: 'BNSS, 2023 replaces the Code of Criminal Procedure', type: 'New Act', law: 'Bharatiya Nagarik Suraksha Sanhita, 2023 (BNSS)', authority: 'Parliament of India', publishedDate: '2023-12-25', effectiveDate: '2024-07-01', impact: 'High', status: 'Implemented', areas: ['Criminal'], tags: 'BNSS, CrPC, procedure', summary: 'Criminal procedure (arrest, bail, investigation, trial) is governed by BNSS from 1 July 2024 in place of the CrPC.', details: 'Applications and petitions filed after 01-07-2024 should cite BNSS provisions. Note transitional provisions for pending matters.', actionPoints: 'Update bail application templates to BNSS sections.', caseIds: [cid('CRL.A/56/2025'), cid('CC/301/2025')].filter(Boolean) });
      K({ title: 'Bharatiya Sakshya Adhiniyam, 2023 replaces the Indian Evidence Act', type: 'New Act', law: 'Bharatiya Sakshya Adhiniyam, 2023 (BSA)', authority: 'Parliament of India', publishedDate: '2023-12-25', effectiveDate: '2024-07-01', impact: 'Medium', status: 'Under Review', areas: ['Civil', 'Criminal'], tags: 'BSA, evidence, electronic records', summary: 'Law of evidence is now in the BSA. Electronic records require the certificate format prescribed under the new Act.', details: 'Review the certificate format for electronic evidence (WhatsApp chats, emails, CCTV) before filing.', actionPoints: 'Prepare a standard electronic-evidence certificate draft.', caseIds: [cid('CS/124/2025')].filter(Boolean) });
      K({ title: 'Pre-institution mediation under Section 12A is mandatory', type: 'Judgment', law: 'Commercial Courts Act, 2015 – Section 12A', authority: 'Supreme Court of India', publishedDate: '2022-08-17', effectiveDate: '2022-08-20', impact: 'High', status: 'Implemented', areas: ['Commercial'], tags: 'commercial suit, mediation, 12A', summary: 'Patil Automation Pvt. Ltd. v. Rakheja Engineers Pvt. Ltd.: a commercial suit not seeking urgent interim relief must go through pre-institution mediation first.', details: 'Suits filed without exhausting Section 12A mediation (where no urgent interim relief is sought) are liable to be rejected.', actionPoints: 'Add a "12A mediation report attached?" item to the commercial-suit filing checklist.', caseIds: [cid('COM.SUIT/12/2026')].filter(Boolean) });
      K({ title: 'Cheque bounce (Sec. 138 NI Act) – limitation checklist', type: 'Research Note', law: 'Negotiable Instruments Act, 1881 – Sections 138 & 142', authority: 'Internal research', publishedDate: d(-6), effectiveDate: '', impact: 'Medium', status: 'Implemented', areas: ['Criminal', 'Commercial'], tags: 'NI Act, 138, limitation, checklist', summary: 'Office checklist for the three time limits in a cheque bounce matter.', details: '1. Demand notice within 30 days of receiving the bank\'s return memo.\n2. Drawer gets 15 days from receipt of notice to pay.\n3. Complaint within one month after the 15-day period ends (delay can be condoned for sufficient cause).', actionPoints: 'Record notice date and delivery date in the case notes on day one.', caseIds: [cid('CC/301/2025')].filter(Boolean) });
      DB._save('knowledge');
    }

    /* WhatsApp: received replies (for the two-way inbox) + a custom template + campaigns */
    const C0 = byName('Ramesh Kumar Sahu'), C2 = byName('Vindhya Steel Pvt. Ltd.'), C3 = byName('Mohit Tiwari');
    const inMsg = (c, text, off, hh) => c && mk('messages', { clientId: c.id, caseId: '', template: 'incoming', text, status: 'Received', channel: 'manual', dir: 'in', at: d(off) + 'T' + hh + ':00', by: c.name, readAt: '' });
    inMsg(C0, 'Ji sir, hearing ke liye main 10:30 tak court pahunch jaunga. Kaunse documents saath laane hain?', -1, '11:12');
    inMsg(C2, 'Payment will be released by Friday. Please share the updated invoice copy.', -3, '16:40');
    inMsg(C3, 'Sir, appeal ki next date kya hai? Family wale pooch rahe the.', 0, '09:05');
    DB._save('messages');

    const s = getSettings();
    if (!s.waTemplates.law_update) {
      s.waTemplates.law_update = { name: 'Legal Update', category: 'Utility', lang: 'English', status: 'Draft', custom: true, header: 'Important legal update', text: 'Dear {client}, there is a new legal development that may affect your matter {caseNo}. Our team ({advocate}) is reviewing it and will guide you on next steps.', footer: '{firm} · {firmPhone}', buttons: [{ type: 'Quick reply', label: 'Call me' }] };
      saveSettings();
    }
    if (!DB.all('campaigns').length && typeof WACamp !== 'undefined') {
      try {
        const aud = { type: 'hearing', days: 7 }, rec = WACamp.recipients(aud, 'hearing_reminder');
        mk('campaigns', { name: 'Hearing reminders – next 7 days', template: 'hearing_reminder', audience: aud, scheduleAt: '', note: 'Weekly reminder batch', status: 'Draft', recipients: rec });
        const aud2 = { type: 'outstanding' }, rec2 = WACamp.recipients(aud2, 'payment_reminder');
        if (rec2[0]) { rec2[0].status = 'Sent'; rec2[0].at = d(-2) + 'T12:00:00'; }
        mk('campaigns', { name: 'Fee follow-up – December', template: 'payment_reminder', audience: aud2, scheduleAt: d(1) + 'T10:30', note: '', status: 'Scheduled', recipients: rec2 });
        DB._save('campaigns');
      } catch (e) { console.error(e); }
    }
    DB._save('counters');
    localStorage.setItem(PFX + 'seeded_v3', '1');
  };

  /* ---------- Users: link a login to a client ---------- */
  Users.form = function (id, preset) {
    const ex = id ? DB.find('users', id) : null; if (!guard('users', ex ? 'edit' : 'create')) return;
    const roles = Auth.user.role === 'Super Admin' ? ROLES : ROLES.filter(r => r !== 'Super Admin');
    const vals = ex ? Object.assign({}, ex, { active: ex.active === false ? 'No' : 'Yes' }) : Object.assign({ role: 'Advocate', active: 'Yes' }, preset || {});
    const showClient = ctx => { const w = ctx.el.querySelector('[data-field="clientId"]'); if (w) w.style.display = ctx.get('role') === 'Client' ? '' : 'none'; };
    UI.formModal({
      title: ex ? 'Edit user' : 'Add user', size: 'md', values: vals,
      fields: [{ name: 'name', label: 'Full name', required: true }, { name: 'username', label: 'Username (login ID)', required: true }, ...(ex ? [] : [{ name: 'password', label: 'Password', type: 'password', required: true, hint: 'Kam se kam 6 characters' }]),
        { name: 'role', label: 'Role', type: 'select', options: ex && !roles.includes(ex.role) ? [ex.role] : roles, required: true, placeholder: false },
        { name: 'clientId', label: 'Linked client', type: 'search', options: Opt.clients(), full: true, hint: 'Client login sirf isi client ke cases, hearings, documents aur bills dikhayega.' },
        { name: 'mobile', label: 'Mobile', type: 'tel' }, { name: 'active', label: 'Active', type: 'select', options: ['Yes', 'No'], placeholder: false }],
      onOpen: showClient,
      onChange: (n, ctx) => { if (n === 'role') showClient(ctx); if (n === 'clientId' && ctx.get('role') === 'Client') { const c = Q.client(ctx.get('clientId')); if (c && !ctx.get('name')) ctx.set('name', c.name); if (c && !ctx.get('mobile')) ctx.set('mobile', c.mobile || ''); } },
      onSave: v => {
        if (DB.all('users').some(u => u.id !== id && u.username.toLowerCase() === v.username.toLowerCase())) throw new Error('Username already exists');
        if (v.role === 'Client' && !v.clientId) throw new Error('Client role ke liye "Linked client" chunna zaroori hai.');
        if (v.role !== 'Client') v.clientId = '';
        if (ex && ex.id === Auth.user.id && v.active === 'No') throw new Error('You cannot deactivate your own account');
        if (ex && ex.role === 'Super Admin' && v.role !== 'Super Admin' && DB.all('users').filter(u => u.role === 'Super Admin' && u.active !== false).length < 2) throw new Error('At least one active Super Admin is required');
        if (!ex && Auth.weak(v.password || '')) throw new Error(Auth.weak(v.password || ''));
        const pwd = v.password; delete v.password;
        const rec = Object.assign({}, v, { active: v.active === 'Yes' });
        if (ex) { DB.update('users', id, rec); Log('Record Updated', 'users', id, v.name); if (ex.id === Auth.user.id) Auth.user = DB.find('users', id); }
        else { const u = DB.insert('users', rec); Auth.setPassword(u.id, pwd); Log('Record Created', 'users', u.id, `${v.name} (${v.role})`); }
        UI.toast('User saved'); Router.resolve();
      }
    });
  };

  /* permission screen: explain the Client role + login-page demo toggle */
  const basePerm = Users.permissions.bind(Users);
  Users.permissions = function (b) {
    const s = getSettings(), admin = can('users', 'edit');
    b.innerHTML = `<div class="callout info small"><b>Client role:</b> client sirf apne linked cases dekh sakta hai (read-only portal). Matrix me Client ke liye <b>View</b> tick karke tay karein ki portal me kaunse sections dikhenge – Cases, Court Proceedings (history), Hearing Calendar, Documents, Invoicing / Payments (bills) aur Knowledge R&D (sirf "client ko dikhayein" wale updates).</div>
      <div class="card"><div class="card-b up-demo"><label class="chk"><input type="checkbox" id="demo-tg" ${s.prefs.showDemoLogins !== false ? 'checked' : ''} ${admin ? '' : 'disabled'}> Login page par demo User ID / password list dikhayein</label><span class="muted small">Live use se pehle band kar dein aur sabke password badal dein.</span></div>
      <div class="card-b up-demo" style="border-top:1px solid var(--line)"><label for="ai-url" class="small"><b>AI backend URL</b> (optional)</label><input class="input" id="ai-url" style="max-width:380px" placeholder="https://your-ai-backend.example.com" value="${esc(s.aiBackendUrl || '')}" ${admin ? '' : 'disabled'}>${admin ? '<button class="btn btn-sm btn-outline" id="ai-url-s">Save</button>' : ''}<span class="muted small">Assistant jo sawaal app data se answer nahi kar pata, wo yahan <code>POST /ask</code> par bhejta hai. API keys sirf backend par rakhein.</span></div></div><div id="perm-host"></div>`;
    b.querySelector('#demo-tg').onchange = e => { s.prefs.showDemoLogins = e.target.checked; saveSettings(); Log('Record Updated', 'users', 'login', 'Demo logins ' + (e.target.checked ? 'shown' : 'hidden')); UI.toast('Saved'); };
    const as = b.querySelector('#ai-url-s'); if (as) as.onclick = () => { const v = b.querySelector('#ai-url').value.trim(); if (v && !/^https:\/\//.test(v)) return UI.toast('https:// URL dijiye', 'error'); s.aiBackendUrl = v; saveSettings(); Log('Record Updated', 'users', 'ai', 'AI backend URL ' + (v ? 'set' : 'cleared')); UI.toast('Saved'); };
    basePerm(b.querySelector('#perm-host'));
  };

  /* client profile: shortcuts for portal preview + creating the client's login */
  const baseClientProfile = Clients.profile.bind(Clients);
  Clients.profile = function (host, id) {
    baseClientProfile(host, id);
    const pa = host.querySelector('.page-actions') || host.querySelector('.page-head'); if (!pa) return;
    const login = DB.all('users').find(u => u.role === 'Client' && u.clientId === id);
    const wrap = document.createElement('span'); wrap.className = 'up-actions';
    wrap.innerHTML = UI.btn('Client portal preview', 'monitor-smartphone', 'data-pv') + (login ? `<span class="badge b-green" title="Login ID">Portal login: ${esc(login.username)}</span>` : can('users', 'create') ? UI.btn('Create portal login', 'key-round', 'data-cl', 'btn-gold') : '');
    pa.prepend(wrap); UI.icons();
    wrap.querySelector('[data-pv]').onclick = () => { location.hash = '#/portal/' + id; };
    const cl = wrap.querySelector('[data-cl]'); if (cl) cl.onclick = () => { const c = Q.client(id); Users.form(null, { role: 'Client', clientId: id, name: c.name, mobile: c.mobile || '', username: (c.name.split(/\s+/)[0] || 'client').toLowerCase().replace(/[^a-z0-9]/g, '') }); };
  };

  /* ---------- Login page with demo ID / password list ---------- */
  const RI = { 'Super Admin': 'shield-check', 'Managing Advocate': 'scale', 'Advocate': 'gavel', 'Junior Advocate': 'graduation-cap', 'Office Staff': 'building-2', 'Accounts Staff': 'indian-rupee', 'Client': 'user-round-check' };
  App.showLogin = function () {
    try { Seed.passwords(); } catch (e) { /* ignore */ }
    const el = document.getElementById('login-screen'), f = getSettings().firm; el.classList.remove('hidden', 'lg-exit');
    const feats = [['briefcase', 'Clients, cases and court dates in one place'], ['calendar-range', 'Date-wise case tracking on the dashboard'], ['library', 'Knowledge R&D – new laws, rules & judgments'], ['message-circle', 'WhatsApp inbox, templates & campaigns'], ['user-round-check', 'Client login – apna case khud dekhein']];
    const floats = ['scale', 'gavel', 'file-text', 'landmark', 'shield-check', 'briefcase', 'calendar-days'].map((ic, i) => `<span class="lg-float" style="left:${8 + i * 13}%;animation-duration:${16 + (i % 4) * 5}s;animation-delay:-${i * 3}s"><i data-lucide="${ic}"></i></span>`).join('');
    const users = DB.all('users').filter(u => u.active !== false), show = getSettings().prefs.showDemoLogins !== false;
    const demo = u => { const pw = u.username + '@123', ok = Auth.check(u, pw); return `<button type="button" class="lg-demo ${u.role === 'Client' ? 'client' : ''}" data-u="${esc(u.username)}" data-p="${ok ? esc(pw) : ''}"><span class="ld-ic"><i data-lucide="${RI[u.role] || 'user'}"></i></span><span class="ld-t"><b>${esc(u.role === 'Client' ? 'Client' : u.role)}</b><small>${esc(u.name)}</small></span><span class="ld-c"><code>${esc(u.username)}</code><code>${ok ? esc(pw) : '••••••'}</code></span></button>`; };
    const staff = users.filter(u => u.role !== 'Client'), clients = users.filter(u => u.role === 'Client');
    el.innerHTML = `<div class="lg-bg"><span class="orb o1"></span><span class="orb o2"></span><span class="orb o3"></span><div class="lg-grid"></div>${floats}</div>
      <div class="lg-shell">
        <section class="lg-hero"><div class="lg-in" style="--d:0"><span class="lg-mark"><img src="${f.logo || BRAND.emblem}" alt=""></span></div>
          <div class="lg-txt"><h1 class="lg-in" style="--d:1"><span class="shine">${esc(f.name)}</span></h1><p class="lg-tag lg-in" style="--d:2">${esc(f.tagline)}</p></div>
          <ul class="lg-feat">${feats.map((x, i) => `<li class="lg-in" style="--d:${3 + i}"><span class="fi"><i data-lucide="${x[0]}"></i></span>${x[1]}</li>`).join('')}</ul></section>
        <section class="lg-card lg-in" style="--d:3"><h2>Welcome back</h2><p>Admin, staff aur clients – sab apne User ID aur password se login karein.</p>
          <form id="login-form" autocomplete="on" novalidate>
            <label class="lg-label" for="login-id">User ID</label>
            <div class="lg-field"><i data-lucide="user"></i><input class="input" id="login-id" name="username" autocomplete="username" autocapitalize="none" spellcheck="false" placeholder="jaise: admin"></div>
            <label class="lg-label" for="login-pw">Password</label>
            <div class="lg-field"><i data-lucide="lock"></i><input class="input" id="login-pw" name="password" type="password" autocomplete="current-password" placeholder="Password"><button type="button" class="lg-eye" id="lg-eye" aria-label="Show password"><i data-lucide="eye"></i></button></div>
            <div class="lg-err" id="login-err" role="alert"></div>
            <button class="lg-btn" id="login-btn" type="submit"><span>Login</span><i data-lucide="arrow-right"></i><b class="sp"></b></button>
          </form>
          ${show && users.length ? `<div class="lg-demos"><div class="lg-dh"><i data-lucide="key-round"></i><b>Demo login IDs</b><small>Tap karein – ID & password apne aap bhar jayega</small></div>
            <div class="lg-dg"><span class="lg-dl">Admin & Staff</span>${staff.map(demo).join('')}</div>
            ${clients.length ? `<div class="lg-dg"><span class="lg-dl">Clients (apna case dekhne ke liye)</span>${clients.map(demo).join('')}</div>` : ''}</div>` : ''}
          <p class="lg-note">Password bhool gaye? Admin se User Management me reset karwayein.</p></section>
      </div>`;
    UI.icons();
    const id = el.querySelector('#login-id'), pw = el.querySelector('#login-pw'), err = el.querySelector('#login-err'), card = el.querySelector('.lg-card');
    el.querySelector('#lg-eye').onclick = e => { const s = pw.type === 'password'; pw.type = s ? 'text' : 'password'; e.currentTarget.innerHTML = `<i data-lucide="${s ? 'eye-off' : 'eye'}"></i>`; UI.icons(); };
    el.querySelectorAll('.lg-demo').forEach(b => b.onclick = () => {
      id.value = b.dataset.u; pw.value = b.dataset.p; err.textContent = b.dataset.p ? '' : 'Is user ka password badla ja chuka hai – naya password dalein.';
      el.querySelectorAll('.lg-demo').forEach(x => x.classList.toggle('on', x === b));
      const lb = el.querySelector('#login-btn'); lb.classList.remove('pulse'); void lb.offsetWidth; lb.classList.add('pulse');
      if (!b.dataset.p) pw.focus(); else if (window.innerWidth < 900) lb.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
    el.querySelector('#login-form').onsubmit = e => {
      e.preventDefault(); err.textContent = '';
      if (!id.value.trim() || !pw.value) { err.textContent = 'User ID aur password dono bharein.'; return; }
      const r = Auth.attempt(id.value, pw.value);
      if (r.err) { err.textContent = r.err; card.classList.remove('shake'); void card.offsetWidth; card.classList.add('shake'); pw.value = ''; pw.focus(); return; }
      if (r.user.role === 'Client' && !Q.client(r.user.clientId)) { err.textContent = 'Ye login kisi client se linked nahi hai. Office se sampark karein.'; return; }
      const btn = el.querySelector('#login-btn'); btn.classList.add('busy');
      setTimeout(() => { el.classList.add('lg-exit'); setTimeout(() => { Auth.login(r.user.id); location.hash = r.user.role === 'Client' ? '#/portal' : '#/dashboard'; App.start(); }, 380); }, 400);
    };
    if (window.innerWidth >= 900) setTimeout(() => id.focus(), 300);
  };
})();
