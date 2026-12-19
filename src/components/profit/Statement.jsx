import { useMemo, useState, Fragment } from "react";
import { parcelStatement } from "../../lib/profitCalc";
import { rs, tone, dayName, Money, STAGES } from "./bits";
import { OrderItems, SORTS } from "./Tables";

// Parcel by parcel, like the courier's statement (user 2026-12-19): every order with its own charges, the ads of the day it came in
// split over that day's orders, and its profit or loss at the end. On top: what all of them made together.

const GROUPS = [
  ["delivered", "Delivered parcel", "Delivered parcels", "var(--ne-success)"],
  ["returned", "Returned parcel", "Returned parcels", "var(--ne-danger)"],
  ["lost", "Gum / damage parcel", "Lost / damaged parcels", "var(--ne-danger)"],
  ["cancelled", "Cancel orders (sirf ads lage)", "Cancelled orders (ads only)", "var(--ne-muted)"],
  ["open", "Faisla baqi (abhi sirf ads)", "Not settled yet (ads only so far)", "var(--ne-accent)"],
];
// [id, Roman Urdu, English, the amount of a row or of the total]; a column that is empty in the whole period is left out
const COLS = [
  ["cost", "Product cost", "Product cost", (r) => r.cost],
  ["packing", "Packing", "Packing", (r) => r.packing],
  ["shipping", "Shipping fee", "Shipping fee", (r) => r.shipping],
  ["fuel", "Fuel", "Fuel", (r) => r.fuel],
  ["vat", "VAT", "VAT", (r) => r.vat],
  ["tax", "Courier tax", "Courier tax", (r) => r.tax],
  ["loss", "Return / gum nuqsan", "Return / lost loss", (r) => r.loss],
  ["fee", "Order fee", "Order fee", (r) => r.fee],
];
const minus = (n) => (Math.round(n) ? rs(-n) : "—");
const flat = (r) => ({ ...r, ...r.m }); // (an order's own tax and fee are only charged once it is settled: r.m)

function Dashboard({ t, s, order, L }) {
  const g = t.groups, x = t.total, spend = x.ads + t.idle;
  const result = order ? t.net : t.total.profit - t.other;
  const tile = (k, v, note, cls = "") => <div key={k}><span>{k}</span><b className={cls}>{v}</b><small>{note}</small></div>;
  return (
    <>
      <div className="pf-two even">
        <div className="pf-card pf-hero">
          <span className="k">{result < 0 ? L("Kul nuqsan", "Total loss") : L("Kul profit", "Total profit")}</span>
          <span className={`v ${tone(result)}`}>{rs(result)}</span>
          <span className="s">{L(`${x.n} orders ka hisab, har kharcha kaat ke.`, `${x.n} orders, after every cost.`)} {g.open.n > 0 && L(`${g.open.n} orders ka faisla baqi hai, un pe abhi sirf ads ka kharcha laga hai.`, `${g.open.n} are not settled yet and only carry their ads so far.`)}</span>
          <div className="minis">
            {[[L("Har delivered pe", "Per delivered"), g.delivered], [L("Har return pe", "Per return"), g.returned], [L("Har cancel pe", "Per cancelled"), g.cancelled]].filter(([, y]) => y.n).map(([k, y]) => <div key={k}><span>{k}</span><b className={tone(y.profit / y.n)}>{rs(y.profit / y.n)}</b></div>)}
          </div>
        </div>
        <div className="pf-card">
          <h2 className="pf-h">{L("Profit ya nuqsan kahan se aaya", "Where it came from")}</h2>
          <dl className="pf-list pf-from">
            {GROUPS.filter(([k]) => g[k].n).map(([k, ur, en, dot]) => <div key={k}><dt><span className="pf-st"><i style={{ background: dot }} />{L(ur, en)}</span> ({g[k].n})</dt><dd className={tone(g[k].profit)}>{rs(g[k].profit)}</dd></div>)}
            {Math.round(t.idle) > 0 && <div><dt>{L("Ads, jis din koi order nahi aaya", "Ads on days without any order")}</dt><dd className="neg">{rs(-t.idle)}</dd></div>}
            {Math.round(t.other) > 0 && <div><dt>{L("Salary aur baqi kharcha", "Salary and other expenses")}</dt><dd className="neg">{rs(-t.other)}</dd></div>}
            <div className="sum"><dt>{L("Kul", "Total")}</dt><dd className={tone(result)}>{rs(result)}</dd></div>
          </dl>
        </div>
      </div>
      <div className="pf-tiles">
        {tile("Sale (COD)", rs(x.sale), L(`${g.delivered.n} delivered`, `${g.delivered.n} delivered`))}
        {tile("Product + packing", rs(x.cost + x.packing), L("delivered parcel ki", "of delivered parcels"))}
        {tile("Courier", rs(x.shipping + x.fuel + x.vat + x.tax), L("fee, fuel, VAT, tax", "fee, fuel, VAT, tax"))}
        {tile("Ad spend", rs(spend), L(`${rs(x.n ? x.ads / x.n : 0)} har order pe`, `${rs(x.n ? x.ads / x.n : 0)} per order`))}
        {tile(L("Delivered, profit mein", "Delivered, in profit"), x.won, L("parcel", "parcels"), x.won ? "pos" : "")}
        {tile(L("Delivered, nuqsan mein", "Delivered, at a loss"), x.lost_n, L("parcel", "parcels"), x.lost_n ? "neg" : "")}
      </div>
      {s.total.missing_cost > 0 && <div className="pf-note">{L(`${s.total.missing_cost} orders ke product ki cost nahi lagi, unka profit asal se zyada dikhega. Products tab mein cost add karein.`, `${s.total.missing_cost} orders have a product without a cost, so their profit looks too high. Add the cost on the Products tab.`)}</div>}
    </>
  );
}

