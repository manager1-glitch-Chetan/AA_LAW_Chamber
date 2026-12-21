'use strict';
/* Quotations / costing – fee estimate for a client or prospect, print / PDF / WhatsApp, status tracking */
const Qt = {
  PRESETS: [['Professional fee', true], ['Consultation fee', true], ['Documentation / drafting fee', true], ['Court fee (estimate)', false], ['Other expenses (estimate)', false]],
  calc(q) {
    let tx = 0, nt = 0; (q.items || []).forEach(i => { const a = round2(num(i.qty) * num(i.rate)); if (i.taxable) tx += a; else nt += a; });
    const disc = Math.min(num(q.discount), tx), net = round2(tx - disc), rate = num(q.taxRate), tax = round2(net * rate / 100);
    return { taxable: round2(tx), nonTaxable: round2(nt), disc: round2(disc), net, tax, rate, total: round2(net + tax + nt) };
  },
  eff(q) { return ['Draft', 'Sent'].includes(q.status) && q.validUntil && q.validUntil < todayStr() ? 'Expired' : q.status; },
  party(q) { const c = q.clientId ? Q.client(q.clientId) : null; return c ? { name: c.name, mobile: c.mobile, email: c.email, address: [c.address, c.city].filter(Boolean).join(', '), id: c.id } : { name: q.prospectName, mobile: q.prospectMobile, email: q.prospectEmail, address: '', id: '' }; },
  hist(q, action, note) { return (q.history || []).concat([{ action, note: note || '', by: Auth.user.name, at: new Date().toISOString() }]); },

  form(id, copyFrom) {
    if (!guard('quotations', id ? 'edit' : 'create')) return;
    const ex = id ? DB.find('quotations', id) : null, src = ex || (copyFrom ? DB.find('quotations', copyFrom) : null), s = getSettings();
    if (ex && !['Draft', 'Sent'].includes(ex.status)) return UI.toast(`A ${ex.status.toLowerCase()} quotation cannot be edited. Duplicate it instead.`, 'warning');
    const vals = src ? Object.assign({}, src, { date: ex ? src.date : todayStr(), validUntil: ex ? src.validUntil : addDays(todayStr(), 15) }) : { date: todayStr(), validUntil: addDays(todayStr(), 15), terms: s.quotationTerms, advocate: (Auth.user.role.includes('Advocate') ? Auth.user.name : ''), discount: 0 };
    const fields = [{ section: 'Quotation for' },
      { name: 'clientId', label: 'Existing client', type: 'search', options: Opt.clients(), hint: 'Leave empty for a new prospect and fill the details below.' }, { name: 'caseId', label: 'Linked case (optional)', type: 'search', options: Opt.cases(vals.clientId) },
      { name: 'prospectName', label: 'Prospect name' }, { name: 'prospectMobile', label: 'Prospect mobile', type: 'tel' }, { name: 'prospectEmail', label: 'Prospect email', type: 'email' },
      { section: 'Details' }, { name: 'subject', label: 'Matter / service', required: true, full: true, placeholder: 'e.g. Recovery suit – drafting and appearance' },
      { name: 'date', label: 'Quotation date', type: 'date', required: true }, { name: 'validUntil', label: 'Valid until', type: 'date', required: true, validate: (v, a) => v && a.date && v < a.date ? 'Cannot be before the quotation date' : '' },
      { name: 'advocate', label: 'Advocate', type: 'select', options: Opt.master('advocates') }];
    const taxOn = s.tax.enabled, items0 = (src && src.items) || [];
    const m = UI.modal({
      title: ex ? `Edit quotation ${esc(ex.number)}` : 'New quotation', size: 'xl',
      body: `<form class="form-grid" novalidate>${fields.map(f => UI.fieldHtml(f, vals[f.name])).join('')}
        <div class="field full"><label>Cost items</label><div class="qi-wrap"><table class="qi"><thead><tr><th>Description</th><th>Qty</th><th>Rate (₹)</th>${taxOn ? `<th title="Subject to ${esc(s.tax.label)}">${esc(s.tax.label)}</th>` : ''}<th class="r">Amount</th><th></th></tr></thead><tbody id="qi-body"></tbody></table></div>
          <div class="qi-add"><span class="muted small">Quick add:</span>${this.PRESETS.map((p, i) => `<button type="button" class="btn btn-outline btn-sm" data-preset="${i}">+ ${esc(p[0])}</button>`).join('')}<button type="button" class="btn btn-outline btn-sm" data-preset="-1"><i data-lucide="plus"></i> Custom line</button></div>
          <small class="field-error" id="qi-err"></small></div>
        ${[{ name: 'discount', label: 'Discount on fees (₹)', type: 'number', min: 0, step: '0.01' }].map(f => UI.fieldHtml(f, vals.discount)).join('')}
        <div class="field"><label>Totals</label><div class="totals-box" id="qi-tot"></div></div>
        ${[{ name: 'terms', label: 'Terms & conditions', type: 'textarea', rows: 5, full: true }, { name: 'notes', label: 'Internal notes (not printed)', type: 'textarea', rows: 2, full: true }].map(f => UI.fieldHtml(f, vals[f.name])).join('')}</form>`,
      footer: `<button type="button" class="btn btn-outline" data-close>Cancel</button><button type="button" class="btn btn-primary" id="qt-save">${ex ? 'Save changes' : 'Save quotation'}</button>`
    });
    const el = m.el, form = el.querySelector('form'), body = el.querySelector('#qi-body'); form.addEventListener('submit', e => e.preventDefault());
    const addRow = (it = {}) => {
      const tr = document.createElement('tr');
      tr.innerHTML = `<td><input class="input qd" placeholder="Description" value="${esc(it.desc || '')}"></td><td><input class="input qq" type="number" min="0" step="1" value="${it.qty ?? 1}" style="width:70px"></td><td><input class="input qr" type="number" min="0" step="0.01" value="${it.rate ?? ''}" style="width:120px"></td>${taxOn ? `<td style="text-align:center"><input class="qt" type="checkbox" ${it.taxable !== false && it.taxable !== undefined ? 'checked' : (it.taxable === undefined ? 'checked' : '')}></td>` : ''}<td class="r qa nowrap">₹0.00</td><td><button type="button" class="btn-icon danger" data-del title="Remove"><i data-lucide="trash-2"></i></button></td>`;
      body.appendChild(tr); UI.icons(); recalc(); return tr;
    };
    const read = () => [...body.querySelectorAll('tr')].map(tr => ({ desc: tr.querySelector('.qd').value.trim(), qty: num(tr.querySelector('.qq').value), rate: num(tr.querySelector('.qr').value), taxable: taxOn ? tr.querySelector('.qt').checked : false }));
    const draft = () => ({ items: read(), discount: num(form.querySelector('#f_discount').value), taxRate: ex ? ex.taxRate : (taxOn ? s.tax.rate : 0) });
    function recalc() {
      body.querySelectorAll('tr').forEach(tr => { tr.querySelector('.qa').textContent = fmtINR(round2(num(tr.querySelector('.qq').value) * num(tr.querySelector('.qr').value))); });
      const d = draft(), c = Qt.calc(d);
      el.querySelector('#qi-tot').innerHTML = `<div><span>Fees subject to ${esc(s.tax.label)}</span><b>${fmtINR(c.taxable)}</b></div>${c.disc ? `<div><span>Discount</span><b>− ${fmtINR(c.disc)}</b></div>` : ''}${taxOn ? `<div><span>${esc(s.tax.label)} @ ${c.rate}%</span><b>${fmtINR(c.tax)}</b></div>` : ''}<div><span>Expenses (not taxed)</span><b>${fmtINR(c.nonTaxable)}</b></div><div class="gt"><span>Total estimate</span><b>${fmtINR(c.total)}</b></div>`;
    }
    form.addEventListener('input', recalc); form.addEventListener('change', recalc);
    body.addEventListener('click', e => { const d = e.target.closest('[data-del]'); if (d) { d.closest('tr').remove(); recalc(); } });
    el.querySelector('.qi-add').addEventListener('click', e => { const b = e.target.closest('[data-preset]'); if (!b) return; const i = +b.dataset.preset; const tr = addRow(i < 0 ? { taxable: true } : { desc: this.PRESETS[i][0], taxable: this.PRESETS[i][1] }); tr.querySelector(i < 0 ? '.qd' : '.qr').focus(); });
    form.querySelector('#f_clientId').addEventListener('change', () => { const cid = (Opt.clients().find(o => o.l === form.querySelector('#f_clientId').value) || {}).v; const dl = form.querySelector('#dl_caseId'); if (dl) dl.innerHTML = Opt.cases(cid).map(o => `<option value="${esc(o.l)}"></option>`).join(''); });
    (items0.length ? items0 : this.PRESETS.slice(0, 1).map(p => ({ desc: p[0], taxable: p[1], rate: '' }))).forEach(addRow); recalc();
    el.querySelector('#qt-save').onclick = () => {
      const v = UI.collect(form, fields.filter(f => !f.section)); if (!v) return;
      const err = el.querySelector('#qi-err'); err.textContent = ''; const items = read().filter(i => i.desc || i.rate);
      if (!v.clientId && !(v.prospectName || '').trim()) { err.textContent = ''; return UI.toast('Choose a client or enter the prospect name.', 'error'); }
      if (!items.length || items.some(i => !i.desc)) { err.textContent = 'Every line needs a description, and at least one line is required.'; return; }
      if (items.some(i => i.rate <= 0 || i.qty <= 0)) { err.textContent = 'Quantity and rate must be greater than zero.'; return; }
      const d = draft(); d.items = items; const c = this.calc(d);
      const rec = { clientId: v.clientId || '', caseId: v.caseId || '', prospectName: v.clientId ? '' : v.prospectName.trim(), prospectMobile: v.clientId ? '' : v.prospectMobile || '', prospectEmail: v.clientId ? '' : v.prospectEmail || '', subject: v.subject, date: v.date, validUntil: v.validUntil, advocate: v.advocate || '',
        items, discount: c.disc, taxRate: d.taxRate, taxLabel: s.tax.label, total: c.total, terms: form.querySelector('#f_terms').value, notes: form.querySelector('#f_notes').value };
      if (ex) { DB.update('quotations', ex.id, Object.assign(rec, { history: this.hist(ex, 'Edited') })); Log('Record Updated', 'quotations', ex.id, ex.number); UI.toast('Quotation updated'); }
      else { rec.number = fmtNumber(s.quotationFormat, DB.nextSeq('quotationSeq'), v.date); rec.status = 'Draft'; rec.history = [{ action: 'Created', by: Auth.user.name, at: new Date().toISOString() }]; const q = DB.insert('quotations', rec); Log('Record Created', 'quotations', q.id, q.number); UI.toast('Quotation ' + q.number + ' created'); }
      m.close(); if (location.hash.startsWith('#/quotations')) Router.resolve(); else location.hash = '#/quotations';
    };
  },
  sheetHtml(q) {
    const f = getSettings().firm, c = this.calc(q), p = this.party(q), cs = q.caseId ? Q.case(q.caseId) : null, st = this.eff(q), taxOn = num(q.taxRate) > 0;
    const stamp = { Accepted: '#15803d', Rejected: '#b91c1c', Expired: '#64748b', Draft: '#64748b' }[st];
    const row = (l, v, cls) => `<tr class="${cls || ''}"><td colspan="${taxOn ? 5 : 4}" class="r">${l}</td><td class="r">${fmtINR(v)}</td></tr>`;
    return `<div class="inv-head"><div style="display:flex;align-items:center">${logoPlate(f)}<div><div class="inv-title">${esc(f.name)}</div><div class="muted" style="white-space:pre-line">${esc(f.address)}</div><div class="muted">${[f.phone && 'Tel: ' + esc(f.phone), f.email && esc(f.email)].filter(Boolean).join(' · ')}</div><div class="muted">${[f.gstin && 'GSTIN: ' + esc(f.gstin), f.pan && 'PAN: ' + esc(f.pan)].filter(Boolean).join(' · ')}</div></div></div>
      <div style="text-align:right"><div class="inv-title gold">QUOTATION</div><div><b>${esc(q.number)}</b></div><div>Date: ${fmtDate(q.date)}</div><div>Valid until: ${fmtDate(q.validUntil)}</div>${stamp ? `<div class="stamp" style="color:${stamp};border-color:${stamp}">${esc(st.toUpperCase())}</div>` : ''}</div></div>
      <div class="grid2"><div class="box"><b>Quotation for</b><br>${esc(p.name)}${p.id ? ` <span class="muted">(${esc(p.id)})</span>` : ''}<br><span class="muted">${p.address ? esc(p.address) + '<br>' : ''}${p.mobile ? 'Mobile: ' + esc(p.mobile) : ''}${p.email ? ' · ' + esc(p.email) : ''}</span></div>
      <div class="box"><b>Subject</b><br>${esc(q.subject)}<br><span class="muted">${cs ? esc(cs.caseNo) + ' · ' + esc(cs.court) + '<br>' : ''}${q.advocate ? 'Advocate: ' + esc(q.advocate) : ''}</span></div></div>
      <table><thead><tr><th>#</th><th>Description</th><th class="r">Qty</th><th class="r">Rate</th>${taxOn ? `<th>${esc(q.taxLabel || 'Tax')}</th>` : ''}<th class="r">Amount</th></tr></thead><tbody>
      ${q.items.map((i, n) => `<tr><td>${n + 1}</td><td>${esc(i.desc)}</td><td class="r">${i.qty}</td><td class="r">${fmtINR(i.rate)}</td>${taxOn ? `<td>${i.taxable ? 'Yes' : 'No'}</td>` : ''}<td class="r">${fmtINR(round2(i.qty * i.rate))}</td></tr>`).join('')}
      ${c.disc ? row('Less: discount', -c.disc) : ''}${taxOn ? row(`${esc(q.taxLabel || 'Tax')} @ ${c.rate}% on ${fmtINR(c.net)}`, c.tax) : ''}${row('<b>Total estimate</b>', c.total, 'total')}</tbody></table>
      <p><b>In words:</b> ${amountInWords(c.total)}</p>
      ${q.terms ? `<div class="box"><b>Terms &amp; conditions</b><div style="white-space:pre-line;margin-top:4px">${esc(q.terms)}</div></div>` : ''}
      <div class="sign"><div>${esc(f.proprietor || 'Authorized Signatory')}<br><span class="muted">${esc(f.name)}</span></div></div>
      <p class="muted small" style="margin-top:14px">This is a quotation (estimate), not a tax invoice. Amounts for court fees and expenses are estimates and are billed at actuals.</p>`;
  },
  async setStatus(id, status) {
    if (!guard('quotations', 'edit')) return; const q = DB.find('quotations', id);
    if (['Accepted', 'Rejected'].includes(status) && !await UI.confirm(`Mark quotation <b>${esc(q.number)}</b> as ${status.toLowerCase()}?`, { ok: 'Yes, mark ' + status.toLowerCase() })) return;
    DB.update('quotations', id, { status, history: this.hist(q, 'Marked ' + status.toLowerCase()) }); Log('Record Updated', 'quotations', id, status); UI.toast('Quotation marked ' + status.toLowerCase()); Router.resolve();
  },
  whatsapp(q) {
    if (!guard('whatsapp', 'create')) return; const p = this.party(q), ph = WA.phone(p), c = this.calc(q), f = getSettings().firm;
    if (!ph) return UI.toast('No mobile number for this client / prospect.', 'error');
    const text = `Dear ${p.name}, please find our quotation ${q.number} dated ${fmtDate(q.date)} for ${q.subject}. Estimated total: ${fmtINR(c.total)} (valid until ${fmtDate(q.validUntil)}). Kindly confirm to proceed. – ${f.name}`;
    window.open('https://wa.me/' + ph + '?text=' + encodeURIComponent(text), '_blank', 'noopener');
    if (q.clientId) WA.log({ clientId: q.clientId, caseId: q.caseId, template: 'quotation' }, text, 'Prepared (manual WhatsApp)');
    if (q.status === 'Draft') DB.update('quotations', q.id, { status: 'Sent', history: this.hist(q, 'Shared via WhatsApp (marked Sent)') });
    UI.toast('WhatsApp opened – press send there.'); Router.resolve();
  },
  async remove(id) {
    if (!guard('quotations', 'delete')) return; const q = DB.find('quotations', id); if (q.status !== 'Draft') return UI.toast('Only draft quotations can be deleted.', 'error');
    if (!await UI.confirm(`Delete draft quotation <b>${esc(q.number)}</b>?`, { title: 'Delete quotation', ok: 'Delete', danger: true })) return;
    DB.remove('quotations', id); Log('Record Deleted', 'quotations', id, q.number); UI.toast('Quotation deleted'); Router.resolve();
  },
  view(id) {
    const q = DB.find('quotations', id); if (!q) return UI.toast('Quotation not found', 'error'); const st = this.eff(q), open = ['Draft', 'Sent'].includes(q.status), can_e = can('quotations', 'edit');
    const m = UI.modal({
      title: `Quotation ${esc(q.number)} ${UI.badge(st)}`, size: 'xl',
      footer: `<button class="btn btn-outline" data-close>Close</button>${can('whatsapp', 'create') ? UI.btn('WhatsApp', 'message-circle', 'id="q-wa"') : ''}${UI.btn('Print', 'printer', 'id="q-pr"')}${UI.btn('Download PDF', 'file-down', 'id="q-pdf"')}
        ${can_e && open ? UI.btn('Edit', 'pencil', 'id="q-ed"') : ''}${can('quotations', 'create') ? UI.btn('Duplicate', 'copy', 'id="q-cp"') : ''}${can_e && q.status === 'Draft' ? UI.btn('Mark sent', 'send', 'id="q-sent"', 'btn-primary') : ''}${can_e && open ? UI.btn('Accepted', 'check', 'id="q-acc"', 'btn-green') + UI.btn('Rejected', 'x', 'id="q-rej"', 'btn-danger') : ''}`,
      body: `<div class="invoice-sheet">${this.sheetHtml(q)}</div>${q.notes ? `<div class="callout warn" style="margin-top:12px"><b>Internal note:</b> ${esc(q.notes)}</div>` : ''}<div class="card" style="margin-top:14px"><div class="card-h"><h3>History</h3></div><div class="card-b"><div class="timeline">${(q.history || []).slice().reverse().map(h => `<div class="tl-i"><b>${esc(h.action)}</b>${h.note ? ' – ' + esc(h.note) : ''}<br><small>${esc(h.by)} · ${fmtDateTime(h.at)}</small></div>`).join('')}</div></div></div>`
    });
    const on = (i, fn) => { const b = m.el.querySelector(i); if (b) b.onclick = fn; }, pr = () => UI.printHtml('Quotation ' + q.number, this.sheetHtml(q));
    on('#q-pr', pr); on('#q-pdf', () => { UI.toast('In the print window choose "Save as PDF" as the destination.', 'info'); pr(); }); on('#q-wa', () => { m.close(); this.whatsapp(q); });
    on('#q-ed', () => { m.close(); this.form(q.id); }); on('#q-cp', () => { m.close(); this.form(null, q.id); });
    on('#q-sent', () => { m.close(); this.setStatus(q.id, 'Sent'); }); on('#q-acc', () => { m.close(); this.setStatus(q.id, 'Accepted'); }); on('#q-rej', () => { m.close(); this.setStatus(q.id, 'Rejected'); });
  }
};

