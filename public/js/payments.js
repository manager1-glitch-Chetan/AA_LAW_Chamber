'use strict';
/* Payment Entry – receipts, partial payments, reversals with audit history (records are never silently deleted) */
function amountInWords(n) {
  n = Math.round(n); if (!n) return 'Zero Rupees Only';
  const a = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'], b = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
  const two = x => x < 20 ? a[x] : b[Math.floor(x / 10)] + (x % 10 ? ' ' + a[x % 10] : ''), three = x => (x >= 100 ? a[Math.floor(x / 100)] + ' Hundred' + (x % 100 ? ' ' : '') : '') + (x % 100 ? two(x % 100) : '');
  const parts = [[10000000, 'Crore'], [100000, 'Lakh'], [1000, 'Thousand']]; let out = '';
  parts.forEach(([v, name]) => { if (n >= v) { out += three(Math.floor(n / v)) + ' ' + name + ' '; n %= v; } });
  if (n) out += three(n); return out.trim() + ' Rupees Only';
}

const Pay = {
  range: { from: '', to: '' },
  openInvoices() { return DB.all('invoices').filter(i => i.status === 'Issued' && Inv.outstanding(i) > 0); },
  form(defaults = {}) {
    if (!guard('payments', 'create')) return; const invs = this.openInvoices();
    if (!invs.length) return UI.toast('There are no issued invoices with an outstanding balance.', 'warning');
    const opts = invs.map(i => ({ v: i.id, l: `${i.number} · ${Q.clientName(i.clientId)} · O/S ${fmtINR(Inv.outstanding(i))}` }));
    const sync = ctx => { const i = DB.find('invoices', ctx.get('invoiceId')); if (i) { const o = Inv.outstanding(i); ctx.set('amount', o); const h = ctx.el.querySelector('[data-field="amount"] .hint') || ctx.el.querySelector('[data-field="amount"]').insertAdjacentElement('beforeend', Object.assign(document.createElement('small'), { className: 'hint' })); h.textContent = `Invoice total ${fmtINR(i.total)} · received ${fmtINR(Inv.paid(i))} · outstanding ${fmtINR(o)}`; } };
    UI.formModal({
      title: 'Record Payment', size: 'lg', values: Object.assign({ date: todayStr(), mode: 'UPI', receivedBy: Auth.user.name }, defaults),
      fields: [{ name: 'invoiceId', label: 'Invoice', type: 'search', options: opts, required: true, full: true }, { name: 'date', label: 'Payment date', type: 'date', required: true }, { name: 'amount', label: 'Payment amount (₹)', type: 'number', min: 0.01, step: '0.01', required: true },
        { name: 'mode', label: 'Payment mode', type: 'select', options: Opt.master('paymentModes'), required: true, placeholder: false }, { name: 'txnRef', label: 'Transaction / cheque reference', hint: 'Required for all modes except Cash.' }, { name: 'receivedBy', label: 'Received by', type: 'select', options: Opt.users(), required: true },
        { name: 'remarks', label: 'Remarks', type: 'textarea', rows: 2, full: true }, { name: 'attach', label: 'Attachment (cheque copy / screenshot)', type: 'file', full: true }],
      onOpen: ctx => { if (defaults.invoiceId) sync(ctx); },
      onChange: (n, ctx) => { if (n === 'invoiceId') sync(ctx); },
      onSave: async (v, ctx) => {
        const i = DB.find('invoices', v.invoiceId), out = Inv.outstanding(i);
        if (v.date > todayStr()) return ctx.setError('date', 'Payment date cannot be in the future') || false; if (v.date < i.date) return ctx.setError('date', 'Payment date cannot be before the invoice date') || false;
        if (v.amount > out + 0.004) return ctx.setError('amount', `Exceeds outstanding balance of ${fmtINR(out)}. Advance payments are not enabled in this prototype.`) || false;
        if (v.mode !== 'Cash' && !v.txnRef) return ctx.setError('txnRef', 'Reference is required for ' + v.mode) || false;
        let attachKey = '', attachName = ''; if (v.attach.length) { if (v.attach[0].size > DOC_MAX) throw new Error('Attachment is larger than 25 MB'); attachKey = await Files.save(v.attach[0], 'pay'); attachName = v.attach[0].name; }
        const seq = DB.nextSeq('receiptSeq');
        const p = DB.insert('payments', { receiptNo: fmtNumber(getSettings().receiptFormat, seq, v.date), invoiceId: i.id, clientId: i.clientId, caseId: i.caseId, date: v.date, amount: round2(v.amount), mode: v.mode, txnRef: v.txnRef, receivedBy: v.receivedBy, remarks: v.remarks, attachKey, attachName, status: 'Valid', history: [{ at: new Date().toISOString(), by: Auth.user.name, action: 'Recorded' }] });
        Log('Payment Recorded', 'payments', p.id, `${p.receiptNo} ${fmtINR(p.amount)} against ${i.number}`, i.caseId); UI.toast(`Payment recorded – receipt ${p.receiptNo}`); Router.resolve(); setTimeout(() => Pay.view(p.id), 80);
      }
    });
  },
  async reverse(id) {
    if (!guard('payments', 'approve')) return; const p = DB.find('payments', id); if (p.status !== 'Valid') return;
    const why = await UI.askText('Reverse payment ' + esc(p.receiptNo), 'Reason for reversal (the record is kept for audit)', { danger: true, ok: 'Reverse payment' }); if (!why) return;
    DB.update('payments', id, { status: 'Reversed', reversal: { by: Auth.user.name, at: new Date().toISOString(), reason: why }, history: p.history.concat([{ at: new Date().toISOString(), by: Auth.user.name, action: 'Reversed', note: why }]) });
    Log('Record Deleted / Cancelled', 'payments', id, `${p.receiptNo} reversed: ${why}`, p.caseId); UI.toast('Payment reversed. Invoice balance recalculated.'); Router.resolve();
  },
  receiptHtml(p) {
    const f = getSettings().firm, i = DB.find('invoices', p.invoiceId) || {}, c = Q.client(p.clientId) || {}, cs = p.caseId ? Q.case(p.caseId) : null, rev = p.status === 'Reversed';
    return `<div class="inv-head"><div style="display:flex;align-items:center">${logoPlate(f)}<div><div class="inv-title">${esc(f.name)}</div><div class="muted" style="white-space:pre-line">${f.address ? esc(f.address) : '<i>Office address not configured</i>'}</div><div class="muted">${[f.phone && 'Tel: ' + esc(f.phone), f.email && esc(f.email)].filter(Boolean).join(' · ')}</div></div></div>
      <div style="text-align:right"><div class="inv-title gold">PAYMENT RECEIPT</div><div><b>${esc(p.receiptNo)}</b></div><div>Date: ${fmtDate(p.date)}</div>${rev ? '<div class="stamp" style="color:#b91c1c;border-color:#b91c1c">REVERSED</div>' : ''}</div></div>
      <p>Received with thanks from <b>${esc(c.name)}</b> (${esc(c.id)}) the sum of <b>${fmtINR(p.amount)}</b> (${amountInWords(p.amount)}) by <b>${esc(p.mode)}</b>${p.txnRef ? ` (Ref: ${esc(p.txnRef)})` : ''}.</p>
      <table><tbody><tr><td>Towards invoice</td><td>${esc(i.number)} dated ${fmtDate(i.date)}</td></tr><tr><td>Case</td><td>${cs ? esc(Q.caseLabel(cs)) : '—'}</td></tr><tr><td>Invoice total</td><td>${fmtINR(i.total)}</td></tr><tr><td>Total received to date (valid)</td><td>${fmtINR(Inv.paid(i))}</td></tr><tr><td>Balance outstanding</td><td>${fmtINR(Inv.outstanding(i))}</td></tr><tr><td>Received by</td><td>${esc(p.receivedBy)}</td></tr>${p.remarks ? `<tr><td>Remarks</td><td>${esc(p.remarks)}</td></tr>` : ''}${rev ? `<tr><td>Reversal</td><td>${esc(p.reversal.reason)} – ${esc(p.reversal.by)}, ${fmtDateTime(p.reversal.at)}</td></tr>` : ''}</tbody></table>
      <div class="sign"><div>Authorized Signatory<br><span class="muted">${esc(f.name)}</span></div></div>`;
  },
  view(id) {
    const p = DB.find('payments', id); if (!p) return UI.toast('Receipt not found', 'error');
    const m = UI.modal({
      title: `Receipt ${esc(p.receiptNo)} ${UI.badge(p.status)}`, size: 'lg', body: `<div class="invoice-sheet">${this.receiptHtml(p)}</div><div class="card" style="margin-top:14px"><div class="card-h"><h3>Audit history</h3></div><div class="card-b"><div class="timeline">${(p.history || []).slice().reverse().map(h => `<div class="tl-i"><b>${esc(h.action)}</b>${h.note ? ' – ' + esc(h.note) : ''}<br><small>${esc(h.by)} · ${fmtDateTime(h.at)}</small></div>`).join('')}</div></div></div>`,
      footer: `${p.attachName ? UI.btn('Attachment', 'paperclip', 'id="pv-att"') : ''}${can('whatsapp', 'create') ? UI.btn('WhatsApp', 'message-circle', 'id="pv-wa"') : ''}${UI.btn('Print receipt', 'printer', 'id="pv-pr"')}<button class="btn btn-primary" data-close>Close</button>`
    });
    const on = (s, fn) => { const e = m.el.querySelector(s); if (e) e.onclick = fn; };
    on('#pv-pr', () => UI.printHtml('Receipt ' + p.receiptNo, this.receiptHtml(p))); on('#pv-att', () => Files.download(p.attachKey, p.attachName)); on('#pv-wa', () => WA.compose({ clientId: p.clientId, caseId: p.caseId, template: 'invoice_notification', invoiceId: p.invoiceId }));
  },
  table(host, scope = {}) {
    const rows = () => DB.all('payments').filter(p => (!scope.clientId || p.clientId === scope.clientId) && (!scope.caseId || p.caseId === scope.caseId) && (!this.range.from || p.date >= this.range.from) && (!this.range.to || p.date <= this.range.to)).sort((a, b) => b.date.localeCompare(a.date)).map(p => Object.assign({}, p, { invNo: (DB.find('invoices', p.invoiceId) || {}).number }));
    const t = UI.table(host, {
      module: 'payments', csvName: 'payments', title: 'Payment Register', rows, filters: [{ k: 'mode', l: 'Modes' }, { k: 'status', l: 'Status' }, ...(scope.clientId ? [] : [{ k: 'clientId', l: 'Clients', get: r => Q.clientName(r.clientId) }])], searchExtra: r => Q.clientName(r.clientId) + ' ' + Q.caseNo(r.caseId),
      cols: [{ k: 'receiptNo', l: 'Receipt no.', fmt: r => `<a href="javascript:void(0)" data-act="view" data-id="${r.id}"><b>${esc(r.receiptNo)}</b></a>` }, { k: 'date', l: 'Date', csv: r => r.date, fmt: r => fmtDate(r.date) }, ...(scope.clientId ? [] : [{ k: 'clientId', l: 'Client', csv: r => Q.clientName(r.clientId), fmt: r => esc(Q.clientName(r.clientId)) }]),
        ...(scope.caseId ? [] : [{ k: 'caseId', l: 'Case', csv: r => Q.caseNo(r.caseId), fmt: r => r.caseId ? `<a href="#/case/${r.caseId}">${esc(Q.caseNo(r.caseId))}</a>` : '—' }]), { k: 'invNo', l: 'Invoice', fmt: r => esc(r.invNo) }, { k: 'amount', l: 'Amount', cls: 'r', fmt: r => `<span style="${r.status === 'Reversed' ? 'text-decoration:line-through;color:var(--muted)' : ''}">${fmtINR(r.amount)}</span>` },
        { k: 'mode', l: 'Mode' }, { k: 'txnRef', l: 'Reference' }, { k: 'receivedBy', l: 'Received by' }, { k: 'status', l: 'Status', fmt: r => UI.badge(r.status) }],
      summary: rs => `<tr><td colspan="${scope.clientId ? 3 : scope.caseId ? 3 : 4}">Total valid payments</td><td class="r">${fmtINR(rs.filter(r => r.status === 'Valid').reduce((s, r) => s + r.amount, 0))}</td><td colspan="4"></td></tr>`,
      toolbar: can('payments', 'create') ? UI.btn('Record payment', 'plus', 'data-newpay', 'btn-gold btn-sm') : '',
      actions: r => UI.iconBtn('receipt', 'Receipt', `data-act="view" data-id="${r.id}"`) + UI.iconBtn('printer', 'Print receipt', `data-act="print" data-id="${r.id}"`) + (r.status === 'Valid' && can('payments', 'approve') ? UI.iconBtn('undo-2', 'Reverse payment', `data-act="rev" data-id="${r.id}"`, 'danger') : ''),
      onAction: (a, id) => ({ view: () => Pay.view(id), print: () => UI.printHtml('Receipt', Pay.receiptHtml(DB.find('payments', id))), rev: () => Pay.reverse(id) }[a]()), empty: { icon: 'indian-rupee', title: 'No payments', text: 'Record payments against issued invoices.' }
    });
    host.querySelectorAll('[data-newpay]').forEach(b => b.onclick = () => Pay.form());
    return t;
  },
  statement(b) {
    const st = Pay._st || (Pay._st = { by: 'client', id: '' });
    const draw = () => {
      const opts = st.by === 'client' ? Opt.clients() : Opt.cases();
      b.innerHTML = `<div class="card"><div class="card-b" style="display:flex;gap:10px;flex-wrap:wrap;align-items:center"><div class="seg"><button data-by="client" class="${st.by === 'client' ? 'active' : ''}">Client-wise</button><button data-by="case" class="${st.by === 'case' ? 'active' : ''}">Case-wise</button></div>
        <select class="input" id="st-id" style="max-width:440px"><option value="">— select ${st.by} —</option>${opts.map(o => `<option value="${o.v}" ${o.v === st.id ? 'selected' : ''}>${esc(o.l)}</option>`).join('')}</select><span style="flex:1"></span>${st.id ? UI.btn('Print statement', 'printer', 'id="st-pr"') : ''}</div></div><div id="st-body"></div>`;
      b.querySelectorAll('[data-by]').forEach(x => x.onclick = () => { st.by = x.dataset.by; st.id = ''; draw(); }); b.querySelector('#st-id').onchange = e => { st.id = e.target.value; draw(); };
      const body = b.querySelector('#st-body'); if (!st.id) return body.innerHTML = UI.emptyState('file-text', 'Select a ' + st.by, 'A payment statement shows invoices, receipts and balance.');
      const ent = st.by === 'client' ? Q.client(st.id) : Q.case(st.id), invs = DB.all('invoices').filter(i => (st.by === 'client' ? i.clientId : i.caseId) === st.id && !['Draft', 'Cancelled'].includes(i.status)), pays = DB.all('payments').filter(p => (st.by === 'client' ? p.clientId : p.caseId) === st.id).sort((x, y) => x.date.localeCompare(y.date));
      const bill = round2(invs.reduce((s, i) => s + i.total, 0)), rec = round2(pays.filter(p => p.status === 'Valid').reduce((s, p) => s + p.amount, 0));
      const html = `<h3>Payment statement – ${esc(st.by === 'client' ? ent.name : Q.caseLabel(ent))}</h3><p class="muted">As on ${fmtDate(todayStr())}</p>` + UI.plainTable(['Invoice', 'Date', 'Total', 'Received', 'Outstanding', 'Status'], invs.map(i => [i.number, fmtDate(i.date), fmtINR(i.total), fmtINR(Inv.paid(i)), fmtINR(Inv.outstanding(i)), Inv.status(i)])) + UI.plainTable(['Receipt', 'Date', 'Invoice', 'Mode', 'Amount', 'Status'], pays.map(p => [p.receiptNo, fmtDate(p.date), (DB.find('invoices', p.invoiceId) || {}).number, p.mode, fmtINR(p.amount), p.status])) + `<p><b>Total invoiced:</b> ${fmtINR(bill)} · <b>Total received:</b> ${fmtINR(rec)} · <b>Outstanding:</b> ${fmtINR(round2(bill - rec))}</p>`;
      body.innerHTML = `<div class="grid g3" style="margin-bottom:14px">${[['Total invoiced', bill, 'k-navy'], ['Total received', rec, 'k-green'], ['Outstanding', round2(bill - rec), 'k-red']].map(([l, v, k]) => `<div class="kpi"><div class="kpi-ic ${k}"><i data-lucide="indian-rupee"></i></div><div><b>${fmtINR(v)}</b><span>${l}</span></div></div>`).join('')}</div><div class="card"><div class="card-b table-scroll">${html.replace(/<table>/g, '<table class="tbl">')}</div></div>`;
      UI.icons(); const pr = b.querySelector('#st-pr'); if (pr) pr.onclick = () => UI.printHtml('Payment statement', html);
    };
    draw();
  },
  datewise(b) {
    b.innerHTML = '<div class="card flush"><div id="dw"></div></div>'; const modes = M.names('paymentModes', true);
    UI.table(b.querySelector('#dw'), {
      module: 'payments', csvName: 'datewise-collection', title: 'Date-wise Collection', search: false,
      rows: () => { const m = {}; DB.all('payments').filter(p => p.status === 'Valid').forEach(p => { const r = m[p.date] || (m[p.date] = { id: p.date, date: p.date, n: 0, total: 0 }); r.n++; r.total = round2(r.total + p.amount); r[p.mode] = round2((r[p.mode] || 0) + p.amount); }); return Object.values(m).sort((a, c) => c.date.localeCompare(a.date)); },
      cols: [{ k: 'date', l: 'Date', fmt: r => fmtDate(r.date), csv: r => r.date }, { k: 'n', l: 'Receipts' }, ...modes.map(md => ({ k: md, l: md, cls: 'r', fmt: r => r[md] ? fmtINR(r[md]) : '—', csv: r => r[md] || 0 })), { k: 'total', l: 'Total', cls: 'r', fmt: r => `<b>${fmtINR(r.total)}</b>` }],
      summary: rs => `<tr><td>Total</td><td>${rs.reduce((s, r) => s + r.n, 0)}</td>${modes.map(md => `<td class="r">${fmtINR(rs.reduce((s, r) => s + (r[md] || 0), 0))}</td>`).join('')}<td class="r">${fmtINR(rs.reduce((s, r) => s + r.total, 0))}</td></tr>`
    });
  }
};
Router.register('payments', (host, arg) => {
  host.innerHTML = UI.pageHead('Payment Entry', 'Payment register, receipts and statements – all payments are linked to invoices', can('payments', 'create') ? UI.btn('Record payment', 'plus', 'id="add-pay"', 'btn-gold') : '') + '<div id="pay-tabs"></div>';
  const a = host.querySelector('#add-pay'); if (a) a.onclick = () => Pay.form();
  UI.tabs(host.querySelector('#pay-tabs'), [
    {
      id: 'reg', label: 'Payment Register', icon: 'receipt', render: b => {
        b.innerHTML = `<div class="card"><div class="card-b" style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><b>Date range</b><input type="date" class="input" id="pf" value="${Pay.range.from}" style="width:auto"> to <input type="date" class="input" id="pt" value="${Pay.range.to}" style="width:auto"><button class="btn btn-outline btn-sm" id="pclr">Clear</button></div></div><div class="card flush"><div id="pt-t"></div></div>`;
        const t = Pay.table(b.querySelector('#pt-t')); b.querySelector('#pf').onchange = e => { Pay.range.from = e.target.value; t.refresh(); }; b.querySelector('#pt').onchange = e => { Pay.range.to = e.target.value; t.refresh(); }; b.querySelector('#pclr').onclick = () => { Pay.range = { from: '', to: '' }; Router.resolve(); };
        b.querySelectorAll('[data-newpay]').forEach(x => x.onclick = () => Pay.form());
      }
    },
    { id: 'st', label: 'Statements', icon: 'file-text', render: b => Pay.statement(b) }, { id: 'dw', label: 'Date-wise Collection', icon: 'calendar-days', render: b => Pay.datewise(b) }
  ], { key: 'payments' });
  if (arg && DB.find('payments', arg)) setTimeout(() => Pay.view(arg), 50);
});
