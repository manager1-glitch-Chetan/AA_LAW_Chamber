'use strict';
/* Client Management – client master, profile, relationship-protected delete */
const Clients = {
  fields() {
    return [
      { section: 'Client details' }, { name: 'name', label: 'Client name', required: true }, { name: 'type', label: 'Client type', type: 'select', options: ['Individual', 'Company'], required: true, placeholder: false },
      { name: 'mobile', label: 'Mobile number', type: 'tel', required: true }, { name: 'altMobile', label: 'Alternate mobile', type: 'tel' }, { name: 'email', label: 'Email', type: 'email' }, { name: 'regDate', label: 'Registration date', type: 'date', required: true },
      { section: 'Address' }, { name: 'address', label: 'Address', type: 'textarea', full: true, rows: 2 }, { name: 'city', label: 'City' }, { name: 'state', label: 'State' },
      { section: 'Management' }, { name: 'advocate', label: 'Assigned advocate', type: 'select', options: Opt.master('advocates'), required: true }, { name: 'status', label: 'Client status', type: 'select', options: ['Active', 'Inactive'], placeholder: false },
      { name: 'notes', label: 'Client notes', type: 'textarea', full: true, rows: 2 }
    ];
  },
  form(id) {
    const ex = id ? Q.client(id) : null;
    if (!guard('clients', ex ? 'edit' : 'create')) return;
    UI.formModal({
      title: ex ? `Edit Client – ${esc(ex.name)}` : 'Add New Client', fields: this.fields(),
      values: ex || { type: 'Individual', regDate: todayStr(), status: 'Active', state: 'Chhattisgarh' },
      onSave: v => {
        const dup = DB.all('clients').find(c => c.id !== id && c.mobile === v.mobile && c.name.toLowerCase() === v.name.toLowerCase());
        if (dup) throw new Error(`A client with the same name and mobile already exists (${dup.id}).`);
        if (ex) { DB.update('clients', id, v); Log('Record Updated', 'clients', id, v.name); UI.toast('Client updated'); }
        else { const c = DB.insert('clients', v); Log('Record Created', 'clients', c.id, v.name); UI.toast(`Client ${c.id} registered`); }
        Router.resolve();
      }
    });
  },
  links(id) {
    return {
      cases: DB.all('cases').filter(c => c.clientId === id || (c.parties || []).includes(id)).length, documents: DB.all('documents').filter(d => d.clientId === id).length,
      invoices: DB.all('invoices').filter(i => i.clientId === id).length, payments: DB.all('payments').filter(p => p.clientId === id).length, tasks: DB.all('tasks').filter(t => t.clientId === id).length
    };
  },
  async remove(id) {
    if (!guard('clients', 'delete')) return; const c = Q.client(id), l = this.links(id), used = Object.entries(l).filter(([, n]) => n > 0);
    if (used.length) { UI.toast(`Cannot delete ${c.name}: linked to ${used.map(([k, n]) => n + ' ' + k).join(', ')}. Mark the client Inactive instead.`, 'warning'); return; }
    if (!await UI.confirm(`Delete client <b>${esc(c.name)}</b> (${c.id})? This cannot be undone.`, { danger: true, ok: 'Delete' })) return;
    DB.remove('clients', id); DB.where('messages', m => m.clientId === id).forEach(m => DB.remove('messages', m.id)); Log('Record Deleted', 'clients', id, c.name); UI.toast('Client deleted'); location.hash = '#/clients'; Router.resolve();
  },
  table(host, scope = {}) {
    return UI.table(host, {
      module: 'clients', csvName: 'clients', title: 'Client Register',
      rows: () => DB.all('clients'), filters: [{ k: 'type', l: 'Types' }, { k: 'status', l: 'Status' }, { k: 'advocate', l: 'Advocates' }],
      cols: [{ k: 'id', l: 'Client ID', fmt: r => `<span class="idc">${r.id}</span>` }, { k: 'name', l: 'Name', fmt: r => `<a href="#/client/${r.id}"><b>${esc(r.name)}</b></a>` }, { k: 'type', l: 'Type' }, { k: 'mobile', l: 'Mobile' }, { k: 'city', l: 'City' }, { k: 'advocate', l: 'Advocate' },
        { k: 'cases', l: 'Cases', sortVal: r => Clients.links(r.id).cases, csv: r => Clients.links(r.id).cases, fmt: r => `<span class="tag">${Clients.links(r.id).cases}</span>` }, { k: 'status', l: 'Status', fmt: r => UI.badge(r.status) }],
      actions: r => UI.iconBtn('eye', 'View', `data-act="view" data-id="${r.id}"`) + (can('clients', 'edit') ? UI.iconBtn('pencil', 'Edit', `data-act="edit" data-id="${r.id}"`) : '') + (can('clients', 'delete') ? UI.iconBtn('trash-2', 'Delete', `data-act="del" data-id="${r.id}"`, 'danger') : ''),
      onAction: (a, id) => a === 'view' ? location.hash = '#/client/' + id : a === 'edit' ? Clients.form(id) : Clients.remove(id), onRow: r => location.hash = '#/client/' + r.id,
      empty: { icon: 'users', title: 'No clients yet', text: 'Register your first client to get started.' }
    });
  },
  profile(host, id) {
    const c = Q.client(id); if (!c) { host.innerHTML = UI.emptyState('user-x', 'Client not found', '<a href="#/clients">Back to clients</a>'); return; }
    const l = this.links(id), inv = DB.all('invoices').filter(i => i.clientId === id && i.status !== 'Draft' && i.status !== 'Cancelled'), billed = inv.reduce((s, i) => s + i.total, 0), out = inv.reduce((s, i) => s + Inv.outstanding(i), 0);
    host.innerHTML = `<div class="page-head"><div><div class="muted small"><a href="#/clients">Clients</a> / ${c.id}</div><h1>${esc(c.name)} ${UI.badge(c.status)}</h1><p>${esc(c.type)} · Client since ${fmtDate(c.regDate)}</p></div>
      <div class="page-actions">${can('cases', 'create') ? UI.btn('New case', 'plus', `id="cp-case"`, 'btn-gold') : ''}${can('whatsapp', 'create') ? UI.btn('WhatsApp', 'message-circle', `id="cp-wa"`) : ''}${can('clients', 'edit') ? UI.btn('Edit', 'pencil', `id="cp-edit"`) : ''}${can('clients', 'delete') ? UI.btn('Delete', 'trash-2', `id="cp-del"`) : ''}</div></div>
      <div class="grid g-main"><div class="card"><div class="card-h"><h3>Client profile</h3></div><div class="card-b"><div class="kv-grid">
        ${UI.kv('Client ID', c.id)}${UI.kv('Mobile', esc(c.mobile))}${UI.kv('Alternate mobile', esc(c.altMobile))}${UI.kv('Email', esc(c.email))}${UI.kv('City / State', esc([c.city, c.state].filter(Boolean).join(', ')))}${UI.kv('Assigned advocate', esc(c.advocate))}
        <div class="kv" style="grid-column:1/-1"><span>Address</span><b>${esc(c.address) || '—'}</b></div><div class="kv" style="grid-column:1/-1"><span>Notes</span><b>${esc(c.notes) || '—'}</b></div></div></div></div>
        <div class="grid" style="grid-template-columns:1fr 1fr;align-content:start"><div class="kpi"><div class="kpi-ic k-navy"><i data-lucide="briefcase"></i></div><div><b>${l.cases}</b><span>Cases</span></div></div><div class="kpi"><div class="kpi-ic k-blue"><i data-lucide="folder-open"></i></div><div><b>${l.documents}</b><span>Documents</span></div></div>
        <div class="kpi"><div class="kpi-ic k-gold"><i data-lucide="file-text"></i></div><div><b>${fmtINR(billed)}</b><span>Invoiced</span></div></div><div class="kpi"><div class="kpi-ic k-red"><i data-lucide="indian-rupee"></i></div><div><b>${fmtINR(out)}</b><span>Outstanding</span></div></div></div></div>
      <div id="cp-tabs"></div>`;
    const on = (s, fn) => { const e = host.querySelector(s); if (e) e.onclick = fn; };
    on('#cp-edit', () => this.form(id)); on('#cp-del', () => this.remove(id)); on('#cp-case', () => Cases.form(null, { clientId: id })); on('#cp-wa', () => WA.compose({ clientId: id }));
    UI.tabs(host.querySelector('#cp-tabs'), [
      { id: 'cases', label: 'Cases', icon: 'briefcase', badge: l.cases, render: b => Cases.table(b, { clientId: id }) },
      { id: 'docs', label: 'Documents', icon: 'folder-open', badge: l.documents, render: b => Documents.table(b, { clientId: id }) },
      { id: 'inv', label: 'Invoices', icon: 'file-text', badge: l.invoices, render: b => Inv.table(b, { clientId: id }) },
      { id: 'pay', label: 'Payments', icon: 'indian-rupee', badge: l.payments, render: b => Pay.table(b, { clientId: id }) },
      { id: 'comm', label: 'Communication', icon: 'message-circle', render: b => WA.historyList(b, { clientId: id }) }
    ], { key: 'client_' + id });
  }
};
Router.register('clients', host => {
  host.innerHTML = UI.pageHead('Client Management', 'Client master – one client can have multiple cases', can('clients', 'create') ? UI.btn('Add client', 'plus', 'id="add-client"', 'btn-gold') : '') + '<div class="card flush"><div id="cl-table"></div></div>';
  Clients.table(host.querySelector('#cl-table')); const b = host.querySelector('#add-client'); if (b) b.onclick = () => Clients.form();
});
Router.register('client', (host, id) => Clients.profile(host, id), { mod: 'clients', nav: 'clients' });
