// Where a brand's service account starts (Master Dashboard > Services): a day or an order number, with the sum before saving.
import { useEffect, useState } from "react";
import { mMuted, mInput } from "../master/masterUi";
import { svcApi, money, day, today } from "../../lib/svcApi";

const small = { ...mInput, padding: "7px 9px" };

/** `value` = { by, value, ready }; ready turns true once the worker has found the day / order */
export default function StartPicker({ storeId, service, slabs, recount, value, onChange }) {
  const [res, setRes] = useState(null);
  const key = JSON.stringify([storeId, service, slabs, recount, value.by, value.value.trim()]);
  const typed = value.value.trim() !== "";
  useEffect(() => {
    if (!typed) return undefined;
    let alive = true;
    const t = setTimeout(async () => {
      const d = await svcApi("admin/start-preview", { store_id: storeId, service, slabs, recount, start: { by: value.by, value: value.value.trim() } });
      if (!alive) return;
      setRes({ key, ...d });
      onChange({ ...value, ready: !d.error });
    }, 600);
    return () => { alive = false; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- key holds every input
  }, [key]);
  const now = res?.key === key ? res : null;
  return (
    <div style={{ display: "grid", gap: 8 }}>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <select aria-label="Tareekh ya order number" style={{ ...small, width: "auto" }} value={value.by} onChange={(e) => onChange({ by: e.target.value, value: "", ready: false })}><option value="date">Tareekh se</option><option value="order">Order number se</option></select>
        {value.by === "date"
          ? <input aria-label="Shuru ki tareekh" style={{ ...small, width: "auto" }} type="date" max={today()} value={value.value} onChange={(e) => onChange({ ...value, value: e.target.value, ready: false })} />
          : <input aria-label="Pehla order number" style={{ ...small, width: 150 }} placeholder="Jaise 1201" maxLength={40} value={value.value} onChange={(e) => onChange({ ...value, value: e.target.value, ready: false })} />}
      </div>
      {typed && !now && <span style={mMuted}>Hisab lag raha hai...</span>}
      {now?.error && <span role="alert" style={{ ...mMuted, color: "var(--ne-danger)" }}>{now.error}</span>}
      {now && !now.error && (
        <div style={{ fontSize: 12.5, padding: "9px 11px", borderRadius: 10, border: "1px solid var(--ne-border)", background: "var(--ne-surface)", lineHeight: 1.6 }}>
          {now.order_no ? <>Order <b>{now.order_no}</b> ({day(now.from)}) se</> : <><b>{day(now.from)}</b> se</>}: <b>{now.orders.toLocaleString("en-PK")}</b> {service === "ads" ? "delivered" : "booked"} orders, fee <b>{money(now.charged)}</b><br />
          Mil chuki {money(now.paid)} · {now.balance < 0 ? <>Advance <b>{money(-now.balance)}</b></> : <>Baqi <b>{money(now.balance)}</b></>}
        </div>
      )}
    </div>
  );
}
