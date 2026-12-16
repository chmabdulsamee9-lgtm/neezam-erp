// Master Dashboard › Marketplace (eNeezam owner): supplier KYC (approve / reject / stop, CNIC pictures), commission,
// their products (hide), every order (payment screenshot, mark paid), supplier payouts and the marketplace settings.
// Data: worker market.js /mk/admin/*.
import { useCallback, useEffect, useState } from "react";
import Icon from "../components/Icon";
import { mkApi, rs, ORDER_STEPS, PAY_STATUS, STEP_COLOR, orderTax } from "../lib/marketApi";

const card = { background: "var(--ne-surface-2)", border: "1px solid var(--ne-border)", borderRadius: 14, padding: 16 };
const input = { padding: "8px 10px", borderRadius: 8, border: "1px solid var(--ne-border)", background: "var(--ne-surface)", color: "var(--ne-text)", fontSize: 13, boxSizing: "border-box" };
const btn = (primary, danger) => ({ background: primary ? "var(--ne-grad)" : "transparent", color: primary ? "#fff" : danger ? "var(--ne-danger)" : "var(--ne-text)", border: primary ? "none" : `1px solid ${danger ? "var(--ne-danger)" : "var(--ne-border)"}`, borderRadius: 9, padding: "7px 12px", fontSize: 12.5, fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap" });
const muted = { color: "var(--ne-muted)", fontSize: 12.5 };
const th = { textAlign: "left", fontSize: 11, color: "var(--ne-muted)", textTransform: "uppercase", padding: "6px 8px", borderBottom: "1px solid var(--ne-border)", whiteSpace: "nowrap" };
const td = { fontSize: 12.5, padding: "7px 8px", borderBottom: "1px solid var(--ne-border)", verticalAlign: "top" };
const STATUS = { kyc_pending: ["KYC baaqi", "var(--ne-muted)"], submitted: ["Check karein", "var(--ne-warning)"], approved: ["Approved", "var(--ne-success)"], rejected: ["Rejected", "var(--ne-danger)"], suspended: ["Ruka hua", "var(--ne-danger)"] };
const day = (iso) => (iso ? new Date(iso).toLocaleString("en-PK", { dateStyle: "medium", timeStyle: "short" }) : "-");

async function openFile(body, setMsg) {
  const w = window.open("", "_blank");
  const d = await mkApi("admin/file", body);
  if (d.error) { w?.close(); setMsg(d.error); } else if (w) w.location.href = d.url;
}

function SupplierCard({ s, reload, setMsg }) {
  const [open, setOpen] = useState(s.status === "submitted");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [products, setProducts] = useState(null);
  const [pay, setPay] = useState(null);
  const [payForm, setPayForm] = useState({ amount: "", paid_on: new Date().toISOString().slice(0, 10), ref: "" });
  const [pct, setPct] = useState(s.commission_pct ?? "");
  const call = async (path, body, ok) => {
    setBusy(true);
    const d = await mkApi(path, { supplier_id: s.id, ...body });
    setBusy(false);
    setMsg(d.error || ok);
    if (!d.error) reload();
    return !d.error;
  };
  const loadProducts = async () => { const d = await mkApi("admin/products", { supplier_id: s.id }); setProducts(d.products || []); };
  const loadPay = async () => setPay(await mkApi("admin/payouts", { supplier_id: s.id }));
  const [label, color] = STATUS[s.status];
  return (
    <div style={{ borderTop: "1px solid var(--ne-border)", paddingTop: 12, display: "grid", gap: 8 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap", cursor: "pointer" }} onClick={() => setOpen(!open)}>
        <div><b>{s.business_name}</b> <span style={muted}>· {s.email} · {s.city || "-"} · {s.products} products ({s.live} live)</span></div>
        <span style={{ fontWeight: 700, fontSize: 12, color }}>{label}</span>
      </div>
      {open && (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))", gap: 4, fontSize: 12.5 }}>
            <span>Owner: <b>{s.owner_name || "-"}</b></span><span>Mobile: <b>{s.phone || "-"}</b></span><span>CNIC: <b>{s.cnic || "-"}</b></span><span>NTN: <b>{s.ntn || "-"}</b></span>
            <span>Address: <b>{s.address || "-"}</b></span><span>Bank: <b>{s.bank_name || "-"}</b> {s.account_title ? `(${s.account_title})` : ""}</span><span>Account: <b>{s.account_number || "-"}</b></span><span>IBAN: <b>{s.iban || "-"}</b></span>
            <span>Categories: <b>{(s.categories || []).join(", ") || "-"}</b></span><span style={muted}>Signup {day(s.created_at)}</span>
          </div>
          {s.review_note && <span style={{ ...muted, color: "var(--ne-danger)" }}>Note: {s.review_note}</span>}
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {s.has_front && <button style={btn(false)} onClick={() => openFile({ kind: "front", supplier_id: s.id }, setMsg)}><Icon name="eye" size={12} /> CNIC saamne</button>}
            {s.has_back && <button style={btn(false)} onClick={() => openFile({ kind: "back", supplier_id: s.id }, setMsg)}><Icon name="eye" size={12} /> CNIC peeche</button>}
            {s.status !== "approved" && s.status !== "kyc_pending" && <button style={btn(true)} disabled={busy} onClick={() => window.confirm(`${s.business_name} ko approve karein? Is ke baad woh products laga sakenge.`) && call("admin/kyc-review", { action: "approve" }, "Approve ho gaya.")}>Approve</button>}
            <button style={btn(false)} onClick={() => { if (!products) loadProducts(); else setProducts(null); }}>{products ? "Products band" : "Products"}</button>
            <button style={btn(false)} onClick={() => { if (!pay) loadPay(); else setPay(null); }}>{pay ? "Payments band" : "Payments"}</button>
          </div>
          {s.status !== "kyc_pending" && (
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
              <input style={{ ...input, flex: 1, minWidth: 220 }} placeholder="Wajah (reject / rokne ke liye, supplier ko dikhegi)" value={note} onChange={(e) => setNote(e.target.value)} />
              {s.status !== "rejected" && s.status !== "approved" && <button style={btn(false, true)} disabled={busy || !note.trim()} onClick={() => call("admin/kyc-review", { action: "reject", note }, "Wapas bhej diya.")}>Reject</button>}
              {s.status === "approved" && <button style={btn(false, true)} disabled={busy || !note.trim()} onClick={() => call("admin/kyc-review", { action: "suspend", note }, "Supplier rok diya.")}>Rokein</button>}
              <span style={muted}>Commission %</span>
              <input style={{ ...input, width: 80 }} type="number" min="0" max="50" placeholder="default" value={pct} onChange={(e) => setPct(e.target.value)} />
              <button style={btn(false)} disabled={busy} onClick={() => call("admin/supplier-update", { commission_pct: pct }, "Commission save.")}>Save</button>
            </div>
          )}
          {products && (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(180px,1fr))", gap: 8 }}>
              {!products.length && <span style={muted}>Koi product nahi.</span>}
              {products.map((p) => (
                <div key={p.id} style={{ border: "1px solid var(--ne-border)", borderRadius: 10, padding: 8, display: "grid", gap: 4, opacity: p.admin_hidden ? 0.55 : 1 }}>
                  {p.images?.[0] && <img src={p.images[0]} alt="" style={{ width: "100%", aspectRatio: "1", objectFit: "cover", borderRadius: 8 }} />}
                  <b style={{ fontSize: 12.5 }}>{p.title}</b>
                  <span style={muted}>{p.tiers.map((t) => `${t.min_qty}+: ${rs(t.price)}`).join(" · ")}</span>
                  <button style={btn(false, !p.admin_hidden)} onClick={async () => { const d = await mkApi("admin/product-hide", { id: p.id, hidden: !p.admin_hidden }); setMsg(d.error || (p.admin_hidden ? "Dobara dikha diya." : "Chhupa diya.")); loadProducts(); }}>{p.admin_hidden ? "Dikhayein" : "Chhupayein"}</button>
                </div>
              ))}
            </div>
          )}
          {pay && !pay.error && (
            <div style={{ display: "grid", gap: 6, border: "1px solid var(--ne-border)", borderRadius: 10, padding: 10 }}>
              <div style={{ display: "flex", gap: 14, flexWrap: "wrap", fontSize: 13 }}><span>Deliver orders: <b>{rs(pay.earned)}</b></span><span>Bheja: <b>{rs(pay.paid)}</b></span><span>Baaqi: <b style={{ color: pay.balance > 0 ? "var(--ne-warning)" : "var(--ne-success)" }}>{rs(pay.balance)}</b></span></div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                <input style={{ ...input, width: 120 }} type="number" placeholder="Amount" value={payForm.amount} onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })} />
                <input style={input} type="date" value={payForm.paid_on} onChange={(e) => setPayForm({ ...payForm, paid_on: e.target.value })} />
                <input style={{ ...input, flex: 1, minWidth: 160 }} placeholder="Transaction ID" value={payForm.ref} onChange={(e) => setPayForm({ ...payForm, ref: e.target.value })} />
                <button style={btn(true)} disabled={busy || !(Number(payForm.amount) > 0)} onClick={async () => { if (await call("admin/payout", payForm, "Payment record ho gayi.")) { setPayForm({ ...payForm, amount: "", ref: "" }); loadPay(); } }}>Payment record karein</button>
              </div>
              {pay.payouts.map((p) => <span key={p.id} style={muted}>{p.paid_on} · {rs(p.amount)} · {p.ref || "-"}</span>)}
            </div>
          )}
        </>
      )}
    </div>
  );
}

