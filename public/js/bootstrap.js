'use strict';
/* React loads the legacy feature modules after the browser's native DOMContentLoaded event.
   Start the app explicitly once all modules have registered their globals. */
(() => {
  if (window.__aalcBooted) return;
  window.__aalcBooted = true;
  try {
    Seed.run();
    Seed.extras();
    Seed.passwords();
    if (Auth.init()) App.start(); else App.showLogin();
    if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
  } catch (error) {
    console.error('AA Law app startup failed:', error);
    const screen = document.getElementById('login-screen');
    if (screen) {
      screen.classList.remove('hidden');
      screen.textContent = `App startup failed: ${error.message}`;
    }
  }
})();
