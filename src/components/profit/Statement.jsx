import { useMemo, useState, Fragment } from "react";
import { parcelStatement, groupOf } from "../../lib/profitCalc";
import { rs, tone, dayName, Money, STAGES } from "./bits";
import { OrderItems, SORTS } from "./Tables";
import { vals, shownCols, useOpenCols, colCount, AllCols, MoneyHead, MoneyCells, Sequence, ResultCells, ResultKey, resultHead, MoneyNow, CourierMoney } from "./money";

// Parcel by parcel, like the courier's statement (user 2026-12-19): every order with its own charges, the ads of the day it came in
// split over that day's orders, and its profit or loss at the end. On top: what all of them made together.

const GROUPS = [
  ["delivered", "Delivered parcel", "Delivered parcels", "var(--ne-success)"],
  ["returned", "Returned parcel", "Returned parcels", "var(--ne-danger)"],
  ["lost", "Gum / damage parcel", "Lost / damaged parcels", "var(--ne-danger)"],
  ["cancelled", "Cancel orders (sale nahi hui)", "Cancelled orders (no sale)", "var(--ne-muted)"],
  ["open", "Faisla baqi (sale abhi nahi gini)", "Not settled yet (sale not counted)", "var(--ne-accent)"],
];
/** the top of the page when every order's payment and source are known: settled parcels, and where the rest of the money is */
function LiveTop({ s, L }) {
  const t = s.total, x = t.real, of = (g) => s.orders.filter((o) => o.end === g), sum = (l) => l.reduce((a, o) => a + o.profit, 0);
  const tile = (k, v, note) => <div key={k}><span>{k}</span><b>{v}</b><small>{note}</small></div>;
  const kinds = [["delivered", "Har delivered pe", "Per delivered"], ["returned", "Har return pe", "Per return"], ["lost", "Har gum parcel pe", "Per lost parcel"]].map(([g, ur, en]) => [L(ur, en), of(g)]).filter(([, l]) => l.length);
  return (
    <>
      <div className="pf-two even">
        <div className="pf-card pf-hero">
          <span className="k">{L("Asal profit", "Real profit")}</span>
          <span className={`v ${tone(t.profit.real)}`}>{rs(t.profit.real)}</span>
          <span className="s">{L(`${t.real_n} parcel deliver ya return hue (wapas aane wale bhi), har kharcha aur 7 din purane cancel orders ke ads kaat ke. Raste wale orders ka paisa invested hai, nuqsan nahi.`, `${t.real_n} parcels delivered or returned (also those coming back), after every cost and the ads of cancelled orders older than 7 days. Money in orders still on the way is invested, not lost.`)}{t.other > 0 && ` ${L(`Salary aur baqi kharcha ${rs(t.other)} kat chuka.`, `Salary and other expenses of ${rs(t.other)} are taken off.`)}`}</span>
          <div className="minis">{kinds.map(([k, l]) => <div key={k}><span>{k}</span><b className={tone(sum(l))}>{rs(sum(l) / l.length)}</b></div>)}<div><span>{L("Paid parcels ka", "Of paid parcels")}</span><b className={tone(t.firm)}>{rs(t.firm)}</b></div>{Math.round(t.gone) > 0 && <div><span>{L("Cancel orders pe", "On cancelled orders")}</span><b className="neg">{rs(-t.gone)}</b></div>}</div>
        </div>
        <MoneyNow t={t} L={L} />
      </div>
      <CourierMoney t={t} L={L} />
      <div className="pf-tiles">
        {tile("Sale (COD)", rs(x.sale), L(`${t.real_delivered} delivered`, `${t.real_delivered} delivered`))}
        {tile("Product + packing", rs(x.cost + x.packing), L("deliver aur return ki", "of delivered and returned"))}
        {tile("Courier", rs(x.courier + x.tax + x.return_courier), L("fee, fuel, VAT, tax", "fee, fuel, VAT, tax"))}
        {Math.round(x.svc_ads + x.svc_cs) > 0 && tile("Services", rs(x.svc_ads + x.svc_cs), [x.svc_ads > 0 && `Neezi Ads ${rs(x.svc_ads)}`, x.svc_cs > 0 && `CS ${rs(x.svc_cs)}`].filter(Boolean).join(", "))}
        {tile("Ads", rs(t.ads_real), L(`delivered, return, cancel ke, kul ${rs(t.ads + t.ads_tax)}`, `all but open orders, of ${rs(t.ads + t.ads_tax)}`))}
      </div>
      {t.missing_cost > 0 && <div className="pf-note">{L(`${t.missing_cost} orders ke product ki cost nahi lagi, unka profit asal se zyada dikhega. Products tab mein cost add karein.`, `${t.missing_cost} orders have a product without a cost, so their profit looks too high. Add the cost on the Products tab.`)}</div>}
    </>
  );
}
/** "Ads Rs 4,777 / 24 ad orders", and how many came without an ad */
const dayAds = (d, live, L) => {
  if (!live) return L(`Ads ${rs(d.spend)} ÷ ${d.orders} orders = ${rs(d.per)} har order`, `Ads ${rs(d.spend)} ÷ ${d.orders} orders = ${rs(d.per)} per order`);
  const from = d.from || 0, none = d.orders - from;
  return `${L(`Is store ke ads ${rs(d.spend)} ÷ ${from} ads wale orders = ${rs(d.per)} average`, `This store's ads ${rs(d.spend)} ÷ ${from} orders from ads = ${rs(d.per)} on average`)}${none > 0 ? L(`, ${none} organic order (ads cost 0)`, `, ${none} organic (no ad cost)`) : ""}`;
};

