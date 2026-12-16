import { supabase } from "../supabase";

const CF = "https://neezam-erp.chmabdulsamee9.workers.dev";

/** POST to the worker's /mk routes (worker market.js). Never throws: { error } on any failure. `body` may be a FormData. */
export async function mkApi(path, body = {}) {
  try {
    const { data: { session } } = await supabase.auth.getSession();
    const isForm = typeof FormData !== "undefined" && body instanceof FormData;
    const headers = isForm ? {} : { "Content-Type": "application/json" };
    if (session?.access_token) headers.Authorization = `Bearer ${session.access_token}`;
    const res = await fetch(`${CF}/mk/${path}`, { method: "POST", headers, body: isForm ? body : JSON.stringify(body) });
    const data = await res.json().catch(() => null);
    return data || { error: `HTTP ${res.status}` };
  } catch (err) {
    return { error: err.message || "Connection problem" };
  }
}

const devHost = () => {
  const h = window.location.hostname;
  return h.includes("pages.dev") || h === "localhost" || h === "127.0.0.1";
};
const onPath = (p) => window.location.pathname === p || window.location.pathname.startsWith(`${p}/`);

/** supplier.eneezam.com, or /supplier on a dev build */
export const isSupplierSite = () => window.location.hostname.startsWith("supplier.") || (devHost() && onPath("/supplier"));
/** resellers.eneezam.com, or /resellers on a dev build */
export const isResellerSite = () => window.location.hostname.startsWith("resellers.") || (devHost() && onPath("/resellers"));

export const rs = (n) => `Rs. ${(Number(n) || 0).toLocaleString("en-PK", { maximumFractionDigits: 2 })}`;
export const ORDER_STEPS = { placed: "Naya", confirmed: "Confirm", booked: "Book (ready to ship)", dispatched: "Raste mein", delivered: "Delivered", returned: "Return", cancelled: "Cancel" };
export const STEP_COLOR = { placed: "var(--ne-warning)", confirmed: "var(--ne-accent)", booked: "var(--ne-accent)", dispatched: "var(--ne-accent)", delivered: "var(--ne-success)", returned: "var(--ne-danger)", cancelled: "var(--ne-danger)" };
/** the taxes of an order in one figure (old orders had sales tax, income tax and VAT apart) */
export const orderTax = (o) => Number(o.ecommerce_tax) || (Number(o.sales_tax) || 0) + (Number(o.income_tax) || 0) + (Number(o.vat) || 0);
export const PAY_STATUS = { unpaid: "Payment baaqi", proof_uploaded: "Screenshot mili", paid: "Paid", refunded: "Refund" };

/** the per-unit price for a quantity (the highest tier it reaches); null below the MOQ (same as the worker) */
export function priceFor(tiers, qty) {
  const q = Math.round(Number(qty));
  if (!Array.isArray(tiers) || !tiers.length || !(q >= tiers[0].min_qty)) return null;
  let p = tiers[0].price;
  for (const t of tiers) if (q >= t.min_qty) p = t.price;
  return p;
}

// Pakistan provinces / cities / areas / sub areas (the worker's geo data, the same list the storefront checkout uses)
let geoCities = null;
/** [{ city, province }] of every city, loaded once */
export async function loadCities() {
  if (geoCities) return geoCities;
  try {
    const d = await (await fetch(`${CF}/get-geo-data`)).json();
    geoCities = (d.provinces || []).flatMap((p) => (p.cities || []).map((c) => ({ city: c.name, province: p.name })));
  } catch { geoCities = []; }
  return geoCities;
}
const areaCache = {};
/** { areas: [], subareas: { area: [] } } of a city ({} when unknown) */
export async function loadAreas(province, city) {
  const k = `${province}|${city}`;
  if (!areaCache[k]) {
    areaCache[k] = fetch(`${CF}/get-geo-areas?province=${encodeURIComponent(province || "")}&city=${encodeURIComponent(city)}&with=subareas&v=ur1`)
      .then((r) => r.json()).then((d) => ({ areas: d.areas || [], subareas: d.subareas || {} })).catch(() => ({ areas: [], subareas: {} }));
  }
  return areaCache[k];
}
