/* eslint-disable react-refresh/only-export-components */
import { useState } from "react";
import { rs, num, tone, dayName, periodName } from "./bits";
import { periodOf, shift, CUT_AFTER, LATE_AFTER } from "../../lib/profitCalc";

// The money of an order, a product or a period in one fixed order, the same on every tab (user 2026-12-21):
// sale -> product -> courier -> return / lost -> extra costs per order -> services (eNeezam) -> ads -> other -> profit or loss.
// A group with more than one part opens and closes; open ones stay open on every tab (localStorage).

/** [id, Roman Urdu, English, parts: [id, Roman Urdu, English]] */
export const GROUPS = [
  ["sale", "Sale (COD)", "Sale (COD)", [["sale", "Sale (COD)", "Sale (COD)"]]],
  ["product", "Product", "Product", [["cost", "Product cost", "Product cost"], ["packing", "Packing", "Packing"]]],
  ["courier", "Courier", "Courier", [["c_ship", "Shipping fee", "Shipping fee"], ["c_fuel", "Fuel", "Fuel"], ["c_vat", "VAT", "VAT"], ["t_inc", "Income tax", "Income tax"], ["t_sales", "Sales tax", "Sales tax"]]],
  ["loss", "Return / gum nuqsan", "Return / lost loss", [["return_loss", "Return pe samaan, packing", "Goods, packing lost on returns"], ["lost_loss", "Gum / damage parcel", "Lost / damaged parcel"]]],
  ["fee", "Extra kharche", "Extra costs", [["fee", "Har delivered pe", "Per delivered"], ["fee_b", "Har booked pe", "Per booked"]]],
  ["services", "Services", "Services", [["svc_ads", "Neezi Ads fee", "Neezi Ads fee"], ["svc_cs", "CS fee", "CS fee"]]],
  ["ads", "Ads", "Ads", [["ad_spend", "Ad spend", "Ad spend"], ["ad_tax", "Ads pe tax", "Tax on ads"]]],
  ["other", "Salary / baqi kharcha", "Salary / other", [["other", "Salary aur baqi kharcha", "Salary and other expenses"]]],
];
const PARTS = GROUPS.flatMap(([, , , parts]) => parts.map(([id]) => id));

/** the values of a row: m = money (now or a scenario), ads with their tax inside (adsIn) or apart (ads, adsTax); net = the result */
export function vals(m, { ads = 0, adsTax = 0, adsIn = null, taxPct = 0, other = 0, net }) {
  const v = Object.fromEntries(PARTS.map((k) => [k, Number(m[k]) || 0]));
  if (adsIn != null) { v.ad_spend = adsIn / (1 + taxPct / 100); v.ad_tax = adsIn - v.ad_spend; } else { v.ad_spend = ads; v.ad_tax = adsTax; }
  v.c_del = Number(m.c_del) || 0; v.c_ret = Number(m.c_ret) || 0; // the two halves of the shipping fee
  v.other = other;
  v.net = net;
  return v;
}
export const groupSum = (v, g) => g[3].reduce((a, [k]) => a + (v[k] || 0), 0);

/** the groups and parts that have money in any of these rows (sale always) */
export function shownCols(rows) {
  const has = (k) => rows.some((v) => Math.round(v[k] || 0) !== 0);
  return GROUPS.map(([id, ur, en, parts]) => [id, ur, en, parts.filter(([k]) => has(k))]).filter(([id, , , parts]) => id === "sale" || parts.length);
}

const KEY = "ne_pf_open_cols";
/** which groups are open: shared by every tab */
export function useOpenCols() {
  const [open, setOpen] = useState(() => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } });
  const save = (o) => { setOpen(o); try { localStorage.setItem(KEY, JSON.stringify(o)); } catch { /* private mode */ } };
  return {
    open,
    toggle: (id) => save({ ...open, [id]: !open[id] }),
    setAll: (on) => save(on ? Object.fromEntries(GROUPS.map(([id]) => [id, true])) : {}),
  };
}
const wide = (g, open) => open[g[0]] && g[3].length > 1;
export const colCount = (cols, open) => cols.reduce((a, g) => a + (wide(g, open) ? g[3].length : 1), 0);

