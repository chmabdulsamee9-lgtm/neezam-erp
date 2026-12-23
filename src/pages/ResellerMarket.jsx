// Wholesale market for resellers: resellers.eneezam.com (or /resellers on dev) and the ERP sidebar > Wholesale.
// Daraz-style shop: header with search and cart, home (banner, categories, top stores, products), search / category
// listing, product page, each supplier's own store, cart + checkout, my orders. The page is chosen by ?m=... so the
// browser's back button and shared links work. Data: worker market.js. Pieces: ./market/*.
import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "../supabase";
import Icon from "../components/Icon";
import { Monogram } from "../components/Logo";
import { mkApi } from "../lib/marketApi";
import { SignInBox, BankBox, Cart, MyOrders } from "./market/MarketCheckout";
import ProductPage from "./market/ProductPage";
import StorePage from "./market/StorePage";
import { gate, readRoute, go, MkLink, ProductCard, SkeletonGrid, StoreLogo, VerifiedIcon, CartIcon, CAT_EMOJI, SORTS, useCatalog } from "./market/marketUi";
import "./market/market.css";

const CART_KEY = "ne_mk_cart";
const loadCart = () => { try { return JSON.parse(localStorage.getItem(CART_KEY) || "[]"); } catch { return []; } };
const saveCart = (c) => { try { localStorage.setItem(CART_KEY, JSON.stringify(c)); } catch { /* private mode */ } };

/** the header search box; keyed by the searched words, so it shows them after a search or a back */
function SearchBox({ route }) {
  const [text, setText] = useState(route.m === "search" ? route.q : "");
  const submit = (e) => { e.preventDefault(); go({ m: "search", q: text.trim(), c: route.m === "search" ? route.c : "" }); };
  return (
    <form className="mk-search" onSubmit={submit} role="search">
      <input type="search" placeholder="Wholesale products dhoondein" value={text} onChange={(e) => setText(e.target.value)} aria-label="Products dhoondein" />
      <button type="submit" aria-label="Dhoondein"><Icon name="search" size={18} /></button>
    </form>
  );
}

function Header({ route, count, session, embedded, onSignOut }) {
  return (
    <header className="mk-head">
      <div className="mk-head-in">
        <button className="mk-logo" onClick={() => go({ m: "home" })} aria-label="Wholesale market home">
          {!embedded && <span className="mk-logo-mark"><Monogram size={22} /></span>}<b>{embedded ? "Wholesale Market" : "eNeezam"}</b>{!embedded && <span>Wholesale</span>}
        </button>
        <SearchBox key={route.m === "search" ? `s:${route.q}` : "other"} route={route} />
        <div className="mk-actions">
          <button className="mk-hbtn" onClick={() => go({ m: "orders" })}><Icon name={session ? "truck" : "team"} size={18} /><span className="mk-hlabel">{session ? "Mere orders" : "Login"}</span></button>
          <button className="mk-hbtn" onClick={() => go({ m: "cart" })} aria-label={`Cart, ${count} items`}><CartIcon /><span className="mk-hlabel">Cart</span>{count > 0 && <span className="mk-count">{count}</span>}</button>
          {!embedded && session && <button className="mk-hbtn" onClick={onSignOut} title="Logout" aria-label="Logout"><Icon name="logout" size={17} /></button>}
        </div>
      </div>
    </header>
  );
}

function StoreCard({ s }) {
  return (
    <MkLink to={{ m: "store", id: s.id }} className="mk-store-card">
      <div className="mk-sc-top" style={s.banner ? { backgroundImage: `url("${s.banner}")` } : undefined} />
      <div className="mk-sc-body">
        <StoreLogo store={s} />
        <b style={{ fontSize: 14 }}>{s.name}</b>
        <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
          <span className="mk-verified"><VerifiedIcon /> Verified</span>
          <span className="mk-small mk-muted">{s.products} products{s.city ? ` · ${s.city}` : ""}</span>
        </div>
        <span style={{ color: "var(--mk-price)", fontWeight: 700, fontSize: 12.5 }}>Store dekhein ›</span>
      </div>
    </MkLink>
  );
}

