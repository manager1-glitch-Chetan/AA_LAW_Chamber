'use strict';
/* =====================================================================
   AA LAW CHAMBERS – Storage layer
   - LocalStorage : structured records (DB)
   - IndexedDB    : uploaded files (FileStore)
   Everything that touches persistence goes through DB / FileStore, so this
   one file is the only thing to replace when moving to Supabase
   (tables = collections, Storage bucket = FileStore, RLS = can()).
   ===================================================================== */

const PFX = 'aalc_';
const ID_PREFIX = {
  clients: 'CL', cases: 'CS', documents: 'DOC', proceedings: 'PR', hearings: 'HR', tasks: 'TK',
  attendance: 'AT', salaries: 'SAL', payslips: 'PSL', quotations: 'QT', checklistTemplates: 'CT', checklists: 'CK', messages: 'MSG', invoices: 'INV', payments: 'PAY', users: 'USR', activity: 'LOG', hearingChanges: 'HC'
};
const COLLECTIONS = Object.keys(ID_PREFIX);
const MODULES = ['dashboard', 'clients', 'cases', 'documents', 'proceedings', 'calendar', 'tasks', 'checklist', 'attendance', 'payroll', 'whatsapp', 'quotations', 'invoicing', 'payments', 'reports', 'users', 'settings'];
const ACTIONS = ['view', 'create', 'edit', 'delete', 'approve', 'export'];
const ROLES = ['Super Admin', 'Managing Advocate', 'Advocate', 'Junior Advocate', 'Office Staff', 'Accounts Staff'];

/* ---------------- date / format utils ---------------- */
const pad2 = n => String(n).padStart(2, '0');
const toStr = d => d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
const todayStr = () => toStr(new Date());
const addDays = (s, n) => { const d = new Date(s + 'T00:00:00'); d.setDate(d.getDate() + n); return toStr(d); };
const diffDays = (a, b) => Math.round((new Date(a + 'T00:00:00') - new Date(b + 'T00:00:00')) / 864e5);
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const monthKey = s => String(s || '').slice(0, 7);
const uniq = a => [...new Set(a)];
const num = v => { const n = parseFloat(v); return isNaN(n) ? 0 : n; };
const round2 = n => Math.round((n + Number.EPSILON) * 100) / 100;

function fmtDate(s) {
  if (!s) return '—';
  const [y, m, d] = String(s).slice(0, 10).split('-');
  const f = getSettings().dateFormat;
  if (f === 'YYYY-MM-DD') return `${y}-${m}-${d}`;
  if (f === 'DD-MMM-YYYY') return `${d}-${MONTHS[+m - 1]}-${y}`;
  return `${d}/${m}/${y}`;
}
function fmtDateTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  return fmtDate(toStr(d)) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
}
const fmtINR = n => (Number(n) < 0 ? '-' : '') + '₹' + Math.abs(Number(n || 0)).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtNum = n => Number(n || 0).toLocaleString('en-IN');
function fmtNumber(fmt, seq, dateStr) {
  const d = dateStr ? new Date(dateStr + 'T00:00:00') : new Date();
  return fmt.replace(/\{YYYY\}/g, d.getFullYear()).replace(/\{YY\}/g, String(d.getFullYear()).slice(-2))
    .replace(/\{MM\}/g, pad2(d.getMonth() + 1)).replace(/\{N+\}/g, m => String(seq).padStart(m.length - 2, '0'));
}
function fmtBytes(b) { if (b < 1024) return b + ' B'; if (b < 1048576) return (b / 1024).toFixed(1) + ' KB'; return (b / 1048576).toFixed(1) + ' MB'; }

