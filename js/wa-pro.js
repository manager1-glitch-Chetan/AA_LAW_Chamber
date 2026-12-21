'use strict';
/* WhatsApp Pro – chat-style inbox, one-tap smart replies and bulk reminders (wa.me click-to-chat; staff press send in WhatsApp). */
(function () {
  const baseVars = WA.vars;
  WA.vars = function (o) {
    const v = baseVars(o), q = o.quotationId ? DB.find('quotations', o.quotationId) : null;
    if (q && typeof Qt !== 'undefined') { const c = Qt.calc(q); Object.assign(v, { qtNo: q.number, qtSubject: q.subject, qtTotal: fmtINR(c.total), qtValid: fmtDate(q.validUntil) }); }
    return Object.assign({ qtNo: '', qtSubject: '', qtTotal: '', qtValid: '' }, v);
  };
  /* send one message: opens wa.me and logs it */
  WA.sendNow = function (o, text) {
    const c = Q.client(o.clientId), ph = WA.phone(c);
    if (!ph) { UI.toast('This client has no mobile number.', 'warning'); return null; }
    window.open('https://wa.me/' + ph + '?text=' + encodeURIComponent(text), '_blank', 'noopener');
    return WA.log(o, text, 'Prepared (manual WhatsApp)');
  };
  const tpls = () => getSettings().waTemplates;
  const sameDay = (iso, d) => String(iso || '').slice(0, 10) === d;
  const timeLbl = iso => { const d = new Date(iso), t = todayStr(), ds = iso.slice(0, 10); return ds === t ? d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : ds === addDays(t, -1) ? 'Yesterday' : fmtDate(ds); };
  const dayLbl = ds => ds === todayStr() ? 'Today' : ds === addDays(todayStr(), -1) ? 'Yesterday' : fmtDate(ds);
  const initials = n => String(n || '?').replace(/^(Adv\.|M\/s)\s*/i, '').split(/\s+/).slice(0, 2).map(x => x[0]).join('').toUpperCase();

  const Inbox = {
    sel: '', q: '',
    threads() {
      const msgs = DB.all('messages'), by = {};
      msgs.forEach(m => { (by[m.clientId] = by[m.clientId] || []).push(m); });
      const q = this.q.toLowerCase();
      return DB.all('clients').filter(c => c.status !== 'Inactive' || by[c.id]).map(c => {
        const l = (by[c.id] || []).sort((a, b) => a.at.localeCompare(b.at)); return { c, l, last: l[l.length - 1] };
      }).filter(t => !q || t.c.name.toLowerCase().includes(q) || String(t.c.mobile).includes(q))
        .sort((a, b) => (b.last ? b.last.at : '').localeCompare(a.last ? a.last.at : '') || a.c.name.localeCompare(b.c.name));
    },
    ctx(cid) {
      const cases = DB.all('cases').filter(c => c.clientId === cid && !['Closed', 'Disposed'].includes(c.status)).sort((a, b) => (a.nextHearing || '9').localeCompare(b.nextHearing || '9'));
      const invs = DB.all('invoices').filter(i => i.clientId === cid && !['Draft', 'Cancelled'].includes(i.status)).filter(i => Inv.outstanding(i) > 0);
      const qts = DB.all('quotations').filter(q => q.clientId === cid && ['Draft', 'Sent'].includes(q.status));
      return { cases, invs, qts, out: round2(invs.reduce((s, i) => s + Inv.outstanding(i), 0)) };
    },
    build(host) {
      host.innerHTML = `<div class="wa-app"><aside class="wa-list"><div class="wa-search"><i data-lucide="search"></i><input id="wa-q" placeholder="Search client or number…" value="${esc(this.q)}"></div><div id="wa-threads" class="wa-threads"></div></aside><section class="wa-chat" id="wa-chat"></section></div>`;
      const inp = host.querySelector('#wa-q'); inp.oninput = () => { this.q = inp.value; this.drawList(host); };
      this.drawList(host); this.drawChat(host); UI.icons();
    },
    drawList(host) {
      const el = host.querySelector('#wa-threads'), th = this.threads();
      el.innerHTML = th.length ? th.map(t => `<button class="wa-th ${t.c.id === this.sel ? 'on' : ''}" data-id="${t.c.id}"><span class="wa-av">${esc(initials(t.c.name))}</span><span class="wa-tm"><b>${esc(t.c.name)}</b><small>${t.last ? esc(t.last.text.slice(0, 60)) : 'No messages yet – tap to start'}</small></span><span class="wa-tt">${t.last ? esc(timeLbl(t.last.at)) : ''}${t.l.length ? `<i class="wa-cnt">${t.l.length}</i>` : ''}</span></button>`).join('') : '<p class="muted" style="padding:20px">No client found.</p>';
      el.querySelectorAll('.wa-th').forEach(b => b.onclick = () => { this.sel = b.dataset.id; this.drawList(host); this.drawChat(host); host.querySelector('.wa-app').classList.add('chat-open'); });
    },
    drawChat(host) {
      const pane = host.querySelector('#wa-chat');
      if (!this.sel) { pane.innerHTML = `<div class="wa-empty"><div class="wa-bigic"><i data-lucide="message-circle"></i></div><h3>WhatsApp Inbox</h3><p>Left se client chuniye – purane messages dikhenge aur ek click me naya message bhej sakte hain.</p></div>`; UI.icons(); return; }
      const c = Q.client(this.sel); if (!c) return;
      const msgs = DB.all('messages').filter(m => m.clientId === c.id).sort((a, b) => a.at.localeCompare(b.at)), x = this.ctx(c.id);
      let last = '', bub = msgs.map(m => { const d = m.at.slice(0, 10); let h = ''; if (d !== last) { h = `<div class="wa-day"><span>${esc(dayLbl(d))}</span></div>`; last = d; } return h + `<div class="wa-b out"><div>${esc(m.text).replace(/\n/g, '<br>')}</div><small>${new Date(m.at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })} · ${esc(m.by || '')} <i data-lucide="check-check"></i></small></div>`; }).join('');
      const nh = x.cases[0];
      const chips = [];
      if (nh && nh.nextHearing) chips.push(['hearing_reminder', 'calendar-clock', 'Hearing reminder', { caseId: nh.id }], ['hearing_tomorrow', 'alarm-clock', 'Hearing tomorrow', { caseId: nh.id }]);
      if (x.invs[0]) chips.push(['payment_reminder', 'indian-rupee', 'Payment reminder', { invoiceId: x.invs[0].id }]);
      if (x.qts[0]) chips.push(['quotation_share', 'file-signature', 'Send quotation', { quotationId: x.qts[0].id }]);
      chips.push(['document_request', 'folder-input', 'Ask documents', { caseId: nh ? nh.id : '' }], ['thank_you', 'heart-handshake', 'Thank you', {}]);
      pane.innerHTML = `<header class="wa-head"><button class="wa-back" id="wa-back"><i data-lucide="arrow-left"></i></button><span class="wa-av lg">${esc(initials(c.name))}</span><div class="wa-hm"><b>${esc(c.name)}</b><small>+${esc(WA.phone(c) || '—')}${nh ? ' · Next hearing ' + esc(fmtDate(nh.nextHearing)) : ''}${x.out ? ' · O/S ' + fmtINR(x.out) : ''}</small></div><a class="btn btn-sm btn-gold" href="#/client/${c.id}">Profile</a></header>
        <div class="wa-msgs" id="wa-msgs">${bub || '<div class="wa-day"><span>No messages yet</span></div>'}</div>
        <div class="wa-chips">${chips.map((k, i) => `<button class="wa-chip" data-i="${i}"><i data-lucide="${k[1]}"></i>${esc(k[2])}</button>`).join('')}</div>
        <form class="wa-comp" id="wa-comp"><textarea id="wa-txt" rows="1" placeholder="Message likhiye ya upar se quick reply chuniye…"></textarea><button class="wa-send" type="submit" title="Open in WhatsApp"><i data-lucide="send"></i></button></form>`;
      UI.icons(); const box = pane.querySelector('#wa-msgs'); box.scrollTop = box.scrollHeight;
      const txt = pane.querySelector('#wa-txt'), grow = () => { txt.style.height = 'auto'; txt.style.height = Math.min(txt.scrollHeight, 130) + 'px'; };
      txt.oninput = grow; let cur = { template: 'custom', clientId: c.id };
      pane.querySelector('#wa-back').onclick = () => host.querySelector('.wa-app').classList.remove('chat-open');
      pane.querySelectorAll('.wa-chip').forEach(b => b.onclick = () => { const k = chips[+b.dataset.i]; cur = Object.assign({ clientId: c.id, template: k[0] }, k[3]); txt.value = WA.render(k[0], cur); grow(); txt.focus(); });
      pane.querySelector('#wa-comp').onsubmit = e => {
        e.preventDefault(); if (!can('whatsapp', 'create')) return guard('whatsapp', 'create'); const t = txt.value.trim(); if (!t) return UI.toast('Pehle message likhiye.', 'warning');
        if (WA.sendNow(cur, t)) { UI.toast('WhatsApp khul gaya – wahan send dabaiye.'); this.drawList(host); this.drawChat(host); }
      };
    }
  };

  /* bulk reminders: who needs a message today */
  const Bulk = {
    rows() {
      const t = todayStr(), t2 = addDays(t, 2), done = (cid, tpl) => DB.all('messages').some(m => m.clientId === cid && m.template === tpl && sameDay(m.at, t));
      const out = [];
      DB.all('cases').filter(c => c.nextHearing && c.nextHearing >= t && c.nextHearing <= t2 && !['Closed', 'Disposed'].includes(c.status)).forEach(c => {
        const tpl = c.nextHearing === addDays(t, 1) ? 'hearing_tomorrow' : 'hearing_reminder'; out.push({ grp: 'Hearings – next 2 days', icon: 'calendar-clock', clientId: c.clientId, o: { clientId: c.clientId, caseId: c.id, template: tpl }, info: `${c.caseNo} · ${fmtDate(c.nextHearing)}`, done: done(c.clientId, tpl) });
      });
      DB.all('invoices').filter(i => !['Draft', 'Cancelled'].includes(i.status) && Inv.outstanding(i) > 0).forEach(i => out.push({ grp: 'Fees outstanding', icon: 'indian-rupee', clientId: i.clientId, o: { clientId: i.clientId, invoiceId: i.id, template: 'payment_reminder' }, info: `${i.number} · ${fmtINR(Inv.outstanding(i))}`, done: done(i.clientId, 'payment_reminder') }));
      DB.all('quotations').filter(q => q.status === 'Sent' && q.clientId).forEach(q => out.push({ grp: 'Quotations awaiting reply', icon: 'file-signature', clientId: q.clientId, o: { clientId: q.clientId, quotationId: q.id, template: 'quotation_share' }, info: `${q.number} · ${fmtINR(Qt.calc(q).total)}`, done: done(q.clientId, 'quotation_share') }));
      return out;
    },
    build(host) {
      const rows = this.rows(), groups = [...new Set(rows.map(r => r.grp))];
      host.innerHTML = rows.length ? `<div class="callout info small">Har row me <b>Send</b> dabate hi message taiyar hokar WhatsApp khulta hai. Bheja hua (aaj) hare tick se dikhta hai.</div>` + groups.map(g => { const gr = rows.filter(r => r.grp === g); return `<div class="card" style="margin-bottom:14px"><div class="card-h"><h3><i data-lucide="${gr[0].icon}"></i> ${esc(g)}</h3><span class="badge b-blue">${gr.length}</span></div><div class="card-b" style="padding:0">${gr.map((r, i) => `<div class="wa-brow ${r.done ? 'done' : ''}"><span class="wa-av">${esc(initials(Q.clientName(r.clientId)))}</span><div class="wa-bm"><b>${esc(Q.clientName(r.clientId))}</b><small>${esc(r.info)}</small></div>${r.done ? '<span class="badge b-green"><i data-lucide="check"></i> Sent today</span>' : ''}<button class="btn btn-sm ${r.done ? '' : 'btn-gold'}" data-g="${esc(g)}" data-i="${i}"><i data-lucide="send"></i> ${r.done ? 'Resend' : 'Send'}</button></div>`).join('')}</div></div>`; }).join('') : UI.emptyState('check-circle', 'Aaj koi reminder pending nahi', 'Na hearing 2 din me, na koi fees outstanding.');
      host.querySelectorAll('button[data-g]').forEach(b => b.onclick = () => {
        if (!guard('whatsapp', 'create')) return; const r = rows.filter(x => x.grp === b.dataset.g)[+b.dataset.i]; const t = WA.render(r.o.template, r.o);
        if (WA.sendNow(r.o, t)) { UI.toast('WhatsApp khul gaya – send dabaiye.'); this.build(host); UI.icons(); }
      });
    }
  };
  globalThis.WAPro = { Inbox, Bulk };
})();
