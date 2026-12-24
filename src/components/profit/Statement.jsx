import { useMemo, useState, Fragment } from "react";
import { parcelStatement, dayLines, metrics } from "../../lib/profitCalc";
import { rs, num, tone, dayName, Money, Share, STAGES } from "./bits";
import { OrderItems, SORTS, Went, wentHead } from "./Tables";
import { vals, shownCols, useOpenCols, colCount, tableClass, AllCols, MoneyHead, MoneyCells, Sequence, ResultCells, ResultKey, resultHead, payNote } from "./money";

// The order statement: order by order, like the courier's statement (user 2026-12-19): every order with its own charges, the ads of the day it came in
// split over that day's orders, and its profit or loss at the end. On top: what all of them made together.

/** the period in one line above the table; the Overview has the rest */
function Strip({ s, L }) {
  const t = s.total;
  const tile = (k, v, note, cls = "") => <div key={k}><span>{k}</span><b className={cls}>{rs(v)}</b><small>{note}</small></div>;
  return (
    <>
      <div className="pf-tiles pf-strip">
        {tile(L("Asal profit", "Real profit"), t.profit.real, L(`${t.real_n} parcel gine hain${t.late ? `, ${t.late} late` : ""}`, `${t.real_n} parcels counted${t.late ? `, ${t.late} late` : ""}`), tone(t.profit.real))}
        {tile(L("Us mein paid", "Paid part of it"), t.firm, L("courier paisa de chuka", "the courier has paid"), tone(t.firm))}
        {tile("Sale (COD)", t.real.sale, `${t.real_delivered} delivered`)}
        {tile("Invested", t.invested, L(`${s.orders.filter((o) => o.group === "open").length} orders ka faisla baqi`, `${s.orders.filter((o) => o.group === "open").length} orders still open`))}
        {t.got_n + t.due_n > 0 && tile(L("Courier se aa chuka", "Received"), t.got, L(`${t.got_n} parcel`, `${t.got_n} parcels`))}
        {t.got_n + t.due_n > 0 && tile(L("Courier se aana baqi", "Still to come"), t.due, L(`${t.due_n} parcel`, `${t.due_n} parcels`))}
        {Math.round(t.gone + t.hold) > 0 && tile(L("Cancel / na bheje orders pe", "Cancelled or never sent"), -(t.gone + t.hold), Math.round(t.hold) ? L(`${rs(t.hold)} abhi kata nahi`, `${rs(t.hold)} not taken off yet`) : L("profit se kat chuka", "already taken off"))}
      </div>
      {t.missing_cost > 0 && <div className="pf-note">{L(`${t.missing_cost} orders ke product ki cost nahi lagi, unka profit asal se zyada dikhega. Products tab mein cost add karein.`, `${t.missing_cost} ${t.missing_cost === 1 ? "order has" : "orders have"} a product without a cost, so the profit looks too high. Add the cost on the Products tab.`)}</div>}
    </>
  );
}
/** "Ads Rs 4,777 / 24 ad orders", and how many came without an ad */
const dayAds = (d, L) => {
  const from = d.from || 0, none = d.orders - from;
  return `${L(`Is store ke ads ${rs(d.spend)} ÷ ${from} ads wale orders = ${rs(d.per)} average`, `This store's ads ${rs(d.spend)} ÷ ${from} orders from ads = ${rs(d.per)} on average`)}${none > 0 ? L(`, ${none} organic order (ads cost 0)`, `, ${none} organic (no ad cost)`) : ""}`;
};

const DayResult = ({ x, live, L }) => (
  <>
    {live && <td className="hide-s">{Math.round(x.invested) ? num(x.invested) : "—"}</td>}
    {x.counted ? <Money n={x.profit.real} /> : <td><span className="pf-small">{L("baqi", "waiting")}</span></td>}
  </>
);
/** what the period paid without an order: ads of days on which none came in, salaries and other expenses. With it the Total is the Overview's profit */
function LooseRow({ s, v, span, cols, oc, L }) {
  const parts = [[s.total.idle, "un dino ke ads jin mein order nahi aaya", "ads of days without an order"], [s.total.other, "salary aur baqi kharcha", "salary and other expenses"]].filter(([n]) => Math.round(n || 0)).map(([n, ur, en]) => `${L(ur, en)} ${rs(n)}`).join(", ");
  return <tr className="sub" title={parts}><td>{L("Kisi order pe nahi", "Not on an order")}</td><td className="hide-s" colSpan={span - 1} /><MoneyCells v={v} cols={cols} oc={oc} sale="—" />{s.live && <td className="hide-s">—</td>}<Money n={v.net} /></tr>;
}