/* ---------------- default settings ---------------- */
function defaultPermissions() {
  const all = ACTIONS.slice(), rw = ['view', 'create', 'edit', 'export'], ro = ['view'], rwd = ['view', 'create', 'edit', 'delete', 'export'];
  const p = {};
  p['Super Admin'] = Object.fromEntries(MODULES.map(m => [m, all]));
  p['Managing Advocate'] = Object.fromEntries(MODULES.map(m => [m, all]));
  p['Managing Advocate'].users = ['view', 'create', 'edit', 'export'];
  p['Managing Advocate'].settings = ['view', 'edit'];
  p['Advocate'] = { dashboard: ro, clients: rw, cases: rw, documents: rwd, proceedings: rw, calendar: rw, tasks: rwd, attendance: ['view', 'create'], whatsapp: ['view', 'create'], invoicing: ['view', 'create', 'export'], payments: ro, reports: ['view', 'export'], users: [], settings: [] };
  p['Junior Advocate'] = { dashboard: ro, clients: ['view', 'create'], cases: ['view', 'edit'], documents: ['view', 'create', 'edit'], proceedings: ['view', 'create'], calendar: ro, tasks: rw, attendance: ['view', 'create'], whatsapp: [], invoicing: [], payments: [], reports: [], users: [], settings: [] };
  p['Office Staff'] = { dashboard: ro, clients: rw, cases: ['view', 'create', 'edit'], documents: ['view', 'create', 'edit', 'delete'], proceedings: ro, calendar: ro, tasks: rw, attendance: ['view', 'create', 'edit'], whatsapp: ['view', 'create'], invoicing: [], payments: [], reports: [], users: [], settings: [] };
  p['Accounts Staff'] = { dashboard: ro, clients: ro, cases: ro, documents: ro, proceedings: ro, calendar: ro, tasks: ['view'], attendance: ['view', 'create'], whatsapp: ['view', 'create'], invoicing: ['view', 'create', 'edit', 'export'], payments: ['view', 'create', 'edit', 'approve', 'export'], reports: ['view', 'export'], users: [], settings: [] };
  p['Advocate'].checklist = ro; p['Advocate'].payroll = []; p['Advocate'].quotations = ['view', 'create', 'edit', 'export'];
  p['Junior Advocate'].checklist = ro; p['Junior Advocate'].payroll = []; p['Junior Advocate'].quotations = [];
  p['Office Staff'].checklist = ro; p['Office Staff'].payroll = []; p['Office Staff'].quotations = ['view', 'create', 'edit'];
  p['Accounts Staff'].checklist = ro; p['Accounts Staff'].payroll = ['view', 'create', 'edit', 'approve', 'export']; p['Accounts Staff'].quotations = ['view', 'create', 'edit', 'export'];
  p['Managing Advocate'].checklist = all; p['Super Admin'].checklist = all;
  return p;
}
const DEFAULT_SETTINGS = {
  firm: { name: 'AA LAW CHAMBERS', tagline: 'Legal Case Management System', proprietor: 'Amit Agrawal, Advocate', address: '1st Floor, G8, Sector 1, ATM Chowk, Avanti Vihar, Raipur, Chhattisgarh - 492001', phone: '+91 9998923457', email: 'advamitagrawal18@gmail.com', website: '', gstin: '', pan: '', bankName: '', bankAccount: '', bankIfsc: '', upi: '', logo: '' },
  invoiceFormat: 'AALC/INV/{YYYY}/{NNNN}',
  receiptFormat: 'AALC/RCT/{YYYY}/{NNNN}',
  quotationFormat: 'AALC/QTN/{YYYY}/{NNNN}',
  slipFormat: 'AALC/SLP/{YYYY}/{MM}/{NNN}',
  quotationTerms: '1. This quotation is valid until the date shown above.\n2. Court fees, stamp duty and other out-of-pocket expenses are charged at actuals; amounts shown are estimates.\n3. Taxes are added as applicable.\n4. Work starts after acceptance of this quotation and the agreed advance.',
  tax: { enabled: true, label: 'GST', rate: 18 },
  dateFormat: 'DD/MM/YYYY',
  currency: 'INR',
  reminder: { hearingDays: 3, urgentDays: 2, taskDays: 2, invoiceDueDays: 15 },
  prefs: { pageSize: 15, attPhoto: true, halfDayHours: 4, countryCode: '91', requiredDocs: ['Vakalatnama', 'Petition'] },
  waBackendUrl: '',
  waTemplates: {
    hearing_reminder: { name: 'Hearing Reminder', text: 'Dear {client}, this is a reminder that your case {caseNo} ({caseTitle}) is listed on {date} at {court}. Purpose: {purpose}. – {firm}' },
    next_court_date: { name: 'Next Court Date', text: 'Dear {client}, the next hearing in case {caseNo} ({caseTitle}) is fixed for {date} at {court}. Purpose: {purpose}. – {firm}' },
    payment_reminder: { name: 'Payment Reminder', text: 'Dear {client}, a payment of {amount} is outstanding against invoice {invoiceNo}. Kindly arrange the payment at the earliest. – {firm}' },
    invoice_notification: { name: 'Invoice Notification', text: 'Dear {client}, invoice {invoiceNo} dated {invoiceDate} for {total} has been issued for case {caseNo}. Outstanding: {amount}. – {firm}' },
    case_status_update: { name: 'Case Status Update', text: 'Dear {client}, status update for case {caseNo} ({caseTitle}): current status is {status}. Next hearing: {date}. – {firm}' },
    quotation_share: { name: 'Quotation Share', text: 'Dear {client}, as discussed, please find our quotation {qtNo} for "{qtSubject}". Total estimate: {qtTotal}, valid until {qtValid}. Kindly confirm to proceed. – {firm}' },
    hearing_tomorrow: { name: 'Hearing Tomorrow', text: 'Dear {client}, a gentle reminder: your case {caseNo} is listed TOMORROW ({date}) at {court}. Please be available / reach 15 minutes early. – {firm}' },
    document_request: { name: 'Document Request', text: 'Dear {client}, for case {caseNo} ({caseTitle}) kindly share the pending documents at the earliest so that we can proceed on time. – {firm}' },
    thank_you: { name: 'Thank You', text: 'Dear {client}, thank you for choosing {firm}. We will keep you updated on every development in your matter. For any query, feel free to message us here.' },
    document_share: { name: 'Document Sharing', text: 'Dear {client}, we are sharing the document "{docName}" for case {caseNo}. Please acknowledge receipt. – {firm}' }
  },
  permissions: defaultPermissions()
};
function deepMerge(t, s) {
  for (const k of Object.keys(s || {})) {
    if (s[k] && typeof s[k] === 'object' && !Array.isArray(s[k]) && t[k] && typeof t[k] === 'object' && !Array.isArray(t[k])) deepMerge(t[k], s[k]);
    else t[k] = s[k];
  }
  return t;
}
const clone = o => JSON.parse(JSON.stringify(o));