/** the header of a day: the totals of its orders under every column */
function DayRow({ d, x, live, cols, oc, L }) {
  const parts = [["delivered", "delivered", "delivered"], ["returned", "return", "returned"], ["returning", "wapas aa rahe", "coming back"], ["lost", "gum", "lost"], ["cancelled", "cancel", "cancelled"], ["open", "baqi", "open"]].filter(([k]) => x.stages[k]).map(([k, ur, en]) => `${x.stages[k]} ${L(ur, en)}`).join(", ");
  return (
    <tr className="day">
      <td><b>{dayName(d.day)}</b><div className="pf-small">{x.n} orders</div><div className="only-s pf-small">{parts}</div></td>
      <td className="hide-s" colSpan={2}><span>{parts}</span><div className="pf-small">{dayAds(d, live, L)}</div></td>
      <MoneyCells v={x.v} cols={cols} oc={oc} />
      {live && <td className="hide-s">{Math.round(x.invested) ? rs(x.invested) : "—"}</td>}
      {x.counted ? <Money n={x.real} /> : <td><span className="pf-small">{L("baqi", "waiting")}</span></td>}
    </tr>
  );
}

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
          <span className="s">{L(`${x.n} orders ka hisab, har kharcha kaat ke.`, `${x.n} orders, after every cost.`)} {g.open.n > 0 && L(`${g.open.n} orders ka faisla baqi hai, un pe abhi sirf ads${x.svc_cs > 0 ? " aur CS" : ""} ka kharcha laga hai.`, `${g.open.n} are not settled yet and only carry their ads${x.svc_cs > 0 ? " and CS fee" : ""} so far.`)}</span>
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
        {Math.round(x.svc_ads + x.svc_cs) > 0 && tile("Services", rs(x.svc_ads + x.svc_cs), [x.svc_ads > 0 && `Neezi Ads ${rs(x.svc_ads)}`, x.svc_cs > 0 && `CS ${rs(x.svc_cs)}`].filter(Boolean).join(", "))}
        {tile("Ad spend", rs(spend), L(`${rs(x.n ? x.ads / x.n : 0)} har order pe`, `${rs(x.n ? x.ads / x.n : 0)} per order`))}
        {tile(L("Delivered, profit mein", "Delivered, in profit"), x.won, L("parcel", "parcels"), x.won ? "pos" : "")}
        {tile(L("Delivered, nuqsan mein", "Delivered, at a loss"), x.lost_n, L("parcel", "parcels"), x.lost_n ? "neg" : "")}
      </div>
      {s.total.missing_cost > 0 && <div className="pf-note">{L(`${s.total.missing_cost} orders ke product ki cost nahi lagi, unka profit asal se zyada dikhega. Products tab mein cost add karein.`, `${s.total.missing_cost} orders have a product without a cost, so their profit looks too high. Add the cost on the Products tab.`)}</div>}
    </>
  );
}

