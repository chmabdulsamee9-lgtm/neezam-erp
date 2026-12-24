// supplier.eneezam.com (or /supplier on dev): a supplier signs up, does KYC, and once eNeezam approves it lists products
// with quantity-wise prices, ships the orders resellers place and sees its payments. Data: worker market.js /mk/supplier/*.
import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "../supabase";
import Icon from "../components/Icon";
import { Monogram, Wordmark } from "../components/Logo";
import { mkApi, rs, ORDER_STEPS, PAY_STATUS, STEP_COLOR } from "../lib/marketApi";
import { loginErrorText } from "../lib/loginError";

const card = { background: "var(--ne-surface)", border: "1px solid var(--ne-border)", borderRadius: 16, padding: 18 };
const input = { width: "100%", padding: "10px 12px", borderRadius: 9, border: "1px solid var(--ne-border)", background: "var(--ne-bg)", color: "var(--ne-text)", fontSize: 14, boxSizing: "border-box" };
const btn = (primary, danger) => ({ padding: "9px 15px", borderRadius: 10, border: primary ? "none" : `1px solid ${danger ? "var(--ne-danger)" : "var(--ne-border)"}`, background: primary ? "var(--ne-grad)" : "transparent", color: primary ? "#fff" : danger ? "var(--ne-danger)" : "var(--ne-text)", fontSize: 13, fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap" });
const muted = { color: "var(--ne-muted)", fontSize: 13, lineHeight: 1.6, margin: 0 };
const th = { textAlign: "left", fontSize: 12, color: "var(--ne-muted)", fontWeight: 600, padding: "8px 10px", borderBottom: "1px solid var(--ne-border)", whiteSpace: "nowrap" };
const td = { fontSize: 13, padding: "9px 10px", borderBottom: "1px solid var(--ne-border)", verticalAlign: "top" };
const label = { fontSize: 13, display: "grid", gap: 4 };
const day = (iso) => (iso ? new Date(iso).toLocaleDateString("en-PK", { day: "2-digit", month: "short", year: "numeric" }) : "-");

function Shell({ children, onSignOut, name }) {
  return (
    <div className="ne-app-shell ne-master" style={{ height: "100dvh", overflow: "auto" }}>
      <div style={{ maxWidth: 1150, margin: "0 auto", padding: "20px 16px 60px", display: "grid", gap: 16 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}><Monogram size={26} /><Wordmark size={19} /><span style={{ fontSize: 13, color: "var(--ne-muted)", fontWeight: 600 }}>Supplier{name ? ` · ${name}` : ""}</span></div>
          {onSignOut && <button style={btn(false)} onClick={onSignOut}><Icon name="logout" size={13} /> Logout</button>}
        </div>
        {children}
      </div>
    </div>
  );
}

// Login lets only supplier accounts in ("Account nahi mila" for any other account). Signup makes a new account, or, for an
// email that already has an eNeezam account, signs in with that account's password and makes it a supplier too.
function Welcome({ setPending, onReady, notice }) {
  const [mode, setMode] = useState("login");
  const [f, setF] = useState({ email: "", password: "", business_name: "", phone: "" });
  const [error, setError] = useState(notice || "");
  const [busy, setBusy] = useState(false);
  const email = () => f.email.trim().toLowerCase();
  const signIn = () => supabase.auth.signInWithPassword({ email: email(), password: f.password });
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setError(""); setPending(true);
    const fail = async (msg, signOut) => { if (signOut) await supabase.auth.signOut({ scope: 'local' }); setPending(false); setBusy(false); setError(msg); };
    if (mode === "login") {
      const { error: err } = await signIn();
      if (err) return fail(loginErrorText(err));
      const me = await mkApi("supplier/me");
      if (me.not_supplier) return fail("Account nahi mila. Supplier banne ke liye 'Naya supplier account' chunein.", true);
      setPending(false); setBusy(false); onReady();
      return;
    }
    const r = await mkApi("supplier/signup", { ...f, email: email() });
    if (r.error && !r.existing) return fail(r.error);
    const { error: err } = await signIn();
    if (err) return fail(r.existing ? "Is email ka eNeezam account pehle se hai. Usi account ka password likhein." : "Account ban gaya lekin login nahi hua. Login karein.");
    if (r.existing) {
      const reg = await mkApi("supplier/register", { business_name: f.business_name, phone: f.phone });
      if (reg.error) return fail(reg.error, true);
    }
    setPending(false); setBusy(false); onReady();
  };
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  return (
    <Shell>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(300px,1fr))", gap: 18, alignItems: "start", marginTop: 20 }}>
        <div style={{ display: "grid", gap: 12, padding: "10px 4px" }}>
          <h1 style={{ margin: 0, fontSize: 30, lineHeight: 1.2 }}>Apne products hazaron online sellers tak pohanchayein</h1>
          <p style={muted}>eNeezam ke resellers aap se wholesale maal lete hain. Aap apne products aur quantity ke hisaab se rates lagayein, order aaye to bhejein, payment eNeezam ke zariye aap ke bank mein.</p>
          {[["store", "Products list karein", "Tasveerein, MOQ aur quantity-wise rates (jaise 1–49, 50–199, 200+)."], ["truck", "Orders bhejein", "Har order ka address aur quantity yahin; dispatch karke tracking number likhein."], ["card", "Payment bank mein", "Deliver hone wale orders ki raqam, eNeezam ka commission kaat kar, aap ke account mein."]].map(([icon, t, d]) => (
            <div key={t} style={{ display: "flex", gap: 10 }}><Icon name={icon} size={18} style={{ color: "var(--ne-accent)", marginTop: 2 }} /><div><b style={{ fontSize: 14 }}>{t}</b><p style={{ ...muted, fontSize: 12.5 }}>{d}</p></div></div>
          ))}
        </div>
        <form onSubmit={submit} style={{ ...card, display: "grid", gap: 12 }}>
          <div style={{ display: "flex", gap: 6 }}>
            {[["login", "Login"], ["signup", "Naya supplier account"]].map(([k, l]) => <button type="button" key={k} style={{ ...btn(mode === k), borderRadius: 999 }} onClick={() => { setMode(k); setError(""); }}>{l}</button>)}
          </div>
          {mode === "signup" && <label style={label}>Business ka naam<input style={input} required value={f.business_name} onChange={set("business_name")} /></label>}
          {mode === "signup" && <label style={label}>Mobile<input style={input} inputMode="tel" placeholder="03xxxxxxxxx" value={f.phone} onChange={set("phone")} /></label>}
          <label style={label}>Email<input style={input} type="email" autoComplete="username" required value={f.email} onChange={set("email")} /></label>
          <label style={label}>Password<input style={input} type="password" autoComplete={mode === "signup" ? "new-password" : "current-password"} minLength={mode === "signup" ? 8 : undefined} required value={f.password} onChange={set("password")} /></label>
          {mode === "signup" && <p style={{ ...muted, fontSize: 12 }}>eNeezam ka account pehle se hai? Wahi email aur password likhein. Account ke baad KYC (CNIC, bank) bharein; eNeezam approve karega, phir products list kar sakenge.</p>}
          {error && <div role="alert" style={{ color: "var(--ne-danger)", fontSize: 13 }}>{error}</div>}
          <button type="submit" style={btn(true)} disabled={busy}>{busy ? "..." : mode === "signup" ? "Account banayein" : "Login"}</button>
        </form>
      </div>
    </Shell>
  );
}

const FIELD_NAMES = { business_name: "Business ka naam", owner_name: "Owner ka naam", phone: "Mobile", city: "City", address: "Address", cnic: "CNIC number", bank_name: "Bank", account_title: "Account title", account_number: "Account number", iban: "IBAN", categories: "Categories", cnic_front: "CNIC saamne", cnic_back: "CNIC peeche" };

function Kyc({ me, onDone }) {
  const s = me.supplier;
  const [f, setF] = useState({ business_name: s.business_name || "", owner_name: s.owner_name || "", phone: s.phone || "", city: s.city || "", address: s.address || "", cnic: "", bank_name: s.bank_name || "", account_title: s.account_title || "", account_number: s.account_number || "", iban: s.iban || "", ntn: s.ntn || "", categories: s.categories || [] });
  const [files, setFiles] = useState({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = async (e) => {
    e.preventDefault();
    const fd = new FormData();
    for (const [k, v] of Object.entries(f)) if (k !== "categories") fd.append(k, v);
    for (const c of f.categories) fd.append("categories", c);
    if (files.front) fd.append("cnic_front", files.front);
    if (files.back) fd.append("cnic_back", files.back);
    setBusy(true); setError("");
    const r = await mkApi("supplier/kyc", fd);
    setBusy(false);
    if (r.error) { setError(r.field ? `${FIELD_NAMES[r.field] || r.field}: ${r.error}` : r.error); return; }
    onDone();
  };
  const field = (k, l, props = {}) => <label style={label}>{l}<input style={input} value={f[k]} onChange={set(k)} {...props} /></label>;
  return (
    <form onSubmit={submit} style={{ ...card, display: "grid", gap: 14 }}>
      <div><h2 style={{ margin: 0, fontSize: 19 }}>Supplier KYC</h2><p style={muted}>Yeh maloomat sirf eNeezam dekhta hai. Payment isi bank account mein aayegi.</p></div>
      {s.status === "rejected" && s.review_note && <div style={{ padding: 10, borderRadius: 10, border: "1px solid var(--ne-danger)", color: "var(--ne-danger)", fontSize: 13 }}>eNeezam ne wapas bheja: {s.review_note}</div>}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(240px,1fr))", gap: 12 }}>
        {field("business_name", "Business ka naam")}{field("owner_name", "Owner ka naam (CNIC wala)")}
        {field("phone", "Mobile", { inputMode: "tel", placeholder: "03xxxxxxxxx" })}{field("city", "City")}
        {field("cnic", s.has_front ? `CNIC number (${s.cnic || "saved"}; dobara likhein)` : "CNIC number", { inputMode: "numeric", placeholder: "35202-1234567-1" })}{field("ntn", "NTN (agar hai)")}
      </div>
      {field("address", "Warehouse / dukan ka poora address")}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(240px,1fr))", gap: 12 }}>
        {field("bank_name", "Bank")}{field("account_title", "Account title")}{field("account_number", "Account number", { inputMode: "numeric" })}{field("iban", "IBAN", { placeholder: "PK36HABB0000123456789012" })}
      </div>
      <div style={label}>Aap kya bechte hain (1 se 6)
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
          {me.categories.map((c) => {
            const on = f.categories.includes(c);
            return <button type="button" key={c} style={{ ...btn(on), padding: "6px 11px", fontSize: 12, borderRadius: 999 }} onClick={() => setF({ ...f, categories: on ? f.categories.filter((x) => x !== c) : [...f.categories, c].slice(0, 6) })}>{c}</button>;
          })}
        </div>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(240px,1fr))", gap: 12 }}>
        {["front", "back"].map((side) => (
          <label key={side} style={label}>CNIC {side === "front" ? "saamne" : "peeche"} ki tasveer {s[`has_${side}`] && <span style={{ ...muted, fontSize: 12 }}>(pehle lagi hai; nayi lagayein to badal jayegi)</span>}
            <input style={input} type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setFiles({ ...files, [side]: e.target.files?.[0] })} />
          </label>
        ))}
      </div>
      {error && <div role="alert" style={{ color: "var(--ne-danger)", fontSize: 13 }}>{error}</div>}
      <div><button type="submit" style={btn(true)} disabled={busy}>{busy ? "Bhej rahe hain..." : "KYC bhejein"}</button></div>
    </form>
  );
}

