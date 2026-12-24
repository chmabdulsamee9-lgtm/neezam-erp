import { useState, useMemo, Fragment } from "react";
import { metrics, cities, campaigns, failReasons, cancelReasons } from "../../lib/profitCalc";
import { rs, num, pct, dayName, periodName, Money, Share, STAGES } from "./bits";
import { vals, shownCols, useOpenCols, colCount, tableClass, AllCols, MoneyHead, MoneyCells } from "./money";
import { PER, whenText, amountText } from "./ExpenseForm";

// The other tabs of Profit / Loss: periods side by side, products with their costs, returns, ads, expenses.

const rowVals = (x) => { const all = x.ads + x.ads_tax, tax = all ? (x.ads_tax / all) * x.ads_real : 0; return vals(x.real, { ads: x.ads_real - tax, adsTax: tax, other: x.other || 0, net: x.profit.real }); };

/** what became of the parcels, as a count and a part of those that were sent: the same three columns everywhere */
/* eslint-disable-next-line react-refresh/only-export-components */
export const wentHead = (L) => [["d", "Delivered", "hide-s"], ["r", L("Return, wapas, 7+ din", "Returned, coming back, 7+ days"), "hide-s"], ["w", L("Raste mein", "On the way"), "hide-s"]];
export const Went = ({ x, m }) => <><Share n={x.delivered} of={x.dispatched} title={`${x.delivered} of ${x.dispatched} dispatched`} /><Share n={m.returned_n} of={x.dispatched} title={`${x.returned} returned, ${x.back - x.returned} coming back, ${x.late} on the way for 7+ days`} /><Share n={m.way_n} of={x.dispatched} /></>;

/** every week / month / statement in one table with all of them together on top; a click opens one */
export function Periods({ kind, rows, all, onPick, L }) {
  const oc = useOpenCols();
  const live = rows.some((s) => s.live);
  const lines = useMemo(() => (all ? [all, ...rows] : rows), [all, rows]);
  const v = useMemo(() => lines.map((s) => rowVals(s.total)), [lines]);
  const cols = useMemo(() => shownCols(v), [v]);
  const lead = [["p", L("Period", "Period")], ["o", "Orders", "hide-s"], ["cf", "Confirm", "hide-s"], ...wentHead(L), ["cpa", "CPA", "hide-s"], ["cpd", L("CPA delivered", "CPA delivered"), "hide-s"]];
  return (
    <div className="pf-card">
      <div className="pf-tools"><p className="pf-sub">{L("Kisi bhi line pe click karein to us period ka poora hisab khulega. Column pe + dabayein to us ke hisse khulenge.", "Click a line to open that period. Press + on a column to open its parts.")}</p><AllCols cols={cols} oc={oc} L={L} /></div>
      <div className="pf-scroll"><table className={tableClass(lead.length + 3, cols, oc.open)}>
        <MoneyHead lead={lead} tail={[...(live ? [["inv", "Invested", "hide-s"], ["n", L("Asal profit", "Real profit")]] : [["n", "Net profit"]]), ["e", "Expected", "hide-s"]]} cols={cols} oc={oc} L={L} />
        <tbody>{lines.map((s, i) => {
          const t = s.total, m = metrics(t, s.basis);
          return (
            <tr key={s === all ? "all" : s.from} className={s === all ? "total" : ""}>
              <td>{s === all ? L("Kul", "Total") : <button type="button" className="pf-link" onClick={() => onPick(s)}>{periodName(kind, s)}</button>}</td>
              <td className="hide-s">{t.orders.toLocaleString("en-PK")}</td><Share n={t.confirmed} of={t.orders} /><Went x={t} m={m} />
              <td className="hide-s">{num(m.cpa_order)}</td><td className="hide-s">{num(m.cpa_delivered)}</td>
              <MoneyCells v={v[i]} cols={cols} oc={oc} />
              {live && <td className="hide-s">{num(t.invested)}</td>}<Money n={t.profit.real} /><Money n={t.profit.expected} className="hide-s" />
            </tr>
          );
        })}</tbody>
      </table></div>
    </div>
  );
}