/** the class of a money table: many open columns get smaller cells, so it still fits without scrolling sideways */
export const tableClass = (n, cols, open) => `pf-state${n + colCount(cols, open) > 23 ? " tight" : ""}`;

/** a button that opens or closes every group */
export function AllCols({ cols, oc, L }) {
  const can = cols.filter((g) => g[3].length > 1);
  if (!can.length) return null;
  const all = can.every((g) => oc.open[g[0]]);
  return <button type="button" className="pf-btn hide-s" aria-pressed={all} onClick={() => oc.setAll(!all)}>{all ? L("Kharche band karein", "Hide the details") : L("Har kharcha alag dikhayein", "Show every charge")}</button>;
}

/** the header: lead and tail are [key, label, className]; open groups get a second row with their parts */
export function MoneyHead({ lead, tail, cols, oc, L, hide = "hide-s" }) {
  const two = cols.some((g) => wide(g, oc.open));
  const span = two ? 2 : undefined;
  const th = ([k, label, cls = ""]) => <th key={k} rowSpan={span} className={cls}>{label}</th>;
  return (
    <thead>
      <tr>
        {lead.map(th)}
        {cols.map((g) => {
          const [id, ur, en, parts] = g, w = wide(g, oc.open), cls = id === "sale" ? "" : hide;
          return (
            <th key={id} colSpan={w ? parts.length : undefined} rowSpan={w ? undefined : span} className={`${cls} ${w ? "pf-grp" : ""}`}>
              {parts.length > 1 ? <button type="button" className="pf-colbtn" aria-expanded={w} title={w ? L("Band karein", "Close") : L("Kholein", "Open")} onClick={() => oc.toggle(id)}>{L(ur, en)}<span aria-hidden="true">{w ? "−" : "+"}</span></button> : L(ur, en)}
            </th>
          );
        })}
        {tail.map(th)}
      </tr>
      {two && <tr className="pf-parts">{cols.filter((g) => wide(g, oc.open)).flatMap((g) => g[3].map(([k, ur, en]) => <th key={k} className={hide}>{L(ur, en)}{k === "c_ship" && <small>delivered + return</small>}</th>))}</tr>}
    </thead>
  );
}

const minus = (n) => (n == null ? "—" : Math.round(n) ? num(-n) : "—");
/** shipping of delivered + of returned parcels; one order has only one of them */
const shipping = (v, one) => (!one && Math.round(v.c_ship) ? `${num(v.c_del)} + ${num(v.c_ret)}` : minus(v.c_ship));
/** the money cells of a row; sale can be drawn by the caller */
// wait = not in the real profit yet: its costs in brackets, like a COD that was not received
export function MoneyCells({ v, cols, oc, sale, wait, one, hide = "hide-s" }) {
  const cell = (n) => (wait && Math.round(n || 0) ? <span className="pf-small">({num(n)})</span> : minus(n));
  return cols.map((g) => {
    const [id, , , parts] = g;
    if (id === "sale") return <td key={id}>{sale ?? num(v.sale)}</td>;
    if (wide(g, oc.open)) return parts.map(([k]) => <td key={k} className={`${hide} pf-part ${k === "c_ship" ? "pf-ship" : ""}`} title={k === "c_ship" && v.c_ret ? `Delivered ${num(v.c_del)} + return ${num(v.c_ret)} = ${num(v.c_ship)}` : undefined}>{v[k] == null ? "—" : k === "c_ship" && !wait ? shipping(v, one) : cell(v[k])}</td>);
    const n = parts.some(([k]) => v[k] == null) ? null : groupSum(v, g);
    return <td key={id} className={hide}>{cell(n)}</td>;
  });
}

/** one row's money as a list in the same order: groups with their parts under them, then the result */
export function Sequence({ v, L, result, extra }) {
  const groups = shownCols([v]);
  return (
    <dl className="pf-list pf-seq">
      {groups.map((g) => {
        const [id, ur, en, parts] = g, n = groupSum(v, g);
        if (id === "sale") return <div key={id} className="main"><dt>Sale (COD)</dt><dd>{rs(n)}</dd></div>;
        return (
          <div key={id} className="grp">
            <div><dt>{L(ur, en)}{id === "ads" && extra?.ads ? <small> {extra.ads}</small> : null}</dt><dd>{rs(-n)}</dd></div>
            {parts.length > 1 && parts.map(([k, pur, pen]) => <div key={k} className="part"><dt>{L(pur, pen)}</dt><dd>{rs(-v[k])}</dd></div>)}
          </div>
        );
      })}
      <div className="sum"><dt>{result ?? (v.net < 0 ? L("Nuqsan", "Loss") : "Profit")}</dt><dd className={tone(v.net)}>{rs(v.net)}</dd></div>
    </dl>
  );
}