// ---------- products ----------
const emptyProduct = { id: null, title: "", description: "", category: "", unit: "piece", moq: 1, stock: "", weight_kg: "", status: "active", tiers: [{ min_qty: 1, price: "" }, { min_qty: "", price: "" }], images: [] };

function ProductForm({ me, product, onClose, onSaved }) {
  const [f, setF] = useState(() => ({ ...emptyProduct, ...product, tiers: product?.tiers?.length ? product.tiers.map((t) => ({ ...t })) : emptyProduct.tiers, stock: product?.stock ?? "", weight_kg: product?.weight_kg ?? "" }));
  const [keep, setKeep] = useState(product?.images || []);
  const [files, setFiles] = useState([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const setTier = (i, k, v) => setF({ ...f, tiers: f.tiers.map((t, j) => (j === i ? { ...t, [k]: v } : t)) });
  const previews = useMemo(() => files.map((x) => URL.createObjectURL(x)), [files]);
  useEffect(() => () => previews.forEach((u) => URL.revokeObjectURL(u)), [previews]);
  const save = async (e) => {
    e.preventDefault();
    const fd = new FormData();
    if (f.id) fd.append("id", f.id);
    for (const k of ["title", "description", "category", "unit", "moq", "stock", "weight_kg", "status"]) fd.append(k, f[k] ?? "");
    fd.append("tiers", JSON.stringify(f.tiers.filter((t) => String(t.min_qty).trim() !== "" && String(t.price).trim() !== "")));
    fd.append("keep_images", JSON.stringify(keep));
    for (const x of files) fd.append("images", x);
    setBusy(true); setError("");
    const r = await mkApi("supplier/product-save", fd);
    setBusy(false);
    if (r.error) { setError(r.error); return; }
    onSaved();
  };
  return (
    <form onSubmit={save} style={{ ...card, display: "grid", gap: 12, borderColor: "var(--ne-accent)" }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}><b style={{ fontSize: 16 }}>{f.id ? "Product badlein" : "Naya product"}</b><button type="button" style={btn(false)} onClick={onClose}>Band karein</button></div>
      <label style={label}>Naam<input style={input} required value={f.title} onChange={set("title")} /></label>
      <label style={label}>Tafseel (size, material, packing)<textarea style={{ ...input, minHeight: 80 }} value={f.description || ""} onChange={set("description")} /></label>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(160px,1fr))", gap: 10 }}>
        <label style={label}>Category<select style={input} value={f.category || ""} onChange={set("category")}><option value="">Chunein</option>{me.categories.map((c) => <option key={c}>{c}</option>)}</select></label>
        <label style={label}>Unit<select style={input} value={f.unit} onChange={set("unit")}>{me.units.map((u) => <option key={u}>{u}</option>)}</select></label>
        <label style={label}>Kam az kam order (MOQ)<input style={input} type="number" min="1" required value={f.moq} onChange={set("moq")} /></label>
        <label style={label}>Stock (khaali = bohat)<input style={input} type="number" min="0" value={f.stock} onChange={set("stock")} /></label>
        <label style={label}>Weight per unit (kg)<input style={input} type="number" min="0" step="0.01" value={f.weight_kg} onChange={set("weight_kg")} /></label>
        <label style={label}>Status<select style={input} value={f.status} onChange={set("status")}><option value="active">Live</option><option value="hidden">Chhupa hua</option></select></label>
      </div>
      <div style={{ display: "grid", gap: 6 }}>
        <b style={{ fontSize: 13 }}>Quantity ke hisaab se rate (per {f.unit})</b>
        <span style={{ ...muted, fontSize: 12 }}>Pehli row MOQ se shuru hoti hai. Zyada quantity par rate kam ya barabar rakhein.</span>
        {f.tiers.map((t, i) => (
          <div key={i} style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <span style={{ fontSize: 13, width: 70 }}>{i === 0 ? "MOQ se" : "Qty se"}</span>
            <input style={{ ...input, width: 120 }} type="number" min="1" placeholder="Quantity" disabled={i === 0} value={i === 0 ? f.moq : t.min_qty} onChange={(e) => setTier(i, "min_qty", e.target.value)} />
            <span style={{ fontSize: 13 }}>Rs.</span>
            <input style={{ ...input, width: 140 }} type="number" min="1" step="0.01" placeholder="Rate" value={t.price} onChange={(e) => setTier(i, "price", e.target.value)} />
            {i > 0 && <button type="button" style={btn(false, true)} onClick={() => setF({ ...f, tiers: f.tiers.filter((_, j) => j !== i) })}>Hatayein</button>}
          </div>
        ))}
        {f.tiers.length < 6 && <div><button type="button" style={btn(false)} onClick={() => setF({ ...f, tiers: [...f.tiers, { min_qty: "", price: "" }] })}>+ Rate ki row</button></div>}
      </div>
      <div style={{ display: "grid", gap: 6 }}>
        <b style={{ fontSize: 13 }}>Tasveerein (8 tak, 5 MB se kam)</b>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {keep.map((u) => <div key={u} style={{ position: "relative" }}><img src={u} alt="" width={84} height={84} style={{ objectFit: "cover", borderRadius: 10, border: "1px solid var(--ne-border)" }} /><button type="button" title="Hatayein" onClick={() => setKeep(keep.filter((x) => x !== u))} style={{ position: "absolute", top: 2, right: 2, border: "none", borderRadius: 999, background: "rgba(0,0,0,.6)", color: "#fff", cursor: "pointer", width: 22, height: 22 }}>×</button></div>)}
          {previews.map((u, i) => <div key={u} style={{ position: "relative" }}><img src={u} alt="" width={84} height={84} style={{ objectFit: "cover", borderRadius: 10, border: "1px dashed var(--ne-accent)" }} /><button type="button" title="Hatayein" onClick={() => setFiles(files.filter((_, j) => j !== i))} style={{ position: "absolute", top: 2, right: 2, border: "none", borderRadius: 999, background: "rgba(0,0,0,.6)", color: "#fff", cursor: "pointer", width: 22, height: 22 }}>×</button></div>)}
        </div>
        {keep.length + files.length < 8 && <input type="file" multiple accept="image/jpeg,image/png,image/webp" onChange={(e) => setFiles([...files, ...Array.from(e.target.files || [])].slice(0, 8 - keep.length))} />}
      </div>
      {error && <div role="alert" style={{ color: "var(--ne-danger)", fontSize: 13 }}>{error}</div>}
      <div><button type="submit" style={btn(true)} disabled={busy}>{busy ? "Save ho raha hai..." : "Save"}</button></div>
    </form>
  );
}

function Products({ me }) {
  const [list, setList] = useState(null);
  const [editing, setEditing] = useState(null);
  const [msg, setMsg] = useState("");
  const load = useCallback(async () => { const r = await mkApi("supplier/products"); if (r.error) setMsg(r.error); else setList(r.products); }, []);
  useEffect(() => { load(); }, [load]);
  const del = async (p) => {
    if (!window.confirm(`${p.title} hatayein?`)) return;
    const r = await mkApi("supplier/product-delete", { id: p.id });
    setMsg(r.error || (r.hidden ? "Is product ke orders hain, is liye chhupa diya (hataya nahi)." : "Hata diya."));
    load();
  };
  return (
    <div style={{ display: "grid", gap: 12 }}>
      {editing ? <ProductForm me={me} product={editing === "new" ? null : editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); setMsg("Save ho gaya."); load(); }} /> : <div><button style={btn(true)} onClick={() => setEditing("new")}><Icon name="plus" size={13} /> Naya product</button></div>}
      {msg && <div role="status" style={{ fontSize: 13 }}>{msg}</div>}
      {!list && <div style={card}>Load ho raha hai...</div>}
      {list && !list.length && !editing && <div style={card}><p style={muted}>Abhi koi product nahi. "Naya product" se pehla product lagayein.</p></div>}
      {list && list.length > 0 && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(230px,1fr))", gap: 12 }}>
          {list.map((p) => (
            <div key={p.id} style={{ ...card, padding: 12, display: "grid", gap: 8, opacity: p.status === "hidden" || p.admin_hidden ? 0.6 : 1 }}>
              {p.images?.[0] && <img src={p.images[0]} alt="" style={{ width: "100%", aspectRatio: "1", objectFit: "cover", borderRadius: 10 }} />}
              <b style={{ fontSize: 14 }}>{p.title}</b>
              <div style={{ fontSize: 12.5 }}>{p.tiers.map((t, i) => <div key={i}>{t.min_qty}{p.tiers[i + 1] ? `–${p.tiers[i + 1].min_qty - 1}` : "+"} {p.unit}: <b>{rs(t.price)}</b></div>)}</div>
              <span style={{ ...muted, fontSize: 12 }}>MOQ {p.moq} · Stock {p.stock ?? "—"} · {p.admin_hidden ? "eNeezam ne chhupaya" : p.status === "active" ? "Live" : "Chhupa hua"}</span>
              <div style={{ display: "flex", gap: 6 }}><button style={btn(false)} onClick={() => setEditing(p)}>Badlein</button><button style={btn(false, true)} onClick={() => del(p)}>Hatayein</button></div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

const ORDER_TABS = [["all", "Sab"], ["placed", "Naye"], ["confirmed", "Confirmed"], ["booked", "Booked"], ["dispatched", "Raste mein"], ["delivered", "Delivered"], ["returned", "Return"], ["cancelled", "Cancel"]];
const CANCEL_REASONS = ["Stock khatam", "Rate badal gaya", "Address / number ghalat", "Bhejna mumkin nahi"];
const when = (iso) => (iso ? new Date(iso).toLocaleString("en-PK", { day: "2-digit", month: "short", hour: "numeric", minute: "2-digit" }) : "");
const chip = (color, text) => <span style={{ fontSize: 11.5, fontWeight: 700, color, border: `1px solid ${color}`, borderRadius: 999, padding: "2px 8px", whiteSpace: "nowrap" }}>{text}</span>;

/** one order like the portal's order card: picture, number, step, customer, items, money and the next action */
function OrderCard({ o, busy, onConfirm, onCancel, onAwb }) {
  const [open, setOpen] = useState(false);
  const [cancel, setCancel] = useState(null); // null = closed, else the reason being written
  const parcels = o.parcels?.length ? o.parcels : [{ ship_name: o.ship_name, ship_phone: o.ship_phone, ship_address: o.ship_address, ship_city: o.ship_city, items: null }];
  const first = parcels[0];
  const img = o.items.find((it) => it.image)?.image;
  const pieces = o.items.reduce((a, it) => a + (Number(it.qty) || 0), 0);
  const unpaid = o.payment_method === "bank_transfer" && o.payment_status !== "paid";
  const booked = parcels.some((pc) => pc.package_code);
  return (
    <div style={{ ...card, padding: 14, display: "grid", gap: 10 }}>
      <div style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
        <div style={{ position: "relative", flex: "0 0 auto" }}>
          {img ? <img src={img} alt="" width={68} height={68} style={{ objectFit: "cover", borderRadius: 12, display: "block", border: "1px solid var(--ne-border)" }} /> : <div style={{ width: 68, height: 68, borderRadius: 12, background: "var(--ne-bg)", display: "grid", placeItems: "center" }}><Icon name="store" size={22} /></div>}
          {o.items.length > 1 && <span style={{ position: "absolute", right: -6, bottom: -6, background: "var(--ne-text)", color: "var(--ne-surface)", fontSize: 11, fontWeight: 800, borderRadius: 999, padding: "1px 6px" }}>+{o.items.length - 1}</span>}
        </div>
        <div style={{ flex: 1, minWidth: 0, display: "grid", gap: 4 }}>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <b style={{ fontSize: 16 }}>#{o.order_no}</b>
            {chip(STEP_COLOR[o.status] || "var(--ne-muted)", ORDER_STEPS[o.status] || o.status)}
            {chip(o.payment_status === "paid" ? "var(--ne-success)" : "var(--ne-muted)", o.payment_method === "cod" ? "COD" : PAY_STATUS[o.payment_status])}
            <span style={{ ...muted, fontSize: 12 }}>{when(o.created_at)}</span>
          </div>
          <div style={{ fontSize: 13.5, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{o.items.map((it) => `${it.title} × ${it.qty}`).join(" · ")}</div>
          <div style={{ ...muted, fontSize: 12.5 }}><b style={{ color: "var(--ne-text)" }}>{first.ship_name}</b> · {first.ship_city}{parcels.length > 1 ? ` · ${parcels.length} parcels` : ""} · {pieces} pieces</div>
        </div>
        <div style={{ textAlign: "right", flex: "0 0 auto" }}>
          <div style={{ fontSize: 11.5, color: "var(--ne-muted)" }}>Aap ko milega</div>
          <div style={{ fontSize: 17, fontWeight: 800 }}>{rs(o.supplier_amount)}</div>
          <div style={{ fontSize: 11.5, color: "var(--ne-muted)" }}>Maal {rs(o.subtotal)}</div>
        </div>
      </div>
      {parcels.some((pc) => pc.tracking_no) && (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {parcels.filter((pc) => pc.tracking_no).map((pc, i) => <span key={i} style={{ fontSize: 12, background: "var(--ne-bg)", borderRadius: 8, padding: "4px 8px" }}>NeX <b>{pc.tracking_no}</b>{pc.courier_status ? ` · ${pc.courier_status}` : ""}</span>)}
        </div>
      )}
      {o.status === "cancelled" && o.cancel_reason && <div style={{ ...muted, fontSize: 12.5 }}>Cancel ki wajah: {o.cancel_reason}</div>}
      {open && (
        <div style={{ display: "grid", gap: 8 }}>
          <div style={{ display: "grid", gap: 4 }}>{o.items.map((it, i) => <div key={i} style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13 }}>{it.image && <img src={it.image} alt="" width={36} height={36} style={{ objectFit: "cover", borderRadius: 6 }} />}<span>{it.title} × {it.qty} {it.unit} @ {rs(it.unit_price)}</span><b style={{ marginLeft: "auto" }}>{rs(it.line_total)}</b></div>)}</div>
          <div style={{ display: "flex", gap: 16, flexWrap: "wrap", fontSize: 13 }}><span>Maal {rs(o.subtotal)}</span><span>eNeezam commission {o.commission_pct}%: −{rs(o.commission)}</span><b>Aap ko milega {rs(o.supplier_amount)}</b></div>
          {parcels.map((pc, i) => (
            <div key={i} style={{ fontSize: 13, background: "var(--ne-bg)", borderRadius: 10, padding: 10, display: "grid", gap: 3 }}>
              <span>{parcels.length > 1 ? <b>Parcel {i + 1}: </b> : "Bhejna hai: "}<b>{pc.ship_name}</b> · {pc.ship_phone}</span>
              <span>{[pc.ship_address, pc.ship_subarea, pc.ship_area, pc.ship_city, pc.ship_province].filter(Boolean).join(", ")}</span>
              {pc.items && <span style={muted}>{pc.items.map((it) => `${it.title} × ${it.qty} ${it.unit || ""}`).join(" · ")}{pc.weight_kg ? ` · ${pc.weight_kg} kg` : ""}</span>}
            </div>
          ))}
          {o.note ? <div style={{ ...muted, fontSize: 13 }}>Reseller ka note: {o.note}</div> : null}
        </div>
      )}
      {cancel !== null && (
        <div style={{ display: "grid", gap: 6, background: "var(--ne-bg)", borderRadius: 10, padding: 10 }}>
          <b style={{ fontSize: 13 }}>Order #{o.order_no} cancel karne ki wajah</b>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>{CANCEL_REASONS.map((r) => <button key={r} type="button" style={{ ...btn(cancel === r), borderRadius: 999, padding: "5px 10px", fontSize: 12 }} onClick={() => setCancel(r)}>{r}</button>)}</div>
          <input style={input} placeholder="Ya apni wajah likhein" value={cancel} onChange={(e) => setCancel(e.target.value)} />
          <div style={{ display: "flex", gap: 6 }}>
            <button style={btn(false, true)} disabled={busy || cancel.trim().length < 3} onClick={() => onCancel(o, cancel.trim())}>Cancel kar dein</button>
            <button style={btn(false)} onClick={() => setCancel(null)}>Wapas</button>
          </div>
        </div>
      )}
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
        {o.status === "placed" && <button style={btn(true)} disabled={busy} onClick={() => onConfirm(o)}><Icon name="check" size={13} /> Confirm</button>}
        {(o.status === "confirmed" || (o.status === "booked" && parcels.some((pc) => !pc.package_code))) && (
          <button style={btn(true)} disabled={busy || unpaid} onClick={() => onAwb(o, true)} title={unpaid ? "Payment eNeezam ko milne ke baad" : ""}><Icon name="truck" size={13} /> {busy ? "Book ho raha hai..." : "Print AWB"}</button>
        )}
        {booked && !(o.status === "booked" && parcels.some((pc) => !pc.package_code)) && <button style={btn(false)} disabled={busy} onClick={() => onAwb(o, false)}><Icon name="printer" size={13} /> AWB print</button>}
        {["placed", "confirmed"].includes(o.status) && cancel === null && <button style={btn(false, true)} disabled={busy} onClick={() => setCancel("")}>Cancel</button>}
        <button style={{ ...btn(false), marginLeft: "auto" }} onClick={() => setOpen(!open)}>{open ? "Kam dikhayein" : "Details"}</button>
      </div>
      {o.status === "confirmed" && unpaid && <div style={{ ...muted, fontSize: 12.5 }}>Reseller ki payment eNeezam ko milte hi "Print AWB" khul jayega.</div>}
      {o.status === "confirmed" && !unpaid && <div style={{ ...muted, fontSize: 12.5 }}>"Print AWB" dabate hi parcel NeX par book hoga (pickup aap ke address se) aur AWB khul jayega.</div>}
    </div>
  );
}

function Orders() {
  const [list, setList] = useState(null);
  const [msg, setMsg] = useState("");
  const [tab, setTab] = useState("all");
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState("");
  const [awbs, setAwbs] = useState(null);
  const load = useCallback(async () => { const r = await mkApi("supplier/orders"); if (r.error) setMsg(r.error); else setList(r.orders); }, []);
  useEffect(() => { load(); }, [load]);
  const move = async (o, status, extra = {}) => {
    setBusy(o.id);
    const r = await mkApi("supplier/order-status", { order_id: o.id, status, ...extra });
    setBusy("");
    setMsg(r.error || `Order #${o.order_no}: ${ORDER_STEPS[status]}`);
    if (!r.error) { setTab(status); load(); }
  };
  const awb = async (o, book) => {
    const w = window.open("", "_blank"); // opened on the click, so the browser lets it open
    setBusy(o.id); setAwbs(null);
    const r = await mkApi(book ? "supplier/book" : "supplier/awb", { order_id: o.id });
    setBusy("");
    if (r.error) { w?.close(); setMsg(r.error); if (r.booked) load(); return; }
    const ok = r.awbs.filter((a) => a.url);
    if (ok.length && w) w.location.href = ok[0].url; else w?.close();
    setAwbs({ order_no: o.order_no, list: r.awbs });
    setMsg(book ? `Order #${o.order_no} NeX par book ho gaya.` : "");
    if (book) { setTab("booked"); load(); }
  };
  if (!list) return <div style={card}>{msg || "Load ho raha hai..."}</div>;
  const count = (k) => (k === "all" ? list.length : list.filter((o) => o.status === k).length);
  const term = q.trim().toLowerCase();
  const shown = list.filter((o) => (tab === "all" || o.status === tab) && (!term || String(o.order_no).includes(term) || [o.ship_name, o.ship_city, ...(o.parcels || []).flatMap((pc) => [pc.ship_name, pc.ship_city, pc.tracking_no]), ...o.items.map((it) => it.title)].filter(Boolean).join(" ").toLowerCase().includes(term)));
  return (
    <div style={{ display: "grid", gap: 10 }}>
      <div style={{ display: "flex", gap: 6, overflowX: "auto", paddingBottom: 2 }}>
        {ORDER_TABS.map(([k, l]) => <button key={k} style={{ ...btn(tab === k), borderRadius: 999, padding: "7px 12px" }} onClick={() => setTab(k)}>{l} <span style={{ opacity: 0.75 }}>{count(k)}</span></button>)}
      </div>
      <input style={{ ...input, maxWidth: 360 }} placeholder="Order number, naam, city, product ya tracking dhoondein" value={q} onChange={(e) => setQ(e.target.value)} />
      {msg && <div role="status" style={{ fontSize: 13 }}>{msg}</div>}
      {awbs && awbs.list.length > 0 && (
        <div style={{ ...card, padding: 12, display: "grid", gap: 4, fontSize: 13 }}>
          <b>Order #{awbs.order_no} ke AWB</b>
          {awbs.list.map((a) => <span key={a.parcel}>{awbs.list.length > 1 ? `Parcel ${a.parcel}: ` : ""}{a.url ? <a href={a.url} target="_blank" rel="noreferrer">AWB kholein{a.tracking_no ? ` (${a.tracking_no})` : ""}</a> : <span style={{ color: "var(--ne-danger)" }}>{a.error}</span>}</span>)}
        </div>
      )}
      {!list.length ? <div style={card}><p style={muted}>Abhi koi order nahi aaya.</p></div> : !shown.length ? <div style={card}><p style={muted}>Is tab mein koi order nahi.</p></div> : shown.map((o) => (
        <OrderCard key={o.id} o={o} busy={busy === o.id} onConfirm={(x) => move(x, "confirmed")} onCancel={(x, reason) => move(x, "cancelled", { reason })} onAwb={awb} />
      ))}
    </div>
  );
}

/** what the supplier gave at signup / KYC (pickup for NeX comes from here) */
function MyDetails({ me }) {
  const s = me.supplier;
  const rows = [
    ["Business ka naam", s.business_name], ["Store ka naam (resellers ko)", s.store_name || `Supplier ${String(s.id).slice(0, 6).toUpperCase()}`], ["Malik ka naam", s.owner_name],
    ["Email", s.email], ["Mobile", s.phone], ["City", s.city], ["Pickup address", s.address], ["CNIC", s.cnic], ["NTN", s.ntn],
    ["Categories", (s.categories || []).join(", ")], ["Bank", s.bank_name], ["Account title", s.account_title], ["Account number", s.account_number], ["IBAN", s.iban],
    ["Supplier ID", String(s.id).slice(0, 6).toUpperCase()], ["eNeezam commission", `${me.commission_pct}%`], ["Approve hua", s.reviewed_at ? day(s.reviewed_at) : "-"],
  ];
  return (
    <div style={{ ...card, display: "grid", gap: 12 }}>
      <div><h2 style={{ margin: "0 0 4px", fontSize: 18 }}>Meri details</h2><p style={muted}>Jo maloomat aap ne signup aur KYC par di thi. NeX parcel isi naam, mobile aur pickup address se uthata hai. Kuch badalna ho to eNeezam se rabta karein.</p></div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(240px,1fr))", gap: 10 }}>
        {rows.map(([l, v]) => <div key={l} style={{ background: "var(--ne-bg)", borderRadius: 10, padding: "9px 11px" }}><div style={{ fontSize: 11.5, color: "var(--ne-muted)" }}>{l}</div><div style={{ fontSize: 14, fontWeight: 600, wordBreak: "break-word" }}>{v || "-"}</div></div>)}
      </div>
    </div>
  );
}

function Payments() {
  const [d, setD] = useState(null);
  useEffect(() => { mkApi("supplier/payments").then(setD); }, []);
  if (!d) return <div style={card}>Load ho raha hai...</div>;
  if (d.error) return <div style={card}>{d.error}</div>;
  return (
    <div style={{ display: "grid", gap: 12 }}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))", gap: 12 }}>
        {[["Deliver orders ki kamai", d.earned], ["eNeezam ne bheja", d.paid], ["Baaqi", d.balance]].map(([l, v]) => <div key={l} style={{ ...card, padding: 14 }}><div style={{ fontSize: 12, color: "var(--ne-muted)" }}>{l}</div><div style={{ fontSize: 22, fontWeight: 800, marginTop: 4 }}>{rs(v)}</div></div>)}
      </div>
      <div style={card}>
        <b>eNeezam ki payments</b>
        {!d.payouts.length ? <p style={muted}>Abhi koi payment nahi.</p> : (
          <table style={{ width: "100%", borderCollapse: "collapse", marginTop: 8 }}><thead><tr>{["Tareekh", "Amount", "Reference", "Note"].map((h) => <th key={h} style={th}>{h}</th>)}</tr></thead>
            <tbody>{d.payouts.map((p, i) => <tr key={i}><td style={td}>{p.paid_on}</td><td style={td}>{rs(p.amount)}</td><td style={td}>{p.ref || "-"}</td><td style={td}>{p.note || "-"}</td></tr>)}</tbody></table>
        )}
      </div>
    </div>
  );
}

/** the store's public face on resellers.eneezam.com: name, tagline, logo, banner (business name, phone and bank stay private) */
function StoreSettings({ me, onSaved }) {
  const s = me.supplier;
  const [f, setF] = useState({ store_name: s.store_name || "", store_tagline: s.store_tagline || "" });
  const [files, setFiles] = useState({ logo: null, banner: null });
  const [remove, setRemove] = useState({ logo: false, banner: false });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const preview = useMemo(() => ({
    logo: files.logo ? URL.createObjectURL(files.logo) : remove.logo ? null : s.store_logo,
    banner: files.banner ? URL.createObjectURL(files.banner) : remove.banner ? null : s.store_banner,
  }), [files, remove, s.store_logo, s.store_banner]);
  const save = async (e) => {
    e.preventDefault();
    setBusy(true); setMsg("");
    const fd = new FormData();
    fd.append("store_name", f.store_name); fd.append("store_tagline", f.store_tagline);
    for (const k of ["logo", "banner"]) { if (files[k]) fd.append(k, files[k]); if (remove[k]) fd.append(`remove_${k}`, "1"); }
    const r = await mkApi("supplier/store-save", fd);
    setBusy(false);
    if (r.error) { setMsg(r.error); return; }
    setMsg("Store save ho gaya");
    setFiles({ logo: null, banner: null }); setRemove({ logo: false, banner: false });
    onSaved();
  };
  const ref = String(s.id).slice(0, 6).toUpperCase();
  const link = `https://resellers.eneezam.com/?m=store&id=${s.id}`;
  const pick = (k) => (e) => { const file = e.target.files?.[0] || null; setFiles((x) => ({ ...x, [k]: file })); setRemove((x) => ({ ...x, [k]: false })); };
  return (
    <form onSubmit={save} style={{ ...card, display: "grid", gap: 14 }}>
      <div>
        <h2 style={{ margin: "0 0 4px", fontSize: 19 }}>Mera store</h2>
        <p style={muted}>Resellers aap ke products ke saath yahi naam aur logo dekhte hain, aur aap ka poora store khol sakte hain. Business ka naam, phone, email aur bank kabhi nahi dikhta. Naam na rakhein to "Supplier {ref}" dikhega.</p>
      </div>
      <div style={{ borderRadius: 14, overflow: "hidden", border: "1px solid var(--ne-border)" }}>
        <div style={{ height: 110, background: preview.banner ? `center / cover url("${preview.banner}")` : "var(--ne-grad)" }} />
        <div style={{ display: "flex", gap: 12, alignItems: "flex-end", padding: "0 14px 12px", marginTop: -30 }}>
          <div style={{ width: 64, height: 64, borderRadius: 16, background: "var(--ne-surface)", border: "3px solid var(--ne-surface)", boxShadow: "0 2px 8px rgba(0,0,0,.15)", overflow: "hidden", display: "grid", placeItems: "center", fontWeight: 800, fontSize: 24, color: "#f4511e" }}>
            {preview.logo ? <img src={preview.logo} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : (f.store_name || "S").charAt(0).toUpperCase()}
          </div>
          <div><b style={{ fontSize: 16 }}>{f.store_name || `Supplier ${ref}`}</b>{f.store_tagline && <div style={{ ...muted, fontSize: 12 }}>{f.store_tagline}</div>}</div>
        </div>
      </div>
      <div style={{ display: "grid", gap: 10, gridTemplateColumns: "repeat(auto-fit,minmax(240px,1fr))" }}>
        <label style={label}>Store ka naam<input style={input} maxLength={60} placeholder="Jaise: Lahore Perfume House" value={f.store_name} onChange={(e) => setF({ ...f, store_name: e.target.value })} /></label>
        <label style={label}>Tagline (agar ho)<input style={input} maxLength={120} placeholder="Jaise: Original fragrances, wholesale rates" value={f.store_tagline} onChange={(e) => setF({ ...f, store_tagline: e.target.value })} /></label>
        <label style={label}>Logo (square, JPG / PNG / WebP, 5 MB tak)<input type="file" accept="image/jpeg,image/png,image/webp" onChange={pick("logo")} />{(s.store_logo || files.logo) && <button type="button" style={{ ...btn(false, true), justifySelf: "start", padding: "4px 9px", fontSize: 12 }} onClick={() => { setFiles((x) => ({ ...x, logo: null })); setRemove((x) => ({ ...x, logo: true })); }}>Logo hatayein</button>}</label>
        <label style={label}>Banner (chauri tasveer, jaise 1600 × 400)<input type="file" accept="image/jpeg,image/png,image/webp" onChange={pick("banner")} />{(s.store_banner || files.banner) && <button type="button" style={{ ...btn(false, true), justifySelf: "start", padding: "4px 9px", fontSize: 12 }} onClick={() => { setFiles((x) => ({ ...x, banner: null })); setRemove((x) => ({ ...x, banner: true })); }}>Banner hatayein</button>}</label>
      </div>
      <span style={{ ...muted, fontSize: 12 }}>Naam ya tagline mein phone number, email ya website nahi likh sakte: orders eNeezam ke zariye hi aate hain.</span>
      {msg && <div role="status" style={{ fontSize: 13, color: msg.includes("ho gaya") ? "var(--ne-success)" : "var(--ne-danger)" }}>{msg}</div>}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <button type="submit" style={btn(true)} disabled={busy}>{busy ? "Save ho raha hai..." : "Store save karein"}</button>
        {s.status === "approved" && <a href={link} target="_blank" rel="noopener noreferrer" style={{ ...btn(false), textDecoration: "none" }}><Icon name="link" size={13} /> Apna store dekhein</a>}
      </div>
    </form>
  );
}

export default function SupplierPortal() {
  const [session, setSession] = useState(undefined);
  const [me, setMe] = useState(null);
  const [tab, setTab] = useState("orders");
  const [pending, setPending] = useState(false); // sign-in / signup in progress on the Welcome form
  const [notice, setNotice] = useState("");
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);
  const load = useCallback(async () => {
    const r = await mkApi("supplier/me");
    // an account that is not a supplier is never let in: signed out again, "Account nahi mila"
    if (r.not_supplier) { await supabase.auth.signOut({ scope: 'local' }); setNotice("Account nahi mila. Supplier banne ke liye 'Naya supplier account' chunein."); setMe(null); return; }
    setMe(r);
  }, []);
  useEffect(() => { if (session && !pending) load(); }, [session, pending, load]);
  const signOut = async () => { await supabase.auth.signOut({ scope: 'local' }); setMe(null); };

  if (session === undefined) return <Shell><div style={card}>Load ho raha hai...</div></Shell>;
  if (!session || pending) return <Welcome key={notice} notice={notice} setPending={setPending} onReady={load} />;
  if (!me) return <Shell onSignOut={signOut}><div style={card}>Load ho raha hai...</div></Shell>;
  if (me.error) return <Shell onSignOut={signOut}><div style={card}><p style={muted}>{me.error}</p></div></Shell>;
  const s = me.supplier;
  return (
    <Shell onSignOut={signOut} name={s.business_name}>
      {(s.status === "kyc_pending" || s.status === "rejected") && <Kyc me={me} onDone={load} />}
      {s.status === "submitted" && <div style={card}><h2 style={{ margin: "0 0 6px", fontSize: 19 }}>KYC check ho rahi hai</h2><p style={muted}>eNeezam aap ki maloomat dekh raha hai. Approve hote hi yahan products lagane ka option khul jayega.</p></div>}
      {s.status === "suspended" && <div style={card}><p style={muted}>Aap ka supplier account rok diya gaya hai{s.review_note ? `: ${s.review_note}` : ""}. eNeezam se rabta karein.</p></div>}
      {s.status === "approved" && (
        <>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {[["orders", "Orders", "truck"], ["products", "Products", "store"], ["store", "Mera store", "shop"], ["payments", "Payments", "card"], ["details", "Meri details", "clipboard"]].map(([k, l, ic]) => <button key={k} style={{ ...btn(tab === k), borderRadius: 999 }} onClick={() => setTab(k)}><Icon name={ic} size={13} /> {l}</button>)}
            <span style={{ ...muted, alignSelf: "center", marginLeft: "auto", fontSize: 12 }}>eNeezam commission: {me.commission_pct}%</span>
          </div>
          {tab === "products" && <Products me={me} />}
          {tab === "store" && <StoreSettings key={`${me.supplier.store_name}|${me.supplier.store_logo}|${me.supplier.store_banner}`} me={me} onSaved={load} />}
          {tab === "orders" && <Orders />}
          {tab === "payments" && <Payments />}
          {tab === "details" && <MyDetails me={me} />}
        </>
      )}
    </Shell>
  );
}