function Home({ categories }) {
  const [stores, setStores] = useState(null);
  useEffect(() => { mkApi("stores").then((r) => setStores(r.stores || [])); }, []);
  const fresh = useCatalog({ sort: "new" });
  const forYou = useCatalog({ sort: "updated" });
  return (
    <>
      <div className="mk-hero">
        <div className="mk-hero-main">
          <h1>Apni online dukaan ke liye wholesale maal, seedha verified suppliers se</h1>
          <p>Quantity barhayein, rate kam. Poore Pakistan mein delivery, payment eNeezam ke paas mehfooz.</p>
          <div className="mk-hero-pills"><span>✓ Verified suppliers</span><span>📦 Bulk rates</span><span>🚚 Har shehar delivery</span><span>💵 COD / Bank transfer</span></div>
        </div>
        <div className="mk-hero-side">
          <div className="mk-hero-card"><b>Kaise kaam karta hai?</b><span className="mk-small mk-muted">1. Product aur quantity chunein · 2. Address dein (har address alag parcel) · 3. Bank transfer ya COD. eNeezam supplier se maal bhejwata hai.</span></div>
          <div className="mk-hero-card"><b>Supplier hain?</b><span className="mk-small mk-muted">Apna store banayein aur poore Pakistan ke resellers ko bechein.</span><a className="mk-btn" href="https://supplier.eneezam.com" target="_blank" rel="noopener noreferrer">Supplier banein</a></div>
        </div>
      </div>

      <div className="mk-section">
        <div className="mk-section-h"><h2>Categories</h2><button className="mk-link" onClick={() => go({ m: "search" })}>Sab products ›</button></div>
        <div className="mk-cats">
          {categories.map((c) => <button key={c} className="mk-cat" onClick={() => go({ m: "search", c })}><i>{CAT_EMOJI[c] || "📦"}</i>{c.replace(" & ", " & ")}</button>)}
        </div>
      </div>

      <div className="mk-section">
        <div className="mk-section-h"><h2>Top suppliers</h2></div>
        {!stores ? <div className="mk-stores">{[0, 1, 2, 3].map((i) => <div key={i} className="mk-skel" style={{ height: 150 }} />)}</div>
          : stores.length ? <div className="mk-stores">{stores.map((s) => <StoreCard key={s.id} s={s} />)}</div>
            : <p className="mk-muted" style={{ margin: 0 }}>Suppliers jald aa rahe hain.</p>}
      </div>

      <div className="mk-section">
        <div className="mk-section-h"><h2>Naye products</h2><button className="mk-link" onClick={() => go({ m: "search", sort: "new" })}>Sab dekhein ›</button></div>
        {!fresh.items ? <SkeletonGrid n={5} className="mk-row" /> : <div className="mk-row">{fresh.items.slice(0, 12).map((p) => <ProductCard key={p.id} p={p} />)}</div>}
      </div>

      <div className="mk-section">
        <div className="mk-section-h"><h2>Aap ke liye</h2></div>
        {!forYou.items ? <SkeletonGrid /> : forYou.items.length ? <div className="mk-grid">{forYou.items.map((p) => <ProductCard key={p.id} p={p} />)}</div> : <div className="mk-empty">Abhi koi product nahi. Suppliers jald products lagayenge.</div>}
        {forYou.more && <div style={{ textAlign: "center", marginTop: 14 }}><button className="mk-btn" disabled={forYou.loading} onClick={forYou.loadMore}>{forYou.loading ? "..." : "Aur products"}</button></div>}
      </div>
    </>
  );
}

