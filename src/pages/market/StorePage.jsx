// A supplier's store (Daraz-style shop page): banner, logo, name, verified badge, stats; tabs "Store" (categories +
// newest) and "Sab products" (search in store, category, sort). Only this supplier's products.
import { useEffect, useState } from "react";
import Icon from "../../components/Icon";
import { mkApi } from "../../lib/marketApi";
import { go, ProductCard, SkeletonGrid, StoreLogo, VerifiedIcon, CAT_EMOJI, SORTS, since, useCatalog } from "./marketUi";

/** "search in this store"; keyed by the searched words so a cleared search empties it */
function StoreSearch({ q, onSearch, className }) {
  const [text, setText] = useState(q);
  return <form className={className} onSubmit={(e) => { e.preventDefault(); onSearch(text.trim()); }}><input className="mk-input" placeholder="Is store mein dhoondein" value={text} onChange={(e) => setText(e.target.value)} /></form>;
}

export default function StorePage({ id, tab = "", q = "", c = "", sort = "" }) {
  const [store, setStore] = useState(null);
  const [err, setErr] = useState("");
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    let on = true;
    mkApi("store", { id }).then((r) => { if (on) (r.error ? setErr(r.error) : setStore(r.store)); });
    return () => { on = false; };
  }, [id]);
  const all = tab === "products" || !!q || !!c;
  const list = useCatalog(all ? { supplier_id: id, q, category: c, sort: sort || "updated" } : { supplier_id: id, sort: "new" });
  const set = (patch) => go({ m: "store", id, tab: "products", q, c, sort, ...patch }, { replace: true });

  if (err) return <div className="mk-section mk-empty">{err}<div style={{ marginTop: 12 }}><button className="mk-btn" onClick={() => go({ m: "home" })}>Market par wapas</button></div></div>;
  const share = async () => {
    try { await navigator.clipboard.writeText(window.location.href); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* no clipboard */ }
  };

  return (
    <div>
      <div className="mk-shop-head">
        <div className="mk-shop-banner" style={store?.banner ? { backgroundImage: `url("${store.banner}")` } : undefined} />
        <div className="mk-shop-id">
          {store ? <StoreLogo store={store} /> : <div className="mk-logo-circle mk-skel" />}
          <div style={{ display: "grid", gap: 4, minWidth: 0, flex: "1 1 220px" }}>
            <h1>{store ? store.name : "..."}</h1>
            {store?.tagline && <div className="mk-muted" style={{ fontSize: 13 }}>{store.tagline}</div>}
            <div className="mk-shop-stats">
              <span className="mk-verified"><VerifiedIcon /> Verified supplier</span>
              {store && <span><b>{store.products}</b> products</span>}
              {store?.city && <span><Icon name="pin" size={11} /> {store.city}</span>}
              {store?.since && <span>eNeezam par {since(store.since)} se</span>}
            </div>
          </div>
          <button className="mk-btn" onClick={share}><Icon name="link" size={13} /> {copied ? "Link copy ho gaya" : "Store ka link"}</button>
        </div>
        <div className="mk-shop-tabs">
          <button className={!all ? "on" : ""} onClick={() => go({ m: "store", id }, { replace: true })}>Store</button>
          <button className={all ? "on" : ""} onClick={() => set({})}>Sab products</button>
          <StoreSearch key={`d:${q}`} q={q} className="mk-shop-search" onSearch={(v) => set({ q: v })} />
        </div>
      </div>

      {!all && (
        <>
          {store?.categories?.length > 0 && (
            <div className="mk-section">
              <div className="mk-section-h"><h2>Categories</h2></div>
              <div className="mk-cat-tiles">
                {store.categories.map((k) => (
                  <button key={k.name} className="mk-cat-tile" onClick={() => set({ c: k.name })}>
                    <i>{CAT_EMOJI[k.name] || "📦"}</i><div><b style={{ fontSize: 13 }}>{k.name}</b><div className="mk-small mk-muted">{k.n} products</div></div>
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className="mk-section">
            <div className="mk-section-h"><h2>Naye products</h2><button className="mk-link" onClick={() => set({})}>Sab dekhein ›</button></div>
            {!list.items ? <SkeletonGrid n={10} /> : list.items.length ? <div className="mk-grid">{list.items.slice(0, 20).map((p) => <ProductCard key={p.id} p={p} />)}</div> : <div className="mk-empty">Is store mein abhi products nahi.</div>}
          </div>
        </>
      )}

      {all && (
        <div className="mk-section">
          <div className="mk-mobile-only" style={{ marginBottom: 10 }}><StoreSearch key={`m:${q}`} q={q} onSearch={(v) => set({ q: v })} /></div>
          <div className="mk-toolbar" style={{ marginBottom: 10 }}>
            <div className="mk-chips" style={{ flex: 1, minWidth: 0 }}>
              <button className={`mk-chip${!c ? " on" : ""}`} onClick={() => set({ c: "" })}>Sab</button>
              {(store?.categories || []).map((k) => <button key={k.name} className={`mk-chip${c === k.name ? " on" : ""}`} onClick={() => set({ c: k.name })}>{k.name} ({k.n})</button>)}
            </div>
            <select className="mk-select" value={sort || "updated"} onChange={(e) => set({ sort: e.target.value })} aria-label="Tarteeb">
              {SORTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </div>
          {q && <div className="mk-small mk-muted" style={{ marginBottom: 8 }}>"{q}" ke results <button className="mk-link" onClick={() => set({ q: "" })}>saaf karein</button></div>}
          {!list.items ? <SkeletonGrid n={10} /> : list.items.length ? <div className="mk-grid">{list.items.map((p) => <ProductCard key={p.id} p={p} />)}</div> : <div className="mk-empty">Kuch nahi mila.</div>}
          {list.more && <div style={{ textAlign: "center", marginTop: 14 }}><button className="mk-btn" disabled={list.loading} onClick={list.loadMore}>{list.loading ? "..." : "Aur products"}</button></div>}
        </div>
      )}
    </div>
  );
}
