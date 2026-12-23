// Pieces shared by the brand's service page (ServiceSettings.jsx) and Master Dashboard > Services (ServicesAdmin.jsx).
import { useCallback, useEffect, useState } from "react";
import { SERVICE, svcApi, money, day, slabLabel, payWay } from "../../lib/svcApi";
import { mMuted, mBtn } from "../master/masterUi";

const th = { textAlign: "left", padding: "7px 8px", fontSize: 11, color: "var(--ne-muted)", borderBottom: "1px solid var(--ne-border)", whiteSpace: "nowrap" };
const td = { padding: "7px 8px", fontSize: 12.5, borderBottom: "1px solid var(--ne-border)", whiteSpace: "nowrap" };

export function Table({ head, rows, empty }) {
  if (!rows.length) return <p style={{ ...mMuted, margin: 0 }}>{empty}</p>;
  return (
    <div style={{ overflowX: "auto" }}>
      <table style={{ width: "100%", borderCollapse: "collapse", color: "var(--ne-text)" }}>
        <thead><tr>{head.map((h) => <th key={h} style={th}>{h}</th>)}</tr></thead>
        <tbody>{rows.map((r) => <tr key={r.key}>{r.cells.map((c, i) => <td key={i} style={td}>{c}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

export function Rates({ service, slabs }) {
  return <Table head={["Order ki cart value", `Fee / ${SERVICE[service].per}`]} rows={slabs.map((s, i) => ({ key: i, cells: [slabLabel(slabs, i), <b key="f">{money(s.fee)}</b>] }))} />;
}

export function Tiles({ items }) {
  return (
    <div style={{ display: "grid", gap: 8, gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))" }}>
      {items.map(([label, value, color]) => (
        <div key={label} style={{ border: "1px solid var(--ne-border)", borderRadius: 11, padding: "10px 12px", background: "var(--ne-surface)" }}>
          <div style={{ fontSize: 11, color: "var(--ne-muted)" }}>{label}</div>
          <div style={{ fontSize: 17, fontWeight: 800, color: color || "var(--ne-text)" }}>{value}</div>
        </div>
      ))}
    </div>
  );
}

/** every charged order, 100 at a time; `path` is "charges" (brand) or "admin/charges" */
export function Charges({ storeId, service, path, period }) {
  const [page, setPage] = useState(0);
  const [data, setData] = useState(null);
  const load = useCallback(() => svcApi(path, { store_id: storeId, service, page, period_start: period }), [path, storeId, service, page, period]);
  useEffect(() => {
    let alive = true;
    load().then((d) => { if (alive) setData(d); });
    return () => { alive = false; };
  }, [load]);
  if (!data) return <p style={{ ...mMuted, margin: 0 }}>Load ho raha hai...</p>;
  if (data.error) return <p role="alert" style={{ ...mMuted, margin: 0, color: "var(--ne-danger)" }}>{data.error}</p>;
  return (
    <div style={{ display: "grid", gap: 8 }}>
      <Table head={["Order", SERVICE[service].when, "Cart", "Fee"]} empty="Abhi koi order nahi gina gaya."
        rows={data.rows.map((r) => ({ key: r.order_id, cells: [r.order_no || r.order_id, day(r.event_at), money(r.cart), <b key="f">{money(r.fee)}</b>] }))} />
      {(page > 0 || data.more) && (
        <div style={{ display: "flex", gap: 8 }}>
          <button style={mBtn(false)} disabled={page === 0} onClick={() => setPage(page - 1)}>Naye</button>
          <button style={mBtn(false)} disabled={!data.more} onClick={() => setPage(page + 1)}>Purane</button>
        </div>
      )}
    </div>
  );
}

const PAY = { submitted: ["Check ho rahi hai", "var(--ne-warning)"], confirmed: ["Mil gayi", "var(--ne-success)"], rejected: ["Nahi mili", "var(--ne-danger)"] };
export function PayStatus({ status, method }) {
  return <b style={{ color: PAY[status][1] }}>{method === "nex" ? "Kat gayi" : PAY[status][0]}</b>;
}
export function Payments({ list }) {
  return <Table head={["Tareekh", "Zariya", "Raqam", "Reference", "Halat"]} empty="Abhi koi payment nahi."
    rows={list.map((p) => ({ key: p.id, cells: [day(p.paid_on || p.created_at), payWay(p), <b key="a">{money(p.amount)}</b>, p.ref || "-", <PayStatus key="s" status={p.status} method={p.method} />] }))} />;
}