/* ---------------- DB (LocalStorage) ---------------- */
const DB = {
  _c: {},
  _load(k, def) {
    if (!(k in this._c)) {
      try { const v = localStorage.getItem(PFX + k); this._c[k] = v ? JSON.parse(v) : def; } catch (e) { this._c[k] = def; }
    }
    return this._c[k];
  },
  _save(k) {
    try { localStorage.setItem(PFX + k, JSON.stringify(this._c[k])); }
    catch (e) { if (typeof UI !== 'undefined') UI.toast('Browser storage is full. Export a JSON backup and clear old data.', 'error'); }
  },
  all(col) { return this._load(col, []); },
  find(col, id) { return this.all(col).find(r => r.id === id) || null; },
  where(col, fn) { return this.all(col).filter(fn); },
  nextSeq(name) { const c = this._load('counters', {}); c[name] = (c[name] || 0) + 1; this._save('counters'); return c[name]; },
  newId(col) { return ID_PREFIX[col] + '-' + String(this.nextSeq('id_' + col)).padStart(4, '0'); },
  user() { return (typeof Auth !== 'undefined' && Auth.user) ? Auth.user.name : 'System'; },
  insert(col, rec) {
    const now = new Date().toISOString(), u = this.user();
    const r = Object.assign({ id: this.newId(col), created_by: u, created_at: now, updated_by: u, updated_at: now }, rec);
    this.all(col).push(r); this._save(col); return r;
  },
  update(col, id, patch) {
    const r = this.find(col, id); if (!r) return null;
    Object.assign(r, patch, { updated_by: this.user(), updated_at: new Date().toISOString() });
    this._save(col); return r;
  },
  remove(col, id) {
    const a = this.all(col), i = a.findIndex(r => r.id === id);
    if (i > -1) { a.splice(i, 1); this._save(col); return true; } return false;
  },
  obj(k, def) { return this._load(k, def); },
  setObj(k, v) { this._c[k] = v; this._save(k); }
};
let _settings = null;
function getSettings() {
  if (!_settings) { _settings = deepMerge(clone(DEFAULT_SETTINGS), DB.obj('settings', {}) || {}); DB._c.settings = _settings; }
  return _settings;
}
function saveSettings() { DB._c.settings = _settings; DB._save('settings'); }

/* ---------------- Masters ---------------- */
const MASTER_DEFS = {
  courts: { label: 'Court Master', refs: [['cases', 'court'], ['proceedings', 'court']] },
  categories: { label: 'Case Category Master', refs: [['cases', 'category']] },
  caseTypes: { label: 'Case Type Master', refs: [['cases', 'type']] },
  proceedingTypes: { label: 'Proceeding Type Master', refs: [['proceedings', 'type']] },
  docCategories: { label: 'Document Category Master', refs: [['documents', 'category']] },
  advocates: { label: 'Advocate Master', refs: [['cases', 'advocate'], ['clients', 'advocate'], ['invoices', 'advocate']] },
  staff: { label: 'Staff Master', refs: [['cases', 'staff']] },
  paymentModes: { label: 'Payment Mode Master', refs: [['payments', 'mode']] },
  feeCategories: { label: 'Fee Category Master', refs: [['invoices', 'feeCategory']] },
  priorities: { label: 'Task Priority Master', refs: [['cases', 'priority'], ['tasks', 'priority']] },
  caseStatuses: { label: 'Case Status Master', refs: [['cases', 'status']], system: ['New', 'Active', 'Pending', 'Disposed', 'Closed'] }
};
const M = {
  list(key) { return (DB.obj('masters', {}) || {})[key] || []; },
  names(key, includeInactive) { return M.list(key).filter(x => includeInactive || x.active !== false).map(x => x.name); },
  usage(key, name) {
    let n = 0;
    MASTER_DEFS[key].refs.forEach(([col, f]) => DB.all(col).forEach(r => { if (Array.isArray(r[f]) ? r[f].includes(name) : r[f] === name) n++; }));
    return n;
  }
};

/* ---------------- lookups & option builders ---------------- */
const Q = {
  client: id => DB.find('clients', id),
  case: id => DB.find('cases', id),
  invoice: id => DB.find('invoices', id),
  clientName: id => (DB.find('clients', id) || {}).name || '—',
  caseNo: id => (DB.find('cases', id) || {}).caseNo || '—',
  caseLabel: c => c ? `${c.caseNo} – ${c.title}` : '—',
  initials: n => String(n || '?').replace(/^(Adv\.|Mr\.|Mrs\.|Ms\.|Dr\.)\s*/i, '').split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase()
};
const Opt = {
  master: k => M.names(k),
  clients: () => DB.all('clients').map(c => ({ v: c.id, l: `${c.id} – ${c.name}${c.status === 'Inactive' ? ' (Inactive)' : ''}` })),
  cases: clientId => DB.all('cases').filter(c => !clientId || c.clientId === clientId || (c.parties || []).includes(clientId)).map(c => ({ v: c.id, l: `${c.caseNo} – ${c.title}` })),
  users: () => DB.staff().filter(u => u.active !== false).map(u => u.name)
};

/* ---------------- FileStore (IndexedDB) ---------------- */
const FileStore = {
  _db: null,
  open() {
    if (this._db) return Promise.resolve(this._db);
    return new Promise((res, rej) => {
      if (typeof indexedDB === 'undefined') return rej(new Error('IndexedDB unavailable'));
      const r = indexedDB.open('aalc_files', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('files', { keyPath: 'key' });
      r.onsuccess = () => { this._db = r.result; res(r.result); };
      r.onerror = () => rej(r.error);
    });
  },
  async _tx(mode, fn) {
    const db = await this.open();
    return new Promise((res, rej) => {
      const tx = db.transaction('files', mode); let out;
      out = fn(tx.objectStore('files'));
      tx.oncomplete = () => res(out && 'result' in out ? out.result : true);
      tx.onerror = () => rej(tx.error);
    });
  },
  put(key, blob, meta = {}) { return this._tx('readwrite', s => s.put({ key, blob, name: meta.name || '', type: meta.type || blob.type || '', size: blob.size })); },
  get(key) { return this._tx('readonly', s => s.get(key)); },
  del(key) { return this._tx('readwrite', s => s.delete(key)); },
  clear() { return this._tx('readwrite', s => s.clear()); },
  async exportAll() {
    const rows = await this._tx('readonly', s => s.getAll()) || [];
    const out = [];
    for (const r of rows) out.push({ key: r.key, name: r.name, type: r.type, dataUrl: await blobToDataUrl(r.blob) });
    return out;
  },
  async importAll(list) {
    for (const f of list || []) { const blob = await (await fetch(f.dataUrl)).blob(); await this.put(f.key, blob, { name: f.name, type: f.type }); }
  }
};
function blobToDataUrl(b) { return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(b); }); }

