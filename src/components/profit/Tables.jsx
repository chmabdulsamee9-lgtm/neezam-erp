import { useState, Fragment } from "react";
import { metrics, cities, failReasons, cancelReasons } from "../../lib/profitCalc";
import { rs, pct, tone, dayName, periodName, Money, STAGES } from "./bits";

// The other tabs of Profit / Loss: periods side by side, every order, products with their costs, returns, ads, expenses.

/** every week / month / statement in one table; a click opens it */
export function Periods({ kind, rows, basis, onPick, L }) {
  const order = basis === "order";
  return (
    <div className="pf-card"><p className="pf-sub">{L("Kisi bhi line pe click karein to us period ka poora hisab khulega.", "Click a line to open that period.")}</p><div className="pf-scroll"><table>
      <thead><tr><th>{L("Period", "Period")}</th>{order && <><th>Orders</th><th>Confirm</th></>}<th>Delivered</th><th>Returned</th><th>Delivery</th><th>Sale</th><th>Courier</th><th>{L("Return nuqsan", "Return loss")}</th><th>Ads</th>{order && <th>CPA</th>}<th>{L("CPA delivered", "CPA delivered")}</th><th>Net profit</th>{order && <th>Expected</th>}</tr></thead>
      <tbody>{rows.map((s) => {
        const t = s.total, m = metrics(t, basis);
        return (
          <tr key={s.from}>
            <td><button type="button" className="pf-link" onClick={() => onPick(s)}>{periodName(kind, s)}</button></td>
            {order && <><td>{t.orders}</td><td>{pct(m.confirm)}</td></>}
            <td>{t.delivered}</td><td>{t.returned}</td><td>{pct(m.delivery)}</td><td>{rs(t.now.sale)}</td><td>{rs(t.now.courier + t.now.tax)}</td><td>{rs(m.return_total)}</td><td>{rs(t.ads + t.ads_tax)}</td>
            {order && <td>{rs(m.cpa_order)}</td>}<td>{rs(m.cpa_delivered)}</td><Money n={t.profit.now} />{order && <Money n={t.profit.expected} />}
          </tr>
        );
      })}</tbody>
    </table></div></div>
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

/** every order of the period with its own profit */
export function Orders({ s, p, L }) {
  const [q, setQ] = useState(""), [stage, setStage] = useState(""), [sort, setSort] = useState("new"), [page, setPage] = useState(0), [open, setOpen] = useState(null);
  const need = q.trim().toLowerCase();
  const list = s.orders.filter((o) => (!stage || o.stage === stage) && (!need || `${o.no} ${o.city} ${o.lines.map((l) => l.key).join(" ")}`.toLowerCase().includes(need)));
  if (sort === "loss") list.sort((a, b) => a.profit - b.profit); else if (sort === "gain") list.sort((a, b) => b.profit - a.profit); else list.sort((a, b) => b.d.localeCompare(a.d) || String(b.no).localeCompare(String(a.no), undefined, { numeric: true }));
  const SIZE = 50, pages = Math.max(1, Math.ceil(list.length / SIZE)), at = Math.min(page, pages - 1);
  const set = (f) => (v) => { f(v); setPage(0); };
  const have = Object.keys(STAGES).filter((k) => s.total[k] > 0);
  const sum = list.reduce((a, o) => a + o.profit, 0);
  return (
    <div className="pf-card">
      <div className="pf-tools">
        <input type="search" placeholder={L("Order number, sheher ya SKU", "Order number, city or SKU")} aria-label={L("Order dhoondein", "Find an order")} value={q} onChange={(e) => set(setQ)(e.target.value)} />
        <select aria-label="Status" value={stage} onChange={(e) => set(setStage)(e.target.value)}><option value="">{L("Sab status", "All statuses")} ({s.orders.length})</option>{have.map((k) => <option key={k} value={k}>{L(STAGES[k][0], STAGES[k][1])} ({s.total[k]})</option>)}</select>
        <select aria-label={L("Tarteeb", "Sort")} value={sort} onChange={(e) => set(setSort)(e.target.value)}>{SORTS.map(([k, ur, en]) => <option key={k} value={k}>{L(ur, en)}</option>)}</select>
        <span className="pf-small">{list.length} orders, {L("kul", "total")} <b className={tone(sum)}>{rs(sum)}</b></span>
      </div>
      <div className="pf-scroll"><table className="pf-orders">
        <thead><tr><th>Order</th><th>Status</th><th className="hide-s">{L("Sheher", "City")}</th><th>COD</th><th className="hide-s">Cost</th><th className="hide-s">Courier</th><th className="hide-s">Ads</th><th>Profit</th></tr></thead>
        <tbody>
          {list.slice(at * SIZE, at * SIZE + SIZE).map((o) => {
            const settled = ["delivered", "returned", "lost"].includes(o.stage), m = o.m;
            return (
              <Fragment key={o.id}>
                <tr>
                  <td><button type="button" className="pf-link" aria-expanded={open === o.id} onClick={() => setOpen(open === o.id ? null : o.id)}>{o.no}</button><div className="pf-small">{dayName(o.d)}</div></td>
                  <td><span className="pf-st"><i style={{ background: STAGES[o.stage][2] }} />{L(STAGES[o.stage][0], STAGES[o.stage][1])}</span></td>
                  <td className="hide-s">{o.city || "—"}</td><td>{rs(o.cod)}</td><td className="hide-s">{settled ? rs(m.cost + m.packing + m.return_loss + m.lost_loss) : "—"}</td><td className="hide-s">{settled ? rs(m.courier + m.tax + m.return_courier) : "—"}</td><td className="hide-s">{rs(o.ads)}</td><Money n={o.profit} />
                </tr>
                {open === o.id && (
                  <tr className="sub"><td colSpan={8}><div className="pf-detail">
                    <OrderItems o={o} p={p} L={L} />
                    <dl className="pf-list">
                      {settled ? [["Sale (COD)", m.sale], [L("Product cost", "Product cost"), -m.cost], ["Packing", -m.packing], [L("Courier fee", "Courier fee"), -(m.courier + m.return_courier)], [L("Courier tax", "Courier tax"), -m.tax], [L("Return pe nuqsan", "Lost on the return"), -m.return_loss], [L("Gum parcel", "Lost parcel"), -m.lost_loss], [L("Order fee", "Order fee"), -m.fee], [L("Ads ka hissa", "Its share of ads"), -o.ads]].filter(([, n]) => Math.round(n) !== 0).map(([k, n]) => <div key={k}><dt>{k}</dt><dd>{rs(n)}</dd></div>)
                        : <div><dt>{L("Ads ka hissa", "Its share of ads")}</dt><dd>{rs(-o.ads)}</dd></div>}
                      <div className="sum"><dt>Profit</dt><dd className={tone(o.profit)}>{rs(o.profit)}</dd></div>
                      {!settled && !["cancelled", "courier_cancelled"].includes(o.stage) && <small>{L("Parcel ka faisla hone pe sale aur kharcha lagega.", "Sale and costs are added when the parcel is settled.")}</small>}
                    </dl>
                  </div></td></tr>
                )}
              </Fragment>
            );
          })}
          {!list.length && <tr><td colSpan={8}>{L("Koi order nahi mila.", "No orders found.")}</td></tr>}
        </tbody>
      </table></div>
      {pages > 1 && <div className="pf-pages"><button type="button" className="pf-btn" disabled={at === 0} onClick={() => setPage(at - 1)}>{L("Pichla", "Back")}</button><span className="pf-small">{at + 1} / {pages}</span><button type="button" className="pf-btn" disabled={at >= pages - 1} onClick={() => setPage(at + 1)}>{L("Agla", "Next")}</button></div>}
      <p className="pf-sub">{L("Ads ka hissa: product ke ads ka kharcha us product ke sab orders pe barabar banta hai, cancel hone wale bhi. Is liye sab orders ka jor period ke profit ke barabar hai.", "Share of ads: a product's ad spend is split over all its orders, cancelled ones too, so the orders add up to the period's profit.")}</p>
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
  const cells = (x, variant) => { const m = metrics(x, s.basis); return <><td>{x.orders}</td><td>{x.delivered}</td><td>{x.returned}</td><td>{pct(m.delivery)}</td><td>{rs(x.now.sale)}</td><td>{rs(x.now.cost + x.now.packing)}</td><td>{rs(x.now.courier + x.now.tax)}</td><td>{rs(m.return_total)}</td><td>{variant ? L("ads se pehle", "before ads") : rs(x.ads + x.ads_tax)}</td><td>{variant ? "" : rs(m.cpa_delivered)}</td><Money n={x.profit.now} /></>; };
  return (
    <div className="pf-card">
      <p className="pf-sub">{L("Product pe click karein to uske variants aur unki cost khulegi.", "Click a product to see its variants and their costs.")}</p>
      <div className="pf-scroll"><table>
        <thead><tr><th>Product</th><th>Orders</th><th>Delivered</th><th>Returned</th><th>Delivery</th><th>Sale</th><th>Cost</th><th>Courier</th><th>{L("Return nuqsan", "Return loss")}</th><th>Ads</th><th>CPA delivered</th><th>Profit</th></tr></thead>
        <tbody>{s.products.map((x) => (
          <Fragment key={x.id}>
            <tr><td><button type="button" className="pf-link" aria-expanded={!!open[x.id]} onClick={() => setOpen((o) => ({ ...o, [x.id]: !o[x.id] }))}>{open[x.id] ? "▾" : "▸"} {x.title}</button>{lacks(x.id) && <div className="pf-small neg">{L("cost baqi hai", "cost missing")}</div>}</td>{cells(x)}</tr>
            {open[x.id] && s.variants.filter((v) => v.product === x.id).map((v) => (
              <Fragment key={v.key}>
                <tr className="sub"><td>{v.name || v.key}<div className="pf-small">{v.name && !v.key.endsWith(` - ${v.name}`) ? `${v.key}, ` : ""}<button type="button" className={`pf-link ${cost(v.key).cost == null ? "neg" : "accent"}`} onClick={() => setEdit(edit === v.key ? null : v.key)}>{cost(v.key).cost == null ? L("Cost add karein", "Add cost") : `cost ${rs(cost(v.key).cost)}, ${L("badlein", "edit")}`}</button></div></td>{cells(v, true)}</tr>
                {edit === v.key && <tr className="sub"><td colSpan={12}><CostForm v={{ key: v.key, ...cost(v.key) }} L={L} onSave={async (b) => { const r = await onSave(b); if (!r) setEdit(null); return r; }} onClose={() => setEdit(null)} /></td></tr>}
              </Fragment>
            ))}
          </Fragment>
        ))}
        {!s.products.length && <tr><td colSpan={12}>{L("Is period mein koi product nahi bika.", "No products sold in this period.")}</td></tr>}</tbody>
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
