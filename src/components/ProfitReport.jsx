import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import PhoneTabs from "./PhoneTabs";
import { MOBILE_MAX_PX } from "../lib/mobile";
import { supabase } from "../supabase";
import { workerFetch } from "../lib/storeApi";
import { prepare, summarize, periodsOf, shift } from "../lib/profitCalc";
import { downloadProfitExcel } from "../lib/profitExcel";
import { useLanguage } from "../i18n";
import { SkelTable } from "./Skeletons";
import Overview from "./profit/Overview";
import { Periods, Products, Returns, Ads, Expenses } from "./profit/Tables";
import Statement from "./profit/Statement";
import ExpenseForm from "./profit/ExpenseForm";
import { rs, periodName, dayName } from "./profit/bits";
import "./ProfitReport.css";

// Profit / Loss (user 2026-12-19): the worker's /profit/data gives every order and the ads per day once; every week, month, courier
// statement, product and order is worked out here (lib/profitCalc.js), so changing the period needs no new load.

const KINDS = [["month", "Mahina", "Month"], ["week", "Hafta", "Week"], ["statement", "Statement", "Statement"], ["custom", "Custom", "Custom"]];
const QUICK = [["today", "Aaj", "Today"], ["yesterday", "Kal", "Yesterday"], ["7", "7 din", "7 days"], ["30", "30 din", "30 days"], ["life", "Lifetime", "Lifetime"], ["dates", "Tareekh chunein", "Pick dates"]];