/** which statement of the courier the parcel is in, or will be */
export function payNote(o, L) {
  const st = o.settled && !o.firm && o.courier === "NeX" && o.closed ? periodName("statement", periodOf("statement", o.closed)) : "";
  return o.stale ? L(`${CUT_AFTER} din ho gaye aur parcel nahi gaya, is liye iska kharcha loss mein hai. Bhej diya to khud theek ho jayega.`, `${CUT_AFTER} days old and not sent, so what it cost is a loss. It corrects itself when the parcel is sent.`) : !o.settled ? "" : o.late ? L(`${LATE_AFTER} din se zyada raste mein, is liye return gina hai. Deliver hua to khud theek ho jayega.`, `On the way for more than ${LATE_AFTER} days, so counted as a return. It corrects itself if it is delivered.`) : o.firm ? (o.courier === "NeX" ? L("courier ne pay kar diya", "paid by the courier") : "") : o.stage === "returning" ? L("wapas aa raha hai", "on its way back") : o.stage === "lost" ? "" : o.stated ? L(`${st} statement, payment baqi`, `statement ${st}, not paid`) : L(`${st} statement baqi`, `statement ${st} pending`);
}
/** where an order's money stands, in the last two cells of a row. Delivered, coming back and returned count at once: pale until the
 *  courier has paid, solid after that. An open order shows what is invested in it */
export function ResultCells({ o, live, L }) {
  if (!live) return <td className={tone(o.profit)}>{num(o.profit)}</td>;
  const open = o.group === "open", note = payNote(o, L);
  return (
    <>
      <td className="hide-s">{open ? num(o.invested) : "—"}</td>
      <td title={note || undefined}>
        {o.settled ? <span className={`pf-res ${o.profit < 0 ? "loss" : "gain"}${o.firm ? " firm" : ""}`}>{num(o.profit)}</span>
          : open ? <span className="pf-small">{o.if_delivered != null ? L(`deliver pe ${num(o.if_delivered)}`, `${num(o.if_delivered)} if delivered`) : L("baqi", "waiting")}</span>
          : !Math.round(o.profit) ? "—" : o.hold ? <span className="pf-small">{L(`${num(o.profit)}, ${dayName(shift(o.d, CUT_AFTER))} ko`, `${num(o.profit)} on ${dayName(shift(o.d, CUT_AFTER))}`)}</span> : <span className="neg">{num(o.profit)}</span>}
      </td>
    </>
  );
}
/** what the two shades mean */
export const ResultKey = ({ L }) => (
  <p className="pf-sub pf-key"><span className="pf-res gain">Rs</span><span className="pf-res loss">Rs</span> {L("payment baqi", "not paid yet")} <span className="pf-res gain firm">Rs</span><span className="pf-res loss firm">Rs</span> {L("courier ne pay kar diya, exact raqam", "paid by the courier, the exact amount")}</p>
);
export const resultHead = (live, L) => (live ? [["inv", L("Invested", "Invested"), "hide-s"], ["n", L("Asal profit", "Real profit")]] : [["n", "Profit / Loss"]]);