/** the header of a day: the totals of its orders under every column */
function DayRow({ d, x, v, live, cols, oc, L }) {
  const parts = [["delivered", "delivered", "delivered"], ["returned", "return", "returned"], ["returning", "wapas", "coming back"], ["late", "7+ din raste mein", "late"], ["lost", "gum", "lost"], ["cancelled", "cancel", "cancelled"], ["open", "baqi", "open"]].filter(([k]) => x.stages[k]).map(([k, ur, en]) => `${x.stages[k]} ${L(ur, en)}`).join(", ");
  return (
    <tr className="day">
      <td className="only-s"><b>{dayName(d.day)}</b><div className="pf-small">{x.orders} orders</div><div className="pf-small">{parts}</div></td>
      <td className="hide-s" colSpan={3} title={`${parts}. ${dayAds(d, L)}`}><div className="one"><b>{dayName(d.day)}</b> <span className="pf-small">{x.orders} orders: {parts}</span></div></td>
      <MoneyCells v={v} cols={cols} oc={oc} />
      <DayResult x={x} live={live} L={L} />
    </tr>
  );
}

/** day by day: the table of every order with one line per day, the same columns, sums and Total (user 2026-12-24) */
function Days({ s, days, sums, loose, cols, oc, onDay, L }) {
  const lead = [["d", L("Tareekh", "Date")], ["o", "Orders", "hide-s"], ["cf", "Confirm", "hide-s"], ...wentHead(L), ["cpa", "CPA", "hide-s"]];
  const cells = (x) => { const m = metrics(x); return <><td className="hide-s">{x.orders.toLocaleString("en-PK")}</td><Share n={x.confirmed} of={x.orders} /><Went x={x} m={m} /><td className="hide-s">{num(m.cpa_order)}</td></>; };
  return (
    <div className="pf-card">
      <div className="pf-tools"><p className="pf-sub">{L("Tareekh pe click karein to us din ke orders khulenge.", "Click a date to open the orders of that day.")}</p><AllCols cols={cols} oc={oc} L={L} /></div>
      <div className="pf-scroll"><table className={tableClass(lead.length + 2, cols, oc.open)}>
        <MoneyHead lead={lead} tail={resultHead(s.live, L)} cols={cols} oc={oc} L={L} />
        <tbody>
          <tr className="total"><td>{L("Kul", "Total")}</td>{cells(s.total)}<MoneyCells v={sums} cols={cols} oc={oc} />{s.live && <td className="hide-s">{num(s.total.invested)}</td>}<Money n={sums.net || 0} /></tr>
          {loose && <LooseRow s={s} v={loose} span={lead.length} cols={cols} oc={oc} L={L} />}
          {days.map(({ x, v }) => <tr key={x.day}><td><button type="button" className="pf-link" onClick={() => onDay(x.day)}>{dayName(x.day)}</button></td>{cells(x)}<MoneyCells v={v} cols={cols} oc={oc} /><DayResult x={x} live={s.live} L={L} /></tr>)}
          {!days.length && <tr><td colSpan={lead.length + colCount(cols, oc.open) + 2}>{L("Is period mein koi order nahi.", "No orders in this period.")}</td></tr>}
        </tbody>
      </table></div>
    </div>
  );
}

