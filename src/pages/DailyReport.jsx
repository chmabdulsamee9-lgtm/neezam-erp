// /daily-report: the full report behind the evening notification (worker /notify/report). Today is worked out now, earlier days are
// as they were sent. For owners and admins, over all their stores.
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import Icon from "../components/Icon";
import { useLanguage } from "../i18n";
import { nexApi } from "../lib/nexApi";
import "./notify.css";

const rs = (n) => `${n < 0 ? "-" : ""}Rs ${Math.abs(Math.round(n)).toLocaleString("en-US")}`;
const dayName = (d, lang) => new Date(`${d}T00:00:00Z`).toLocaleDateString(lang === "en" ? "en-GB" : "en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

function Tile({ label, value, sub, tone }) {
  return <div className={`nt-tile ${tone || ""}`}><span>{label}</span><strong>{value}</strong>{sub && <small>{sub}</small>}</div>;
}
function Numbers({ t, L, whole }) {
  const diff = t.orders - t.y_orders, cpa = t.ads && t.orders ? t.ads / t.orders : null, hasMoney = t.ads != null || t.exp != null;
  return (
    <>
      <div className="nt-tiles">
        <Tile label="Orders" value={t.orders} sub={diff ? L(`Kal se ${Math.abs(diff)} ${diff > 0 ? "zyada" : "kam"}`, `${Math.abs(diff)} ${diff > 0 ? "more" : "fewer"} than yesterday`) : L("Kal jitne hi", "Same as yesterday")} />
        <Tile label="Sale" value={rs(t.sales)} />
        <Tile label={L("Confirm", "Confirmed")} value={t.confirmed} tone="good" />
        <Tile label="Pending" value={t.pending} tone={t.pending ? "warn" : ""} />
        <Tile label={L("Cancel", "Cancelled")} value={t.cancelled} />
      </div>
      {whole && <h2>Courier</h2>}
      <div className="nt-tiles">
        <Tile label={L("Book hue", "Booked")} value={t.booked} />
        <Tile label={L("Pickup hue", "Picked up")} value={t.picked} />
        <Tile label={L("Deliver hue", "Delivered")} value={t.delivered} sub={rs(t.delivered_rs)} tone="good" />
        <Tile label={L("Wapas aaye", "Returned")} value={t.returned} sub={rs(t.returned_rs)} tone={t.returned ? "bad" : ""} />
        {t.closed_n != null && <Tile label={L("Courier ne close kiye", "Closed by the courier")} value={t.closed_n} sub={rs(t.closed_rs || 0)} />}
      </div>
      {hasMoney && <>
        {whole && <h2>{L("Ads aur profit", "Ads and profit")}</h2>}
        <div className="nt-tiles">
          {t.ads != null && <Tile label={L("Ads aaj", "Ads today")} value={rs(t.ads)} sub={cpa ? L(`Ek order ${rs(cpa)} ka`, `${rs(cpa)} per order`) : ""} />}
          {t.ads24 != null && <Tile label={L("Ads 24 ghante", "Ads, 24 hours")} value={rs(t.ads24)} />}
          {t.exp != null && <Tile label={L("Aaj ke orders ka andazan", "Today's orders, expected")} value={rs(t.exp)} sub={t.exp < 0 ? L("nuqsan", "loss") : "profit"} tone={t.exp < 0 ? "bad" : "good"} />}
          {t.month != null && <Tile label={L("Is mahine ab tak", "This month so far")} value={rs(t.month)} sub={t.month < 0 ? L("nuqsan", "loss") : "profit"} tone={t.month < 0 ? "bad" : "good"} />}
          {t.due != null && <Tile label={L("Courier se aana baqi", "Courier still owes")} value={rs(t.due)} sub={L("is mahine ke parcel", "this month's parcels")} />}
        </div>
      </>}
    </>
  );
}

export default function DailyReport({ onOpenStore }) {
  const [lang] = useLanguage();
  const L = (ur, en) => (lang === "en" ? en : ur);
  const [day, setDay] = useState("");
  const [d, setD] = useState(null);
  const [error, setError] = useState("");
  const [open, setOpen] = useState("");
  const load = useCallback(async (which) => {
    const r = await nexApi("report", which ? { day: which } : {}, "notify");
    if (r.error) { setError(r.error); return; }
    setError(""); setD(r);
  }, []);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- the state is set after the request
  useEffect(() => { load(day); }, [load, day]);

  const today = d && (d.live ? d.day : null), days = d ? [...new Set([...(today ? [today] : []), ...d.days, ...(day ? [day] : [])])].sort().reverse() : [];
  const n = d?.data, noCost = (n?.stores || []).filter((s) => s.no_cost);
  return (
    <div className="nt nt-report">
      <div className="nt-head">
        <h1>{L("Roz ki report", "Daily report")}</h1>
        {days.length > 0 && <select value={d.live ? "" : d.day} aria-label={L("Din", "Day")} onChange={(e) => setDay(e.target.value)}>
          <option value="">{L("Aaj, abhi tak", "Today, so far")}</option>
          {days.filter((x) => x !== today || !d.live).map((x) => <option key={x} value={x}>{dayName(x, lang)}</option>)}
        </select>}
      </div>
      {error && <div className="nt-card nt-empty">{error} <button className="nt-plain" onClick={() => load(day)}>{L("Dobara", "Try again")}</button></div>}
      {!d && !error && <div className="nt-card nt-empty">{L("Hisaab ho raha hai…", "Working it out…")}</div>}
      {d && !n && <div className="nt-card nt-empty">{L("Is din ki report nahi bani.", "There is no report for this day.")}</div>}
      {n && <>
        <p className="nt-lead">{dayName(d.day, lang)}{d.at ? ` · ${new Date(d.at).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}` : ""}{n.total.exp != null ? ` · ${L("ads aur profit ek ghante tak purane ho sakte hain", "ads and profit can be up to an hour old")}` : ""}</p>
        <section className="nt-card"><h2>Orders</h2><Numbers t={n.total} L={L} whole /></section>
        {noCost.length > 0 && <p className="nt-hint"><Icon name="warning" size={13} /> {L("In stores mein kuch products ki cost nahi likhi, is liye profit poora sahi nahi", "Some products of these stores have no cost, so the profit is not exact")}: {noCost.map((s) => s.name).join(", ")}</p>}
        {n.stores.length > 1 && <section className="nt-card"><h2>{L("Har store", "Each store")}</h2>
          {n.stores.map((s) => (
            <div key={s.id} className="nt-shop">
              <button type="button" className="nt-shop-top" aria-expanded={open === s.id} onClick={() => setOpen(open === s.id ? "" : s.id)}>
                <strong>{s.name}</strong>
                <span>{L(`${s.orders} order`, `${s.orders} order${s.orders === 1 ? "" : "s"}`)} · {L(`${s.delivered} deliver`, `${s.delivered} delivered`)}{s.exp != null && s.orders > 0 && <b className={s.exp < 0 ? "bad" : "good"}> {rs(s.exp)}</b>}</span>
                <Icon name={open === s.id ? "chevronUp" : "chevronDown"} size={14} />
              </button>
              {open === s.id && <><Numbers t={s} L={L} /><button className="nt-plain" onClick={() => onOpenStore(s.id)}>{L("Is store ke orders kholein", "Open this store's orders")}</button></>}
            </div>
          ))}
        </section>}
      </>}
      <Link className="nt-link" to="/settings?section=notifications">{L("Report ka waqt aur cheezein badlein", "Change the time and what is in the report")}</Link>
    </div>
  );
}
