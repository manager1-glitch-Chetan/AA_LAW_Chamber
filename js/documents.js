'use strict';
/* Document Management – case-wise digital documents stored in IndexedDB, with versions */
const DOC_EXT = ['pdf', 'doc', 'docx', 'jpg', 'jpeg', 'png'], DOC_MAX = 25 * 1024 * 1024;
const MIME_BY_EXT = { pdf: 'application/pdf', doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png' };

const Documents = {
  latest() { const all = DB.all('documents'); return all.filter(d => !all.some(o => o.groupId === d.groupId && o.version > d.version)); },
  count(caseId) { return this.latest().filter(d => d.caseId === caseId).length; },
  versions(d) { return DB.all('documents').filter(x => x.groupId === d.groupId).sort((a, b) => b.version - a.version); },
  pending() {
    const req = getSettings().prefs.requiredDocs || [], out = [];
    if (!req.length) return out;
    DB.all('cases').filter(c => ['New', 'Active', 'Pending'].includes(c.status)).forEach(c => {
      const have = new Set(DB.all('documents').filter(d => d.caseId === c.id).map(d => d.category)), miss = req.filter(r => !have.has(r));
      if (miss.length) out.push({ c, miss });
    });
    return out;
  },
  validateFile(f) {
    const ext = (f.name.split('.').pop() || '').toLowerCase();
    if (!DOC_EXT.includes(ext)) return `"${f.name}": only PDF, DOC, DOCX, JPG and PNG files are allowed.`;
    if (f.size > DOC_MAX) return `"${f.name}" is larger than 25 MB.`;
    return '';
  },
  async create({ file, caseId, category, name, description, base }) {
    const c = Q.case(caseId), ext = file.name.split('.').pop().toLowerCase();
    const key = await Files.save(file, 'doc');
    const prev = base ? this.versions(base)[0] : null;
    const rec = DB.insert('documents', {
      name: name || file.name.replace(/\.[^.]+$/, ''), groupId: prev ? prev.groupId : '', clientId: c.clientId, caseId, category, description: description || '', fileName: file.name,
      fileType: file.type || MIME_BY_EXT[ext] || 'application/octet-stream', fileSize: file.size, fileKey: key, version: prev ? prev.version + 1 : 1, uploadedBy: Auth.user.name, uploadDate: todayStr()
    });
    if (!rec.groupId) DB.update('documents', rec.id, { groupId: rec.id });
    Log('Document Uploaded', 'documents', rec.id, `${rec.name} (v${rec.version}) – ${category}`, caseId);
    return rec;
  },
  uploadForm({ caseId, base } = {}) {
    if (!guard('documents', 'create')) return;
    const b = base ? DB.find('documents', base) : null;
    UI.formModal({
      title: b ? `Upload new version – ${esc(b.name)}` : 'Upload documents', size: 'md',
      values: { caseId: caseId || (b && b.caseId) || '', category: b ? b.category : '', name: b ? b.name : '' },
      fields: [{ name: 'caseId', label: 'Case', type: 'search', options: Opt.cases(), required: true, full: true }, { name: 'category', label: 'Document category', type: 'select', options: Opt.master('docCategories'), required: true },
        { name: 'name', label: 'Document name', hint: 'Used when one file is selected; otherwise file names are used.' }, { name: 'description', label: 'Description', type: 'textarea', full: true, rows: 2 },
        { name: 'files', label: b ? 'New version file' : 'Files (multiple allowed)', type: 'file', multiple: !b, accept: '.pdf,.doc,.docx,.jpg,.jpeg,.png', required: true, full: true, hint: 'PDF, DOC, DOCX, JPG, PNG – max 25 MB each. Stored in the browser (IndexedDB).' }],
      onSave: async v => {
        const err = v.files.map(f => this.validateFile(f)).find(Boolean); if (err) throw new Error(err);
        for (const f of v.files) await this.create({ file: f, caseId: v.caseId, category: v.category, name: v.files.length === 1 ? v.name : '', description: v.description, base: b });
        UI.toast(`${v.files.length} document${v.files.length > 1 ? 's' : ''} uploaded`); Router.resolve();
      }
    });
  },
  showHistory(id) {
    const d = DB.find('documents', id), vs = this.versions(d);
    const m = UI.modal({
      title: 'Version history – ' + esc(d.name), size: 'lg', footer: '<button class="btn btn-outline" data-close>Close</button>',
      body: `<div class="table-scroll"><table class="tbl"><thead><tr><th>Version</th><th>File</th><th>Size</th><th>Uploaded by</th><th>Date</th><th></th></tr></thead><tbody>${vs.map(v => `<tr><td><span class="badge ${v.id === vs[0].id ? 'b-green' : 'b-grey'}">v${v.version}${v.id === vs[0].id ? ' (latest)' : ''}</span></td><td>${esc(v.fileName)}</td><td>${fmtBytes(v.fileSize)}</td><td>${esc(v.uploadedBy)}</td><td>${fmtDate(v.uploadDate)}</td><td class="r">${UI.iconBtn('eye', 'Preview', `data-pv="${v.id}"`)}${UI.iconBtn('download', 'Download', `data-dl="${v.id}"`)}</td></tr>`).join('')}</tbody></table></div>`
    });
    m.el.addEventListener('click', e => {
      const p = e.target.closest('[data-pv]'), dl = e.target.closest('[data-dl]'); const x = DB.find('documents', (p || dl || { dataset: {} }).dataset.pv || (dl && dl.dataset.dl));
      if (p && x) Files.preview(x.fileKey, x.fileName, x.fileType); if (dl && x) Files.download(x.fileKey, x.fileName);
    });
  },
  async remove(id) {
    if (!guard('documents', 'delete')) return; const d = DB.find('documents', id);
    if (!await UI.confirm(`Delete document <b>${esc(d.name)}</b> (v${d.version})? The file will be removed from this browser.`, { danger: true, ok: 'Delete' })) return;
    Files.remove(d.fileKey); DB.remove('documents', id); Log('Record Deleted', 'documents', id, `${d.name} (v${d.version}) deleted`, d.caseId); UI.toast('Document deleted'); Router.resolve();
  },
  table(host, scope = {}) {
    const rows = () => this.latest().filter(d => (!scope.caseId || d.caseId === scope.caseId) && (!scope.clientId || d.clientId === scope.clientId));
    return UI.table(host, {
      module: 'documents', csvName: 'documents', title: 'Document Register', rows,
      filters: scope.caseId ? [{ k: 'category', l: 'Categories' }] : [{ k: 'caseId', l: 'Cases', get: r => Q.caseNo(r.caseId) }, { k: 'clientId', l: 'Clients', get: r => Q.clientName(r.clientId) }, { k: 'category', l: 'Categories' }],
      cols: [{ k: 'id', l: 'Doc ID', fmt: r => `<span class="idc">${r.id}</span>` }, { k: 'name', l: 'Document', fmt: r => `<b>${esc(r.name)}</b><div class="muted small">${esc(r.fileName)}</div>` },
        ...(scope.clientId || !scope.caseId ? [{ k: 'clientId', l: 'Client', csv: r => Q.clientName(r.clientId), fmt: r => esc(Q.clientName(r.clientId)) }] : []),
        ...(scope.caseId ? [] : [{ k: 'caseId', l: 'Case', csv: r => Q.caseNo(r.caseId), fmt: r => `<a href="#/case/${r.caseId}">${esc(Q.caseNo(r.caseId))}</a>` }]),
        { k: 'category', l: 'Category', fmt: r => `<span class="tag">${esc(r.category)}</span>` }, { k: 'version', l: 'Ver.', fmt: r => 'v' + r.version }, { k: 'uploadDate', l: 'Uploaded', csv: r => r.uploadDate + ' by ' + r.uploadedBy, fmt: r => `${fmtDate(r.uploadDate)}<div class="muted small">${esc(r.uploadedBy)}</div>` }, { k: 'fileSize', l: 'Size', fmt: r => fmtBytes(r.fileSize) }],
      toolbar: can('documents', 'create') ? UI.btn('Upload', 'upload', `data-upload`, 'btn-gold btn-sm') : '',
      actions: r => UI.iconBtn('eye', 'Preview', `data-act="pv" data-id="${r.id}"`) + UI.iconBtn('download', 'Download', `data-act="dl" data-id="${r.id}"`) + (can('documents', 'create') ? UI.iconBtn('copy-plus', 'Upload new version', `data-act="ver" data-id="${r.id}"`) : '') + UI.iconBtn('history', 'Version history', `data-act="his" data-id="${r.id}"`) + (can('documents', 'delete') ? UI.iconBtn('trash-2', 'Delete', `data-act="del" data-id="${r.id}"`, 'danger') : ''),
      onAction: (a, id, r) => ({ pv: () => Files.preview(r.fileKey, r.fileName, r.fileType), dl: () => Files.download(r.fileKey, r.fileName), ver: () => Documents.uploadForm({ base: id }), his: () => Documents.showHistory(id), del: () => Documents.remove(id) }[a]()),
      empty: { icon: 'folder-open', title: 'No documents', text: 'Upload petitions, orders, evidence and correspondence against a case.' }
    });
    // upload button inside toolbar
  }
};
document.addEventListener('click', e => { const b = e.target.closest('[data-upload]'); if (b) { const hostCase = location.hash.match(/#\/case\/(.+)/); Documents.uploadForm({ caseId: hostCase ? decodeURIComponent(hostCase[1]) : '' }); } });

Router.register('documents', host => {
  host.innerHTML = UI.pageHead('Document Management', 'Case-wise digital documents with version control', can('documents', 'create') ? UI.btn('Upload documents', 'upload', 'id="up-doc"', 'btn-gold') : '') + '<div id="doc-tabs"></div>';
  const b = host.querySelector('#up-doc'); if (b) b.onclick = () => Documents.uploadForm();
  UI.tabs(host.querySelector('#doc-tabs'), [
    { id: 'all', label: 'All Documents', icon: 'folder-open', render: x => { x.innerHTML = '<div class="card flush"><div id="dt"></div></div>'; Documents.table(x.querySelector('#dt')); } },
    {
      id: 'cases', label: 'Case-wise Count', icon: 'layout-list', render: x => {
        const req = getSettings().prefs.requiredDocs || [];
        x.innerHTML = '<div class="card flush"><div id="dc"></div></div>';
        UI.table(x.querySelector('#dc'), {
          csvName: 'case-wise-documents', title: 'Case-wise Document Count', rows: () => DB.all('cases').map(c => ({ id: c.id, c, n: Documents.count(c.id) })), filters: [],
          cols: [{ k: 'cn', l: 'Case', csv: r => r.c.caseNo, sortVal: r => r.c.caseNo, fmt: r => `<a href="#/case/${r.id}"><b>${esc(r.c.caseNo)}</b></a><div class="muted small">${esc(r.c.title)}</div>` }, { k: 'cl', l: 'Client', csv: r => Q.clientName(r.c.clientId), fmt: r => esc(Q.clientName(r.c.clientId)) },
            { k: 'n', l: 'Documents', fmt: r => `<span class="tag">${r.n}</span>` }, { k: 'cats', l: 'Categories held', csv: r => uniq(DB.all('documents').filter(d => d.caseId === r.id).map(d => d.category)).join('; '), fmt: r => uniq(DB.all('documents').filter(d => d.caseId === r.id).map(d => d.category)).map(c => `<span class="tag">${esc(c)}</span>`).join('') || '—' },
            { k: 'miss', l: 'Missing required', csv: r => req.filter(q => !DB.all('documents').some(d => d.caseId === r.id && d.category === q)).join('; '), fmt: r => ['Disposed', 'Closed'].includes(r.c.status) ? '—' : (req.filter(q => !DB.all('documents').some(d => d.caseId === r.id && d.category === q)).map(m => `<span class="badge b-orange">${esc(m)}</span>`).join(' ') || '<span class="badge b-green">Complete</span>') }],
          onRow: r => location.hash = '#/case/' + r.id
        });
      }
    },
    {
      id: 'hist', label: 'Upload History', icon: 'history', render: x => {
        x.innerHTML = '<div class="card flush"><div id="dh"></div></div>';
        UI.table(x.querySelector('#dh'), {
          csvName: 'document-upload-history', title: 'Document Upload History', rows: () => DB.all('activity').filter(a => a.module === 'documents').sort((a, b) => b.at.localeCompare(a.at)), filters: [{ k: 'action', l: 'Actions' }, { k: 'userName', l: 'Users' }],
          cols: [{ k: 'at', l: 'Date & time', csv: r => r.at, fmt: r => fmtDateTime(r.at) }, { k: 'action', l: 'Action', fmt: r => UI.badge(r.action === 'Document Uploaded' ? 'Active' : 'Cancelled').replace(/>.*</, `>${esc(r.action)}<`) }, { k: 'detail', l: 'Details' }, { k: 'userName', l: 'User' }, { k: 'caseId', l: 'Case', csv: r => Q.caseNo(r.caseId), fmt: r => r.caseId ? `<a href="#/case/${r.caseId}">${esc(Q.caseNo(r.caseId))}</a>` : '—' }]
        });
      }
    }
  ], { key: 'documents' });
});