function Suppliers({ data, reload, setMsg }) {
  const [filter, setFilter] = useState("all");
  const list = data.suppliers.filter((s) => filter === "all" || s.status === filter);
  const count = (k) => data.suppliers.filter((s) => s.status === k).length;
  return (
    <div style={{ ...card, display: "grid", gap: 10 }}>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        {[["all", `Sab (${data.suppliers.length})`], ["submitted", `Check karein (${count("submitted")})`], ["approved", `Approved (${count("approved")})`], ["kyc_pending", `KYC baaqi (${count("kyc_pending")})`], ["rejected", "Rejected"], ["suspended", "Ruke hue"]].map(([k, l]) => <button key={k} style={{ ...btn(filter === k), borderRadius: 999 }} onClick={() => setFilter(k)}>{l}</button>)}
      </div>
      {!list.length && <span style={muted}>Koi supplier nahi. Suppliers supplier.eneezam.com par signup karte hain.</span>}
      {list.map((s) => <SupplierCard key={s.id} s={s} reload={reload} setMsg={setMsg} />)}
    </div>
  );
}

function Orders({ setMsg }) {
  const [list, setList] = useState(null);
  const load = useCallback(async () => { const d = await mkApi("admin/orders"); if (d.error) setMsg(d.error); else setList(d.orders); }, [setMsg]);
  useEffect(() => { load(); }, [load]);
  const update = async (o, patch, ok) => { const d = await mkApi("admin/order-update", { order_id: o.id, ...patch }); setMsg(d.error || ok); if (!d.error) load(); };
  if (!list) return <div style={card}>Load ho raha hai...</div>;
  const totals = list.filter((o) => o.status !== "cancelled").reduce((a, o) => ({ sales: a.sales + Number(o.total), commission: a.commission + Number(o.commission) }), { sales: 0, commission: 0 });
  return (
    <div style={{ ...card, display: "grid", gap: 10 }}>
      <div style={{ display: "flex", gap: 16, flexWrap: "wrap", fontSize: 13 }}><span>Orders: <b>{list.length}</b></span><span>Sale: <b>{rs(totals.sales)}</b></span><span>eNeezam commission: <b style={{ color: "var(--ne-success)" }}>{rs(totals.commission)}</b></span></div>
      {!list.length ? <span style={muted}>Abhi koi order nahi.</span> : (
        <div style={{ overflowX: "auto" }}>
          <table style={{ borderCollapse: "collapse", width: "100%" }}>
            <thead><tr>{["Order", "Supplier", "Reseller", "Items", "Total", "Commission", "Payment", "Status", ""].map((h) => <th key={h} style={th}>{h}</th>)}</tr></thead>
            <tbody>{list.map((o) => (
              <tr key={o.id}>
                <td style={td}><b>#{o.order_no}</b><div style={muted}>{day(o.created_at)}</div></td>
                <td style={td}>{o.mk_suppliers?.business_name || "-"}</td>
                <td style={td}>{o.reseller_email || "-"}<div style={muted}>{o.parcels?.length > 1 ? `${o.parcels.length} parcels: ${[...new Set(o.parcels.map((pc) => pc.ship_city))].join(", ")}` : `${o.ship_name} · ${o.ship_city} · ${o.ship_phone}`}</div></td>
                <td style={td}>{o.items.map((it, i) => <div key={i}>{it.title} × {it.qty}</div>)}</td>
                <td style={td}>{rs(o.total)}{Number(o.shipping_fee) > 0 && <div style={muted}>Maal {rs(o.subtotal)} · Delivery {rs(o.shipping_fee)}{(o.parcels || []).some((pc) => pc.nex_cost != null) ? ` (NeX ${rs((o.parcels || []).reduce((a, pc) => a + (Number(pc.nex_cost) || 0), 0))})` : ""} · Tax {rs(orderTax(o))}</div>}</td>
                <td style={td}>{rs(o.commission)} <span style={muted}>({o.commission_pct}%)</span></td>
                <td style={td}>{o.payment_method === "cod" ? "COD · " : ""}{PAY_STATUS[o.payment_status]}{o.has_proof && <div><button style={{ ...btn(false), padding: "3px 8px", fontSize: 11.5 }} onClick={() => openFile({ kind: "proof", order_id: o.id }, setMsg)}>Screenshot</button></div>}</td>
                <td style={td}><span style={{ color: STEP_COLOR[o.status], fontWeight: 700 }}>{ORDER_STEPS[o.status]}</span>{o.cancel_reason && <div style={muted}>Wajah: {o.cancel_reason}</div>}{(o.parcels || []).filter((pc) => pc.tracking_no).map((pc) => <div key={pc.tracking_no} style={muted}>NeX {pc.tracking_no}{pc.courier_status ? ` · ${pc.courier_status}` : ""}</div>)}</td>
                <td style={td}>
                  <div style={{ display: "grid", gap: 4 }}>
                    {o.payment_status !== "paid" && <button style={{ ...btn(true), padding: "4px 9px" }} onClick={() => window.confirm(`Order #${o.order_no} ki payment (${rs(o.total)}) mil gayi?`) && update(o, { payment_status: "paid" }, "Paid mark ho gaya.")}>Paid</button>}
                    {["placed", "confirmed"].includes(o.status) && <button style={{ ...btn(false, true), padding: "4px 9px" }} onClick={() => window.confirm(`Order #${o.order_no} cancel karein?`) && update(o, { status: "cancelled" }, "Cancel ho gaya.")}>Cancel</button>}
                  </div>
                </td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/** what a parcel costs on the NeX default card (shipping + fuel + VAT) and what the reseller pays with eNeezam's margin (same as the worker) */
function feeOf(row, kg, markup, fixed) {
  const n = (v) => Number(v) || 0;
  const steps = Math.max(0, Math.ceil((kg - 0.5) / 0.5 - 1e-9));
  const shipping = n(row?.base_fee) + steps * n(row?.extra_half_kg);
  const cost = shipping + (shipping * n(row?.fuel_pct)) / 100 + (shipping * n(row?.vat_pct)) / 100;
  return { cost: Math.round(cost), fee: Math.max(0, Math.round(cost * (1 + n(markup) / 100) + n(fixed))) };
}

function Settings({ data, reload, setMsg }) {
  const st = data.settings;
  const [f, setF] = useState({ commission_pct: st.commission_pct ?? 10, delivery_markup_pct: st.delivery_markup_pct ?? 0, delivery_fixed_rs: st.delivery_fixed_rs ?? 0, ecommerce_tax_pct: st.ecommerce_tax_pct ?? 4, collect_tax: st.collect_tax !== false, bank_name: st.bank_name || "", account_title: st.account_title || "", account_number: st.account_number || "", iban: st.iban || "" });
  const save = async () => { const d = await mkApi("admin/settings", f); setMsg(d.error || "Settings save."); if (!d.error) reload(); };
  const rows = (data.nex_card || []).filter((r) => !r.missing);
  const kgs = [0.5, 1, 2];
  const money = (v) => <span style={{ color: v < 0 ? "var(--ne-danger)" : v > 0 ? "var(--ne-success)" : "var(--ne-muted)", fontWeight: 700 }}>{v > 0 ? "+" : ""}{rs(v)}</span>;
  return (
    <div style={{ display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fit,minmax(340px,1fr))", alignItems: "start" }}>
      <div style={{ ...card, display: "grid", gap: 10 }}>
        <b>Marketplace settings</b>
        <label style={{ ...muted, display: "grid", gap: 4 }}>eNeezam commission % (supplier ke maal se; supplier par alag bhi lag sakta hai)<input style={input} type="number" min="0" max="50" value={f.commission_pct} onChange={(e) => setF({ ...f, commission_pct: e.target.value })} /></label>
        <b style={{ marginTop: 6 }}>Delivery (resellers ke liye)</b>
        <span style={{ ...muted, fontSize: 12 }}>Reseller ko delivery ek hi raqam mein dikhti hai: NeX default rate (region aur weight se) + fuel + VAT, phir eNeezam ka margin. Rate card: Master Dashboard › NeX.</span>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
          <label style={{ ...muted, display: "grid", gap: 4 }}>Margin % NeX rate par (minus = eNeezam loss uthaye)<input style={input} type="number" min="-100" max="500" value={f.delivery_markup_pct} onChange={(e) => setF({ ...f, delivery_markup_pct: e.target.value })} /></label>
          <label style={{ ...muted, display: "grid", gap: 4 }}>Har parcel par Rs (+ zyada, − kam)<input style={input} type="number" min="-5000" max="5000" value={f.delivery_fixed_rs} onChange={(e) => setF({ ...f, delivery_fixed_rs: e.target.value })} /></label>
        </div>
        <span style={{ ...muted, fontSize: 12 }}>Misaal: 0 aur 0 = reseller wahi deta hai jo NeX ka rate hai. −100% = delivery muft (poora kharcha eNeezam). Delivery kabhi 0 se kam nahi hoti.</span>
        <b style={{ marginTop: 6 }}>Tax</b>
        <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13 }}><input type="checkbox" checked={f.collect_tax} onChange={(e) => setF({ ...f, collect_tax: e.target.checked })} /> Reseller se e-commerce tax lena hai</label>
        <label style={{ ...muted, display: "grid", gap: 4 }}>E-commerce tax % (maal ki raqam par)<input style={input} type="number" min="0" max="100" step="0.01" disabled={!f.collect_tax} value={f.ecommerce_tax_pct} onChange={(e) => setF({ ...f, ecommerce_tax_pct: e.target.value })} /></label>
        <span style={muted}>Resellers is account mein payment bhejte hain:</span>
        {[["bank_name", "Bank"], ["account_title", "Account title"], ["account_number", "Account number"], ["iban", "IBAN"]].map(([k, l]) => <label key={k} style={{ ...muted, display: "grid", gap: 4 }}>{l}<input style={input} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></label>)}
        <div><button style={btn(true)} onClick={save}>Save</button></div>
      </div>
      <div style={{ ...card, display: "grid", gap: 8 }}>
        <b>In settings se delivery kitni banegi</b>
        <span style={{ ...muted, fontSize: 12 }}>Har region, har weight: NeX ka kharcha (rate + fuel + VAT) → reseller kitna dega → eNeezam ka nafa / nuqsan. Save se pehle yahin dekh lein.</span>
        {!rows.length ? <span style={muted}>NeX default rate card nahi mila.</span> : (
          <div style={{ overflowX: "auto" }}>
            <table style={{ borderCollapse: "collapse", width: "100%" }}>
              <thead><tr><th style={th}>Region</th>{kgs.map((k) => <th key={k} style={th}>{k} kg</th>)}</tr></thead>
              <tbody>{rows.map((r) => (
                <tr key={r.region}>
                  <td style={td}><b>{r.region}</b></td>
                  {kgs.map((k) => { const x = feeOf(r, k, f.delivery_markup_pct, f.delivery_fixed_rs); return <td key={k} style={td}>{rs(x.cost)} → <b>{rs(x.fee)}</b><div>{money(x.fee - x.cost)}</div></td>; })}
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

export default function MarketAdmin({ onExit }) {
  const [data, setData] = useState(null);
  const [msg, setMsg] = useState("");
  const [tab, setTab] = useState("suppliers");
  const load = useCallback(async () => { const d = await mkApi("admin/overview"); if (d.error) setMsg(d.error); else setData(d); }, []);
  useEffect(() => { load(); }, [load]);
  const waiting = data?.suppliers.filter((s) => s.status === "submitted").length || 0;
  return (
    <div className="ne-app-shell ne-master" style={{ height: "100%", overflow: "auto" }}>
      <div style={{ padding: "20px 20px 50px", maxWidth: 1200, margin: "0 auto", display: "grid", gap: 14 }}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
          <div><h1 style={{ margin: 0, fontSize: 20, fontWeight: 800 }}>Marketplace</h1><p style={{ ...muted, margin: "2px 0 0" }}>Suppliers (supplier.eneezam.com) ka maal, resellers (resellers.eneezam.com aur ERP › Wholesale) ke orders.</p></div>
          <div style={{ display: "flex", gap: 6 }}>
            <a style={{ ...btn(false), textDecoration: "none" }} href="https://supplier.eneezam.com" target="_blank" rel="noreferrer">Supplier site</a>
            <a style={{ ...btn(false), textDecoration: "none" }} href="https://resellers.eneezam.com" target="_blank" rel="noreferrer">Reseller site</a>
            <button style={btn(false)} onClick={onExit}>Master Dashboard</button>
          </div>
        </div>
        <div style={{ display: "flex", gap: 6 }}>
          {[["suppliers", `Suppliers${waiting ? ` (${waiting} check karein)` : ""}`], ["orders", "Orders"], ["settings", "Settings"]].map(([k, l]) => <button key={k} style={{ ...btn(tab === k), borderRadius: 999 }} onClick={() => setTab(k)}>{l}</button>)}
        </div>
        {msg && <div role="status" style={{ ...card, padding: 10, fontSize: 13 }}>{msg}</div>}
        {!data && !msg && <div style={card}>Load ho raha hai...</div>}
        {data && tab === "suppliers" && <Suppliers data={data} reload={load} setMsg={setMsg} />}
        {tab === "orders" && <Orders setMsg={setMsg} />}
        {data && tab === "settings" && <Settings data={data} reload={load} setMsg={setMsg} />}
      </div>
    </div>
  );
}
