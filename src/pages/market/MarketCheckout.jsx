// Wholesale market: sign in / sign up, cart with checkout (addresses, delivery fee, taxes), my orders.
// Used by ResellerMarket.jsx (resellers.eneezam.com and ERP > Wholesale). Data: worker market.js.
import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "../../supabase";
import Icon from "../../components/Icon";
import { mkApi, rs, priceFor, ORDER_STEPS, PAY_STATUS, STEP_COLOR, orderTax, loadCities, loadAreas } from "../../lib/marketApi";

const card = { background: "var(--ne-surface)", border: "1px solid var(--ne-border)", borderRadius: 16, padding: 16 };
const input = { width: "100%", padding: "10px 12px", borderRadius: 9, border: "1px solid var(--ne-border)", background: "var(--ne-bg)", color: "var(--ne-text)", fontSize: 14, boxSizing: "border-box" };
const btn = (primary, danger) => ({ padding: "9px 15px", borderRadius: 10, border: primary ? "none" : `1px solid ${danger ? "var(--ne-danger)" : "var(--ne-border)"}`, background: primary ? "var(--ne-grad)" : "transparent", color: primary ? "#fff" : danger ? "var(--ne-danger)" : "var(--ne-text)", fontSize: 13, fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap" });
const muted = { color: "var(--ne-muted)", fontSize: 13, lineHeight: 1.6, margin: 0 };
const label = { fontSize: 13, display: "grid", gap: 4 };

import { gate } from "./marketUi";

/** resellers.eneezam.com lets in only accounts that signed up as resellers. An email that already has an eNeezam or
 *  supplier account must still sign up here (with that account's password); it is then the same login, linked. */
export function SignInBox({ onDone, note }) {
  const [mode, setMode] = useState("signup");
  const [f, setF] = useState({ name: "", phone: "", email: "", password: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const signIn = async (email, password) => {
    const { data, error: err } = await supabase.auth.signInWithPassword({ email, password });
    return err ? null : data.session;
  };
  const fail = async (msg, nextMode) => {
    await supabase.auth.signOut({ scope: 'local' });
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

export function BankBox({ bank }) {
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

/**
 * City: type and pick from our own short list (8 at a time, best matches first). The browser's own list (a datalist,
 * every city at once, with its saved-address autofill on top) is never shown.
 */
const BIG_CITIES = ["Karachi", "Lahore", "Islamabad", "Rawalpindi", "Faisalabad", "Multan", "Peshawar", "Quetta", "Gujranwala", "Sialkot", "Hyderabad", "Bahawalpur", "Sargodha", "Sukkur", "Abbottabad", "Mardan", "Sahiwal", "Okara", "Gujrat", "Sheikhupura"];
const bigRank = (c) => { const i = BIG_CITIES.indexOf(c.city); return i < 0 ? 99 : i; };

function CityPicker({ text, setText, cities, onPick }) {
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const q = text.trim().toLowerCase();
  const list = useMemo(() => {
    if (!q) return [];
    const starts = [];
    const has = [];
    for (const c of cities) {
      const n = c.city.toLowerCase();
      if (n.startsWith(q)) starts.push(c);
      else if (has.length < 8 && `${n}, ${c.province.toLowerCase()}`.includes(q)) has.push(c);
    }
    starts.sort((a, b) => bigRank(a) - bigRank(b) || a.city.length - b.city.length); // big cities first, then the shortest names
    return [...starts, ...has].slice(0, 8);
  }, [q, cities]);
  const choose = (c) => { setOpen(false); onPick(c); };
  const key = (e) => {
    if (!open || !list.length) return;
    if (e.key === "ArrowDown") { e.preventDefault(); setHi((h) => (h + 1) % list.length); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setHi((h) => (h - 1 + list.length) % list.length); }
    else if (e.key === "Enter") { e.preventDefault(); choose(list[Math.min(hi, list.length - 1)]); }
    else if (e.key === "Escape") setOpen(false);
  };
  return (
    <div style={{ position: "relative" }}>
      <input style={input} required name="mk-city-search" autoComplete="off" role="combobox" aria-expanded={open && list.length > 0} aria-autocomplete="list"
        placeholder="City likhein, phir list se chunein" value={text}
        onChange={(e) => { setText(e.target.value); setOpen(true); setHi(0); }} onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)} onKeyDown={key} />
      {open && q && (
        <div role="listbox" style={{ position: "absolute", top: "calc(100% + 4px)", left: 0, minWidth: "100%", width: 280, maxWidth: "calc(100vw - 32px)", zIndex: 40, background: "var(--ne-surface)", border: "1px solid var(--ne-border)", borderRadius: 12, boxShadow: "0 12px 30px rgba(0,0,0,.14)", padding: 4, maxHeight: 280, overflowY: "auto" }}>
          {list.length ? list.map((c, i) => (
            <div key={`${c.city}|${c.province}`} role="option" aria-selected={i === hi} onMouseDown={(e) => { e.preventDefault(); choose(c); }} onMouseEnter={() => setHi(i)}
              style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "9px 10px", borderRadius: 8, cursor: "pointer", background: i === hi ? "var(--ne-bg)" : "transparent", fontSize: 13.5 }}>
              <b style={{ fontWeight: 600 }}>{c.city}</b><span style={{ color: "var(--ne-muted)", fontSize: 12, textAlign: "right" }}>{c.province}</span>
            </div>
          )) : <div style={{ padding: "9px 10px", fontSize: 13, color: "var(--ne-muted)" }}>Yeh city list mein nahi. Spelling dekhein.</div>}
        </div>
      )}
    </div>
  );
}

/** one delivery address: name, mobile, city (from the list), area and sub area (from the list when the city has one), address */
function AddressBox({ p, set, cities }) {
  const [geo, setGeo] = useState({ areas: [], subareas: {} });
  const [cityText, setCityText] = useState(p.ship_city ? `${p.ship_city}${p.ship_province ? `, ${p.ship_province}` : ""}` : "");
  useEffect(() => {
    let on = true;
    if (p.ship_city) loadAreas(p.ship_province, p.ship_city).then((g) => on && setGeo(g));
    return () => { on = false; };
  }, [p.ship_province, p.ship_city]);
  const typeCity = (v) => {
    setCityText(v);
    const hit = cities.find((c) => `${c.city}, ${c.province}`.toLowerCase() === v.trim().toLowerCase()) || cities.find((c) => c.city.toLowerCase() === v.trim().toLowerCase());
    set(hit ? { ship_city: hit.city, ship_province: hit.province, ship_area: "", ship_subarea: "" } : { ship_city: v.trim(), ship_province: "", ship_area: "", ship_subarea: "" });
    if (!hit) setGeo({ areas: [], subareas: {} });
  };
  const pickCity = (c) => {
    setCityText(`${c.city}, ${c.province}`);
    set({ ship_city: c.city, ship_province: c.province, ship_area: "", ship_subarea: "" });
  };
  const subs = geo.subareas?.[p.ship_area] || [];
  return (
    <div style={{ display: "grid", gap: 8, gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))" }}>
      <label style={label}>Naam *<input style={input} required value={p.ship_name} onChange={(e) => set({ ship_name: e.target.value })} /></label>
      <label style={label}>Mobile *<input style={input} required inputMode="tel" placeholder="03xxxxxxxxx" value={p.ship_phone} onChange={(e) => set({ ship_phone: e.target.value })} /></label>
      <div style={label}><span>City *</span><CityPicker text={cityText} setText={typeCity} cities={cities} onPick={pickCity} /></div>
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

export function Cart({ cart, setCart, session, storeId, onPlaced, onSignedIn }) {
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
  const priced = lines.every((l) => l.unit_price) && (!many || cart.every((c) => sentOf(c.product_id) === c.qty));
  const ready = parcels.every(filled) && priced;
  // the delivery fee shows from the start (lowest rate until a city is picked) and changes live with the address
  useEffect(() => {
    if (!priced || !cart.length) return undefined;
    let on = true;
    const t = setTimeout(async () => { const r = await mkApi("order/quote", { ...payload(), estimate: !ready }); if (on) setQuote({ ...r, for_ready: ready }); }, 350);
    return () => { on = false; clearTimeout(t); };
  }, [ready, priced, payload, cart.length]);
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
  const shown = quote && priced ? quote : null;
  const t = shown && !shown.error ? shown.totals : null;
  const final = Boolean(t && ready && shown.for_ready); // placing an order needs the full address
  const tax = shown?.tax;
  const noCity = !parcels.every((p) => String(p.ship_city || "").trim().length >= 2);
  const missing = (() => {
    const p = parcels.find((x) => !filled(x));
    if (!p) return "";
    if (String(p.ship_name || "").trim().length < 2) return "Naam likhein";
    if (!/^0?3\d{9}$/.test(String(p.ship_phone).replace(/\D/g, "").replace(/^92/, "0"))) return "Mobile sahi likhein (03xxxxxxxxx)";
    if (noCity) return "City chunein";
    if (String(p.ship_area || "").trim().length < 2) return "Area chunein";
    if (String(p.ship_subarea || "").trim().length < 2) return "Sub area chunein";
    return "Poora address likhein (kam az kam 10 harf)";
  })();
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
            {row(`Delivery (${t.parcels} parcel)${noCity ? " · se shuru" : ""}`, rs(t.shipping_fee))}
            <span style={{ ...muted, fontSize: 11.5, marginTop: -4 }}>{noCity ? "Sab se kam rate. City chunte hi us city ka rate lag jayega." : "NeX delivery: rate, fuel aur VAT sab isi mein"}</span>
            {Number(tax.ecommerce_tax_pct) > 0 && row(`E-commerce tax ${tax.ecommerce_tax_pct}% (maal par)`, rs(t.ecommerce_tax))}
            <div style={{ borderTop: "1px solid var(--ne-border)", paddingTop: 6 }}>{row(noCity ? "Total (andaaza)" : "Total", rs(t.total), true)}</div>
          </> : <span style={{ ...muted, fontSize: 12 }}>{shown?.error ? <span style={{ color: "var(--ne-danger)" }}>{shown.error}</span> : priced ? "Delivery fee aa rahi hai..." : "Har product ki quantity kam az kam MOQ jitni rakhein."}</span>}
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
            <div style={{ display: "flex", gap: 6 }}>{[["bank_transfer", "Bank transfer"], ["cod", "Cash on delivery"]].map(([k, l]) => <button key={k} type="button" style={{ ...btn(pay === k), borderRadius: 999 }} onClick={() => setPay(k)}>{l}</button>)}</div>
            <label style={label}>Note (agar ho)<input style={input} value={note} onChange={(e) => setNote(e.target.value)} /></label>
            {error && <div role="alert" style={{ color: "var(--ne-danger)", fontSize: 13 }}>{error}</div>}
            <button style={btn(true)} disabled={busy || !final} onClick={place}>{busy ? "Order ho raha hai..." : final ? `Order karein · ${rs(t.total)}` : missing || "Pehle sab fields bharein"}</button>
          </>
        )}
      </div>
    </div>
  );
}

export function MyOrders({ placed }) {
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
              {pc.tracking_no && <span> · NeX tracking <b>{pc.tracking_no}</b>{pc.courier_status ? ` (${pc.courier_status})` : ""}</span>}
            </div>
          ))}
          {Number(o.shipping_fee) > 0 && <div style={{ ...muted, fontSize: 12 }}>Maal {rs(o.subtotal)} · Delivery {rs(o.shipping_fee)}{orderTax(o) > 0 ? ` · Tax ${rs(orderTax(o))}` : ""}</div>}
          <div style={{ fontSize: 13 }}>Total <b>{rs(o.total)}</b></div>
          {o.payment_method === "bank_transfer" && o.payment_status === "unpaid" && o.status !== "cancelled" && (
            <label style={{ ...label, maxWidth: 320 }}>Payment ki screenshot lagayein<input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => proof(o, e.target.files?.[0])} /></label>
          )}
        </div>
      ))}
    </div>
  );
}

