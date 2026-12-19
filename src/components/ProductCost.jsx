// The cost of one product variant on the Products page (Shopify and eNeezam products). It is the same cost the
// Profit/Loss page uses: saved by the worker (/profit/set-cost) in product_costs under the SKU, or under
// "title - variant" when there is no SKU. It stays in eNeezam and is never sent to Shopify or shown on the store.
import { useState } from "react";
import { costKey } from "../lib/productCosts";
import { useLanguage } from "../i18n";

const rs = (n) => `Rs ${Math.round(Number(n) || 0).toLocaleString()}`;
const input = { width: 110, padding: "6px 8px", borderRadius: 7, border: "1px solid var(--ne-border)", background: "var(--ne-bg)", color: "var(--ne-text)", fontSize: 12, boxSizing: "border-box", display: "block", marginTop: 3 };
const button = (primary) => ({ padding: "6px 12px", borderRadius: 7, border: primary ? "none" : "1px solid var(--ne-border)", background: primary ? "var(--ne-accent)" : "transparent", color: primary ? "#fff" : "var(--ne-text)", fontSize: 11.5, fontWeight: 700, cursor: "pointer" });

/** "Cost Rs 90 (packing Rs 10), edit" with the form under it. label: shown before it (the variant's name in a list) */
export default function ProductCost({ costs, sku, title, variant, price, label }) {
  const [lang] = useLanguage();
  const L = (ur, en) => (lang === "en" ? en : ur);
  const [f, setF] = useState(null);
  const [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const c = costs.costOf(sku, title, variant);
  const num = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value.replace(/[^\d.]/g, "") }));
  const packing = Number(f?.packing) || 0, total = (Number(f?.cost) || 0) + packing;
  const save = async () => {
    setBusy(true); setErr("");
    const e = await costs.saveCost({ key: costKey(sku, title, variant), ...f });
    setBusy(false);
    if (e) setErr(e); else setF(null);
  };
  return (
    <div style={{ fontSize: 11.5, color: "var(--ne-muted)" }}>
      {label && <span style={{ marginRight: 8 }}>{label}</span>}
      <span style={{ fontWeight: 700, color: "var(--ne-text)" }}>Cost: </span>
      {c ? <span style={{ color: "var(--ne-text)" }}>{rs(c.cost)}{c.packing ? ` (${rs(c.packing)} packing)` : ""}{Number(price) > 0 ? `, ${L("bachat", "margin")} ${rs(Number(price) - c.cost)}` : ""} </span> : null}
      <button type="button" aria-expanded={!!f} disabled={!costKey(sku, title, variant)} onClick={() => { setErr(""); setF(f ? null : c ? { cost: String(c.cost - c.packing), packing: String(c.packing), return_value: c.back == null ? "" : String(c.back) } : { cost: "", packing: "", return_value: "" }); }}
        style={{ border: "none", background: "none", padding: "2px 0", cursor: "pointer", fontSize: 11.5, fontWeight: 700, textDecoration: "underline", color: c ? "var(--ne-accent)" : "var(--ne-danger)" }}>{c ? L("Badlein", "Edit") : L("Cost add karein", "Add cost")}</button>
      {f && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "flex-end", marginTop: 8 }} onKeyDown={(e) => { if (e.key === "Enter" && e.target.tagName === "INPUT") { e.preventDefault(); if (f.cost !== "" && !busy) save(); } }}>
          <label>{L("Product ki cost", "Product cost")}<input autoFocus inputMode="decimal" value={f.cost} onChange={num("cost")} style={input} /></label>
          <label>Packing<input inputMode="decimal" value={f.packing} placeholder="0" onChange={num("packing")} style={input} /></label>
          <label>{L("Return pe kitna bachta hai", "Worth when returned")}<input inputMode="decimal" value={f.return_value} placeholder={String(total - packing)} onChange={num("return_value")} style={input} /></label>
          <button type="button" disabled={busy || f.cost === ""} onClick={save} style={{ ...button(true), opacity: busy || f.cost === "" ? 0.6 : 1 }}>{busy ? L("Save ho raha hai...", "Saving...") : L("Cost save karein", "Save cost")}</button>
          <button type="button" disabled={busy} onClick={() => setF(null)} style={button(false)}>{L("Band karein", "Close")}</button>
          <span style={{ flexBasis: "100%" }}>{L("Kul", "Total")} {rs(total)}. {c ? L("Nayi cost aaj se lagegi.", "A new cost applies from today.") : L("Purane orders pe bhi lagegi.", "Applies to past orders too.")} {L("Yeh sirf eNeezam ke Profit/Loss mein use hoti hai, Shopify ya store par nahi jati.", "Used only in eNeezam's Profit/Loss, never sent to Shopify or the store.")}</span>
        </div>
      )}
      {err && <div role="alert" style={{ color: "var(--ne-danger)", marginTop: 4 }}>{err}</div>}
    </div>
  );
}
