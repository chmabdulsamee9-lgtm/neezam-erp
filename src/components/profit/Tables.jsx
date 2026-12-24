import { useState, useMemo, Fragment } from "react";
import { metrics, cities, failReasons, cancelReasons } from "../../lib/profitCalc";
import { rs, pct, dayName, periodName, Money, STAGES } from "./bits";
import { vals, shownCols, useOpenCols, colCount, AllCols, MoneyHead, MoneyCells, Sequence, ResultCells, resultHead } from "./money";

// The other tabs of Profit / Loss: periods side by side, every order, products with their costs, returns, ads, expenses.

const rowVals = (x) => { const all = x.ads + x.ads_tax, tax = all ? (x.ads_tax / all) * x.ads_real : 0; return vals(x.real, { ads: x.ads_real - tax, adsTax: tax, other: x.other || 0, net: x.profit.real }); };

/** every week / month / statement in one table; a click opens it */
export function Periods({ kind, rows, basis, onPick, L }) {
  const order = basis === "order", oc = useOpenCols();
  const live = rows.some((s) => s.live);
  const v = useMemo(() => rows.map((s) => rowVals(s.total)), [rows]);
  const cols = useMemo(() => shownCols(v), [v]);
  const lead = [["p", L("Period", "Period")], ...(order ? [["o", "Orders", "hide-s"], ["cf", "Confirm", "hide-s"]] : []), ["d", "Delivered", "hide-s"], ["r", "Returned", "hide-s"], ["dr", "Delivery", "hide-s"], ...(order ? [["cpa", "CPA", "hide-s"]] : []), ["cpd", L("CPA delivered", "CPA delivered"), "hide-s"]];
  return (
    <div className="pf-card">
      <div className="pf-tools"><p className="pf-sub">{L("Kisi bhi line pe click karein to us period ka poora hisab khulega. Column pe + dabayein to us ke hisse khulenge.", "Click a line to open that period. Press + on a column to open its parts.")}</p><AllCols cols={cols} oc={oc} L={L} /></div>
      <div className="pf-scroll"><table className="pf-state">
        <MoneyHead lead={lead} tail={[...(live ? [["inv", "Invested", "hide-s"], ["n", L("Asal profit", "Real profit")], ["net", L("Cancel ke ads kaat ke", "After cancelled ads"), "hide-s"]] : [["n", "Net profit"]]), ...(order ? [["e", "Expected", "hide-s"]] : [])]} cols={cols} oc={oc} L={L} />
        <tbody>{rows.map((s, i) => {
          const t = s.total, m = metrics(t, basis);
          return (
            <tr key={s.from}>
              <td><button type="button" className="pf-link" onClick={() => onPick(s)}>{periodName(kind, s)}</button></td>
              {order && <><td className="hide-s">{t.orders}</td><td className="hide-s">{pct(m.confirm)}</td></>}
              <td className="hide-s">{t.delivered}</td><td className="hide-s">{t.returned}</td><td className="hide-s">{pct(m.delivery)}</td>
              {order && <td className="hide-s">{rs(m.cpa_order)}</td>}<td className="hide-s">{rs(m.cpa_delivered)}</td>
              <MoneyCells v={v[i]} cols={cols} oc={oc} />
              {live && <td className="hide-s">{rs(t.invested)}</td>}<Money n={t.profit.real} />{live && <Money n={t.net} className="hide-s" />}{order && <Money n={t.profit.expected} className="hide-s" />}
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

/** every order of the period with its own profit, its money in the same order as everywhere */
export function Orders({ s, p, L }) {
  const [q, setQ] = useState(""), [stage, setStage] = useState(""), [sort, setSort] = useState("new"), [page, setPage] = useState(0), [open, setOpen] = useState(null);
  const oc = useOpenCols(), taxPct = Number(p.settings?.meta_tax_pct) || 0;
  const need = q.trim().toLowerCase();
  const list = s.orders.filter((o) => (!stage || o.stage === stage) && (!need || `${o.no} ${o.tr || ""} ${o.city} ${o.lines.map((l) => l.key).join(" ")}`.toLowerCase().includes(need)));
  if (sort === "loss") list.sort((a, b) => a.profit - b.profit); else if (sort === "gain") list.sort((a, b) => b.profit - a.profit); else list.sort((a, b) => b.d.localeCompare(a.d) || String(b.no).localeCompare(String(a.no), undefined, { numeric: true }));
  const SIZE = 50, pages = Math.max(1, Math.ceil(list.length / SIZE)), at = Math.min(page, pages - 1);
  const set = (f) => (v) => { f(v); setPage(0); };
  const have = Object.keys(STAGES).filter((k) => s.total[k] > 0);
  const v = useMemo(() => new Map(s.orders.map((o) => [o.id, vals(o.m, { adsIn: o.ads, taxPct, net: o.profit })])), [s, taxPct]);
  const cols = useMemo(() => shownCols([...v.values()]), [v]);
  const sum = useMemo(() => { const t = {}; for (const o of list) for (const [k, n] of Object.entries(v.get(o.id))) t[k] = (t[k] || 0) + n; return t; }, [list, v]);
  const span = 3 + colCount(cols, oc.open) + (s.live ? 2 : 1);
  return (
    <div className="pf-card">
      <div className="pf-tools">
        <input type="search" placeholder={L("Order, tracking, sheher ya SKU", "Order, tracking, city or SKU")} aria-label={L("Order dhoondein", "Find an order")} value={q} onChange={(e) => set(setQ)(e.target.value)} />
        <select aria-label="Status" value={stage} onChange={(e) => set(setStage)(e.target.value)}><option value="">{L("Sab status", "All statuses")} ({s.orders.length})</option>{have.map((k) => <option key={k} value={k}>{L(STAGES[k][0], STAGES[k][1])} ({s.total[k]})</option>)}</select>
        <select aria-label={L("Tarteeb", "Sort")} value={sort} onChange={(e) => set(setSort)(e.target.value)}>{SORTS.map(([k, ur, en]) => <option key={k} value={k}>{L(ur, en)}</option>)}</select>
        <AllCols cols={cols} oc={oc} L={L} />
      </div>
      <div className="pf-scroll"><table className="pf-orders pf-state">
        <MoneyHead lead={[["o", "Order"], ["st", "Status", "hide-s"], ["c", L("Sheher", "City"), "hide-s"]]} tail={resultHead(s.live, L)} cols={cols} oc={oc} L={L} />
        <tbody>
          <tr className="total"><td>{L("Kul", "Total")}<span className="only-s">, {list.length} orders</span></td><td className="hide-s">{list.length} orders</td><td className="hide-s" /><MoneyCells v={sum} cols={cols} oc={oc} />{s.live && <td className="hide-s">{rs(list.reduce((a, o) => a + (o.invested || 0), 0))}</td>}<Money n={s.live ? list.reduce((a, o) => a + (o.settled ? o.profit : 0), 0) : sum.net || 0} /></tr>
          {list.slice(at * SIZE, at * SIZE + SIZE).map((o) => {
            const settled = ["delivered", "returned", "lost"].includes(o.stage), x = v.get(o.id);
            const status = <span className="pf-st"><i style={{ background: STAGES[o.stage][2] }} />{L(STAGES[o.stage][0], STAGES[o.stage][1])}</span>;
            return (
              <Fragment key={o.id}>
                <tr>
                  <td><button type="button" className="pf-link" aria-expanded={open === o.id} onClick={() => setOpen(open === o.id ? null : o.id)}>{o.no}</button><div className="pf-small">{dayName(o.d)}{o.tr ? `, ${o.tr}` : ""}</div><div className="only-s pf-small">{status}</div></td>
                  <td className="hide-s">{status}</td>
                  <td className="hide-s">{o.city || "—"}</td>
                  <MoneyCells v={x} cols={cols} oc={oc} sale={settled ? rs(x.sale) : <span className="pf-small">({rs(o.cod)})</span>} />
                  <ResultCells o={o} live={s.live} L={L} />
                </tr>
                {open === o.id && (
                  <tr className="sub"><td colSpan={span}><div className="pf-detail">
                    <OrderItems o={o} p={p} L={L} />
                    <div>
                      <Sequence v={x} L={L} />
                      {!settled && !["cancelled", "courier_cancelled"].includes(o.stage) && <small className="pf-small">{L("Parcel ka faisla hone pe sale aur kharcha lagega.", "Sale and costs are added when the parcel is settled.")}</small>}
                    </div>
                  </div></td></tr>
                )}
              </Fragment>
            );
          })}
          {!list.length && <tr><td colSpan={span}>{L("Koi order nahi mila.", "No orders found.")}</td></tr>}
        </tbody>
      </table></div>
      {pages > 1 && <div className="pf-pages"><button type="button" className="pf-btn" disabled={at === 0} onClick={() => setPage(at - 1)}>{L("Pichla", "Back")}</button><span className="pf-small">{at + 1} / {pages}</span><button type="button" className="pf-btn" disabled={at >= pages - 1} onClick={() => setPage(at + 1)}>{L("Agla", "Next")}</button></div>}
      <p className="pf-sub">{L("Column ke naam pe + dabayein to us ke hisse alag khulenge (Courier: shipping fee, fuel, VAT, income tax, sales tax). Bracket wali COD abhi mili nahi. Ads ka hissa: product ke ads ka kharcha us product ke sab orders pe barabar banta hai, cancel wale bhi; din ke hisab se dekhne ke liye Parcel ka hisab tab.", "Press + on a column to open its parts (Courier: shipping fee, fuel, VAT, income tax, sales tax). COD in brackets was not received. Share of ads: a product's ad spend is split over all its orders, cancelled ones too; for ads by day see the Parcel statement tab.")}</p>
    </div>
  );
}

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
  const span = 6 + colCount(cols, oc.open) + 1;
  const cells = (x, k, variant) => { const m = metrics(x, s.basis); return <><td className="hide-s">{x.orders}</td><td className="hide-s">{x.delivered}</td><td className="hide-s">{x.returned}</td><td className="hide-s">{pct(m.delivery)}</td><td className="hide-s">{variant ? "" : rs(m.cpa_delivered)}</td><MoneyCells v={pv.get(k)} cols={cols} oc={oc} /><Money n={variant ? x.margin.real : x.profit.real} /></>; };
  return (
    <div className="pf-card">
      <div className="pf-tools"><p className="pf-sub">{L("Product pe click karein to uske variants aur unki cost khulegi. Variant ka profit ads se pehle ka hai.", "Click a product to see its variants and their costs. A variant's profit is before ads.")}</p><AllCols cols={cols} oc={oc} L={L} /></div>
      <div className="pf-scroll"><table className="pf-state">
        <MoneyHead lead={[["p", "Product"], ["o", "Orders", "hide-s"], ["d", "Delivered", "hide-s"], ["r", "Returned", "hide-s"], ["dr", "Delivery", "hide-s"], ["cpd", "CPA delivered", "hide-s"]]} tail={[["n", "Profit / Loss"]]} cols={cols} oc={oc} L={L} />
        <tbody>{s.products.map((x) => (
          <Fragment key={x.id}>
            <tr><td><button type="button" className="pf-link" aria-expanded={!!open[x.id]} onClick={() => setOpen((o) => ({ ...o, [x.id]: !o[x.id] }))}>{open[x.id] ? "▾" : "▸"} {x.title}</button>{lacks(x.id) && <div className="pf-small neg">{L("cost baqi hai", "cost missing")}</div>}</td>{cells(x, x.id)}</tr>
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
        <p className="pf-sub">{L(`Store ki delivery ${pct(m.delivery)} hai. Is se bohat kam wale sheher laal hain (kam az kam 10 parcel).`, `The store's delivery rate is ${pct(m.delivery)}. Cities far below it are red (10 parcels or more).`)}</p>
        <div className="pf-scroll"><table>
          <thead><tr><th>{L("Sheher", "City")}</th><th>Delivered</th><th>Returned</th><th>Delivery</th><th>{L("Returns pe gaye", "Lost on returns")}</th><th>{L("Profit, ads ke baad", "Profit after ads")}</th></tr></thead>
          <tbody>{(all ? list : list.slice(0, 20)).map((c) => <tr key={c.city}><td>{c.city}</td><td>{c.delivered}</td><td>{c.returned}</td><td className={c.delivered + c.returned >= 10 && c.ratio <= m.delivery - 0.15 ? "neg" : ""}>{pct(c.ratio)}</td><td>{rs(c.lost)}</td><Money n={c.profit} /></tr>)}</tbody>
        </table></div>
        {list.length > 20 && <button type="button" className="pf-btn" onClick={() => setAll(!all)}>{all ? L("Sirf pehle 20", "First 20 only") : L(`Sab ${list.length} sheher`, `All ${list.length} cities`)}</button>}
      </div>
    </>
  );
}

export function Ads({ s, p, L }) {
  const total = s.total.ads;
  return (
    <div className="pf-card">
      <p className="pf-sub">{L("Product ad ke andar ke link se khud lagta hai. Jis ka product nahi mila, Ads page pe ad, ad set ya campaign ke saath product chun lein.", "The product is found by the link in the ad. If it is missing, pick the product next to the ad, ad set or campaign on the Ads page.")}</p>
      <div className="pf-scroll"><table>
        <thead><tr><th>Ad</th><th>Campaign</th><th>Product</th><th>{L("Kharcha", "Spend")}</th><th>{L("Hissa", "Share")}</th></tr></thead>
        <tbody>{s.ads.slice(0, 150).map((a) => <tr key={a.ad}><td>{a.ad === "0" ? L("Delete ho chuke ads", "Deleted ads") : a.name}{a.from && <div className="pf-small">{L(`${a.from} ke ad account se`, `from the ad account of ${a.from}`)}</div>}</td><td className="left">{a.campaign}</td><td className={`left ${a.product ? "" : "neg"}`}>{a.product ? p.names[a.product] || a.product : L("nahi mila", "not found")}</td><td>{rs(a.spend)}</td><td>{total ? pct(a.spend / total) : "—"}</td></tr>)}
          {!s.ads.length && <tr><td colSpan={5}>{L("In dino mein Meta ads ka koi kharcha nahi.", "No Meta ad spend on these days.")}</td></tr>}</tbody>
      </table></div>
    </div>
  );
}

const CATS = { ad_spend: ["Ads", "Ads"], courier: ["Courier", "Courier"], packaging: ["Packing", "Packaging"], return_damage: ["Return damage", "Return damage"], salary: ["Salary", "Salary"], misc: ["Baqi kharcha", "Other"] };
export function Expenses({ s, L, onAdd, onDelete }) {
  const [sure, setSure] = useState(null);
  const counted = (e) => ["salary", "misc"].includes(e.category) || (e.category === "ad_spend" && s.typed_counted);
  return (
    <div className="pf-card">
      <div className="pf-row"><h2 className="pf-h">{L("Haath se likhe kharche", "Expenses added by hand")}</h2><button type="button" className="pf-btn primary" onClick={onAdd}>{L("Kharcha add karein", "Add expense")}</button></div>
      <div className="pf-scroll"><table>
        <thead><tr><th>{L("Tareekh", "Date")}</th><th>{L("Qisam", "Type")}</th><th>Note</th><th>{L("Raqam", "Amount")}</th><th /></tr></thead>
        <tbody>{s.expenses.map((e) => <tr key={e.id}><td>{dayName(e.expense_date)}</td><td className="left">{L(...(CATS[e.category] || [e.category, e.category]))}{!counted(e) && <div className="pf-small">{L("profit mein nahi gina, asal kharcha pehle se lag raha hai", "not counted, the real cost is already in")}</div>}</td><td className="left">{e.notes || ""}</td><td>{rs(e.amount)}</td><td>{sure === e.id ? <button type="button" className="pf-link neg" onClick={() => { setSure(null); onDelete(e.id); }}>{L("Pakka delete?", "Really delete?")}</button> : <button type="button" className="pf-link accent" onClick={() => setSure(e.id)}>Delete</button>}</td></tr>)}
          {!s.expenses.length && <tr><td colSpan={5}>{L("Is period mein koi kharcha nahi likha. Salary, rent aur baqi kharche yahan add karein to net profit asal aayega.", "No expenses in this period. Add salaries, rent and other costs so the net profit is the real one.")}</td></tr>}</tbody>
      </table></div>
    </div>
  );
}