/* eslint-disable-next-line react-refresh/only-export-components */
export const SORTS = [["new", "Naye pehle", "Newest first"], ["loss", "Sab se zyada nuqsan", "Biggest loss"], ["gain", "Sab se zyada profit", "Biggest profit"]];
/** what is in an order and where it has been */
export const OrderItems = ({ o, p, L }) => (
  <div>
    <b>{L("Samaan", "Items")}</b>
    {o.lines.map((l, i) => <p key={i}>{l.qty} x {p.names[l.product] || l.key}{p.variants[l.key]?.variant ? `, ${p.variants[l.key].variant}` : ""}<small>{l.key}, {l.unit == null ? L("cost nahi lagi", "no cost yet") : `cost ${rs(l.unit * l.qty)}`}</small></p>)}
    <b>{L("Safar", "Journey")}</b>
    <p>{L("Aaya", "Received")} {dayName(o.d)}{o.booked && `, ${L("book hua", "booked")} ${dayName(o.booked)}`}{o.closed && `, ${L(STAGES[o.stage][0], STAGES[o.stage][1])} ${dayName(o.closed)}`}{o.att > 0 && `, ${o.att} ${L("koshish", "attempts")}`}{o.courier && `, ${o.courier}`}<small>{o.status}{o.stage !== "delivered" && o.fail ? `, ${o.fail}` : ""}{o.reason ? `, ${o.reason}` : ""}</small></p>
  </div>
);

function CostForm({ v, L, onSave, onClose }) {
  const [f, setF] = useState({ cost: v.cost == null ? "" : String(v.cost - v.packing), packing: v.cost == null ? "" : String(v.packing), return_value: v.back == null ? "" : String(v.back) });
  const [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const num = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value.replace(/[^\d.]/g, "") }));
  const packing = Number(f.packing) || 0, total = (Number(f.cost) || 0) + packing, loss = f.return_value === "" ? packing : total - Number(f.return_value);
  const save = async (e) => { e.preventDefault(); setBusy(true); setErr(""); const r = await onSave({ key: v.key, ...f }); if (r) { setErr(r); setBusy(false); } };
  return (
    <form className="pf-form" onSubmit={save}>
      <label>Product cost<input autoFocus inputMode="decimal" value={f.cost} onChange={num("cost")} required /></label>
      <label>Packing<input inputMode="decimal" value={f.packing} onChange={num("packing")} placeholder="0" /></label>
      <label>{L("Return pe kitna bachta hai", "Worth when returned")}<input inputMode="decimal" value={f.return_value} onChange={num("return_value")} placeholder={String(total - packing)} /></label>
      <button type="submit" className="pf-btn primary" disabled={busy}>{busy ? L("Save ho raha hai...", "Saving...") : L("Save karein", "Save")}</button>
      <button type="button" className="pf-btn" onClick={onClose}>{L("Band karein", "Close")}</button>
      <span className="pf-small">{L("Kul", "Total")} {rs(total)}, {L("har return pe nuqsan", "loss on each return")} {rs(loss)}. {v.cost == null ? L("Purane orders pe bhi lagegi.", "Applies to past orders too.") : L("Nayi cost aaj se lagegi.", "A new cost applies from today.")}</span>
      {err && <span className="neg pf-small" role="alert">{err}</span>}
    </form>
  );
}