function Days({ days, onDay, live, L }) {
  return (
    <div className="pf-card">
      <p className="pf-sub">{L("Tareekh pe click karein to us din ke parcel khulenge.", "Click a date to open the parcels of that day.")}</p>
      <div className="pf-scroll"><table>
        <thead><tr><th>{L("Tareekh", "Date")}</th><th>{L("Orders aaye", "Orders")}</th><th>Ad spend</th><th>{live ? L("Har ads order pe", "Per order from ads") : L("Har order pe ads", "Ads per order")}</th>{live && <th>Organic</th>}<th>Delivered</th><th>Returned</th><th>Cancel</th><th>{L("Baqi", "Open")}</th><th>Sale</th>{live && <th>Invested</th>}<th>{live ? L("Asal profit", "Real profit") : "Profit / Loss"}</th></tr></thead>
        <tbody>{days.map((d) => <tr key={d.day}><td>{d.shown ? <button type="button" className="pf-link" onClick={() => onDay(d.day)}>{dayName(d.day)}</button> : dayName(d.day)}</td><td>{d.orders}</td><td>{rs(d.spend)}</td><td>{d.orders ? rs(d.per) : "—"}</td>{live && <td>{d.orders - (d.from || 0) || "—"}</td>}<td>{d.delivered}</td><td>{d.returned}</td><td>{d.cancelled}</td><td>{d.open}</td><td>{rs(d.sale)}</td>{live && <td>{rs(d.invested || 0)}</td>}<Money n={d.orders ? d.profit : -d.spend} /></tr>)}
          {!days.length && <tr><td colSpan={live ? 12 : 10}>{L("Is period mein koi order nahi.", "No orders in this period.")}</td></tr>}</tbody>
      </table></div>
    </div>
  );
}