Router.register('quotations', (host, arg) => {
  const all = DB.all('quotations'), sum = f => round2(all.filter(f).reduce((s, q) => s + Qt.calc(q).total, 0)), kpi = (ic, col, v, l) => `<div class="kpi"><span class="kpi-ic ${col}"><i data-lucide="${ic}"></i></span><div><b>${v}</b><span>${l}</span></div></div>`;
  host.innerHTML = UI.pageHead('Quotations', 'Costing and fee estimates for clients and prospects – print, share and track', can('quotations', 'create') ? UI.btn('New quotation', 'plus', 'id="q-new"', 'btn-gold') : '') +
    `<div class="grid g4" style="margin-bottom:16px">${kpi('file-signature', 'k-navy', all.length, 'Total quotations')}${kpi('send', 'k-blue', fmtINR(sum(q => ['Draft', 'Sent'].includes(Qt.eff(q)))), 'Open (draft / sent)')}${kpi('circle-check', 'k-green', fmtINR(sum(q => q.status === 'Accepted')), 'Accepted value')}${kpi('clock', 'k-orange', all.filter(q => Qt.eff(q) === 'Expired').length, 'Expired')}</div><div class="card flush"><div id="qt-t"></div></div>`;
  const nb = host.querySelector('#q-new'); if (nb) nb.onclick = () => Qt.form();
  UI.table(host.querySelector('#qt-t'), {
    module: 'quotations', csvName: 'quotations', title: 'Quotations', filters: [{ k: 'status', l: 'Status' }], searchExtra: r => r.subject,
    rows: () => DB.all('quotations').slice().sort((a, b) => a.date < b.date ? 1 : -1).map(q => ({ id: q.id, number: q.number, date: q.date, to: Qt.party(q).name, subject: q.subject, total: Qt.calc(q).total, validUntil: q.validUntil, status: Qt.eff(q), raw: q.status })),
    cols: [{ k: 'number', l: 'Quotation no.', fmt: r => `<span class="idc">${esc(r.number)}</span>` }, { k: 'date', l: 'Date', fmt: r => fmtDate(r.date), csv: r => r.date }, { k: 'to', l: 'To', fmt: r => `<b>${esc(r.to)}</b>` }, { k: 'subject', l: 'Matter / service', fmt: r => `<span title="${esc(r.subject)}">${esc(r.subject.slice(0, 48))}${r.subject.length > 48 ? '…' : ''}</span>`, csv: r => r.subject },
      { k: 'total', l: 'Total estimate', fmt: r => `<b>${fmtINR(r.total)}</b>`, csv: r => r.total }, { k: 'validUntil', l: 'Valid until', fmt: r => fmtDate(r.validUntil), csv: r => r.validUntil }, { k: 'status', l: 'Status', fmt: r => UI.badge(r.status) }],
    actions: r => UI.iconBtn('eye', 'View', `data-act="v" data-id="${r.id}"`) + (can('quotations', 'edit') && ['Draft', 'Sent'].includes(r.raw) ? UI.iconBtn('pencil', 'Edit', `data-act="e" data-id="${r.id}"`) : '') + (can('quotations', 'delete') && r.raw === 'Draft' ? UI.iconBtn('trash-2', 'Delete', `data-act="d" data-id="${r.id}"`, 'danger') : ''),
    onAction: (a, id) => a === 'v' ? Qt.view(id) : a === 'e' ? Qt.form(id) : Qt.remove(id), onRow: r => Qt.view(r.id),
    summary: rows => `<tr><td colspan="4">Total (${rows.length} quotations)</td><td>${fmtINR(round2(rows.reduce((s, r) => s + r.total, 0)))}</td><td colspan="2"></td></tr>`,
    empty: { icon: 'file-signature', title: 'No quotations yet', text: 'Create a costing for a client or prospect.', btn: can('quotations', 'create') ? UI.btn('New quotation', 'plus', 'data-newq', 'btn-gold') : '' }
  });
  const eb = host.querySelector('[data-newq]'); if (eb) eb.onclick = () => Qt.form();
  if (arg) setTimeout(() => Qt.view(arg), 50);
}, { mod: 'quotations', nav: 'quotations' });
