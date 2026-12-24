// Some networks in Pakistan drop connections to Cloudflare now and then (ERR_QUIC_PROTOCOL_ERROR, ERR_CONNECTION_RESET,
// "Failed to fetch") although the internet itself works, and often only for ONE hostname. So a request that fails with a
// network error is tried again, and a call to our worker alternates between its two addresses
// (api.eneezam.com first, the workers.dev address as the backup), which are different hostnames and IPs.
// 2026-11-28: Pakistani networks reset connections that use Encrypted Client Hello (ECH). ECH is now off on our own zones,
// but *.workers.dev is Cloudflare's zone and keeps ECH on, so calls written for workers.dev go to api.eneezam.com first.
//
// Only requests that are safe to repeat are retried: GET / HEAD, and POSTs of the read/save kind (get-, list-, check-,
// save-, update-, preview-, quote-: repeating them changes nothing twice). Anything else (booking a courier, sending a
// WhatsApp message, placing an order...) is never repeated automatically. Aborted requests are not retried.
// If every try fails, the error says in plain words that the connection dropped, instead of "Failed to fetch".
const API = "https://api.eneezam.com";
const WORKER = "https://neezam-erp.chmabdulsamee9.workers.dev";
// POSTs that only read (or save the same thing again): safe to repeat after a dropped connection
// (billing/bank-submit: the server keeps one transfer waiting per store, a repeat is refused)
const SAFE_POST = /^\/(?:(?:save|update|get|list|check|preview|quote|home)-[a-z0-9-]+|dashboard-stats|booked-page|orders-page|orders-filter-options|finance-statement(?:-orders)?|returns-list|supplier-ledger-entries|meta-(?:insights|ads-tree|status|campaigns|ad-accounts|businesses|pixels|catalogs|catalog-status|account-balance)|order-tracking-history|rate-card|dex-track-shipment|dex-finance-transactions|store-extras|copy-candidates|nex\/(?:state|kyc-get|kyc-file|admin\/(?:overview|kyc-file))|partners\/(?:me|agreement|admin\/(?:overview|agreement-view|settings))|billing\/(?:state|quote|payment-status|bank-submit|guest\/(?:info|status)|admin\/(?:overview|settings|proof)))$/;
// Supabase through our worker (/sb/...): signing in again and reading counts change nothing twice
const SAFE_DB_POST = /^\/sb\/(?:auth\/v1\/token|rest\/v1\/rpc\/get_[a-z0-9_]+)$/;
// When neither address of the worker answers (over Cloudflare's daily limit on 2026-12-25), the login and the database are
// asked at Supabase itself. Some networks reset *.supabase.co, so this is the last way, never the first.
const SUPABASE = "https://zrdmzmhogykhtrvjdqko.supabase.co";
const DIRECT_MS = 120000; // then the worker is tried again
const WAITS = [0, 300, 900, 1800];
// A request that must not be repeated (sign-up, booking...) often failed because the browser sent it on a connection that had
// died while the page was idle. So after a quiet time a tiny GET first finds a live address; that one is safe to repeat.
const IDLE_MS = 15000;
const PING_MS = 5000;

/** the same call on the worker's other address, or null for any other host */
export function otherAddress(url) {
  if (typeof url !== "string") return null;
  if (url.startsWith(API + "/") || url === API) return WORKER + url.slice(API.length);
  if (url.startsWith(WORKER + "/") || url === WORKER) return API + url.slice(WORKER.length);
  return null;
}

/** a call written for the workers.dev address goes to api.eneezam.com first (no ECH there) */
export function preferredAddress(url) {
  if (typeof url === "string" && (url.startsWith(WORKER + "/") || url === WORKER)) return API + url.slice(WORKER.length);
  return url;
}

/** the same database / login call at Supabase itself, or null for any other call */
export function directDatabase(url) {
  if (typeof url !== "string") return null;
  for (const base of [API, WORKER]) if (url.startsWith(`${base}/sb/`)) return SUPABASE + url.slice(base.length + 3);
  return null;
}

