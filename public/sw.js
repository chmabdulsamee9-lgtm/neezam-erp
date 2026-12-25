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
 * It also shows the notifications of this computer (end of this file).
 * Data (api.eneezam.com, Supabase, other hosts) and anything that is not a GET is never touched.
 * Kill switch: serving a sw.js that only unregisters itself removes this worker from every browser.
 */
const SHELL = "ne-shell-v1";
// v2 (2026-12-03): v1 could hold a broken copy (see rightType), so every browser drops it once
const ASSETS = "ne-assets-v2";
// this browser's own key for the notifications (lib/webPush.js); kept through updates
const NOTIFY = "ne-notify-v1";
const KEEP = [SHELL, ASSETS, NOTIFY];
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

// ---------------------------------------------------------------- notifications (worker notify.js sends them, lib/webPush.js switches them on)
// A browser gives two buttons. A new order: WhatsApp and Kholein; after WhatsApp: Approve and Not Answering, saved with this
// browser's own key. A service worker can not play a sound: an open portal tab plays ours, else the computer's own sound is heard.
const SERVERS = ["https://api.eneezam.com", "https://neezam-erp.chmabdulsamee9.workers.dev"];
const OPEN = { action: "open", title: "Kholein" };
const DECIDE = [{ action: "Approved", title: "Approve" }, { action: "Not Answering", title: "Not Answering" }];
const ICON = "/eneezam-icon.png";

async function askServer(path, body) {
  const saved = await (await caches.open(NOTIFY)).match("/__device");
  if (!saved) throw new Error("no key");
  const { key } = await saved.json();
  let last;
  for (const server of SERVERS) {
    try {
      const res = await withTimeout(fetch(server + path, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Device ${key}` }, body: JSON.stringify(body) }), 6000);
      return await res.json();
    } catch (e) { last = e; }
  }
  throw last;
}
const askTab = (tab, msg) => new Promise((done) => {
  const line = new MessageChannel();
  line.port1.onmessage = (e) => done(e.data === true);
  setTimeout(() => done(false), 800);
  tab.postMessage(msg, [line.port2]);
});
async function firstTab(msg) {
  for (const tab of await self.clients.matchAll({ type: "window" })) if (await askTab(tab, msg)) return tab;
  return null;
}
const portalPath = (p) => (/^\/[a-z0-9/-]{1,90}$/.test(p || "") && !p.startsWith("//") ? p : "/home");

// a total opens its list with only its own parcels
const listPath = (m) => { const p = portalPath(m.path); return /^[0-9a-f-]{36}$/.test(m.s || "") && /^[\w,-]{1,2600}$/.test(m.ids || "") && (p === "/orders" || p === "/courier") ? `${p}?store=${m.s}&only=${m.ids}` : p; };
const orderPath = (d) => (d.test ? "/orders" : `/orders${d.id.length === 36 ? `/${d.id}` : ""}?store=${d.store}${d.id.length === 36 ? "" : `&only=${d.id}`}`);
function showOrder(d, step, note) {
  const c = d.card, actions = step === "decide" ? DECIDE : step === "done" ? [] : c && c.wa ? [{ action: "whatsapp", title: "WhatsApp" }, OPEN] : [OPEN];
  return self.registration.showNotification(d.title, {
    body: [note, c ? c.lines.join("\n") : d.body].filter(Boolean).join("\n"), icon: (c && c.image) || ICON, badge: ICON, tag: `order:${d.id}`, renotify: true,
    silent: step !== "new" || d.silent, requireInteraction: step === "decide", actions, data: { ...d, step },
  });
}

self.addEventListener("push", (event) => {
  let m;
  try { m = event.data.json(); } catch { return; }
  event.waitUntil((async () => {
    const isOrder = m.k === "new_order" && m.id, test = m.test === "1";
    let card = null;
    if (isOrder && test) card = { lines: ["Test product x 2", "SKU TEST1 · Qty 2", "Rs 2,500 · Lahore"], wa: "test" };
    else if (isOrder) card = await askServer("/notify/app/order", { store: m.s, id: m.id }).then((o) => (o.error ? null : { lines: o.lines, image: o.image, wa: o.wa, wa_text: o.wa_text }), () => null);
    const silent = m.ch === "quiet" || !!(await firstTab({ neSound: m.ch }));
    if (isOrder) return showOrder({ id: String(m.id), store: m.s, title: m.title, body: m.body, test, silent, card }, "new");
    return self.registration.showNotification(m.title, { body: m.body, icon: ICON, badge: ICON, silent, tag: m.k === "pending" || m.k === "report" ? `${m.k}:${m.s || ""}` : `${m.k}:${Date.now()}`, renotify: true, data: { path: listPath(m) } });
  })());
});

async function openPortal(path) {
  const tab = await firstTab({ neOpen: path });
  if (tab) return tab.focus();
  return self.clients.openWindow(path);
}
async function decideOrder(d, status) {
  if (d.test) return showOrder(d, "done", `Test theek hai (${status}), asal mein kuch save nahi hua`);
  const r = await askServer("/notify/app/decide", { store: d.store, id: d.id, status }).catch(() => ({ error: "Internet nahi chal raha, dobara koshish karein" }));
  return r.error ? showOrder(d, "decide", r.error) : showOrder(d, "done", `Save ho gaya: ${r.status}`);
}
self.addEventListener("notificationclick", (event) => {
  const n = event.notification, d = n.data || {}, act = event.action;
  n.close();
  if (act === "whatsapp") {
    // the window first: a browser only allows it right after the click
    const opened = d.test ? null : self.clients.openWindow(`https://wa.me/${d.card.wa}?text=${encodeURIComponent(d.card.wa_text || "")}`);
    event.waitUntil(Promise.all([opened, showOrder(d, "decide", "Customer ne kya kaha?")]));
  } else if (act === "Approved" || act === "Not Answering") event.waitUntil(decideOrder(d, act));
  else event.waitUntil(openPortal(d.id ? orderPath(d) : d.path || "/home"));
});
