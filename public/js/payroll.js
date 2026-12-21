'use strict';
/* Payroll & Salary Slips – salary setup, month-wise calculation from attendance, salary slip (print / PDF) */
const Payroll = {
  profile(uid) { return DB.all('salaries').find(s => s.userId === uid) || null; },
  gross(p) { return num(p.basic) + num(p.hra) + num(p.otherAllowance); },
  daysIn(month) { const [y, m] = month.split('-').map(Number); return new Date(y, m, 0).getDate(); },
  label(month) { const [y, m] = month.split('-').map(Number); return new Date(y, m - 1, 1).toLocaleString('en-IN', { month: 'long', year: 'numeric' }); },
  slip(uid, month) { return DB.all('payslips').find(s => s.userId === uid && s.month === month) || null; },

  /* Pay = gross − fixed deductions − (per-day rate × (absent days + ½ × half days)). Paid leave is not deducted. */
  compute(uid, month, unmarkedAbsent) {
    const p = this.profile(uid); if (!p) return null;
    const dim = this.daysIn(month), s = Att.summary(uid, month), t = todayStr(), [y, m] = month.split('-').map(Number);
    const marked = new Set(DB.all('attendance').filter(a => a.userId === uid && monthKey(a.date) === month).map(a => a.date));
    let unmarked = 0; for (let d = 1; d <= dim; d++) { const ds = `${month}-${pad2(d)}`; if (ds > t) break; if (new Date(y, m - 1, d).getDay() === 0) continue; if (!marked.has(ds)) unmarked++; }
    const gross = this.gross(p), perDay = round2(gross / dim), absentDays = s.absent + (unmarkedAbsent ? unmarked : 0);
    const absenceDeduction = round2(perDay * (absentDays + 0.5 * s.half)), fixed = num(p.pf) + num(p.otherDeduction), totalDeductions = round2(fixed + absenceDeduction);
    return { userId: uid, month, daysInMonth: dim, basic: num(p.basic), hra: num(p.hra), otherAllowance: num(p.otherAllowance), gross, pf: num(p.pf), otherDeduction: num(p.otherDeduction),
      present: s.present, half: s.half, leave: s.leave, absent: s.absent, unmarked, unmarkedAbsent: !!unmarkedAbsent, absentDays, perDay, absenceDeduction, totalDeductions, net: Math.max(0, round2(gross - totalDeductions)), shortfall: gross - totalDeductions < 0 };
  },
  generate(uid, month, unmarkedAbsent) {
    if (!guard('payroll', 'create')) return null; const u = DB.find('users', uid), c = this.compute(uid, month, unmarkedAbsent);
    if (!c) { UI.toast(`Set up salary for ${u.name} first (Salary Setup tab).`, 'warning'); return null; }
    if (month > monthKey(todayStr())) { UI.toast('Cannot generate a slip for a future month.', 'error'); return null; }
    const ex = this.slip(uid, month); if (ex && ex.status !== 'Draft') { UI.toast(`${u.name}: slip is ${ex.status} and locked. Reopen it first to change.`, 'warning'); return null; }
    const rec = Object.assign({}, c, { userName: u.name, userRole: u.role });
    if (ex) { rec.history = (ex.history || []).concat([{ action: 'Recalculated', by: Auth.user.name, at: new Date().toISOString() }]); return DB.update('payslips', ex.id, rec); }
    rec.slipNo = fmtNumber(getSettings().slipFormat, DB.nextSeq('slipSeq'), month + '-01'); rec.status = 'Draft'; rec.history = [{ action: 'Generated', by: Auth.user.name, at: new Date().toISOString() }];
    const r = DB.insert('payslips', rec); Log('Record Created', 'payroll', r.id, `${u.name} · ${month}`); return r;
  },
  async finalize(id) {
    if (!guard('payroll', 'approve')) return; const s = DB.find('payslips', id);
    if (!await UI.confirm(`Finalize the salary slip of <b>${esc(s.userName)}</b> for ${this.label(s.month)} (net ${fmtINR(s.net)})? It will be locked.`, { title: 'Finalize salary slip', ok: 'Finalize' })) return;
    DB.update('payslips', id, { status: 'Finalized', history: s.history.concat([{ action: 'Finalized', by: Auth.user.name, at: new Date().toISOString() }]) }); Log('Record Updated', 'payroll', id, 'Finalized'); UI.toast('Slip finalized'); Router.resolve();
  },
  paidForm(id) {
    if (!guard('payroll', 'approve')) return; const s = DB.find('payslips', id);
    UI.formModal({
      title: `Mark salary paid – ${esc(s.userName)}`, size: 'sm', saveLabel: 'Mark paid', values: { paidOn: todayStr(), mode: 'Bank Transfer' },
      fields: [{ name: 'paidOn', label: 'Paid on', type: 'date', required: true, full: true }, { name: 'mode', label: 'Mode', type: 'select', options: ['Bank Transfer', 'UPI', 'Cash', 'Cheque'], placeholder: false, full: true }, { name: 'ref', label: 'Reference / cheque no.', full: true }],
      onSave: v => { if (v.paidOn > todayStr()) throw new Error('Paid date cannot be in the future'); DB.update('payslips', id, { status: 'Paid', paidOn: v.paidOn, paidMode: v.mode, paidRef: v.ref || '', history: s.history.concat([{ action: 'Marked paid', note: `${v.mode} ${v.ref || ''}`.trim(), by: Auth.user.name, at: new Date().toISOString() }]) }); Log('Record Updated', 'payroll', id, 'Marked paid'); UI.toast('Marked as paid'); Router.resolve(); }
    });
  },
  async reopen(id) {
    if (!guard('payroll', 'approve')) return; const s = DB.find('payslips', id); if (s.status === 'Paid') return UI.toast('A paid slip cannot be reopened.', 'error');
    const why = await UI.askText('Reopen salary slip', 'Reason for reopening', { ok: 'Reopen' }); if (!why) return;
    DB.update('payslips', id, { status: 'Draft', history: s.history.concat([{ action: 'Reopened', note: why, by: Auth.user.name, at: new Date().toISOString() }]) }); Log('Record Updated', 'payroll', id, 'Reopened: ' + why); Router.resolve();
  },
  setupForm(uid) {
    if (!guard('payroll', 'edit')) return; const u = DB.find('users', uid), ex = this.profile(uid);
    const f = (name, label, hint) => ({ name, label, type: 'number', min: 0, step: '0.01', required: true, hint });
    UI.formModal({
      title: `Salary setup – ${esc(u.name)}`, size: 'md', values: ex || { basic: 0, hra: 0, otherAllowance: 0, pf: 0, otherDeduction: 0 },
      fields: [{ section: 'Monthly earnings (₹)' }, f('basic', 'Basic salary'), f('hra', 'House rent allowance'), f('otherAllowance', 'Other allowances'), { section: 'Monthly deductions (₹)' }, f('pf', 'PF / statutory deduction', 'Enter the amount as per your policy.'), f('otherDeduction', 'Other deduction')],
      onSave: v => { const rec = { userId: uid, basic: num(v.basic), hra: num(v.hra), otherAllowance: num(v.otherAllowance), pf: num(v.pf), otherDeduction: num(v.otherDeduction) }; if (ex) DB.update('salaries', ex.id, rec); else DB.insert('salaries', rec); Log('Record Updated', 'payroll', uid, 'Salary setup'); UI.toast('Salary saved'); Router.resolve(); }
    });
  },
  sheetHtml(s) {
    const f = getSettings().firm, row = (l, v) => `<tr><td>${l}</td><td class="r">${fmtINR(v)}</td></tr>`, pay = s.gross - s.totalDeductions;
    return `<div class="inv-head"><div style="display:flex;align-items:center">${logoPlate(f)}<div><div class="inv-title">${esc(f.name)}</div><div class="muted" style="white-space:pre-line">${esc(f.address)}</div><div class="muted">${[f.phone && 'Tel: ' + esc(f.phone), f.email && esc(f.email)].filter(Boolean).join(' · ')}</div></div></div>
      <div style="text-align:right"><div class="inv-title gold">SALARY SLIP</div><div><b>${esc(this.label(s.month))}</b></div><div>Slip no: ${esc(s.slipNo)}</div>${s.status === 'Paid' ? '<div class="stamp" style="color:#15803d;border-color:#15803d">PAID</div>' : s.status === 'Draft' ? '<div class="stamp" style="color:#64748b;border-color:#64748b">DRAFT</div>' : ''}</div></div>
      <div class="grid2"><div class="box"><b>Employee</b><br>${esc(s.userName)}<br><span class="muted">Employee ID: ${esc(s.userId)}<br>Designation: ${esc(s.userRole)}</span></div>
      <div class="box"><b>Attendance summary</b><br><span class="muted">Days in month: ${s.daysInMonth} · Present: ${s.present} · Half day: ${s.half}<br>Paid leave: ${s.leave} · Absent: ${s.absentDays}${s.unmarkedAbsent && s.unmarked ? ` (incl. ${s.unmarked} unmarked)` : ''}<br>Per-day rate: ${fmtINR(s.perDay)} (gross ÷ ${s.daysInMonth})</span></div></div>
      <div class="grid2"><table><thead><tr><th>Earnings</th><th class="r">Amount</th></tr></thead><tbody>${row('Basic salary', s.basic)}${s.hra ? row('House rent allowance', s.hra) : ''}${s.otherAllowance ? row('Other allowances', s.otherAllowance) : ''}<tr class="total"><td>Gross earnings</td><td class="r">${fmtINR(s.gross)}</td></tr></tbody></table>
      <table><thead><tr><th>Deductions</th><th class="r">Amount</th></tr></thead><tbody>${s.pf ? row('PF / statutory', s.pf) : ''}${s.otherDeduction ? row('Other deduction', s.otherDeduction) : ''}${row(`Absence (${s.absentDays} day${s.absentDays === 1 ? '' : 's'}${s.half ? ' + ' + s.half + ' half' : ''})`, s.absenceDeduction)}<tr class="total"><td>Total deductions</td><td class="r">${fmtINR(s.totalDeductions)}</td></tr></tbody></table></div>
      <table><tbody><tr class="total"><td style="font-size:15px">Net salary payable</td><td class="r" style="font-size:15px">${fmtINR(s.net)}</td></tr></tbody></table>
      <p><b>In words:</b> ${amountInWords(s.net)}${pay < 0 ? ' <span class="muted">(deductions exceed gross; net shown as zero)</span>' : ''}</p>
      ${s.status === 'Paid' ? `<p class="muted">Paid on ${fmtDate(s.paidOn)} by ${esc(s.paidMode)}${s.paidRef ? ' · Ref: ' + esc(s.paidRef) : ''}</p>` : ''}
      <div style="display:flex;justify-content:space-between;margin-top:50px"><div class="sign" style="margin:0;text-align:left"><div>Employee signature</div></div><div class="sign" style="margin:0"><div>${esc(f.proprietor || 'Authorized Signatory')}<br><span class="muted">${esc(f.name)}</span></div></div></div>
      <p class="muted small" style="margin-top:14px">Computer-generated from the attendance and salary records of ${esc(f.name)}.</p>`;
  },
  view(id) {
    const s = DB.find('payslips', id); if (!s) return;
    const m = UI.modal({ title: `Salary slip – ${esc(s.userName)} · ${esc(this.label(s.month))} ${UI.badge(s.status)}`, size: 'xl',
      footer: `<button class="btn btn-outline" data-close>Close</button>${UI.btn('Print', 'printer', 'id="sl-pr"')}${UI.btn('Download PDF', 'file-down', 'id="sl-pdf"', 'btn-primary')}`,
      body: `<div class="invoice-sheet">${this.sheetHtml(s)}</div><div class="card" style="margin-top:14px"><div class="card-h"><h3>History</h3></div><div class="card-b"><div class="timeline">${(s.history || []).slice().reverse().map(h => `<div class="tl-i"><b>${esc(h.action)}</b>${h.note ? ' – ' + esc(h.note) : ''}<br><small>${esc(h.by)} · ${fmtDateTime(h.at)}</small></div>`).join('')}</div></div></div>` });
    const pr = () => UI.printHtml('Salary slip ' + s.slipNo, this.sheetHtml(s)); m.el.querySelector('#sl-pr').onclick = pr;
    m.el.querySelector('#sl-pdf').onclick = () => { UI.toast('In the print window choose "Save as PDF" as the destination.', 'info'); pr(); };
  }
};

