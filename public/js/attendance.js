'use strict';
/* Attendance Management */
/* Face-scan capture: live camera preview with a scan animation, then a time-stamped photo.
   Falls back to the phone/computer file picker when the camera is blocked.
   NOTE: the photo is stored with the attendance record for review – no automatic face matching is done. */
const Cam = {
  open({ title, verb }) {
    return new Promise(resolve => {
      let stream = null, done = false, tick = null;
      const stop = () => { clearInterval(tick); if (stream) stream.getTracks().forEach(t => t.stop()); };
      const m = UI.modal({
        title, size: 'md',
        body: `<div class="cam-box"><video id="cam-v" playsinline muted autoplay></video><div class="cam-oval"></div><div class="cam-scan"></div><div class="cam-stamp" id="cam-ts"></div><div class="cam-msg" id="cam-msg">Starting camera…</div></div>
          <div id="cam-fb" class="hidden callout warn" style="margin-top:12px"><b>Camera not available.</b> Allow camera access in the browser, or take / choose a selfie instead:<br><input type="file" id="cam-file" accept="image/*" capture="user" class="input" style="margin-top:8px"></div>
          <p class="muted small" style="margin:10px 0 0">The photo is saved with your attendance record (${esc(Auth.user.name)} · ${esc(Auth.user.role)}).</p>`,
        footer: `<button class="btn btn-outline" data-close>Cancel</button><button class="btn btn-gold" id="cam-go" disabled><i data-lucide="scan-face"></i> Scan &amp; ${verb.toLowerCase()}</button>`,
        onClose: () => { stop(); if (!done) resolve(null); }
      });
      const el = m.el, v = el.querySelector('#cam-v'), msg = el.querySelector('#cam-msg'), go = el.querySelector('#cam-go'), box = el.querySelector('.cam-box');
      const stamp = () => { const d = new Date(); return `${Auth.user.name} · ${fmtDate(toStr(d))} ${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`; };
      const ts = el.querySelector('#cam-ts'); const upd = () => { ts.textContent = stamp(); }; upd(); tick = setInterval(upd, 1000);
      const finish = blob => { done = true; stop(); resolve(blob); m.close(); };
      const toBlob = (src, w, h) => new Promise(res => {
        const c = document.createElement('canvas'), W = 360, H = Math.round(W * h / w); c.width = W; c.height = H; const x = c.getContext('2d'); x.drawImage(src, 0, 0, W, H);
        x.fillStyle = 'rgba(120,90,30,.78)'; x.fillRect(0, H - 26, W, 26); x.fillStyle = '#fff'; x.font = '12px Arial'; x.fillText(stamp(), 8, H - 9);
        c.toBlob(b => res(b), 'image/jpeg', 0.72);
      });
      const fallback = why => { el.querySelector('#cam-fb').classList.remove('hidden'); box.classList.add('hidden'); go.classList.add('hidden'); msg.textContent = why; };
      el.querySelector('#cam-file').onchange = e => {
        const f = e.target.files[0]; if (!f) return; const img = new Image(); img.onload = async () => finish(await toBlob(img, img.naturalWidth, img.naturalHeight)); img.onerror = () => UI.toast('Could not read that image.', 'error'); img.src = URL.createObjectURL(f);
      };
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) fallback('Camera is not supported here.');
      else navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 } }, audio: false }).then(s => {
        if (done || !m.el.isConnected) { s.getTracks().forEach(t => t.stop()); return; }
        stream = s; v.srcObject = s; v.onloadedmetadata = () => { msg.textContent = 'Keep your face inside the oval'; go.disabled = false; };
      }).catch(() => fallback('Camera permission was denied or no camera was found.'));
      go.onclick = () => {
        if (!v.videoWidth) return UI.toast('Camera is not ready yet.', 'warning');
        go.disabled = true; box.classList.add('scanning'); msg.textContent = 'Scanning… hold still';
        setTimeout(async () => { msg.textContent = 'Captured'; finish(await toBlob(v, v.videoWidth, v.videoHeight)); }, 1700);
      };
    });
  }
};
/* Load stored attendance photos into <img data-pk> thumbnails whenever they appear, and enlarge on click */
(() => {
  const load = () => document.querySelectorAll('img.att-th:not([data-ok])').forEach(img => {
    img.dataset.ok = '1'; FileStore.get(img.dataset.pk).then(r => { if (r && r.blob) img.src = URL.createObjectURL(r.blob); else img.style.display = 'none'; }).catch(() => { img.style.display = 'none'; });
  });
  new MutationObserver(load).observe(document.body, { childList: true, subtree: true });
  document.addEventListener('click', e => { const i = e.target.closest('img.att-th'); if (i && i.src) { e.stopPropagation(); UI.modal({ title: esc(i.title || 'Face scan photo'), size: 'sm', body: `<img src="${i.src}" alt="" style="width:100%;border-radius:10px">`, footer: '<button class="btn btn-outline" data-close>Close</button>' }); } });
})();
const Att = {
  rec(userId, date) { return DB.all('attendance').find(a => a.userId === userId && a.date === date) || null; },
  hours(ci, co) { if (!ci || !co) return 0; const [h1, m1] = ci.split(':').map(Number), [h2, m2] = co.split(':').map(Number); return Math.max(0, round2((h2 * 60 + m2 - h1 * 60 - m1) / 60)); },
  nowHM() { const d = new Date(); return pad2(d.getHours()) + ':' + pad2(d.getMinutes()); },
  upsert(userId, date, patch) {
    const u = DB.find('users', userId), ex = this.rec(userId, date); const rec = Object.assign({}, ex || { userId, userName: u.name, date, checkIn: '', checkOut: '', status: 'Present', hours: 0 }, patch);
    rec.hours = this.hours(rec.checkIn, rec.checkOut);
    if (ex) return DB.update('attendance', ex.id, rec); return DB.insert('attendance', rec);
  },
  photos(r) { const t = (k, l) => k ? `<img class="att-th" data-pk="${esc(k)}" title="${l}" alt="${l}">` : ''; return (t(r.photoIn, 'Check-in photo') + t(r.photoOut, 'Check-out photo')) || '<span class="muted">—</span>'; },
  async savePhoto(rec, blob, which) {
    if (!blob) return rec; const key = `att-${rec.id}-${which}`;
    try { await FileStore.put(key, blob, { name: key + '.jpg', type: 'image/jpeg' }); return DB.update('attendance', rec.id, which === 'in' ? { photoIn: key } : { photoOut: key }); }
    catch (e) { UI.toast('Attendance saved, but the photo could not be stored in this browser.', 'warning'); return rec; }
  },
  async checkIn() {
    if (!guard('attendance', 'create')) return; const t = todayStr(), r = this.rec(Auth.user.id, t);
    if (r && r.checkIn) return UI.toast('You have already checked in today (' + r.checkIn + ').', 'warning');
    const needPhoto = getSettings().prefs.attPhoto !== false, blob = needPhoto ? await Cam.open({ title: 'Face scan – check in', verb: 'Check in' }) : null; if (needPhoto && !blob) return;
    let a = this.upsert(Auth.user.id, t, { checkIn: this.nowHM(), status: 'Present', method: needPhoto ? 'Face scan (camera photo)' : 'Manual' }); a = await this.savePhoto(a, blob, 'in');
    Log('Record Created', 'attendance', a.id, 'Check in ' + a.checkIn); UI.toast('Checked in at ' + a.checkIn); Router.resolve();
  },
  async checkOut() {
    if (!guard('attendance', 'create')) return; const t = todayStr(), r = this.rec(Auth.user.id, t);
    if (!r || !r.checkIn) return UI.toast('Check in first.', 'warning'); if (r.checkOut) return UI.toast('Already checked out at ' + r.checkOut, 'warning');
    const needPhoto = getSettings().prefs.attPhoto !== false, blob = needPhoto ? await Cam.open({ title: 'Face scan – check out', verb: 'Check out' }) : null; if (needPhoto && !blob) return;
    const co = this.nowHM(), hrs = this.hours(r.checkIn, co), st = hrs < getSettings().prefs.halfDayHours ? 'Half Day' : 'Present';
    let a = this.upsert(Auth.user.id, t, { checkOut: co, status: st }); a = await this.savePhoto(a, blob, 'out'); Log('Record Updated', 'attendance', a.id, `Check out ${co} (${a.hours} h)`); UI.toast(`Checked out at ${co} – ${a.hours} h (${st})`); Router.resolve();
  },
  markForm(userId, date) {
    if (!guard('attendance', 'edit')) return; const ex = userId ? this.rec(userId, date) : null;
    UI.formModal({
      title: 'Mark attendance', size: 'md', values: Object.assign({ userId: userId || '', date: date || todayStr(), status: 'Present' }, ex || {}),
      fields: [{ name: 'userId', label: 'Staff member', type: 'select', required: true, options: DB.staff().filter(u => u.active !== false).map(u => ({ v: u.id, l: u.name })) }, { name: 'date', label: 'Date', type: 'date', required: true }, { name: 'status', label: 'Status', type: 'select', options: ['Present', 'Absent', 'Half Day', 'Leave'], required: true, placeholder: false },
        { name: 'checkIn', label: 'Check in', type: 'time' }, { name: 'checkOut', label: 'Check out', type: 'time', validate: (v, a) => v && a.checkIn && v < a.checkIn ? 'Check out is before check in' : '' }],
      onSave: v => { if (v.date > todayStr()) throw new Error('Cannot mark attendance for a future date'); if (['Absent', 'Leave'].includes(v.status)) { v.checkIn = ''; v.checkOut = ''; } const a = this.upsert(v.userId, v.date, { status: v.status, checkIn: v.checkIn, checkOut: v.checkOut }); Log('Record Updated', 'attendance', a.id, `${a.userName} ${v.date} ${v.status}`); UI.toast('Attendance saved'); Router.resolve(); }
    });
  },
  summary(userId, month) {
    const rs = DB.all('attendance').filter(a => a.userId === userId && monthKey(a.date) === month), c = s => rs.filter(a => a.status === s).length;
    const hrs = round2(rs.reduce((s, a) => s + (a.hours || 0), 0)); return { present: c('Present'), half: c('Half Day'), leave: c('Leave'), absent: c('Absent'), days: rs.length, hours: hrs, avg: rs.filter(a => a.hours).length ? round2(hrs / rs.filter(a => a.hours).length) : 0 };
  }
};
Router.register('attendance', host => {
  const me = Auth.user, r = Att.rec(me.id, todayStr());
  host.innerHTML = UI.pageHead('Attendance Management', 'Staff check-in, check-out and attendance reports', can('attendance', 'edit') ? UI.btn('Mark attendance', 'plus', 'id="mark-att"', 'btn-gold') : '') +
    `<div class="card"><div class="card-b" style="display:flex;gap:18px;align-items:center;flex-wrap:wrap"><div><div class="muted small">My attendance today · ${fmtDate(todayStr())}</div><b style="font-size:17px">${r ? `${UI.badge(r.status)} In: ${r.checkIn || '—'} · Out: ${r.checkOut || '—'} · ${r.hours || 0} h` : 'Not checked in'}</b></div><span class="spacer" style="flex:1"></span>
      ${UI.btn('Check in', 'log-in', 'id="ci"', 'btn-green')}${UI.btn('Check out', 'log-out', 'id="co"', 'btn-primary')}</div></div><div id="at-tabs"></div>`;
  host.querySelector('#ci').onclick = () => Att.checkIn(); host.querySelector('#co').onclick = () => Att.checkOut(); const m = host.querySelector('#mark-att'); if (m) m.onclick = () => Att.markForm();
  const ST = Att._st || (Att._st = { date: todayStr(), month: monthKey(todayStr()), uid: me.id });
  UI.tabs(host.querySelector('#at-tabs'), [
    {
      id: 'daily', label: 'Daily Attendance', icon: 'calendar-check', render: b => {
        const draw = () => {
          b.innerHTML = `<div class="card"><div class="card-b" style="display:flex;gap:10px;align-items:center"><label><b>Date</b></label><input type="date" class="input" id="ad" value="${ST.date}" style="width:auto"></div></div><div class="card flush"><div id="dt"></div></div>`;
          b.querySelector('#ad').onchange = e => { ST.date = e.target.value || todayStr(); draw(); };
          UI.table(b.querySelector('#dt'), {
            module: 'attendance', csvName: 'daily-attendance-' + ST.date, title: 'Daily Attendance – ' + fmtDate(ST.date), search: false, filters: [{ k: 'status', l: 'Status' }],
            rows: () => DB.staff().filter(u => u.active !== false).map(u => { const x = Att.rec(u.id, ST.date); return { id: u.id, name: u.name, role: u.role, status: x ? x.status : 'Not marked', checkIn: x ? x.checkIn : '', checkOut: x ? x.checkOut : '', hours: x ? x.hours : 0, photoIn: x ? x.photoIn : '', photoOut: x ? x.photoOut : '' }; }),
            cols: [{ k: 'name', l: 'Staff', fmt: r => `<b>${esc(r.name)}</b><div class="muted small">${esc(r.role)}</div>`, csv: r => r.name }, { k: 'status', l: 'Status', fmt: r => r.status === 'Not marked' ? '<span class="muted">Not marked</span>' : UI.badge(r.status) }, { k: 'checkIn', l: 'Check in', fmt: r => r.checkIn || '—' }, { k: 'checkOut', l: 'Check out', fmt: r => r.checkOut || '—' }, { k: 'hours', l: 'Working hours', fmt: r => r.hours ? r.hours + ' h' : '—' }, { k: 'photo', l: 'Face scan', sort: false, csv: r => (r.photoIn ? 'photo' : ''), fmt: r => Att.photos(r) }],
            actions: r => can('attendance', 'edit') ? UI.iconBtn('pencil', 'Mark / edit', `data-act="mk" data-id="${r.id}"`) : '', onAction: (a, id) => Att.markForm(id, ST.date)
          });
        }; draw();
      }
    },
    {
      id: 'monthly', label: 'Monthly Report', icon: 'calendar-range', render: b => {
        const draw = () => {
          b.innerHTML = `<div class="card"><div class="card-b" style="display:flex;gap:10px;align-items:center"><label><b>Month</b></label><input type="month" class="input" id="am" value="${ST.month}" style="width:auto"></div></div><div class="card flush"><div id="mt"></div></div>`;
          b.querySelector('#am').onchange = e => { ST.month = e.target.value || monthKey(todayStr()); draw(); };
          UI.table(b.querySelector('#mt'), {
            module: 'attendance', csvName: 'monthly-attendance-' + ST.month, title: 'Monthly Attendance – ' + ST.month, search: false,
            rows: () => DB.staff().filter(u => u.active !== false).map(u => Object.assign({ id: u.id, name: u.name, role: u.role }, Att.summary(u.id, ST.month))),
            cols: [{ k: 'name', l: 'Staff', fmt: r => `<b>${esc(r.name)}</b><div class="muted small">${esc(r.role)}</div>`, csv: r => r.name }, { k: 'present', l: 'Present' }, { k: 'half', l: 'Half day' }, { k: 'leave', l: 'Leave' }, { k: 'absent', l: 'Absent' }, { k: 'days', l: 'Days recorded' }, { k: 'hours', l: 'Total hours' }, { k: 'avg', l: 'Avg hrs/day' }],
            onRow: r => { ST.uid = r.id; ST.tab = 'hist'; UI._tabState.attendance = 'hist'; Router.resolve(); }
          });
        }; draw();
      }
    },
    {
      id: 'hist', label: 'Staff-wise History', icon: 'user-check', render: b => {
        const draw = () => {
          b.innerHTML = `<div class="card"><div class="card-b" style="display:flex;gap:10px;align-items:center"><label><b>Staff</b></label><select class="input" id="au" style="max-width:300px">${DB.staff().map(u => `<option value="${u.id}" ${u.id === ST.uid ? 'selected' : ''}>${esc(u.name)}</option>`).join('')}</select></div></div><div class="card flush"><div id="ht"></div></div>`;
          b.querySelector('#au').onchange = e => { ST.uid = e.target.value; draw(); };
          UI.table(b.querySelector('#ht'), {
            module: 'attendance', csvName: 'attendance-history', title: 'Attendance History – ' + (DB.find('users', ST.uid) || {}).name, filters: [{ k: 'status', l: 'Status' }], rows: () => DB.all('attendance').filter(a => a.userId === ST.uid).sort((x, y) => y.date.localeCompare(x.date)),
            cols: [{ k: 'date', l: 'Date', fmt: r => fmtDate(r.date), csv: r => r.date }, { k: 'status', l: 'Status', fmt: r => UI.badge(r.status) }, { k: 'checkIn', l: 'Check in', fmt: r => r.checkIn || '—' }, { k: 'checkOut', l: 'Check out', fmt: r => r.checkOut || '—' }, { k: 'hours', l: 'Hours', fmt: r => r.hours || '—' }, { k: 'photo', l: 'Face scan', sort: false, csv: r => (r.photoIn ? 'photo' : ''), fmt: r => Att.photos(r) }],
            summary: rows => `<tr><td colspan="4">Total hours (filtered)</td><td>${round2(rows.reduce((s, r) => s + (r.hours || 0), 0))} h</td></tr>`
          });
        }; draw();
      }
    }
  ], { key: 'attendance' });
});
