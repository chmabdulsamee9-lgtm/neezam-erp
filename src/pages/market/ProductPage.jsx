// One product, Daraz-style: pictures (swipe on phones), rate per quantity, quantity, Buy now / Add to cart,
// delivery + payment + "Sold by" store card, details, more from the same store. Phones get a fixed buy bar.
import { useEffect, useRef, useState } from "react";
import Icon from "../../components/Icon";
import { mkApi, rs, priceFor } from "../../lib/marketApi";
import { go, MkLink, ProductCard, SkeletonGrid, StoreLogo, VerifiedIcon, CartIcon, CAT_EMOJI, tierText, useCatalog } from "./marketUi";

function Gallery({ images, title }) {
  const [i, setI] = useState(0);
  const strip = useRef(null);
  const list = images?.length ? images : [null];
  const show = (n) => {
    setI(n);
    const el = strip.current;
    if (el) el.scrollTo({ left: el.clientWidth * n, behavior: "smooth" });
  };
  return (
    <div className="mk-gallery">
      <div className="mk-gal-wrap">
        <div className="mk-slides" ref={strip} onScroll={(e) => { const el = e.currentTarget; const n = Math.round(el.scrollLeft / Math.max(1, el.clientWidth)); if (n !== i) setI(n); }}>
          {list.map((u, n) => (u ? <img key={u} src={u} alt={n === 0 ? title : ""} /> : <div key="none" className="mk-noimg" />))}
        </div>
        {list.length > 1 && <span className="mk-counter">{i + 1}/{list.length}</span>}
      </div>
      {list.length > 1 && (
        <div className="mk-thumbs">{list.map((u, n) => u && <img key={u} src={u} alt="" className={n === i ? "on" : ""} onClick={() => show(n)} onMouseEnter={() => show(n)} />)}</div>
      )}
    </div>
  );
}

