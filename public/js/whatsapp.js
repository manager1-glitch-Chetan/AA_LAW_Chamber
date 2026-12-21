'use strict';
/* WhatsApp module – integration-READY.
   - No Meta credentials live in this front end.
   - "Open in WhatsApp" uses a standard wa.me click-to-chat link (staff press send manually).
   - "Send via backend" POSTs to YOUR secure backend URL (Settings below), which must call the Meta WhatsApp Cloud API. */
const WA = {
  phone(c) { let p = String((c && c.mobile) || '').replace(/\D/g, ''); if (p.length === 10) p = getSettings().prefs.countryCode + p; return p; },
  vars(o) {
    const c = Q.client(o.clientId) || {}, cs = o.caseId ? Q.case(o.caseId) : null, inv = o.invoiceId ? DB.find('invoices', o.invoiceId) : null, doc = o.docId ? DB.find('documents', o.docId) : null;
    const clientOut = round2(DB.all('invoices').filter(i => i.clientId === c.id).reduce((s, i) => s + Inv.outstanding(i), 0));
    return { client: c.name || '', caseNo: cs ? cs.caseNo : '', caseTitle: cs ? cs.title : '', date: cs && cs.nextHearing ? fmtDate(cs.nextHearing) : 'to be intimated', court: cs ? cs.court : '', purpose: cs && cs.nextHearingPurpose ? cs.nextHearingPurpose : 'as listed', status: cs ? cs.status : '', amount: fmtINR(inv ? Inv.outstanding(inv) : clientOut), invoiceNo: inv ? inv.number : '', invoiceDate: inv ? fmtDate(inv.date) : '', total: inv ? fmtINR(inv.total) : '', docName: doc ? doc.name : '', firm: getSettings().firm.name };
  },
  render(key, o) { const t = getSettings().waTemplates[key]; return t ? t.text.replace(/\{(\w+)\}/g, (m, k) => { const v = WA.vars(o)[k]; return v === undefined ? m : v; }) : ''; },
  log(o, text, status, extra) { const m = DB.insert('messages', Object.assign({ clientId: o.clientId, caseId: o.caseId || '', template: o.template, text, status, channel: 'wa.me', at: new Date().toISOString(), by: Auth.user.name }, extra || {})); Log('Record Created', 'whatsapp', m.id, `${status}: ${Q.clientName(o.clientId)}`, o.caseId); return m; },
  compose(d = {}) {
    if (!guard('whatsapp', 'create')) return; const tpl = getSettings().waTemplates;
    const refresh = ctx => { const o = { clientId: ctx.get('clientId'), caseId: ctx.get('caseId'), invoiceId: ctx.get('invoiceId'), docId: ctx.get('docId') }; if (o.clientId) ctx.set('message', WA.render(ctx.get('template'), o)); };
    const invOpts = cid => DB.all('invoices').filter(i => !cid || i.clientId === cid).filter(i => !['Draft', 'Cancelled'].includes(i.status)).map(i => ({ v: i.id, l: `${i.number} · O/S ${fmtINR(Inv.outstanding(i))}` }));
    const docOpts = cs => Documents.latest().filter(x => !cs || x.caseId === cs).map(x => ({ v: x.id, l: x.name }));
    UI.formModal({
      title: 'Compose WhatsApp message', size: 'lg', saveLabel: 'Open in WhatsApp', extra: [{ id: 'api', label: 'Send via backend', cls: 'btn-gold' }],
      values: Object.assign({ template: 'hearing_reminder' }, d),
      fields: [{ name: 'clientId', label: 'Client', type: 'search', options: Opt.clients(), required: true }, { name: 'caseId', label: 'Linked case', type: 'search', options: Opt.cases(d.clientId) }, { name: 'template', label: 'Message template', type: 'select', options: Object.entries(tpl).map(([k, t]) => ({ v: k, l: t.name })), required: true, placeholder: false },
        { name: 'invoiceId', label: 'Invoice (for payment / invoice templates)', type: 'select', options: invOpts(d.clientId) }, { name: 'docId', label: 'Document (for document sharing)', type: 'select', options: docOpts(d.caseId), hint: 'Documents cannot be attached through a wa.me link – the backend / staff must attach the file.' },
        { name: 'message', label: 'Message (editable)', type: 'textarea', rows: 5, required: true, full: true }],
      onOpen: refresh,
      onChange: (n, ctx) => {
        if (n === 'clientId') { const cid = ctx.get('clientId'); ctx.setOptions('caseId', Opt.cases(cid)); ctx.setOptions('invoiceId', invOpts(cid)); }
        if (n === 'caseId') { const c = Q.case(ctx.get('caseId')); if (c) { ctx.set('clientId', c.clientId); ctx.setOptions('invoiceId', invOpts(c.clientId)); } ctx.setOptions('docId', docOpts(ctx.get('caseId'))); }
        if (['clientId', 'caseId', 'template', 'invoiceId', 'docId'].includes(n)) refresh(ctx);
      },
      onSave: async (v, ctx, extra) => {
        const c = Q.client(v.clientId), ph = WA.phone(c); if (!ph) throw new Error('This client has no mobile number.');
        if (extra === 'api') {
          const url = getSettings().waBackendUrl; if (!url) return UI.toast('Backend not configured. Add your secure backend URL under WhatsApp → Integration Setup. (Meta credentials must live only on that backend.)', 'warning') || false;
          let st = 'Sent to backend', mid = '', msg = ''; try { const r = await fetch(url.replace(/\/$/, '') + '/send', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ to: ph, template: v.template, text: v.message, clientId: v.clientId, caseId: v.caseId, invoiceId: v.invoiceId }) }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status); mid = j.messageId || ''; st = j.status ? 'Sent to backend – ' + j.status : st; } catch (e) { st = 'Backend error'; msg = e.message; }
          WA.log(v, v.message, st, { channel: 'backend', messageId: mid, error: msg }); if (st === 'Backend error') { UI.toast('Backend error: ' + msg, 'error'); } else UI.toast('Message handed to backend'); Router.resolve(); return;
        }
        window.open('https://wa.me/' + ph + '?text=' + encodeURIComponent(v.message), '_blank', 'noopener');
        WA.log(v, v.message, 'Prepared (manual WhatsApp)'); UI.toast('WhatsApp opened – press send there. Logged as "Prepared".'); Router.resolve();
      }
    });
  },
  historyList(host, scope = {}) {
    host.innerHTML = '<div class="card flush"><div id="wh"></div></div>';
    UI.table(host.querySelector('#wh'), {
      module: 'whatsapp', csvName: 'whatsapp-log', title: 'Communication history', rows: () => DB.all('messages').filter(m => (!scope.clientId || m.clientId === scope.clientId) && (!scope.caseId || m.caseId === scope.caseId)).sort((a, b) => b.at.localeCompare(a.at)),
      filters: scope.clientId ? [{ k: 'status', l: 'Status' }] : [{ k: 'status', l: 'Status' }, { k: 'template', l: 'Templates', get: r => (getSettings().waTemplates[r.template] || {}).name }], searchExtra: r => Q.clientName(r.clientId),
      toolbar: can('whatsapp', 'create') ? UI.btn('New message', 'plus', 'data-newmsg', 'btn-gold btn-sm') : '',
      cols: [{ k: 'at', l: 'Date & time', csv: r => r.at, fmt: r => fmtDateTime(r.at) }, ...(scope.clientId ? [] : [{ k: 'clientId', l: 'Client', csv: r => Q.clientName(r.clientId), fmt: r => esc(Q.clientName(r.clientId)) }]), { k: 'caseId', l: 'Case', csv: r => Q.caseNo(r.caseId), fmt: r => r.caseId ? `<a href="#/case/${r.caseId}">${esc(Q.caseNo(r.caseId))}</a>` : '—' },
        { k: 'template', l: 'Template', csv: r => (getSettings().waTemplates[r.template] || {}).name, fmt: r => esc((getSettings().waTemplates[r.template] || {}).name || r.template) }, { k: 'text', l: 'Message', fmt: r => `<span title="${esc(r.text)}">${esc(r.text.slice(0, 70))}${r.text.length > 70 ? '…' : ''}</span>` }, { k: 'status', l: 'Status', fmt: r => UI.badge(r.status) }, { k: 'by', l: 'By' }],
      actions: r => (r.messageId && getSettings().waBackendUrl ? UI.iconBtn('refresh-cw', 'Refresh delivery status from backend', `data-act="st" data-id="${r.id}"`) : '') + UI.iconBtn('eye', 'View message', `data-act="view" data-id="${r.id}"`),
      onAction: async (a, id, r) => {
        if (a === 'view') return UI.modal({ title: 'Message to ' + esc(Q.clientName(r.clientId)), size: 'md', body: `<div class="preview-box">${esc(r.text)}</div><p class="muted small">${esc(r.status)} · ${fmtDateTime(r.at)} · ${esc(r.by)}${r.error ? ' · ' + esc(r.error) : ''}</p>`, footer: '<button class="btn btn-primary" data-close>Close</button>' });
        try { const j = await (await fetch(getSettings().waBackendUrl.replace(/\/$/, '') + '/status/' + encodeURIComponent(r.messageId))).json(); DB.update('messages', id, { status: 'Sent to backend – ' + (j.status || 'unknown') }); UI.toast('Status updated'); Router.resolve(); } catch (e) { UI.toast('Could not fetch status: ' + e.message, 'error'); }
      },
      empty: { icon: 'message-circle', title: 'No messages yet', text: 'Messages you prepare appear here.' }
    });
    host.querySelectorAll('[data-newmsg]').forEach(b => b.onclick = () => WA.compose(scope));
  }
};
Router.register('whatsapp', host => {
  host.innerHTML = UI.pageHead('WhatsApp Integration', 'Chat inbox, quick replies aur bulk reminders – WhatsApp ek click me', can('whatsapp', 'create') ? UI.btn('Compose message', 'plus', 'id="wa-new"', 'btn-gold') : '') + '<div id="wa-tabs"></div>';
  const n = host.querySelector('#wa-new'); if (n) n.onclick = () => WA.compose();
  UI.tabs(host.querySelector('#wa-tabs'), [
    { id: 'inbox', label: 'Inbox', icon: 'messages-square', render: b => { WAPro.Inbox.build(b); } },
    { id: 'bulk', label: 'Aaj ke Reminders', icon: 'bell-ring', render: b => { WAPro.Bulk.build(b); UI.icons(); } },
    {
      id: 'dir', label: 'Client Directory', icon: 'contact', render: b => {
        b.innerHTML = '<div class="card flush"><div id="wd"></div></div>';
        UI.table(b.querySelector('#wd'), {
          module: 'whatsapp', csvName: 'client-contacts', title: 'Client contact directory', rows: () => DB.all('clients').filter(c => c.status === 'Active'), filters: [{ k: 'advocate', l: 'Advocates' }],
          cols: [{ k: 'name', l: 'Client', fmt: r => `<a href="#/client/${r.id}"><b>${esc(r.name)}</b></a><div class="idc">${r.id}</div>` }, { k: 'mobile', l: 'WhatsApp number', fmt: r => esc(WA.phone(r) ? '+' + WA.phone(r) : '—'), csv: r => WA.phone(r) }, { k: 'city', l: 'City' }, { k: 'advocate', l: 'Advocate' },
            { k: 'last', l: 'Last message', csv: r => (DB.all('messages').filter(m => m.clientId === r.id).sort((a, c) => c.at.localeCompare(a.at))[0] || {}).at, fmt: r => { const m = DB.all('messages').filter(x => x.clientId === r.id).sort((a, c) => c.at.localeCompare(a.at))[0]; return m ? fmtDate(m.at.slice(0, 10)) : '—'; } }],
          actions: r => can('whatsapp', 'create') ? UI.iconBtn('message-circle', 'Send message', `data-act="msg" data-id="${r.id}"`) : '', onAction: (a, id) => WA.compose({ clientId: id })
        });
      }
    },
    { id: 'log', label: 'Message Log', icon: 'history', render: b => WA.historyList(b) },
    {
      id: 'tpl', label: 'Templates', icon: 'file-text', render: b => {
        const t = getSettings().waTemplates;
        b.innerHTML = `<div class="callout info small">Placeholders: <code>{client} {caseNo} {caseTitle} {date} {court} {purpose} {status} {amount} {invoiceNo} {invoiceDate} {total} {docName} {firm}</code>. For business-initiated messages, Meta requires templates to be pre-approved in your WhatsApp Business account.</div><div class="grid g2">${Object.entries(t).map(([k, x]) => `<div class="card"><div class="card-h"><h3>${esc(x.name)}</h3>${can('whatsapp', 'edit') ? UI.iconBtn('pencil', 'Edit template', `data-et="${k}"`) : ''}</div><div class="card-b"><div class="preview-box">${esc(x.text)}</div></div></div>`).join('')}</div>`; UI.icons();
        b.querySelectorAll('[data-et]').forEach(x => x.onclick = () => { const k = x.dataset.et; UI.formModal({ title: 'Edit template – ' + esc(t[k].name), size: 'md', fields: [{ name: 'text', label: 'Template text', type: 'textarea', rows: 5, required: true, full: true }], values: { text: t[k].text }, onSave: v => { t[k].text = v.text; saveSettings(); Log('Record Updated', 'whatsapp', k, 'Template edited'); UI.toast('Template saved'); Router.resolve(); } }); });
      }
    },
    {
      id: 'setup', label: 'Integration Setup', icon: 'plug', render: b => {
        const url = getSettings().waBackendUrl;
        b.innerHTML = `<div class="callout warn"><b>Not connected.</b> Automatic sending is available only after you deploy a secure backend. This prototype never stores or sends Meta API credentials.</div><div class="grid g2"><div class="card"><div class="card-h"><h3>Backend endpoint</h3></div><div class="card-b" id="wa-form"></div></div>
          <div class="card"><div class="card-h"><h3>How it works</h3></div><div class="card-b small"><ol><li>Create a Meta WhatsApp Business app and approve your message templates.</li><li>Deploy a backend (e.g. Supabase Edge Function) that holds the access token and calls the <b>WhatsApp Cloud API</b>.</li><li>Expose <code>POST /send</code> (body: <code>to, template, text, clientId, caseId, invoiceId</code> → <code>{status, messageId}</code>) and optionally <code>GET /status/:id</code>.</li><li>Enter the backend URL here. The <b>Send via backend</b> button then works.</li></ol><p class="muted">Until then, <b>Open in WhatsApp</b> opens a click-to-chat link and logs the message as "Prepared".</p></div></div></div>`;
        inlineForm(b.querySelector('#wa-form'), [{ name: 'url', label: 'Secure backend base URL', placeholder: 'https://your-backend.example.com', full: true, hint: 'Must be HTTPS and must send CORS headers allowing this app.', validate: v => !v || /^https:\/\//.test(v) ? '' : 'Use an https:// URL' }], { url }, v => { if (!can('whatsapp', 'edit')) return UI.toast('You do not have permission.', 'error'); getSettings().waBackendUrl = v.url; saveSettings(); Log('Record Updated', 'whatsapp', 'setup', 'Backend URL ' + (v.url ? 'set' : 'cleared')); UI.toast('Saved'); }, 'Save endpoint');
      }
    }
  ], { key: 'whatsapp' });
});
