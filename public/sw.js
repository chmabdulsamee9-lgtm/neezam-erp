/* eNeezam portal service worker.
 *
 * Why: on some networks the browser's connection to Cloudflare drops now and then (ERR_QUIC_PROTOCOL_ERROR,
 * ERR_CONNECTION_RESET, "Failed to fetch dynamically imported module"), so the portal would not open or a page's code
 * would not load until a hard refresh. This worker keeps the app itself in the browser:
 *   - page code, styles, fonts and images under /assets (file names change on every deploy, so a saved copy is never
 *     stale): served from the saved copy, downloaded (with retries) only the first time;
 *   - opening a page (navigation): the latest index.html from the network, with a short time limit; if the network
 *     fails, the saved index.html, so the portal still opens.
 *   - inside the Android app (it says so with a message, see lib/appShell.js): the saved index.html at once, and the new one
 *     behind it. A new version is saved only together with its own files, and is used the next time the app opens.
 * Data (api.eneezam.com, Supabase, other hosts) and anything that is not a GET is never touched.
 * Kill switch: serving a sw.js that only unregisters itself removes this worker from every browser.
 */
const SHELL = "ne-shell-v1";
// v2 (2026-12-03): v1 could hold a broken copy (see rightType), so every browser drops it once
const ASSETS = "ne-assets-v2";
const KEEP = [SHELL, ASSETS];
const MAX_ASSETS = 600;
const NAV_TIMEOUT_MS = 6000;

// Cloudflare Pages sends /index.html on to "/" (308). A browser refuses an answer that was redirected when it opens a page
// (net::ERR_FAILED, "Webpage not available" in the app, 2026-12-24): the page is asked from "/", and what is saved or
// given to a page is always a plain answer. plain() also repairs a copy an older version saved.
const SHELL_URL = "/";
const plain = (res) => (res && res.redirected ? new Response(res.body, { status: res.status, statusText: res.statusText, headers: res.headers }) : res);
async function saveShell(cache, req) {
  const res = await fetch(req);
  if (res.ok && (res.headers.get("content-type") || "").includes("text/html")) await cache.put("/index.html", plain(res));
}

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(caches.open(SHELL).then((c) => saveShell(c, new Request(SHELL_URL, { cache: "reload" }))).catch(() => {}));
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    for (const k of await caches.keys()) if (!KEEP.includes(k)) await caches.delete(k);
    await self.clients.claim();
  })());
});

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
function withTimeout(promise, ms) {
  return Promise.race([promise, new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), ms))]);
}
async function fetchRetry(req, tries = 3) {
  let last;
  for (let i = 0; i < tries; i++) {
    if (i) await wait(i === 1 ? 400 : 1200);
    try { return await fetch(req.clone ? req.clone() : req); } catch (e) { last = e; }
  }
  throw last;
}

async function fromNetworkThenShell(req) {
  const shell = await caches.open(SHELL);
  try {
    const res = await withTimeout(fetchRetry(req, 2), NAV_TIMEOUT_MS);
    const type = res.headers.get("content-type") || "";
    if (res.ok && type.includes("text/html")) shell.put("/index.html", res.clone());
    return res;
  } catch (e) {
    const saved = await shell.match("/index.html");
    if (saved) return plain(saved);
    return fetchRetry(req, 2); // nothing saved yet: one more honest try
  }
}

// ---------------------------------------------------------------- Android app: open from the phone, update behind it
const APP_MARK = "/__app";
const isApp = async () => !!(await (await caches.open(SHELL)).match(APP_MARK));

/** the newest index.html, saved only when every file it starts with is saved too. true = this is a new version */
async function updateShell() {
  const shell = await caches.open(SHELL), assets = await caches.open(ASSETS);
  const res = await fetchRetry(new Request(SHELL_URL, { cache: "no-cache" }), 2);
  if (!res.ok || !(res.headers.get("content-type") || "").includes("text/html")) return false;
  const html = await res.clone().text();
  const old = await shell.match("/index.html");
  if (old && !old.redirected && (await old.text()) === html) return false;
  for (const path of new Set(html.match(/\/assets\/[\w.-]+\.(?:js|css)/g) || [])) {
    const req = new Request(path);
    if (await assets.match(req)) continue;
    const file = await fetchRetry(req, 3);
    if (!file.ok || !rightType(req, file)) return false; // a deploy in progress: next time
    await assets.put(req, file);
  }
  await shell.put("/index.html", plain(res));
  return true;
}
let lastUpdate = 0;
async function updateNow() {
  if (Date.now() - lastUpdate < 60000) return;
  lastUpdate = Date.now();
  try {
    if (await updateShell()) for (const c of await self.clients.matchAll()) c.postMessage({ neNewVersion: true });
  } catch { lastUpdate = 0; }
}
self.addEventListener("message", (event) => {
  if (event.data !== "ne-app") return;
  event.waitUntil((async () => {
    await (await caches.open(SHELL)).put(APP_MARK, new Response("1"));
    await updateNow();
  })());
});
async function openPage(event, req) {
  if (await isApp()) {
    const saved = await (await caches.open(SHELL)).match("/index.html");
    if (saved) { event.waitUntil(updateNow()); return plain(saved); }
  }
  return fromNetworkThenShell(req);
}

async function trim(cache) {
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - MAX_ASSETS; i++) await cache.delete(keys[i]);
}

/**
 * Is this response really the file that was asked for? Cloudflare Pages answers a file that does not exist (yet), for
 * example in the seconds of a deploy, with 200 + the HTML page. Saving that as "/assets/index-x.js" broke the portal in
 * that browser for good (the app never started, only the loading screen). So: an HTML answer is never a file, and
 * .js / .css must come with their own type.
 */
function rightType(req, res) {
  const type = (res.headers.get("content-type") || "").toLowerCase();
  if (type.includes("text/html")) return false;
  const path = new URL(req.url).pathname;
  if (path.endsWith(".js") || path.endsWith(".mjs")) return type.includes("javascript");
  if (path.endsWith(".css")) return type.includes("text/css");
  return true;
}

async function cacheFirst(req) {
  const cache = await caches.open(ASSETS);
  const hit = await cache.match(req);
  if (hit && rightType(req, hit)) return hit;
  if (hit) await cache.delete(req);
  const res = await fetchRetry(req, 3);
  if (res.ok && res.type === "basic" && rightType(req, res)) {
    await cache.put(req, res.clone());
    if (Math.random() < 0.05) trim(cache);
  }
  return res;
}

// files whose names don't change between deploys (logos, icons): the saved copy at once, refreshed in the background
async function staleWhileRevalidate(event, req) {
  const cache = await caches.open(ASSETS);
  let hit = await cache.match(req);
  if (hit && !rightType(req, hit)) { await cache.delete(req); hit = null; }
  const refresh = fetchRetry(req, 2).then((res) => { if (res.ok && res.type === "basic" && rightType(req, res)) cache.put(req, res.clone()); return res; });
  if (hit) { event.waitUntil(refresh.catch(() => {})); return hit; }
  return refresh;
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/cdn-cgi/") || url.pathname === "/sw.js") return;
  if (req.mode === "navigate") { event.respondWith(openPage(event, req)); return; }
  if (url.pathname.startsWith("/assets/")) { event.respondWith(cacheFirst(req)); return; }
  if (url.pathname.startsWith("/brand/") || /\.(woff2?|png|svg|webp|jpe?g|ico)$/.test(url.pathname)) event.respondWith(staleWhileRevalidate(event, req));
});