export default function ProductPage({ id, onAdd, onBuy }) {
  const [p, setP] = useState(null);
  const [err, setErr] = useState("");
  const [qty, setQty] = useState(1);
  useEffect(() => {
    let on = true;
    mkApi("product", { id }).then((r) => {
      if (!on) return;
      if (r.error) setErr(r.error);
      else { setP(r.product); setQty(r.product.moq || 1); }
    });
    return () => { on = false; };
  }, [id]);
  const more = useCatalog({ supplier_id: p?.supplier_id || "none", not_id: id, sort: "updated" });

  if (err) return <div className="mk-section mk-empty">{err}<div style={{ marginTop: 12 }}><button className="mk-btn" onClick={() => go({ m: "home" })}>Market par wapas</button></div></div>;
  if (!p) return <div className="mk-pdp"><div className="mk-skel" style={{ aspectRatio: "1" }} /><div className="mk-skel" style={{ minHeight: 320 }} /></div>;

  const unit = priceFor(p.tiers, qty);
  const overStock = p.stock != null && qty > p.stock;
  const can = !!unit && !overStock;
  const store = p.store || { id: p.supplier_id, name: `Supplier ${p.supplier_ref}`, city: p.supplier_city };
  const activeTier = p.tiers.findIndex((t, i) => qty >= t.min_qty && (!p.tiers[i + 1] || qty < p.tiers[i + 1].min_qty));
  const add = () => can && onAdd(p, qty);
  const buy = () => can && onBuy(p, qty);
  const goStore = () => go({ m: "store", id: store.id });

  return (
    <div className="mk-pdp-page">
      <div className="mk-crumbs">
        <button onClick={() => go({ m: "home" })}>Home</button><span>›</span>
        <button onClick={() => go({ m: "search", c: p.category })}>{p.category}</button><span>›</span>
        <button onClick={goStore}>{store.name}</button>
      </div>
      <div className="mk-pdp">
        <Gallery images={p.images} title={p.title} />

        <div className="mk-info">
          <h1>{p.title}</h1>
          <div className="mk-small mk-muted">
            Store: <MkLink to={{ m: "store", id: store.id }} style={{ color: "var(--mk-price)", fontWeight: 700 }}>{store.name}</MkLink>
            {store.city ? ` · ${store.city}` : ""} · {CAT_EMOJI[p.category] || ""} {p.category}
          </div>
          <div style={{ borderTop: "1px solid var(--ne-border)", paddingTop: 10 }}>
            <div className="mk-bigprice">{rs(unit || p.tiers[0].price)} <small className="mk-muted" style={{ fontSize: 13, fontWeight: 500 }}>/ {p.unit}</small></div>
            {p.tiers.length > 1 && <div className="mk-small mk-muted">Zyada quantity, kam rate: {p.tiers[p.tiers.length - 1].min_qty}+ {p.unit} par sirf {rs(p.tiers[p.tiers.length - 1].price)}</div>}
          </div>
          <div style={{ display: "grid", gap: 6 }}>
            <span className="mk-small mk-muted">Quantity ke hisaab se rate</span>
            <div className="mk-tiers">
              {p.tiers.map((t, i) => (
                <button type="button" key={i} className={`mk-tier${i === activeTier ? " on" : ""}`} onClick={() => setQty(t.min_qty)}>
                  <b>{rs(t.price)}</b><span>{tierText(p.tiers, i, p.unit)}</span>
                </button>
              ))}
            </div>
          </div>
          <div className="mk-kv">
            <span>Quantity</span>
            <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
              <div className="mk-qty">
                <button type="button" aria-label="Kam" onClick={() => setQty(Math.max(p.moq, qty - 1))}>−</button>
                <input type="number" inputMode="numeric" min={p.moq} value={qty} onChange={(e) => setQty(Math.max(0, Math.round(Number(e.target.value) || 0)))} aria-label="Quantity" />
                <button type="button" aria-label="Zyada" onClick={() => setQty(qty + 1)}>+</button>
              </div>
              <span className="mk-small mk-muted">{p.unit} · MOQ {p.moq}{p.stock != null ? ` · Stock ${p.stock}` : ""}</span>
            </div>
            <span>Total</span>
            <b style={{ fontSize: 16 }}>{unit ? <>{rs(unit * qty)} <span className="mk-small mk-muted" style={{ fontWeight: 500 }}>({qty} × {rs(unit)})</span></> : <span style={{ color: "var(--ne-danger)", fontSize: 13 }}>Kam az kam {p.moq} {p.unit}</span>}</b>
          </div>
          {overStock && <div role="alert" style={{ color: "var(--ne-danger)", fontSize: 13 }}>Stock mein sirf {p.stock} {p.unit} hain</div>}
          <div className="mk-buybar-desk">
            <button className="mk-btn mk-btn-buy" disabled={!can} onClick={buy}>Abhi khareedein</button>
            <button className="mk-btn mk-btn-cart" disabled={!can} onClick={add}><CartIcon size={18} /> Cart mein daalein</button>
          </div>
        </div>

        <div className="mk-aside">
          <div className="mk-box">
            <h3>Delivery aur payment</h3>
            <div className="mk-line"><span className="mk-ic"><Icon name="truck" size={15} /></span><div><b>Poore Pakistan mein delivery</b><div className="mk-muted mk-small">Courier fee checkout par address ke hisaab se. Har address alag parcel.</div></div></div>
            <div className="mk-line"><span className="mk-ic"><Icon name="cash" size={15} /></span><div><b>Bank transfer ya Cash on delivery</b><div className="mk-muted mk-small">Payment eNeezam ke paas mehfooz rehti hai.</div></div></div>
            <div className="mk-line"><span className="mk-ic"><Icon name="shield" size={15} /></span><div><b>Verified supplier</b><div className="mk-muted mk-small">CNIC aur business eNeezam ne check kiya hai.</div></div></div>
          </div>
          <div className="mk-box">
            <h3>Sold by</h3>
            <div className="mk-seller">
              <StoreLogo store={store} />
              <div style={{ minWidth: 0 }}>
                <MkLink to={{ m: "store", id: store.id }} style={{ fontWeight: 800, fontSize: 15 }}>{store.name}</MkLink>
                <div><span className="mk-verified"><VerifiedIcon /> Verified</span></div>
              </div>
            </div>
            <div className="mk-seller-stats">
              <div><b>{store.city || "PK"}</b><span>City</span></div>
              <div><b>{p.supplier_ref}</b><span>Supplier ID</span></div>
              <div><b>{p.tiers.length}</b><span>Rate levels</span></div>
            </div>
            <button className="mk-btn" onClick={goStore}><Icon name="shop" size={14} /> Store dekhein</button>
          </div>
        </div>
      </div>

      <div className="mk-section">
        <div className="mk-section-h"><h2>Product details</h2></div>
        {p.description ? <p className="mk-desc">{p.description}</p> : <p className="mk-muted">Supplier ne abhi detail nahi likhi.</p>}
        <table className="mk-table" style={{ marginTop: 12 }}>
          <thead><tr><th>Quantity</th><th>Rate per {p.unit}</th><th>Bachat</th></tr></thead>
          <tbody>{p.tiers.map((t, i) => (
            <tr key={i}><td>{tierText(p.tiers, i, p.unit)}</td><td><b>{rs(t.price)}</b></td><td className="mk-muted">{i ? `${Math.round((1 - t.price / p.tiers[0].price) * 100)}% kam` : "-"}</td></tr>
          ))}</tbody>
        </table>
        <div className="mk-kv" style={{ marginTop: 12 }}>
          <span>Category</span><span>{p.category}</span>
          {p.weight_kg ? <><span>Weight</span><span>{p.weight_kg} kg</span></> : null}
          <span>Unit</span><span>{p.unit}</span>
        </div>
      </div>

      <div className="mk-section">
        <div className="mk-section-h"><h2>Isi store se aur</h2><button className="mk-link" onClick={goStore}>Poora store ›</button></div>
        {!more.items ? <SkeletonGrid n={5} className="mk-row" /> : more.items.length ? (
          <div className="mk-row">{more.items.slice(0, 10).map((x) => <ProductCard key={x.id} p={x} />)}</div>
        ) : <p className="mk-muted" style={{ margin: 0 }}>Is store mein abhi yahi product hai.</p>}
      </div>

      <div className="mk-buybar">
        <button className="mk-bb-store" onClick={goStore}><Icon name="shop" size={18} />Store</button>
        <button className="mk-bb-buy" disabled={!can} onClick={buy}>Abhi khareedein</button>
        <button className="mk-bb-cart" disabled={!can} onClick={add}>Cart mein daalein</button>
      </div>
    </div>
  );
}