/** products, their variants and the cost of each */
export function Products({ s, p, L, onSave, startMissing }) {
  const cost = (k) => p.variants[k] || {};
  const lacks = (id) => s.variants.some((v) => v.product === id && cost(v.key).cost == null);
  const [open, setOpen] = useState(() => (startMissing ? Object.fromEntries(s.products.filter((x) => lacks(x.id)).map((x) => [x.id, true])) : {}));
  const [edit, setEdit] = useState(null);
  const oc = useOpenCols();
  const pv = useMemo(() => new Map([...s.products.map((x) => [x.id, rowVals(x)]), ...s.variants.map((x) => [`v ${x.key}`, { ...rowVals(x), ad_spend: null, ad_tax: null }])]), [s]);
  const cols = useMemo(() => shownCols([...pv.values()]), [pv]);
  const span = 6 + colCount(cols, oc.open) + 2;
  const cells = (x, k, variant) => { const m = metrics(x, s.basis); return <><td className="hide-s">{x.orders}</td><Went x={x} m={m} /><td className="hide-s">{variant ? "" : num(m.cpa_delivered)}</td><MoneyCells v={pv.get(k)} cols={cols} oc={oc} /><td className="hide-s">{num(x.invested)}</td><Money n={variant ? x.margin.real : x.profit.real} /></>; };
  return (
    <div className="pf-card">
      <div className="pf-tools"><p className="pf-sub">{L("Product pe click karein to uske variants aur unki cost khulegi. Variant ka profit ads se pehle ka hai.", "Click a product to see its variants and their costs. A variant's profit is before ads.")}</p><AllCols cols={cols} oc={oc} L={L} /></div>
      <div className="pf-scroll"><table className={tableClass(9, cols, oc.open)}>
        <MoneyHead lead={[["p", "Product"], ["o", "Orders", "hide-s"], ...wentHead(L), ["cpd", "CPA delivered", "hide-s"]]} tail={[["inv", "Invested", "hide-s"], ["n", L("Asal profit", "Real profit")]]} cols={cols} oc={oc} L={L} />
        <tbody>{s.products.map((x) => (
          <Fragment key={x.id}>
            <tr><td><button type="button" className="pf-link pf-title" title={x.title} aria-expanded={!!open[x.id]} onClick={() => setOpen((o) => ({ ...o, [x.id]: !o[x.id] }))}>{open[x.id] ? "▾" : "▸"} {x.title}</button>{lacks(x.id) && <span className="pf-small neg">{L("cost baqi hai", "cost missing")}</span>}</td>{cells(x, x.id)}</tr>
            {open[x.id] && s.variants.filter((v) => v.product === x.id).map((v) => (
              <Fragment key={v.key}>
                <tr className="sub"><td>{v.name || v.key}<div className="pf-small">{v.name && !v.key.endsWith(` - ${v.name}`) ? `${v.key}, ` : ""}<button type="button" className={`pf-link ${cost(v.key).cost == null ? "neg" : "accent"}`} onClick={() => setEdit(edit === v.key ? null : v.key)}>{cost(v.key).cost == null ? L("Cost add karein", "Add cost") : `cost ${rs(cost(v.key).cost)}, ${L("badlein", "edit")}`}</button></div></td>{cells(v, `v ${v.key}`, true)}</tr>
                {edit === v.key && <tr className="sub"><td colSpan={span}><CostForm v={{ key: v.key, ...cost(v.key) }} L={L} onSave={async (b) => { const r = await onSave(b); if (!r) setEdit(null); return r; }} onClose={() => setEdit(null)} /></td></tr>}
              </Fragment>
            ))}
          </Fragment>
        ))}
        {!s.products.length && <tr><td colSpan={span}>{L("Is period mein koi product nahi bika.", "No products sold in this period.")}</td></tr>}</tbody>
      </table></div>
    </div>
  );
}

const Bars = ({ list, total, name = (x) => x }) => <ul className="pf-hbars">{list.map(([k, n]) => <li key={k}><span>{name(k)}</span><span className="track"><i style={{ width: `${(n / list[0][1]) * 100}%` }} /></span><b>{n}<em>{pct(n / total)}</em></b></li>)}</ul>;
/** where and why parcels come back, and why orders are cancelled */
export function Returns({ s, L }) {
  const [all, setAll] = useState(false);
  const list = cities(s), why = failReasons(s), no = cancelReasons(s), m = metrics(s.total, s.basis);
  const sum = (x) => x.reduce((a, [, n]) => a + n, 0);
  return (
    <>
      <div className="pf-two">
        <div className="pf-card"><h2 className="pf-h">{L("Parcel kyun wapas aaye", "Why parcels came back")}</h2>{why.length ? <Bars list={why.slice(0, 8)} total={sum(why)} name={(k) => k.replace(/_/g, " ")} /> : <p className="pf-sub">{L("Courier ne abhi koi wajah nahi batayi.", "The courier gave no reasons yet.")}</p>}</div>
        <div className="pf-card"><h2 className="pf-h">{L("Orders kyun cancel hue", "Why orders were cancelled")}</h2>{no.length ? <Bars list={no.slice(0, 8)} total={sum(no)} /> : <p className="pf-sub">{L("Cancel karte waqt wajah likhein to yahan nazar aayegi.", "Write a reason when you cancel and it shows here.")}</p>}</div>
      </div>
      <div className="pf-card">
        <h2 className="pf-h">{L("Sheher ke hisab se", "By city")}</h2>
        <p className="pf-sub">{L(`Delivery = delivered ÷ dispatched, store ki ${pct(m.delivery)}. Laal: jin shehron mein band hue parcels ka deliver hona store se bohat kam hai (kam az kam 10 parcel). Return mein wapas aane wale aur 7 din se zyada raste wale bhi hain.`, `Delivery = delivered ÷ dispatched, ${pct(m.delivery)} for the store. Red: of the parcels that are over, far fewer are delivered than in the whole store (10 parcels or more). Returned includes those coming back or on the way for more than 7 days.`)}</p>
        <div className="pf-scroll"><table>
          <thead><tr><th>{L("Sheher", "City")}</th><th className="hide-s">Dispatched</th><th>Delivered</th><th className="hide-s">{L("Return, wapas, 7+ din", "Returned, coming back, 7+ days")}</th><th className="hide-s">{L("Raste mein", "On the way")}</th><th className="hide-s">{L("Returns pe gaye", "Lost on returns")}</th><th>{L("Profit, ads ke baad", "Profit after ads")}</th></tr></thead>
          <tbody>{(all ? list : list.slice(0, 20)).map((c) => <tr key={c.city}><td>{c.city}</td><td className="hide-s">{c.sent}</td><Share hide="" n={c.delivered} of={c.sent} low={c.delivered + c.returned >= 10 && c.ratio <= m.settled - 0.15} /><Share n={c.returned + c.late} of={c.sent} /><Share n={c.sent - c.delivered - c.returned - c.late - c.gone} of={c.sent} /><td className="hide-s">{num(c.lost)}</td><Money n={c.profit} /></tr>)}</tbody>
        </table></div>
        {list.length > 20 && <button type="button" className="pf-btn" onClick={() => setAll(!all)}>{all ? L("Sirf pehle 20", "First 20 only") : L(`Sab ${list.length} sheher`, `All ${list.length} cities`)}</button>}
      </div>
    </>
  );
}