const SIZE = 100;
export default function Statement({ s, p, L }) {
  const t = useMemo(() => parcelStatement(p, s), [p, s]);
  const [view, setView] = useState("parcels"), [q, setQ] = useState(""), [stage, setStage] = useState(""), [day, setDay] = useState(""), [sort, setSort] = useState("new"), [page, setPage] = useState(0), [open, setOpen] = useState(null);
  const need = q.trim().toLowerCase();
  const list = useMemo(() => {
    const l = t.rows.filter((o) => (!stage || (stage === "late" ? o.late : o.stage === stage)) && (!day || o.d === day) && (!need || `${o.no} ${o.tr || ""} ${o.city} ${o.lines.map((x) => `${x.key} ${p.names[x.product] || ""}`).join(" ")}`.toLowerCase().includes(need)));
    if (sort === "loss") return l.sort((a, b) => a.profit - b.profit);
    if (sort === "gain") return l.sort((a, b) => b.profit - a.profit);
    return l.sort((a, b) => b.d.localeCompare(a.d) || String(b.no).localeCompare(String(a.no), undefined, { numeric: true }));
  }, [t, p, stage, day, need, sort]);
  const oc = useOpenCols();
  const v = useMemo(() => new Map(t.rows.map((o) => [o.id, vals(o.m, { adsIn: o.ads, taxPct: p.adTax(o.d) * 100, net: o.profit })])), [t, p]);
  // expenses that belong to no order; not with a filter on, which asks for some orders only
  const loose = useMemo(() => { const { idle, other } = s.total; return Math.round(Math.abs(idle) + Math.abs(other)) ? vals({}, { adsIn: idle, taxPct: p.adTax(s.to) * 100, other, net: -idle - other }) : null; }, [s, p]);
  const cols = useMemo(() => shownCols([...v.values(), ...(loose ? [loose] : [])]), [v, loose]);
  const filtered = !!(need || stage || day), extra = filtered ? null : loose;
  const sums = useMemo(() => { const x = {}; for (const f of [...list.filter((o) => !s.live || o.counted).map((o) => v.get(o.id)), ...(extra ? [extra] : [])]) for (const [k, n] of Object.entries(f)) x[k] = (x[k] || 0) + n; return x; }, [list, v, s.live, extra]);
  const days = useMemo(() => new Map(dayLines(list).map((x) => [x.day, { x, v: vals(x.real, { adsIn: x.ads_real, taxPct: p.adTax(x.day) * 100, net: x.profit.real }) }])), [list, p]);
  // day by day is of the whole period, so choosing it takes the filters off
  const show = (k) => { if (k === "days") { setQ(""); setStage(""); setDay(""); setPage(0); setOpen(null); } setView(k); };
  const byDay = Object.fromEntries(t.days.map((d) => [d.day, d]));
  const pages = Math.max(1, Math.ceil(list.length / SIZE)), at = Math.min(page, pages - 1);
  const set = (f) => (v) => { f(v); setPage(0); setOpen(null); };
  const have = Object.keys(STAGES).filter((k) => s.total[k] > 0);
  const span = 3 + colCount(cols, oc.open) + (s.live ? 2 : 1);
  const shown = list.slice(at * SIZE, at * SIZE + SIZE);

  return (
    <>
      <Strip s={s} L={L} />
      <div className="pf-row pf-view">
        <div className="pf-seg small" role="group" aria-label={L("Hisab", "View")}>{[["parcels", L("Har order", "Every order")], ["days", L("Din ke hisab se", "Day by day")]].map(([k, n]) => <button key={k} type="button" aria-pressed={view === k} onClick={() => show(k)}>{n}</button>)}</div>
      </div>
      {view === "days" ? <Days s={s} days={[...days.values()]} sums={sums} loose={loose} cols={cols} oc={oc} L={L} onDay={(d) => { set(setDay)(d); setView("parcels"); }} /> : (
        <div className="pf-card">
          <div className="pf-tools">
            <input type="search" placeholder={L("Order, tracking, sheher ya product", "Order, tracking, city or product")} aria-label={L("Parcel dhoondein", "Find a parcel")} value={q} onChange={(e) => set(setQ)(e.target.value)} />
            <select aria-label="Status" value={stage} onChange={(e) => set(setStage)(e.target.value)}><option value="">{L("Sab status", "All statuses")} ({t.rows.length})</option>{have.map((k) => <option key={k} value={k}>{L(STAGES[k][0], STAGES[k][1])} ({s.total[k]})</option>)}</select>
            <select aria-label={L("Tareekh", "Date")} value={day} onChange={(e) => set(setDay)(e.target.value)}><option value="">{L("Sab tareekhein", "All dates")}</option>{t.days.filter((d) => d.shown).map((d) => <option key={d.day} value={d.day}>{dayName(d.day)} ({d.shown})</option>)}</select>
            <select aria-label={L("Tarteeb", "Sort")} value={sort} onChange={(e) => set(setSort)(e.target.value)}>{SORTS.map(([k, ur, en]) => <option key={k} value={k}>{L(ur, en)}</option>)}</select>
            <AllCols cols={cols} oc={oc} L={L} />
            {s.live && <ResultKey L={L} />}
          </div>
          <div className="pf-scroll"><table className="pf-orders pf-state one-line">
            <MoneyHead lead={[["o", L("Order, tracking", "Order, tracking")], ["st", "Status", "hide-s"], ["c", L("Sheher", "City"), "hide-s"]]} tail={resultHead(s.live, L)} cols={cols} oc={oc} L={L} />
            <tbody>
              <tr className="total"><td>{L("Kul", "Total")}<span className="only-s">, {list.length} orders</span></td><td className="hide-s">{list.length} orders</td><td className="hide-s" /><MoneyCells v={sums} cols={cols} oc={oc} />{s.live && <td className="hide-s">{num(list.reduce((a, o) => a + o.invested, 0))}</td>}<Money n={sums.net || 0} /></tr>
              {extra && <LooseRow s={s} v={extra} span={3} cols={cols} oc={oc} L={L} />}
              {shown.map((o, i) => {
                const st = STAGES[o.late ? "late" : o.stage], status = <span className="pf-st"><i style={{ background: st[2] }} />{L(st[0], st[1])}</span>;
                const f = v.get(o.id), d = byDay[o.d], first = sort === "new" && (i === 0 || shown[i - 1].d !== o.d);
                return (
                  <Fragment key={o.id}>
                    {first && <DayRow d={d} {...days.get(o.d)} live={s.live} cols={cols} oc={oc} L={L} />}
                    <tr>
                      <td><button type="button" className="pf-link" aria-expanded={open === o.id} onClick={() => setOpen(open === o.id ? null : o.id)}>{o.no}</button> <span className="pf-small">{sort === "new" ? o.tr || "" : `${dayName(o.d)}${o.tr ? `, ${o.tr}` : ""}`}</span><div className="only-s pf-small">{status}</div></td>
                      <td className="hide-s">{status}</td>
                      <td className="hide-s" title={o.city}><div className="city">{o.city || "—"}</div></td>
                      <MoneyCells v={f} cols={cols} oc={oc} one wait={s.live && !o.counted} sale={o.stage === "delivered" ? num(f.sale) : <span className="pf-small">({num(o.cod)})</span>} />
                      <ResultCells o={o} live={s.live} L={L} />
                    </tr>
                    {open === o.id && (
                      <tr className="sub"><td colSpan={span}><div className="pf-detail">
                        <OrderItems o={o} p={p} L={L} />
                        <div>
                          <Sequence v={f} L={L} result={s.live && !o.counted ? L("Abhi asal profit mein nahi gina", "Not in the real profit yet") : undefined} extra={{ ads: s.live ? (o.src == null ? "" : `(${L(`${dayName(o.d)}, isi campaign ke orders pe`, `${dayName(o.d)}, over this campaign's orders`)})`) : `(${L(`${dayName(o.d)} ka ${rs(d.spend)} ÷ ${d.orders}`, `${rs(d.spend)} of ${dayName(o.d)} ÷ ${d.orders}`)})` }} />
                          {payNote(o, L) && <small className="pf-small">{o.late || o.stale ? "" : "Payment: "}{payNote(o, L)}{" "}</small>}
                          {o.if_delivered != null && <small className="pf-small">{L(`Deliver ho gaya to ${rs(o.if_delivered)} bachega.`, `If it is delivered: ${rs(o.if_delivered)}.`)}</small>}
                        </div>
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
      <p className="pf-sub">{s.live ? L("Ads: us din ek campaign ka kharcha usi campaign se aaye orders pe barabar banta hai, cancel wale bhi. Organic order pe ads cost nahi lagti, aur isi ad account ke doosri website wale ads shamil nahi. Delivered, return aur wapas aane wala parcel foran ginta hai, aur jo parcel 7 din se zyada raste mein ho wo return ginta hai jab tak deliver na ho; courier ki statement aate hi andaze ki jagah us ki exact raqam lagti hai. Raqam rupay mein hai. Bracket wali raqam abhi asal profit mein nahi gini, is liye Kul aur din ki line mein bhi nahi: un orders ka faisla baqi hai. 7 din purane orders jo cancel hue ya bheje nahi gaye, loss mein gine hain. Khulasa, mahine, hafte, statement aur products sab inhi lines ka jorh hain.", "Ads: what a campaign spent on a day is split evenly over the orders it brought that day, cancelled ones too. An organic order carries no ad cost, and ads of this account for another website are left out. A delivered, returned or coming back parcel counts at once, and one on the way for more than 7 days counts as a return until it is delivered; when the courier's statement comes its exact amounts replace the estimate. Amounts are in rupees. Amounts in brackets are not in the real profit yet, so not in the Total and day lines either: those orders are still open. Orders 7 days old that were cancelled or never sent are counted as a loss. The Overview, months, weeks, statements and products are all made of these lines.") : L("Ads: jis din order aaya, us din ka poora ad spend us din ke sab orders pe barabar banta hai, cancel wale bhi. Bracket wali COD abhi mili nahi.", "Ads: the whole ad spend of the day an order came in is split evenly over that day's orders, cancelled ones too. COD in brackets was not received.")}</p>
    </>
  );
}
