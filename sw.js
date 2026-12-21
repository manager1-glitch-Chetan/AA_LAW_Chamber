/* AA Law Chambers – offline cache (network first, so updates always win when online) */
const CACHE = 'aalc-v9';
const FILES = ["./", "assets/emblem.png", "assets/icon-192.png", "assets/icon-512.png", "assets/logo-full.png", "assets/vendor/chart.umd.min.js", "assets/vendor/lucide.min.js", "css/responsive.css", "css/upgrade.css", "css/theme.css", "css/polish.css", "css/style.css", "index.html", "js/app.js", "js/attendance.js", "js/auth.js", "js/brand.js", "js/calendar.js", "js/cases.js", "js/checklist.js", "js/clients.js", "js/dashboard.js", "js/documents.js", "js/invoicing.js", "js/live.js", "js/nav.js", "js/notifications.js", "js/payments.js", "js/payroll.js", "js/proceedings.js", "js/quotations.js", "js/reports.js", "js/router.js", "js/settings.js", "js/storage.js", "js/tasks.js", "js/users.js", "js/wa-pro.js", "js/upgrade.js", "js/knowledge.js", "js/wa-suite.js", "js/tracker.js", "js/portal.js", "js/biz-report.js", "js/assistant.js", "js/theme.js", "js/polish.js", "js/whatsapp.js", "manifest.json"];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== CACHE).map(x => caches.delete(x)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(r => { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); return r; }).catch(() => caches.match(e.request).then(r => r || caches.match('index.html'))));
});