function Search({ route, categories }) {
  const { q, c, sort } = route;
  const list = useCatalog({ q, category: c, sort: sort || "updated" });
  const set = (patch) => go({ m: "search", q, c, sort, ...patch }, { replace: true });
  return (
    <div className="mk-list mk-with-side">
      <aside className="mk-side" aria-label="Categories">
        <b style={{ padding: "4px 8px 8px" }}>Categories</b>
        <button className={!c ? "on" : ""} onClick={() => set({ c: "" })}>Sab categories</button>
        {categories.map((x) => <button key={x} className={c === x ? "on" : ""} onClick={() => set({ c: x })}>{CAT_EMOJI[x]} {x}</button>)}
      </aside>
      <div className="mk-section" style={{ marginTop: 0, minWidth: 0 }}>
        <div className="mk-toolbar" style={{ marginBottom: 10 }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 17 }}>{q ? `"${q}"` : c || "Sab products"}</h2>
            <span className="mk-small mk-muted">{list.items ? `${list.items.length}${list.more ? "+" : ""} products` : "..."}{q && c ? ` · ${c}` : ""}</span>
          </div>
          <select className="mk-select" value={sort || "updated"} onChange={(e) => set({ sort: e.target.value })} aria-label="Tarteeb">
            {SORTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </div>
        <div className="mk-chips mk-mobile-only" style={{ marginBottom: 10 }}>
          <button className={`mk-chip${!c ? " on" : ""}`} onClick={() => set({ c: "" })}>Sab</button>
          {categories.map((x) => <button key={x} className={`mk-chip${c === x ? " on" : ""}`} onClick={() => set({ c: x })}>{CAT_EMOJI[x]} {x}</button>)}
        </div>
        {!list.items ? <SkeletonGrid n={8} /> : list.items.length ? <div className="mk-grid">{list.items.map((p) => <ProductCard key={p.id} p={p} />)}</div>
          : <div className="mk-empty">Kuch nahi mila.{(q || c) && <div style={{ marginTop: 10 }}><button className="mk-btn" onClick={() => go({ m: "search" })}>Sab products dekhein</button></div>}</div>}
        {list.more && <div style={{ textAlign: "center", marginTop: 14 }}><button className="mk-btn" disabled={list.loading} onClick={list.loadMore}>{list.loading ? "..." : "Aur products"}</button></div>}
      </div>
    </div>
  );
}

