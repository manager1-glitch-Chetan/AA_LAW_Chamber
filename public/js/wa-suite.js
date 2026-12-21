'use strict';
/* =====================================================================
   WhatsApp suite – two-way Inbox, Template builder (Meta-style: header,
   body, footer, buttons, category, language, approval status) and
   Campaigns (audience → personalised messages → send queue / backend).
   Sending without a backend uses wa.me click-to-chat (staff press send).
   ===================================================================== */
(function () {
  const S = () => getSettings(), T = () => S().waTemplates;
  const initials = n => String(n || '?').replace(/^(Adv\.|M\/s)\s*/i, '').split(/\s+/).slice(0, 2).map(x => x[0]).join('').toUpperCase();
  const VARS = ['client', 'caseNo', 'caseTitle', 'date', 'court', 'purpose', 'status', 'advocate', 'amount', 'invoiceNo', 'invoiceDate', 'total', 'docName', 'qtNo', 'qtTotal', 'firm', 'firmPhone'];
  const tplMeta = () => { let ch = false; Object.entries(T()).forEach(([k, t]) => { if (!t.category) { t.category = 'Utility'; ch = true; } if (!t.lang) { t.lang = 'English'; ch = true; } if (!t.status) { t.status = t.custom ? 'Draft' : 'Approved'; ch = true; } }); if (ch) saveSettings(); };

  /* extra variables + header / footer support */
  const baseVars = WA.vars;
  WA.vars = function (o) { const v = baseVars(o), cs = o.caseId ? Q.case(o.caseId) : null, c = Q.client(o.clientId) || {}; return Object.assign(v, { advocate: (cs && cs.advocate) || c.advocate || '', firmPhone: S().firm.phone || '' }); };
  WA.render = function (key, o) {
    const t = T()[key]; if (!t) return ''; const v = WA.vars(o || {}), sub = s => String(s || '').replace(/\{(\w+)\}/g, (m, k) => (v[k] === undefined || v[k] === '' ? m : v[k]));
    return [t.header ? '*' + sub(t.header) + '*' : '', sub(t.text), t.footer ? '_' + sub(t.footer) + '_' : ''].filter(Boolean).join('\n\n');
  };
  WA.isIn = m => m.dir === 'in';

  /* ================= INBOX ================= */
  const Inbox = {
    sel: '', q: '', f: 'all',
    unread(cid) { return DB.all('messages').filter(m => WA.isIn(m) && !m.readAt && (!cid || m.clientId === cid)); },
    threads() {
      const by = {}; DB.all('messages').forEach(m => (by[m.clientId] = by[m.clientId] || []).push(m));
      const t = todayStr(), q = this.q.toLowerCase();
      return DB.all('clients').filter(c => c.status !== 'Inactive' || by[c.id]).map(c => {
        const l = (by[c.id] || []).slice().sort((a, b) => a.at.localeCompare(b.at)), un = l.filter(m => WA.isIn(m) && !m.readAt).length;
        const hear = DB.all('cases').some(x => x.clientId === c.id && x.nextHearing && x.nextHearing >= t && diffDays(x.nextHearing, t) <= 3 && !['Closed', 'Disposed'].includes(x.status));
        const fee = DB.all('invoices').some(i => i.clientId === c.id && Inv.outstanding(i) > 0);
        return { c, l, last: l[l.length - 1], un, hear, fee };
      }).filter(x => (!q || x.c.name.toLowerCase().includes(q) || String(x.c.mobile).includes(q)) && (this.f === 'all' || (this.f === 'unread' && x.un) || (this.f === 'hear' && x.hear) || (this.f === 'fee' && x.fee)))
        .sort((a, b) => (b.un > 0) - (a.un > 0) || (b.last ? b.last.at : '').localeCompare(a.last ? a.last.at : '') || a.c.name.localeCompare(b.c.name));
    },
    build(host) {
      const url = S().waBackendUrl;
      host.innerHTML = `<div class="wa-app"><aside class="wa-list"><div class="wa-search"><i data-lucide="search"></i><input id="wa-q" placeholder="Search client or number…" value="${esc(this.q)}">${url ? '<button class="btn-icon" id="wa-sync" title="Sync incoming messages from backend"><i data-lucide="refresh-cw"></i></button>' : ''}</div>
        <div class="wa-filt">${[['all', 'All'], ['unread', 'Unread'], ['hear', 'Hearing ≤3 din'], ['fee', 'Fees due']].map(x => `<button data-f="${x[0]}" class="${this.f === x[0] ? 'on' : ''}">${x[1]}</button>`).join('')}</div>
        <div id="wa-threads" class="wa-threads"></div></aside><section class="wa-chat" id="wa-chat"></section></div>`;
      const inp = host.querySelector('#wa-q'); inp.oninput = () => { this.q = inp.value; this.drawList(host); };
      host.querySelectorAll('[data-f]').forEach(b => b.onclick = () => { this.f = b.dataset.f; host.querySelectorAll('[data-f]').forEach(x => x.classList.toggle('on', x === b)); this.drawList(host); });
      const sy = host.querySelector('#wa-sync'); if (sy) sy.onclick = () => this.sync(host);
      this.drawList(host); this.drawChat(host); UI.icons();
    },
    async sync(host) {
      const url = S().waBackendUrl.replace(/\/$/, ''), since = DB.all('messages').filter(WA.isIn).map(m => m.at).sort().pop() || '';
      try {
        const r = await fetch(url + '/inbox?since=' + encodeURIComponent(since)); if (!r.ok) throw new Error('HTTP ' + r.status);
        const list = await r.json(); let n = 0;
        (Array.isArray(list) ? list : list.messages || []).forEach(x => {
          const ph = String(x.from || '').replace(/\D/g, '').slice(-10), c = DB.all('clients').find(cl => String(cl.mobile || '').replace(/\D/g, '').slice(-10) === ph); if (!c) return;
          if (x.id && DB.all('messages').some(m => m.messageId === x.id)) return;
          DB.insert('messages', { clientId: c.id, caseId: '', template: 'incoming', text: x.text || '', status: 'Received', channel: 'backend', dir: 'in', messageId: x.id || '', at: x.at || new Date().toISOString(), by: c.name, readAt: '' }); n++;
        });
        UI.toast(n ? n + ' naye message aaye' : 'Koi naya message nahi'); this.drawList(host);
      } catch (e) { UI.toast('Sync nahi ho paya: ' + e.message, 'error'); }
    },
    drawList(host) {
      const el = host.querySelector('#wa-threads'), th = this.threads(), tl = iso => { const ds = iso.slice(0, 10), t = todayStr(); return ds === t ? new Date(iso).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : ds === addDays(t, -1) ? 'Yesterday' : fmtDate(ds); };
      el.innerHTML = th.length ? th.map(x => `<button class="wa-th ${x.c.id === this.sel ? 'on' : ''} ${x.un ? 'has-un' : ''}" data-id="${x.c.id}"><span class="wa-av">${esc(initials(x.c.name))}</span><span class="wa-tm"><b>${esc(x.c.name)}</b><small>${x.last ? (WA.isIn(x.last) ? '' : '<i data-lucide="check-check" class="tk"></i>') + esc(x.last.text.slice(0, 60)) : 'No messages yet – tap to start'}</small><span class="wa-tags">${x.hear ? '<em class="h">Hearing</em>' : ''}${x.fee ? '<em class="f">Fees</em>' : ''}</span></span><span class="wa-tt">${x.last ? esc(tl(x.last.at)) : ''}${x.un ? `<i class="wa-cnt">${x.un}</i>` : ''}</span></button>`).join('') : '<p class="muted" style="padding:20px">Koi chat nahi mili.</p>';
      el.querySelectorAll('.wa-th').forEach(b => b.onclick = () => { this.sel = b.dataset.id; this.drawChat(host); this.drawList(host); host.querySelector('.wa-app').classList.add('chat-open'); });
      UI.icons();
    },
    drawChat(host) {
      const pane = host.querySelector('#wa-chat');
      if (!this.sel) { const un = this.unread().length; pane.innerHTML = `<div class="wa-empty"><div class="wa-bigic"><i data-lucide="message-circle"></i></div><h3>WhatsApp Inbox</h3><p>${un ? `<b>${un} unread</b> client replies. ` : ''}Left se client chuniye – dono taraf ke messages dikhenge aur ek click me reply kar sakte hain.</p></div>`; UI.icons(); return; }
      const c = Q.client(this.sel); if (!c) return;
      this.unread(c.id).forEach(m => { m.readAt = new Date().toISOString(); }); DB._save('messages'); Notif.updateBadge();
      const msgs = DB.all('messages').filter(m => m.clientId === c.id).sort((a, b) => a.at.localeCompare(b.at));
      const cases = DB.all('cases').filter(x => x.clientId === c.id && !['Closed', 'Disposed'].includes(x.status)).sort((a, b) => (a.nextHearing || '9').localeCompare(b.nextHearing || '9'));
      const invs = DB.all('invoices').filter(i => i.clientId === c.id && Inv.outstanding(i) > 0), out = round2(invs.reduce((s, i) => s + Inv.outstanding(i), 0)), nh = cases[0];
      const dayL = ds => ds === todayStr() ? 'Today' : ds === addDays(todayStr(), -1) ? 'Yesterday' : fmtDate(ds);
      let last = ''; const bub = msgs.map(m => { const d = m.at.slice(0, 10); let h = ''; if (d !== last) { h = `<div class="wa-day"><span>${esc(dayL(d))}</span></div>`; last = d; } const inn = WA.isIn(m); return h + `<div class="wa-b ${inn ? 'in' : 'out'}"><div>${esc(m.text).replace(/\*([^*\n]+)\*/g, '<b>$1</b>').replace(/_([^_\n]+)_/g, '<i>$1</i>').replace(/\n/g, '<br>')}</div><small>${new Date(m.at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}${inn ? '' : ' · ' + esc(m.by || '') + (m.campaignId ? ' · campaign' : '') + ' <i data-lucide="check-check"></i>'}</small></div>`; }).join('');
      const chips = [];
      if (nh && nh.nextHearing) chips.push(['hearing_reminder', 'calendar-clock', 'Hearing reminder', { caseId: nh.id }], ['hearing_tomorrow', 'alarm-clock', 'Hearing tomorrow', { caseId: nh.id }], ['case_status_update', 'activity', 'Status update', { caseId: nh.id }]);
      if (invs[0]) chips.push(['payment_reminder', 'indian-rupee', 'Payment reminder', { invoiceId: invs[0].id }]);
      chips.push(['document_request', 'folder-input', 'Ask documents', { caseId: nh ? nh.id : '' }], ['thank_you', 'heart-handshake', 'Thank you', {}]);
      const tplOpts = Object.entries(T()).map(([k, t]) => `<option value="${k}">${esc(t.name)}</option>`).join('');
      pane.innerHTML = `<header class="wa-head"><button class="wa-back" id="wa-back" aria-label="Back"><i data-lucide="arrow-left"></i></button><span class="wa-av lg">${esc(initials(c.name))}</span><div class="wa-hm"><b>${esc(c.name)}</b><small>+${esc(WA.phone(c) || '—')}${nh && nh.nextHearing ? ' · Next hearing ' + esc(fmtDate(nh.nextHearing)) : ''}${out ? ' · O/S ' + fmtINR(out) : ''}</small></div>
          <button class="btn-icon" id="wa-in" title="Client ka reply log karein"><i data-lucide="reply"></i></button><a class="btn btn-sm btn-outline wa-prof" href="#/client/${c.id}">Profile</a></header>
        <div class="wa-msgs" id="wa-msgs">${bub || '<div class="wa-day"><span>No messages yet</span></div>'}</div>
        <div class="wa-chips">${chips.map((k, i) => `<button class="wa-chip" data-i="${i}"><i data-lucide="${k[1]}"></i>${esc(k[2])}</button>`).join('')}<select class="wa-tsel" id="wa-tsel"><option value="">+ Any template…</option>${tplOpts}</select></div>
        <form class="wa-comp" id="wa-comp"><textarea id="wa-txt" rows="1" placeholder="Message likhiye ya quick reply chuniye…"></textarea><button class="wa-send" type="submit" title="Open in WhatsApp"><i data-lucide="send"></i></button></form>`;
      UI.icons(); const box = pane.querySelector('#wa-msgs'); box.scrollTop = box.scrollHeight;
      const txt = pane.querySelector('#wa-txt'), grow = () => { txt.style.height = 'auto'; txt.style.height = Math.min(txt.scrollHeight, 130) + 'px'; };
      txt.oninput = grow; let cur = { template: 'custom', clientId: c.id };
      const use = (key, extra) => { cur = Object.assign({ clientId: c.id, template: key, caseId: nh ? nh.id : '', invoiceId: invs[0] ? invs[0].id : '' }, extra); txt.value = WA.render(key, cur); grow(); txt.focus(); };
      pane.querySelector('#wa-back').onclick = () => host.querySelector('.wa-app').classList.remove('chat-open');
      pane.querySelectorAll('.wa-chip').forEach(b => b.onclick = () => { const k = chips[+b.dataset.i]; use(k[0], k[3]); });
      pane.querySelector('#wa-tsel').onchange = e => { if (e.target.value) use(e.target.value, {}); e.target.value = ''; };
      pane.querySelector('#wa-in').onclick = async () => {
        if (!guard('whatsapp', 'create')) return; const t = await UI.askText('Client ka reply – ' + esc(c.name), 'WhatsApp par aaya message yahan paste karein', { ok: 'Save reply' }); if (!t) return;
        DB.insert('messages', { clientId: c.id, caseId: nh ? nh.id : '', template: 'incoming', text: t, status: 'Received', channel: 'manual', dir: 'in', at: new Date().toISOString(), by: c.name, readAt: new Date().toISOString() });
        Log('Record Created', 'whatsapp', c.id, 'Incoming reply logged'); this.drawChat(host); this.drawList(host);
      };
      pane.querySelector('#wa-comp').onsubmit = e => {
        e.preventDefault(); if (!guard('whatsapp', 'create')) return; const t = txt.value.trim(); if (!t) return UI.toast('Pehle message likhiye.', 'warning');
        if (WA.sendNow(cur, t)) { UI.toast('WhatsApp khul gaya – wahan send dabaiye.'); this.drawList(host); this.drawChat(host); }
      };
    }
  };

  /* ================= TEMPLATES ================= */
  const Tpl = {
    sample() { const cs = DB.all('cases').find(c => c.nextHearing) || DB.all('cases')[0] || {}, inv = DB.all('invoices').find(i => Inv.outstanding(i) > 0) || {}; return { clientId: cs.clientId || (DB.all('clients')[0] || {}).id, caseId: cs.id, invoiceId: inv.id }; },
    hl: s => esc(s).replace(/\{(\w+)\}/g, '<mark>{$1}</mark>').replace(/\n/g, '<br>'),
    phone(t, real) {
      const v = real ? WA.vars(this.sample()) : null, sub = s => real ? esc(String(s || '').replace(/\{(\w+)\}/g, (m, k) => v[k] || m)).replace(/\n/g, '<br>') : this.hl(s || '');
      return `<div class="wa-phone"><div class="wa-ph-top"><span class="wa-av">AA</span><b>${esc(S().firm.name)}</b></div><div class="wa-ph-body"><div class="wa-pb">${t.header ? `<div class="wa-pbh">${sub(t.header)}</div>` : ''}<div>${sub(t.text) || '<i class="muted">Body text…</i>'}</div>${t.footer ? `<div class="wa-pbf">${sub(t.footer)}</div>` : ''}<small>${new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}</small></div>${(t.buttons || []).filter(b => b.label).map(b => `<div class="wa-pbb"><i data-lucide="${b.type === 'Visit website' ? 'external-link' : b.type === 'Call' ? 'phone' : 'reply'}"></i>${esc(b.label)}</div>`).join('')}</div></div>`;
    },
    list(b) {
      tplMeta(); const t = T(), ed = can('whatsapp', 'edit');
      b.innerHTML = `<div class="tp-bar"><div class="callout info small" style="margin:0;flex:1">Template = message ka dhaancha. <code>{client}</code>, <code>{caseNo}</code>, <code>{date}</code> jaise variables har client ke liye apne aap bhar jaate hain. Business-initiated messages ke liye Meta par template <b>approved</b> hona chahiye.</div>${ed ? UI.btn('Create template', 'file-plus-2', 'id="tp-new"', 'btn-gold') : ''}</div>
        <div class="tp-grid">${Object.entries(t).map(([k, x]) => `<div class="tp-card"><div class="tp-h"><div><b>${esc(x.name)}</b><div class="tp-badges"><span class="tag">${esc(x.category)}</span><span class="tag">${esc(x.lang)}</span>${UI.badge(x.status)}${x.custom ? '<span class="tag">Custom</span>' : ''}</div></div>
          <div class="tp-acts">${UI.iconBtn('send', 'Use in compose', `data-use="${k}"`)}${ed ? UI.iconBtn('pencil', 'Edit', `data-ed="${k}"`) + UI.iconBtn('copy', 'Duplicate', `data-dup="${k}"`) + (x.custom ? UI.iconBtn('trash-2', 'Delete', `data-del="${k}"`, 'danger') : '') : ''}</div></div>
          <div class="tp-prev">${this.phone(x, false)}</div></div>`).join('')}</div>`;
      UI.icons();
      const nb = b.querySelector('#tp-new'); if (nb) nb.onclick = () => this.builder();
      b.querySelectorAll('[data-ed]').forEach(x => x.onclick = () => this.builder(x.dataset.ed));
      b.querySelectorAll('[data-dup]').forEach(x => x.onclick = () => this.builder(null, Object.assign(clone(t[x.dataset.dup]), { name: t[x.dataset.dup].name + ' (copy)', status: 'Draft' })));
      b.querySelectorAll('[data-use]').forEach(x => x.onclick = () => WA.compose({ template: x.dataset.use }));
      b.querySelectorAll('[data-del]').forEach(x => x.onclick = async () => {
        const k = x.dataset.del; if (DB.all('campaigns').some(c => c.template === k && c.status !== 'Completed')) return UI.toast('Ye template ek active campaign me use ho raha hai.', 'warning');
        if (!await UI.confirm(`Delete template <b>${esc(t[k].name)}</b>?`, { danger: true, ok: 'Delete' })) return; delete t[k]; saveSettings(); Log('Record Deleted', 'whatsapp', k, 'Template deleted'); UI.toast('Template deleted'); Router.resolve();
      });
    },
    builder(key, copy) {
      if (!guard('whatsapp', key ? 'edit' : 'create')) return;
      const t = key ? clone(T()[key]) : Object.assign({ name: '', category: 'Utility', lang: 'English', status: 'Draft', header: '', text: '', footer: '{firm}', buttons: [] }, copy ? clone(copy) : {});
      t.buttons = (t.buttons || []).slice(0, 3); while (t.buttons.length < 3) t.buttons.push({ type: 'Quick reply', label: '', value: '' });
      const sel = (id, opts, v) => `<select class="input" id="${id}">${opts.map(o => `<option ${o === v ? 'selected' : ''}>${o}</option>`).join('')}</select>`;
      const m = UI.modal({
        title: key ? 'Edit template – ' + esc(t.name) : 'Create WhatsApp template', size: 'xl',
        body: `<div class="tb-wrap"><div class="tb-form">
          <div class="form-grid"><div class="field full"><label>Template name <span class="req">*</span></label><input class="input" id="tb-name" maxlength="60" value="${esc(t.name)}" placeholder="e.g. Hearing reminder – Hindi"></div>
          <div class="field"><label>Category</label>${sel('tb-cat', ['Utility', 'Marketing', 'Authentication'], t.category)}<small class="hint">Reminder / updates = Utility</small></div>
          <div class="field"><label>Language</label>${sel('tb-lang', ['English', 'Hindi', 'Hinglish', 'Marathi', 'Gujarati'], t.lang)}</div>
          <div class="field"><label>Approval status (Meta)</label>${sel('tb-st', ['Draft', 'Submitted', 'Approved', 'Rejected'], t.status)}</div>
          <div class="field"><label>Header <small class="muted">(optional, bold)</small></label><input class="input" id="tb-head" maxlength="60" value="${esc(t.header || '')}" placeholder="e.g. Hearing Reminder"></div>
          <div class="field full"><label>Body <span class="req">*</span> <small class="muted" id="tb-cnt"></small></label><textarea class="input" id="tb-body" rows="6" maxlength="1024" placeholder="Dear {client}, …">${esc(t.text || '')}</textarea>
            <div class="tb-vars"><span class="muted small">Variable daalein:</span>${VARS.map(v => `<button type="button" data-v="${v}">{${v}}</button>`).join('')}</div></div>
          <div class="field full"><label>Footer <small class="muted">(optional)</small></label><input class="input" id="tb-foot" maxlength="60" value="${esc(t.footer || '')}"></div>
          <div class="field full"><label>Buttons <small class="muted">(max 3 – Meta API par dikhte hain; wa.me link me nahi)</small></label>${t.buttons.map((b, i) => `<div class="tb-btn">${sel('tb-bt' + i, ['Quick reply', 'Visit website', 'Call'], b.type)}<input class="input" id="tb-bl${i}" maxlength="25" placeholder="Button text" value="${esc(b.label || '')}"><input class="input" id="tb-bv${i}" placeholder="URL / phone (if needed)" value="${esc(b.value || '')}"></div>`).join('')}</div></div>
          <small class="field-error" id="tb-err"></small></div>
          <div class="tb-side"><div class="tb-tog"><button type="button" class="on" data-pv="raw">Variables</button><button type="button" data-pv="real">Sample data</button></div><div id="tb-prev"></div></div></div>`,
        footer: `<button class="btn btn-outline" data-close>Cancel</button><button class="btn btn-primary" id="tb-save"><i data-lucide="check"></i> Save template</button>`
      });
      const $ = s => m.el.querySelector(s); let real = false;
      const read = () => ({ name: $('#tb-name').value.trim(), category: $('#tb-cat').value, lang: $('#tb-lang').value, status: $('#tb-st').value, header: $('#tb-head').value.trim(), text: $('#tb-body').value.trim(), footer: $('#tb-foot').value.trim(), buttons: [0, 1, 2].map(i => ({ type: $('#tb-bt' + i).value, label: $('#tb-bl' + i).value.trim(), value: $('#tb-bv' + i).value.trim() })).filter(b => b.label) });
      const prev = () => { const x = read(); $('#tb-prev').innerHTML = this.phone(x, real); $('#tb-cnt').textContent = `${x.text.length}/1024`; UI.icons(); };
      m.el.querySelector('.tb-form').addEventListener('input', prev); m.el.querySelector('.tb-form').addEventListener('change', prev);
      m.el.querySelectorAll('[data-pv]').forEach(b => b.onclick = () => { real = b.dataset.pv === 'real'; m.el.querySelectorAll('[data-pv]').forEach(y => y.classList.toggle('on', y === b)); prev(); });
      m.el.querySelectorAll('[data-v]').forEach(b => b.onclick = () => { const ta = $('#tb-body'), s = ta.selectionStart ?? ta.value.length, ins = '{' + b.dataset.v + '}'; ta.value = ta.value.slice(0, s) + ins + ta.value.slice(ta.selectionEnd ?? s); ta.focus(); ta.selectionStart = ta.selectionEnd = s + ins.length; prev(); });
      $('#tb-save').onclick = () => {
        const x = read(), err = $('#tb-err');
        if (!x.name) return (err.textContent = 'Template name zaroori hai.');
        if (!x.text) return (err.textContent = 'Body text zaroori hai.');
        const bad = (x.text + x.header + x.footer).match(/\{(\w+)\}/g)?.filter(v => !VARS.includes(v.slice(1, -1)) && !['qtSubject', 'qtValid'].includes(v.slice(1, -1)));
        if (bad && bad.length) return (err.textContent = 'Ye variable pehchana nahi gaya: ' + bad.join(', '));
        const all = T(); let k = key;
        if (!k) { const base = 'c_' + x.name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 30); k = base; let i = 2; while (all[k]) k = base + '_' + i++; }
        all[k] = Object.assign(all[k] || { custom: true }, x); saveSettings(); Log(key ? 'Record Updated' : 'Record Created', 'whatsapp', k, 'Template ' + x.name);
        m.close(); UI.toast('Template saved'); Router.resolve();
      };
      prev();
    }
  };

  /* ================= CAMPAIGNS ================= */
  const AUD = { all: 'All active clients', advocate: 'Clients of an advocate', category: 'Clients with a case category', court: 'Clients with a case in a court', hearing: 'Hearing in next N days', outstanding: 'Clients with fees outstanding', custom: 'Hand-picked clients' };
  const Camp = {
    audLabel(a) { a = a || {}; return AUD[a.type] + (a.type === 'advocate' ? ': ' + a.advocate : a.type === 'category' ? ': ' + a.category : a.type === 'court' ? ': ' + a.court : a.type === 'hearing' ? ': ' + (a.days || 7) + ' din' : a.type === 'custom' ? ` (${(a.clientIds || []).length})` : ''); },
    recipients(a, tpl) {
      const t = todayStr(), live = c => !['Closed', 'Disposed'].includes(c.status), active = DB.all('clients').filter(c => c.status !== 'Inactive'), out = [];
      const add = (clientId, ctx) => { if (out.some(r => r.clientId === clientId && r.caseId === (ctx.caseId || ''))) return; const c = Q.client(clientId); if (!c) return; const o = Object.assign({ clientId, caseId: '', invoiceId: '' }, ctx); out.push({ clientId, caseId: o.caseId, invoiceId: o.invoiceId, text: WA.render(tpl, Object.assign({ template: tpl }, o)), status: WA.phone(c) ? 'Pending' : 'Skipped', note: WA.phone(c) ? '' : 'No mobile number', at: '' }); };
      const firstCase = cid => DB.all('cases').filter(c => c.clientId === cid && live(c)).sort((x, y) => (x.nextHearing || '9').localeCompare(y.nextHearing || '9'))[0];
      const firstInv = cid => DB.all('invoices').find(i => i.clientId === cid && Inv.outstanding(i) > 0);
      const byCase = f => DB.all('cases').filter(c => live(c) && f(c)).forEach(c => add(c.clientId, { caseId: c.id, invoiceId: (firstInv(c.clientId) || {}).id || '' }));
      switch (a.type) {
        case 'advocate': active.filter(c => c.advocate === a.advocate || DB.all('cases').some(x => x.clientId === c.id && x.advocate === a.advocate)).forEach(c => add(c.id, { caseId: (firstCase(c.id) || {}).id || '' })); break;
        case 'category': byCase(c => c.category === a.category); break;
        case 'court': byCase(c => c.court === a.court); break;
        case 'hearing': byCase(c => c.nextHearing && c.nextHearing >= t && diffDays(c.nextHearing, t) <= (+a.days || 7)); break;
        case 'outstanding': DB.all('invoices').filter(i => !['Draft', 'Cancelled'].includes(i.status) && Inv.outstanding(i) > 0).forEach(i => { if (!out.some(r => r.clientId === i.clientId)) add(i.clientId, { invoiceId: i.id, caseId: i.caseId || '' }); }); break;
        case 'custom': (a.clientIds || []).forEach(id => add(id, { caseId: (firstCase(id) || {}).id || '', invoiceId: (firstInv(id) || {}).id || '' })); break;
        default: active.forEach(c => add(c.id, { caseId: (firstCase(c.id) || {}).id || '', invoiceId: (firstInv(c.id) || {}).id || '' }));
      }
      return out;
    },
    stats(c) { const r = c.recipients || [], n = s => r.filter(x => x.status === s).length; return { total: r.length, sent: n('Sent'), pend: n('Pending'), fail: n('Failed'), skip: n('Skipped') }; },
    eff(c) { const s = this.stats(c); if (s.total && !s.pend) return 'Completed'; if (s.sent || s.fail) return 'Running'; if (c.scheduleAt) return 'Scheduled'; return 'Draft'; },
    due() { const now = new Date().toISOString().slice(0, 16); return DB.all('campaigns').filter(c => this.eff(c) === 'Scheduled' && c.scheduleAt && c.scheduleAt <= now); },
    list(b) {
      const all = DB.all('campaigns').slice().sort((x, y) => y.created_at.localeCompare(x.created_at)), cr = can('whatsapp', 'create');
      const tot = all.reduce((s, c) => { const x = this.stats(c); s.sent += x.sent; s.pend += x.pend; return s; }, { sent: 0, pend: 0 }), due = this.due();
      b.innerHTML = `<div class="tp-bar"><div class="cp-kpis"><div><b>${all.length}</b><span>Campaigns</span></div><div><b>${tot.sent}</b><span>Messages sent</span></div><div><b>${tot.pend}</b><span>Pending</span></div><div class="${due.length ? 'hot' : ''}"><b>${due.length}</b><span>Due now</span></div></div></div>
        ${due.length ? `<div class="callout warn"><b>${due.length} scheduled campaign ka samay ho gaya hai.</b> "Run" dabakar bhejna shuru karein.</div>` : ''}
        ${all.length ? `<div class="cp-grid">${all.map(c => { const s = this.stats(c), st = this.eff(c), pct = s.total ? Math.round((s.sent + s.skip + s.fail) * 100 / s.total) : 0, tn = (T()[c.template] || {}).name || c.template; return `<div class="cp-card st-${st.toLowerCase()}"><div class="cp-h"><div><b>${esc(c.name)}</b><small>${esc(tn)} · ${esc(this.audLabel(c.audience))}</small></div>${UI.badge(st)}</div>
            <div class="cp-prog"><span style="width:${pct}%"></span></div>
            <div class="cp-nums"><span><b>${s.total}</b> recipients</span><span class="ok"><b>${s.sent}</b> sent</span><span><b>${s.pend}</b> pending</span>${s.skip ? `<span class="muted"><b>${s.skip}</b> skipped</span>` : ''}${s.fail ? `<span class="bad"><b>${s.fail}</b> failed</span>` : ''}</div>
            <div class="cp-meta">${c.scheduleAt ? `<span><i data-lucide="calendar-clock"></i>${fmtDate(c.scheduleAt.slice(0, 10))} ${esc(c.scheduleAt.slice(11, 16))}</span>` : ''}<span><i data-lucide="user"></i>${esc(c.created_by)}</span></div>
            <div class="cp-acts">${cr && s.pend ? UI.btn('Run', 'rocket', `data-run="${c.id}"`, 'btn-gold btn-sm') : UI.btn('Report', 'eye', `data-run="${c.id}"`, 'btn-sm')}${cr && !s.sent ? UI.iconBtn('pencil', 'Edit', `data-ce="${c.id}"`) : ''}${cr ? UI.iconBtn('copy', 'Duplicate', `data-cd="${c.id}"`) : ''}${UI.iconBtn('download', 'CSV report', `data-cc="${c.id}"`)}${can('whatsapp', 'delete') ? UI.iconBtn('trash-2', 'Delete', `data-cx="${c.id}"`, 'danger') : ''}</div></div>`; }).join('')}</div>` : UI.emptyState('megaphone', 'Abhi koi campaign nahi', 'Ek saath bahut saare clients ko personalised message – jaise hafte ki hearing reminders ya fees follow-up.', cr ? UI.btn('Create first campaign', 'plus', 'data-cp1', 'btn-gold') : '')}`;
      UI.icons();
      const nb = b.querySelector('#cp-new, [data-cp1]'); if (nb) nb.onclick = () => this.builder();
      const one = b.querySelector('[data-cp1]'); if (one) one.onclick = () => this.builder();
      b.querySelectorAll('[data-run]').forEach(x => x.onclick = () => this.runner(x.dataset.run));
      b.querySelectorAll('[data-ce]').forEach(x => x.onclick = () => this.builder(x.dataset.ce));
      b.querySelectorAll('[data-cd]').forEach(x => x.onclick = () => { const c = DB.find('campaigns', x.dataset.cd); this.builder(null, { name: c.name + ' (copy)', template: c.template, audience: clone(c.audience), note: c.note }); });
      b.querySelectorAll('[data-cc]').forEach(x => x.onclick = () => { const c = DB.find('campaigns', x.dataset.cc); UI.csv('campaign-' + c.id, ['Client', 'Mobile', 'Case', 'Status', 'Sent at', 'Message'], c.recipients.map(r => [Q.clientName(r.clientId), WA.phone(Q.client(r.clientId)), Q.caseNo(r.caseId), r.status, r.at, r.text])); });
      b.querySelectorAll('[data-cx]').forEach(x => x.onclick = async () => { const c = DB.find('campaigns', x.dataset.cx); if (!await UI.confirm(`Delete campaign <b>${esc(c.name)}</b>? (Bheje gaye messages log me rahenge)`, { danger: true, ok: 'Delete' })) return; DB.remove('campaigns', c.id); Log('Record Deleted', 'whatsapp', c.id, 'Campaign ' + c.name); UI.toast('Campaign deleted'); Router.resolve(); });
    },
    builder(id, preset) {
      if (!guard('whatsapp', id ? 'edit' : 'create')) return; tplMeta();
      const ex = id ? DB.find('campaigns', id) : null, d = ex ? clone(ex) : Object.assign({ name: '', template: 'hearing_reminder', audience: { type: 'hearing', days: 7 }, scheduleAt: '', note: '' }, preset || {});
      const a = d.audience || { type: 'all' }, tpls = T(), clients = DB.all('clients').filter(c => c.status !== 'Inactive');
      const opt = (arr, v) => arr.map(x => `<option ${x === v ? 'selected' : ''}>${esc(x)}</option>`).join('');
      const m = UI.modal({
        title: ex ? 'Edit campaign' : 'New WhatsApp campaign', size: 'xl',
        body: `<div class="tb-wrap"><div class="tb-form"><div class="form-grid">
          <div class="field full"><label>Campaign name <span class="req">*</span></label><input class="input" id="cp-name" value="${esc(d.name)}" placeholder="e.g. Is hafte ki hearing reminders"></div>
          <div class="field"><label>Template <span class="req">*</span></label><select class="input" id="cp-tpl">${Object.entries(tpls).map(([k, t]) => `<option value="${k}" ${k === d.template ? 'selected' : ''}>${esc(t.name)}${t.status !== 'Approved' ? ' (' + esc(t.status) + ')' : ''}</option>`).join('')}</select></div>
          <div class="field"><label>Schedule (optional)</label><input class="input" type="datetime-local" id="cp-at" value="${esc(d.scheduleAt || '')}"><small class="hint">Khali chhodein = abhi bhejna</small></div>
          <div class="field full"><label>Audience – kise bhejna hai</label><div class="cp-aud">${Object.entries(AUD).map(([k, l]) => `<label class="${a.type === k ? 'on' : ''}"><input type="radio" name="cp-a" value="${k}" ${a.type === k ? 'checked' : ''}>${esc(l)}</label>`).join('')}</div></div>
          <div class="field full cp-sub" data-s="advocate"><label>Advocate</label><select class="input" id="cp-adv">${opt(M.names('advocates'), a.advocate)}</select></div>
          <div class="field full cp-sub" data-s="category"><label>Case category</label><select class="input" id="cp-cat">${opt(M.names('categories'), a.category)}</select></div>
          <div class="field full cp-sub" data-s="court"><label>Court</label><select class="input" id="cp-court">${opt(M.names('courts'), a.court)}</select></div>
          <div class="field full cp-sub" data-s="hearing"><label>Hearing within (days)</label><input class="input" type="number" min="0" max="90" id="cp-days" value="${a.days || 7}"></div>
          <div class="field full cp-sub" data-s="custom"><label>Clients chuniye</label><input class="input" id="cp-cq" placeholder="Search…"><div class="multi cp-cl">${clients.map(c => `<label><input type="checkbox" value="${c.id}" ${(a.clientIds || []).includes(c.id) ? 'checked' : ''}> ${esc(c.name)}</label>`).join('')}</div></div>
          <div class="field full"><label>Internal note</label><input class="input" id="cp-note" value="${esc(d.note || '')}"></div></div><small class="field-error" id="cp-err"></small></div>
          <div class="tb-side"><div class="cp-count" id="cp-count"></div><div id="cp-prev"></div><div class="cp-rlist" id="cp-rl"></div></div></div>`,
        footer: `<button class="btn btn-outline" data-close>Cancel</button><button class="btn btn-outline" id="cp-draft"><i data-lucide="save"></i> Save</button><button class="btn btn-gold" id="cp-go"><i data-lucide="rocket"></i> Save & run now</button>`
      });
      const $ = s => m.el.querySelector(s);
      const aud = () => { const type = (m.el.querySelector('[name=cp-a]:checked') || {}).value || 'all'; return { type, advocate: $('#cp-adv').value, category: $('#cp-cat').value, court: $('#cp-court').value, days: +$('#cp-days').value || 7, clientIds: [...m.el.querySelectorAll('.cp-cl input:checked')].map(i => i.value) }; };
      let recs = [];
      const upd = () => {
        const A = aud(), tk = $('#cp-tpl').value; m.el.querySelectorAll('.cp-sub').forEach(x => x.style.display = x.dataset.s === A.type ? '' : 'none'); m.el.querySelectorAll('.cp-aud label').forEach(l => l.classList.toggle('on', l.querySelector('input').checked));
        recs = this.recipients(A, tk); const ok = recs.filter(r => r.status === 'Pending').length;
        $('#cp-count').innerHTML = `<b>${recs.length}</b> recipients<span>${ok} ke paas WhatsApp number${recs.length - ok ? ` · ${recs.length - ok} skip honge` : ''}</span>`;
        $('#cp-prev').innerHTML = recs[0] ? `<small class="muted">Preview – ${esc(Q.clientName(recs[0].clientId))}</small>` + Tpl.phone({ text: recs[0].text }, true) : '<p class="muted">Is audience me koi client nahi.</p>';
        $('#cp-rl').innerHTML = recs.slice(0, 40).map(r => `<span class="${r.status === 'Skipped' ? 'sk' : ''}">${esc(Q.clientName(r.clientId))}${r.caseId ? ' · ' + esc(Q.caseNo(r.caseId)) : ''}</span>`).join('') + (recs.length > 40 ? `<span>+${recs.length - 40} more</span>` : '');
        UI.icons();
      };
      m.el.querySelector('.tb-form').addEventListener('change', upd); $('#cp-days').addEventListener('input', upd);
      $('#cp-cq').oninput = e => { const q = e.target.value.toLowerCase(); m.el.querySelectorAll('.cp-cl label').forEach(l => l.style.display = l.textContent.toLowerCase().includes(q) ? '' : 'none'); };
      const save = run => {
        const name = $('#cp-name').value.trim(); if (!name) return ($('#cp-err').textContent = 'Campaign name zaroori hai.');
        if (!recs.length) return ($('#cp-err').textContent = 'Is audience me koi recipient nahi hai.');
        const rec = { name, template: $('#cp-tpl').value, audience: aud(), scheduleAt: run ? '' : $('#cp-at').value, note: $('#cp-note').value.trim(), recipients: recs };
        rec.status = rec.scheduleAt ? 'Scheduled' : 'Draft';
        let c; if (ex) { c = DB.update('campaigns', id, rec); Log('Record Updated', 'whatsapp', id, 'Campaign ' + name); } else { c = DB.insert('campaigns', rec); Log('Record Created', 'whatsapp', c.id, 'Campaign ' + name + ' – ' + recs.length + ' recipients'); }
        m.close(); UI.toast('Campaign saved'); if (run) this.runner(c.id); else Router.resolve();
      };
      $('#cp-draft').onclick = () => save(false); $('#cp-go').onclick = () => save(true);
      upd();
    },
    mark(c, i, status, extra) {
      const r = c.recipients[i]; r.status = status; r.at = new Date().toISOString(); Object.assign(r, extra || {});
      if (status === 'Sent') WA.log({ clientId: r.clientId, caseId: r.caseId, template: c.template }, r.text, extra && extra.messageId ? 'Sent to backend' : 'Prepared (manual WhatsApp)', { campaignId: c.id, channel: extra && extra.messageId !== undefined ? 'backend' : 'wa.me', messageId: (extra || {}).messageId || '' });
      DB.update('campaigns', c.id, { recipients: c.recipients, status: this.eff(c) });
    },
    runner(id) {
      const c = DB.find('campaigns', id); if (!c) return; const url = S().waBackendUrl, cr = can('whatsapp', 'create');
      const m = UI.modal({ title: 'Campaign – ' + esc(c.name), size: 'lg', body: '<div id="rn"></div>', footer: '<button class="btn btn-outline" data-close>Close</button>', onClose: () => Router.resolve() });
      const host = m.el.querySelector('#rn');
      const draw = () => {
        const s = this.stats(c), pct = s.total ? Math.round((s.total - s.pend) * 100 / s.total) : 0, nx = c.recipients.findIndex(r => r.status === 'Pending');
        host.innerHTML = `<div class="rn-top"><div class="rn-ring" style="--p:${pct}"><b>${pct}%</b></div><div><b>${s.sent} sent · ${s.pend} pending${s.skip ? ' · ' + s.skip + ' skipped' : ''}${s.fail ? ' · ' + s.fail + ' failed' : ''}</b><small class="muted">Har "Send" WhatsApp me ek chat kholta hai – wahan send dabaiye, phir yahan wapas aakar agla bhejein.</small></div>
          <div class="rn-btns">${cr && nx > -1 ? `<button class="btn btn-wa" id="rn-next"><i data-lucide="send"></i> Send next (${esc(Q.clientName(c.recipients[nx].clientId))})</button>` : ''}${cr && url && s.pend ? '<button class="btn btn-gold" id="rn-api"><i data-lucide="zap"></i> Send all via backend</button>' : ''}</div></div>
          <div class="rn-list">${c.recipients.map((r, i) => `<div class="rn-row s-${r.status.toLowerCase()}"><span class="wa-av">${esc(initials(Q.clientName(r.clientId)))}</span><div class="rn-m"><b>${esc(Q.clientName(r.clientId))}</b><small>${esc(WA.phone(Q.client(r.clientId)) ? '+' + WA.phone(Q.client(r.clientId)) : 'No number')}${r.caseId ? ' · ' + esc(Q.caseNo(r.caseId)) : ''}</small><p>${esc(r.text.slice(0, 140))}${r.text.length > 140 ? '…' : ''}</p></div><div class="rn-s">${UI.badge(r.status)}${r.at ? `<small>${fmtDateTime(r.at)}</small>` : ''}${cr && r.status === 'Pending' ? `<button class="btn btn-sm btn-wa" data-s="${i}"><i data-lucide="send"></i> Send</button><button class="btn btn-sm btn-outline" data-k="${i}">Skip</button>` : ''}${cr && ['Failed', 'Skipped'].includes(r.status) && WA.phone(Q.client(r.clientId)) ? `<button class="btn btn-sm btn-outline" data-r="${i}">Retry</button>` : ''}</div></div>`).join('')}</div>`;
        UI.icons();
        const send = i => { const r = c.recipients[i], ph = WA.phone(Q.client(r.clientId)); if (!ph) return; window.open('https://wa.me/' + ph + '?text=' + encodeURIComponent(r.text), '_blank', 'noopener'); this.mark(c, i, 'Sent'); draw(); };
        const nb = host.querySelector('#rn-next'); if (nb) nb.onclick = () => send(nx);
        host.querySelectorAll('[data-s]').forEach(b => b.onclick = () => send(+b.dataset.s));
        host.querySelectorAll('[data-k]').forEach(b => b.onclick = () => { this.mark(c, +b.dataset.k, 'Skipped', { note: 'Skipped by ' + Auth.user.name }); draw(); });
        host.querySelectorAll('[data-r]').forEach(b => b.onclick = () => { c.recipients[+b.dataset.r].status = 'Pending'; DB.update('campaigns', c.id, { recipients: c.recipients, status: this.eff(c) }); draw(); });
        const ab = host.querySelector('#rn-api'); if (ab) ab.onclick = async () => {
          ab.disabled = true; const base = url.replace(/\/$/, '');
          for (let i = 0; i < c.recipients.length; i++) {
            const r = c.recipients[i]; if (r.status !== 'Pending') continue;
            try { const res = await fetch(base + '/send', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ to: WA.phone(Q.client(r.clientId)), template: c.template, text: r.text, clientId: r.clientId, caseId: r.caseId, invoiceId: r.invoiceId, campaignId: c.id }) }); const j = await res.json().catch(() => ({})); if (!res.ok) throw new Error(j.error || 'HTTP ' + res.status); this.mark(c, i, 'Sent', { messageId: j.messageId || '' }); }
            catch (e) { this.mark(c, i, 'Failed', { note: e.message }); }
            draw();
          }
          UI.toast('Backend run complete');
        };
      };
      draw();
    }
  };
  globalThis.WACamp = Camp;

  /* ================= notifications ================= */
  const baseCompute = Notif.compute.bind(Notif);
  Notif.compute = function () {
    const out = baseCompute(); if (!Auth.user || Auth.user.role === 'Client') return out; const t = todayStr();
    if (can('whatsapp', 'view')) {
      const un = Inbox.unread(); if (un.length) out.unshift({ key: 'wain-' + un.map(m => m.id).join('.'), ic: 'message-circle', col: 'green', title: `${un.length} WhatsApp reply unread`, text: un.slice(0, 3).map(m => Q.clientName(m.clientId)).join(', '), link: '#/whatsapp', date: t, pr: 1 });
      Camp.due().forEach(c => out.unshift({ key: 'cpd-' + c.id, ic: 'megaphone', col: 'orange', title: 'Campaign bhejne ka samay', text: `${c.name} · ${Camp.stats(c).pend} pending`, link: '#/whatsapp', date: t, pr: 1 }));
    }
    if (can('knowledge', 'view') && typeof KB !== 'undefined') KB.unread().filter(k => k.impact === 'High').forEach(k => out.push({ key: 'kb-' + k.id, ic: 'library', col: 'blue', title: 'New legal update (high impact)', text: k.title, link: '#/knowledge', date: k.publishedDate, pr: 3 }));
    return out;
  };

  /* ================= page ================= */
  Router.register('whatsapp', host => {
    tplMeta(); const un = Inbox.unread().length, due = Camp.due().length;
    host.innerHTML = UI.pageHead('WhatsApp', 'Inbox, templates aur campaigns – client communication ek jagah', can('whatsapp', 'create') ? UI.btn('New campaign', 'megaphone', 'id="wa-cp"') + UI.btn('Compose', 'plus', 'id="wa-new"', 'btn-gold') : '') + '<div id="wa-tabs"></div>';
    const n = host.querySelector('#wa-new'); if (n) n.onclick = () => WA.compose();
    const cpb = host.querySelector('#wa-cp'); if (cpb) cpb.onclick = () => Camp.builder();
    const fresh = b => { const d = document.createElement('div'); b.appendChild(d); return d; };
    UI.tabs(host.querySelector('#wa-tabs'), [
      { id: 'inbox', label: 'Inbox', icon: 'inbox', badge: un || undefined, render: b => Inbox.build(fresh(b)) },
      { id: 'camp', label: 'Campaigns', icon: 'megaphone', badge: due || undefined, render: b => Camp.list(fresh(b)) },
      { id: 'tpl', label: 'Templates', icon: 'layout-template', render: b => Tpl.list(fresh(b)) },
      { id: 'bulk', label: 'Aaj ke Reminders', icon: 'bell-ring', render: b => { WAPro.Bulk.build(fresh(b)); UI.icons(); } },
      {
        id: 'dir', label: 'Directory', icon: 'contact', render: b => {
          b = fresh(b); b.innerHTML = '<div class="card flush"><div id="wd"></div></div>';
          UI.table(b.querySelector('#wd'), {
            module: 'whatsapp', csvName: 'client-contacts', title: 'Client contact directory', rows: () => DB.all('clients').filter(c => c.status === 'Active'), filters: [{ k: 'advocate', l: 'Advocates' }],
            cols: [{ k: 'name', l: 'Client', fmt: r => `<a href="#/client/${r.id}"><b>${esc(r.name)}</b></a><div class="idc">${r.id}</div>` }, { k: 'mobile', l: 'WhatsApp number', fmt: r => esc(WA.phone(r) ? '+' + WA.phone(r) : '—'), csv: r => WA.phone(r) }, { k: 'city', l: 'City' }, { k: 'advocate', l: 'Advocate' }],
            actions: r => can('whatsapp', 'create') ? UI.iconBtn('message-circle', 'Send message', `data-act="msg" data-id="${r.id}"`) : '', onAction: (a, id) => WA.compose({ clientId: id })
          });
        }
      },
      { id: 'log', label: 'Message Log', icon: 'history', render: b => WA.historyList(fresh(b)) },
      {
        id: 'setup', label: 'Setup', icon: 'plug', render: b => {
          b = fresh(b); const url = S().waBackendUrl;
          b.innerHTML = `<div class="callout ${url ? 'info' : 'warn'}"><b>${url ? 'Backend URL set hai.' : 'Not connected.'}</b> ${url ? 'Campaigns me "Send all via backend" aur Inbox me "Sync" kaam karega.' : 'Bina backend ke har message wa.me link se khulta hai aur staff send dabata hai. Meta credentials is app me kabhi store nahi hote.'}</div>
            <div class="grid g2"><div class="card"><div class="card-h"><h3>Backend endpoint</h3></div><div class="card-b" id="wa-form"></div></div>
            <div class="card"><div class="card-h"><h3>Backend API (WhatsApp Cloud API ke saath)</h3></div><div class="card-b small"><ol><li>Meta WhatsApp Business app banayein aur templates approve karwayein.</li><li>Backend (e.g. Supabase Edge Function) deploy karein jo access token rakhe.</li><li><code>POST /send</code> → body <code>{to, template, text, clientId, caseId, invoiceId, campaignId}</code> → <code>{status, messageId}</code></li><li><code>GET /status/:id</code> → delivery status (optional)</li><li><code>GET /inbox?since=ISO</code> → <code>[{id, from, text, at}]</code> – Meta webhook se aaye client replies (Inbox "Sync" button).</li></ol></div></div></div>`;
          inlineForm(b.querySelector('#wa-form'), [{ name: 'url', label: 'Secure backend base URL', placeholder: 'https://your-backend.example.com', full: true, hint: 'HTTPS hona chahiye aur CORS allow karna chahiye.', validate: v => !v || /^https:\/\//.test(v) ? '' : 'Use an https:// URL' }], { url }, v => { if (!can('whatsapp', 'edit')) return UI.toast('You do not have permission.', 'error'); S().waBackendUrl = v.url; saveSettings(); Log('Record Updated', 'whatsapp', 'setup', 'Backend URL ' + (v.url ? 'set' : 'cleared')); UI.toast('Saved'); Router.resolve(); }, 'Save endpoint');
        }
      }
    ], { key: 'whatsapp' });
  });
  const lbl = NAV.find(n => n.id === 'whatsapp'); if (lbl) lbl.label = 'WhatsApp Hub';
  globalThis.WASuite = { Inbox, Tpl, Camp };
})();
