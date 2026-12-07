// Wholesale market for eNeezam users (resellers): resellers.eneezam.com (or /resellers on dev) and the ERP sidebar >
// Wholesale. Browse every approved supplier's products with quantity-wise prices, add to cart, order (split per supplier
// by the worker), pay eNeezam by bank transfer with a screenshot or COD, follow the orders. Data: worker market.js.
import { useCallback, useEffect, useState } from "react";
import { supabase } from "../supabase";
import Icon from "../components/Icon";
import { Monogram, Wordmark } from "../components/Logo";
import { mkApi, rs, priceFor, ORDER_STEPS, PAY_STATUS, loadCities, loadAreas } from "../lib/marketApi";

const card = { background: "var(--ne-surface)", border: "1px solid var(--ne-border)", borderRadius: 16, padding: 16 };
const input = { width: "100%", padding: "10px 12px", borderRadius: 9, border: "1px solid var(--ne-border)", background: "var(--ne-bg)", color: "var(--ne-text)", fontSize: 14, boxSizing: "border-box" };
const btn = (primary, danger) => ({ padding: "9px 15px", borderRadius: 10, border: primary ? "none" : `1px solid ${danger ? "var(--ne-danger)" : "var(--ne-border)"}`, background: primary ? "var(--ne-grad)" : "transparent", color: primary ? "#fff" : danger ? "var(--ne-danger)" : "var(--ne-text)", fontSize: 13, fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap" });
const muted = { color: "var(--ne-muted)", fontSize: 13, lineHeight: 1.6, margin: 0 };
const label = { fontSize: 13, display: "grid", gap: 4 };
const CART_KEY = "ne_mk_cart";
const loadCart = () => { try { return JSON.parse(localStorage.getItem(CART_KEY) || "[]"); } catch { return []; } };
const saveCart = (c) => { try { localStorage.setItem(CART_KEY, JSON.stringify(c)); } catch { /* private mode */ } };
const STEP_COLOR = { placed: "var(--ne-warning)", confirmed: "var(--ne-accent)", dispatched: "var(--ne-accent)", delivered: "var(--ne-success)", cancelled: "var(--ne-danger)" };
const tierLabel = (tiers, i, unit) => `${tiers[i].min_qty}${tiers[i + 1] ? `–${tiers[i + 1].min_qty - 1}` : "+"} ${unit}`;

function ProductModal({ p, onClose, onAdd }) {
  const [img, setImg] = useState(0);
  const [qty, setQty] = useState(p.moq);
  const unit = priceFor(p.tiers, qty);
  return (
    <div role="dialog" aria-modal="true" onClick={onClose} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.55)", zIndex: 1000, display: "grid", placeItems: "center", padding: 16 }}>
      <div onClick={(e) => e.stopPropagation()} style={{ ...card, maxWidth: 880, width: "100%", maxHeight: "90dvh", overflow: "auto", display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(280px,1fr))", gap: 18 }}>
        <div style={{ display: "grid", gap: 8, alignContent: "start" }}>
          {p.images?.[img] && <img src={p.images[img]} alt={p.title} style={{ width: "100%", aspectRatio: "1", objectFit: "cover", borderRadius: 12 }} />}
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>{p.images?.map((u, i) => <img key={u} src={u} alt="" onClick={() => setImg(i)} width={56} height={56} style={{ objectFit: "cover", borderRadius: 8, cursor: "pointer", border: i === img ? "2px solid var(--ne-accent)" : "1px solid var(--ne-border)" }} />)}</div>
        </div>
        <div style={{ display: "grid", gap: 12, alignContent: "start" }}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}><h2 style={{ margin: 0, fontSize: 20 }}>{p.title}</h2><button style={btn(false)} onClick={onClose} aria-label="Band karein">✕</button></div>
          <span style={{ ...muted, fontSize: 12 }}>{p.category} · Supplier {p.supplier_ref}{p.supplier_city ? ` · ${p.supplier_city}` : ""}{p.stock != null ? ` · Stock ${p.stock}` : ""}</span>
          <table style={{ borderCollapse: "collapse", width: "100%" }}>
            <thead><tr><th style={{ textAlign: "left", fontSize: 12, color: "var(--ne-muted)", padding: 6 }}>Quantity</th><th style={{ textAlign: "right", fontSize: 12, color: "var(--ne-muted)", padding: 6 }}>Rate per {p.unit}</th></tr></thead>
            <tbody>{p.tiers.map((t, i) => {
              const on = unit === t.price && qty >= t.min_qty && (!p.tiers[i + 1] || qty < p.tiers[i + 1].min_qty);
              return <tr key={i} style={{ background: on ? "var(--ne-accent-soft)" : undefined }}><td style={{ padding: 6, fontSize: 13 }}>{tierLabel(p.tiers, i, p.unit)}</td><td style={{ padding: 6, fontSize: 14, fontWeight: 700, textAlign: "right" }}>{rs(t.price)}</td></tr>;
            })}</tbody>
          </table>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <button style={btn(false)} onClick={() => setQty(Math.max(p.moq, qty - 1))}>−</button>
            <input style={{ ...input, width: 110, textAlign: "center" }} type="number" min={p.moq} value={qty} onChange={(e) => setQty(Math.max(0, Math.round(Number(e.target.value) || 0)))} />
            <button style={btn(false)} onClick={() => setQty(qty + 1)}>+</button>
            <span style={{ fontSize: 13 }}>{p.unit} · MOQ {p.moq}</span>
          </div>
          <div style={{ fontSize: 15 }}>{unit ? <>{qty} × {rs(unit)} = <b style={{ fontSize: 18 }}>{rs(unit * qty)}</b></> : <span style={{ color: "var(--ne-danger)" }}>Kam az kam {p.moq} {p.unit}</span>}</div>
          <button style={btn(true)} disabled={!unit || (p.stock != null && qty > p.stock)} onClick={() => onAdd(p, qty)}><Icon name="plus" size={13} /> Cart mein daalein</button>
          {p.description && <p style={{ ...muted, whiteSpace: "pre-wrap" }}>{p.description}</p>}
        </div>
      </div>
    </div>
  );
}

/** true while SignInBox is signing someone in, so the page does not judge the half-made login (see ResellerMarket) */
const gate = { busy: false };

/** resellers.eneezam.com lets in only accounts that signed up as resellers. An email that already has an eNeezam or
 *  supplier account must still sign up here (with that account's password); it is then the same login, linked. */
function SignInBox({ onDone, note }) {
  const [mode, setMode] = useState("signup");
  const [f, setF] = useState({ name: "", phone: "", email: "", password: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const signIn = async (email, password) => {
    const { data, error: err } = await supabase.auth.signInWithPassword({ email, password });
    return err ? null : data.session;
  };
  const fail = async (msg, nextMode) => {
    await supabase.auth.signOut();
    setError(msg);
    if (nextMode) setMode(nextMode);
  };
  const run = async () => {
    const email = f.email.trim().toLowerCase();
    if (mode === "login") {
      const s = await signIn(email, f.password);
      if (!s) { setError("Email ya password galat hai"); return; }
      const me = await mkApi("reseller/me");
      if (me.reseller) onDone?.(s);
      else await fail(me.not_reseller ? "Account nahi mila. Reseller banne ke liye pehle 'Naya account' banayein." : me.error || "Dobara koshish karein", me.not_reseller ? "signup" : null);
      return;
    }
    const r = await mkApi("reseller/signup", { name: f.name, phone: f.phone, email, password: f.password });
    if (!r.ok && !r.existing) { setError(r.error || "Account nahi bana"); return; }
    const s = await signIn(email, f.password);
    if (!s) { setError(r.existing ? "Is email ka account pehle se hai. Usi account ka password likhein." : "Account ban gaya, Login se andar aayein."); return; }
    if (r.existing) {
      const reg = await mkApi("reseller/register", { name: f.name, phone: f.phone });
      if (reg.error) { await fail(reg.error); return; }
    }
    onDone?.(s);
  };
  const go = async (e) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true); setError(""); gate.busy = true;
    try { await run(); } finally { gate.busy = false; setBusy(false); }
  };
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  return (
    <form onSubmit={go} style={{ display: "grid", gap: 10 }}>
      {note && <p style={muted}>{note}</p>}
      <div style={{ display: "flex", gap: 6 }}>
        {[["signup", "Naya account"], ["login", "Login"]].map(([k, l]) => <button key={k} type="button" style={{ ...btn(mode === k), borderRadius: 999 }} onClick={() => { setMode(k); setError(""); }}>{l}</button>)}
      </div>
      {mode === "signup" && <>
        <input style={input} autoComplete="name" placeholder="Aap ka naam" required value={f.name} onChange={set("name")} />
        <input style={input} inputMode="tel" autoComplete="tel" placeholder="Mobile 03xxxxxxxxx" required value={f.phone} onChange={set("phone")} />
      </>}
      <input style={input} type="email" autoComplete="username" placeholder="Email" required value={f.email} onChange={set("email")} />
      <input style={input} type="password" autoComplete={mode === "login" ? "current-password" : "new-password"} placeholder={mode === "login" ? "Password" : "Password (kam az kam 8 harf)"} minLength={mode === "login" ? undefined : 8} required value={f.password} onChange={set("password")} />
      {error && <div role="alert" style={{ color: "var(--ne-danger)", fontSize: 13 }}>{error}</div>}
      <button type="submit" style={btn(true)} disabled={busy}>{busy ? "..." : mode === "login" ? "Login" : "Account banayein"}</button>
      {mode === "signup" && <span style={{ ...muted, fontSize: 12 }}>Free account, eNeezam store ki zaroorat nahi. Is email ka eNeezam ya supplier account pehle se hai? Usi ka password likhein, reseller account us se jud jayega.</span>}
    </form>
  );
}

function BankBox({ bank }) {
  if (!bank?.iban && !bank?.account_number) return <p style={muted}>eNeezam aap se payment ke liye rabta karega.</p>;
  return (
    <div style={{ fontSize: 13, background: "var(--ne-bg)", borderRadius: 10, padding: 10, display: "grid", gap: 2 }}>
      <b>eNeezam ko bank transfer karein</b>
      {bank.bank_name && <span>Bank: {bank.bank_name}</span>}{bank.account_title && <span>Title: {bank.account_title}</span>}
      {bank.account_number && <span>Account: {bank.account_number}</span>}{bank.iban && <span>IBAN: {bank.iban}</span>}
    </div>
  );
}

const ADDRESS_KEYS = ["ship_name", "ship_phone", "ship_province", "ship_city", "ship_area", "ship_subarea", "ship_address"];
const blankParcel = () => ({ ship_name: "", ship_phone: "", ship_province: "", ship_city: "", ship_area: "", ship_subarea: "", ship_address: "", qty: {} });
const filled = (p) => ADDRESS_KEYS.filter((k) => k !== "ship_province").every((k) => String(p[k] || "").trim().length >= 2) && p.ship_address.trim().length >= 10 && /^0?3\d{9}$/.test(String(p.ship_phone).replace(/\D/g, "").replace(/^92/, "0"));

/** one delivery address: name, mobile, city (from the list), area and sub area (from the list when the city has one), address */
function AddressBox({ p, set, cities }) {
  const [geo, setGeo] = useState({ areas: [], subareas: {} });
  const [cityText, setCityText] = useState(p.ship_city ? `${p.ship_city}${p.ship_province ? `, ${p.ship_province}` : ""}` : "");
  useEffect(() => {
    let on = true;
    if (p.ship_city) loadAreas(p.ship_province, p.ship_city).then((g) => on && setGeo(g));
    return () => { on = false; };
  }, [p.ship_province, p.ship_city]);
  const pickCity = (v) => {
    setCityText(v);
    const hit = cities.find((c) => `${c.city}, ${c.province}`.toLowerCase() === v.trim().toLowerCase()) || cities.find((c) => c.city.toLowerCase() === v.trim().toLowerCase());
    set(hit ? { ship_city: hit.city, ship_province: hit.province, ship_area: "", ship_subarea: "" } : { ship_city: v.trim(), ship_province: "", ship_area: "", ship_subarea: "" });
    if (!hit) setGeo({ areas: [], subareas: {} });
  };
  const subs = geo.subareas?.[p.ship_area] || [];
  const listId = `ne-cities`;
  return (
    <div style={{ display: "grid", gap: 8, gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))" }}>
      <label style={label}>Naam *<input style={input} required value={p.ship_name} onChange={(e) => set({ ship_name: e.target.value })} /></label>
      <label style={label}>Mobile *<input style={input} required inputMode="tel" placeholder="03xxxxxxxxx" value={p.ship_phone} onChange={(e) => set({ ship_phone: e.target.value })} /></label>
      <label style={label}>City *<input style={input} required list={listId} placeholder="City likhein aur chunein" value={cityText} onChange={(e) => pickCity(e.target.value)} /></label>
      <label style={label}>Area *
        {geo.areas.length ? (
          <select style={input} required value={p.ship_area} onChange={(e) => set({ ship_area: e.target.value, ship_subarea: "" })}>
            <option value="">Area chunein</option>{geo.areas.map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
        ) : <input style={input} required value={p.ship_area} onChange={(e) => set({ ship_area: e.target.value })} />}
      </label>
      <label style={label}>Sub area *
        {subs.length ? (
          <select style={input} required value={p.ship_subarea} onChange={(e) => set({ ship_subarea: e.target.value })}>
            <option value="">Sub area chunein</option>{subs.map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
        ) : <input style={input} required value={p.ship_subarea} onChange={(e) => set({ ship_subarea: e.target.value })} />}
      </label>
      <label style={{ ...label, gridColumn: "1 / -1" }}>Poora address *<textarea style={{ ...input, minHeight: 56 }} required placeholder="Ghar / dukaan number, gali, landmark" value={p.ship_address} onChange={(e) => set({ ship_address: e.target.value })} /></label>
    </div>
  );
}

function Cart({ cart, setCart, session, storeId, onPlaced, onSignedIn }) {
  const [parcels, setParcels] = useState(() => {
    try { const last = JSON.parse(localStorage.getItem("ne_mk_ship2") || "null"); if (last?.ship_name) return [{ ...blankParcel(), ...last, qty: {} }]; } catch { /* ignore */ }
    return [blankParcel()];
  });
  const [pay, setPay] = useState("bank_transfer");
  const [note, setNote] = useState("");
  const [cities, setCities] = useState([]);
  const [quote, setQuote] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => { loadCities().then(setCities); }, []);
  const lines = cart.map((c) => ({ ...c, unit_price: priceFor(c.tiers, c.qty) }));
  const goods = lines.reduce((a, l) => a + (l.unit_price || 0) * l.qty, 0);
  const setQty = (id, q) => setCart(cart.map((c) => (c.product_id === id ? { ...c, qty: Math.max(0, Math.round(Number(q) || 0)) } : c)));
  const many = parcels.length > 1;
  const setParcel = (i, patch) => setParcels((ps) => ps.map((p, j) => (j === i ? { ...p, ...patch } : p)));
  const setParcelQty = (i, pid, v) => setParcels((ps) => ps.map((p, j) => (j === i ? { ...p, qty: { ...p.qty, [pid]: Math.max(0, Math.round(Number(v) || 0)) } } : p)));
  const sentOf = (pid) => parcels.reduce((s, p) => s + (p.qty[pid] || 0), 0);
  const addParcel = () => {
    // the new address starts empty; the first one keeps what is not given to the others
    setParcels((ps) => {
      const next = [...ps, blankParcel()];
      if (ps.length === 1) next[0] = { ...ps[0], qty: Object.fromEntries(cart.map((c) => [c.product_id, c.qty])) };
      return next;
    });
  };
  const payload = useCallback(() => ({
    items: cart.map((c) => ({ product_id: c.product_id, qty: c.qty })),
    parcels: parcels.map((p) => ({ ...Object.fromEntries(ADDRESS_KEYS.map((k) => [k, p[k]])), ...(many ? { items: Object.entries(p.qty).map(([product_id, qty]) => ({ product_id, qty })) } : {}) })),
  }), [cart, parcels, many]);
  const ready = parcels.every(filled) && lines.every((l) => l.unit_price) && (!many || cart.every((c) => sentOf(c.product_id) === c.qty));
  useEffect(() => {
    if (!ready || !cart.length) return undefined;
    let on = true;
    const t = setTimeout(async () => { const r = await mkApi("order/quote", payload()); if (on) setQuote(r); }, 400);
    return () => { on = false; clearTimeout(t); };
  }, [ready, payload, cart.length]);
  const place = async () => {
    setBusy(true); setError("");
    try { localStorage.setItem("ne_mk_ship2", JSON.stringify(Object.fromEntries(ADDRESS_KEYS.map((k) => [k, parcels[0][k]])))); } catch { /* ignore */ }
    const r = await mkApi("order/place", { ...payload(), payment_method: pay, note, store_id: storeId || null });
    setBusy(false);
    if (r.error) { setError(r.error); return; }
    setCart([]);
    onPlaced(r);
  };
  if (!cart.length) return <div style={card}><p style={muted}>Cart khaali hai. Products mein se kuch chunein.</p></div>;
  const shown = ready ? quote : null; // an old quote never shows for a changed, unfinished form
  const t = shown && !shown.error ? shown.totals : null;
  const tax = shown?.tax;
  const row = (l, v, strong) => <div style={{ display: "flex", justifyContent: "space-between", fontSize: strong ? 16 : 13.5 }}><span>{l}</span>{strong ? <b>{v}</b> : <span>{v}</span>}</div>;
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(320px,1fr))", gap: 14, alignItems: "start" }}>
      <div style={{ display: "grid", gap: 14 }}>
        <div style={{ ...card, display: "grid", gap: 10 }}>
          <b>Cart</b>
          {lines.map((l) => (
            <div key={l.product_id} style={{ display: "flex", gap: 10, alignItems: "center", borderBottom: "1px solid var(--ne-border)", paddingBottom: 8 }}>
              {l.image && <img src={l.image} alt="" width={52} height={52} style={{ objectFit: "cover", borderRadius: 8 }} />}
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 13.5, fontWeight: 700 }}>{l.title}</div>
                <div style={{ fontSize: 12, color: l.unit_price ? "var(--ne-muted)" : "var(--ne-danger)" }}>{l.unit_price ? `${rs(l.unit_price)} per ${l.unit} (${l.qty} ka rate)` : `Kam az kam ${l.moq} ${l.unit}`}</div>
              </div>
              <input style={{ ...input, width: 80, padding: "6px 8px" }} type="number" min={l.moq} value={l.qty} onChange={(e) => setQty(l.product_id, e.target.value)} />
              <b style={{ width: 100, textAlign: "right", fontSize: 13 }}>{l.unit_price ? rs(l.unit_price * l.qty) : "-"}</b>
              <button style={{ ...btn(false, true), padding: "5px 8px" }} onClick={() => setCart(cart.filter((c) => c.product_id !== l.product_id))} aria-label="Hatayein"><Icon name="trash" size={12} /></button>
            </div>
          ))}
          <span style={{ ...muted, fontSize: 12 }}>Rate poori quantity par lagta hai, chahe pieces alag alag addresses par jayein.</span>
        </div>
        <div style={{ ...card, display: "grid", gap: 6 }}>
          <b>Hisaab</b>
          {row("Maal", rs(t ? t.subtotal : goods))}
          {t ? <>
            {row(`Delivery (${t.parcels} parcel)`, rs(t.shipping_fee))}
            {row(`Sales tax ${tax.sales_tax_pct}%`, rs(t.sales_tax))}
            {row(`Income tax ${tax.income_tax_pct}%`, rs(t.income_tax))}
            {row(`VAT ${tax.vat_pct}% (delivery par)`, rs(t.vat))}
            <div style={{ borderTop: "1px solid var(--ne-border)", paddingTop: 6 }}>{row("Total", rs(t.total), true)}</div>
          </> : <span style={{ ...muted, fontSize: 12 }}>{shown?.error ? <span style={{ color: "var(--ne-danger)" }}>{shown.error}</span> : "Address ki sab cheezein bharein, phir delivery fee, tax aur total nazar aayega."}</span>}
        </div>
      </div>
      <div style={{ ...card, display: "grid", gap: 12 }}>
        <b>Delivery aur payment</b>
        {!session ? <SignInBox onDone={onSignedIn} note="Order dene ke liye apna account banayein ya login karein. Phir apne orders yahin dekh sakenge." /> : (
          <>
            {parcels.map((p, i) => (
              <div key={i} style={{ display: "grid", gap: 8, border: many ? "1px solid var(--ne-border)" : "none", borderRadius: 12, padding: many ? 10 : 0 }}>
                {many && (
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <b style={{ fontSize: 13.5 }}>Address {i + 1}</b>
                    <button type="button" style={{ ...btn(false, true), padding: "4px 9px", fontSize: 12 }} onClick={() => setParcels(parcels.filter((_, j) => j !== i))}>Hatayein</button>
                  </div>
                )}
                <AddressBox p={p} cities={cities} set={(patch) => setParcel(i, patch)} />
                {many && (
                  <div style={{ display: "grid", gap: 6 }}>
                    <span style={{ fontSize: 12.5, fontWeight: 700 }}>Is address par kitne</span>
                    {cart.map((c) => (
                      <div key={c.product_id} style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13 }}>
                        <span style={{ flex: 1, minWidth: 0 }}>{c.title}</span>
                        <input style={{ ...input, width: 80, padding: "5px 8px" }} type="number" min={0} value={p.qty[c.product_id] ?? 0} onChange={(e) => setParcelQty(i, c.product_id, e.target.value)} />
                        <span style={{ ...muted, fontSize: 12 }}>{c.unit}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
            {many && cart.some((c) => sentOf(c.product_id) !== c.qty) && (
              <div role="alert" style={{ fontSize: 12.5, color: "var(--ne-danger)" }}>
                {cart.filter((c) => sentOf(c.product_id) !== c.qty).map((c) => `${c.title}: cart mein ${c.qty}, addresses par ${sentOf(c.product_id)}`).join(" · ")}
              </div>
            )}
            <div><button type="button" style={btn(false)} onClick={addParcel}><Icon name="plus" size={12} /> Aur address (alag parcel)</button></div>
            <datalist id="ne-cities">{cities.map((c) => <option key={`${c.city}|${c.province}`} value={`${c.city}, ${c.province}`} />)}</datalist>
            <div style={{ display: "flex", gap: 6 }}>{[["bank_transfer", "Bank transfer"], ["cod", "Cash on delivery"]].map(([k, l]) => <button key={k} type="button" style={{ ...btn(pay === k), borderRadius: 999 }} onClick={() => setPay(k)}>{l}</button>)}</div>
            <label style={label}>Note (agar ho)<input style={input} value={note} onChange={(e) => setNote(e.target.value)} /></label>
            {error && <div role="alert" style={{ color: "var(--ne-danger)", fontSize: 13 }}>{error}</div>}
            <button style={btn(true)} disabled={busy || !t} onClick={place}>{busy ? "Order ho raha hai..." : t ? `Order karein · ${rs(t.total)}` : "Pehle sab fields bharein"}</button>
          </>
        )}
      </div>
    </div>
  );
}

function MyOrders({ placed }) {
  const [d, setD] = useState(null);
  const [msg, setMsg] = useState("");
  const load = useCallback(async () => setD(await mkApi("order/mine")), []);
  useEffect(() => { load(); }, [load, placed]);
  const proof = async (o, file) => {
    if (!file) return;
    const fd = new FormData(); fd.append("order_id", o.id); fd.append("proof", file);
    const r = await mkApi("order/proof", fd);
    setMsg(r.error || `Order #${o.order_no}: screenshot mil gayi, eNeezam check karega.`);
    load();
  };
  if (!d) return <div style={card}>Load ho raha hai...</div>;
  if (d.error) return <div style={card}>{d.error}</div>;
  if (!d.orders.length) return <div style={card}><p style={muted}>Abhi koi order nahi.</p></div>;
  return (
    <div style={{ display: "grid", gap: 10 }}>
      {msg && <div role="status" style={{ fontSize: 13 }}>{msg}</div>}
      {d.orders.some((o) => o.payment_method === "bank_transfer" && o.payment_status === "unpaid" && o.status !== "cancelled") && <BankBox bank={d.bank} />}
      {d.orders.map((o) => (
        <div key={o.id} style={{ ...card, padding: 14, display: "grid", gap: 6 }}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
            <b>Order #{o.order_no} <span style={{ ...muted, fontWeight: 400 }}>· {new Date(o.created_at).toLocaleDateString("en-PK", { day: "2-digit", month: "short" })}</span></b>
            <span style={{ fontWeight: 700, color: STEP_COLOR[o.status] }}>{ORDER_STEPS[o.status]} · <span style={{ color: o.payment_status === "paid" ? "var(--ne-success)" : "var(--ne-muted)" }}>{o.payment_method === "cod" ? "COD" : PAY_STATUS[o.payment_status]}</span></span>
          </div>
          {o.items.map((it, i) => <div key={i} style={{ fontSize: 13 }}>{it.title} × {it.qty} {it.unit} @ {rs(it.unit_price)} = <b>{rs(it.line_total)}</b></div>)}
          {o.parcels?.length > 0 && o.parcels.map((pc, i) => (
            <div key={i} style={{ fontSize: 12.5, background: "var(--ne-bg)", borderRadius: 8, padding: "6px 9px" }}>
              {o.parcels.length > 1 && <b>Parcel {i + 1}: </b>}{pc.ship_name} · {pc.ship_phone} · {[pc.ship_address, pc.ship_subarea, pc.ship_area, pc.ship_city].filter(Boolean).join(", ")}
              {o.parcels.length > 1 && <span style={muted}> · {pc.items.map((it) => `${it.title} × ${it.qty}`).join(", ")}</span>}
              <span style={muted}> · Delivery {rs(pc.delivery_fee)}</span>
            </div>
          ))}
          {Number(o.shipping_fee) > 0 && <div style={{ ...muted, fontSize: 12 }}>Maal {rs(o.subtotal)} · Delivery {rs(o.shipping_fee)} · Sales tax {rs(o.sales_tax)} · Income tax {rs(o.income_tax)} · VAT {rs(o.vat)}</div>}
          <div style={{ fontSize: 13 }}>Total <b>{rs(o.total)}</b>{o.tracking_no ? <> · {o.courier} tracking <b>{o.tracking_no}</b></> : null}</div>
          {o.payment_method === "bank_transfer" && o.payment_status === "unpaid" && o.status !== "cancelled" && (
            <label style={{ ...label, maxWidth: 320 }}>Payment ki screenshot lagayein<input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => proof(o, e.target.files?.[0])} /></label>
          )}
        </div>
      ))}
    </div>
  );
}

export default function ResellerMarket({ embedded = false, storeId = null }) {
  const [session, setSession] = useState(undefined);
  const [meta, setMeta] = useState({ categories: [] });
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("");
  const [products, setProducts] = useState(null);
  const [more, setMore] = useState(false);
  const [page, setPage] = useState(0);
  const [open, setOpen] = useState(null);
  const [tab, setTab] = useState("shop");
  const [cart, setCartState] = useState(loadCart);
  const [placed, setPlaced] = useState(null);
  const setCart = (c) => { setCartState(c); saveCart(c); };

  useEffect(() => {
    // on resellers.eneezam.com a login counts only for a reseller account; inside the ERP the eNeezam login is enough
    let live = true;
    const apply = async (s) => {
      if (embedded || !s) { if (live) setSession(s); return; }
      if (gate.busy) return; // SignInBox checks it and calls onDone
      const r = await mkApi("reseller/me");
      if (!live || gate.busy) return;
      if (r.reseller) setSession(s);
      else if (r.not_reseller) { await supabase.auth.signOut(); setSession(null); }
      else setSession(s); // a network hiccup: keep the login, the order routes check again
    };
    supabase.auth.getSession().then(({ data }) => apply(data.session));
    // supabase must not be awaited inside its own auth callback, so the check runs just after
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => { setTimeout(() => apply(s), 0); });
    mkApi("meta").then((m) => !m.error && setMeta(m));
    return () => { live = false; sub.subscription.unsubscribe(); };
  }, [embedded]);
  const search = useCallback(async (p = 0) => {
    const r = await mkApi("catalog", { q, category: cat, page: p });
    if (r.error) { setProducts((x) => x || []); return; }
    setProducts((x) => (p === 0 ? r.products : [...(x || []), ...r.products]));
    setMore(r.more); setPage(p);
  }, [q, cat]);
  useEffect(() => { const t = setTimeout(() => search(0), 300); return () => clearTimeout(t); }, [search]);

  const add = (p, qty) => {
    const rest = cart.filter((c) => c.product_id !== p.id);
    setCart([...rest, { product_id: p.id, title: p.title, image: p.images?.[0] || null, unit: p.unit, moq: p.moq, tiers: p.tiers, qty }]);
    setOpen(null); setTab("cart");
  };
  const count = cart.length;
  const minPrice = (p) => p.tiers[p.tiers.length - 1]?.price;
  const header = (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
      {(tab !== "shop" || embedded) && (
        <button style={{ ...btn(false), padding: "7px 11px" }} aria-label="Wapas"
          onClick={() => { if (tab !== "shop") { setTab("shop"); return; } if (window.history.length > 1) window.history.back(); else window.location.assign("/"); }}>
          ← {tab !== "shop" ? "Products" : "Wapas"}
        </button>
      )}
      {embedded ? <div><h1 style={{ margin: 0, fontSize: 20 }}>Wholesale Market</h1><p style={{ ...muted, fontSize: 12 }}>Verified suppliers se wholesale maal, quantity ke hisaab se rate.</p></div>
        : <div style={{ display: "flex", alignItems: "center", gap: 8 }}><Monogram size={26} /><Wordmark size={19} /><span style={{ fontSize: 13, color: "var(--ne-muted)", fontWeight: 600 }}>Wholesale</span></div>}
      </div>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        {[["shop", "Products", "store"], ["cart", `Cart${count ? ` (${count})` : ""}`, "card"], ["orders", session ? "Mere orders" : "Login / Account", session ? "truck" : "team"]].map(([k, l, ic]) => <button key={k} style={{ ...btn(tab === k), borderRadius: 999 }} onClick={() => setTab(k)}><Icon name={ic} size={13} /> {l}</button>)}
        {!embedded && session && <button style={btn(false)} onClick={() => supabase.auth.signOut()}><Icon name="logout" size={13} /></button>}
      </div>
    </div>
  );
  const body = (
    <div style={{ display: "grid", gap: 14 }}>
      {header}
      {!embedded && tab === "shop" && !q && !cat && (
        <div style={{ ...card, background: "var(--ne-grad)", color: "#fff", border: "none", padding: 22 }}>
          <h2 style={{ margin: 0, fontSize: 24 }}>Apni online dukaan ke liye wholesale maal</h2>
          <p style={{ margin: "6px 0 0", opacity: 0.9, fontSize: 14 }}>Verified Pakistani suppliers · quantity barhayein, rate kam · payment eNeezam ke zariye mehfooz</p>
        </div>
      )}
      {placed && (
        <div style={{ ...card, borderColor: "var(--ne-success)", display: "grid", gap: 8 }}>
          <b style={{ color: "var(--ne-success)" }}>Order ho gaya: {placed.orders.map((o) => `#${o.order_no}`).join(", ")}</b>
          {placed.bank && <><BankBox bank={placed.bank} /><span style={{ ...muted, fontSize: 12 }}>Transfer ke baad "Mere orders" mein screenshot lagayein.</span></>}
          <div><button style={btn(false)} onClick={() => setPlaced(null)}>Theek hai</button></div>
        </div>
      )}
      {tab === "shop" && (
        <>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <input style={{ ...input, maxWidth: 360 }} placeholder="Product dhoondein" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {["", ...meta.categories].map((c) => <button key={c || "all"} style={{ ...btn(cat === c), padding: "6px 11px", fontSize: 12, borderRadius: 999 }} onClick={() => setCat(c)}>{c || "Sab"}</button>)}
          </div>
          {!products && <div style={card}>Load ho raha hai...</div>}
          {products && !products.length && <div style={card}><p style={muted}>Abhi koi product nahi mila. Suppliers jald products lagayenge.</p></div>}
          {products && products.length > 0 && (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(190px,1fr))", gap: 12 }}>
              {products.map((p) => (
                <button key={p.id} onClick={() => setOpen(p)} style={{ ...card, padding: 10, display: "grid", gap: 6, textAlign: "left", cursor: "pointer", color: "var(--ne-text)" }}>
                  {p.images?.[0] ? <img src={p.images[0]} alt={p.title} loading="lazy" style={{ width: "100%", aspectRatio: "1", objectFit: "cover", borderRadius: 10 }} /> : <div style={{ aspectRatio: "1", borderRadius: 10, background: "var(--ne-bg)" }} />}
                  <span style={{ fontSize: 13.5, fontWeight: 700, lineHeight: 1.3 }}>{p.title}</span>
                  <span style={{ fontSize: 14 }}><b>{rs(minPrice(p))}</b>{p.tiers.length > 1 && <span style={{ ...muted, fontSize: 12 }}> – {rs(p.tiers[0].price)}</span>} <span style={{ ...muted, fontSize: 11 }}>/{p.unit}</span></span>
                  <span style={{ ...muted, fontSize: 11.5 }}>MOQ {p.moq} {p.unit}{p.supplier_city ? ` · ${p.supplier_city}` : ""}</span>
                </button>
              ))}
            </div>
          )}
          {more && <div><button style={btn(false)} onClick={() => search(page + 1)}>Aur products</button></div>}
        </>
      )}
      {tab === "cart" && <Cart cart={cart} setCart={setCart} session={session} storeId={storeId} onSignedIn={setSession} onPlaced={(r) => { setPlaced(r); setTab("orders"); }} />}
      {tab === "orders" && (session ? <MyOrders placed={placed} /> : <div style={{ ...card, maxWidth: 440 }}><SignInBox onDone={setSession} note="Apne orders dekhne ke liye login karein, ya naya account banayein." /></div>)}
      {open && <ProductModal p={open} onClose={() => setOpen(null)} onAdd={add} />}
    </div>
  );
  if (embedded) return <div style={{ padding: "16px 18px 40px" }}>{body}</div>;
  return (
    <div className="ne-app-shell ne-master" style={{ height: "100dvh", overflow: "auto" }}>
      <div style={{ maxWidth: 1200, margin: "0 auto", padding: "20px 16px 60px" }}>{body}</div>
    </div>
  );
}
