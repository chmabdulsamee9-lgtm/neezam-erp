// Small shared pieces of the wholesale market: the in-page route (?m=...), product card, store logo, icons.
/* eslint-disable react-refresh/only-export-components */
import { useCallback, useEffect, useRef, useState } from "react";
import { mkApi, rs } from "../../lib/marketApi";

/** where the market is: ?m=home|search|product|store|cart|orders plus id / q / c / sort (back and forward work) */
/** true while SignInBox is signing someone in, so the page does not judge the half-made login (see ResellerMarket) */
export const gate = { busy: false };

export const ROUTE_KEYS = ["m", "id", "q", "c", "sort", "tab"];
export function readRoute() {
  const u = new URLSearchParams(window.location.search);
  return Object.fromEntries(ROUTE_KEYS.map((k) => [k, u.get(k) || (k === "m" ? "home" : "")]));
}
export function go(route, { replace = false } = {}) {
  const u = new URL(window.location.href);
  for (const k of ROUTE_KEYS) u.searchParams.delete(k);
  for (const [k, v] of Object.entries(route)) if (v && !(k === "m" && v === "home")) u.searchParams.set(k, v);
  window.history[replace ? "replaceState" : "pushState"]({}, "", u);
  window.dispatchEvent(new Event("mk-route"));
}
export const hrefOf = (route) => `?${new URLSearchParams(Object.entries(route).filter(([k, v]) => v && !(k === "m" && v === "home")))}`;
/** a link that moves inside the market without reloading (a new tab still works with ctrl / middle click) */
export function MkLink({ to, className, children, style, ...rest }) {
  return (
    <a href={hrefOf(to)} className={className} style={style} {...rest}
      onClick={(e) => { if (e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return; e.preventDefault(); go(to); }}>
      {children}
    </a>
  );
}

export const CAT_EMOJI = {
  "Fashion & Clothing": "👗", "Beauty & Cosmetics": "💄", "Health & Wellness": "💊", "Electronics & Gadgets": "🎧", "Home Decor & Furniture": "🛋️",
  "Kitchen & Home": "🍳", "Jewellery & Accessories": "💍", "Shoes & Bags": "👜", "Kids & Toys": "🧸", "Grocery & Food": "🛒",
  "Books & Stationery": "📚", "Sports & Fitness": "⚽", Other: "📦",
};
export const SORTS = [["updated", "Recommended"], ["new", "Naye pehle"], ["price_asc", "Rate: kam se zyada"], ["price_desc", "Rate: zyada se kam"]];

/** the lowest unit rate (the biggest quantity's) */
export const lowest = (p) => p.min_price ?? p.tiers?.[p.tiers.length - 1]?.price;
export const tierText = (tiers, i, unit) => `${tiers[i].min_qty}${tiers[i + 1] ? `–${tiers[i + 1].min_qty - 1}` : "+"} ${unit}`;
export const since = (d) => (d ? new Date(d).toLocaleDateString("en-GB", { month: "short", year: "numeric" }) : "");

export function CartIcon({ size = 22 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="9" cy="20" r="1.4" /><circle cx="18" cy="20" r="1.4" /><path d="M2.5 3.5h2.6l2.4 11.2a1.6 1.6 0 0 0 1.6 1.3h8.6a1.6 1.6 0 0 0 1.6-1.2l1.6-7.3H6.1" />
    </svg>
  );
}
export function VerifiedIcon({ size = 12 }) {
  return <svg width={size} height={size} viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path d="M10 1.5l2.2 1.6 2.7-.2.9 2.6 2.3 1.4-.6 2.6 1.2 2.4-2 1.8-.2 2.7-2.6.6-1.6 2.2-2.4-1.2-2.4 1.2-1.6-2.2-2.6-.6-.2-2.7-2-1.8 1.2-2.4-.6-2.6 2.3-1.4.9-2.6 2.7.2z" /><path d="M6.5 10.2l2.3 2.3 4.7-4.8" stroke="#fff" strokeWidth="1.8" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}

export function StoreLogo({ store, className = "mk-logo-circle" }) {
  const [bad, setBad] = useState(false);
  const letter = String(store?.name || "S").replace(/^Supplier\s+/i, "").trim().charAt(0).toUpperCase() || "S";
  return <div className={className}>{store?.logo && !bad ? <img src={store.logo} alt="" onError={() => setBad(true)} /> : letter}</div>;
}

export function ProductCard({ p }) {
  const many = p.tiers?.length > 1;
  return (
    <MkLink to={{ m: "product", id: p.id }} className="mk-card">
      <div className="mk-card-img">
        {p.images?.[0] ? <img src={p.images[0]} alt={p.title} loading="lazy" /> : null}
        {many && <span className="mk-badge">Bulk rate</span>}
      </div>
      <div className="mk-card-body">
        <div className="mk-card-title">{p.title}</div>
        <div className="mk-price">{rs(lowest(p))}<small> /{p.unit}</small></div>
        {many && <div className="mk-card-meta">{rs(p.tiers[0].price)} se {p.tiers[p.tiers.length - 1].min_qty}+ par {rs(lowest(p))}</div>}
        <div className="mk-card-meta">MOQ {p.moq} · {p.store?.name || `Supplier ${p.supplier_ref}`}{p.supplier_city ? ` · ${p.supplier_city}` : ""}</div>
      </div>
    </MkLink>
  );
}
export const SkeletonGrid = ({ n = 10, className = "mk-grid" }) => (
  <div className={className}>{Array.from({ length: n }, (_, i) => <div key={i} className="mk-skel" style={{ aspectRatio: "0.72" }} />)}</div>
);

/** pages of /mk/catalog for a filter: { items, more, loading, loadMore } (a newer filter wins over a late answer) */
export function useCatalog(filter) {
  const key = JSON.stringify(filter);
  const [st, setSt] = useState({ key: null, items: null, more: false, page: 0, loading: true });
  const live = useRef(key);
  useEffect(() => {
    live.current = key;
    let on = true;
    mkApi("catalog", { ...JSON.parse(key), page: 0 }).then((r) => {
      if (on && live.current === key) setSt({ key, items: r.products || [], more: !!r.more, page: 0, loading: false });
    });
    return () => { on = false; };
  }, [key]);
  const loadMore = useCallback(async () => {
    const next = st.page + 1;
    setSt((s) => ({ ...s, loading: true }));
    const r = await mkApi("catalog", { ...JSON.parse(key), page: next });
    if (live.current !== key) return;
    setSt((s) => ({ ...s, items: [...(s.items || []), ...(r.products || [])], more: !!r.more, page: next, loading: false }));
  }, [key, st.page]);
  const fresh = st.key === key;
  return { items: fresh ? st.items : null, more: fresh && st.more, loading: !fresh || st.loading, loadMore };
}
