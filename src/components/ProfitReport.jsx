import { useState, useEffect, useCallback, useRef, Fragment } from "react";
import { workerFetch } from "../lib/storeApi";
import { LINES, SCENARIOS, lineValue, doneRatio, downloadProfitExcel } from "../lib/profitExcel";
import { useLanguage } from "../i18n";
import { SkelTable } from "./Skeletons";
import "./ProfitReport.css";

// Profit / Loss report (user 2026-12-19): worker /profit/report. Three answers side by side: what is settled now, what to
// expect from the parcels still with the courier (past delivery ratio), and if every one of them is delivered.

const rs = (n) => {
  const v = Math.round(Number(n) || 0);
  return `${v < 0 ? "-" : ""}Rs ${Math.abs(v).toLocaleString("en-PK")}`;
};
const pct = (n) => (n == null ? "—" : `${Math.round(n * 100)}%`);
const tone = (n) => (Math.round(n) < 0 ? "neg" : Math.round(n) > 0 ? "pos" : "");
const pktToday = () => new Date(Date.now() + 5 * 3600 * 1000).toISOString().slice(0, 10);
const shift = (d, n) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const monthName = (m) => new Date(`${m}-15T00:00:00Z`).toLocaleDateString("en-GB", { month: "short", year: "numeric" });

const RANGES = [["today", "Aaj", "Today"], ["yesterday", "Kal", "Yesterday"], ["7", "7 din", "7 days"], ["30", "30 din", "30 days"], ["month", "Is mahine", "This month"], ["last", "Pichle mahine", "Last month"], ["life", "Lifetime", "Lifetime"], ["custom", "Custom", "Custom"]];
function rangeOf(key, from, to) {
  const t = pktToday();
  if (key === "today") return { since: t, until: t };
  if (key === "yesterday") return { since: shift(t, -1), until: shift(t, -1) };
  if (key === "7" || key === "30") return { since: shift(t, 1 - Number(key)), until: t };
  if (key === "month") return { since: `${t.slice(0, 7)}-01`, until: t };
  if (key === "last") {
    const end = shift(`${t.slice(0, 7)}-01`, -1);
    return { since: `${end.slice(0, 7)}-01`, until: end };
  }
  if (key === "life") return { lifetime: true, until: t };
  return from && to && from <= to ? { since: from, until: to } : null;
}

const Money = ({ n }) => <td className={tone(n)}>{rs(n)}</td>;

function CostForm({ v, L, onSave, onClose }) {
  const pack = v.unit_packing || 0;
  const [f, setF] = useState({
    cost: v.unit_cost == null ? "" : String(v.unit_cost - pack),
    packing: v.unit_cost == null ? "" : String(pack),
    return_value: v.return_value == null ? "" : String(v.return_value),
  });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const num = (k) => (e) => setF((p) => ({ ...p, [k]: e.target.value.replace(/[^\d.]/g, "") }));
  const packing = Number(f.packing) || 0;
  const total = (Number(f.cost) || 0) + packing;
  const loss = f.return_value === "" ? packing : total - Number(f.return_value);
  const save = async (e) => {
    e.preventDefault();
    setBusy(true); setErr("");
    const r = await onSave({ key: v.key, ...f });
    if (r) { setErr(r); setBusy(false); }
  };
  return (
    <form className="pl-form" onSubmit={save}>
      <label>{L("Product cost", "Product cost")}<input autoFocus inputMode="decimal" value={f.cost} onChange={num("cost")} required /></label>
      <label>{L("Packing", "Packing")}<input inputMode="decimal" value={f.packing} onChange={num("packing")} placeholder="0" /></label>
      <label>{L("Return pe kitna bachta hai", "Worth when returned")}<input inputMode="decimal" value={f.return_value} onChange={num("return_value")} placeholder={String(total - packing)} /></label>
      <button type="submit" className="pl-btn primary" disabled={busy}>{busy ? L("Save ho raha hai...", "Saving...") : L("Save karein", "Save")}</button>
      <button type="button" className="pl-btn" onClick={onClose}>{L("Band karein", "Close")}</button>
      <span className="pl-small">{L("Kul", "Total")} {rs(total)}, {L("har return pe nuqsan", "loss on each return")} {rs(loss)}. {v.unit_cost == null ? L("Purane orders pe bhi lagegi.", "Applies to past orders too.") : L("Nayi cost aaj se book hone wale orders pe lagegi.", "A new cost applies to orders booked from today.")}</span>
      {err && <span className="neg pl-small">{err}</span>}
    </form>
  );
}

