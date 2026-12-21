'use strict';
/* =====================================================================
   AA Assistant – chat helper (bottom-right) that answers questions from
   the app's own data: hearings, pending work, fees, case status, clients,
   attendance, WhatsApp, legal updates, business report.
   - Ready-made question chips, Hinglish / English typing
   - Voice: speak the question (mic) and hear the answer (speaker)
   - Respects role permissions; Client users only get their own data
   - Optional: forward unknown questions to your own AI backend URL
   ===================================================================== */
const Assist = {
  open: false, speak: false, lang: 'en-IN', rec: null, busy: false,
  key() { return 'aalc_ai_' + (Auth.user ? Auth.user.id : ''); },
  hist() { try { return JSON.parse(sessionStorage.getItem(this.key()) || '[]'); } catch (e) { return []; } },
  save(h) { try { sessionStorage.setItem(this.key(), JSON.stringify(h.slice(-40))); } catch (e) { /* ignore */ } },
  isClient() { return !!(Auth.user && Auth.user.role === 'Client'); },

  /* ---------------- language helpers ---------------- */
  norm(q) {
    let s = ' ' + String(q || '').toLowerCase().replace(/[?!.,।]/g, ' ') + ' ';
    const hi = { 'आज': 'aaj', 'कल': 'kal', 'परसों': 'parso', 'सुनवाई': 'hearing', 'हियरिंग': 'hearing', 'तारीख': 'tareekh', 'पेंडिंग': 'pending', 'बाकी': 'baaki', 'बकाया': 'baaki fees', 'फीस': 'fees', 'पैसा': 'payment', 'भुगतान': 'payment', 'केस': 'case', 'रिपोर्ट': 'report', 'काम': 'kaam', 'टास्क': 'task', 'हाजिरी': 'attendance', 'क्लाइंट': 'client', 'कानून': 'kanoon', 'नियम': 'rule', 'दस्तावेज': 'document', 'डॉक्यूमेंट': 'document', 'मेरी': 'meri', 'मेरा': 'mera', 'मेरे': 'mere', 'अगली': 'agli', 'पिछली': 'pichli', 'हफ्ते': 'hafte', 'महीने': 'mahine', 'कितना': 'kitna', 'कितनी': 'kitni', 'कितने': 'kitne', 'स्टेटस': 'status', 'संदेश': 'message', 'व्हाट्सएप': 'whatsapp' };
    Object.keys(hi).forEach(k => { s = s.split(k).join(hi[k]); });
    return s.replace(/\s+/g, ' ');
  },
  has(s, ...w) { return w.some(x => s.includes(x)); },
  /* period from words; default given */
  when(s, def) {
    const t = todayStr(), m = s.match(/(\d{1,2})[\/\-.](\d{1,2})(?:[\/\-.](\d{2,4}))?/);
    if (m) { let y = m[3] ? +m[3] : +t.slice(0, 4); if (y < 100) y += 2000; const d = `${y}-${pad2(+m[2])}-${pad2(+m[1])}`; return [d, d]; }
    const mn = s.match(/(\d{1,2})\s*(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*/);
    if (mn) { const d = `${t.slice(0, 4)}-${pad2(MONTHS.findIndex(x => x.toLowerCase() === mn[2]) + 1)}-${pad2(+mn[1])}`; return [d, d]; }
    if (this.has(s, 'yesterday', 'beeta kal', 'kal tha', 'kal thi', 'kal hua', 'kal hui', 'kal ka report', 'kal ki report', 'kal kya hua', 'pichle din')) return [addDays(t, -1), addDays(t, -1)];
    if (this.has(s, 'day after', 'parso')) return [addDays(t, 2), addDays(t, 2)];
    if (this.has(s, 'tomorrow', ' kal ')) return [addDays(t, 1), addDays(t, 1)];
    if (this.has(s, 'last month', 'pichla mahina', 'pichle mahine')) return BizReport.range('lastmonth');
    if (this.has(s, 'month', 'mahine', 'mahina')) return BizReport.range('month');
    if (this.has(s, 'last week', 'pichle hafte', '7 din', 'last 7')) return [addDays(t, -6), t];
    if (this.has(s, 'week', 'hafte', 'hafta')) return [t, addDays(t, 7)];
    if (this.has(s, 'today', 'aaj', 'abhi')) return [t, t];
    return def || null;
  },
  findCase(s) { return DB.all('cases').find(c => s.includes(' ' + c.caseNo.toLowerCase()) || s.includes(c.caseNo.toLowerCase()) || (c.cnr && s.includes(c.cnr.toLowerCase()))); },
  findClient(s) {
    let best = null, score = 0;
    DB.all('clients').forEach(c => { const words = c.name.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(w => w.length >= 4 && !['pvt', 'ltd', 'traders', 'industries'].includes(w)); const n = words.filter(w => s.includes(w)).length; if (n > score) { score = n; best = c; } });
    return best;
  },
  ul(items, max = 8) { return items.length ? `<ul class="ai-ul">${items.slice(0, max).map(i => `<li${i.k ? ` class="k-${i.k}"` : ''}>${i.h ? `<a href="${i.h}">` : ''}<b>${esc(i.t)}</b>${i.s ? `<small>${esc(i.s)}</small>` : ''}${i.h ? '</a>' : ''}</li>`).join('')}${items.length > max ? `<li class="muted">+${items.length - max} aur…</li>` : ''}</ul>` : ''; },
  A(html, text, opts) { const tx = (text || html.replace(/<[^>]+>/g, ' ')).replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, ' ').trim(); return Object.assign({ html, text: tx }, opts || {}); },
  deny(mod) { return this.A(`Aapke role (<b>${esc(Auth.user.role)}</b>) ko ${esc(mod)} dekhne ki permission nahi hai.`); },

  /* ---------------- answers: staff ---------------- */
  hearings(s) {
    if (!can('calendar', 'view') && !can('cases', 'view')) return this.deny('hearings');
    const r = this.when(s, [todayStr(), todayStr()]), ents = Tracker.entries().filter(x => x.date >= r[0] && x.date <= r[1]).sort((a, b) => a.date.localeCompare(b.date) || a.c.caseNo.localeCompare(b.c.caseNo));
    const lbl = BizReport.label(r[0], r[1]);
    if (!ents.length) return this.A(`<b>${esc(lbl)}</b> koi hearing listed nahi hai. ✅`, `${lbl} koi hearing nahi hai.`, { chips: ['Kal ki hearings', 'Is hafte ki hearings', 'Kis case me update pending hai?'] });
    return this.A(`<b>${esc(lbl)}</b> – ${ents.length} hearing${ents.length > 1 ? 's' : ''}:` + this.ul(ents.map(x => ({ t: `${r[0] !== r[1] ? fmtDate(x.date) + ' · ' : ''}${x.c.caseNo} – ${Q.clientName(x.c.clientId)}`, s: `${x.c.court} · ${x.purpose || 'As listed'} · ${x.c.advocate || ''}`, h: '#/case/' + x.c.id, k: x.date < todayStr() && x.status === 'Scheduled' ? 'red' : '' })), 10),
      `${lbl} ${ents.length} hearings hain. ` + ents.slice(0, 5).map(x => `${x.c.caseNo}, ${Q.clientName(x.c.clientId)}, ${x.c.court}`).join('. '),
      { actions: [{ l: 'Calendar kholein', h: '#/calendar' }], chips: ['Pending kaam kya hai?', 'Kis case me update pending hai?'] });
  },
  missed() {
    if (!can('cases', 'view')) return this.deny('cases');
    const m = Tracker.entries().filter(x => x.status === 'Scheduled' && x.date < todayStr());
    return m.length ? this.A(`⚠️ ${m.length} case me hearing ki tareekh nikal gayi par proceeding record nahi hui:` + this.ul(m.map(x => ({ t: `${x.c.caseNo} – ${fmtDate(x.date)}`, s: `${Q.clientName(x.c.clientId)} · ${x.c.advocate || ''}`, h: '#/case/' + x.c.id, k: 'red' }))), null, { actions: [{ l: 'Proceedings', h: '#/proceedings' }] })
      : this.A('Sab hearings ka update ho chuka hai. ✅ Koi proceeding pending nahi.');
  },
  tasks(s) {
    if (!can('tasks', 'view')) return this.deny('tasks');
    const mine = this.has(s, 'mere', 'mera', 'meri', 'my ', 'mujhe'), all = DB.all('tasks').filter(k => k.status !== 'Completed' && (!mine || k.assignedTo === Auth.user.name));
    const over = this.has(s, 'overdue', 'late', 'der'), rows = (over ? all.filter(k => Tasks.eff(k) === 'Overdue') : all).sort((a, b) => (a.dueDate || '9').localeCompare(b.dueDate || '9'));
    if (!rows.length) return this.A(over ? 'Koi overdue task nahi hai. ✅' : 'Koi pending task nahi. ✅');
    return this.A(`${mine ? 'Aapke' : 'Team ke'} ${rows.length} ${over ? 'overdue' : 'pending'} task${rows.length > 1 ? 's' : ''}:` + this.ul(rows.map(k => ({ t: k.title, s: `${k.assignedTo} · due ${fmtDate(k.dueDate)} · ${Tasks.eff(k)}`, h: '#/tasks', k: Tasks.eff(k) === 'Overdue' ? 'red' : '' }))), null, { actions: [{ l: 'Tasks kholein', h: '#/tasks' }] });
  },
  pending() {
    const R = BizReport.build(todayStr(), todayStr()), rows = R.pending.filter(x => x.count || x.amount);
    return this.A(`Abhi ka pending kaam:<ul class="ai-ul">${rows.map(x => `<li><b>${esc(x.title)}</b><small>${x.count}${x.amount ? ' · ' + fmtINR(x.amount) : ''}${x.extra ? ' · ' + esc(x.extra) : ''}</small></li>`).join('')}</ul>`,
      'Pending: ' + rows.map(x => `${x.title} ${x.count}`).join(', '), { actions: [{ l: 'Poori report', fn: () => BizReport.open(todayStr(), todayStr()) }], chips: ['Overdue tasks', 'Kis case me update pending hai?', 'Kitni fees baaki hai?'] });
  },
  report(s) {
    const r = this.when(s, [todayStr(), todayStr()]), R = BizReport.build(r[0], r[1]), k = R.kpi;
    const L = [can('proceedings', 'view') && ['Hearings attended', k.procs], can('cases', 'view') && ['Naye cases', k.newCases], can('tasks', 'view') && ['Tasks complete', k.tasksDone], can('payments', 'view') && ['Collection', fmtINR(k.collected)], can('invoicing', 'view') && ['Billing', fmtINR(k.billed)], can('whatsapp', 'view') && ['WhatsApp bheje', k.waOut], can('documents', 'view') && ['Docs upload', k.docs]].filter(Boolean);
    const P = [can('cases', 'view') && ['Update baaki', k.missed], can('tasks', 'view') && ['Pending tasks', `${k.tasksOpen} (${k.overdue} overdue)`], can('invoicing', 'view') && ['Fees baaki', fmtINR(k.outstanding)], can('calendar', 'view') && ['Hearings agle 7 din', k.upcoming]].filter(Boolean);
    return this.A(`📊 <b>Business report – ${esc(R.label)}</b><div class="ai-2"><div><b class="ok">✅ Kaam hua</b>${L.map(x => `<span>${x[0]}: <b>${x[1]}</b></span>`).join('')}</div><div><b class="pend">⏳ Pending</b>${P.map(x => `<span>${x[0]}: <b>${x[1]}</b></span>`).join('')}</div></div>`,
      `${R.label} report. Kaam hua: ` + L.map(x => `${x[0]} ${x[1]}`).join(', ') + '. Pending: ' + P.map(x => `${x[0]} ${x[1]}`).join(', '),
      { actions: [{ l: 'Poori report', fn: () => BizReport.open(r[0], r[1]) }, { l: 'WhatsApp par bhejein', fn: () => window.open('https://wa.me/?text=' + encodeURIComponent(BizReport.text(R)), '_blank', 'noopener') }], chips: ['Kal ki report', 'Is mahine ki report', 'Pending kaam kya hai?'] });
  },
  fees(s, cl) {
    if (!can('invoicing', 'view')) return this.deny('invoices');
    if (this.has(s, 'collection', 'aaya', 'aayi', 'received', 'mila', 'jama', 'collect')) {
      if (!can('payments', 'view')) return this.deny('payments');
      const r = this.when(s, [todayStr(), todayStr()]), p = DB.all('payments').filter(x => x.status === 'Valid' && x.date >= r[0] && x.date <= r[1]), tot = round2(p.reduce((a, x) => a + num(x.amount), 0));
      return this.A(`💰 <b>${esc(BizReport.label(r[0], r[1]))}</b> collection: <b>${fmtINR(tot)}</b> (${p.length} receipt${p.length === 1 ? '' : 's'})` + this.ul(p.map(x => ({ t: `${Q.clientName(x.clientId)} – ${fmtINR(x.amount)}`, s: `${x.receiptNo} · ${x.mode || ''}`, h: '#/payments/' + x.id }))), `${BizReport.label(r[0], r[1])} collection ${fmtINR(tot)}`, { chips: ['Is mahine kitna collection hua?', 'Kitni fees baaki hai?'] });
    }
    const inv = DB.all('invoices').filter(i => Inv.outstanding(i) > 0 && (!cl || i.clientId === cl.id)), tot = round2(inv.reduce((a, i) => a + Inv.outstanding(i), 0));
    if (cl) return this.A(`<b>${esc(cl.name)}</b> ki baaki fees: <b>${fmtINR(tot)}</b>` + this.ul(inv.map(i => ({ t: `${i.number} – ${fmtINR(Inv.outstanding(i))}`, s: `due ${fmtDate(i.dueDate)}`, h: '#/invoicing/' + i.id, k: Inv.isOverdue(i) ? 'red' : '' }))), null, { actions: can('whatsapp', 'create') && inv[0] ? [{ l: 'Payment reminder bhejein', fn: () => WA.compose({ clientId: cl.id, invoiceId: inv[0].id, template: 'payment_reminder' }) }] : [] });
    const by = {}; inv.forEach(i => { by[i.clientId] = (by[i.clientId] || 0) + Inv.outstanding(i); });
    const top = Object.entries(by).sort((a, b) => b[1] - a[1]);
    return this.A(`💼 Total fees baaki: <b>${fmtINR(tot)}</b> (${inv.length} invoices). Sabse zyada:` + this.ul(top.map(([c, v]) => ({ t: `${Q.clientName(c)} – ${fmtINR(v)}`, h: '#/client/' + c }))), `Total fees baaki ${fmtINR(tot)}`, { actions: [{ l: 'Fee follow-up campaign', fn: () => { location.hash = '#/whatsapp'; setTimeout(() => WASuite.Camp.builder(null, { name: 'Fee follow-up', template: 'payment_reminder', audience: { type: 'outstanding' } }), 400); } }], chips: ['Aaj kitna collection hua?'] });
  },
  caseInfo(c) {
    if (!can('cases', 'view')) return this.deny('cases');
    const p = DB.all('proceedings').filter(x => x.caseId === c.id).sort((a, b) => b.hearingDate.localeCompare(a.hearingDate))[0];
    return this.A(`📁 <b>${esc(c.caseNo)}</b> – ${esc(c.title)}<div class="ai-kv"><span>Status</span><b>${esc(c.status)}</b><span>Client</span><b>${esc(Q.clientName(c.clientId))}</b><span>Court</span><b>${esc(c.court)}</b><span>Advocate</span><b>${esc(c.advocate || '—')}</b><span>Next hearing</span><b>${fmtDate(c.nextHearing)} ${c.nextHearing ? '(' + Tracker.rel(c.nextHearing) + ')' : ''}</b><span>Purpose</span><b>${esc(c.nextHearingPurpose || '—')}</b>${p && can('proceedings', 'view') ? `<span>Last date</span><b>${fmtDate(p.hearingDate)}: ${esc(p.outcome || '')}</b>` : ''}</div>`,
      `${c.caseNo}. Status ${c.status}. Next hearing ${fmtDate(c.nextHearing)}, ${c.court}. ${p ? 'Last date par: ' + p.outcome : ''}`,
      { actions: [{ l: 'Case kholein', h: '#/case/' + c.id }].concat(can('whatsapp', 'create') ? [{ l: 'Client ko update bhejein', fn: () => WA.compose({ clientId: c.clientId, caseId: c.id, template: 'case_status_update' }) }] : []) });
  },
  clientInfo(cl, s) {
    if (!can('clients', 'view')) return this.deny('clients');
    const cs = DB.all('cases').filter(c => c.clientId === cl.id || (c.parties || []).includes(cl.id)), os = round2(DB.all('invoices').filter(i => i.clientId === cl.id).reduce((a, i) => a + Inv.outstanding(i), 0));
    if (cs.length === 1 && this.has(s, 'case', 'status', 'hearing', 'tareekh', 'kya hua', 'next')) return this.caseInfo(cs[0]);
    return this.A(`👤 <b>${esc(cl.name)}</b> (${esc(cl.id)})<div class="ai-kv"><span>Mobile</span><b>${esc(cl.mobile || '—')}</b><span>City</span><b>${esc(cl.city || '—')}</b><span>Advocate</span><b>${esc(cl.advocate || '—')}</b>${can('invoicing', 'view') ? `<span>Fees baaki</span><b>${fmtINR(os)}</b>` : ''}</div>Cases:` + this.ul(cs.map(c => ({ t: `${c.caseNo} – ${c.status}`, s: `Next ${fmtDate(c.nextHearing)} · ${c.court}`, h: '#/case/' + c.id }))),
      `${cl.name}. ${cs.length} cases. ${can('invoicing', 'view') ? 'Fees baaki ' + fmtINR(os) : ''}`, { actions: [{ l: 'Profile', h: '#/client/' + cl.id }].concat(can('whatsapp', 'view') ? [{ l: 'WhatsApp chat', fn: () => { WASuite.Inbox.sel = cl.id; location.hash = '#/whatsapp'; } }] : []) });
  },
  attendance() {
    if (!can('attendance', 'view')) return this.deny('attendance');
    const t = todayStr(), st = DB.staff().filter(u => u.active !== false), att = DB.all('attendance').filter(a => a.date === t);
    const p = st.filter(u => att.some(a => a.userId === u.id && ['Present', 'Half Day'].includes(a.status))), no = st.filter(u => !att.some(a => a.userId === u.id));
    return this.A(`🧑‍💼 Aaj ${p.length}/${st.length} staff present.` + (no.length ? `<br>Check-in nahi hua:` + this.ul(no.map(u => ({ t: u.name, s: u.role }))) : ' Sabne check-in kar liya ✅'), null, { actions: [{ l: 'Attendance', h: '#/attendance' }] });
  },
  whatsapp() {
    if (!can('whatsapp', 'view')) return this.deny('WhatsApp');
    const un = DB.all('messages').filter(m => m.dir === 'in' && !m.readAt), rem = WAPro.Bulk.rows().filter(r => !r.done).length, cp = DB.all('campaigns').reduce((s, c) => s + (c.recipients || []).filter(r => r.status === 'Pending').length, 0);
    return this.A(`💬 WhatsApp:<ul class="ai-ul"><li><b>${un.length} unread client replies</b>${un.length ? `<small>${esc(un.slice(0, 3).map(m => Q.clientName(m.clientId)).join(', '))}</small>` : ''}</li><li><b>${rem} aaj ke reminders baaki</b><small>Hearing / fees / quotation</small></li><li><b>${cp} campaign messages pending</b></li></ul>`, `${un.length} unread replies, ${rem} reminders baaki, ${cp} campaign messages pending`, { actions: [{ l: 'Inbox kholein', h: '#/whatsapp' }] });
  },
  knowledge(s) {
    if (!can('knowledge', 'view')) return this.deny('Knowledge R&D');
    const stop = ['naye', 'naya', 'latest', 'new', 'legal', 'updates', 'update', 'kanoon', 'law', 'laws', 'rule', 'rules', 'kya', 'hai', 'hain', 'koi', 'batao', 'show', 'judgment', 'aaye', 'the', 'and'];
    const words = s.split(' ').filter(w => w.length > 2 && !stop.includes(w));
    let rows = DB.all('knowledge').filter(k => k.status !== 'Archived');
    const hit = words.length ? rows.filter(k => words.some(w => [k.title, k.law, k.tags, k.summary].join(' ').toLowerCase().includes(w))) : [];
    rows = (hit.length ? hit : rows).sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));
    return this.A(`📚 ${hit.length ? 'Ye updates mile' : 'Latest legal updates'}:` + this.ul(rows.map(k => ({ t: k.title, s: `${k.type} · ${k.effectiveDate ? 'lagoo ' + fmtDate(k.effectiveDate) : fmtDate(k.publishedDate)} · ${k.impact} impact`, h: '#/knowledge' })), 6), null, { actions: [{ l: 'Knowledge R&D', h: '#/knowledge' }] });
  },
  nodate() { const c = DB.all('cases').filter(x => !['Closed', 'Disposed'].includes(x.status) && !x.nextHearing); return c.length ? this.A(`${c.length} active cases me next date set nahi:` + this.ul(c.map(x => ({ t: x.caseNo, s: Q.clientName(x.clientId), h: '#/case/' + x.id })))) : this.A('Sab active cases ki next date set hai. ✅'); },
  docs() { if (!can('documents', 'view')) return this.deny('documents'); const p = Documents.pending(); return p.length ? this.A(`📄 ${p.length} cases me zaroori documents missing:` + this.ul(p.map(x => ({ t: x.c.caseNo, s: 'Missing: ' + x.miss.join(', '), h: '#/case/' + x.c.id })))) : this.A('Sab active cases me zaroori documents hain. ✅'); },
  counts() {
    const s = Dash.stats();
    return this.A(`📈 Firm overview<div class="ai-kv"><span>Clients</span><b>${s.clients}</b><span>Total cases</span><b>${s.cases}</b><span>Active</span><b>${s.active}</b><span>Pending</span><b>${s.pending}</b><span>Closed/disposed</span><b>${s.closed}</b><span>Upcoming hearings</span><b>${s.upH}</b>${can('invoicing', 'view') ? `<span>Outstanding</span><b>${fmtINR(s.outstanding)}</b>` : ''}</div>`);
  },
  advocates(s) {
    const t = todayStr(), names = M.names('advocates'), one = names.find(n => s.includes(n.toLowerCase().replace('adv. ', '').split(' ')[0]));
    const row = n => { const cs = DB.all('cases').filter(c => c.advocate === n && !['Closed', 'Disposed'].includes(c.status)); return { t: n, s: `${cs.length} active cases · ${cs.filter(c => c.nextHearing && c.nextHearing >= t && c.nextHearing <= addDays(t, 7)).length} hearings is hafte · ${DB.all('tasks').filter(k => k.assignedTo === n && k.status !== 'Completed').length} tasks` }; };
    return this.A(`⚖️ Advocate workload:` + this.ul((one ? [one] : names).map(row)));
  },
  quotes() { if (!can('quotations', 'view')) return this.deny('quotations'); const q = DB.all('quotations').filter(x => ['Draft', 'Sent'].includes(x.status)); return this.A(`📝 ${q.length} quotations open:` + this.ul(q.map(x => ({ t: `${x.number} – ${x.status}`, s: `${x.clientId ? Q.clientName(x.clientId) : x.prospectName} · ${x.subject}`, h: '#/quotations/' + x.id })))); },
  help() {
    return this.A(`Namaste ${esc(Auth.user.name.replace(/^Adv\.\s*/, '').split(' ')[0])} 👋 Main <b>AA Assistant</b> hoon. App ke data se turant jawab deta hoon – hearings, pending kaam, fees, case status, client, attendance, WhatsApp, naye kanoon aur business report.<br><small class="muted">Neeche se sawaal chuniye, type kariye, ya 🎤 dabakar boliye.</small>`);
  },

  /* ---------------- answers: client portal ---------------- */
  client(s) {
    const cid = Auth.user.clientId, cs = Portal.cases(cid), live = cs.filter(c => !['Closed', 'Disposed'].includes(c.status)), t = todayStr();
    const one = this.findCase(s) && cs.find(c => c.id === this.findCase(s).id);
    if (this.has(s, 'fees', 'fee', 'payment', 'bill', 'invoice', 'paisa', 'baaki')) {
      if (!can('invoicing', 'view')) return this.deny('bills');
      const inv = DB.all('invoices').filter(i => i.clientId === cid && Inv.outstanding(i) > 0), tot = round2(inv.reduce((a, i) => a + Inv.outstanding(i), 0));
      return this.A(tot ? `Aapki baaki fees: <b>${fmtINR(tot)}</b>` + this.ul(inv.map(i => ({ t: i.number, s: `${fmtINR(Inv.outstanding(i))} · due ${fmtDate(i.dueDate)}` }))) : 'Aapki koi fees baaki nahi hai. 🙏', null, { actions: [{ l: 'Bills dekhein', h: '#/portal/bills' }] });
    }
    if (this.has(s, 'document', 'kagaz', 'papers')) { if (!can('documents', 'view')) return this.deny('documents'); const d = Documents.latest().filter(x => cs.some(c => c.id === x.caseId)); return this.A(`Aapke ${d.length} documents:` + this.ul(d.map(x => ({ t: x.name, s: `${Q.caseNo(x.caseId)} · ${x.category}` }))), null, { actions: [{ l: 'Documents', h: '#/portal/docs' }] }); }
    if (this.has(s, 'contact', 'call', 'advocate', 'baat', 'office', 'phone')) { const f = getSettings().firm; return this.A(`📞 ${esc(f.name)}<br>${esc(f.phone || '')}<br>${esc(f.address || '')}<br>Aapke advocate: <b>${esc(uniq(cs.map(c => c.advocate)).join(', ') || '—')}</b>`, null, { actions: [{ l: 'Contact', h: '#/portal/contact' }] }); }
    const list = one ? [one] : live.length ? live : cs;
    if (this.has(s, 'pichli', 'last', 'kya hua', 'previous', 'history', 'pichle')) {
      if (!can('proceedings', 'view')) return this.deny('history');
      return this.A(list.map(c => { const p = DB.all('proceedings').filter(x => x.caseId === c.id).sort((a, b) => b.hearingDate.localeCompare(a.hearingDate))[0]; return `<b>${esc(c.caseNo)}</b>: ${p ? `${fmtDate(p.hearingDate)} ko – ${esc(p.outcome || '')}` : 'abhi tak koi hearing record nahi'}`; }).join('<br>'));
    }
    return this.A(list.length ? list.map(c => `📅 <b>${esc(c.caseNo)}</b> – ${['Closed', 'Disposed'].includes(c.status) ? 'Case ' + esc(c.status) : c.nextHearing ? `agli hearing <b>${fmtDate(c.nextHearing)}</b> (${Tracker.rel(c.nextHearing)}) · ${esc(c.court)}${c.nextHearingPurpose ? ' · ' + esc(c.nextHearingPurpose) : ''}` : 'agli tareekh abhi tay nahi'}`).join('<br>') : 'Aapke naam par koi case nahi mila.', null, { actions: [{ l: 'Mere cases', h: '#/portal' }] });
  },

  /* ---------------- router ---------------- */
  answer(q) {
    const s = this.norm(q);
    if (this.isClient()) { if (/^ ?(hi|hello|namaste|hey|help)\b/.test(s.trim())) return this.A(`Namaste ${esc(Auth.user.name)} 🙏 Main aapke case ki jaankari de sakta hoon – agli tareekh, pichli hearing me kya hua, fees aur documents.`); return this.client(s); }
    const c = this.findCase(s), cl = !c && this.findClient(s);
    if (/^ ?(hi|hello|namaste|hey|help|madad)\b/.test(s.trim()) || this.has(s, 'kya kar sakte', 'what can you')) return this.help();
    if (this.has(s, 'report', 'summary', 'business', 'kya kya hua', 'kya hua aaj', 'kaam hua', 'work done', 'progress')) return this.report(s);
    if (this.has(s, 'update pending', 'missed', 'proceeding baaki', 'proceeding pending', 'nikal gayi', 'not updated', 'update nahi')) return this.missed();
    if (this.has(s, 'fees', 'fee ', 'payment', 'outstanding', 'collection', 'invoice', 'paisa', 'bakaya', 'baaki fees', 'dues', 'paise')) return this.fees(s, cl);
    if (c) return this.caseInfo(c);
    if (cl && !this.has(s, 'hearing', 'report')) return this.clientInfo(cl, s);
    if (this.has(s, 'next date nahi', 'no date', 'date nahi', 'without date', 'next date set')) return this.nodate();
    if (this.has(s, 'hearing', 'sunwai', 'tareekh', 'peshi', 'cause list', 'court me', 'listed')) { if (cl) { const cs = DB.all('cases').filter(x => x.clientId === cl.id && !['Closed', 'Disposed'].includes(x.status)); if (cs[0]) return this.caseInfo(cs[0]); } return this.hearings(s); }
    if (this.has(s, 'task', 'overdue', 'to do', 'todo')) return this.tasks(s);
    if (this.has(s, 'attendance', 'present', 'absent', 'haazri', 'check-in', 'check in', 'staff')) return this.attendance();
    if (this.has(s, 'whatsapp', 'message', 'reply', 'campaign', 'msg')) return this.whatsapp();
    if (this.has(s, 'kanoon', 'law', 'legal', 'rule', 'judgment', 'amendment', 'circular', 'knowledge', 'bns', 'bnss', 'act ', 'section')) return this.knowledge(s);
    if (this.has(s, 'document', 'kagaz', 'papers', 'missing')) return this.docs();
    if (this.has(s, 'advocate', 'workload', 'vakil')) return this.advocates(s);
    if (this.has(s, 'quotation', 'quote', 'estimate')) return this.quotes();
    if (this.has(s, 'pending', 'baaki', 'kaam kya', 'pending kaam')) return this.pending();
    if (this.has(s, 'kitne case', 'total', 'how many', 'overview', 'kitne client', 'stats')) return this.counts();
    if (this.when(s)) return this.hearings(s);
    const r = App.search(q.trim()).slice(0, 6);
    if (r.length) return this.A('Ye records mile:' + this.ul(r.map(x => ({ t: x.t, s: `${x.g} · ${x.s}`, h: x.h }))));
    return null;
  },
  async remote(q) {
    const url = getSettings().aiBackendUrl; if (!url) return null;
    const R = BizReport.build(todayStr(), todayStr());
    const r = await fetch(url.replace(/\/$/, '') + '/ask', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ question: q, user: { name: Auth.user.name, role: Auth.user.role }, context: { today: todayStr(), report: BizReport.text(R) } }) });
    const j = await r.json(); if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status);
    return this.A(esc(j.answer || '').replace(/\n/g, '<br>'), j.answer);
  },
  chips() {
    if (this.isClient()) return ['Meri agli hearing kab hai?', 'Pichli tareekh par kya hua?', 'Meri kitni fees baaki hai?', 'Mere documents', 'Advocate se kaise baat karein?'];
    const cl = (DB.all('cases').find(c => c.status === 'Active') || {}), cn = Q.clientName(cl.clientId).split(' ')[0];
    return ['Aaj ki report', 'Aaj kaun si hearings hain?', 'Kal ki hearings', 'Pending kaam kya hai?', 'Overdue tasks', 'Kitni fees baaki hai?', 'Aaj kitna collection hua?', 'Kis case me update pending hai?', 'Is hafte ki hearings', 'Aaj attendance', 'WhatsApp replies', 'Naye legal updates', cl.caseNo ? cl.caseNo + ' ka status' : '', cn && cn !== '—' ? cn + ' ki details' : '', 'Is mahine ki report', 'Advocate workload'].filter(x => x && (!/report/.test(x) || true));
  },

  /* ---------------- UI ---------------- */
  mount() {
    if (document.getElementById('ai-btn') || !Auth.user) return;
    const b = document.createElement('button'); b.id = 'ai-btn'; b.className = 'ai-btn'; b.title = 'AA Assistant'; b.innerHTML = '<i data-lucide="sparkles"></i><span>Ask AI</span>';
    const p = document.createElement('section'); p.id = 'ai-panel'; p.className = 'ai-panel hidden'; p.setAttribute('aria-label', 'AA Assistant');
    p.innerHTML = `<header class="ai-h"><span class="ai-logo"><i data-lucide="sparkles"></i></span><div><b>AA Assistant</b><small id="ai-sub">App data se turant jawab</small></div>
        <button class="btn-icon" id="ai-lang" title="Voice language">EN</button><button class="btn-icon" id="ai-spk" title="Jawab bol kar sunayein"><i data-lucide="volume-x"></i></button><button class="btn-icon" id="ai-clr" title="Chat saaf karein"><i data-lucide="eraser"></i></button><button class="btn-icon" id="ai-x" title="Close"><i data-lucide="x"></i></button></header>
      <div class="ai-msgs" id="ai-msgs"></div>
      <div class="ai-chips" id="ai-chips"></div>
      <form class="ai-in" id="ai-form"><button type="button" class="ai-mic" id="ai-mic" title="Bol kar poochein"><i data-lucide="mic"></i></button><input id="ai-q" autocomplete="off" placeholder="Poochiye… jaise 'kal ki hearings'"><button class="ai-send" type="submit" title="Send"><i data-lucide="send-horizontal"></i></button></form>`;
    document.getElementById('app').append(b, p);
    b.onclick = () => this.toggle(true);
    p.querySelector('#ai-x').onclick = () => this.toggle(false);
    p.querySelector('#ai-clr').onclick = () => { this.save([]); this.draw(); };
    p.querySelector('#ai-spk').onclick = e => { this.speak = !this.speak; e.currentTarget.innerHTML = `<i data-lucide="${this.speak ? 'volume-2' : 'volume-x'}"></i>`; e.currentTarget.classList.toggle('on', this.speak); UI.icons(); if (!this.speak) try { speechSynthesis.cancel(); } catch (x) { /* ignore */ } else UI.toast('Ab jawab bol kar sunaya jaayega'); };
    p.querySelector('#ai-lang').onclick = e => { this.lang = this.lang === 'en-IN' ? 'hi-IN' : 'en-IN'; e.currentTarget.textContent = this.lang === 'en-IN' ? 'EN' : 'हिं'; UI.toast(this.lang === 'en-IN' ? 'Voice: English / Hinglish' : 'Voice: हिन्दी'); };
    p.querySelector('#ai-form').onsubmit = e => { e.preventDefault(); const i = p.querySelector('#ai-q'); this.ask(i.value); i.value = ''; };
    p.querySelector('#ai-chips').onclick = e => { const c = e.target.closest('[data-q]'); if (c) this.ask(c.dataset.q); };
    p.querySelector('#ai-msgs').onclick = e => {
      const a = e.target.closest('[data-act]'); if (a) { const f = this._acts[+a.dataset.act]; if (f) f(); if (window.innerWidth < 760) this.toggle(false); return; }
      const c = e.target.closest('[data-q]'); if (c) { this.ask(c.dataset.q); return; }
      if (e.target.closest('a[href^="#"]') && window.innerWidth < 760) this.toggle(false);
    };
    p.querySelector('#ai-mic').onclick = () => this.listen();
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && this.open && !UI._stack.length) this.toggle(false); });
    UI.icons();
  },
  toggle(v) {
    this.open = v; const p = document.getElementById('ai-panel'); p.classList.toggle('hidden', !v); document.getElementById('ai-btn').classList.toggle('hidden', v);
    document.getElementById('app').classList.toggle('ai-open', v);
    if (v) { this.draw(); setTimeout(() => { if (window.innerWidth >= 760) p.querySelector('#ai-q').focus(); }, 50); }
  },
  _acts: [],
  draw() {
    const box = document.getElementById('ai-msgs'); let h = this.hist(); this._acts = [];
    if (!h.length) { const a = this.isClient() ? this.answer('hello') : this.help(); h = [{ r: 'bot', html: a.html, at: Date.now() }]; this.save(h); }
    box.innerHTML = h.map(m => m.r === 'me' ? `<div class="ai-m me"><div>${esc(m.text)}</div></div>` : `<div class="ai-m bot"><span class="ai-av"><i data-lucide="sparkles"></i></span><div>${m.html}${(m.acts || []).length ? `<div class="ai-acts">${m.acts.map(x => x.h ? `<a class="btn btn-sm btn-outline" href="${x.h}">${esc(x.l)}</a>` : `<button class="btn btn-sm btn-outline" data-act="${this._acts.push(this.fnFor(x)) - 1}">${esc(x.l)}</button>`).join('')}</div>` : ''}</div></div>`).join('');
    const last = [...h].reverse().find(m => m.r === 'bot'), chips = (last && last.chips && last.chips.length ? last.chips : []).concat(this.chips()).filter((x, i, a) => a.indexOf(x) === i).slice(0, 14);
    document.getElementById('ai-chips').innerHTML = chips.map(c => `<button type="button" data-q="${esc(c)}">${esc(c)}</button>`).join('');
    UI.icons(); box.scrollTop = box.scrollHeight;
  },
  /* stored actions can't keep functions: keep a registry by question text */
  fnFor(x) { return x.fn || (() => { const a = this._live && this._live[x.l]; if (a) a(); }); },
  async ask(q) {
    q = String(q || '').trim(); if (!q || this.busy) return; this.busy = true;
    const h = this.hist(); h.push({ r: 'me', text: q, at: Date.now() }); this.save(h); this.draw();
    const box = document.getElementById('ai-msgs'); box.insertAdjacentHTML('beforeend', '<div class="ai-m bot typing"><span class="ai-av"><i data-lucide="sparkles"></i></span><div><i></i><i></i><i></i></div></div>'); UI.icons(); box.scrollTop = box.scrollHeight;
    await new Promise(r => setTimeout(r, 350));
    let a = null;
    try { a = this.answer(q); } catch (e) { console.error(e); a = this.A('Maaf kijiye, jawab nikalte waqt error aaya: ' + esc(e.message)); }
    if (!a) { try { a = await this.remote(q); } catch (e) { a = this.A('AI backend se jawab nahi aaya: ' + esc(e.message)); } }
    if (!a) a = this.A('Ye sawaal mujhe samajh nahi aaya 🤔. Aise poochiye: <i>"kal ki hearings"</i>, <i>"Ramesh ki fees"</i>, <i>"CS/124/2025 ka status"</i>, <i>"is mahine ki report"</i>.', 'Ye sawaal samajh nahi aaya. Neeche diye sawaal try kariye.');
    this._live = Object.fromEntries((a.actions || []).filter(x => x.fn).map(x => [x.l, x.fn]));
    const h2 = this.hist(); h2.push({ r: 'bot', html: a.html, acts: (a.actions || []).map(x => ({ l: x.l, h: x.h })), chips: a.chips || [], at: Date.now() }); this.save(h2);
    this.busy = false; this.draw();
    if (this.speak) this.say(a.text);
  },
  say(text) {
    try {
      if (!('speechSynthesis' in window)) return; speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(String(text || '').replace(/₹/g, 'rupees ').replace(/[*_✅⏳📊💰💼📁👤🧑‍💼💬📚📄📈⚖️📝📅📞🙏👋🤔⚠️]/gu, '').slice(0, 600));
      u.lang = this.lang; const v = speechSynthesis.getVoices().find(x => x.lang === this.lang) || speechSynthesis.getVoices().find(x => /en-IN|hi-IN/.test(x.lang)); if (v) u.voice = v; u.rate = 1;
      speechSynthesis.speak(u);
    } catch (e) { /* ignore */ }
  },
  listen() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition, mic = document.getElementById('ai-mic'), inp = document.getElementById('ai-q');
    if (!SR) return UI.toast('Is browser me voice input nahi hai. Chrome / Edge use karein.', 'warning');
    if (this.rec) { try { this.rec.stop(); } catch (e) { /* ignore */ } return; }
    const r = new SR(); this.rec = r; r.lang = this.lang; r.interimResults = true; r.maxAlternatives = 1;
    mic.classList.add('rec'); inp.placeholder = 'Boliye… sun raha hoon 🎤'; let final = '';
    r.onresult = e => { let t = ''; for (let i = e.resultIndex; i < e.results.length; i++) { t += e.results[i][0].transcript; if (e.results[i].isFinal) final = t; } inp.value = t; };
    r.onerror = e => { UI.toast(e.error === 'not-allowed' ? 'Microphone ki permission dijiye.' : e.error === 'network' ? 'Voice ke liye internet chahiye.' : 'Voice error: ' + e.error, 'warning'); };
    r.onend = () => { this.rec = null; mic.classList.remove('rec'); inp.placeholder = "Poochiye… jaise 'kal ki hearings'"; const q = (final || inp.value).trim(); if (q) { inp.value = ''; if (!this.speak && 'speechSynthesis' in window) { this.speak = true; const s = document.getElementById('ai-spk'); s.innerHTML = '<i data-lucide="volume-2"></i>'; s.classList.add('on'); UI.icons(); } this.ask(q); } };
    try { r.start(); } catch (e) { this.rec = null; mic.classList.remove('rec'); UI.toast('Voice start nahi ho paya: ' + e.message, 'error'); }
  }
};
(function () {
  const base = App.start.bind(App);
  App.start = function () { base(); try { Assist.mount(); } catch (e) { console.error('assistant', e); } };
  DEFAULT_SETTINGS.aiBackendUrl = '';
})();