/* ---------------- Backup / Restore ---------------- */
const Backup = {
  async build(withFiles = true) {
    const data = {};
    COLLECTIONS.forEach(c => data[c] = DB.all(c));
    ['settings', 'masters', 'counters'].forEach(k => data[k] = DB.obj(k, {}));
    let files = [];
    if (withFiles) { try { files = await FileStore.exportAll(); } catch (e) { files = []; } }
    return { app: 'AA-LAW-CHAMBERS', version: 1, exported: new Date().toISOString(), data, files };
  },
  async restore(json) {
    if (!json || json.app !== 'AA-LAW-CHAMBERS' || !json.data) throw new Error('Not a valid AA LAW CHAMBERS backup file.');
    this.wipe();
    Object.keys(json.data).forEach(k => localStorage.setItem(PFX + k, JSON.stringify(json.data[k])));
    localStorage.setItem(PFX + 'seeded', '1');
    try { await FileStore.clear(); await FileStore.importAll(json.files); } catch (e) { /* files optional */ }
  },
  wipe() {
    Object.keys(localStorage).filter(k => k.startsWith(PFX)).forEach(k => localStorage.removeItem(k));
    DB._c = {}; _settings = null;
  }
};

/* =====================================================================
   DEMO DATA
   ===================================================================== */
