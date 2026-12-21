'use strict';
/* =====================================================================
   AA LAW CHAMBERS – Application shell: auth, permissions, UI kit, layout
   ===================================================================== */

/* Logo for printed documents: custom upload from Settings, else the firm artwork on a navy plate */
function logoPlate(f) { return f.logo ? `<img class="logo" src="${f.logo}" alt="">` : `<img class="logo" src="${BRAND.full}" alt="" style="max-height:64px">`; }

const NAV = [
  { id: 'dashboard', label: 'Dashboard', icon: 'layout-dashboard' },
  { id: 'clients', label: 'Client Management', icon: 'users' },
  { id: 'cases', label: 'Case Management', icon: 'briefcase' },
  { id: 'documents', label: 'Document Management', icon: 'folder-open' },
  { id: 'proceedings', label: 'Court Proceedings', icon: 'gavel' },
  { id: 'calendar', label: 'Hearing Calendar', icon: 'calendar-days' },
  { id: 'tasks', label: 'Task Management', icon: 'list-checks' },
  { id: 'checklist', label: 'Daily Checklist', icon: 'clipboard-check' },
  { id: 'attendance', label: 'Attendance Management', icon: 'clock' },
  { id: 'payroll', label: 'Payroll & Salary Slips', icon: 'wallet' },
  { id: 'whatsapp', label: 'WhatsApp Integration', icon: 'message-circle' },
  { id: 'quotations', label: 'Quotations', icon: 'file-signature' },
  { id: 'invoicing', label: 'Invoicing', icon: 'file-text' },
  { id: 'payments', label: 'Payment Entry', icon: 'indian-rupee' },
  { id: 'reports', label: 'Reports & Analytics', icon: 'chart-column' },
  { id: 'users', label: 'User Management', icon: 'shield-check' },
  { id: 'settings', label: 'Masters & Settings', icon: 'settings' }
];

/* ---------------- Auth (DEMO ONLY – real auth must be enforced by the backend) ---------------- */
const Auth = {
  user: null,
  init() {
    const id = sessionStorage.getItem('aalc_uid'); const u = id && DB.find('users', id);
    if (u && u.active !== false) this.user = u;
    return !!this.user;
  },
  login(id) { this.user = DB.find('users', id); sessionStorage.setItem('aalc_uid', id); Log('User Login', 'users', id, 'Demo login'); },
  logout() { sessionStorage.removeItem('aalc_uid'); this.user = null; location.hash = ''; location.reload(); }
};
function can(mod, act) {
  const u = Auth.user; if (!u) return false;
  if (u.role === 'Super Admin') return true;
  const p = getSettings().permissions[u.role]; return !!(p && p[mod] && p[mod].includes(act));
}
function Log(action, module, recordId, detail, caseId) {
  const u = Auth.user || {};
  DB.insert('activity', { userId: u.id || '', userName: u.name || 'System', action, module, recordId: recordId || '', detail: detail || '', caseId: caseId || '', at: new Date().toISOString() });
  const a = DB.all('activity'); if (a.length > 2500) { a.splice(0, a.length - 2500); DB._save('activity'); }
}
function guard(mod, act) { if (!can(mod, act)) { UI.toast('You do not have permission to ' + act + ' in this module.', 'error'); return false; } return true; }