/** the courier's money of a period: what is due for its closed parcels, what has come and what is still to come */
export function CourierMoney({ t, L }) {
  const line = (k, v, note, cls = "", type = "part") => <div key={k} className={type}><dt>{k}{note && <small> {note}</small>}</dt><dd className={cls}>{rs(v)}</dd></div>;
  const parcels = (n) => L(`(${n} parcel)`, `(${n} ${n === 1 ? "parcel" : "parcels"})`), made = t.due_n - t.due_stated_n;
  return (
    <div className="pf-card">
      <h2 className="pf-h">{L("Courier ka hisab", "The courier's money")}</h2>
      <dl className="pf-list pf-seq">
        {line(L("Courier se kul banta hai", "Courier owes in all"), t.got + t.due + t.unknown, `${parcels(t.got_n + t.due_n + t.unknown_n)}, ${L("COD se fee aur tax kaat ke", "COD less its fees and tax")}`, "", "main")}
        {t.got_n + t.due_n > 0 && line(L("Aa chuka", "Received"), t.got, `${parcels(t.got_n)}, ${L("services fee katne se pehle", "before the services fee")}`, "pos", "")}
        {t.got_n + t.due_n > 0 && line(L("Aana baqi", "Still to come"), t.due, `${parcels(t.due_n)}${Math.round(t.due_fees) ? L(`, services ke ${rs(t.due_fees)} katenge`, `, ${rs(t.due_fees)} of it for services`) : ""}`, "", "")}
        {t.due_stated_n > 0 && line(L("Statement bani, payment baqi", "In a statement, not paid"), t.due_stated, parcels(t.due_stated_n))}
        {t.due_stated_n > 0 && made > 0 && line(L("Statement banni baqi", "Statement not made yet"), t.due - t.due_stated, parcels(made))}
        {t.unknown_n > 0 && line(L("NeX ke ilawa courier", "Other couriers"), t.unknown, `${parcels(t.unknown_n)}, ${L("payment ka record nahi", "no record of the payment")}`, "", "")}
      </dl>
    </div>
  );
}

/** the money that is not settled yet: invested in orders, gone on cancelled orders (t = a summary's total) */
export function MoneyNow({ t, L }) {
  const line = (k, v, note, cls = "", part) => Math.round(v) ? <div key={k} className={part ? "part" : ""}><dt>{k}{note && <small> ({note})</small>}</dt><dd className={cls}>{rs(v)}</dd></div> : null;
  return (
    <div className="pf-card">
      <h2 className="pf-h">{L("Paisa abhi kahan hai", "Where the money is now")}</h2>
      <dl className="pf-list pf-seq">
        <div className="main"><dt>{L("Invested (ghoom rahi raqam)", "Invested (still going round)")}</dt><dd>{rs(t.invested)}</dd></div>
        {line("Ads", t.inv.ads, "", "", true)}
        {line(L("Product + packing (bheja hua maal)", "Product + packing (goods sent out)"), t.inv.goods, "", "", true)}
        {line(L("CS aur booking ke kharche", "CS and per-booking costs"), t.inv.cs, "", "", true)}
        {line(L("Cancel ya na bheje orders pe gaya", "Gone on orders cancelled or never sent"), -t.gone, L("wapas nahi aayega, asal profit se kat chuka", "does not come back, already taken off the real profit"), "neg")}
        {line(L("Cancel orders pe, abhi kata nahi", "On cancelled orders, not taken off yet"), -t.hold, L(`order ke ${CUT_AFTER} din baad asal profit se katega`, `comes off the real profit ${CUT_AFTER} days after the order`))}
        {line(L("Ads, jis din koi order nahi aaya", "Ads on days without any order"), -t.idle, "", "neg")}
      </dl>
    </div>
  );
}

/** the money of a summary row for a scenario as groups: [id, Roman Urdu, English, amount (minus = cost), parts [id, ur, en, amount]] */
export function moneyLines(x, scenario) {
  const m = scenario === "approved" ? x.approved_est : x[scenario];
  const all = x.ads + x.ads_tax, part = scenario === "real" && all > 0 ? x.ads_real / all : 1; // settled parcels carry only their own ads
  const v = vals(m, { ads: x.ads * part, adsTax: x.ads_tax * part, other: x.other || 0 });
  return GROUPS.map((g) => {
    const sign = g[0] === "sale" ? 1 : -1;
    return [g[0], g[1], g[2], sign * groupSum(v, g), g[3].flatMap((x) => (x[0] === "c_ship" ? [["c_del", "Shipping fee, delivered", "Shipping fee, delivered"], ["c_ret", "Shipping fee, return", "Shipping fee, returned"]] : [x])).map(([k, ur, en]) => [k, ur, en, sign * v[k]]).filter(([, , , n]) => Math.round(n) !== 0)];
  });
}