const SIZE = 100;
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
  const oc = useOpenCols(), taxPct = Number(p.settings?.meta_tax_pct) || 0;
  const v = useMemo(() => new Map(t.rows.map((o) => [o.id, vals(o.m, { adsIn: o.ads, taxPct, net: o.profit })])), [t, taxPct]);
  const cols = useMemo(() => shownCols([...v.values()]), [v]);
  const sums = useMemo(() => { const x = {}; for (const r of list) for (const [k, n] of Object.entries(v.get(r.id))) x[k] = (x[k] || 0) + n; return x; }, [list, v]);
  const daySums = useMemo(() => {
    const m = new Map();
    for (const o of list) {
      if (!m.has(o.d)) m.set(o.d, { v: {}, n: 0, invested: 0, real: 0, counted: 0, stages: {} });
      const x = m.get(o.d), g = o.stage === "returning" ? o.stage : groupOf(o.stage);
      for (const [k, n] of Object.entries(v.get(o.id))) x.v[k] = (x.v[k] || 0) + n;
      x.n++; x.invested += o.invested || 0; x.stages[g] = (x.stages[g] || 0) + 1;
      if (!s.live || o.counted) { x.real += o.profit; x.counted++; }
    }
    return m;
  }, [list, v, s.live]);
  const byDay = Object.fromEntries(t.days.map((d) => [d.day, d]));
  const pages = Math.max(1, Math.ceil(list.length / SIZE)), at = Math.min(page, pages - 1);
  const set = (f) => (v) => { f(v); setPage(0); setOpen(null); };
  const have = Object.keys(STAGES).filter((k) => s.total[k] > 0);
  const span = 3 + colCount(cols, oc.open) + (s.live ? 2 : 1);
  const shown = list.slice(at * SIZE, at * SIZE + SIZE);

  return (
    <>
      {s.live ? <LiveTop s={s} L={L} /> : <Dashboard t={t} s={s} order={order} L={L} />}
      <div className="pf-row pf-view">
        <div className="pf-seg small" role="group" aria-label={L("Hisab", "View")}>{[["parcels", L("Har parcel", "Every parcel")], ["days", L("Din ke hisab se", "Day by day")]].map(([k, n]) => <button key={k} type="button" aria-pressed={view === k} onClick={() => setView(k)}>{n}</button>)}</div>
      </div>
      {view === "days" ? <Days live={s.live} days={t.days} L={L} onDay={(d) => { set(setDay)(d); setView("parcels"); }} /> : (
        <div className="pf-card">
          <div className="pf-tools">
            <input type="search" placeholder={L("Order, tracking, sheher ya product", "Order, tracking, city or product")} aria-label={L("Parcel dhoondein", "Find a parcel")} value={q} onChange={(e) => set(setQ)(e.target.value)} />
            <select aria-label="Status" value={stage} onChange={(e) => set(setStage)(e.target.value)}><option value="">{L("Sab status", "All statuses")} ({t.rows.length})</option>{have.map((k) => <option key={k} value={k}>{L(STAGES[k][0], STAGES[k][1])} ({s.total[k]})</option>)}</select>
            <select aria-label={L("Tareekh", "Date")} value={day} onChange={(e) => set(setDay)(e.target.value)}><option value="">{L("Sab tareekhein", "All dates")}</option>{t.days.filter((d) => d.shown).map((d) => <option key={d.day} value={d.day}>{dayName(d.day)} ({d.shown})</option>)}</select>
            <select aria-label={L("Tarteeb", "Sort")} value={sort} onChange={(e) => set(setSort)(e.target.value)}>{SORTS.map(([k, ur, en]) => <option key={k} value={k}>{L(ur, en)}</option>)}</select>
            <AllCols cols={cols} oc={oc} L={L} />
          </div>
          {s.live && <ResultKey L={L} />}
          <div className="pf-scroll"><table className="pf-orders pf-state">
            <MoneyHead lead={[["o", L("Parcel", "Parcel")], ["st", "Status", "hide-s"], ["c", L("Sheher", "City"), "hide-s"]]} tail={resultHead(s.live, L)} cols={cols} oc={oc} L={L} />
            <tbody>
              <tr className="total"><td>{L("Kul", "Total")}<span className="only-s">, {list.length} orders</span></td><td className="hide-s">{list.length} orders</td><td className="hide-s" /><MoneyCells v={sums} cols={cols} oc={oc} />{s.live && <td className="hide-s">{rs(list.reduce((a, o) => a + o.invested, 0))}</td>}<Money n={s.live ? list.reduce((a, o) => a + (o.counted ? o.profit : 0), 0) : sums.net || 0} /></tr>
              {shown.map((o, i) => {
                const status = <span className="pf-st"><i style={{ background: STAGES[o.stage][2] }} />{L(STAGES[o.stage][0], STAGES[o.stage][1])}</span>;
                const f = v.get(o.id), d = byDay[o.d], first = sort === "new" && (i === 0 || shown[i - 1].d !== o.d);
                return (
                  <Fragment key={o.id}>
                    {first && <DayRow d={d} x={daySums.get(o.d)} live={s.live} cols={cols} oc={oc} L={L} />}
                    <tr>
                      <td><button type="button" className="pf-link" aria-expanded={open === o.id} onClick={() => setOpen(open === o.id ? null : o.id)}>{o.no}</button><div className="pf-small">{sort === "new" ? o.tr || "" : `${dayName(o.d)}${o.tr ? `, ${o.tr}` : ""}`}</div><div className="only-s pf-small">{status}</div></td>
                      <td className="hide-s">{status}</td>
                      <td className="hide-s">{o.city || "—"}</td>
                      <MoneyCells v={f} cols={cols} oc={oc} sale={o.stage === "delivered" ? rs(f.sale) : <span className="pf-small">({rs(o.cod)})</span>} />
                      <ResultCells o={o} live={s.live} L={L} />
                    </tr>
                    {open === o.id && (
                      <tr className="sub"><td colSpan={span}><div className="pf-detail">
                        <OrderItems o={o} p={p} L={L} />
                        <div>
                          <Sequence v={f} L={L} result={s.live && !o.counted ? L("Abhi asal profit mein nahi gina", "Not in the real profit yet") : undefined} extra={{ ads: s.live ? (o.src == null ? "" : `(${L(`${dayName(o.d)}, isi campaign ke orders pe`, `${dayName(o.d)}, over this campaign's orders`)})`) : `(${L(`${dayName(o.d)} ka ${rs(d.spend)} ÷ ${d.orders}`, `${rs(d.spend)} of ${dayName(o.d)} ÷ ${d.orders}`)})` }} />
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
      <p className="pf-sub">{s.live ? L("Ads: us din ek campaign ka kharcha usi campaign se aaye orders pe barabar banta hai, cancel wale bhi. Organic order pe ads cost nahi lagti, aur isi ad account ke doosri website wale ads shamil nahi. Delivered, return aur wapas aane wala parcel foran ginta hai; courier ki statement aate hi andaze ki jagah us ki exact raqam lagti hai. Upar wali Kul line mein har dikhaye gaye order ka kharcha hai, asal profit mein raste wale orders ke siwa sab, aur 7 din purane cancel orders ka nuqsan.", "Ads: what a campaign spent on a day is split evenly over the orders it brought that day, cancelled ones too. An organic order carries no ad cost, and ads of this account for another website are left out. A delivered, returned or coming back parcel counts at once; when the courier's statement comes its exact amounts replace the estimate. The Total line has the costs of every order shown, its real profit all but the orders still open, and the ads of orders cancelled that are 7 days old.") : L("Ads: jis din order aaya, us din ka poora ad spend us din ke sab orders pe barabar banta hai, cancel wale bhi. Bracket wali COD abhi mili nahi.", "Ads: the whole ad spend of the day an order came in is split evenly over that day's orders, cancelled ones too. COD in brackets was not received.")}{!order && ` ${L("Yahan ads parcel ke order wale din ke hain, is liye kul Khulasa se alag ho sakta hai (wahan statement ke dinon ka ad spend lagta hai).", "Here the ads are those of the day the order came in, so the total can differ from the Overview, which uses the ad spend of the statement's own days.")}`}</p>
    </>
  );
}
