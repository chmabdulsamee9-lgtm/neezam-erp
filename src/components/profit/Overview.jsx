import { useState } from "react";
import { metrics, simulator, findings } from "../../lib/profitCalc";
import { rs, pct, tone, dayName, periodName, periodShort } from "./bits";
import { moneyLines, useOpenCols, MoneyNow, CourierMoney } from "./money";

// The first tab of Profit / Loss: the result, how the orders moved, where the money went, what is wrong and what would help.

const SCEN = [["real", "Ab tak", "So far"], ["expected", "Expected", "Expected"], ["best", "Baqi sab deliver", "Rest all delivered"], ["approved", "Sab confirm order deliver", "All confirmed delivered"]];

/** profit of the last periods: bars from a zero line, a click opens the period */
function Trend({ kind, items, current, onPick, L }) {
  const [over, setOver] = useState(null);
  if (items.length < 2) return null;
  const max = Math.max(1, ...items.map((i) => i.profit)), min = Math.min(0, ...items.map((i) => i.profit));
  const span = max - min, zero = (max / span) * 100;
  const shown = over ?? items.find((i) => i.from === current) ?? items[items.length - 1];
  return (
    <div className="pf-card pf-trend">
      <div className="pf-trend-top">
        <h2 className="pf-h">{kind === "month" ? L("Mahina-war profit", "Profit by month") : kind === "week" ? L("Hafta-war profit", "Profit by week") : L("Statement-war profit", "Profit by statement")}</h2>
        <div className="pf-trend-read" aria-live="polite"><b className={tone(shown.profit)}>{rs(shown.profit)}</b><span>{periodName(kind, shown)}</span></div>
      </div>
      <div className="pf-bars" onMouseLeave={() => setOver(null)}>
        {items.map((i) => {
          const h = (Math.abs(i.profit) / span) * 100;
          return (
            <button key={i.from} type="button" className={`pf-bar${i.from === current ? " on" : ""}`} aria-label={`${periodName(kind, i)}: ${rs(i.profit)}`} aria-pressed={i.from === current}
              onMouseEnter={() => setOver(i)} onFocus={() => setOver(i)} onBlur={() => setOver(null)} onClick={() => onPick(i)}>
              <span className="plot"><i className={i.profit < 0 ? "down" : "up"} style={i.profit < 0 ? { top: `${zero}%`, height: `${h}%` } : { bottom: `${100 - zero}%`, height: `${h}%` }} /><u style={{ top: `${zero}%` }} /></span>
              <span className="x">{periodShort(kind, i)}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** how the orders moved, with their rates and those of the period before */
function Counts({ t, m, pm, L }) {
  const of = (n, all) => (all ? pct(n / all) : "—"), open = t.pending + t.approved + t.transit;
  const cells = [
    [L("Orders aaye", "Orders received"), t.orders, ""],
    [L("Confirm hue", "Confirmed"), t.confirmed, L(`${pct(m.confirm)} orders ka`, `${pct(m.confirm)} of orders`), "", pm?.confirm],
    [L("Cancel hue", "Cancelled"), t.cancelled, L(`${pct(m.cancel)} orders ka`, `${pct(m.cancel)} of orders`), "", pm?.cancel],
    [L("Dispatch hue", "Dispatched"), t.dispatched, L(`${pct(m.dispatch)} confirm ka`, `${pct(m.dispatch)} of confirmed`), "", pm?.dispatch],
    [L("Deliver hue", "Delivered"), t.delivered, L(`${pct(m.delivery)} dispatch ka`, `${pct(m.delivery)} of dispatched`), "var(--ne-success)", pm?.delivery],
    [L("Return, wapas aa rahe", "Returned, coming back"), t.back, L(`${pct(m.returned)} dispatch ka`, `${pct(m.returned)} of dispatched`), "var(--ne-danger)", pm?.returned],
    [L("Raste mein", "On the way"), t.transit, <>{L(`${of(t.transit, t.dispatched)} dispatch ka`, `${of(t.transit, t.dispatched)} of dispatched`)}{t.late > 0 && <><br />{L(`${t.late} ko 7+ din, return gina`, `${t.late} late, as returns`)}</>}</>, "var(--ne-accent)"],
    [L("Faisla baqi", "Still open"), open, L(`${t.pending} confirm hona, ${t.approved} book hona baqi`, `${t.pending} to confirm, ${t.approved} to book`)],
  ];
  return <div className="pf-tiles pf-counts">{cells.map(([k, n, note, dot, was]) => <div key={k}><span>{dot && <i style={{ background: dot }} />}{k}</span><b>{n.toLocaleString()}</b><small>{note}{was != null && <><br />{L("pichla", "before")} {pct(was)}</>}</small></div>)}</div>;
}

function Breakdown({ t, basis, exp, L }) {
  const [sc, setSc] = useState("real");
  const s = basis === "statement" ? "real" : sc;
  const lines = moneyLines(t, s).filter(([id, , , n]) => id === "sale" || Math.round(n) !== 0);
  const sale = lines[0][3], per = s === "real" ? t.real_delivered : 0, oc = useOpenCols();
  const line = (id, label, n, cls, btn) => (
    <tr key={id} className={cls}>
      <td>{btn || label}</td>
      <td className="barcol" aria-hidden="true"><i className={id === "sale" ? "sale" : "out"} style={{ width: `${sale > 0 ? Math.min(100, (Math.abs(n) / sale) * 100) : 0}%` }} /></td>
      <td>{rs(n)}</td><td>{sale > 0 ? pct(Math.abs(n) / sale) : "—"}</td>{per > 0 && <td className="hide-s">{rs(n / per)}</td>}
    </tr>
  );
  return (
    <div className="pf-card">
      <div className="pf-row">
        <h2 className="pf-h">{L("Paisa kahan gaya", "Where the money went")}</h2>
        {basis === "order" && <div className="pf-seg small" role="group" aria-label={L("Hisab", "View")}>{SCEN.map(([k, ur, en]) => <button key={k} type="button" aria-pressed={sc === k} onClick={() => setSc(k)}>{L(ur, en)}</button>)}</div>}
      </div>
      <div className="pf-scroll"><table className="pf-money">
        <thead><tr><th /><th className="barcol" aria-hidden="true" /><th>{L("Raqam", "Amount")}</th><th>{L("Sale ka hissa", "Share of sales")}</th>{per > 0 && <th className="hide-s">{L("Har delivered pe", "Per delivered")}</th>}</tr></thead>
        <tbody>
          {lines.flatMap(([id, ur, en, n, parts]) => {
            const more = parts.length > 1, on = more && oc.open[id];
            const btn = more && <button type="button" className="pf-colbtn" aria-expanded={!!on} onClick={() => oc.toggle(id)}>{L(ur, en)}<span aria-hidden="true">{on ? "−" : "+"}</span></button>;
            return [line(id, L(ur, en), n, id === "sale" ? "main" : "", btn), ...(on ? parts.map(([k, pur, pen, pn]) => line(k, L(pur, pen), pn, "part")) : [])];
          })}
          <tr className="sum"><td>Net profit</td><td className="barcol" aria-hidden="true"><i className={t.profit[s] < 0 ? "out" : "gain"} style={{ width: `${sale > 0 ? Math.min(100, (Math.abs(t.profit[s]) / sale) * 100) : 0}%` }} /></td><td className={tone(t.profit[s])}>{rs(t.profit[s])}</td><td>{sale > 0 ? pct(t.profit[s] / sale) : "—"}</td>{per > 0 && <td className="hide-s">{rs(t.profit[s] / per)}</td>}</tr>
        </tbody>
      </table></div>
      {s === "expected" && <p className="pf-sub">{`${recordText(exp, L)} ${L("Jis product ke apne 20 parcel band ho chuke hon, us pe usi ki delivery lagti hai. 7 din se purana order jo confirm nahi hua, cancel gina hai.", "A product with 20 closed parcels of its own uses its own delivery rate. An order not confirmed for more than 7 days counts as cancelled.")}`}</p>}
      {s === "approved" && <p className="pf-sub">{L("Ye sirf andaza hai: har confirm order ko deliver maana hai, returns ka nuqsan shamil nahi.", "Only an estimate: every confirmed order is taken as delivered, without any returns.")}</p>}
    </div>
  );
}

function PerOrder({ t, m, pm, basis, L }) {
  const bad = basis === "order" && m.breakeven_order != null && m.cpa_order > m.breakeven_order;
  const rows = basis === "order" ? [
    [L("CPA, har aane wale order pe", "CPA per order received"), rs(m.cpa_order), "", pm?.cpa_order],
    [L("CPA, har confirm order pe", "CPA per confirmed order"), rs(m.cpa_confirmed)],
    [L("CPA, har delivered order pe", "CPA per delivered order"), rs(m.cpa_delivered), "", pm?.cpa_delivered],
    [L("Break-even CPA (is se upar nuqsan)", "Break-even CPA (a loss above this)"), rs(m.breakeven_order), bad ? "neg" : "pos"],
  ] : [[L("Ads, har delivered order pe", "Ads per delivered order"), rs(m.cpa_delivered)]];
  rows.push(
    [L("Average sale, har delivered order", "Average sale per delivered order"), rs(m.aov)],
    [L("ROAS (delivered sale / in ke ads)", "ROAS (delivered sales / their ads)"), m.roas == null ? "—" : m.roas.toFixed(2)],
    [L("Courier fee aur tax, har delivered", "Courier fee and tax per delivered"), rs(m.courier_delivered)],
    [L("Profit, har delivered order", "Profit per delivered order"), rs(m.profit_delivered), tone(m.profit_delivered ?? 0), pm?.profit_delivered],
  );
  return (
    <div className="pf-card">
      <h2 className="pf-h">{L("Har order ka average", "Average per order")}</h2>
      <dl className="pf-list">{rows.map(([k, v, c, before]) => <div key={k}><dt>{k}{before != null && <small> {L("pichla", "before")} {rs(before)}</small>}</dt><dd className={c || ""}>{v}</dd></div>)}</dl>
      {basis === "order" && t.ads > 0 && m.breakeven_order != null && <p className={`pf-verdict ${bad ? "bad" : "ok"}`}>{bad ? L(`Ek order ${rs(m.cpa_order)} ka par raha hai, magar ${rs(m.breakeven_order)} se zyada pe nuqsan hai.`, `An order costs ${rs(m.cpa_order)} in ads, but above ${rs(m.breakeven_order)} you lose money.`) : L(`Ek order pe ${rs(m.breakeven_order - m.cpa_order)} ki gunjaish hai.`, `You have ${rs(m.breakeven_order - m.cpa_order)} of room per order.`)}</p>}
    </div>
  );
}

function Returns({ s, m, L, onOpen }) {
  const t = s.total, ads = s.orders.filter((o) => (o.end || o.stage) === "returned").reduce((a, o) => a + o.ads, 0);
  return (
    <div className="pf-card pf-loss">
      <h2 className="pf-h">{L("Returns ka seedha nuqsan", "Straight loss on returns")}</h2>
      <span className="big neg">{rs(-m.return_total)}</span>
      <span className="s">{L(`${t.back} parcel wapas aaye ya aa rahe hain${t.late ? ` aur ${t.late} ko 7 din se zyada ho gaye` : ""}, har ek pe ${rs(m.return_each)} gaye`, `${t.back} parcels came back or are on their way back${t.late ? `, ${t.late} are late and counted too` : ""}, ${rs(m.return_each)} lost on each`)}</span>
      <dl className="pf-list">
        <div><dt>{L("Courier charges", "Courier charges")}</dt><dd>{rs(t.real.return_courier)}</dd></div>
        <div><dt>{L("Packing / product ka nuqsan", "Packing and product loss")}</dt><dd>{rs(t.real.return_loss)}</dd></div>
        <div><dt>{L("Har delivered order pe iska bojh", "Added to each delivered order")}</dt><dd>{rs(m.return_on_delivered)}</dd></div>
        <div><dt>{L("In orders pe lage ads (ads mein gine hain)", "Ads spent on them (already in ads)")}</dt><dd>{rs(ads)}</dd></div>
      </dl>
      <button type="button" className="pf-btn" onClick={onOpen}>{L("Sheher aur wajah dekhein", "See cities and reasons")}</button>
    </div>
  );
}

const REASON = (r) => String(r || "").replace(/_/g, " ");
function findingText(f, L) {
  const v = f.v;
  const t = {
    missing_cost: () => [L(`${v.n} variant ki cost nahi lagi`, `${v.n} ${v.n === 1 ? "variant has" : "variants have"} no cost`), L(`${v.orders} order ka profit asal se zyada dikh raha hai. Cost daal dein.`, `The profit of ${v.orders} ${v.orders === 1 ? "order" : "orders"} looks higher than it is. Add the cost.`)],
    stuck: () => [L(`${v.n} parcel 7 din se zyada raste mein hain`, `${v.n} ${v.n === 1 ? "parcel is" : "parcels are"} on the way for more than 7 days`), L("Aise 100 mein se sirf 18 deliver hote hain. Aaj hi courier aur customer se baat karein. Raqam inka COD hai.", "Only 18 in 100 of such parcels are delivered. Call the courier and the customer today. The amount is their COD.")],
    return_stuck: () => [L(`${v.n} return parcel abhi tak wapas nahi pohnche`, `${v.n} returns have not reached you yet`), L("15 din se zyada ho gaye. Raqam inke maal ki cost hai, courier se wapsi pakki karein.", "Booked over 15 days ago. The amount is the cost of the goods, so follow up with the courier.")],
    not_booked: () => [L(`${v.n} confirm order book nahi hue`, `${v.n} confirmed orders are not booked`), L("2 din ya zyada ho gaye. Aaj hi book karein, raqam inka COD hai.", "Waiting for 2 days or more. Book them today. The amount is their COD.")],
    lost: () => [L(`${v.n} parcel gum ya damage`, `${v.n} parcels lost or damaged`), L("Courier se claim karein. Raqam inka COD hai.", "Claim them from the courier. The amount is their COD.")],
    below_cost: () => [L(`${v.n} order nuqsan pe bike`, `${v.n} orders sold at a loss`), L(`Ads se pehle hi nuqsan hai, yani price ya discount ghalat hai: ${v.list.join(", ")}`, `They lose money even before ads, so check the price or discount: ${v.list.join(", ")}`)],
    unlinked_ads: () => [L(`${rs(v.spend)} ke ads ka product maloom nahi`, `${rs(v.spend)} of ads have no product`), L("Ye kharcha store ke total se kata hai. Ads page pe product chun lein to product ka hisab bhi theek ho jayega.", "It is taken off the store's total. Pick the product on the Ads page and the product's numbers become right too.")],
    delivery: () => [L(`Band hue parcels mein se ${pct(v.ratio)} deliver hue, ${v.n} return pe ${rs(v.lost)} gaye`, `${pct(v.ratio)} of the closed parcels were delivered, ${v.n} returns cost ${rs(v.lost)}`), L("Dispatch se pehle call ya WhatsApp pe pakka karein, aur deliver fail hote hi usi din customer se baat karein. Delivery 5% barhe to itna faida:", "Confirm by call or WhatsApp before dispatch, and speak to the customer the same day a delivery fails. Worth, if delivery rises by 5 points:")],
    cpa_high: () => [L("Ads mehnge par rahe hain", "Ads cost too much per order"), L(`CPA ${rs(v.cpa)} hai, break-even ${rs(v.be)} hai. Jin ad sets ka CPA is se upar hai unhe band ya kam karein.`, `CPA is ${rs(v.cpa)} and break-even is ${rs(v.be)}. Stop or cut the ad sets above that.`)],
    cpa_ok: () => [L("CPA theek hai", "CPA is fine"), L(`CPA ${rs(v.cpa)} hai aur ${rs(v.be)} tak profit rehta hai. Budget barhate waqt is had ka khayal rakhein.`, `CPA is ${rs(v.cpa)} and you stay in profit up to ${rs(v.be)}. Keep below it when you raise the budget.`)],
    pending: () => [L(`${v.n} order abhi confirm nahi hue`, `${v.n} orders are not confirmed yet`), L("Dobara call karein ya WhatsApp message bhejein. Ads ka kharcha in pe ho chuka hai, confirm hue to lagbhag itna faida:", "Call again or send a WhatsApp message. Their ads are already paid. Roughly worth, if they confirm as usual:")],
    confirm: () => [L(`Confirmation sirf ${pct(v.ratio)} hai`, `Only ${pct(v.ratio)} of orders are confirmed`), L("Order aate hi pehle ghante mein call karein, aur checkout pe phone number check karein. 5% barhe to:", "Call within the first hour and check phone numbers at checkout. Worth, if it rises by 5 points:")],
    product_loss: () => [L(`${v.title} nuqsan mein hai`, `${v.title} is losing money`), L(`${rs(v.ads)} ads lage aur ${v.delivered} order deliver hue. Ads band karein ya price aur offer badlein.`, `${rs(v.ads)} of ads for ${v.delivered} delivered orders. Stop the ads or change the price and offer.`)],
    cities: () => [L("In shehron se return zyada aate hain", "These cities return the most"), `${v.list.map((c) => L(`${c.city} (${c.n} mein se ${pct(c.ratio)} deliver)`, `${c.city} (${pct(c.ratio)} of ${c.n} delivered)`)).join(", ")}. ${L("Yahan advance ya pakki confirmation ke baad bhejein. Raqam returns pe gaya kharcha hai.", "Ask for an advance or a firm confirmation here. The amount is what their returns cost.")}`],
    reasons: () => [L("Return ki bari wajah", "Why parcels come back"), `${v.list.map((r) => `${REASON(r.reason)} ${pct(r.share)}`).join(", ")}. ${L("Pehli wajah pe pehle kaam karein.", "Work on the first one first.")}`],
    slow_booking: () => [L("Der se book hue orders kam deliver hote hain", "Orders booked late are delivered less"), L(`1 din mein book: ${pct(v.fast)} delivery. 3 din ya zyada: ${pct(v.slow)} (${v.n} parcel). Jaldi book karne pe lagbhag itna faida:`, `Booked within a day: ${pct(v.fast)} delivered. After 3 days or more: ${pct(v.slow)} (${v.n} parcels). Booking faster is worth roughly:`)],
    upsell: () => [L(`${v.best} zyada kamata hai`, `${v.best} earns more`), L(`${v.title}: ${v.best} har delivered pe ${rs(v.bestEach)} deta hai, ${v.main} ${rs(v.mainEach)} (ads se pehle). Har 10 mein se 1 customer upar wala pack le to:`, `${v.title}: ${v.best} leaves ${rs(v.bestEach)} per delivered order, ${v.main} ${rs(v.mainEach)} (before ads). Worth, if 1 in 10 customers moves up:`)],
  }[f.id];
  return t ? t() : [f.id, ""];
}
const LEVEL = { bad: ["Masla", "Problem"], warn: ["Dhyan dein", "Check"], tip: ["Mauqa", "Opportunity"] };

function Findings({ list, L, onCosts }) {
  const [more, setMore] = useState(false);
  if (!list.length) return <div className="pf-card"><h2 className="pf-h">{L("Masail aur profit barhane ke tareeqe", "Problems and ways to earn more")}</h2><p className="pf-sub">{L("Is period mein abhi kehne layak kuch nahi, orders kam hain ya sab theek hai.", "Nothing to point out: there are few orders yet, or all is well.")}</p></div>;
  return (
    <div className="pf-card">
      <h2 className="pf-h">{L("Masail aur profit barhane ke tareeqe", "Problems and ways to earn more")}</h2>
      <ul className="pf-find">
        {(more ? list : list.slice(0, 6)).map((f, i) => {
          const [title, text] = findingText(f, L);
          return (
            <li key={`${f.id}${i}`}>
              <span className={`tag ${f.level}`}>{L(...LEVEL[f.level])}</span>
              <div><b>{title}</b><p>{text}{f.id === "missing_cost" && <> <button type="button" className="pf-link accent" onClick={onCosts}>{L("Cost add karein", "Add costs")}</button></>}</p></div>
              {f.worth > 0 && <span className="worth">{rs(f.worth)}</span>}
            </li>
          );
        })}
      </ul>
      {list.length > 6 && <button type="button" className="pf-btn" onClick={() => setMore(!more)}>{more ? L("Kam dikhayein", "Show less") : L(`Baqi ${list.length - 6} bhi dikhayein`, `Show ${list.length - 6} more`)}</button>}
    </div>
  );
}

/** what if: the profit at other rates */
function WhatIf({ s, p, L }) {
  const sim = simulator(s, p);
  const [r, setR] = useState({});
  if (!sim) return null;
  const v = { ...sim.base, ...r }, now = s.total.profit.expected, then = sim.run(r), moved = Object.keys(r).length > 0;
  const sliders = [
    ["confirm", L("Confirmation", "Confirmation"), 0.3, 1, 0.01, pct],
    ["delivery", "Delivery", 0.2, 1, 0.01, pct],
    ["cpa", L("CPA (har aane wala order)", "CPA (per order received)"), 0, Math.max(500, Math.ceil(sim.base.cpa * 2 / 50) * 50), 5, rs],
    ["aov", L("Average sale", "Average sale"), Math.floor(sim.base.aov * 0.5 / 50) * 50, Math.ceil(sim.base.aov * 1.6 / 50) * 50, 10, rs],
  ];
  return (
    <div className="pf-card">
      <div className="pf-row"><h2 className="pf-h">{L("Agar ye badal jaye to profit kitna hoga?", "What would the profit be if this changed?")}</h2>{moved && <button type="button" className="pf-btn" onClick={() => setR({})}>{L("Asal pe wapas", "Back to actual")}</button>}</div>
      <div className="pf-sim">
        <div className="knobs">
          {sliders.map(([k, name, min, max, step, f]) => (
            <label key={k}><span>{name}<b>{f(v[k])}</b></span>
              <input type="range" min={min} max={max} step={step} value={v[k]} onChange={(e) => setR({ ...r, [k]: Number(e.target.value) })} />
              <small>{L("Abhi", "Now")} {f(sim.base[k])}</small>
            </label>
          ))}
        </div>
        <div className="ans">
          <span className="k">{moved ? L("To expected profit", "Expected profit would be") : L("Abhi expected profit", "Expected profit now")}</span>
          <span className={`big ${tone(then)}`}>{rs(then)}</span>
          {moved && <span className="s">{then >= now ? L(`${rs(then - now)} zyada`, `${rs(then - now)} more`) : L(`${rs(now - then)} kam`, `${rs(now - then)} less`)}</span>}
        </div>
      </div>
    </div>
  );
}

/** what the expected profit goes by */
const recordText = (e, L) => (e.own
  ? L(`Expected: aap ke ${dayName(e.from)} se ${dayName(e.to)} ke record pe, ${pct(1 - e.go)} cancel aur bheje hue mein se ${pct(e.delivery)} deliver.`, `Expected goes by your record of ${dayName(e.from)} to ${dayName(e.to)}: ${pct(1 - e.go)} cancelled, ${pct(e.delivery)} of the parcels sent were delivered.`)
  : L(`Expected: store ka record abhi kam hai, is liye ${pct(1 - e.go)} cancel aur bheje hue mein se ${pct(e.delivery)} deliver maana hai.`, `Expected: this store has too little record yet, so ${pct(1 - e.go)} cancelled and ${pct(e.delivery)} of the parcels sent delivered is assumed.`));

export default function Overview({ p, s, prev, kind, name, trend, onPick, onTab, onCosts, L }) {
  const t = s.total, basis = s.basis, m = metrics(t, basis), pm = prev ? metrics(prev.total, basis) : null;
  const payable = t.now.sale - t.now.courier - t.now.tax - t.now.return_courier;
  const open = t.transit + t.returning + t.approved;
  if (!t.orders && !t.ads && !t.other) return <div className="pf-card pf-empty">{L("Is period mein koi order ya kharcha nahi.", "No orders or expenses in this period.")}</div>;
  const was = (v, f = pct) => (v == null ? null : <small>{L("pichla", "before")} {f(v)}</small>);
  return (
    <>
      <div className="pf-top">
        <div className="pf-card pf-hero">
          <span className="k">{p.facts ? L("Asal profit", "Real profit") : basis === "statement" ? L("Is statement ka net profit", "Net profit of this statement") : L("Net profit ab tak", "Net profit so far")}, {name}</span>
          <span className={`v ${tone(t.profit.real)}`}>{rs(t.profit.real)}</span>
          <span className="s">{p.facts
            ? L(`${t.real_n - t.late} parcel deliver ya return hue (wapas aane wale bhi)${t.late ? `, aur ${t.late} parcel 7 din se zyada raste mein hain, unhein return gina hai` : ""}. 7 din purane orders jo cancel hue ya bheje nahi gaye, unke ads bhi kat chuke. ${t.got_n} ki payment courier se aa chuki. Raste wale orders ka paisa invested hai.`, `${t.real_n - t.late} parcels delivered or returned (also those coming back)${t.late ? `, ${t.late} on the way for more than 7 days counted as returns` : ""}, less the ads of orders older than 7 days that were cancelled or never sent. The courier has paid ${t.got_n} of them. Money in orders still on the way is invested.`)
            : basis === "statement"
            ? L(`${t.delivered} parcel deliver aur ${t.returned} return hue. Ads inhi dino ke hain.`, `${t.delivered} parcels delivered and ${t.returned} returned. Ads are those of the same days.`)
            : open ? L(`Is mein ${t.delivered + t.returned + t.lost} parcel ka hisab band hai, magar ads poore kat chuke hain. ${open} parcel ka faisla baqi hai.`, `${t.delivered + t.returned + t.lost} parcels are settled, but all the ads are already taken off. ${open} parcels are still open.`)
              : L("Sab parcel ka hisab band ho chuka hai, ye final hai.", "Every parcel is settled, this is final.")}</span>
          <div className="minis">
            {basis === "statement" ? (
              <>
                <div><span>{L("Courier se milna chahiye", "Courier should pay")}</span><b>{rs(payable)}</b></div>
                <div><span>{L("Delivered COD", "Delivered COD")}</span><b>{rs(t.now.sale)}</b></div>
                <div><span>{L("Courier ne kaata", "Courier deducted")}</span><b>{rs(t.now.sale - payable)}</b></div>
              </>
            ) : (
              <>
                <div><span>Expected</span><b className={tone(t.profit.expected)}>{rs(t.profit.expected)}</b></div>
                <div><span>{L("Baqi sab deliver hon to", "If the rest deliver")}</span><b className={tone(t.profit.best)}>{rs(t.profit.best)}</b></div>
                {p.facts ? <><div><span>Invested</span><b>{rs(t.invested)}</b></div><div><span>{L("Paid parcels ka profit", "Profit of paid parcels")}</span><b className={tone(t.firm)}>{rs(t.firm)}</b></div></> : <div><span>{L("Pichla period", "Previous period")}</span><b className={prev ? tone(prev.total.profit.real) : ""}>{prev ? rs(prev.total.profit.real) : "—"}</b></div>}
              </>
            )}
          </div>
          {basis === "order" && t.pending + t.approved + t.transit > 0 && <span className="s">{recordText(p.exp, L)}</span>}
        </div>
        {kind !== "custom" && <Trend kind={kind} items={trend} current={s.from} onPick={onPick} L={L} />}
      </div>

      {basis === "order" ? <Counts t={t} m={m} pm={pm} L={L} /> : (
        <div className="pf-tiles">
          <div><span>Delivered</span><b>{t.delivered}</b><small>{pct(m.delivery)} {L("band hue parcels ka", "of the closed parcels")}</small></div>
          <div><span>Returned</span><b>{t.returned}</b><small>{pct(m.returned)} {L("band hue parcels ka", "of the closed parcels")}</small></div>
          <div><span>{L("Profit, har delivered", "Profit per delivered")}</span><b className={tone(m.profit_delivered ?? 0)}>{rs(m.profit_delivered)}</b>{was(pm?.profit_delivered, rs)}</div>
        </div>
      )}
      {p.facts && <div className="pf-two even"><MoneyNow t={t} L={L} /><CourierMoney t={t} L={L} /></div>}
      <div className="pf-two wide"><Breakdown t={t} basis={basis} exp={p.exp} L={L} /><PerOrder t={t} m={m} pm={pm} basis={basis} L={L} /></div>
      <Findings key={`${s.from}${s.to}${basis}`} list={findings(p, s)} L={L} onCosts={onCosts} />
      <div className="pf-two"><Returns s={s} m={m} L={L} onOpen={() => onTab("returns")} /><WhatIf key={`${s.from}${s.to}`} s={s} p={p} L={L} /></div>
    </>
  );
}
