// A service's statements (Neezi Ads / CS Support): Sat-Tue closes on Tuesday, Wed-Fri on Friday. The brand reads them in
// Settings; the eNeezam owner marks a direct transfer as paid in Master Dashboard > Services. NeX ones turn paid with the NeX payment.
import { useState } from "react";
import Icon from "../Icon";
import { mMuted, mBtn, mInput } from "../master/masterUi";
import { Charges } from "./svcParts";
import { SERVICE, money, day, today } from "../../lib/svcApi";

const PER_PAGE = 8;
const STATUS = { open: ["Chal rahi hai", "var(--ne-accent)"], paid: ["Paid", "var(--ne-success)"], part: ["Kuch baqi", "var(--ne-warning)"], unpaid: ["Unpaid", "var(--ne-danger)"] };
const small = { ...mInput, padding: "7px 9px" };
const lab = { ...mMuted, display: "grid", gap: 4 };
const weekday = (d) => (new Date(`${d}T00:00:00Z`).getUTCDay() === 5 ? "Friday" : "Tuesday");
const short = (d) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { timeZone: "UTC", day: "numeric", month: "short" });

function MarkPaid({ s, busy, onPay }) {
  const [f, setF] = useState({ amount: String(s.balance), ref: "", paid_on: today() });
  return (
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "end" }}>
      <label style={lab}>Raqam<input style={{ ...small, width: 120 }} type="number" min={1} max={s.balance} step="0.01" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></label>
      <label style={lab}>Tareekh<input style={small} type="date" max={today()} value={f.paid_on} onChange={(e) => setF({ ...f, paid_on: e.target.value })} /></label>
      <label style={{ ...lab, flex: "1 1 160px" }}>Transaction ID (marzi ho to)<input style={small} maxLength={120} value={f.ref} onChange={(e) => setF({ ...f, ref: e.target.value })} /></label>
      <button style={mBtn(true)} disabled={busy || !(Number(f.amount) > 0) || Number(f.amount) > s.balance} onClick={() => onPay({ period_start: s.period_start, ...f, amount: Number(f.amount) })}>Paid mark karein</button>
    </div>
  );
}

function Statement({ s, storeId, service, payMode, path, busy, onPay }) {
  const [open, setOpen] = useState(false);
  const [paying, setPaying] = useState(false);
  const [label, color] = STATUS[s.status];
  const cell = (k, v, c) => <span style={{ flex: "1 1 70px" }}><span style={{ ...mMuted, fontSize: 11, display: "block" }}>{k}</span><b style={{ fontSize: 13, color: c || "var(--ne-text)" }}>{v}</b></span>;
  return (
    <div style={{ border: "1px solid var(--ne-border)", borderRadius: 12, background: "var(--ne-surface)" }}>
      <button onClick={() => setOpen(!open)} aria-expanded={open} style={{ all: "unset", boxSizing: "border-box", width: "100%", cursor: "pointer", padding: "11px 13px", display: "flex", gap: 14, flexWrap: "wrap", alignItems: "center", justifyContent: "space-between" }}>
        <span style={{ flex: "2 1 165px" }}><b style={{ fontSize: 13 }}>{short(s.period_start)} - {day(s.period_end)}</b><span style={{ ...mMuted, fontSize: 11, display: "block" }}>{s.open ? `${weekday(s.period_end)} ko close hogi` : `${weekday(s.period_end)} ko close hui`}</span></span>
        {cell("Orders", s.orders.toLocaleString("en-PK"))}{cell("Fee", money(s.fee))}{cell("Paid", money(s.paid))}{cell("Baqi", money(s.balance), s.balance > 0 && !s.open ? "var(--ne-warning)" : undefined)}
        <span style={{ display: "flex", gap: 10, alignItems: "center", justifyContent: "flex-end", flex: "0 0 125px" }}><b style={{ fontSize: 11.5, color, border: `1px solid ${color}`, borderRadius: 999, padding: "3px 9px", whiteSpace: "nowrap" }}>{label}</b><Icon name={open ? "chevronUp" : "chevronDown"} size={13} /></span>
      </button>
      {open && (
        <div style={{ borderTop: "1px solid var(--ne-border)", padding: 13, display: "grid", gap: 12 }}>
          {s.payments.map((p, i) => <div key={i} style={{ fontSize: 12.5 }}><Icon name="check" size={12} style={{ color: "var(--ne-success)" }} /> <b>{money(p.amount)}</b> {p.method === "nex" ? "NeX payment se kati" : "direct transfer"}{p.paid_on ? ` · ${day(p.paid_on)}` : ""}{p.ref ? ` · ${p.ref}` : ""}</div>)}
          {!s.open && s.balance > 0 && payMode === "nex" && <p style={{ ...mMuted, margin: 0 }}>Agli NeX payment se kategi. NeX payment paid hote hi yeh bhi Paid ho jayegi.</p>}
          {onPay && !s.open && s.balance > 0 && payMode === "direct" && (paying ? <MarkPaid s={s} busy={busy} onPay={onPay} /> : <div><button style={mBtn(true)} onClick={() => setPaying(true)}>Mark as paid</button></div>)}
          <Charges storeId={storeId} service={service} path={path} period={s.period_start} />
        </div>
      )}
    </div>
  );
}

/** `account` = { statements, due, running, advance } from the worker; `onPay` only for the eNeezam owner */
export default function Statements({ account, storeId, service, payMode, path, busy, onPay }) {
  const [page, setPage] = useState(0);
  const list = account?.statements || [];
  if (!list.length) return <p style={{ ...mMuted, margin: 0 }}>Abhi koi statement nahi. Pehla order {service === "ads" ? "deliver" : "book"} hote hi yahan ban jayegi.</p>;
  const pages = Math.ceil(list.length / PER_PAGE), at = Math.min(page, pages - 1);
  return (
    <div style={{ display: "grid", gap: 8 }}>
      <p style={{ ...mMuted, margin: 0 }}>Har statement Tuesday aur Friday ki raat ko close hoti hai. Order us statement mein aata hai jis din {SERVICE[service].when.toLowerCase()}.</p>
      {list.slice(at * PER_PAGE, (at + 1) * PER_PAGE).map((s) => <Statement key={`${s.period_start}-${s.status}-${s.paid}`} s={s} storeId={storeId} service={service} payMode={payMode} path={path} busy={busy} onPay={onPay} />)}
      {pages > 1 && <div style={{ display: "flex", gap: 8, alignItems: "center" }}><button style={mBtn(false)} disabled={at === 0} onClick={() => setPage(at - 1)}>Nayi</button><span style={mMuted}>{at + 1} / {pages}</span><button style={mBtn(false)} disabled={at === pages - 1} onClick={() => setPage(at + 1)}>Purani</button></div>}
    </div>
  );
}