/* ---------------- Files (IndexedDB helpers) ---------------- */
const Files = {
  async save(file, prefix) {
    const key = prefix + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    await FileStore.put(key, file, { name: file.name, type: file.type }); return key;
  },
  async download(key, name) {
    try {
      const r = await FileStore.get(key);
      if (!r) return UI.toast('File not found in browser storage (it may have been cleared).', 'warning');
      UI.download(name || r.name || 'file', r.blob);
    } catch (e) { UI.toast('Could not read file: ' + e.message, 'error'); }
  },
  async preview(key, name, type) {
    try {
      const r = await FileStore.get(key);
      if (!r) return UI.toast('File not found in browser storage.', 'warning');
      const url = URL.createObjectURL(r.blob); let body;
      if (/pdf/.test(type)) body = `<iframe class="preview-frame" src="${url}"></iframe>`;
      else if (/^image\//.test(type)) body = `<div class="preview-img"><img src="${url}" alt="${esc(name)}"></div>`;
      else if (/^text\//.test(type)) body = `<pre class="preview-text">${esc(await r.blob.text())}</pre>`;
      else body = UI.emptyState('file-question', 'Preview not available', 'This file type (' + esc(type || 'unknown') + ') cannot be previewed in the browser. Please download it.');
      UI.modal({ title: esc(name), size: 'xl', body, footer: `<button class="btn btn-outline" data-close>Close</button><button class="btn btn-primary" id="pv-dl"><i data-lucide="download"></i> Download</button>`, onClose: () => URL.revokeObjectURL(url) }).el.querySelector('#pv-dl').onclick = () => UI.download(name, r.blob);
    } catch (e) { UI.toast('Could not open file: ' + e.message, 'error'); }
  },
  remove(key) { if (key) FileStore.del(key).catch(() => { }); }
};

/* ---------------- UI kit ---------------- */
const PRINT_CSS = `*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}body{font-family:Arial,Helvetica,sans-serif;color:#1e293b;margin:24px;font-size:12px}h1,h2,h3{margin:0 0 6px;color:#5a4317}
table{width:100%;border-collapse:collapse;margin:10px 0}th,td{border:1px solid #cbd5e1;padding:6px 8px;text-align:left;vertical-align:top}th{background:#fbf6e4}
.r{text-align:right}.muted{color:#64748b}.inv-head{display:flex;justify-content:space-between;border-bottom:3px solid #5a4317;padding-bottom:10px;margin-bottom:14px}
.inv-title{font-size:22px;color:#5a4317;font-weight:700}.gold{color:#b8893b}.grid2{display:grid;grid-template-columns:1fr 1fr;gap:16px}.box{border:1px solid #cbd5e1;padding:10px;border-radius:4px}
.total td{font-weight:700;background:#f8fafc}.sign{margin-top:60px;text-align:right}.sign div{display:inline-block;border-top:1px solid #1e293b;padding-top:4px;min-width:200px;text-align:center}
.stamp{display:inline-block;border:2px solid;padding:2px 10px;font-weight:700;transform:rotate(-6deg);border-radius:4px}.logo{max-height:56px;margin-right:10px}@page{margin:12mm}`;

const BADGE_MAP = {
  green: ['Active', 'Paid', 'Completed', 'Accepted', 'Present', 'Held', 'Valid', 'Sent', 'Done'],
  orange: ['Pending', 'Partially Paid', 'In Progress', 'Half Day', 'Medium', 'Prepared', 'Queued'],
  red: ['Overdue', 'Rejected', 'Cancelled', 'Absent', 'High', 'Urgent', 'Reversed', 'Error', 'Missed', 'Backend error'],
  blue: ['New', 'Finalized', 'Issued', 'Scheduled', 'Low', 'Sent to backend'],
  grey: ['Closed', 'Disposed', 'Draft', 'Expired', 'Not generated', 'Inactive', 'Leave', 'Rescheduled']
};
const normOpts = o => (o || []).map(x => typeof x === 'object' ? x : { v: x, l: x });
const labelOf = (opts, v) => { const o = normOpts(opts).find(x => x.v === v); return o ? o.l : (v || ''); };
const selectOpts = (opts, val, ph) => (ph === false ? '' : `<option value="">${esc(ph ?? '— Select —')}</option>`) + normOpts(opts).map(o => `<option value="${esc(o.v)}" ${o.v === val ? 'selected' : ''}>${esc(o.l)}</option>`).join('');

const UI = {
  _stack: [], _tabState: {},
  icons() { if (window.lucide) try { lucide.createIcons(); } catch (e) { /* icons optional */ } },
  spinner: () => '<div class="loading"><div class="spinner"></div><span>Loading…</span></div>',
  badge(t) {
    if (t === undefined || t === null || t === '') return '—';
    let c = 'grey'; for (const k in BADGE_MAP) if (BADGE_MAP[k].some(x => String(t).startsWith(x))) { c = k; break; }
    return `<span class="badge b-${c}">${esc(t)}</span>`;
  },
  emptyState(icon, title, text, btn) { return `<div class="empty"><i data-lucide="${icon}"></i><h4>${title}</h4><p>${text || ''}</p>${btn || ''}</div>`; },
  pageHead(title, sub, actions) { return `<div class="page-head"><div><h1>${title}</h1>${sub ? `<p>${sub}</p>` : ''}</div><div class="page-actions">${actions || ''}</div></div>`; },
  card(title, body, actions, cls) { return `<section class="card ${cls || ''}"><div class="card-h"><h3>${title}</h3><div>${actions || ''}</div></div><div class="card-b">${body}</div></section>`; },
  kv(l, v) { return `<div class="kv"><span>${l}</span><b>${v === undefined || v === '' || v === null ? '—' : v}</b></div>`; },
  btn: (label, icon, attrs, cls) => `<button class="btn ${cls || 'btn-outline'}" ${attrs || ''}>${icon ? `<i data-lucide="${icon}"></i>` : ''}${label}</button>`,
  iconBtn: (icon, title, attrs, cls) => `<button class="btn-icon ${cls || ''}" title="${title}" aria-label="${title}" ${attrs}><i data-lucide="${icon}"></i></button>`,

  toast(msg, type = 'success') {
    const t = document.createElement('div'); t.className = 'toast t-' + type;
    t.innerHTML = `<i data-lucide="${{ success: 'circle-check', error: 'circle-alert', warning: 'triangle-alert', info: 'info' }[type] || 'info'}"></i><span>${esc(msg)}</span>`;
    document.getElementById('toast-root').appendChild(t); UI.icons();
    setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 300); }, type === 'error' ? 6000 : 3500);
  },
  modal({ title, body, footer, size = 'md', onClose }) {
    const ov = document.createElement('div'); ov.className = 'modal-overlay';
    ov.innerHTML = `<div class="modal modal-${size}" role="dialog" aria-modal="true"><div class="modal-h"><h3>${title}</h3><button class="btn-icon" data-close aria-label="Close"><i data-lucide="x"></i></button></div><div class="modal-b">${body || ''}</div>${footer ? `<div class="modal-f">${footer}</div>` : ''}</div>`;
    document.getElementById('modal-root').appendChild(ov);
    const api = { el: ov, close() { if (!ov.isConnected) return; ov.remove(); UI._stack = UI._stack.filter(x => x !== api); onClose && onClose(); } };
    ov.addEventListener('click', e => { if (e.target.closest('[data-close]')) api.close(); });
    UI._stack.push(api); UI.icons(); return api;
  },
  confirm(msg, { title = 'Please confirm', ok = 'Confirm', danger = false } = {}) {
    return new Promise(res => {
      const m = UI.modal({ title, size: 'sm', body: `<p class="confirm-msg">${msg}</p>`, footer: `<button class="btn btn-outline" data-close>Cancel</button><button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" id="cf-yes">${ok}</button>`, onClose: () => res(false) });
      m.el.querySelector('#cf-yes').onclick = () => { res(true); m.close(); };
    });
  },
  askText(title, label, { required = true, ok = 'Submit', danger = false } = {}) {
    return new Promise(res => {
      const m = UI.modal({ title, size: 'sm', body: `<div class="field"><label>${esc(label)}${required ? ' <span class="req">*</span>' : ''}</label><textarea class="input" id="ask-t" rows="3"></textarea><small class="field-error"></small></div>`, footer: `<button class="btn btn-outline" data-close>Cancel</button><button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" id="ask-ok">${ok}</button>`, onClose: () => res(null) });
      m.el.querySelector('#ask-ok').onclick = () => { const v = m.el.querySelector('#ask-t').value.trim(); if (required && !v) { m.el.querySelector('.field-error').textContent = 'This field is required'; return; } res(v); m.close(); };
    });
  },

  /* ---- forms ---- */
  fieldHtml(f, val) {
    if (f.section) return `<div class="form-section">${esc(f.section)}</div>`;
    const id = 'f_' + f.name, req = f.required ? '<span class="req">*</span>' : '', ro = f.readonly ? 'readonly' : '';
    let input = '';
    switch (f.type || 'text') {
      case 'textarea': input = `<textarea class="input" id="${id}" rows="${f.rows || 3}" ${ro} placeholder="${esc(f.placeholder || '')}">${esc(val)}</textarea>`; break;
      case 'select': input = `<select class="input" id="${id}">${selectOpts(f.options, val, f.placeholder)}</select>`; break;
      case 'search': input = `<input class="input" id="${id}" list="dl_${f.name}" autocomplete="off" placeholder="Type to search…" value="${esc(labelOf(f.options, val))}"><datalist id="dl_${f.name}">${normOpts(f.options).map(o => `<option value="${esc(o.l)}"></option>`).join('')}</datalist>`; break;
      case 'multi': input = `<div class="multi" id="${id}">${normOpts(f.options).map(o => `<label><input type="checkbox" value="${esc(o.v)}" ${(val || []).includes(o.v) ? 'checked' : ''}> ${esc(o.l)}</label>`).join('') || '<em class="muted">No options available</em>'}</div>`; break;
      case 'checkbox': input = `<label class="chk"><input type="checkbox" id="${id}" ${val ? 'checked' : ''}> ${esc(f.checkLabel || '')}</label>`; break;
      case 'file': input = `<input class="input" type="file" id="${id}" ${f.multiple ? 'multiple' : ''} accept="${esc(f.accept || '')}">`; break;
      default: input = `<input class="input" type="${f.type || 'text'}" id="${id}" value="${esc(val)}" ${ro} ${f.min !== undefined ? `min="${f.min}"` : ''} ${f.step ? `step="${f.step}"` : ''} placeholder="${esc(f.placeholder || '')}">`;
    }
    return `<div class="field ${f.full ? 'full' : ''}" data-field="${f.name}"><label for="${id}">${esc(f.label)} ${req}</label>${input}${f.hint ? `<small class="hint">${esc(f.hint)}</small>` : ''}<small class="field-error"></small></div>`;
  },
  readField(root, f) {
    const t = f.type || 'text', el = root.querySelector('#f_' + f.name); let v, bad = '';
    if (t === 'multi') v = [...el.querySelectorAll('input:checked')].map(i => i.value);
    else if (t === 'checkbox') v = el.checked;
    else if (t === 'file') v = [...el.files];
    else if (t === 'search') { const typed = el.value.trim(), o = normOpts(f.options).find(o => o.l === typed); v = o ? o.v : ''; if (typed && !o) bad = 'Please choose a value from the list'; }
    else if (t === 'number') v = el.value === '' ? '' : Number(el.value);
    else v = typeof el.value === 'string' ? el.value.trim() : el.value;
    return { v, bad };
  },
  collect(root, fields) {
    const vals = {}; let ok = true, first = null;
    root.querySelectorAll('.field-error').forEach(e => e.textContent = ''); root.querySelectorAll('.invalid').forEach(e => e.classList.remove('invalid'));
    const fail = (f, msg) => { const w = root.querySelector(`[data-field="${f.name}"]`); w.querySelector('.field-error').textContent = msg; w.classList.add('invalid'); ok = false; first = first || w; };
    fields.forEach(f => { if (f.section) return; const { v, bad } = UI.readField(root, f); vals[f.name] = v; if (bad) return fail(f, bad); });
    fields.forEach(f => {
      if (f.section || root.querySelector(`[data-field="${f.name}"]`).classList.contains('invalid')) return;
      const v = vals[f.name], t = f.type || 'text';
      const empty = v === '' || v === undefined || (Array.isArray(v) && !v.length) || (t === 'checkbox' && !v);
      if (f.required && empty) return fail(f, (f.label || 'This field') + ' is required');
      if (!empty && f.type === 'email' && !/^\S+@\S+\.\S+$/.test(v)) return fail(f, 'Enter a valid email address');
      if (!empty && f.type === 'tel' && !/^[0-9+\-\s()]{7,15}$/.test(v)) return fail(f, 'Enter a valid phone number');
      if (!empty && t === 'number' && f.min !== undefined && v < f.min) return fail(f, 'Minimum value is ' + f.min);
      if (!empty && f.validate) { const m = f.validate(v, vals); if (m) return fail(f, m); }
    });
    if (!ok) { first && first.scrollIntoView({ block: 'center', behavior: 'smooth' }); return null; }
    return vals;
  },
  formModal(o) {
    const fields = o.fields.map(f => ({ ...f })), vals = o.values || {};
    const footer = (o.extra || []).map(b => `<button type="button" class="btn ${b.cls || 'btn-outline'}" data-extra="${b.id}">${b.label}</button>`).join('') +
      `<button type="button" class="btn btn-outline" data-close>Cancel</button><button type="button" class="btn btn-primary" data-save>${o.saveLabel || 'Save'}</button>`;
    const m = UI.modal({ title: o.title, size: o.size || 'lg', body: `<form class="form-grid" novalidate>${fields.map(f => UI.fieldHtml(f, vals[f.name])).join('')}</form>`, footer });
    const form = m.el.querySelector('form'); form.addEventListener('submit', e => e.preventDefault());
    const byName = n => fields.find(f => f.name === n);
    const ctx = {
      modal: m, el: form,
      get(n) { return UI.readField(form, byName(n)).v; },
      set(n, v) { const f = byName(n), el = form.querySelector('#f_' + n); if (!el) return; if (f.type === 'checkbox') el.checked = !!v; else if (f.type === 'search') el.value = labelOf(f.options, v); else el.value = v ?? ''; },
      setOptions(n, opts) {
        const f = byName(n), el = form.querySelector('#f_' + n); const cur = UI.readField(form, f).v; f.options = opts;
        if (f.type === 'select') { el.innerHTML = selectOpts(opts, cur, f.placeholder); }
        else if (f.type === 'search') { form.querySelector('#dl_' + n).innerHTML = normOpts(opts).map(o => `<option value="${esc(o.l)}"></option>`).join(''); if (!normOpts(opts).some(o => o.v === cur)) el.value = ''; }
        else if (f.type === 'multi') { el.innerHTML = normOpts(opts).map(o => `<label><input type="checkbox" value="${esc(o.v)}" ${(cur || []).includes(o.v) ? 'checked' : ''}> ${esc(o.l)}</label>`).join('') || '<em class="muted">No options available</em>'; }
      },
      setError(n, msg) { const w = form.querySelector(`[data-field="${n}"]`); w.querySelector('.field-error').textContent = msg; w.classList.add('invalid'); },
      fields
    };
    const doSave = async extra => {
      const v = UI.collect(form, fields); if (!v) return;
      const btns = m.el.querySelectorAll('.modal-f button'); btns.forEach(b => b.disabled = true);
      try { const r = await o.onSave(v, ctx, extra); if (r !== false) m.close(); } catch (err) { UI.toast(err.message || String(err), 'error'); }
      btns.forEach(b => b.disabled = false);
    };
    m.el.querySelector('[data-save]').onclick = () => doSave();
    m.el.querySelectorAll('[data-extra]').forEach(b => b.onclick = () => doSave(b.dataset.extra));
    if (o.onChange) { const h = e => { const w = e.target.closest('[data-field]'); if (w) o.onChange(w.dataset.field, ctx); }; form.addEventListener('input', h); form.addEventListener('change', h); }
    if (o.onOpen) o.onOpen(ctx);
    return m;
  },

  /* ---- data table ---- */
  table(host, o) {
    const st = { q: '', sort: null, dir: 1, page: 1, f: {} };
    const ps = o.pageSize || getSettings().prefs.pageSize || 15;
    const cols = o.cols;
    const val = (r, c) => c.csv ? c.csv(r) : (r[c.k] ?? '');
    let filters = (o.filters || []).map(f => ({ ...f }));
    const init = () => {
      const all = o.rows();
      filters.forEach(f => { f.opts = f.options || uniq(all.map(r => f.get ? f.get(r) : r[f.k]).filter(x => x !== undefined && x !== '')).sort(); });
      host.innerHTML = `<div class="tbl-wrap"><div class="toolbar">${o.search === false ? '' : '<div class="search-box"><i data-lucide="search"></i><input type="search" class="input" placeholder="Search…" data-q></div>'}
        ${filters.map(f => `<select class="input sel-sm" data-f="${f.k}"><option value="">All ${esc(f.l)}</option>${f.opts.map(x => `<option value="${esc(x)}">${esc(x)}</option>`).join('')}</select>`).join('')}
        <span class="spacer"></span>${o.toolbar || ''}
        ${o.module && can(o.module, 'export') || !o.module ? `<button class="btn btn-outline btn-sm" data-export title="Export CSV"><i data-lucide="download"></i> CSV</button><button class="btn btn-outline btn-sm" data-print title="Print"><i data-lucide="printer"></i></button>` : ''}</div>
        <div class="tbl-body"></div></div>`;
      UI.icons(); body();
    };
    const filtered = () => {
      let rows = o.rows();
      filters.forEach(f => { const v = st.f[f.k]; if (v) rows = rows.filter(r => String(f.get ? f.get(r) : r[f.k]) === v); });
      if (st.q) { const q = st.q.toLowerCase(); rows = rows.filter(r => (cols.map(c => val(r, c)).join(' ') + ' ' + r.id + ' ' + (o.searchExtra ? o.searchExtra(r) : '')).toLowerCase().includes(q)); }
      if (st.sort) { const c = cols.find(c => c.k === st.sort); const g = r => c.sortVal ? c.sortVal(r) : (r[c.k] ?? ''); rows = rows.slice().sort((a, b) => { const x = g(a), y = g(b); return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true })) * st.dir; }); }
      return rows;
    };
    const body = () => {
      const rows = filtered(), pages = Math.max(1, Math.ceil(rows.length / ps)); if (st.page > pages) st.page = pages;
      const slice = rows.slice((st.page - 1) * ps, st.page * ps), el = host.querySelector('.tbl-body');
      if (!rows.length) { el.innerHTML = (o.empty ? UI.emptyState(o.empty.icon || 'inbox', o.empty.title || 'No records found', o.empty.text || 'Try changing the search or filters.', o.empty.btn) : UI.emptyState('inbox', 'No records found', 'Try changing the search or filters.')); UI.icons(); return; }
      el.innerHTML = `<div class="table-scroll"><table class="tbl"><thead><tr>${cols.map(c => `<th data-sort="${c.k}" class="${c.cls || ''} ${c.sort === false ? 'nosort' : ''}">${c.l}${st.sort === c.k ? (st.dir > 0 ? ' ▲' : ' ▼') : ''}</th>`).join('')}${o.actions ? '<th class="r nosort">Actions</th>' : ''}</tr></thead>
        <tbody>${slice.map(r => `<tr data-id="${esc(r.id)}" class="${o.onRow ? 'clickable' : ''} ${o.rowClass ? o.rowClass(r) : ''}">${cols.map(c => `<td class="${c.cls || ''}" data-label="${esc(c.l)}">${c.fmt ? c.fmt(r) : esc(r[c.k] ?? '')}</td>`).join('')}${o.actions ? `<td class="r act-cell">${o.actions(r)}</td>` : ''}</tr>`).join('')}</tbody>
        ${o.summary ? `<tfoot>${o.summary(rows)}</tfoot>` : ''}</table></div>
        <div class="pager"><span>${rows.length} record${rows.length === 1 ? '' : 's'}</span><div><button class="btn btn-outline btn-sm" data-pg="-1" ${st.page <= 1 ? 'disabled' : ''}>Prev</button><span class="pg">Page ${st.page} / ${pages}</span><button class="btn btn-outline btn-sm" data-pg="1" ${st.page >= pages ? 'disabled' : ''}>Next</button></div></div>`;
      UI.icons();
    };
    host.addEventListener('click', e => {
      const th = e.target.closest('th[data-sort]'); if (th && !th.classList.contains('nosort')) { const k = th.dataset.sort; st.dir = st.sort === k ? -st.dir : 1; st.sort = k; body(); return; }
      const pg = e.target.closest('[data-pg]'); if (pg) { st.page += +pg.dataset.pg; body(); return; }
      if (e.target.closest('[data-export]')) { const rows = filtered(); UI.csv(o.csvName || 'export', cols.map(c => c.l.replace(/<[^>]+>/g, '')), rows.map(r => cols.map(c => val(r, c)))); return; }
      if (e.target.closest('[data-print]')) { const rows = filtered(); UI.printHtml(o.title || o.csvName || 'Report', `<h2>${esc(o.title || o.csvName || 'Report')}</h2><p class="muted">Generated ${fmtDateTime(new Date().toISOString())}</p>` + UI.plainTable(cols.map(c => c.l.replace(/<[^>]+>/g, '')), rows.map(r => cols.map(c => val(r, c))))); return; }
      const a = e.target.closest('[data-act]'); if (a && o.onAction) { e.stopPropagation(); const r = o.rows().find(x => x.id === a.dataset.id); o.onAction(a.dataset.act, a.dataset.id, r); return; }
      const tr = e.target.closest('tr[data-id]'); if (tr && o.onRow && !e.target.closest('a,button,input,select')) { const r = o.rows().find(x => x.id === tr.dataset.id); if (r) o.onRow(r); }
    });
    host.addEventListener('input', e => { if (e.target.matches('[data-q]')) { st.q = e.target.value; st.page = 1; body(); } });
    host.addEventListener('change', e => { if (e.target.matches('[data-f]')) { st.f[e.target.dataset.f] = e.target.value; st.page = 1; body(); } });
    init();
    return { refresh() { const q = host.querySelector('[data-q]'); if (!q) return init(); body(); }, state: st };
  },
  plainTable: (heads, rows) => `<table><thead><tr>${heads.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`,

  /* ---- tabs ---- */
  tabs(host, tabs, { key, active } = {}) {
    let cur = (key && UI._tabState[key]) || active || tabs[0].id; if (!tabs.some(t => t.id === cur)) cur = tabs[0].id;
    host.innerHTML = `<div class="tabs" role="tablist">${tabs.map(t => `<button class="tab" data-tab="${t.id}">${t.icon ? `<i data-lucide="${t.icon}"></i>` : ''}${t.label}${t.badge !== undefined ? `<span class="tab-badge">${t.badge}</span>` : ''}</button>`).join('')}</div><div class="tab-body"></div>`;
    const body = host.querySelector('.tab-body');
    const show = id => {
      cur = id; if (key) UI._tabState[key] = id;
      host.querySelectorAll('.tab').forEach(b => b.classList.toggle('active', b.dataset.tab === id));
      body.innerHTML = ''; tabs.find(t => t.id === id).render(body); UI.icons();
    };
    host.querySelector('.tabs').addEventListener('click', e => { const b = e.target.closest('[data-tab]'); if (b) show(b.dataset.tab); });
    show(cur); return { show };
  },

  /* ---- export / print ---- */
  download(name, content, mime) {
    const blob = content instanceof Blob ? content : new Blob([content], { type: mime || 'text/plain' });
    const url = URL.createObjectURL(blob), a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000);
  },
  csv(name, heads, rows) {
    const q = v => { v = String(v ?? '').replace(/<[^>]+>/g, ''); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    UI.download(name + '_' + todayStr() + '.csv', '\ufeff' + [heads, ...rows].map(r => r.map(q).join(',')).join('\r\n'), 'text/csv;charset=utf-8');
    UI.toast('CSV exported (' + rows.length + ' rows)');
  },
  printHtml(title, html) {
    const f = document.createElement('iframe'); f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0'; document.body.appendChild(f);
    const doc = f.contentWindow.document; doc.open(); doc.write(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>${PRINT_CSS}</style></head><body>${html}</body></html>`); doc.close();
    setTimeout(() => { try { f.contentWindow.focus(); f.contentWindow.print(); } catch (e) { UI.toast('Printing is not available in this browser.', 'error'); } setTimeout(() => f.remove(), 3000); }, 300);
  }
};


/* ---------------- Theme (light / dark) ---------------- */
const Theme = {
  get() { return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'; },
  set(t) {
    if (t === 'dark') document.documentElement.dataset.theme = 'dark'; else delete document.documentElement.dataset.theme;
    const browserTheme = document.querySelector('meta[name="theme-color"]');
    if (browserTheme) browserTheme.content = t === 'dark' ? '#1a160d' : '#f3e5b5';
    try { localStorage.setItem('aalc_theme', t); } catch (e) { /* storage may be unavailable */ }
    const m = document.querySelector('meta[name=theme-color]'); if (m) m.content = t === 'dark' ? '#14110a' : '#fbfbf5';
    const b = document.getElementById('theme-btn'); if (b) { b.innerHTML = `<i data-lucide="${t === 'dark' ? 'sun' : 'moon'}"></i>`; b.title = t === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'; UI.icons(); }
    if (window.Chart) this.charts();
  },
  toggle() { this.set(this.get() === 'dark' ? 'light' : 'dark'); if (typeof Router !== 'undefined' && Auth.user && /dashboard|^$/.test(location.hash.replace(/^#\/?/, '').split('/')[0])) Router.refresh(); },
  charts() { const cs = getComputedStyle(document.documentElement); Chart.defaults.color = cs.getPropertyValue('--muted').trim() || '#64748b'; Chart.defaults.borderColor = cs.getPropertyValue('--line').trim() || '#e2e8f0'; }
};

/* ---------------- App shell ---------------- */
const App = {
  start() {
    document.getElementById('login-screen').classList.add('hidden');
    document.getElementById('app').classList.remove('hidden');
    if (localStorage.getItem('aalc_collapsed') === '1') document.getElementById('app').classList.add('collapsed');
    const app = document.getElementById('app'); app.classList.add('enter'); setTimeout(() => app.classList.remove('enter'), 700);
    try { Checklist.ensure(Auth.user.id, todayStr()); } catch (e) { console.error(e); }
    this.buildSidebar(); this.buildTopbar(); this.buildBottomNav(); this.watchTables(); Theme.set(Theme.get()); Router.start();
  },
  buildBottomNav() {
    const want = ['dashboard', 'cases', 'calendar', 'tasks'];
    const items = want.map(id => NAV.find(n => n.id === id)).filter(n => n && can(n.id, 'view'));
    const short = { dashboard: 'Home', cases: 'Cases', calendar: 'Hearings', tasks: 'Tasks' };
    document.getElementById('bottom-nav').innerHTML = items.map(n => `<a href="#/${n.id}" data-nav="${n.id}"><i data-lucide="${n.icon}"></i><span>${short[n.id]}</span></a>`).join('') + '<button type="button" id="bn-more"><i data-lucide="layout-grid"></i><span>More</span></button>';
    document.getElementById('bn-more').onclick = () => document.getElementById('app').classList.add('nav-open');
    UI.icons();
  },
  /* On phones every table is shown as cards: copy each column heading onto its cells as a label */
  watchTables() {
    const host = document.getElementById('content'); let queued = false;
    const run = () => { queued = false; host.querySelectorAll('table.tbl:not([data-cards])').forEach(t => {
      const heads = [...t.querySelectorAll('thead th')].map(th => th.textContent.replace(/[▲▼]/g, '').trim());
      t.querySelectorAll('tr').forEach(tr => [...tr.children].forEach((td, i) => { if (td.tagName === 'TD') td.setAttribute('data-label', td.classList.contains('act-cell') ? '' : (heads[i] || '')); }));
      t.classList.add('cards'); t.dataset.cards = '1'; }); };
    new MutationObserver(() => { if (!queued) { queued = true; requestAnimationFrame(run); } }).observe(host, { childList: true, subtree: true }); run();
  },
  logoHtml() { const f = getSettings().firm; return `<img src="${f.logo || BRAND.emblem}" alt="${esc(f.name)} logo" class="brand-emblem">`; },
  buildSidebar() {
    const f = getSettings().firm;
    document.getElementById('sidebar').innerHTML = `<div class="brand">${this.logoHtml()}<div class="brand-text"><b>${esc(f.name)}</b><small>${esc(f.tagline)}</small></div></div>
      <nav>${NAV.filter(n => can(n.id, 'view')).map(n => `<a href="#/${n.id}" data-nav="${n.id}" title="${n.label}"><i data-lucide="${n.icon}"></i><span>${n.label}</span></a>`).join('')}</nav>
      <button class="collapse-btn" id="collapse-btn" title="Collapse sidebar"><i data-lucide="chevrons-left"></i><span>Collapse</span></button>`;
    document.getElementById('collapse-btn').onclick = () => { const a = document.getElementById('app'); a.classList.toggle('collapsed'); localStorage.setItem('aalc_collapsed', a.classList.contains('collapsed') ? '1' : '0'); };
    document.getElementById('sidebar').addEventListener('click', e => { if (e.target.closest('a')) document.getElementById('app').classList.remove('nav-open'); });
    UI.icons();
  },
  buildTopbar() {
    const u = Auth.user;
    document.getElementById('topbar').innerHTML = `<button class="btn-icon menu-btn" id="menu-btn" aria-label="Menu"><i data-lucide="menu"></i></button><span id="top-title"></span>
      <div class="gsearch"><i data-lucide="search"></i><input id="gs-input" class="input" type="search" placeholder="Search clients, cases, CNR, documents, invoices, receipts…" autocomplete="off"><div class="gs-panel hidden" id="gs-panel"></div></div>
      <div class="top-right"><span class="clock" id="clock"></span>
        <button class="btn-icon mobile-only" id="search-btn" aria-label="Search"><i data-lucide="search"></i></button>
        <button class="btn-icon theme-btn" id="theme-btn" aria-label="Change theme"></button>
        <div class="dd"><button class="btn-icon bell" id="bell" aria-label="Notifications"><i data-lucide="bell"></i><span class="dot hidden" id="bell-dot"></span></button><div class="dd-panel notif-panel hidden" id="notif-panel"></div></div>
        <div class="dd"><button class="profile" id="profile-btn"><span class="avatar">${esc(Q.initials(u.name))}</span><span class="p-text"><b>${esc(u.name)}</b><small>${esc(u.role)}</small></span></button>
          <div class="dd-panel hidden" id="profile-panel"><div class="dd-info"><b>${esc(u.name)}</b><small>${esc(u.role)} · ${esc(u.username)}</small></div><button class="dd-item" id="chpw-btn"><i data-lucide="key-round"></i>Change password</button><button class="dd-item" id="logout-btn"><i data-lucide="log-out"></i> Sign out</button></div></div></div>`;
    document.getElementById('menu-btn').onclick = () => document.getElementById('app').classList.toggle('nav-open');
    document.getElementById('theme-btn').onclick = () => Theme.toggle(); { const cp = document.getElementById('chpw-btn'); if (cp) cp.onclick = () => { document.getElementById('profile-panel').classList.add('hidden'); Auth.changeMine(); }; }
    const tb = document.getElementById('topbar');
    document.getElementById('search-btn').onclick = () => { tb.classList.add('search-open'); setTimeout(() => document.getElementById('gs-input').focus(), 30); };
    document.getElementById('gs-input').addEventListener('blur', () => setTimeout(() => { if (!document.querySelector('#gs-panel:not(.hidden)')) tb.classList.remove('search-open'); }, 250));
    document.getElementById('gs-input').addEventListener('keydown', e => { if (e.key === 'Escape') { e.target.value = ''; document.getElementById('gs-panel').classList.add('hidden'); tb.classList.remove('search-open'); } });
    document.getElementById('gs-panel').addEventListener('click', () => tb.classList.remove('search-open'));
    const tick = () => { const c = document.getElementById('clock'); if (c) c.textContent = new Date().toLocaleString('en-IN', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }); };
    tick(); setInterval(tick, 20000);
    const panels = ['notif-panel', 'profile-panel', 'gs-panel'];
    const closeAll = except => panels.forEach(p => { if (p !== except) document.getElementById(p).classList.add('hidden'); });
    document.getElementById('bell').onclick = e => { e.stopPropagation(); const p = document.getElementById('notif-panel'); closeAll('notif-panel'); p.classList.toggle('hidden'); if (!p.classList.contains('hidden')) Notif.renderPanel(p); };
    document.getElementById('profile-btn').onclick = e => { e.stopPropagation(); closeAll('profile-panel'); document.getElementById('profile-panel').classList.toggle('hidden'); };
    document.getElementById('logout-btn').onclick = () => Auth.logout();
    document.addEventListener('click', e => { if (!e.target.closest('.dd-panel,.gs-panel')) closeAll(); if (e.target.closest('#notif-panel a')) closeAll(); });
    const gs = document.getElementById('gs-input'), gp = document.getElementById('gs-panel'); let t;
    gs.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { const q = gs.value.trim(); if (q.length < 2) return gp.classList.add('hidden'); App.renderSearch(q, gp); }, 150); });
    gp.addEventListener('click', () => { gp.classList.add('hidden'); gs.value = ''; });
    Notif.updateBadge(); UI.icons();
  },
  search(q) {
    q = q.toLowerCase(); const out = [], has = (...a) => a.some(x => String(x || '').toLowerCase().includes(q));
    if (can('clients', 'view')) DB.all('clients').filter(c => has(c.name, c.id, c.mobile)).slice(0, 5).forEach(c => out.push({ g: 'Clients', i: 'users', t: c.name, s: `${c.id} · ${c.mobile || ''}`, h: '#/client/' + c.id }));
    if (can('cases', 'view')) DB.all('cases').filter(c => has(c.caseNo, c.title, c.cnr, c.court, c.id)).slice(0, 6).forEach(c => out.push({ g: 'Cases', i: 'briefcase', t: `${c.caseNo} – ${c.title}`, s: `${c.court} · CNR ${c.cnr || '—'}`, h: '#/case/' + c.id }));
    if (can('documents', 'view')) DB.all('documents').filter(d => has(d.name, d.fileName, d.id)).slice(0, 5).forEach(d => out.push({ g: 'Documents', i: 'folder-open', t: d.name, s: `${Q.caseNo(d.caseId)} · ${d.category}`, h: '#/case/' + d.caseId }));
    if (can('invoicing', 'view')) DB.all('invoices').filter(i => has(i.number, i.id)).slice(0, 4).forEach(i => out.push({ g: 'Invoices', i: 'file-text', t: i.number, s: `${Q.clientName(i.clientId)} · ${fmtINR(i.total)}`, h: '#/invoicing/' + i.id }));
    if (can('payments', 'view')) DB.all('payments').filter(p => has(p.receiptNo, p.id)).slice(0, 4).forEach(p => out.push({ g: 'Receipts', i: 'receipt', t: p.receiptNo, s: `${Q.clientName(p.clientId)} · ${fmtINR(p.amount)}`, h: '#/payments/' + p.id }));
    return out;
  },
  renderSearch(q, panel) {
    const r = this.search(q); let g = '';
    panel.innerHTML = r.length ? r.map(x => (x.g !== g ? `<div class="gs-group">${g = x.g}</div>` : '') + `<a href="${x.h}" class="gs-item"><i data-lucide="${x.i}"></i><span><b>${esc(x.t)}</b><small>${esc(x.s)}</small></span></a>`).join('') : '<div class="gs-empty">No matching records</div>';
    panel.classList.remove('hidden'); UI.icons();
  },
  showLogin() {
    const el = document.getElementById('login-screen'), f = getSettings().firm; el.classList.remove('hidden', 'lg-exit');
    const users = DB.all('users').filter(u => u.active !== false); let role = 'Managing Advocate';
    const RI = { 'Super Admin': 'shield-check', 'Managing Advocate': 'scale', 'Advocate': 'gavel', 'Junior Advocate': 'graduation-cap', 'Office Staff': 'building-2', 'Accounts Staff': 'indian-rupee' };
    const feats = [['briefcase', 'Clients, cases and court dates in one place'], ['folder-open', 'Case-wise digital documents with versions'], ['indian-rupee', 'Invoices, part payments and receipts'], ['list-checks', 'Tasks, attendance and WhatsApp-ready messages']];
    const floats = ['scale', 'gavel', 'file-text', 'landmark', 'shield-check', 'briefcase', 'calendar-days'].map((ic, i) => `<span class="lg-float" style="left:${8 + i * 13}%;animation-duration:${16 + (i % 4) * 5}s;animation-delay:${-i * 3.1}s"><i data-lucide="${ic}"></i></span>`).join('');
    el.innerHTML = `<div class="lg-bg"><span class="orb o1"></span><span class="orb o2"></span><span class="orb o3"></span><div class="lg-grid"></div>${floats}</div>
      <div class="lg-shell">
        <section class="lg-hero"><div class="lg-in" style="--d:0"><span class="lg-mark"><img src="${f.logo || BRAND.emblem}" alt=""></span></div>
          <div class="lg-txt"><h1 class="lg-in" style="--d:1"><span class="shine">${esc(f.name)}</span></h1><p class="lg-tag lg-in" style="--d:2">${esc(f.tagline)}</p></div>
          <ul class="lg-feat">${feats.map((x, i) => `<li class="lg-in" style="--d:${3 + i}"><span class="fi"><i data-lucide="${x[0]}"></i></span>${x[1]}</li>`).join('')}</ul></section>
        <section class="lg-card lg-in" style="--d:3"><h2>Welcome back</h2><p>Pick a role to try the app as that person. This is a demo sign-in without a password; real authentication has to be enforced by a backend.</p>
          <span class="lg-label">Role</span>
          <div class="lg-roles">${ROLES.map(r => `<button type="button" class="role ${r === role ? 'active' : ''}" data-role="${r}"><i data-lucide="${RI[r] || 'user'}"></i>${r}</button>`).join('')}</div>
          <label class="lg-label" for="login-user">User</label><select class="input" id="login-user"></select>
          <button class="lg-btn" id="login-btn" type="button"><span>Enter application</span><i data-lucide="arrow-right"></i><b class="sp"></b></button>
          <p class="lg-note">Demo data stays only in this browser (LocalStorage / IndexedDB).</p></section>
      </div>`;
    const sel = el.querySelector('#login-user');
    const fill = () => { sel.innerHTML = users.filter(u => u.role === role).map(u => `<option value="${u.id}">${esc(u.name)}</option>`).join('') || '<option value="">No active user for this role</option>'; };
    fill(); UI.icons();
    el.querySelectorAll('[data-role]').forEach(b => b.onclick = () => { role = b.dataset.role; el.querySelectorAll('[data-role]').forEach(x => x.classList.toggle('active', x === b)); fill(); });
    const go = () => {
      const id = sel.value; if (!id) return UI.toast('Select a user', 'error');
      const btn = el.querySelector('#login-btn'); btn.classList.add('busy');
      setTimeout(() => { el.classList.add('lg-exit'); setTimeout(() => { Auth.login(id); location.hash = '#/dashboard'; App.start(); }, 380); }, 450);
    };
    el.querySelector('#login-btn').onclick = go;
    sel.onkeydown = e => { if (e.key === 'Enter') go(); };
  }
};

document.addEventListener('keydown', e => { if (e.key === 'Escape' && UI._stack.length) UI._stack[UI._stack.length - 1].close(); });
window.addEventListener('error', e => console.error('Unhandled error:', e.message));
window.addEventListener('DOMContentLoaded', () => {
  try { Seed.run(); Seed.extras(); } catch (e) { console.error('Seed failed', e); UI.toast('Could not create demo data: ' + e.message, 'error'); }
  if (Auth.init()) App.start(); else App.showLogin();
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) navigator.serviceWorker.register('sw.js').catch(() => {});
});