export default function ProfitReport({ storeId, storeName, cfUrl }) {
  const [lang] = useLanguage();
  const L = (ur, en) => (lang === "en" ? en : ur);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [kind, setKind] = useState("month");
  const [picked, setPicked] = useState({}); // kind -> first day of the chosen period
  const [quick, setQuick] = useState("30");
  const [dates, setDates] = useState({ from: "", to: "" });
  const [tab, setTab] = useState("overview");
  const [missingFirst, setMissingFirst] = useState(0);
  const [form, setForm] = useState(null); // the open expense form: { rule } to change one, {} for a new one
  const phone = window.innerWidth <= MOBILE_MAX_PX;
  const turn = useRef(0);
  const whole = useRef(false);

  const call = useCallback((path, body) => workerFetch(cfUrl, path, { method: "POST", body: JSON.stringify({ store_id: storeId, ...body }) }), [cfUrl, storeId]);
  const load = useCallback(async (fresh) => {
    if (!storeId) return;
    const mine = ++turn.current;
    setLoading(true); setError("");
    // a long ad history is filled by the worker over a few calls (ads.complete)
    for (let i = 0; i < 8; i++) {
      const { data: d } = await call("/profit/data", { fresh: fresh === true && i === 0, lifetime: whole.current });
      if (mine !== turn.current) return;
      if (!d?.orders && i === 0) { await new Promise((r) => setTimeout(r, 1500)); continue; } // once more before saying so
      if (!d?.orders) { setError(d?.error || "Network error"); break; }
      setData(d);
      if (d.ads.complete) break;
    }
    setLoading(false);
  }, [call, storeId]);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load(false); }, [load]);

  const p = useMemo(() => (data ? prepare(data) : null), [data]);
  const basis = kind === "statement" ? "statement" : "order";
  const list = useMemo(() => (p && kind !== "custom" ? periodsOf(kind, p.from, p.today) : []), [p, kind]);
  const rows = useMemo(() => (p ? list.map((x) => summarize(p, { ...x, basis })) : []), [p, list, basis]);
  const all = useMemo(() => (p && list.length > 1 ? summarize(p, { from: list.at(-1).from, to: list[0].to, basis }) : null), [p, list, basis]);
  // without a choice: the newest period with anything in it (a store that stopped selling does not open on an empty page)
  const chosen = list.findIndex((x) => x.from === picked[kind]);
  const idx = chosen >= 0 ? chosen : Math.max(0, rows.findIndex((r) => r.total.orders || r.total.ads || r.total.other));
  const range = useMemo(() => {
    if (!p) return null;
    if (kind !== "custom") return list[idx] || null;
    const t = p.today;
    if (quick === "today") return { from: t, to: t };
    if (quick === "yesterday") return { from: shift(t, -1), to: shift(t, -1) };
    if (quick === "life") return { from: p.from, to: t };
    if (quick === "dates") return dates.from && dates.to && dates.from <= dates.to ? dates : null;
    return { from: shift(t, 1 - Number(quick)), to: t };
  }, [p, kind, list, idx, quick, dates]);
  const s = useMemo(() => (p && range ? summarize(p, { ...range, basis }) : null), [p, range, basis]);
  const prev = rows[idx + 1] || null;
  const trend = useMemo(() => {
    const end = Math.max(0, Math.min(idx, rows.length - 8));
    return rows.slice(end, end + 8).map((r) => ({ from: r.from, to: r.to, profit: r.total.profit.real })).reverse();
  }, [rows, idx]);

  // the page starts with the last 7 months; older days load the whole history
  const needAll = !!data && !data.all && kind === "custom" && (quick === "life" || (!!range && range.from < data.from));
  useEffect(() => {
    if (!needAll || whole.current) return;
    whole.current = true;
    load(false);
  }, [needAll, load]);

  const pick = (x) => { setPicked((o) => ({ ...o, [kind]: x.from })); setTab("overview"); };
  const saveCost = async (body) => {
    const { data: d } = await call("/profit/set-cost", body);
    if (!d?.ok) return d?.error || "Network error";
    load(false);
    return null;
  };
  const saveExpense = async (body) => {
    const { data: d } = await call("/profit/expense-save", body);
    if (!d?.ok) return d?.error || "Network error";
    setForm(null); load(false);
    return null;
  };
  // one with a rule is the worker's; those typed before them are in the old table
  const removeExpense = async (e) => {
    if (e.per) { const { data: d } = await call("/profit/expense-delete", { id: e.id }); if (!d?.ok) return setError(d?.error || "Network error"); }
    else { const { error: x } = await supabase.from("expenses").delete().eq("id", e.id).eq("store_id", storeId); if (x) return setError(x.message); }
    load(false);
  };
  const excel = async () => {
    setBusy("excel");
    try { await downloadProfitExcel(p, s, storeName); } catch (e) { setError(String(e.message)); }
    setBusy("");
  };

  const ads = data?.ads, notes = [];
  if (s) {
    if (ads.error === "currency") notes.push(L(`Ad account ${ads.currency} mein hai, is liye ads ka kharcha shamil nahi.`, `The ad account is in ${ads.currency}, so ad spend is not included.`));
    else if (ads.error) notes.push(L(`Meta se naya kharcha nahi aa saka: ${ads.error}`, `New ad spend could not be read from Meta: ${ads.error}`));
    if (!ads.connected && !ads.shared.length) notes.push(L("Is store ka Meta ad account connect nahi, is liye ads ka kharcha khud nahi aata. Kharcha add karein mein \"Ek raqam\" chun kar likh dein.", "No Meta ad account is connected, so ad spend is not read. Enter it with Add expense as one amount."));
    for (const x of ads.shared) if (x.error) notes.push(L(`${x.store} ke ad account se is store ke ads ka kharcha nahi aa saka: ${x.error}`, `This store's ads in the ad account of ${x.store} could not be read: ${x.error}`));
    if (ads.hidden) notes.push(L("Is store ke kuch ads doosre store ke ad account se chalte hain jiska Profit/Loss aap nahi dekh sakte, wo kharcha shamil nahi.", "Some ads of this store run from another store's ad account that you cannot see, so that spend is not included."));
    if (s.typed > 0 && !s.typed_counted) notes.push(L(`Haath se likha ad spend ${rs(s.typed)} nahi gina, kyunke Meta ka asal kharcha lag raha hai.`, `Ad spend typed by hand (${rs(s.typed)}) is not counted because Meta's real spend is used.`));
    if (s.foreign > 0) notes.push(L(`Isi ad account se ${rs(s.foreign)} kisi aur store ke ads pe lage, yahan nahi gine.`, `${rs(s.foreign)} of this ad account went to another store's ads and is not counted here.`));
    if (data.rates_empty.dex) notes.push(L("DEX ka rate card khaali hai, courier charges kam lag sakte hain.", "The DEX rate card is empty, so courier charges may be too low."));
    else if (!data.card_fuel && !data.settings.dex_fuel_pct && data.orders.some((o) => o.ship && o.courier !== "NeX")) notes.push(L("DEX fuel abhi shamil nahi. Agar DEX aap se fuel leta hai to DEX ke rate card mein uska % likh dein.", "DEX fuel is not included. If DEX charges you fuel, enter its % in the DEX rate card."));
  }
  const tabs = [["overview", L("Khulasa", "Overview")], ["statement", L("Order statement", "Order statement")], ...(kind === "custom" ? [] : [["periods", kind === "month" ? L("Sab mahine", "All months") : kind === "week" ? L("Sab hafte", "All weeks") : L("Sab statement", "All statements")]]), ["products", "Products"], ["returns", "Returns"], ["ads", "Ads"], ["expenses", L("Kharche", "Expenses")]];
  const on = tabs.some(([k]) => k === tab) ? tab : "overview";
  const name = !range ? "" : kind !== "custom" ? periodName(kind, range) : range.from === range.to ? dayName(range.from) : `${dayName(range.from)} - ${dayName(range.to)}`;

  return (
    <div className="pf">
      <div className="pf-bar-top">
        <div className="pf-seg" role="group" aria-label={L("Hisab kis period ka", "Period type")}>{KINDS.map(([k, ur, en]) => <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)}>{L(ur, en)}</button>)}</div>
        {kind !== "custom" && list.length > 0 && (
          <div className="pf-step">
            <button type="button" aria-label={L("Pichla period", "Earlier period")} disabled={idx >= list.length - 1} onClick={() => setPicked({ ...picked, [kind]: list[idx + 1].from })}>‹</button>
            <select aria-label={L("Period chunein", "Choose the period")} value={list[idx]?.from} onChange={(e) => setPicked({ ...picked, [kind]: e.target.value })}>{list.map((x, i) => <option key={x.from} value={x.from}>{periodName(kind, x)}{i === 0 ? ` (${L("chal raha hai", "running")})` : ""}</option>)}</select>
            <button type="button" aria-label={L("Agla period", "Later period")} disabled={idx === 0} onClick={() => setPicked({ ...picked, [kind]: list[idx - 1].from })}>›</button>
          </div>
        )}
        <div className="pf-acts">
          <button type="button" className="pf-btn" disabled={!s} onClick={() => setForm({})}>{L("Kharcha add karein", "Add expense")}</button>
          <button type="button" className="pf-btn" disabled={!s || loading || !!busy} onClick={excel}>{busy === "excel" ? L("Ban rahi hai...", "Preparing...") : "Excel"}</button>
          <button type="button" className="pf-btn" disabled={loading} onClick={() => load(true)}>{loading ? L("Load ho raha hai...", "Loading...") : "Refresh"}</button>
        </div>
      </div>
      {kind === "custom" && (
        <div className="pf-chips">
          {QUICK.map(([k, ur, en]) => <button key={k} type="button" aria-pressed={quick === k} onClick={() => setQuick(k)}>{L(ur, en)}</button>)}
          {quick === "dates" && <><input type="date" aria-label={L("Kab se", "From")} value={dates.from} max={dates.to || data?.today} onChange={(e) => setDates({ ...dates, from: e.target.value })} /><input type="date" aria-label={L("Kab tak", "To")} value={dates.to} min={dates.from || undefined} max={data?.today} onChange={(e) => setDates({ ...dates, to: e.target.value })} /></>}
        </div>
      )}
      {error && <div className="pf-note" role="alert">{error} <button type="button" className="pf-btn" onClick={() => load(false)}>{L("Dobara koshish", "Try again")}</button></div>}
      {!data && loading && <div className="pf-card"><SkelTable cols={4} rows={8} /></div>}

      {s && form && <ExpenseForm p={p} s={s} name={name} rule={form.rule} onSave={saveExpense} onClose={() => setForm(null)} L={L} />}
      {s && (
        <div className={`pf-body${loading ? " wait" : ""}`} aria-busy={loading}>
          {phone ? <PhoneTabs first={2} tabs={tabs.map(([id, label]) => ({ id, label }))} value={on} onChange={(k) => { setTab(k); setMissingFirst(0); }} /> : <div className="pf-tabs" role="tablist">{tabs.map(([k, n]) => <button key={k} type="button" role="tab" aria-selected={on === k} onClick={() => { setTab(k); setMissingFirst(0); }}>{n}</button>)}</div>}
          {on === "overview" && <Overview p={p} s={s} prev={prev} kind={kind} name={name} trend={trend} onPick={pick} onTab={setTab} onCosts={() => { setMissingFirst(missingFirst + 1); setTab("products"); }} L={L} />}
          {on === "statement" && <Statement key={`${s.from}${s.to}${basis}`} s={s} p={p} L={L} />}
          {on === "periods" && <Periods kind={kind} rows={rows} all={all} onPick={pick} L={L} />}
          {on === "products" && <Products key={`${s.from}${missingFirst}`} s={s} p={p} L={L} onSave={saveCost} startMissing={missingFirst > 0} />}
          {on === "returns" && <Returns s={s} L={L} />}
          {on === "ads" && <Ads s={s} p={p} L={L} />}
          {on === "expenses" && <Expenses s={s} L={L} name={name} onAdd={() => setForm({})} onEdit={(rule) => setForm({ rule })} onDelete={removeExpense} />}
          <div className="pf-foot">
            <p>{basis === "statement" ? L("Har order sirf ek statement mein hai, is liye sab statements ka total mahinon ke total jitna hai. Deliver ya return hua parcel: us din ki statement (peer se budh, jumerat se itwar). Raste wale, wapas aane wale aur 7 din se zyada wale: chalti hui statement mein, jab tak courier band na kare. Cancel ya na bheje orders: order ke 7 din baad wali statement.", "Every order is in one statement only, so all statements together make the same total as the months. A delivered or returned parcel: the statement of that day (Monday to Wednesday, Thursday to Sunday). Parcels on the way, coming back or over 7 days: the running statement, until the courier closes them. Orders cancelled or never sent: the statement 7 days after they came in.") : L("Yahan wo orders hain jo in dino mein aaye, aur unka jo bhi bana.", "These are the orders that came in on these days, and what became of them.")}</p>
            {notes.map((n) => <p key={n}>{n}</p>)}
          </div>
        </div>
      )}
    </div>
  );
}