export function Ads({ s, p, L }) {
  const total = s.ads.reduce((a, x) => a + x.spend, 0), list = useMemo(() => campaigns(p, s), [p, s]);
  const name = (c) => (c.key === null ? "Organic" : c.name || L("Campaign maloom nahi", "Campaign not known"));
  return (
    <>
      <div className="pf-card">
        <h2 className="pf-h">{L("Har campaign ne kya kamaya", "What each campaign earned")}</h2>
        <div className="pf-scroll"><table className="pf-state">
          <thead><tr><th>Campaign</th><th>Ads</th><th>Orders</th><th>CPA</th><th className="hide-s">Confirmed</th><th className="hide-s">Dispatched</th><th className="hide-s">Delivered</th><th className="hide-s">{L("Return, wapas, 7+ din", "Returned, coming back, 7+ days")}</th><th className="hide-s">{L("Raste mein", "On the way")}</th><th className="hide-s">Invested</th><th>{L("Asal profit", "Real profit")}</th></tr></thead>
          <tbody>{list.map((c) => <tr key={String(c.key)}><td>{name(c)}</td><td>{num(c.spend)}</td><td>{c.orders}</td><td>{c.key === null || !c.orders ? "—" : num(c.spend / c.orders)}</td><Share n={c.confirmed} of={c.orders} /><Share n={c.dispatched} of={c.confirmed} /><Share n={c.delivered} of={c.dispatched} /><Share n={c.back} of={c.dispatched} /><Share n={c.way} of={c.dispatched} /><td className="hide-s">{num(c.invested)}</td><Money n={c.profit} /></tr>)}
            {!list.length && <tr><td colSpan={11}>{L("In dino mein koi order ya ads nahi.", "No orders or ads on these days.")}</td></tr>}</tbody>
        </table></div>
        <p className="pf-sub">{L("Asal profit: sab kharche kaat ke, sirf un orders ka jin ka faisla ho chuka. Jis campaign ka us din koi order nahi mila, us ka kharcha us din ke baqi orders pe banta hai.", "Real profit: after every cost, only of the orders that are decided. Spend of a campaign without an order that day is carried by the other orders of the day.")}</p>
      </div>
      <div className="pf-card">
        <h2 className="pf-h">{L("Har ad ka kharcha", "Spend of each ad")}</h2>
        <div className="pf-scroll"><table>
          <thead><tr><th>Ad</th><th className="left hide-s">Campaign</th><th className="left hide-s">Product</th><th>{L("Kharcha", "Spend")}</th><th>{L("Hissa", "Share")}</th></tr></thead>
          <tbody>{s.ads.slice(0, 150).map((a) => <tr key={a.ad}><td>{a.ad === "0" ? L("Delete ho chuke ads", "Deleted ads") : a.name}{a.from && <div className="pf-small">{L(`${a.from} ke ad account se`, `from the ad account of ${a.from}`)}</div>}</td><td className="left hide-s">{a.campaign}</td><td className={`left hide-s ${a.product ? "" : "neg"}`}>{a.product ? p.names[a.product] || a.product : L("nahi mila", "not found")}</td><td>{num(a.spend)}</td><td>{total ? pct(a.spend / total) : "—"}</td></tr>)}
            {!s.ads.length && <tr><td colSpan={5}>{L("In dino mein Meta ads ka koi kharcha nahi.", "No Meta ad spend on these days.")}</td></tr>}</tbody>
        </table></div>
        <p className="pf-sub">{s.by === "statement" && L("Yahan wo kharcha hai jo Meta pe inhi dino mein hua. Upar campaign wali table mein is statement ke orders ka hissa hai, chahe ad pehle chala ho. ", "This is what was spent on Meta on these days. The campaign table above has the part of this statement's orders, also when the ad ran earlier. ")}{L("Product ad ke andar ke link se khud lagta hai. Jis ka product nahi mila, Ads page pe ad, ad set ya campaign ke saath product chun lein.", "The product is found by the link in the ad. If it is missing, pick the product next to the ad, ad set or campaign on the Ads page.")}</p>
      </div>
    </>
  );
}

