import { useState, useEffect } from "react";
import Icon from "../Icon";

const money = (n, cur) => `${cur === "PKR" ? "Rs" : cur} ${Math.round(Number(n) || 0).toLocaleString()}`;
const day = (d) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

// "You'll pay when" of Ads Manager: the balance, the amount at which Meta charges the card and the monthly bill date.
// Meta's API gives only the balance; the worker works the limit out from past card charges, the merchant can type both.
export default function MetaBilling({ call, account, T, reloadKey }) {
  const [b, setB] = useState(null);
  const [edit, setEdit] = useState(null); // { limit, bill_day }
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    (async () => {
      const { data: d } = await call("/meta-billing");
      if (alive) setB(d?.billing || null);
    })();
    return () => { alive = false; };
  }, [call, reloadKey]);

  if (!b || b.prepaid || b.balance === null) return null;
  const save = async (e) => {
    e.preventDefault();
    setSaving(true); setError("");
    const { data: d } = await call("/meta-billing", { save: edit });
    setSaving(false);
    if (d?.billing) { setB(d.billing); setEdit(null); return; }
    setError(T(d?.error === "invalid_limit" ? "payBadLimit" : d?.error === "invalid_day" ? "payBadDay" : "paySaveFailed"));
  };
  const high = b.pct !== null && b.pct >= 90;
  const unpaid = account.status === 3 || account.status === 9;
  const pay = `https://business.facebook.com/billing_hub/accounts/details?asset_id=${account.id}`;
  return (
    <div className={`ne-pay${high || unpaid ? " is-high" : ""}`}>
      <div className="ne-pay-top">
        <div className="ne-pay-part">
          <span>{T("payBalance")}</span>
          <strong>{money(b.balance, b.currency)}{b.limit !== null && <em> / {money(b.limit, b.currency)}</em>}</strong>
          <small>{b.limit === null ? T("payNoLimit") : b.limit_source === "manual" ? T("payAtLimit") : T("payAtLimitAuto")}</small>
        </div>
        <div className="ne-pay-part">
          <span>{T("payDate")}</span>
          <strong>{b.next_date ? day(b.next_date) : "—"}</strong>
          <small>{b.next_date ? T("payDateHint") : T("payNoDate")}</small>
        </div>
        <div className="ne-pay-btns">
          <button type="button" className="ne-acc-outline" onClick={() => { setError(""); setEdit(edit ? null : { limit: b.limit_source === "manual" ? String(b.limit) : "", bill_day: b.bill_day ? String(b.bill_day) : "" }); }}><Icon name="edit" size={13} /> {T("payEdit")}</button>
          <a href={pay} target="_blank" rel="noopener noreferrer" className="ne-acc-outline ne-pay-now">{T("payNow")}</a>
        </div>
      </div>
      {b.pct !== null && (
        <div className="ne-pay-bar" role="progressbar" aria-valuenow={Math.min(100, b.pct)} aria-valuemin={0} aria-valuemax={100} aria-label={T("payBalance")}>
          <i style={{ width: `${Math.min(100, b.pct)}%` }} /><b>{b.pct}%</b>
        </div>
      )}
      {(high || unpaid) && <p className="ne-pay-note"><Icon name="warning" size={14} /> <span>{T(unpaid ? "payUnpaid" : "payHigh")}</span></p>}
      {edit && (
        <form className="ne-pay-form" onSubmit={save}>
          <p>{T("payFormHint")}</p>
          <label>{T("payLimitLabel")}<input inputMode="decimal" value={edit.limit} placeholder={b.limit !== null ? String(Math.round(b.limit)) : "43364"} onChange={(e) => setEdit({ ...edit, limit: e.target.value })} /></label>
          <label>{T("payDayLabel")}<input inputMode="numeric" value={edit.bill_day} placeholder="3" onChange={(e) => setEdit({ ...edit, bill_day: e.target.value })} /></label>
          <button type="submit" className="ne-acc-primary" disabled={saving}>{saving ? T("loading") : T("paySave")}</button>
          {error && <span className="ne-pay-error">{error}</span>}
        </form>
      )}
    </div>
  );
}