export default function ProfitReport({ storeId, storeName, cfUrl, onAddExpense, reloadKey, estimate }) {
  const [lang] = useLanguage();
  const L = (ur, en) => (lang === "en" ? en : ur);
  const [range, setRange] = useState("30");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [tab, setTab] = useState("report");
  const [open, setOpen] = useState({});
  const [editing, setEditing] = useState(null);
  const [settings, setSettings] = useState(null); // the open settings form
  const [busy, setBusy] = useState("");
  const turn = useRef(0);

  const call = useCallback((path, body) => workerFetch(cfUrl, path, { method: "POST", body: JSON.stringify({ store_id: storeId, ...body }) }), [cfUrl, storeId]);
  const load = useCallback(async (fresh) => {
    const r = rangeOf(range, from, to);
    if (!storeId || !r) { setLoading(false); return; }
    const mine = ++turn.current;
    setLoading(true);
    setError("");
    const { data: d } = await call("/profit/report", { ...r, fresh: fresh === true });
    if (mine !== turn.current) return; // a newer filter was chosen meanwhile
    if (d?.total) setData(d);
    else setError(d?.error || "Network error");
    setLoading(false);
  }, [call, storeId, range, from, to]);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load(false); }, [load, reloadKey]);

  const saveCost = async (body) => {
    const { data: d } = await call("/profit/set-cost", body);
    if (!d?.ok) return d?.error || "Network error";
    setEditing(null);
    load(false);
    return null;
  };
  const saveSettings = async (e) => {
    e.preventDefault();
    setBusy("settings");
    const { data: d } = await call("/profit/settings", settings);
    setBusy("");
    if (d?.ok) { setSettings(null); load(false); } else setError(d?.error || "Network error");
  };
  const excel = async () => {
    setBusy("excel");
    try { await downloadProfitExcel(data, storeName); } catch (e) { setError(String(e.message)); }
    setBusy("");
  };
  const decimal = (k) => (e) => setSettings({ ...settings, [k]: e.target.value.replace(/[^\d.]/g, "") });

  const t = data?.total;
  const ads = data?.ads;
  const missing = data ? data.products.filter((p) => p.variants.some((v) => v.unit_cost == null)) : [];
  const missingCount = missing.reduce((a, p) => a + p.variants.filter((v) => v.unit_cost == null).length, 0);
  const notes = [];
  if (data) {
    if (ads.error === "currency") notes.push(L(`Ad account ${ads.currency} mein hai, is liye ads ka kharcha shamil nahi.`, `The ad account is in ${ads.currency}, so ad spend is not included.`));
    else if (ads.error) notes.push(L(`Meta se ads ka kharcha nahi aa saka: ${ads.error}`, `Ad spend could not be read from Meta: ${ads.error}`));
    if (!ads.connected && !ads.shared?.length) notes.push(L("Is store ka Meta ad account connect nahi, is liye ads ka sirf wohi kharcha gina jata hai jo aap khud add karein.", "No Meta ad account is connected, so only ad spend you add by hand is counted."));
    for (const x of ads.shared || []) if (x.spend > 0) notes.push(L(`${rs(x.spend)} ke ads ${x.store} ke ad account se chale, magar is store ki site pe jate hain, is liye yahan gine hain.`, `${rs(x.spend)} of ads ran from the ad account of ${x.store} but lead to this store, so they are counted here.`)); else if (x.error) notes.push(L(`${x.store} ke ad account se is store ke ads ka kharcha nahi aa saka: ${x.error}`, `The spend of this store's ads in the ad account of ${x.store} could not be read: ${x.error}`));
    if (ads.shared_hidden) notes.push(L("Is store ke kuch ads doosre store ke ad account se chalte hain jiska Profit/Loss aap nahi dekh sakte, wo kharcha shamil nahi.", "Some ads of this store run from another store's ad account that you cannot see, so that spend is not included."));
    if ((ads.connected || ads.total > 0) && !ads.typed_counted && ads.typed > 0) notes.push(L(`Haath se likha ad spend ${rs(ads.typed)} nahi gina, kyunke Meta ka asal kharcha lag raha hai.`, `Ad spend typed by hand (${rs(ads.typed)}) is not counted because Meta's real spend is used.`));
    if (ads.foreign > 0) notes.push(L(`${rs(ads.foreign)} ke ads kisi aur store ke hain, yahan nahi gine.`, `${rs(ads.foreign)} of ads belong to another store and are not counted here.`));
    if (data.no_order > 0) notes.push(L(`${data.no_order} parcel ka order system mein nahi mila, is liye hisab mein shamil nahi.`, `${data.no_order} parcels have no order in the system and are left out.`));
    if (data.rates_empty.dex) notes.push(L("DEX ka rate card khaali hai, courier charges kam lag sakte hain.", "The DEX rate card is empty, so courier charges may be too low."));
  }
  const statusParts = [["delivered", L("Delivered", "Delivered"), "var(--ne-success)"], ["transit", L("Courier ke paas", "With courier"), "var(--ne-accent)"], ["returning", L("Wapas aa rahe hain", "Coming back"), "var(--ne-warning)"], ["returned", L("Returned", "Returned"), "var(--ne-danger)"], ["lost", L("Gum / damage", "Lost / damaged"), "var(--ne-muted)"]];
  const tabs = [["report", "Report"], ["products", "Products"], ["months", L("Mahina-war", "Monthly")]];
  if (ads?.unlinked_ads.length) tabs.push(["ads", `${L("Bina product wale ads", "Ads without a product")} (${ads.unlinked_ads.length})`]);
  tabs.push(["estimate", L("Approved orders ka andaza", "Approved orders estimate")]);

  // the money columns shared by the product, variant and month rows
  const moneyCells = (x, adsCell) => (
    <>
      <td>{rs(x.now.sale)}</td>
      <td>{rs(x.now.cost + x.now.packing)}</td>
      <td>{rs(x.now.courier)}</td>
      <td>{rs(x.now.return_loss + x.now.lost_loss)}</td>
      <td>{adsCell ?? rs(x.ads + x.ads_tax)}</td>
      <Money n={x.now.profit} />
      <Money n={x.expected.profit} />
    </>
  );
  const moneyHead = <><th>Sale</th><th>Cost + packing</th><th>Courier</th><th>{L("Return nuqsan", "Return loss")}</th><th>Ads</th><th>{L("Profit ab tak", "Profit so far")}</th><th>Expected</th></>;

  return (
    <div className="pl">
      <div className="pl-filters">
        {RANGES.map(([k, ur, en]) => <button key={k} type="button" className={`pl-chip${range === k ? " on" : ""}`} aria-pressed={range === k} onClick={() => setRange(k)}>{L(ur, en)}</button>)}
        {range === "custom" && (
          <>
            <input type="date" aria-label={L("Kab se", "From")} value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} />
            <input type="date" aria-label={L("Kab tak", "To")} value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} />
          </>
        )}
      </div>
      <div className="pl-filters">
        <button type="button" className="pl-btn" disabled={!data || loading || !!busy} onClick={excel}>{busy === "excel" ? L("Ban rahi hai...", "Preparing...") : L("Excel download", "Download Excel")}</button>
        <button type="button" className="pl-btn" onClick={onAddExpense}>{L("Kharcha add karein", "Add expense")}</button>
        <button type="button" className="pl-btn" disabled={!data} aria-expanded={!!settings} onClick={() => setSettings(settings ? null : { meta_tax_pct: String(data.settings.meta_tax_pct || ""), delivered_fee: String(data.settings.delivered_fee || "") })}>Settings</button>
        <button type="button" className="pl-btn" disabled={loading} onClick={() => load(true)}>{loading ? L("Load ho raha hai...", "Loading...") : "Refresh"}</button>
        {data && <span className="pl-small">{data.since} → {data.until} ({L("parcel book hone ki tareekh", "by booking date")})</span>}
      </div>

      {settings && (
        <form className="pl-card pl-form" onSubmit={saveSettings}>
          <label>{L("Ads pe tax %", "Tax on ads %")}<input inputMode="decimal" value={settings.meta_tax_pct} placeholder="0" onChange={decimal("meta_tax_pct")} /></label>
          <label>{L("Har delivered order pe fee (Rs)", "Fee per delivered order (Rs)")}<input inputMode="decimal" value={settings.delivered_fee} placeholder="0" onChange={decimal("delivered_fee")} /></label>
          <button type="submit" className="pl-btn primary" disabled={busy === "settings"}>{L("Save karein", "Save")}</button>
          <span className="pl-small">{L("Fee ki misal: advertiser ka har delivered order pe hissa.", "Fee: for example the advertiser's share of each delivered order.")}</span>
        </form>
      )}
      {error && <div className="pl-note" role="alert">{error} <button type="button" className="pl-btn" onClick={() => load(false)}>{L("Dobara koshish", "Try again")}</button></div>}
      {!data && loading && <div className="pl-card"><SkelTable cols={4} rows={6} /></div>}

      {data && (
        <div className={`pl${loading ? " pl-load" : ""}`} aria-busy={loading}>
          <div className="pl-heroes">
            <div className="pl-card pl-hero">
              <span className="k">{L("Ab tak ka profit", "Profit so far")}</span>
              <span className={`v ${tone(t.now.profit)}`}>{rs(t.now.profit)}</span>
              <span className="n">{L(`${t.delivered + t.returned + t.lost} parcel ka hisab band, sale ${rs(t.now.sale)}`, `${t.delivered + t.returned + t.lost} parcels settled, sales ${rs(t.now.sale)}`)}</span>
            </div>
            <div className="pl-card pl-hero">
              <span className="k">{L("Expected profit", "Expected profit")}</span>
              <span className={`v ${tone(t.expected.profit)}`}>{rs(t.expected.profit)}</span>
              <span className="n">{!(t.transit + t.returning) ? L("Courier ke paas koi parcel baqi nahi", "No parcels left with the courier") : t.ratio == null ? L("Delivery ratio ke liye abhi purane parcel kam hain", "Not enough past parcels for a delivery ratio") : L(`Courier ke paas ${t.transit} parcel, pichli ${pct(t.ratio)} delivery ke hisab se`, `${t.transit} parcels with the courier, at your past ${pct(t.ratio)} delivery rate`)}</span>
            </div>
            <div className="pl-card pl-hero">
              <span className="k">{L("Agar baqi sab deliver ho jayein", "If all the rest are delivered")}</span>
              <span className={`v ${tone(t.best.profit)}`}>{rs(t.best.profit)}</span>
              <span className="n">{L(`Courier ke paas ${rs(t.best.sale - t.now.sale)} ka COD`, `${rs(t.best.sale - t.now.sale)} of COD with the courier`)}</span>
            </div>
          </div>

          <div className="pl-card">
            <h2 className="pl-h">{t.parcels} {L("parcel", "parcels")}{doneRatio(t) != null && `, ${pct(doneRatio(t))} ${L("delivery", "delivered")}`}</h2>
            <div className="pl-bar">{statusParts.map(([k, , c]) => t[k] > 0 && <i key={k} style={{ flex: t[k], background: c }} />)}</div>
            <div className="pl-legend">{statusParts.map(([k, n, c]) => t[k] > 0 && <span key={k}><i className="pl-dot" style={{ background: c }} />{n}<b>{t[k]}</b></span>)}</div>
          </div>

          {notes.length > 0 && <div className="pl-note">{notes.map((n) => <div key={n}>{n}</div>)}</div>}
          {missingCount > 0 && (
            <div className="pl-note">
              <b>{L(`${missingCount} variant ki cost nahi lagi, is liye profit asal se zyada dikh raha hai.`, `${missingCount} ${missingCount === 1 ? "variant has" : "variants have"} no cost, so profit looks higher than it is.`)}</b>{" "}
              <button type="button" className="pl-btn" onClick={() => { setTab("products"); setOpen(Object.fromEntries(missing.map((p) => [p.id, true]))); }}>{L("Cost add karein", "Add costs")}</button>
            </div>
          )}

          <div className="pl-tabs" role="tablist">
            {tabs.map(([k, n]) => <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>{n}</button>)}
          </div>

          {tab === "report" && (
            <div className="pl-card"><div className="pl-scroll"><table>
              <thead><tr><th /><th>{L("Ab tak", "So far")}</th><th>Expected</th><th>{L("100% deliver", "100% delivered")}</th></tr></thead>
              <tbody>
                {LINES.filter(([f]) => f === "sale" || SCENARIOS.some((s) => lineValue(t, s, f))).map(([f, ur, en, sign]) => (
                  <tr key={f} className={f === "sale" ? "main" : ""}><td>{L(ur, en)}</td>{SCENARIOS.map((s) => <td key={s}>{rs(sign * lineValue(t, s, f))}</td>)}</tr>
                ))}
                <tr className="sum"><td>Net profit</td>{SCENARIOS.map((s) => <Money key={s} n={t[s].profit} />)}</tr>
                <tr><td>{L("Har delivered order pe profit", "Profit per delivered order")}</td><td>{t.delivered ? rs(t.now.profit / t.delivered) : "—"}</td><td /><td /></tr>
                <tr><td>{L("Har delivered order pe ads", "Ads per delivered order")}</td><td>{t.delivered ? rs(t.ads / t.delivered) : "—"}</td><td /><td /></tr>
              </tbody>
            </table></div></div>
          )}

          {tab === "products" && (
            <div className="pl-card">
              <p className="pl-sub">{L("Product pe click karein to uske variants aur unki cost khulegi.", "Click a product to see its variants and their costs.")}</p>
              <div className="pl-scroll"><table>
                <thead><tr><th>Product</th><th>{L("Parcel", "Parcels")}</th><th>{L("Delivery", "Delivered")}</th>{moneyHead}</tr></thead>
                <tbody>
                  {data.products.map((p) => (
                    <Fragment key={p.id}>
                      <tr>
                        <td><button type="button" className="pl-link" aria-expanded={!!open[p.id]} onClick={() => setOpen((o) => ({ ...o, [p.id]: !o[p.id] }))}>{open[p.id] ? "▾" : "▸"} {p.title}</button></td>
                        <td>{p.parcels}</td><td>{pct(doneRatio(p))}</td>{moneyCells(p)}
                      </tr>
                      {open[p.id] && p.variants.map((v) => (
                        <Fragment key={v.key}>
                          <tr className="sub">
                            <td>
                              {v.variant || v.key}
                              <div className="pl-small">
                                {v.variant && !v.key.endsWith(` - ${v.variant}`) ? `${v.key}, ` : ""}
                                <button type="button" className="pl-link pl-small" style={{ color: v.unit_cost == null ? "var(--ne-danger)" : "var(--ne-accent)" }} onClick={() => setEditing(editing === v.key ? null : v.key)}>
                                  {v.unit_cost == null ? L("Cost add karein", "Add cost") : `${L("cost", "cost")} ${rs(v.unit_cost)}, ${L("badlein", "edit")}`}
                                </button>
                              </div>
                            </td>
                            <td>{v.parcels}</td><td>{pct(doneRatio(v))}</td>{moneyCells(v, L("ads se pehle", "before ads"))}
                          </tr>
                          {editing === v.key && <tr className="sub"><td colSpan={10}><CostForm v={v} L={L} onSave={saveCost} onClose={() => setEditing(null)} /></td></tr>}
                        </Fragment>
                      ))}
                    </Fragment>
                  ))}
                  {!data.products.length && <tr><td colSpan={10}>{L("In dino mein koi parcel book nahi hua.", "No parcels were booked in these days.")}</td></tr>}
                </tbody>
              </table></div>
            </div>
          )}

          {tab === "months" && (
            <div className="pl-card"><div className="pl-scroll"><table>
              <thead><tr><th>{L("Mahina", "Month")}</th><th>{L("Parcel", "Parcels")}</th><th>{L("Delivery", "Delivered")}</th>{moneyHead}</tr></thead>
              <tbody>
                {[...data.months].reverse().map((m) => <tr key={m.month}><td>{monthName(m.month)}</td><td>{m.parcels}</td><td>{pct(doneRatio(m))}</td>{moneyCells(m)}</tr>)}
                <tr className="sum"><td>{L("Kul", "Total")}</td><td>{t.parcels}</td><td>{pct(doneRatio(t))}</td>{moneyCells(t)}</tr>
              </tbody>
            </table></div></div>
          )}

          {tab === "ads" && (
            <div className="pl-card">
              <p className="pl-sub">{L("In ads mein product ka link nahi mila. Inka kharcha store ke kul profit se kata hai, kisi product se nahi. Ads page pe ad, ad set ya campaign ke saath product chun lein to yahan se hat jayenge.", "No product link was found in these ads. Their spend is taken off the store's total, not off any product. Pick a product next to the ad, ad set or campaign on the Ads page.")}</p>
              <div className="pl-scroll"><table>
                <thead><tr><th>Ad</th><th>Campaign</th><th>{L("Kharcha", "Spend")}</th></tr></thead>
                <tbody>{ads.unlinked_ads.map((a) => <tr key={a.ad_id}><td>{a.name}</td><td>{a.campaign}</td><td>{rs(a.spend)}</td></tr>)}</tbody>
              </table></div>
            </div>
          )}
          {tab === "estimate" && estimate}
        </div>
      )}
    </div>
  );
}
