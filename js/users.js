'use strict';
/* User Management, permission matrix and activity log */
const Users = {
  form(id) {
    const ex = id ? DB.find('users', id) : null; if (!guard('users', ex ? 'edit' : 'create')) return;
    const roles = Auth.user.role === 'Super Admin' ? ROLES : ROLES.filter(r => r !== 'Super Admin');
    UI.formModal({
      title: ex ? 'Edit user' : 'Add user', size: 'md', values: ex ? Object.assign({}, ex, { active: ex.active === false ? 'No' : 'Yes' }) : { role: 'Advocate', active: 'Yes' },
      fields: [{ name: 'name', label: 'Full name', required: true }, { name: 'username', label: 'Username (login ID)', required: true }, ...(ex ? [] : [{ name: 'password', label: 'Password', type: 'password', required: true, hint: 'Kam se kam 6 characters' }]), { name: 'role', label: 'Role', type: 'select', options: ex && !roles.includes(ex.role) ? [ex.role] : roles, required: true, placeholder: false }, { name: 'mobile', label: 'Mobile', type: 'tel' }, { name: 'active', label: 'Active', type: 'select', options: ['Yes', 'No'], placeholder: false }],
      onSave: v => {
        if (DB.all('users').some(u => u.id !== id && u.username.toLowerCase() === v.username.toLowerCase())) throw new Error('Username already exists');
        if (ex && ex.id === Auth.user.id && v.active === 'No') throw new Error('You cannot deactivate your own account');
        if (ex && ex.role === 'Super Admin' && v.role !== 'Super Admin' && DB.all('users').filter(u => u.role === 'Super Admin' && u.active !== false).length < 2) throw new Error('At least one active Super Admin is required');
        if (!ex && Auth.weak(v.password || '')) throw new Error(Auth.weak(v.password || ''));
        const pwd = v.password; delete v.password;
        const rec = Object.assign({}, v, { active: v.active === 'Yes' });
        if (ex) { DB.update('users', id, rec); Log('Record Updated', 'users', id, v.name); if (ex.id === Auth.user.id) Auth.user = DB.find('users', id); } else { const u = DB.insert('users', rec); Auth.setPassword(u.id, pwd); Log('Record Created', 'users', u.id, `${v.name} (${v.role})`); }
        UI.toast('User saved'); Router.resolve();
      }
    });
  },
  async remove(id) {
    if (!guard('users', 'delete')) return; const u = DB.find('users', id);
    if (id === Auth.user.id) return UI.toast('You cannot delete your own account.', 'warning');
    const refs = DB.all('tasks').filter(t => t.assignedTo === u.name).length + DB.all('attendance').filter(a => a.userId === id).length + DB.all('activity').filter(a => a.userId === id).length;
    if (refs) return UI.toast(`${u.name} has ${refs} linked record(s) (tasks / attendance / activity). Deactivate the user instead.`, 'warning');
    if (!await UI.confirm(`Delete user <b>${esc(u.name)}</b>?`, { danger: true, ok: 'Delete' })) return;
    DB.remove('users', id); Log('Record Deleted', 'users', id, u.name); UI.toast('User deleted'); Router.resolve();
  },
  permissions(b) {
    const s = getSettings(); let role = Users._role || 'Advocate'; const editable = can('users', 'edit');
    const draw = () => {
      const p = s.permissions[role] || {}, locked = role === 'Super Admin' || !editable;
      b.innerHTML = `<div class="card"><div class="card-b" style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><label><b>Role</b></label><select class="input" id="pr-role" style="max-width:260px">${ROLES.map(r => `<option ${r === role ? 'selected' : ''}>${r}</option>`).join('')}</select>${locked ? `<span class="badge b-grey">${role === 'Super Admin' ? 'Super Admin always has full access' : 'Read only'}</span>` : ''}<span style="flex:1"></span>${locked ? '' : UI.btn('Reset to default', 'rotate-ccw', 'id="pr-reset"') + UI.btn('Save permissions', 'check', 'id="pr-save"', 'btn-primary')}</div></div>
        <div class="card"><div class="card-b table-scroll"><table class="matrix"><thead><tr><th>Module</th>${ACTIONS.map(a => `<th>${a[0].toUpperCase() + a.slice(1)}</th>`).join('')}</tr></thead><tbody>${MODULES.map(m => `<tr><td><b>${NAV.find(n => n.id === m).label}</b></td>${ACTIONS.map(a => `<td><input type="checkbox" data-m="${m}" data-a="${a}" ${role === 'Super Admin' || (p[m] || []).includes(a) ? 'checked' : ''} ${locked ? 'disabled' : ''}></td>`).join('')}</tr>`).join('')}</tbody></table></div></div>
        <p class="muted small">Prototype note: these permissions only control what the interface shows. In production they must be enforced by the backend (e.g. Supabase Row Level Security).</p>`;
      UI.icons(); b.querySelector('#pr-role').onchange = e => { role = Users._role = e.target.value; draw(); };
      const sv = b.querySelector('#pr-save'); if (sv) sv.onclick = () => { const np = {}; MODULES.forEach(m => np[m] = ACTIONS.filter(a => b.querySelector(`[data-m="${m}"][data-a="${a}"]`).checked)); s.permissions[role] = np; saveSettings(); Log('Record Updated', 'users', role, 'Permissions changed'); UI.toast('Permissions saved for ' + role); if (role === Auth.user.role) { App.buildSidebar(); } };
      const rs = b.querySelector('#pr-reset'); if (rs) rs.onclick = async () => { if (!await UI.confirm('Reset <b>' + role + '</b> permissions to defaults?')) return; s.permissions[role] = defaultPermissions()[role]; saveSettings(); Log('Record Updated', 'users', role, 'Permissions reset'); draw(); };
    };
    draw();
  }
};
Router.register('users', host => {
  host.innerHTML = UI.pageHead('User Management', 'Users, roles, module permissions and audit trail', can('users', 'create') ? UI.btn('Add user', 'plus', 'id="add-user"', 'btn-gold') : '') + '<div id="us-tabs"></div>';
  const a = host.querySelector('#add-user'); if (a) a.onclick = () => Users.form();
  UI.tabs(host.querySelector('#us-tabs'), [
    {
      id: 'users', label: 'Users', icon: 'users', render: b => {
        b.innerHTML = '<div class="card flush"><div id="ut"></div></div>';
        UI.table(b.querySelector('#ut'), {
          module: 'users', csvName: 'users', title: 'Users', rows: () => DB.all('users'), filters: [{ k: 'role', l: 'Roles' }],
          cols: [{ k: 'id', l: 'ID', fmt: r => `<span class="idc">${r.id}</span>` }, { k: 'name', l: 'Name', fmt: r => `<b>${esc(r.name)}</b>` }, { k: 'username', l: 'Username' }, { k: 'role', l: 'Role', fmt: r => `<span class="tag">${esc(r.role)}</span>` }, { k: 'mobile', l: 'Mobile' }, { k: 'active', l: 'Status', csv: r => r.active ? 'Active' : 'Inactive', fmt: r => UI.badge(r.active ? 'Active' : 'Inactive') }],
          actions: r => (can('users', 'edit') ? UI.iconBtn('key-round', 'Reset password', `data-act="pw" data-id="${r.id}"`) + UI.iconBtn('pencil', 'Edit', `data-act="edit" data-id="${r.id}"`) : '') + (can('users', 'delete') ? UI.iconBtn('trash-2', 'Delete', `data-act="del" data-id="${r.id}"`, 'danger') : ''), onAction: (a, id) => a === 'pw' ? Users.resetPassword(id) : a === 'edit' ? Users.form(id) : Users.remove(id)
        });
      }
    },
    { id: 'perm', label: 'Role Permissions', icon: 'shield-check', render: b => Users.permissions(b) },
    {
      id: 'log', label: 'Activity Log', icon: 'history', render: b => {
        b.innerHTML = '<div class="card flush"><div id="lg"></div></div>';
        UI.table(b.querySelector('#lg'), {
          module: 'users', csvName: 'activity-log', title: 'Activity Log', rows: () => DB.all('activity').slice().sort((a, c) => c.at.localeCompare(a.at)), filters: [{ k: 'module', l: 'Modules' }, { k: 'action', l: 'Actions' }, { k: 'userName', l: 'Users' }], pageSize: 20,
          cols: [{ k: 'at', l: 'Date & time', csv: r => r.at, fmt: r => fmtDateTime(r.at) }, { k: 'userId', l: 'User ID', fmt: r => `<span class="idc">${esc(r.userId)}</span>` }, { k: 'userName', l: 'User' }, { k: 'action', l: 'Action' }, { k: 'module', l: 'Module', fmt: r => `<span class="tag">${esc(r.module)}</span>` }, { k: 'recordId', l: 'Record ID', fmt: r => `<span class="idc">${esc(r.recordId)}</span>` }, { k: 'detail', l: 'Details' }]
        });
      }
    }
  ], { key: 'users' });
});
