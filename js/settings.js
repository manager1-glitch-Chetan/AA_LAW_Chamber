'use strict';
/* Masters & Settings */
function inlineForm(host, fields, values, onSave, label) {
  host.innerHTML = `<form class="form-grid" novalidate>${fields.map(f => UI.fieldHtml(f, values[f.name])).join('')}<div class="field full"><div><button type="button" class="btn btn-primary" data-save>${label || 'Save changes'}</button></div></div></form>`;
  const form = host.querySelector('form'); form.addEventListener('submit', e => e.preventDefault());
  host.querySelector('[data-save]').onclick = async () => { const v = UI.collect(form, fields); if (!v) return; try { await onSave(v, form); } catch (e) { UI.toast(e.message, 'error'); } };
  return form;
}

const Settings = {
  renderMasters(host) {
    const keys = Object.keys(MASTER_DEFS); let cur = Settings._mk || keys[0];
    const draw = () => {
      const def = MASTER_DEFS[cur], items = M.list(cur), canEdit = can('settings', 'edit');
      host.innerHTML = `<div class="grid" style="grid-template-columns:260px 1fr;align-items:start"><div class="card flush"><div class="card-b"><ul class="list">${keys.map(k => `<li><a href="javascript:void(0)" data-mk="${k}" style="${k === cur ? 'font-weight:700;color:var(--gold)' : ''}">${MASTER_DEFS[k].label}</a><span class="tag">${M.list(k).length}</span></li>`).join('')}</ul></div></div>
        <div class="card"><div class="card-h"><h3>${def.label}</h3></div><div class="card-b">
        <div class="callout info small">Dropdowns across the application read from these lists. Items that are already used cannot be deleted – deactivate them instead. Renaming updates all existing records automatically.</div>
        ${canEdit ? `<div style="display:flex;gap:8px;margin-bottom:14px"><input class="input" id="m-new" placeholder="Add new ${esc(def.label.replace(' Master', ''))}…" style="max-width:340px"><button class="btn btn-primary" id="m-add"><i data-lucide="plus"></i> Add</button></div>` : ''}
        <div class="master-list">${items.map(it => { const n = M.usage(cur, it.name), sys = def.system && def.system.includes(it.name); return `<span class="mi ${it.active === false ? 'off' : ''}"><span>${esc(it.name)}</span><span class="tag" title="Records using this item">${n}</span>${canEdit ? `${sys ? '' : UI.iconBtn('pencil', 'Rename', `data-ren="${it.id}"`)}${UI.iconBtn(it.active === false ? 'eye' : 'eye-off', it.active === false ? 'Activate' : 'Deactivate', `data-tog="${it.id}"`)}${sys ? '' : UI.iconBtn('trash-2', 'Delete', `data-del="${it.id}"`, 'danger')}` : ''}</span>`; }).join('')}</div></div></div></div>`;
      UI.icons();
      host.querySelectorAll('[data-mk]').forEach(a => a.onclick = () => { cur = Settings._mk = a.dataset.mk; draw(); });
      const add = host.querySelector('#m-add'); if (!add) return;
      const doAdd = () => {
        const inp = host.querySelector('#m-new'), name = inp.value.trim(); if (!name) return UI.toast('Enter a name', 'error');
        if (items.some(x => x.name.toLowerCase() === name.toLowerCase())) return UI.toast('This item already exists', 'error');
        items.push({ id: 'M' + Date.now().toString(36), name, active: true }); DB._save('masters'); Log('Record Created', 'settings', cur, name); UI.toast('Added'); draw();
      };
      add.onclick = doAdd; host.querySelector('#m-new').onkeydown = e => { if (e.key === 'Enter') doAdd(); };
      host.querySelectorAll('[data-tog]').forEach(b => b.onclick = () => { const it = items.find(x => x.id === b.dataset.tog); if (def.system && def.system.includes(it.name) && it.active !== false) return UI.toast('System status values cannot be deactivated.', 'warning'); it.active = it.active === false; DB._save('masters'); Log('Record Updated', 'settings', cur, `${it.name} ${it.active ? 'activated' : 'deactivated'}`); draw(); });
      host.querySelectorAll('[data-ren]').forEach(b => b.onclick = () => {
        const it = items.find(x => x.id === b.dataset.ren);
        UI.formModal({
          title: 'Rename ' + esc(it.name), size: 'sm', fields: [{ name: 'name', label: 'Name', required: true, full: true }], values: { name: it.name },
          onSave: v => {
            if (items.some(x => x.id !== it.id && x.name.toLowerCase() === v.name.toLowerCase())) throw new Error('Another item already has this name');
            const old = it.name; it.name = v.name; DB._save('masters');
            def.refs.forEach(([col, f]) => { DB.all(col).forEach(r => { if (Array.isArray(r[f])) r[f] = r[f].map(x => x === old ? v.name : x); else if (r[f] === old) r[f] = v.name; }); DB._save(col); });
            Log('Record Updated', 'settings', cur, `Renamed ${old} → ${v.name}`); UI.toast('Renamed and linked records updated'); draw();
          }
        });
      });
      host.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
        const it = items.find(x => x.id === b.dataset.del), n = M.usage(cur, it.name);
        if (n > 0) return UI.toast(`"${it.name}" is used by ${n} record(s) and cannot be deleted. Deactivate it instead.`, 'warning');
        if (!await UI.confirm(`Delete <b>${esc(it.name)}</b> from ${def.label}?`, { danger: true, ok: 'Delete' })) return;
        items.splice(items.indexOf(it), 1); DB._save('masters'); Log('Record Deleted', 'settings', cur, it.name); draw();
      });
    };
    draw();
  },

  renderFirm(host) {
    const s = getSettings(), f = s.firm, ro = !can('settings', 'edit');
    const fields = [{ section: 'Firm information' }, { name: 'name', label: 'Firm name', required: true }, { name: 'tagline', label: 'Subtitle' }, { name: 'proprietor', label: 'Advocate / signatory name', hint: 'Printed under the signature on quotations, invoices and salary slips.' }, { name: 'address', label: 'Office address', type: 'textarea', full: true, hint: 'Printed on invoices, receipts, quotations and salary slips.' },
      { name: 'phone', label: 'Phone', type: 'tel' }, { name: 'email', label: 'Email', type: 'email' }, { name: 'website', label: 'Website' }, { name: 'gstin', label: 'GST registration no.', hint: 'Leave blank if not registered.' }, { name: 'pan', label: 'PAN' },
      { section: 'Bank details for invoices' }, { name: 'bankName', label: 'Bank name' }, { name: 'bankAccount', label: 'Account number' }, { name: 'bankIfsc', label: 'IFSC' }, { name: 'upi', label: 'UPI ID' },
      { section: 'Logo' }, { name: 'logoFile', label: 'Upload logo (PNG/JPG, max 300 KB)', type: 'file', accept: 'image/png,image/jpeg' }, { name: 'removeLogo', label: 'Remove logo', type: 'checkbox', checkLabel: 'Remove existing logo' }];
    inlineForm(host, fields, f, async v => {
      if (ro) return UI.toast('You do not have permission to edit settings.', 'error');
      const file = v.logoFile[0]; let logo = f.logo;
      if (file) { if (file.size > 300 * 1024) throw new Error('Logo is larger than 300 KB'); logo = await blobToDataUrl(file); }
      if (v.removeLogo) logo = '';
      ['name', 'tagline', 'proprietor', 'address', 'phone', 'email', 'website', 'gstin', 'pan', 'bankName', 'bankAccount', 'bankIfsc', 'upi'].forEach(k => f[k] = v[k]); f.logo = logo;
      saveSettings(); Log('Record Updated', 'settings', 'firm', 'Firm information'); App.buildSidebar(); Router.resolve(); UI.toast('Firm information saved');
    });
  },

  renderNumbering(host) {
    const s = getSettings();
    const fields = [{ section: 'Document numbering' }, { name: 'invoiceFormat', label: 'Invoice number format', required: true, hint: 'Tokens: {YYYY} {YY} {MM} {NNNN} (sequence). Example: AALC/INV/{YYYY}/{NNNN}' }, { name: 'receiptFormat', label: 'Receipt number format', required: true }, { name: 'quotationFormat', label: 'Quotation number format', required: true }, { name: 'slipFormat', label: 'Salary slip number format', required: true, hint: 'Example: AALC/SLP/{YYYY}/{MM}/{NNN}' }, { name: 'quotationTerms', label: 'Default quotation terms', type: 'textarea', rows: 5, full: true, hint: 'Editable text printed on every new quotation. Review it with your own terms.' },
      { section: 'Tax configuration' }, { name: 'taxEnabled', label: 'Tax', type: 'checkbox', checkLabel: 'Apply tax on professional, consultation and documentation fees' }, { name: 'taxLabel', label: 'Tax label (e.g. GST)', required: true }, { name: 'taxRate', label: 'Default tax rate (%)', type: 'number', min: 0, step: '0.01', required: true, hint: 'Court fees and reimbursable expenses are not taxed. Editable per invoice.' },
      { section: 'Display' }, { name: 'dateFormat', label: 'Date format', type: 'select', options: ['DD/MM/YYYY', 'DD-MMM-YYYY', 'YYYY-MM-DD'], placeholder: false }, { name: 'currency', label: 'Currency', readonly: true }];
    const form = inlineForm(host, fields, { invoiceFormat: s.invoiceFormat, receiptFormat: s.receiptFormat, quotationFormat: s.quotationFormat, slipFormat: s.slipFormat, quotationTerms: s.quotationTerms, taxEnabled: s.tax.enabled, taxLabel: s.tax.label, taxRate: s.tax.rate, dateFormat: s.dateFormat, currency: 'INR (₹)' }, v => {
      if (!can('settings', 'edit')) return UI.toast('You do not have permission to edit settings.', 'error');
      if (![v.invoiceFormat, v.receiptFormat, v.quotationFormat, v.slipFormat].every(x => /\{N+\}/.test(x))) throw new Error('Formats must contain a sequence token such as {NNNN}');
      s.invoiceFormat = v.invoiceFormat; s.receiptFormat = v.receiptFormat; s.quotationFormat = v.quotationFormat; s.slipFormat = v.slipFormat; s.quotationTerms = v.quotationTerms; s.tax = { enabled: v.taxEnabled, label: v.taxLabel, rate: v.taxRate }; s.dateFormat = v.dateFormat;
      saveSettings(); Log('Record Updated', 'settings', 'numbering', 'Numbering / tax / date format'); UI.toast('Settings saved');
    });
    form.querySelector('[data-field="invoiceFormat"]').insertAdjacentHTML('beforeend', `<small class="hint" id="pv-inv"></small>`);
    const pv = () => { const e = form.querySelector('#pv-inv'); if (e) e.textContent = 'Next number preview: ' + fmtNumber(form.querySelector('#f_invoiceFormat').value || '', (DB.obj('counters', {}).invoiceSeq || 0) + 1); };
    form.addEventListener('input', pv); pv();
  },

  renderPrefs(host) {
    const s = getSettings();
    const fields = [{ section: 'Hearing & reminder settings' }, { name: 'hearingDays', label: 'Notify for hearings within (days)', type: 'number', min: 0, required: true }, { name: 'urgentDays', label: 'Highlight hearing as urgent within (days)', type: 'number', min: 0, required: true },
      { name: 'taskDays', label: 'Notify for payments/tasks due within (days)', type: 'number', min: 0, required: true }, { name: 'invoiceDueDays', label: 'Default invoice due period (days)', type: 'number', min: 0, required: true },
      { section: 'Application preferences' }, { name: 'pageSize', label: 'Rows per page in tables', type: 'select', options: ['10', '15', '25', '50'], placeholder: false }, { name: 'halfDayHours', label: 'Working hours below which attendance becomes Half Day', type: 'number', min: 1, step: '0.5', required: true },
      { name: 'countryCode', label: 'Default country code for WhatsApp numbers', required: true }, { name: 'attPhoto', label: 'Face-scan attendance', type: 'checkbox', checkLabel: 'Take a camera photo at check-in / check-out' }, { name: 'requiredDocs', label: 'Required document categories per active case', type: 'multi', options: M.names('docCategories'), full: true, hint: 'Cases missing these categories appear under "Pending document requirements" on the dashboard.' }];
    inlineForm(host, fields, { ...s.reminder, ...s.prefs, pageSize: String(s.prefs.pageSize) }, v => {
      if (!can('settings', 'edit')) return UI.toast('You do not have permission to edit settings.', 'error');
      s.reminder = { hearingDays: v.hearingDays, urgentDays: v.urgentDays, taskDays: v.taskDays, invoiceDueDays: v.invoiceDueDays };
      s.prefs = { attPhoto: v.attPhoto, pageSize: +v.pageSize, halfDayHours: v.halfDayHours, countryCode: v.countryCode, requiredDocs: v.requiredDocs };
      saveSettings(); Log('Record Updated', 'settings', 'preferences', 'Reminder / preferences'); UI.toast('Preferences saved');
    });
  },

  renderBackup(host) {
    const canEdit = can('settings', 'edit');
    host.innerHTML = `<div class="grid g2">
      <div class="card"><div class="card-h"><h3>Backup (JSON)</h3></div><div class="card-b"><p>Downloads all records and uploaded files in a single JSON file that can be restored later.</p>
        <label class="chk"><input type="checkbox" id="bk-files" checked> Include uploaded files (larger file)</label><br><br>${UI.btn('Download backup', 'download', 'id="bk-go"', 'btn-primary')}</div></div>
      <div class="card"><div class="card-h"><h3>Restore</h3></div><div class="card-b"><p>Replaces <b>all current data</b> with the contents of a backup file.</p><input type="file" class="input" id="rs-file" accept=".json,application/json"><br><br>${UI.btn('Restore from file', 'upload', 'id="rs-go"', 'btn-danger')}</div></div>
      <div class="card"><div class="card-h"><h3>Reset demo data</h3></div><div class="card-b"><p>Deletes everything stored in this browser and reloads the original sample records.</p>${UI.btn('Reset to demo data', 'rotate-ccw', 'id="reset-go"', 'btn-outline')}</div></div>
      <div class="card"><div class="card-h"><h3>Supabase readiness</h3></div><div class="card-b small muted">All data access goes through <code>DB</code>, <code>FileStore</code> and <code>can()</code> in <code>js/storage.js</code> / <code>js/app.js</code>. For production, map collections to Postgres tables, <code>FileStore</code> to Supabase Storage, <code>can()</code> to Row Level Security, and <code>Log()</code> to an audit table. Role checks in this prototype only hide UI – they must be enforced server-side.</div></div></div>`;
    UI.icons();
    host.querySelector('#bk-go').onclick = async () => { UI.toast('Preparing backup…', 'info'); const b = await Backup.build(host.querySelector('#bk-files').checked); UI.download(`AA-Law-Chambers-backup-${todayStr()}.json`, JSON.stringify(b), 'application/json'); Log('Backup', 'settings', '', 'JSON backup exported'); };
    host.querySelector('#rs-go').onclick = async () => {
      if (!canEdit) return UI.toast('You do not have permission to restore data.', 'error');
      const f = host.querySelector('#rs-file').files[0]; if (!f) return UI.toast('Choose a backup file first', 'error');
      if (!await UI.confirm('This will <b>replace all current data</b> with the backup. Continue?', { danger: true, ok: 'Restore' })) return;
      try { await Backup.restore(JSON.parse(await f.text())); UI.toast('Backup restored. Reloading…'); setTimeout(() => location.reload(), 900); } catch (e) { UI.toast('Restore failed: ' + e.message, 'error'); }
    };
    host.querySelector('#reset-go').onclick = async () => {
      if (!canEdit) return UI.toast('You do not have permission.', 'error');
      if (!await UI.confirm('Delete <b>all data</b> in this browser and reload demo records?', { danger: true, ok: 'Reset' })) return;
      Backup.wipe(); try { await FileStore.clear(); } catch (e) { /* ignore */ } sessionStorage.removeItem('aalc_uid'); location.hash = ''; location.reload();
    };
  }
};

Router.register('settings', host => {
  host.innerHTML = UI.pageHead('Masters & Settings', 'Central configuration – all dropdown values come from these masters') + '<div id="set-tabs"></div>';
  UI.tabs(host.querySelector('#set-tabs'), [
    { id: 'masters', label: 'Masters', icon: 'list', render: b => Settings.renderMasters(b) },
    { id: 'firm', label: 'Firm & Contact', icon: 'building-2', render: b => Settings.renderFirm(b) },
    { id: 'num', label: 'Numbering, Tax & Dates', icon: 'hash', render: b => Settings.renderNumbering(b) },
    { id: 'prefs', label: 'Reminders & Preferences', icon: 'bell-ring', render: b => Settings.renderPrefs(b) },
    { id: 'backup', label: 'Backup & Restore', icon: 'database-backup', render: b => Settings.renderBackup(b) }
  ], { key: 'settings' });
});