Router.register('payroll', host => {
  const ST = Payroll._st || (Payroll._st = { month: monthKey(todayStr()), unmarked: false });
  host.innerHTML = UI.pageHead('Payroll & Salary Slips', 'Salary is calculated from attendance – generate, finalize, pay and print the slip') + '<div id="pr-tabs"></div>';
  UI.tabs(host.querySelector('#pr-tabs'), [
    {
      id: 'month', label: 'Monthly Payroll', icon: 'calendar-range', render: b => {
        const draw = () => {
          b.innerHTML = `<div class="card"><div class="card-b" style="display:flex;gap:12px;align-items:center;flex-wrap:wrap"><label><b>Month</b></label><input type="month" class="input" id="pm" value="${ST.month}" max="${monthKey(todayStr())}" style="width:auto">
            <label class="chk"><input type="checkbox" id="pu" ${ST.unmarked ? 'checked' : ''}> Count unmarked working days (Mon–Sat) as absent</label><span class="spacer"></span>${can('payroll', 'create') ? UI.btn('Generate / refresh all', 'refresh-cw', 'id="pg"', 'btn-gold') : ''}</div></div>
            <div class="callout info">Per-day rate = gross ÷ days in the month. Absent days are deducted in full and half days at 50%; paid leave is not deducted. Sundays are not counted as unmarked.${ST.month === monthKey(todayStr()) ? ' <b>This month is not over yet – figures are provisional.</b>' : ''}</div><div class="card flush"><div id="pt"></div></div>`;
          b.querySelector('#pm').onchange = e => { ST.month = e.target.value || monthKey(todayStr()); draw(); }; b.querySelector('#pu').onchange = e => { ST.unmarked = e.target.checked; draw(); };
          const g = b.querySelector('#pg'); if (g) g.onclick = () => { let n = 0, skip = 0; DB.staff().filter(u => u.active !== false && Payroll.profile(u.id)).forEach(u => { const r = Payroll.generate(u.id, ST.month, ST.unmarked); if (r) n++; else skip++; }); UI.toast(`${n} slip(s) generated${skip ? `, ${skip} skipped` : ''}`); draw(); };
          UI.table(b.querySelector('#pt'), {
            module: 'payroll', csvName: 'payroll-' + ST.month, title: 'Payroll – ' + Payroll.label(ST.month), search: false, filters: [{ k: 'status', l: 'Status' }],
            rows: () => DB.staff().filter(u => u.active !== false).map(u => { const sl = Payroll.slip(u.id, ST.month), c = sl && sl.status !== 'Draft' ? sl : Payroll.compute(u.id, ST.month, ST.unmarked);
              return c ? { id: u.id, slipId: sl ? sl.id : '', name: u.name, role: u.role, gross: c.gross, present: c.present, half: c.half, leave: c.leave, absent: c.absentDays, unmarked: c.unmarked, ded: c.totalDeductions, net: c.net, status: sl ? sl.status : 'Not generated' } : { id: u.id, slipId: '', name: u.name, role: u.role, gross: 0, present: 0, half: 0, leave: 0, absent: 0, unmarked: 0, ded: 0, net: 0, status: 'No salary set' }; }),
            cols: [{ k: 'name', l: 'Staff', fmt: r => `<b>${esc(r.name)}</b><div class="muted small">${esc(r.role)}</div>`, csv: r => r.name }, { k: 'gross', l: 'Gross', fmt: r => fmtINR(r.gross), csv: r => r.gross }, { k: 'present', l: 'Present' }, { k: 'half', l: 'Half' }, { k: 'leave', l: 'Leave' }, { k: 'absent', l: 'Absent' }, { k: 'unmarked', l: 'Unmarked' },
              { k: 'ded', l: 'Deductions', fmt: r => fmtINR(r.ded), csv: r => r.ded }, { k: 'net', l: 'Net pay', fmt: r => `<b>${fmtINR(r.net)}</b>`, csv: r => r.net }, { k: 'status', l: 'Status', fmt: r => r.status === 'No salary set' ? '<span class="muted">No salary set</span>' : UI.badge(r.status) }],
            actions: r => { if (r.status === 'No salary set') return can('payroll', 'edit') ? UI.iconBtn('settings-2', 'Set up salary', `data-act="setup" data-id="${r.id}"`) : ''; const st = r.status;
              return (st === 'Not generated' || st === 'Draft' ? UI.iconBtn('calculator', 'Generate / refresh slip', `data-act="gen" data-id="${r.id}"`) : '') + (r.slipId ? UI.iconBtn('file-text', 'View salary slip', `data-act="view" data-id="${r.id}"`) : '') + (st === 'Draft' && can('payroll', 'approve') ? UI.iconBtn('badge-check', 'Finalize', `data-act="fin" data-id="${r.id}"`) : '') + (st === 'Finalized' && can('payroll', 'approve') ? UI.iconBtn('banknote', 'Mark paid', `data-act="paid" data-id="${r.id}"`) + UI.iconBtn('undo-2', 'Reopen', `data-act="reopen" data-id="${r.id}"`) : ''); },
            onAction: (a, uid) => { const sl = Payroll.slip(uid, ST.month);
              if (a === 'setup') Payroll.setupForm(uid); else if (a === 'gen') { if (Payroll.generate(uid, ST.month, ST.unmarked)) draw(); } else if (a === 'view') Payroll.view(sl.id); else if (a === 'fin') Payroll.finalize(sl.id); else if (a === 'paid') Payroll.paidForm(sl.id); else if (a === 'reopen') Payroll.reopen(sl.id); },
            summary: rows => `<tr><td colspan="8">Total net payable (${rows.filter(r => r.status !== 'No salary set').length} staff)</td><td>${fmtINR(round2(rows.reduce((s, r) => s + r.net, 0)))}</td><td></td></tr>`
          });
        }; draw();
      }
    },
    {
      id: 'setup', label: 'Salary Setup', icon: 'settings-2', render: b => {
        b.innerHTML = `<div class="callout warn">Demo salaries are sample figures only – replace them with the real salary of each staff member.</div><div class="card flush"><div id="ss"></div></div>`;
        UI.table(b.querySelector('#ss'), {
          module: 'payroll', csvName: 'salary-setup', title: 'Salary setup', search: false,
          rows: () => DB.staff().filter(u => u.active !== false).map(u => { const p = Payroll.profile(u.id); return { id: u.id, name: u.name, role: u.role, basic: p ? p.basic : 0, hra: p ? p.hra : 0, other: p ? p.otherAllowance : 0, gross: p ? Payroll.gross(p) : 0, ded: p ? num(p.pf) + num(p.otherDeduction) : 0, set: !!p }; }),
          cols: [{ k: 'name', l: 'Staff', fmt: r => `<b>${esc(r.name)}</b><div class="muted small">${esc(r.role)}</div>`, csv: r => r.name }, { k: 'basic', l: 'Basic', fmt: r => r.set ? fmtINR(r.basic) : '—', csv: r => r.basic }, { k: 'hra', l: 'HRA', fmt: r => r.set ? fmtINR(r.hra) : '—', csv: r => r.hra }, { k: 'other', l: 'Other allow.', fmt: r => r.set ? fmtINR(r.other) : '—', csv: r => r.other },
            { k: 'gross', l: 'Gross / month', fmt: r => r.set ? `<b>${fmtINR(r.gross)}</b>` : '<span class="muted">Not set</span>', csv: r => r.gross }, { k: 'ded', l: 'Fixed deductions', fmt: r => r.set ? fmtINR(r.ded) : '—', csv: r => r.ded }],
          actions: r => can('payroll', 'edit') ? UI.iconBtn('pencil', 'Edit salary', `data-act="e" data-id="${r.id}"`) : '', onAction: (a, id) => Payroll.setupForm(id)
        });
      }
    },
    {
      id: 'register', label: 'Payslip Register', icon: 'files', render: b => {
        b.innerHTML = '<div class="card flush"><div id="rg"></div></div>';
        UI.table(b.querySelector('#rg'), {
          module: 'payroll', csvName: 'payslip-register', title: 'Payslip register', filters: [{ k: 'month', l: 'Months' }, { k: 'status', l: 'Status' }],
          rows: () => DB.all('payslips').slice().sort((x, y) => x.month < y.month ? 1 : x.userName > y.userName ? 1 : -1).map(s => ({ id: s.id, slipNo: s.slipNo, month: s.month, name: s.userName, net: s.net, status: s.status, paidOn: s.paidOn || '' })),
          cols: [{ k: 'slipNo', l: 'Slip no.', fmt: r => `<span class="idc">${esc(r.slipNo)}</span>` }, { k: 'month', l: 'Month', fmt: r => Payroll.label(r.month), csv: r => r.month }, { k: 'name', l: 'Staff' }, { k: 'net', l: 'Net pay', fmt: r => fmtINR(r.net), csv: r => r.net }, { k: 'status', l: 'Status', fmt: r => UI.badge(r.status) }, { k: 'paidOn', l: 'Paid on', fmt: r => r.paidOn ? fmtDate(r.paidOn) : '—', csv: r => r.paidOn }],
          onRow: r => Payroll.view(r.id), empty: { icon: 'files', title: 'No salary slips yet', text: 'Generate them from the Monthly Payroll tab.' }
        });
      }
    }
  ], { key: 'payroll' });
});