function Days({ days, onDay, L }) {
  return (
    <div className="pf-card">
      <p className="pf-sub">{L("Tareekh pe click karein to us din ke parcel khulenge.", "Click a date to open the parcels of that day.")}</p>
      <div className="pf-scroll"><table>
        <thead><tr><th>{L("Tareekh", "Date")}</th><th>{L("Orders aaye", "Orders")}</th><th>Ad spend</th><th>{L("Har order pe ads", "Ads per order")}</th><th>Delivered</th><th>Returned</th><th>Cancel</th><th>{L("Baqi", "Open")}</th><th>Sale</th><th>Profit / Loss</th></tr></thead>
        <tbody>{days.map((d) => <tr key={d.day}><td>{d.shown ? <button type="button" className="pf-link" onClick={() => onDay(d.day)}>{dayName(d.day)}</button> : dayName(d.day)}</td><td>{d.orders}</td><td>{rs(d.spend)}</td><td>{d.orders ? rs(d.per) : "—"}</td><td>{d.delivered}</td><td>{d.returned}</td><td>{d.cancelled}</td><td>{d.open}</td><td>{rs(d.sale)}</td><Money n={d.orders ? d.profit : -d.spend} /></tr>)}
          {!days.length && <tr><td colSpan={10}>{L("Is period mein koi order nahi.", "No orders in this period.")}</td></tr>}</tbody>
      </table></div>
    </div>
  );
}