/** is this request safe to repeat after a network error? */
export function isRepeatable(method, url) {
  if (method === "GET" || method === "HEAD") return true;
  if (method !== "POST") return false;
  try {
    const u = new URL(url);
    return (u.origin === API || u.origin === WORKER) && (SAFE_POST.test(u.pathname) || SAFE_DB_POST.test(u.pathname));
  } catch {
    return false;
  }
}

export const FRIENDLY_NETWORK_ERROR = "Connection problem: could not reach the server. Please try again.";

/** the same call on an address that answers right now; throws when neither does */
async function liveAddress(original, url, signal) {
  const other = otherAddress(url);
  let last = null;
  for (let attempt = 0; attempt < WAITS.length; attempt++) {
    if (attempt) await new Promise((r) => setTimeout(r, WAITS[attempt]));
    if (signal?.aborted) return url;
    const target = attempt % 2 === 1 ? other : url;
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), PING_MS);
    try {
      await original(`${new URL(target).origin}/ping`, { cache: "no-store", signal: ctl.signal });
      return target;
    } catch (err) {
      last = err;
    } finally {
      clearTimeout(timer);
    }
  }
  const e = new TypeError(FRIENDLY_NETWORK_ERROR);
  e.cause = last;
  throw e;
}

export function installFetchRetry() {
  if (typeof window === "undefined" || typeof window.fetch !== "function" || window.__neFetchRetry) return;
  window.__neFetchRetry = true;
  const original = window.fetch.bind(window);
  let lastAnswer = 0; // when our worker last answered this page
  let directUntil = 0; // the worker is down: database calls go to Supabase itself until then
  let workerAnswered = false; // the last answer came from workers.dev (api.eneezam.com was down): stay there
  window.fetch = async (input, init) => {
    const isReq = typeof Request !== "undefined" && input instanceof Request;
    let url = typeof input === "string" ? input : input instanceof URL ? input.href : isReq ? input.url : "";
    if (!isReq && url && otherAddress(url) !== null) {
      // api.eneezam.com first; but while only workers.dev answers, go there
      const want = workerAnswered ? (url.startsWith(API) ? otherAddress(url) : url) : preferredAddress(url);
      if (want !== url) { url = want; input = url; }
    }
    const direct = isReq ? null : directDatabase(url);
    if (direct && Date.now() < directUntil) {
      try { return await original(direct, init); } catch (err) {
        if (!(err instanceof TypeError)) throw err;
        directUntil = 0; // not reachable either: the usual way again
      }
    }
    const goDirect = async () => { const res = await original(direct, init); directUntil = Date.now() + DIRECT_MS; return res; };
    const method = String(init?.method || (isReq && input.method) || "GET").toUpperCase();
    const signal = init?.signal || (isReq ? input.signal : undefined);
    const repeatable = isRepeatable(method, url);
    const alt = repeatable && !isReq ? otherAddress(url) : null;
    const ours = !isReq && otherAddress(url) !== null;
    if (ours && !repeatable && Date.now() - lastAnswer > IDLE_MS) {
      try { input = await liveAddress(original, url, signal); } catch (err) {
        if (!direct) throw err;
        return goDirect(); // nothing was sent yet, so this is the first and only time
      }
    }
    let lastErr = null;
    for (let attempt = 0; attempt < (repeatable ? WAITS.length : 1); attempt++) {
      if (attempt) await new Promise((r) => setTimeout(r, WAITS[attempt]));
      // 1st try as asked, 2nd on the other address, then both again
      const target = alt && attempt % 2 === 1 ? alt : input;
      try {
        const res = await original(isReq ? input.clone() : target, init);
        if (ours) { lastAnswer = Date.now(); workerAnswered = String(isReq ? input.url : target).startsWith(WORKER); }
        return res;
      } catch (err) {
        lastErr = err;
        if (!(err instanceof TypeError) || signal?.aborted) throw err;
      }
    }
    if (direct && repeatable && lastErr instanceof TypeError) {
      try { return await goDirect(); } catch { /* the first error says it */ }
    }
    if (lastErr instanceof TypeError) {
      const e = new TypeError(FRIENDLY_NETWORK_ERROR);
      e.cause = lastErr;
      throw e;
    }
    throw lastErr;
  };
}
