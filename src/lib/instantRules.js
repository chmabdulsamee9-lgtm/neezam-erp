// Which answers the Android app may show from the phone at once (pure part, tested in instantData.test.mjs).
// The server stays the truth: a saved answer is only what the page looked like last time, and it is asked again every time.

/** pages that are drawn from their saved answers. Orders, Booked Orders, Home, the Dashboard, the Courier Dashboard, Ads and
 *  Budget are not here: they have their own saved copy (viewCache.js, ordersCache.js). Settings, the theme editor and other forms are never here: a form must open with what the server has now. */
const PAGES = /^\/(returns|finance-statement|nex-statement|pnl|ledger|products(\/costing)?|online-store|store-connect|courier-connect|meta-connect|whatsapp|team|activity-log|wholesale)\/?$/;

// the app's own start: who is signed in, their stores, the look
const BOOT_TABLES = new Set(["profiles", "user_stores", "stores", "plans", "addons", "app_theme_settings"]);
export const BOOT_MS = 8000;

const TABLES = new Set([...BOOT_TABLES, "product_costs", "product_cost_components", "cost_component_labels", "suppliers", "supplier_transactions",
  "store_collections", "product_collections", "product_variant_archive", "inventory_levels", "dex_serviceable_cities",
  "pickup_addresses", "activity_log"]);
// the app itself reads these on some pages (Profit / Loss, NeX): only these pages ask for them only for themselves
const ONLY = { order_statuses: /^\/(finance|nex)-statement/, shopify_orders_cache: /^\/store-connect/, "/nex/state": /^\/courier-connect/ };
const GETS = new Set(["/returns-list", "/finance-statement", "/finance-statement-orders", "/list-store-themes", "/get-performance-stats",
  "/whatsapp/status", "/dns-targets", "/get-store-products", "/list-store-products", "/supplier-ledger-entries"]);
const POSTS = new Set(["/profit/data", "/nex/state", "/meta-status", "/mk/stores", "/mk/catalog", "/mk/meta"]);

// a POST that changes nothing the pages show: it does not make saved answers old
const QUIET = /^\/(?:(?:get|list|check|preview|quote|home|mark-notifications|send-otp|verify-otp)-[a-z0-9-]+|ping|dashboard-stats|booked-page|orders-page|orders-filter-options|finance-statement.*|returns-list|supplier-ledger-entries|meta-(?:insights|ads-tree|status|campaigns|ad-accounts|businesses|pixels|catalogs|catalog-status|account-balance)|order-tracking-history|rate-card|store-extras|profit\/data|nex\/(?:state|kyc-get)|svc\/(?:access|state)|billing\/(?:state|quote|payment-status)|mk\/(?:stores|catalog|meta)|push\/.*|meta-am\/(?:get|identity|library|audiences|preview|search|best-adset|ad-content|adsets-on|video-status)|sb\/auth\/.*|sb\/rest\/v1\/(?:dev_monitoring_log|activity_log|rpc\/get_[a-z_]+))$/;

const table = (path) => /^\/sb\/rest\/v1\/([a-z_]+)$/.exec(path)?.[1] || "";

/** 'page' | 'boot' | 'write' | '' (left alone). `page` = the address shown now, `sinceStart` = ms since the app started */
export function kindOf({ method, path, page, sinceStart }) {
  const t = table(path);
  const read = method === "GET" || method === "HEAD";
  const only = ONLY[t || path];
  if (only ? only.test(page) && (read || method === "POST") && (read === !!t) : read ? (t ? TABLES.has(t) : GETS.has(path)) : method === "POST" && POSTS.has(path)) {
    if (sinceStart < BOOT_MS && read && BOOT_TABLES.has(t)) return "boot";
    return PAGES.test(page) ? "page" : "";
  }
  return read || QUIET.test(path) ? "" : "write";
}

/** one key per signed-in user and exact question */
export function keyOf({ user, method, path, search, accept, range, body }) {
  return [user || "-", method, path + (search || ""), /pgrst\.object/.test(accept || "") ? "one" : "", range || "", body || ""].join("|");
}

/** worth keeping: a good, complete answer of a sensible size */
export function keepable(status, text) {
  if (status !== 200 && status !== 206) return false;
  if (text.length > 1500000) return false;
  if (/^\s*\{\s*"(error|code)"\s*:\s*[^n]/.test(text) || /"error"\s*:\s*"[^"]/.test(text.slice(0, 300)) || /"complete"\s*:\s*false/.test(text)) return false;
  return true;
}

export const userOf = (auth) => {
  try { return JSON.parse(atob(String(auth).split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).sub || ""; } catch { return ""; }
};
