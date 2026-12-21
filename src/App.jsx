import { useEffect } from 'react';

const scripts = [
  './assets/vendor/lucide.min.js', './assets/vendor/chart.umd.min.js',
  './js/brand.js', './js/storage.js', './js/app.js', './js/router.js',
  './js/notifications.js', './js/settings.js', './js/clients.js', './js/cases.js',
  './js/documents.js', './js/proceedings.js', './js/calendar.js', './js/tasks.js',
  './js/checklist.js', './js/attendance.js', './js/payroll.js', './js/whatsapp.js',
  './js/wa-pro.js', './js/quotations.js', './js/invoicing.js', './js/payments.js',
  './js/reports.js', './js/users.js', './js/dashboard.js', './js/live.js', './js/auth.js',
  './js/nav.js', './js/upgrade.js', './js/knowledge.js', './js/wa-suite.js',
  './js/tracker.js', './js/portal.js', './js/biz-report.js', './js/assistant.js',
  './js/theme.js', './js/polish.js',
];

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = src;
    script.onload = resolve;
    script.onerror = () => reject(new Error(`Could not load ${src}`));
    document.body.appendChild(script);
  });
}

export default function App() {
  useEffect(() => {
    let disposed = false;
    (async () => {
      try {
        for (const src of scripts) await loadScript(src);
        // The legacy bootstrap attaches its ready handlers to window. This
        // synthetic event must reach that target or the entire UI stays hidden.
        if (!disposed) window.dispatchEvent(new Event('DOMContentLoaded'));
      } catch (error) {
        const root = document.getElementById('root-error');
        if (root) {
          root.textContent = `App could not start: ${error.message}`;
          root.classList.remove('hidden');
        }
      }
    })();
    return () => { disposed = true; };
  }, []);

  return (
    <div className="min-h-screen bg-stone-50 text-slate-900">
      <p id="root-error" role="alert" className="hidden" />
      <div id="login-screen" className="hidden" />
      <div id="app" className="hidden">
        <aside id="sidebar" />
        <div className="nav-backdrop" onClick={() => document.getElementById('app')?.classList.remove('nav-open')} />
        <div className="main-wrap">
          <header id="topbar" />
          <main id="content" />
        </div>
        <nav id="bottom-nav" aria-label="Main navigation" />
      </div>
      <div id="modal-root" />
      <div id="toast-root" />
    </div>
  );
}