const Seed = {
  /* Sample data for the newer modules (salary, daily checklist, quotations). Runs once, also for browsers that already hold older demo data. */
  extras() {
    if (localStorage.getItem(PFX + 'seeded_v2')) return;
    const users = DB.all('users'); if (!users.length) return;
    const mk = (col, rec) => { const now = new Date().toISOString(); const r = Object.assign({ id: DB.newId(col), created_by: 'System', created_at: now, updated_by: 'System', updated_at: now }, rec); DB.all(col).push(r); return r; };
    const base = { 'Super Admin': 60000, 'Managing Advocate': 120000, 'Advocate': 60000, 'Junior Advocate': 30000, 'Office Staff': 20000, 'Accounts Staff': 25000 };
    users.forEach(u => { if (DB.all('salaries').some(s => s.userId === u.id)) return; const b = base[u.role] || 20000; mk('salaries', { userId: u.id, basic: b, hra: Math.round(b * 0.2), otherAllowance: Math.round(b * 0.1), pf: Math.round(b * 0.06), otherDeduction: 0 }); });
    if (!DB.all('checklistTemplates').length) {
      const T = (title, roles, items) => mk('checklistTemplates', { title, roles, userIds: [], days: [1, 2, 3, 4, 5, 6], items, active: true });
      T('Advocate – daily routine', ['Advocate', 'Junior Advocate', 'Managing Advocate'], ["Check today's cause list and hearing dates", 'Review tomorrow\'s hearings and prepare the files', 'Record court proceedings for hearings attended', 'Follow up pending tasks and client calls', 'Upload new orders / documents to the case file']);
      T('Office – opening & closing', ['Office Staff'], ['Check in (face scan) and open the office', 'Arrange cause-list files for the day', 'Register new documents and dak received', "Send tomorrow's hearing reminders to clients", 'Take a data backup (Settings → Backup) before closing']);
      T('Accounts – daily', ['Accounts Staff'], ['Record all payments received today', 'Follow up overdue invoices', 'Issue pending invoices and receipts', 'Check quotations waiting for a reply', 'Check attendance entries (needed for payroll)']);
      T('Management review', ['Super Admin', 'Managing Advocate'], ['Review dashboard – hearings, overdue tasks, outstanding fees', "Check the team's checklist progress", 'Approve pending quotations and payments']);
    }
    const cl = DB.all('clients'); const cases = DB.all('cases');
    if (!DB.all('quotations').length && cl.length) {
      const q = (client, caseId, subject, items, status, offset, extra) => { const date = addDays(todayStr(), offset); return mk('quotations', Object.assign({ number: fmtNumber(getSettings().quotationFormat, DB.nextSeq('quotationSeq'), date), clientId: client ? client.id : '', caseId: caseId || '', prospectName: '', prospectMobile: '', prospectEmail: '', subject, date, validUntil: addDays(date, 15), advocate: 'Adv. Aarav Mehta', items, discount: 0, taxRate: getSettings().tax.rate, taxLabel: getSettings().tax.label, terms: getSettings().quotationTerms, notes: '', status, history: [{ action: 'Created', by: 'System', at: new Date().toISOString() }] }, extra || {})); };
      const a = q(cl[0], '', 'Property dispute – drafting, filing and appearance', [{ desc: 'Professional fee', qty: 1, rate: 60000, taxable: true }, { desc: 'Documentation / drafting fee', qty: 1, rate: 10000, taxable: true }, { desc: 'Court fee (estimate)', qty: 1, rate: 8000, taxable: false }], 'Sent', -4);
      const b = q(null, '', 'Cheque bounce notice and complaint (NI Act 138)', [{ desc: 'Legal notice', qty: 1, rate: 5000, taxable: true }, { desc: 'Complaint drafting and filing', qty: 1, rate: 15000, taxable: true }], 'Draft', -1, { prospectName: 'Rakesh Jain (new enquiry)', prospectMobile: '9876500099' });
      [a, b].forEach(r => { let t = 0; r.items.forEach(i => { if (i.taxable) t += i.qty * i.rate; }); const nt = r.items.filter(i => !i.taxable).reduce((s, i) => s + i.qty * i.rate, 0); r.total = round2(t + t * r.taxRate / 100 + nt); });
    }
    ['salaries', 'checklistTemplates', 'quotations', 'counters'].forEach(k => DB._save(k)); localStorage.setItem(PFX + 'seeded_v2', '1');
  },
  run() {
    if (localStorage.getItem(PFX + 'seeded')) return;
    Backup.wipe();
    const d = n => addDays(todayStr(), n);
    const mk = (col, rec) => { const r = Object.assign({ id: DB.newId(col), created_by: 'System', created_at: new Date().toISOString(), updated_by: 'System', updated_at: new Date().toISOString() }, rec); DB.all(col).push(r); return r; };
    const nameList = a => a.map(n => ({ id: 'M' + Math.random().toString(36).slice(2, 8), name: n, active: true }));

    /* masters */
    DB.setObj('masters', {
      courts: nameList(['High Court of Chhattisgarh, Bilaspur', 'District & Sessions Court, Raipur', 'Family Court, Raipur', 'Commercial Court, Raipur', 'Consumer Commission, Raipur', 'NCLT, Bench Ahmedabad', 'Civil Court (Senior Division), Durg']),
      categories: nameList(['Civil', 'Criminal', 'Family', 'Commercial', 'Other']),
      caseTypes: nameList(['Civil Suit', 'Writ Petition', 'Criminal Appeal', 'Bail Application', 'Matrimonial Petition', 'Maintenance Petition', 'Commercial Suit', 'Arbitration', 'Consumer Complaint', 'Recovery Suit', 'Cheque Bounce (NI Act 138)', 'Property Dispute']),
      proceedingTypes: nameList(['Hearing', 'Arguments', 'Evidence', 'Framing of Issues', 'Interim Application', 'Mediation', 'Final Hearing', 'Judgment', 'Appearance']),
      docCategories: nameList(['Petition', 'Vakalatnama', 'Affidavit', 'Court Orders', 'Judgments', 'Evidence', 'Notices', 'Agreements', 'Applications', 'Legal Correspondence', 'Other Documents']),
      advocates: nameList(['Adv. Aarav Mehta', 'Adv. Neha Verma', 'Adv. Rohan Deshmukh', 'Adv. Kavya Nair']),
      staff: nameList(['Suresh Patel', 'Meera Joshi']),
      paymentModes: nameList(['Cash', 'UPI', 'Bank Transfer', 'Cheque', 'Other']),
      feeCategories: nameList(['Retainer', 'Per Appearance', 'Fixed Case Fee', 'Consultation', 'Drafting & Documentation', 'Miscellaneous']),
      priorities: nameList(['Low', 'Medium', 'High', 'Urgent']),
      caseStatuses: nameList(['New', 'Active', 'Pending', 'Disposed', 'Closed'])
    });

    /* users */
    const U = {};
    [['Admin User', 'admin', 'Super Admin'], ['Adv. Aarav Mehta', 'aarav', 'Managing Advocate'], ['Adv. Neha Verma', 'neha', 'Advocate'], ['Adv. Rohan Deshmukh', 'rohan', 'Advocate'],
    ['Adv. Kavya Nair', 'kavya', 'Junior Advocate'], ['Suresh Patel', 'suresh', 'Office Staff'], ['Meera Joshi', 'meera', 'Accounts Staff']].forEach(([name, username, role]) => { U[username] = mk('users', { name, username, role, mobile: '', active: true }); });

    /* clients */
    const C = [];
    [['Ramesh Kumar Sahu', 'Individual', '9876500001', 'ramesh.sahu@example.com', 'Raipur', 'Adv. Neha Verma'], ['Sunita Agrawal', 'Individual', '9876500002', 'sunita.agrawal@example.com', 'Raipur', 'Adv. Kavya Nair'],
    ['Vindhya Steel Pvt. Ltd.', 'Company', '9876500003', 'legal@vindhyasteel.example.com', 'Bhilai', 'Adv. Aarav Mehta'], ['Mohit Tiwari', 'Individual', '9876500004', 'mohit.tiwari@example.com', 'Durg', 'Adv. Rohan Deshmukh'],
    ['Greenfield Agro Industries', 'Company', '9876500005', 'accounts@greenfieldagro.example.com', 'Raipur', 'Adv. Aarav Mehta'], ['Pooja Dewangan', 'Individual', '9876500006', 'pooja.d@example.com', 'Bilaspur', 'Adv. Kavya Nair'],
    ['Harish Chandra Verma', 'Individual', '9876500007', '', 'Korba', 'Adv. Neha Verma'], ['Shree Balaji Traders', 'Company', '9876500008', 'balaji.traders@example.com', 'Raipur', 'Adv. Rohan Deshmukh']].forEach((x, i) => {
      C.push(mk('clients', { name: x[0], type: x[1], mobile: x[2], altMobile: '', email: x[3], address: 'Demo address – update in client profile', city: x[4], state: 'Chhattisgarh', regDate: d(-200 + i * 22), advocate: x[5], notes: i === 2 ? 'Corporate client – multiple matters.' : '', status: i === 6 ? 'Inactive' : 'Active' }));
    });

    /* cases: [caseNo,title,client,cat,type,prio,court,loc,courtNo,bench,judge,filingNo,cnr,opp,oppAdv,filingOff,advocate,staff,status,hist[],nextOff,nextPurpose] */
    const CT = [
      ['CS/124/2025', 'Sahu vs. Bansal – Recovery of Possession', 0, 'Civil', 'Property Dispute', 'High', 1, 'Raipur', 'Court 4', 'Single', 'Hon. Civil Judge Sr. Div.', 'F-2025/0451', 'CGRP010012342025', 'Dinesh Bansal', 'Adv. P. K. Rathore', -160, 'Adv. Neha Verma', ['Suresh Patel'], 'Active', [-90, -45, -12], 0, 'Evidence – Plaintiff witness'],
      ['MJC/88/2025', 'Agrawal vs. Agrawal – Maintenance', 1, 'Family', 'Maintenance Petition', 'Medium', 2, 'Raipur', 'FC-2', 'Single', 'Hon. Principal Judge, Family Court', 'F-2025/0212', 'CGRP010008882025', 'Rakesh Agrawal', 'Adv. S. Mishra', -140, 'Adv. Kavya Nair', ['Suresh Patel'], 'Active', [-70, -30], 6, 'Reply / Counselling'],
      ['COM.SUIT/12/2026', 'Vindhya Steel vs. Metro Fabricators – Recovery of dues', 2, 'Commercial', 'Commercial Suit', 'High', 3, 'Raipur', 'CC-1', 'Single', 'Hon. District Judge (Commercial)', 'F-2026/0033', 'CGRP010000122026', 'Metro Fabricators LLP', 'Adv. T. Kulkarni', -100, 'Adv. Aarav Mehta', ['Meera Joshi'], 'Active', [-55, -20], 1, 'Framing of Issues'],
      ['CRL.A/56/2025', 'Tiwari vs. State – Criminal Appeal', 3, 'Criminal', 'Criminal Appeal', 'Urgent', 0, 'Bilaspur', 'Court 12', 'Division', 'Hon. Justice (as listed)', 'F-2025/0988', 'CGHC010056562025', 'State of Chhattisgarh', 'Public Prosecutor', -220, 'Adv. Rohan Deshmukh', [], 'Active', [-120, -60, -25], 2, 'Final Arguments'],
      ['CC/301/2025', 'Greenfield Agro vs. Kisan Seeds – Cheque Dishonour', 4, 'Criminal', 'Cheque Bounce (NI Act 138)', 'Medium', 1, 'Raipur', 'Court 7', 'Single', 'Hon. JMFC', 'F-2025/1120', 'CGRP010301312025', 'Kisan Seeds Co.', 'Adv. L. Sharma', -130, 'Adv. Aarav Mehta', ['Suresh Patel'], 'Pending', [-80, -34], 9, 'Defence Evidence'],
      ['HMA/45/2026', 'Dewangan vs. Dewangan – Divorce', 5, 'Family', 'Matrimonial Petition', 'Medium', 2, 'Raipur', 'FC-1', 'Single', 'Hon. Judge, Family Court', 'F-2026/0071', 'CGRP010000452026', 'Anil Dewangan', 'Adv. M. Gupta', -75, 'Adv. Kavya Nair', [], 'New', [-28], 14, 'Mediation'],
      ['WP(C)/4521/2026', 'Balaji Traders vs. Municipal Corporation – Writ', 7, 'Civil', 'Writ Petition', 'High', 0, 'Bilaspur', 'Court 3', 'Single', 'Hon. Justice (as listed)', 'F-2026/4521', 'CGHC010452112026', 'Municipal Corporation', 'Adv. State Counsel', -60, 'Adv. Rohan Deshmukh', ['Suresh Patel'], 'Active', [-40, -15], 5, 'Admission / Interim Relief'],
      ['ARB/07/2025', 'Vindhya Steel – Arbitration against Orient Logistics', 2, 'Commercial', 'Arbitration', 'Medium', 5, 'Ahmedabad', 'Bench-2', 'Division', 'Hon. Member (as listed)', 'F-2025/0707', 'GJAH010000072025', 'Orient Logistics Ltd.', 'Adv. R. Desai', -180, 'Adv. Aarav Mehta', ['Meera Joshi'], 'Pending', [-100, -48], 21, 'Rejoinder'],
      ['CS/77/2024', 'Sahu – Partition Suit (Ancestral Land)', 0, 'Civil', 'Civil Suit', 'Low', 6, 'Durg', 'Court 2', 'Single', 'Hon. Civil Judge', 'F-2024/0377', 'CGDG010000772024', 'Mahesh Sahu', 'Adv. V. Thakur', -400, 'Adv. Neha Verma', [], 'Disposed', [-200, -120], null, ''],
      ['CC/12/2023', 'Greenfield Agro – Consumer Complaint vs. Supplier', 4, 'Other', 'Consumer Complaint', 'Low', 4, 'Raipur', 'CF-1', 'Single', 'Hon. President', 'F-2023/0112', 'CGRP010000122023', 'Apex Machines', 'Adv. N. Joshi', -700, 'Adv. Aarav Mehta', [], 'Closed', [-400, -250], null, '']
    ];
    const courts = M.names('courts');
    const CS = [];
    const mkHearing = (caseId, date, purpose, status, procId) => mk('hearings', { caseId, date, purpose, status, proceedingId: procId || '' });
    CT.forEach((x, i) => {
      const created = (i === 5 ? d(-2) : d(x[15])) + 'T09:00:00.000Z';
      const c = mk('cases', {
        created_at: created, updated_at: (i % 3 === 0 ? d(-1) : d(-5 - i)) + 'T10:00:00.000Z',
        caseNo: x[0], title: x[1], clientId: C[x[2]].id, parties: i === 2 ? [C[4].id] : [], category: x[3], type: x[4], priority: x[5], description: 'Demo matter created for the sample dataset.',
        court: courts[x[6]], courtLocation: x[7], courtNo: x[8], bench: x[9], judge: x[10], filingNo: x[11], cnr: x[12], oppParty: x[13], oppAdvocate: x[14],
        filingDate: d(x[15]), startDate: d(x[15] + 3), advocate: x[16], staff: x[17], status: x[18], nextHearing: x[20] === null ? '' : d(x[20]), nextHearingPurpose: x[21], notes: '',
        eCourts: { lastChecked: i < 4 ? d(-3) : '', lastCheckedBy: i < 4 ? 'Suresh Patel' : '', status: i < 4 ? 'Listed – as per manual check' : '', link: 'https://services.ecourts.gov.in/ecourtindia_v6/' }
      });
      CS.push(c);
      const dates = x[19].map(o => d(o)), nextD = x[20] === null ? '' : d(x[20]);
      const types = ['Hearing', 'Arguments', 'Evidence', 'Interim Application'];
      const outcomes = ['Matter adjourned; time granted for reply.', 'Issues discussed; adjourned for evidence.', 'Documents exhibited; adjourned.', 'Interim application heard; order reserved.'];
      dates.forEach((dt, k) => {
        const nd = dates[k + 1] || nextD;
        const pr = mk('proceedings', {
          caseId: c.id, hearingDate: dt, court: c.court, judge: c.judge, type: types[(i + k) % 4], purpose: k === 0 ? 'First hearing' : 'Continued hearing',
          details: 'Matter called. Counsel for both sides present. Submissions heard on the point listed.', outcome: outcomes[(i + k) % 4], remarks: 'Client to be informed of the next date.',
          nextDate: nd, nextPurpose: nd ? (nd === nextD ? x[21] : 'Continued hearing') : 'Judgment / Disposal', nextAction: 'Prepare for next date', docId: '', enteredBy: c.advocate, timestamp: dt + 'T11:00:00'
        });
        mkHearing(c.id, dt, pr.purpose, 'Held', pr.id);
      });
      if (nextD) mkHearing(c.id, nextD, x[21], 'Scheduled');
    });
    mk('hearingChanges', { caseId: CS[1].id, oldDate: d(4), newDate: d(6), reason: 'Court adjourned the date', by: 'Adv. Kavya Nair', at: d(-5) + 'T15:00:00' });

    /* documents (demo text files stored in IndexedDB) */
    const docDefs = [[0, 'Vakalatnama', 'Vakalatnama – Sahu'], [0, 'Petition', 'Plaint – Recovery of Possession'], [0, 'Evidence', 'Sale Deed copy (Exhibit P-1)'], [1, 'Petition', 'Maintenance Petition'], [1, 'Affidavit', 'Affidavit of Income'], [2, 'Agreements', 'Supply Agreement – Metro Fabricators'], [2, 'Notices', 'Legal Notice for Recovery'], [2, 'Petition', 'Commercial Suit Plaint'],
    [3, 'Judgments', 'Trial Court Judgment (impugned)'], [3, 'Applications', 'Application for Suspension of Sentence'], [4, 'Notices', 'Demand Notice u/s 138'], [6, 'Petition', 'Writ Petition Draft'], [7, 'Agreements', 'Arbitration Clause Extract'], [3, 'Court Orders', 'Order dated last hearing']];
    DOCS_PENDING = [];
    docDefs.forEach((x, i) => {
      const c = CS[x[0]], id = DB.newId('documents'), fname = x[2].replace(/[^A-Za-z0-9 ]/g, '').replace(/ +/g, '_') + '_DEMO.txt';
      mk('documents', { created_at: (i === docDefs.length - 1 ? d(-1) : d(-90 + i * 5)) + 'T10:00:00.000Z', id, groupId: id, name: x[2], clientId: c.clientId, caseId: c.id, category: x[1], description: 'Demo document record', fileName: fname, fileType: 'text/plain', fileSize: 120, fileKey: 'file_' + id, version: 1, uploadedBy: c.advocate, uploadDate: d(-90 + i * 5) });
      DOCS_PENDING.push({ key: 'file_' + id, name: fname, text: `AA LAW CHAMBERS – DEMO FILE\nDocument: ${x[2]}\nCase: ${c.caseNo}\n\nThis is a sample placeholder stored in IndexedDB. Upload real PDF/DOC/DOCX/JPG/PNG files to replace demo data.` });
    });

    /* tasks */
    const tk = (title, ci, assigned, start, due, prio, status, desc) => mk('tasks', { title, caseId: ci === null ? '' : CS[ci].id, clientId: ci === null ? '' : CS[ci].clientId, description: desc || '', assignedTo: assigned, startDate: d(start), dueDate: d(due), priority: prio, status, attachName: '', attachKey: '', completedAt: status === 'Completed' ? d(due - 1) + 'T16:00:00' : '', history: [{ at: new Date().toISOString(), by: 'System', action: 'Created' }] });
    tk('Prepare evidence affidavit of plaintiff', 0, 'Adv. Neha Verma', -5, 0, 'High', 'In Progress', 'Draft and finalise witness affidavit.');
    tk('File reply to interim application', 6, 'Adv. Rohan Deshmukh', -8, -2, 'Urgent', 'In Progress', '');
    tk('Collect certified copy of order', 3, 'Suresh Patel', -6, -1, 'Medium', 'Pending', '');
    tk('Draft written arguments', 3, 'Adv. Rohan Deshmukh', -3, 1, 'Urgent', 'In Progress', '');
    tk('Client meeting – settlement discussion', 2, 'Adv. Aarav Mehta', 0, 2, 'Medium', 'Pending', '');
    tk('Prepare issues for framing', 2, 'Adv. Kavya Nair', -2, 0, 'High', 'Pending', '');
    tk('Send hearing reminder to client', 1, 'Suresh Patel', -1, 3, 'Low', 'Pending', '');
    tk('Verify invoice details with client', null, 'Meera Joshi', -4, -3, 'Low', 'Completed', '');
    tk('Scan and upload case file', 4, 'Suresh Patel', -10, -6, 'Low', 'Completed', '');
    tk('Review arbitration rejoinder', 7, 'Adv. Aarav Mehta', 0, 12, 'Medium', 'Pending', '');

    /* attendance – current month */
    const now = new Date(), startM = toStr(new Date(now.getFullYear(), now.getMonth(), 1));
    const users = DB.all('users');
    for (let dt = startM, k = 0; dt <= todayStr(); dt = addDays(dt, 1), k++) {
      if (new Date(dt + 'T00:00:00').getDay() === 0) continue;
      users.forEach((u, ui) => {
        const r = (k * 7 + ui * 3) % 23;
        let st = 'Present', ci = '09:' + pad2(20 + (k + ui) % 30), co = '18:' + pad2((k * 3 + ui) % 40), hrs = 0;
        if (r === 0) st = 'Absent'; else if (r === 1) st = 'Leave'; else if (r === 2) st = 'Half Day';
        if (st === 'Absent' || st === 'Leave') { ci = ''; co = ''; }
        if (st === 'Half Day') co = '13:30';
        if (dt === todayStr()) { st = 'Present'; co = ''; }
        if (ci && co) { const [h1, m1] = ci.split(':').map(Number), [h2, m2] = co.split(':').map(Number); hrs = round2((h2 * 60 + m2 - h1 * 60 - m1) / 60); }
        mk('attendance', { userId: u.id, userName: u.name, date: dt, checkIn: ci, checkOut: co, status: st, hours: hrs });
      });
    }

    /* invoices + payments */
    const invDefs = [
      [0, 0, 'Adv. Neha Verma', 'Professional fees – Recovery of possession suit', 'Fixed Case Fee', 40000, 0, 5000, 2500, 1500, 0, -80, 'Issued'],
      [2, 2, 'Adv. Aarav Mehta', 'Commercial suit – drafting and filing', 'Fixed Case Fee', 150000, 10000, 15000, 30000, 5000, 5000, -60, 'Issued'],
      [3, 3, 'Adv. Rohan Deshmukh', 'Criminal appeal – appearance fees', 'Per Appearance', 60000, 0, 0, 0, 2000, 0, -40, 'Issued'],
      [4, 4, 'Adv. Aarav Mehta', 'Cheque bounce complaint – professional fee', 'Fixed Case Fee', 35000, 2000, 3000, 1000, 500, 0, -30, 'Issued'],
      [1, 1, 'Adv. Kavya Nair', 'Maintenance petition – drafting', 'Drafting & Documentation', 15000, 1000, 2000, 500, 0, 0, -20, 'Issued'],
      [2, 7, 'Adv. Aarav Mehta', 'Arbitration – statement of claim', 'Fixed Case Fee', 90000, 0, 8000, 0, 3000, 0, -10, 'Draft'],
      [7, 6, 'Adv. Rohan Deshmukh', 'Writ petition – professional fee', 'Fixed Case Fee', 50000, 0, 4000, 2000, 1000, 0, -3, 'Issued']
    ];
    const invs = invDefs.map((x, i) => {
      const seq = DB.nextSeq('invoiceSeq'), date = d(x[11]);
      const inv = mk('invoices', {
        number: fmtNumber(DEFAULT_SETTINGS.invoiceFormat, seq, date), date, dueDate: addDays(date, 15), clientId: C[x[0]].id, caseId: CS[x[1]].id, advocate: x[2], service: x[3], feeCategory: x[4],
        professionalFee: x[5], consultationFee: x[6], documentationFee: x[7], courtFee: x[8], otherExpenses: x[9], discount: x[10], taxPct: 18, status: x[12], remarks: '', history: [{ at: date + 'T10:00:00', by: x[2], action: 'Created' }, ...(x[12] === 'Issued' ? [{ at: date + 'T10:05:00', by: x[2], action: 'Issued' }] : [])]
      });
      Object.assign(inv, Inv.calc(inv));
      return inv;
    });
    const payDefs = [[0, 20000, 'UPI', -70], [0, 21200, 'Bank Transfer', -50], [1, 100000, 'Bank Transfer', -45], [2, 30000, 'Cheque', -25], [4, 5000, 'Cash', -12], [6, 25000, 'UPI', -1]];
    payDefs.forEach(x => {
      const inv = invs[x[0]], seq = DB.nextSeq('receiptSeq');
      mk('payments', { receiptNo: fmtNumber(DEFAULT_SETTINGS.receiptFormat, seq, d(x[3])), invoiceId: inv.id, clientId: inv.clientId, caseId: inv.caseId, date: d(x[3]), amount: x[1], mode: x[2], txnRef: x[2] === 'Cash' ? '' : 'TXN' + (100000 + seq * 137), receivedBy: 'Meera Joshi', remarks: '', attachName: '', attachKey: '', status: 'Valid', history: [{ at: d(x[3]) + 'T12:00:00', by: 'Meera Joshi', action: 'Recorded' }] });
    });

    /* messages, activity */
    mk('messages', { clientId: C[0].id, caseId: CS[0].id, template: 'hearing_reminder', text: 'Dear Ramesh Kumar Sahu, this is a reminder that your case CS/124/2025 is listed today.', status: 'Prepared (manual WhatsApp)', channel: 'wa.me', at: d(-1) + 'T10:00:00', by: 'Suresh Patel' });
    mk('messages', { clientId: C[2].id, caseId: CS[2].id, template: 'payment_reminder', text: 'Dear Vindhya Steel Pvt. Ltd., an amount is outstanding against your invoice.', status: 'Prepared (manual WhatsApp)', channel: 'wa.me', at: d(-4) + 'T11:30:00', by: 'Meera Joshi' });
    mk('activity', { userId: U.aarav.id, userName: U.aarav.name, action: 'User Login', module: 'users', recordId: U.aarav.id, detail: 'Demo login', caseId: '', at: new Date().toISOString() });
    localStorage.setItem(PFX + 'seeded', '1');
    COLLECTIONS.concat(['counters']).forEach(k => DB._save(k));
    DB._save('masters');
    this.writeFiles();
  },
  async writeFiles() {
    try { for (const f of (DOCS_PENDING || [])) await FileStore.put(f.key, new Blob([f.text], { type: 'text/plain' }), { name: f.name, type: 'text/plain' }); } catch (e) { /* IndexedDB unavailable */ }
  }
};
let DOCS_PENDING = [];