const SIZE = 50;
export default function Statement({ s, p, L }) {
  const t = useMemo(() => parcelStatement(p, s), [p, s]);
  const [view, setView] = useState("parcels"), [q, setQ] = useState(""), [stage, setStage] = useState(""), [day, setDay] = useState(""), [sort, setSort] = useState("new"), [page, setPage] = useState(0), [open, setOpen] = useState(null);
  const order = s.basis === "order";
  const need = q.trim().toLowerCase();
  const list = useMemo(() => {
    const l = t.rows.filter((o) => (!stage || o.stage === stage) && (!day || o.d === day) && (!need || `${o.no} ${o.tr || ""} ${o.city} ${o.lines.map((x) => `${x.key} ${p.names[x.product] || ""}`).join(" ")}`.toLowerCase().includes(need)));
    if (sort === "loss") return l.sort((a, b) => a.profit - b.profit);
    if (sort === "gain") return l.sort((a, b) => b.profit - a.profit);
    return l.sort((a, b) => b.d.localeCompare(a.d) || String(b.no).localeCompare(String(a.no), undefined, { numeric: true }));
  }, [t, p, stage, day, need, sort]);
  const cols = COLS.filter(([, , , f]) => Math.round(f(t.total)) !== 0);
  const sums = useMemo(() => { const x = { sale: 0, ads: 0, profit: 0 }; for (const [k] of COLS) x[k] = 0; for (const r of list) { const f = flat(r); for (const k of Object.keys(x)) x[k] += f[k]; } return x; }, [list]);
  const byDay = Object.fromEntries(t.days.map((d) => [d.day, d]));
  const pages = Math.max(1, Math.ceil(list.length / SIZE)), at = Math.min(page, pages - 1);
  const set = (f) => (v) => { f(v); setPage(0); setOpen(null); };
  const have = Object.keys(STAGES).filter((k) => s.total[k] > 0);
  const span = cols.length + 6;
  const shown = list.slice(at * SIZE, at * SIZE + SIZE);

  return (
    <>
      <Dashboard t={t} s={s} order={order} L={L} />
      <div className="pf-row pf-view">
        <div className="pf-seg small" role="group" aria-label={L("Hisab", "View")}>{[["parcels", L("Har parcel", "Every parcel")], ["days", L("Din ke hisab se", "Day by day")]].map(([k, n]) => <button key={k} type="button" aria-pressed={view === k} onClick={() => setView(k)}>{n}</button>)}</div>
      </div>
      {view === "days" ? <Days days={t.days} L={L} onDay={(d) => { set(setDay)(d); setView("parcels"); }} /> : (
        <div className="pf-card">
          <div className="pf-tools">
            <input type="search" placeholder={L("Order, tracking, sheher ya product", "Order, tracking, city or product")} aria-label={L("Parcel dhoondein", "Find a parcel")} value={q} onChange={(e) => set(setQ)(e.target.value)} />
            <select aria-label="Status" value={stage} onChange={(e) => set(setStage)(e.target.value)}><option value="">{L("Sab status", "All statuses")} ({t.rows.length})</option>{have.map((k) => <option key={k} value={k}>{L(STAGES[k][0], STAGES[k][1])} ({s.total[k]})</option>)}</select>
            <select aria-label={L("Tareekh", "Date")} value={day} onChange={(e) => set(setDay)(e.target.value)}><option value="">{L("Sab tareekhein", "All dates")}</option>{t.days.filter((d) => d.shown).map((d) => <option key={d.day} value={d.day}>{dayName(d.day)} ({d.shown})</option>)}</select>
            <select aria-label={L("Tarteeb", "Sort")} value={sort} onChange={(e) => set(setSort)(e.target.value)}>{SORTS.map(([k, ur, en]) => <option key={k} value={k}>{L(ur, en)}</option>)}</select>
          </div>
          <div className="pf-scroll"><table className="pf-orders pf-state">
            <thead><tr><th>{L("Parcel", "Parcel")}</th><th className="hide-s">Status</th><th className="hide-s">{L("Sheher", "City")}</th><th className="hide-s">Sale (COD)</th>{cols.map(([k, ur, en]) => <th key={k} className="hide-s">{L(ur, en)}</th>)}<th>Ads</th><th>Profit / Loss</th></tr></thead>
            <tbody>
              <tr className="total"><td>{L("Kul", "Total")}<span className="only-s">, {list.length} orders</span></td><td className="hide-s">{list.length} orders</td><td className="hide-s" /><td className="hide-s">{rs(sums.sale)}</td>{cols.map(([k]) => <td key={k} className="hide-s">{minus(sums[k])}</td>)}<td>{minus(sums.ads)}</td><Money n={sums.profit} /></tr>
              {shown.map((o, i) => {
                const status = <span className="pf-st"><i style={{ background: STAGES[o.stage][2] }} />{L(STAGES[o.stage][0], STAGES[o.stage][1])}</span>;
                const f = flat(o), d = byDay[o.d], first = sort === "new" && (i === 0 || shown[i - 1].d !== o.d);
                return (
                  <Fragment key={o.id}>
                    {first && <tr className="day"><td colSpan={span}><div><b>{dayName(o.d)}</b><span>{L(`Ads ${rs(d.spend)} ÷ ${d.orders} orders = ${rs(d.per)} har order`, `Ads ${rs(d.spend)} ÷ ${d.orders} orders = ${rs(d.per)} per order`)}</span></div></td></tr>}
                    <tr>
                      <td><button type="button" className="pf-link" aria-expanded={open === o.id} onClick={() => setOpen(open === o.id ? null : o.id)}>{o.no}</button><div className="pf-small">{sort === "new" ? o.tr || "" : `${dayName(o.d)}${o.tr ? `, ${o.tr}` : ""}`}</div><div className="only-s pf-small">{status}</div></td>
                      <td className="hide-s">{status}</td>
                      <td className="hide-s">{o.city || "—"}</td>
                      <td className="hide-s">{o.stage === "delivered" ? rs(f.sale) : <span className="pf-small">({rs(o.cod)})</span>}</td>
                      {cols.map(([k]) => <td key={k} className="hide-s">{minus(f[k])}</td>)}
                      <td>{minus(o.ads)}</td><Money n={o.profit} />
                    </tr>
                    {open === o.id && (
                      <tr className="sub"><td colSpan={span}><div className="pf-detail">
                        <OrderItems o={o} p={p} L={L} />
                        <dl className="pf-list">
                          {[["Sale (COD)", f.sale], ...COLS.map(([, ur, en, get]) => [L(ur, en), -get(f)])].filter(([, n]) => Math.round(n)).map(([k, n]) => <div key={k}><dt>{k}</dt><dd>{rs(n)}</dd></div>)}
                          <div><dt>Ads ({L(`${dayName(o.d)} ka ${rs(d.spend)} ÷ ${d.orders}`, `${rs(d.spend)} of ${dayName(o.d)} ÷ ${d.orders}`)})</dt><dd>{minus(o.ads)}</dd></div>
                          <div className="sum"><dt>{o.profit < 0 ? L("Nuqsan", "Loss") : "Profit"}</dt><dd className={tone(o.profit)}>{rs(o.profit)}</dd></div>
                          {o.if_delivered != null && <small>{L(`Deliver ho gaya to ${rs(o.if_delivered)} bachega.`, `If it is delivered: ${rs(o.if_delivered)}.`)}</small>}
                        </dl>
                      </div></td></tr>
                    )}
                  </Fragment>
                );
              })}
              {!list.length && <tr><td colSpan={span}>{L("Koi parcel nahi mila.", "No parcels found.")}</td></tr>}
            </tbody>
          </table></div>
          {pages > 1 && <div className="pf-pages"><button type="button" className="pf-btn" disabled={at === 0} onClick={() => setPage(at - 1)}>{L("Pichla", "Back")}</button><span className="pf-small">{at + 1} / {pages}</span><button type="button" className="pf-btn" disabled={at >= pages - 1} onClick={() => setPage(at + 1)}>{L("Agla", "Next")}</button></div>}
        </div>
      )}
      <p className="pf-sub">{L("Ads: jis din order aaya, us din ka poora ad spend us din ke sab orders pe barabar banta hai, cancel wale bhi. Bracket wali COD abhi mili nahi.", "Ads: the whole ad spend of the day an order came in is split evenly over that day's orders, cancelled ones too. COD in brackets was not received.")}{!order && ` ${L("Yahan ads parcel ke order wale din ke hain, is liye kul Khulasa se alag ho sakta hai (wahan statement ke dinon ka ad spend lagta hai).", "Here the ads are those of the day the order came in, so the total can differ from the Overview, which uses the ad spend of the statement's own days.")}`}</p>
    </>
  );
}