const CATS = { ad_spend: ["Ads", "Ads"], courier: ["Courier", "Courier"], packaging: ["Packing", "Packaging"], return_damage: ["Return damage", "Return damage"], salary: ["Salary", "Salary"], misc: ["Baqi kharcha", "Other"] };
/** the store's own expenses: those with a rule (ExpenseForm) and the ones typed before them, with what each took in this period */
export function Expenses({ s, name, L, onAdd, onEdit, onDelete }) {
  const [sure, setSure] = useState(null);
  const counted = (e) => ["salary", "misc"].includes(e.category) || (e.category === "ad_spend" && s.typed_counted);
  const remove = (k, f) => (sure === k ? <button type="button" className="pf-link neg" onClick={() => { setSure(null); f(); }}>{L("Pakka delete?", "Really delete?")}</button> : <button type="button" className="pf-link accent" onClick={() => setSure(k)}>Delete</button>);
  return (
    <div className="pf-card">
      <div className="pf-row"><h2 className="pf-h">{L("Aap ke lagaye kharche", "Expenses you added")}</h2><button type="button" className="pf-btn primary" onClick={onAdd}>{L("Kharcha add karein", "Add expense")}</button></div>
      <div className="pf-scroll"><table>
        <thead><tr><th>{L("Kharcha", "Expense")}</th><th className="left">{L("Kis pe", "Taken on")}</th><th className="left">{L("Kab", "When")}</th><th>{L("Raqam", "Amount")}</th><th>{name}</th><th /></tr></thead>
        <tbody>{s.rules.filter((r) => r.id).map((r) => <tr key={r.id}><td>{r.name}</td><td className="left">{L(PER[r.per][0], PER[r.per][1])}</td><td className="left">{whenText(r, L)}</td><td>{amountText(r)}</td><td>{rs(r.cost)}</td><td><button type="button" className="pf-link accent" onClick={() => onEdit(r)}>{L("Badlein", "Edit")}</button> {" "}{remove(r.id, () => onDelete(r))}</td></tr>)}
          {s.expenses.map((e) => <tr key={e.id}><td>{e.notes || L(...(CATS[e.category] || [e.category, e.category]))}{!counted(e) && <div className="pf-small">{L("profit mein nahi gina, asal kharcha pehle se lag raha hai", "not counted, the real cost is already in")}</div>}</td><td className="left">{L("Ek raqam", "One amount")}</td><td className="left">{dayName(e.expense_date)}</td><td>{rs(e.amount)}</td><td>{counted(e) ? rs(e.amount) : "—"}</td><td>{remove(e.id, () => onDelete(e))}</td></tr>)}
          {!s.expenses.length && !s.rules.some((r) => r.id) && <tr><td colSpan={6}>{L("Abhi koi kharcha nahi likha. Salary, rent, ads tax aur baqi kharche yahan add karein to profit asal aayega.", "No expenses yet. Add salaries, rent, the tax on ads and other costs so the profit is the real one.")}</td></tr>}</tbody>
      </table></div>
      <p className="pf-sub">{L("Mahine ya tareekhon wali ek raqam un dino pe barabar banti hai, is liye hafte ya statement mein us ka hissa hi aata hai. Tareekh order aane ki dekhi jati hai.", "One amount for a month or some days is spread evenly over them, so a week or a statement carries its part. Days are the days the orders came in.")}</p>
    </div>
  );
}