export default function ResellerMarket({ embedded = false, storeId = null }) {
  const [session, setSession] = useState(undefined);
  const [categories, setCategories] = useState([]);
  const [route, setRoute] = useState(readRoute);
  const [cart, setCartState] = useState(loadCart);
  const [placed, setPlaced] = useState(null);
  const [toast, setToast] = useState("");
  const box = useRef(null);
  const setCart = (c) => { setCartState(c); saveCart(c); };

  useEffect(() => {
    const on = () => { setRoute(readRoute()); const el = box.current; if (el && !embedded) el.scrollTo(0, 0); else window.scrollTo(0, 0); };
    window.addEventListener("mk-route", on);
    window.addEventListener("popstate", on);
    return () => { window.removeEventListener("mk-route", on); window.removeEventListener("popstate", on); };
  }, [embedded]);

  useEffect(() => {
    // on resellers.eneezam.com a login counts only for a reseller account; inside the ERP the eNeezam login is enough
    let live = true;
    const apply = async (s) => {
      if (embedded || !s) { if (live) setSession(s); return; }
      if (gate.busy) return; // SignInBox checks it and calls onDone
      const r = await mkApi("reseller/me");
      if (!live || gate.busy) return;
      if (r.reseller) setSession(s);
      else if (r.not_reseller) { await supabase.auth.signOut({ scope: 'local' }); setSession(null); }
      else setSession(s); // a network hiccup: keep the login, the order routes check again
    };
    supabase.auth.getSession().then(({ data }) => apply(data.session));
    // supabase must not be awaited inside its own auth callback, so the check runs just after
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => { setTimeout(() => apply(s), 0); });
    mkApi("meta").then((m) => !m.error && setCategories(m.categories || []));
    return () => { live = false; sub.subscription.unsubscribe(); };
  }, [embedded]);

  useEffect(() => { if (!toast) return undefined; const t = setTimeout(() => setToast(""), 3500); return () => clearTimeout(t); }, [toast]);

  const put = useCallback((p, qty) => {
    const rest = cart.filter((c) => c.product_id !== p.id);
    setCart([...rest, { product_id: p.id, title: p.title, image: p.images?.[0] || null, unit: p.unit, moq: p.moq, tiers: p.tiers, qty }]);
  }, [cart]);
  const onAdd = (p, qty) => { put(p, qty); setToast(`${qty} ${p.unit} cart mein daal diye`); };
  const onBuy = (p, qty) => { put(p, qty); go({ m: "cart" }); };

  const m = route.m;
  const page = (() => {
    if (m === "product" && route.id) return <ProductPage key={route.id} id={route.id} onAdd={onAdd} onBuy={onBuy} />;
    if (m === "store" && route.id) return <StorePage key={route.id} id={route.id} tab={route.tab} q={route.q} c={route.c} sort={route.sort} />;
    if (m === "search") return <Search route={route} categories={categories} />;
    if (m === "cart") return (
      <div style={{ marginTop: 12 }}>
        <h2 style={{ margin: "0 0 10px", fontSize: 18 }}>Cart</h2>
        <Cart cart={cart} setCart={setCart} session={session} storeId={storeId} onSignedIn={setSession} onPlaced={(r) => { setPlaced(r); go({ m: "orders" }); }} />
      </div>
    );
    if (m === "orders") return (
      <div style={{ marginTop: 12, display: "grid", gap: 12 }}>
        <h2 style={{ margin: 0, fontSize: 18 }}>{session ? "Mere orders" : "Login / Account"}</h2>
        {placed && (
          <div className="mk-section" style={{ marginTop: 0, borderColor: "var(--ne-success)", display: "grid", gap: 8 }}>
            <b style={{ color: "var(--ne-success)" }}>Order ho gaya: {placed.orders.map((o) => `#${o.order_no}`).join(", ")}</b>
            {placed.bank && <><BankBox bank={placed.bank} /><span className="mk-small mk-muted">Transfer ke baad neeche order mein screenshot lagayein.</span></>}
            <div><button className="mk-btn" onClick={() => setPlaced(null)}>Theek hai</button></div>
          </div>
        )}
        {session ? <MyOrders placed={placed} /> : <div className="mk-section" style={{ marginTop: 0, maxWidth: 460 }}><SignInBox onDone={setSession} note="Apne orders dekhne ke liye login karein, ya naya account banayein." /></div>}
      </div>
    );
    return <Home categories={categories} />;
  })();

  const count = cart.length;
  const bottom = !embedded && m !== "product";
  const content = (
    <div className={`mk${embedded ? " mk-embedded" : ""}`}>
      <Header route={route} count={count} session={session} embedded={embedded} onSignOut={() => supabase.auth.signOut({ scope: 'local' })} />
      <div className={`mk-wrap${bottom ? " mk-has-bottom" : ""}`}>{page}</div>
      {bottom && (
        <nav className="mk-bottom" aria-label="Market">
          <button className={m === "home" ? "on" : ""} onClick={() => go({ m: "home" })}><Icon name="home" size={20} />Home</button>
          <button className={m === "search" ? "on" : ""} onClick={() => go({ m: "search" })}><Icon name="menu" size={20} />Categories</button>
          <button className={m === "cart" ? "on" : ""} onClick={() => go({ m: "cart" })}><CartIcon size={20} />Cart{count > 0 && <span className="mk-count">{count}</span>}</button>
          <button className={m === "orders" ? "on" : ""} onClick={() => go({ m: "orders" })}><Icon name={session ? "truck" : "team"} size={20} />{session ? "Orders" : "Account"}</button>
        </nav>
      )}
      {toast && <div className="mk-toast" role="status">{toast}<button onClick={() => { setToast(""); go({ m: "cart" }); }}>Cart dekhein</button></div>}
    </div>
  );
  if (embedded) return <div style={{ padding: "12px 14px 40px" }}>{content}</div>;
  return <div ref={box} className="ne-app-shell" style={{ height: "100dvh", overflow: "auto" }}>{content}</div>;
}
