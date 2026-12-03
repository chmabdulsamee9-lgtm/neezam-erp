// Imported first by main.jsx: the app's code has started. index.html waits 12 s for this flag; without it, it drops the
// service worker's saved files and reloads once (a broken saved copy must never leave a browser stuck on the loading screen).
if (typeof window !== 'undefined') window.__neBoot = true
