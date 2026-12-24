// The Android app shows a page at once from what the phone saved last time, and asks the server behind it. When the server says
// something else, the page is drawn again with the new answer. On the web nothing changes: this is installed only in the app.
import { kindOf, keyOf, keepable, userOf } from "./instantRules";

const DB = "neezam_instant_db", STORE = "answers", MAX = 220;
const FRESH_MS = 10000; // an answer this young is not asked again when a page opens

const saved = new Map(); // key -> { key, at (question sent), got (answer here), status, type, range, text }
const started = Date.now();
let visit = { page: "", seen: new Map(), touched: false, wrote: 0, waiting: 0, changed: false, failed: false, oldest: 0 };
let listener = () => {}; // ({ boot, page, changed, failed, touched, at })

const open = () => new Promise((ok, no) => {
  const r = indexedDB.open(DB, 1);
  r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: "key" });
  r.onsuccess = () => ok(r.result);
  r.onerror = () => no(r.error);
});
let db = null;
const store = async (mode) => { db = db || open(); return (await db).transaction(STORE, mode).objectStore(STORE); };

async function readAll() {
  try {
    const os = await store("readonly");
    const rows = await new Promise((ok) => { const r = os.getAll(); r.onsuccess = () => ok(r.result || []); r.onerror = () => ok([]); });
    rows.forEach((x) => { if (!saved.has(x.key)) saved.set(x.key, x); });
  } catch { /* nothing saved: every page asks the server */ }
}
const drop = (keys) => { keys.forEach((k) => saved.delete(k)); store("readwrite").then((os) => keys.forEach((k) => os.delete(k))).catch(() => {}); };
function keep(row) {
  saved.set(row.key, row);
  store("readwrite").then((os) => os.put(row)).catch(() => {});
  if (saved.size > MAX) drop([...saved.values()].sort((a, b) => a.got - b.got).slice(0, saved.size - MAX).map((x) => x.key));
}

/** log out / another user: nothing of the account stays on the phone */
export function clearInstant() {
  saved.clear();
  return store("readwrite").then((os) => { os.clear(); }).catch(() => {});
}

export function openPage(page) {
  if (visit.page !== page) visit = { page, seen: new Map(), touched: false, wrote: 0, waiting: 0, changed: false, failed: false, used: false, oldest: 0 };
}
/** the user started to use the page: it is not drawn again under their finger, they get a small button instead */
export const touchPage = () => { visit.touched = true; };
/** the page is drawn again with the new answers */
export function redraw() {
  visit = { ...visit, seen: new Map(), touched: false, waiting: 0, changed: false, failed: false, used: false, oldest: 0 };
}
/** a page broke on a saved answer (an older version of the portal wrote it): forget this page's answers. true = worth drawing it again */
export function forgetPage() {
  if (!visit.used) return false;
  drop([...visit.seen.keys()]);
  redraw();
  return true;
}
export const onInstant = (fn) => { listener = fn; return () => { if (listener === fn) listener = () => {}; }; };

const answer = (row) => new Response(row.text === "" ? null : row.text, { status: row.status, headers: { "Content-Type": row.type, ...(row.range ? { "Content-Range": row.range } : {}) } });

export function installInstantData() {
  if (typeof window === "undefined" || typeof indexedDB === "undefined" || window.__neInstant) return;
  window.__neInstant = true;
  const net = window.fetch.bind(window);
  const ready = Promise.race([readAll(), new Promise((r) => setTimeout(r, 500))]);

  window.fetch = async (input, init) => {
    const text = typeof input === "string" ? input : input instanceof URL ? input.href : "";
    if (!text || !/^https:\/\/(api\.eneezam\.com|[a-z0-9.-]+\.workers\.dev)\//.test(text)) return net(input, init);
    const url = new URL(text), method = String(init?.method || "GET").toUpperCase();
    openPage(location.pathname);
    const mine = visit, at = Date.now();
    const kind = kindOf({ method, path: url.pathname, page: mine.page, sinceStart: at - started });
    if (kind === "write") {
      // what this page showed is old now: it is asked again, here and at the next visit
      const old = () => { mine.wrote = Date.now(); drop([...mine.seen.keys()]); };
      old();
      return net(input, init).finally(old);
    }
    if (!kind || (init?.body && typeof init.body !== "string")) return net(input, init);

    const h = new Headers(init?.headers || {});
    const key = keyOf({ user: userOf(h.get("authorization")), method, path: url.pathname, search: url.search, accept: h.get("accept"), range: h.get("range"), body: init?.body });
    const first = mine.seen.get(key);
    if (first === undefined) mine.seen.set(key, at);
    const ask = async (options) => {
      const res = await net(input, options);
      const body = await res.clone().text();
      const row = { key, at, got: Date.now(), status: res.status, type: res.headers.get("content-type") || "application/json", range: res.headers.get("content-range") || "", text: body };
      // a change made while this was on its way: the answer may already be old
      const good = keepable(res.status, body) && mine.wrote < at;
      if (good) keep(row);
      return { res, row, good };
    };
    if (mine.wrote || (first !== undefined && at - first > 300)) return (await ask(init)).res; // Refresh, or after a change
    await ready;
    const old = saved.get(key);
    if (!old) return (await ask(init)).res;
    mine.used = true;
    if (at - old.got < FRESH_MS || first !== undefined) return answer(old);

    mine.waiting++;
    mine.oldest = Math.min(mine.oldest || old.got, old.got);
    // the page may be left before the answer comes: it is saved all the same (no abort signal)
    ask({ ...init, signal: undefined }).then(({ row, good, res }) => {
      if (res.status === 401 || res.status === 403) drop([key]);
      const changed = good ? row.text !== old.text || row.range !== old.range : res.status !== 200;
      if (kind === "boot") { if (changed) listener({ boot: true }); } else if (changed) mine.changed = true;
    }, () => { if (kind !== "boot") mine.failed = true; }).finally(() => {
      mine.waiting--;
      if (mine.waiting === 0 && mine === visit && (mine.changed || mine.failed)) listener({ page: mine.page, changed: mine.changed, failed: mine.failed, touched: mine.touched, at: mine.oldest });
    });
    return answer(old);
  };
}
