'use strict';
/* Invoicing – legal invoices with fee breakdown, partial payments and audit history */
const Inv = {
  calc(i) {
    const fees = num(i.professionalFee) + num(i.consultationFee) + num(i.documentationFee), disc = Math.min(num(i.discount), fees), taxable = round2(fees - disc);
    const taxAmount = round2(taxable * num(i.taxPct) / 100), court = num(i.courtFee), other = num(i.otherExpenses);
    return { subtotal: round2(fees + court + other), taxable, taxAmount, total: round2(taxable + court + other + taxAmount) };
  },
  payments(i) { return DB.all('payments').filter(p => p.invoiceId === i.id); },
  paid(i) { return round2(this.payments(i).filter(p => p.status === 'Valid').reduce((s, p) => s + p.amount, 0)); },
  outstanding(i) { return i.status === 'Cancelled' || i.status === 'Draft' ? 0 : Math.max(0, round2(i.total - this.paid(i))); },
  isOverdue(i) { return ['Issued'].includes(i.status) && this.outstanding(i) > 0 && i.dueDate && i.dueDate < todayStr(); },
  status(i) {
    if (i.status === 'Draft' || i.status === 'Cancelled') return i.status;
    const p = this.paid(i); if (i.total > 0 && p >= i.total) return 'Paid'; if (p > 0) return 'Partially Paid'; return i.dueDate && i.dueDate < todayStr() ? 'Overdue' : 'Issued';
  },
  rowOf(i) { return Object.assign({}, i, { paid: this.paid(i), out: this.outstanding(i), st: this.status(i) }); },
  nextNumber(date) { return fmtNumber(getSettings().invoiceFormat, DB.nextSeq('invoiceSeq'), date); },
  fields() {
    const t = getSettings().tax;
    return [
      { section: 'Invoice details' }, { name: 'date', label: 'Invoice date', type: 'date', required: true }, { name: 'dueDate', label: 'Due date', type: 'date', required: true, validate: (v, a) => a.date && v < a.date ? 'Due date cannot be before the invoice date' : '' },
      { name: 'clientId', label: 'Client', type: 'search', options: Opt.clients(), required: true }, { name: 'caseId', label: 'Linked case', type: 'search', options: Opt.cases() }, { name: 'advocate', label: 'Advocate name', type: 'select', options: Opt.master('advocates'), required: true },
      { name: 'feeCategory', label: 'Fee category', type: 'select', options: Opt.master('feeCategories'), required: true }, { name: 'service', label: 'Service description', type: 'textarea', rows: 2, required: true, full: true },
      { section: 'Fees (₹)' }, { name: 'professionalFee', label: 'Professional fee', type: 'number', min: 0, step: '0.01' }, { name: 'consultationFee', label: 'Consultation fee', type: 'number', min: 0, step: '0.01' }, { name: 'documentationFee', label: 'Documentation fee', type: 'number', min: 0, step: '0.01' },
      { name: 'courtFee', label: 'Court fee (reimbursable)', type: 'number', min: 0, step: '0.01' }, { name: 'otherExpenses', label: 'Other expenses (reimbursable)', type: 'number', min: 0, step: '0.01' }, { name: 'discount', label: 'Discount (on fees)', type: 'number', min: 0, step: '0.01' },
      { name: 'taxPct', label: `${t.label} rate (%)`, type: 'number', min: 0, step: '0.01', hint: t.enabled ? 'Applied on fees after discount; court fee and expenses are not taxed.' : 'Tax is disabled in Settings.' }, { name: 'taxView', label: 'Tax amount (calculated)', readonly: true }, { name: 'totalView', label: 'Total invoice amount (calculated)', readonly: true },
      { name: 'remarks', label: 'Remarks', type: 'textarea', rows: 2, full: true }
    ];
  },
  form(id, defaults) {
    const ex = id ? DB.find('invoices', id) : null; if (!guard('invoicing', ex ? 'edit' : 'create')) return;
    if (ex && ex.status !== 'Draft') return UI.toast('Only draft invoices can be edited. Cancel and re-issue instead.', 'warning');
    const t = getSettings().tax, recalc = ctx => { const c = Inv.calc({ professionalFee: ctx.get('professionalFee'), consultationFee: ctx.get('consultationFee'), documentationFee: ctx.get('documentationFee'), courtFee: ctx.get('courtFee'), otherExpenses: ctx.get('otherExpenses'), discount: ctx.get('discount'), taxPct: ctx.get('taxPct') }); ctx.set('taxView', fmtINR(c.taxAmount)); ctx.set('totalView', fmtINR(c.total)); return c; };
    UI.formModal({
      title: ex ? 'Edit Draft Invoice – ' + esc(ex.number) : 'Create Invoice', size: 'xl', fields: this.fields(),
      values: ex || Object.assign({ date: todayStr(), dueDate: addDays(todayStr(), getSettings().reminder.invoiceDueDays), taxPct: t.enabled ? t.rate : 0, professionalFee: '', consultationFee: '', documentationFee: '', courtFee: '', otherExpenses: '', discount: '' }, defaults || {}),
      extra: [{ id: 'issue', label: 'Save & Issue', cls: 'btn-gold' }], saveLabel: 'Save as Draft',
      onOpen: ctx => { const cid = ctx.get('clientId'); if (cid) ctx.setOptions('caseId', Opt.cases(cid)); if (defaults && defaults.caseId) ctx.set('caseId', defaults.caseId); recalc(ctx); },
      onChange: (n, ctx) => {
        if (n === 'clientId') ctx.setOptions('caseId', Opt.cases(ctx.get('clientId')));
        if (n === 'caseId') { const c = Q.case(ctx.get('caseId')); if (c) { ctx.set('clientId', c.clientId); ctx.set('advocate', c.advocate); } }
        if (n === 'date') { const d = ctx.get('date'); if (d) ctx.set('dueDate', addDays(d, getSettings().reminder.invoiceDueDays)); }
        recalc(ctx);
      },
      onSave: (v, ctx, extra) => {
        const c = Inv.calc(v); if (c.total <= 0) return ctx.setError('professionalFee', 'Enter at least one fee or expense amount') || false;
        if (v.discount > v.professionalFee + v.consultationFee + v.documentationFee) return ctx.setError('discount', 'Discount cannot exceed the total fees') || false;
        if (v.caseId) { const cs = Q.case(v.caseId); if (cs.clientId !== v.clientId && !(cs.parties || []).includes(v.clientId)) return ctx.setError('caseId', 'This case does not belong to the selected client') || false; }
        const rec = { date: v.date, dueDate: v.dueDate, clientId: v.clientId, caseId: v.caseId, advocate: v.advocate, service: v.service, feeCategory: v.feeCategory, professionalFee: num(v.professionalFee), consultationFee: num(v.consultationFee), documentationFee: num(v.documentationFee), courtFee: num(v.courtFee), otherExpenses: num(v.otherExpenses), discount: num(v.discount), taxPct: num(v.taxPct), remarks: v.remarks };
        Object.assign(rec, c); const issue = extra === 'issue', hist = (ex ? ex.history : []).slice();
        if (ex) { hist.push({ at: new Date().toISOString(), by: Auth.user.name, action: 'Draft edited' }); }
        else hist.push({ at: new Date().toISOString(), by: Auth.user.name, action: 'Created as draft' });
        if (issue) hist.push({ at: new Date().toISOString(), by: Auth.user.name, action: 'Issued' });
        rec.status = issue ? 'Issued' : 'Draft'; rec.history = hist;
        let inv; if (ex) inv = DB.update('invoices', id, rec); else inv = DB.insert('invoices', Object.assign(rec, { number: Inv.nextNumber(v.date) }));
        Log('Invoice Created', 'invoicing', inv.id, `${inv.number} – ${fmtINR(inv.total)} (${rec.status})`, inv.caseId); UI.toast(`Invoice ${inv.number} ${issue ? 'issued' : 'saved as draft'}`); Router.resolve();
      }
    });
  },
  issue(id) {
    if (!guard('invoicing', 'edit')) return; const i = DB.find('invoices', id);
    UI.confirm(`Issue invoice <b>${esc(i.number)}</b> for ${fmtINR(i.total)}? Issued invoices can no longer be edited.`, { ok: 'Issue invoice' }).then(ok => {
      if (!ok) return; DB.update('invoices', id, { status: 'Issued', history: i.history.concat([{ at: new Date().toISOString(), by: Auth.user.name, action: 'Issued' }]) }); Log('Record Updated', 'invoicing', id, i.number + ' issued', i.caseId); UI.toast('Invoice issued'); Router.resolve();
    });
  },
  async cancel(id) {
    if (!guard('invoicing', 'approve')) return; const i = DB.find('invoices', id);
    if (i.status === 'Cancelled') return;
    if (this.paid(i) > 0) return UI.toast('This invoice has valid payments. Reverse those payments (Payment Entry) before cancelling.', 'warning');
    const why = await UI.askText('Cancel invoice ' + esc(i.number), 'Reason for cancellation', { danger: true, ok: 'Cancel invoice' }); if (!why) return;
    DB.update('invoices', id, { status: 'Cancelled', cancelReason: why, history: i.history.concat([{ at: new Date().toISOString(), by: Auth.user.name, action: 'Cancelled', note: why }]) });
    Log('Record Deleted / Cancelled', 'invoicing', id, `${i.number} cancelled: ${why}`, i.caseId); UI.toast('Invoice cancelled (kept in audit history)'); Router.resolve();
  },
  async removeDraft(id) {
    if (!guard('invoicing', 'delete')) return; const i = DB.find('invoices', id); if (i.status !== 'Draft') return UI.toast('Only drafts can be deleted. Cancel issued invoices instead.', 'warning');
    if (!await UI.confirm(`Delete draft <b>${esc(i.number)}</b>?`, { danger: true, ok: 'Delete' })) return; DB.remove('invoices', id); Log('Record Deleted', 'invoicing', id, i.number + ' (draft)'); UI.toast('Draft deleted'); Router.resolve();
  },
  sheetHtml(i) {
    const f = getSettings().firm, c = Q.client(i.clientId) || {}, cs = i.caseId ? Q.case(i.caseId) : null, s = getSettings(), st = this.status(i), paid = this.paid(i), out = this.outstanding(i), fees = num(i.professionalFee) + num(i.consultationFee) + num(i.documentationFee), disc = Math.min(num(i.discount), fees);
    const row = (l, v, cls) => `<tr class="${cls || ''}"><td>${l}</td><td class="r">${fmtINR(v)}</td></tr>`, pays = this.payments(i).filter(p => p.status === 'Valid');
    const stamp = { Paid: '#15803d', Cancelled: '#b91c1c', Draft: '#64748b' }[st];
    return `<div class="inv-head"><div style="display:flex;align-items:center">${logoPlate(f)}<div><div class="inv-title">${esc(f.name)}</div><div class="muted">${esc(f.tagline)}</div><div class="muted" style="white-space:pre-line">${f.address ? esc(f.address) : '<i>Office address not configured (Settings → Firm &amp; Contact)</i>'}</div>
      <div class="muted">${[f.phone && 'Tel: ' + esc(f.phone), f.email && esc(f.email)].filter(Boolean).join(' · ')}</div><div class="muted">${[f.gstin && 'GSTIN: ' + esc(f.gstin), f.pan && 'PAN: ' + esc(f.pan)].filter(Boolean).join(' · ')}</div></div></div>
      <div style="text-align:right"><div class="inv-title gold">INVOICE</div><div><b>${esc(i.number)}</b></div><div>Date: ${fmtDate(i.date)}</div><div>Due: ${fmtDate(i.dueDate)}</div>${stamp ? `<div class="stamp" style="color:${stamp};border-color:${stamp}">${esc(st.toUpperCase())}</div>` : ''}</div></div>
      <div class="grid2"><div class="box"><b>Billed to</b><br>${esc(c.name)}<br><span class="muted">${esc(c.address)}${c.city ? ', ' + esc(c.city) : ''}<br>${c.mobile ? 'Mobile: ' + esc(c.mobile) : ''} ${c.email ? ' · ' + esc(c.email) : ''}<br>Client ID: ${esc(c.id)}</span></div>
      <div class="box"><b>Case reference</b><br>${cs ? `${esc(cs.caseNo)}<br>${esc(cs.title)}<br><span class="muted">${esc(cs.court)}</span>` : '<span class="muted">General – not linked to a case</span>'}<br><span class="muted">Advocate: ${esc(i.advocate)}</span></div></div>
      <p><b>Service description:</b> ${esc(i.service)} <span class="muted">(${esc(i.feeCategory)})</span></p>
      <table><thead><tr><th>Fee breakdown</th><th class="r">Amount</th></tr></thead><tbody>${row('Professional fee', i.professionalFee)}${num(i.consultationFee) ? row('Consultation fee', i.consultationFee) : ''}${num(i.documentationFee) ? row('Documentation fee', i.documentationFee) : ''}${disc ? row('Less: Discount', -disc) : ''}${row('<b>Net professional fees (taxable)</b>', fees - disc)}${s.tax.enabled || num(i.taxPct) ? row(`${esc(s.tax.label)} @ ${num(i.taxPct)}%`, i.taxAmount) : ''}${row('Court fee (reimbursable, not taxed)', i.courtFee)}${row('Other expenses (reimbursable, not taxed)', i.otherExpenses)}${row('Total invoice amount', i.total, 'total')}${row('Amount received', paid)}${row('<b>Outstanding balance</b>', out, 'total')}</tbody></table>
      ${pays.length ? `<p class="muted"><b>Payments received:</b> ${pays.map(p => `${esc(p.receiptNo)} (${fmtDate(p.date)}, ${esc(p.mode)}, ${fmtINR(p.amount)})`).join('; ')}</p>` : ''}
      <div class="box"><b>Payment details</b><br>${f.bankName || f.bankAccount ? `Bank: ${esc(f.bankName)} · A/c: ${esc(f.bankAccount)} · IFSC: ${esc(f.bankIfsc)}` : '<i class="muted">Bank details not configured (Settings → Firm &amp; Contact)</i>'}${f.upi ? `<br>UPI: ${esc(f.upi)}` : ''}</div>${i.remarks ? `<p><b>Remarks:</b> ${esc(i.remarks)}</p>` : ''}
      <div class="sign"><div>Authorized Signatory<br><span class="muted">${esc(f.name)}</span></div></div>`;
  },
  view(id) {
    const i = DB.find('invoices', id); if (!i) return UI.toast('Invoice not found', 'error'); const st = this.status(i), pays = this.payments(i), out = this.outstanding(i);
    const m = UI.modal({
      title: `Invoice ${esc(i.number)} ${UI.badge(st)}`, size: 'xl',
      footer: `${can('whatsapp', 'create') && i.status !== 'Draft' ? UI.btn('Share via WhatsApp', 'message-circle', 'id="iv-wa"') : ''}${UI.btn('Print', 'printer', 'id="iv-pr"')}${UI.btn('Download PDF', 'file-down', 'id="iv-pdf"')}${i.status === 'Issued' && out > 0 && can('payments', 'create') ? UI.btn('Record payment', 'indian-rupee', 'id="iv-pay"', 'btn-gold') : ''}<button class="btn btn-primary" data-close>Close</button>`,
      body: `<div class="invoice-sheet">${this.sheetHtml(i)}</div>
        <div class="grid g2" style="margin-top:16px"><div class="card"><div class="card-h"><h3>Payments against this invoice</h3></div><div class="card-b">${pays.length ? `<ul class="list">${pays.map(p => `<li><span><b>${esc(p.receiptNo)}</b><small>${fmtDate(p.date)} · ${esc(p.mode)}${p.txnRef ? ' · ' + esc(p.txnRef) : ''}</small></span><span>${fmtINR(p.amount)} ${UI.badge(p.status)}</span></li>`).join('')}</ul>` : '<p class="muted">No payments recorded.</p>'}</div></div>
        <div class="card"><div class="card-h"><h3>Audit history</h3></div><div class="card-b"><div class="timeline">${(i.history || []).slice().reverse().map(h => `<div class="tl-i"><b>${esc(h.action)}</b>${h.note ? ' – ' + esc(h.note) : ''}<br><small>${esc(h.by)} · ${fmtDateTime(h.at)}</small></div>`).join('')}</div></div></div></div>`
    });
    const on = (s, fn) => { const e = m.el.querySelector(s); if (e) e.onclick = fn; };
    on('#iv-pr', () => this.print(id)); on('#iv-pdf', () => { UI.toast('Choose "Save as PDF" as the destination in the print dialog', 'info'); this.print(id); });
    on('#iv-pay', () => { m.close(); Pay.form({ invoiceId: id }); }); on('#iv-wa', () => WA.compose({ clientId: i.clientId, caseId: i.caseId, template: out > 0 ? 'invoice_notification' : 'invoice_notification', invoiceId: id }));
  },
  print(id) { const i = DB.find('invoices', id); UI.printHtml('Invoice ' + i.number, this.sheetHtml(i)); },
  expenseSummary(b, caseId) {
    const l = DB.all('invoices').filter(i => i.caseId === caseId && i.status !== 'Cancelled'), sum = k => round2(l.reduce((s, i) => s + num(i[k]), 0));
    b.insertAdjacentHTML('beforeend', `<div class="grid g4" style="margin-bottom:14px">${[['Professional fees', sum('professionalFee') + sum('consultationFee') + sum('documentationFee'), 'k-navy'], ['Court fees', sum('courtFee'), 'k-gold'], ['Other expenses', sum('otherExpenses'), 'k-orange'], ['Total invoiced', sum('total'), 'k-green']].map(([t, v, k]) => `<div class="kpi"><div class="kpi-ic ${k}"><i data-lucide="indian-rupee"></i></div><div><b>${fmtINR(v)}</b><span>${t} (case expenses)</span></div></div>`).join('')}</div>`);
  },
  table(host, scope = {}) {
    const rows = () => DB.all('invoices').filter(i => (!scope.clientId || i.clientId === scope.clientId) && (!scope.caseId || i.caseId === scope.caseId)).map(i => Inv.rowOf(i)).sort((a, b) => b.date.localeCompare(a.date));
    const t = UI.table(host, {
      module: 'invoicing', csvName: 'invoices', title: 'Invoice Register', rows, filters: [{ k: 'st', l: 'Status' }, ...(scope.clientId ? [] : [{ k: 'clientId', l: 'Clients', get: r => Q.clientName(r.clientId) }]), { k: 'advocate', l: 'Advocates' }], searchExtra: r => Q.clientName(r.clientId) + ' ' + Q.caseNo(r.caseId),
      cols: [{ k: 'number', l: 'Invoice no.', fmt: r => `<a href="javascript:void(0)" data-act="view" data-id="${r.id}"><b>${esc(r.number)}</b></a>` }, { k: 'date', l: 'Date', csv: r => r.date, fmt: r => fmtDate(r.date) },
        ...(scope.clientId ? [] : [{ k: 'clientId', l: 'Client', csv: r => Q.clientName(r.clientId), fmt: r => esc(Q.clientName(r.clientId)) }]), ...(scope.caseId ? [] : [{ k: 'caseId', l: 'Case', csv: r => Q.caseNo(r.caseId), fmt: r => r.caseId ? `<a href="#/case/${r.caseId}">${esc(Q.caseNo(r.caseId))}</a>` : '—' }]),
        { k: 'total', l: 'Total', cls: 'r', fmt: r => fmtINR(r.total) }, { k: 'paid', l: 'Paid', cls: 'r', fmt: r => fmtINR(r.paid) }, { k: 'out', l: 'Outstanding', cls: 'r', fmt: r => r.out ? `<b style="color:var(--red)">${fmtINR(r.out)}</b>` : fmtINR(0) }, { k: 'dueDate', l: 'Due', csv: r => r.dueDate, fmt: r => fmtDate(r.dueDate) }, { k: 'st', l: 'Status', fmt: r => UI.badge(r.st) }],
      summary: rs => { const a = rs.filter(r => !['Draft', 'Cancelled'].includes(r.st)); return `<tr><td colspan="${scope.clientId && scope.caseId ? 2 : scope.clientId || scope.caseId ? 3 : 4}">Totals (excl. draft / cancelled)</td><td class="r">${fmtINR(a.reduce((s, r) => s + r.total, 0))}</td><td class="r">${fmtINR(a.reduce((s, r) => s + r.paid, 0))}</td><td class="r">${fmtINR(a.reduce((s, r) => s + r.out, 0))}</td><td colspan="2"></td></tr>`; },
      toolbar: can('invoicing', 'create') ? UI.btn('New invoice', 'plus', 'data-newinv', 'btn-gold btn-sm') : '',
      actions: r => UI.iconBtn('eye', 'View', `data-act="view" data-id="${r.id}"`) + (r.status === 'Draft' && can('invoicing', 'edit') ? UI.iconBtn('pencil', 'Edit draft', `data-act="edit" data-id="${r.id}"`) + UI.iconBtn('send', 'Issue', `data-act="issue" data-id="${r.id}"`) : '') + (r.status === 'Issued' && r.out > 0 && can('payments', 'create') ? UI.iconBtn('indian-rupee', 'Record payment', `data-act="pay" data-id="${r.id}"`) : '') + UI.iconBtn('printer', 'Print', `data-act="print" data-id="${r.id}"`) + (r.status === 'Draft' && can('invoicing', 'delete') ? UI.iconBtn('trash-2', 'Delete draft', `data-act="del" data-id="${r.id}"`, 'danger') : '') + (!['Cancelled', 'Draft'].includes(r.status) && can('invoicing', 'approve') ? UI.iconBtn('ban', 'Cancel invoice', `data-act="cancel" data-id="${r.id}"`, 'danger') : ''),
      onAction: (a, id) => ({ view: () => Inv.view(id), edit: () => Inv.form(id), issue: () => Inv.issue(id), pay: () => Pay.form({ invoiceId: id }), print: () => Inv.print(id), del: () => Inv.removeDraft(id), cancel: () => Inv.cancel(id) }[a]()),
      rowClass: r => r.st === 'Overdue' ? 'row-urgent' : '', empty: { icon: 'file-text', title: 'No invoices', text: 'Create an invoice against a client and case.' }
    });
    host.querySelectorAll('[data-newinv]').forEach(b => b.onclick = () => Inv.form(null, { clientId: scope.clientId || '', caseId: scope.caseId || '' }));
    return t;
  }
};
Router.register('invoicing', (host, arg) => {
  const all = DB.all('invoices').map(i => Inv.rowOf(i)).filter(i => !['Draft', 'Cancelled'].includes(i.st)), tot = all.reduce((s, i) => s + i.total, 0), col = all.reduce((s, i) => s + i.paid, 0);
  host.innerHTML = UI.pageHead('Invoicing', 'Professional fees, court fees and reimbursable expenses – invoice to payment', can('invoicing', 'create') ? UI.btn('Create invoice', 'plus', 'id="add-inv"', 'btn-gold') : '') +
    `<div class="grid g4" style="margin-bottom:16px">${[['Total invoiced', fmtINR(tot), 'k-navy', 'file-text'], ['Collected', fmtINR(col), 'k-green', 'indian-rupee'], ['Outstanding', fmtINR(round2(tot - col)), 'k-red', 'hourglass'], ['Overdue invoices', all.filter(i => i.st === 'Overdue').length, 'k-orange', 'triangle-alert']].map(([l, v, k, ic]) => `<div class="kpi"><div class="kpi-ic ${k}"><i data-lucide="${ic}"></i></div><div><b>${v}</b><span>${l}</span></div></div>`).join('')}</div><div class="card flush"><div id="inv-t"></div></div>`;
  Inv.table(host.querySelector('#inv-t')); const a = host.querySelector('#add-inv'); if (a) a.onclick = () => Inv.form();
  if (arg && DB.find('invoices', arg)) setTimeout(() => Inv.view(arg), 50);
});
