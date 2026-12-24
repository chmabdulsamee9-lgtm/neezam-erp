import { useState, useEffect, useMemo, useCallback, Fragment } from "react";
import Icon from "./Icon";
import { supabase } from "../supabase";
import { workerFetch } from "../lib/storeApi";
import { useLanguage, useTranslation } from "../i18n";
import AdsManagerEditor from "./ads/AdsManagerEditor";
import ScaleCampaign from "./ads/ScaleCampaign";
import AddBudget from "./ads/AddBudget";
import MetaBilling from "./ads/MetaBilling";

const CF_URL = "https://neezam-erp.chmabdulsamee9.workers.dev";
const rs = (n) => (n === null || n === undefined || !Number.isFinite(Number(n)) ? "—" : `Rs ${Math.round(Number(n)).toLocaleString()}`);
const num = (n) => (Number(n) || 0).toLocaleString();
const roas = (rev, spend) => (spend > 0 ? (rev / spend).toFixed(2) : "—");
const blank = { spend: 0, impressions: 0, clicks: 0, purchases: 0, revenue: 0 };

// Ads manager: campaign -> ad set -> ad, Meta stats at every level, a product SKU per level for costing, on/off and budget.
// The SKU of an ad is its own, else its ad set's, else its campaign's, else the product found by the ad's link (auto_info).
// A product without any SKU is picked as "#<product id>" (worker shared/profit-core.js). Profit = revenue - purchases x product cost - spend.
export default function AdsTree({ storeId, datePreset, timeRange = null, reloadKey = 0 }) {
  const [lang] = useLanguage();
  const t = useTranslation(lang);
  const T = (k) => t(`adsTree.${k}`);
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState("");
  const [open, setOpen] = useState({}); // { [campaignId|adsetId]: true }
  const [budgetEdit, setBudgetEdit] = useState(null); // { level, id, value }
  const [products, setProducts] = useState([]);
  const [costs, setCosts] = useState({}); // { sku: cost }
  const [editing, setEditing] = useState(null); // { level, id }
  const [adding, setAdding] = useState(null); // { campaign } | { adset }
  const [winners, setWinners] = useState({}); // { [campaignId]: { winners, options } } ad sets with ROAS 3.5+ (last 3 days)
  const [scaling, setScaling] = useState(null); // campaign
  const [budgeting, setBudgeting] = useState(null); // campaign: "Add budget"

  const call = useCallback((path, extra = {}) => workerFetch(CF_URL, path, { method: "POST", body: JSON.stringify({ store_id: storeId, ...extra }) }), [storeId]);

  // the worker keeps the tree a few minutes (Meta's small call limit); Refresh and every change ask for it fresh
  const load = useCallback(async (fresh) => {
    if (!storeId) return;
    setLoading(true);
    const { data: d } = await call("/meta-ads-tree", { date_preset: datePreset, ...(timeRange ? { since: timeRange.since, until: timeRange.until } : {}), fresh: fresh === true });
    setLoading(false);
    if (d && !d.error) {
      // like Ads Manager: active (on) first, then paused, at every level (campaign, ad set, ad)
      const off = (x) => (x.status === "ACTIVE" ? 0 : 1);
      const byOn = (arr) => [...(arr || [])].sort((a, b) => off(a) - off(b));
      setData({ ...d, campaigns: byOn(d.campaigns), adsets: byOn(d.adsets), ads: byOn(d.ads) }); setError(""); return;
    }
    setError(d?.error || "failed");
  }, [storeId, datePreset, timeRange?.since, timeRange?.until, call]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { load(Boolean(reloadKey)); }, [load, reloadKey]);

  // Scale: winners of ad set budget (ABO) campaigns, Meta ROAS 3.5+ over the last 3 full days (worker keeps 15 min)
  const loadWinners = useCallback(async (fresh) => {
    if (!storeId) return;
    const { data: d } = await call("/meta-am/scale-winners", { fresh: fresh === true });
    if (d && d.campaigns) setWinners(d.campaigns);
  }, [storeId, call]);
  useEffect(() => { loadWinners(Boolean(reloadKey)); }, [loadWinners, reloadKey]);

  // products (SKU list) + the current cost of each SKU (product_costs is versioned by effective_from)
  useEffect(() => {
    if (!storeId) return;
    let alive = true; // another store may be chosen before the answers come
    (async () => {
      const all = [];
      for (let off = 0; off < 5000; off += 1000) {
        const { data: rows } = await supabase.from("products_cache").select("shopify_product_id, title:raw_data->>title, variants:raw_data->variants").eq("store_id", storeId).order("shopify_product_id").range(off, off + 999);
        all.push(...(rows || []));
        if (!rows || rows.length < 1000) break;
      }
      if (alive) setProducts(all);
    })();
    supabase.from("product_costs").select("sku,cost_price,effective_from").eq("store_id", storeId).then(({ data: rows }) => {
      if (!alive) return;
      const today = new Date().toISOString().slice(0, 10);
      const best = {};
      for (const r of rows || []) {
        const eff = r.effective_from || "0000-01-01";
        if (eff > today) continue;
        if (!best[r.sku] || eff > best[r.sku].eff) best[r.sku] = { eff, cost: Number(r.cost_price) };
      }
      setCosts(Object.fromEntries(Object.entries(best).map(([k, v]) => [k, v.cost])));
    });
    return () => { alive = false; };
  }, [storeId]);

  const skuOptions = useMemo(() => {
    const out = [];
    const seen = new Set();
    // Shopify products, then the store's own eNeezam products (a copy of a Shopify product has its id)
    const have = new Set(products.map((p) => String(p.shopify_product_id)));
    const native = (data?.native_products || []).map((p) => ({ shopify_product_id: p.id, title: p.title, variants: p.variants, copy: have.has(p.id) }));
    for (const p of [...products, ...native]) {
      const title = p.title || "";
      const id = p.shopify_product_id;
      const variants = p.variants || [];
      if (id && !variants.some((v) => String(v?.sku || "").trim())) {
        if (p.copy) continue;
        const v = variants[0] || {}; // its cost is saved under "title - variant" (or the title)
        out.push({ sku: `#${id}`, label: title, title, price: Number(v.price) || 0, costKey: v.title && v.title !== "Default Title" ? `${title} - ${v.title}` : title });
        continue;
      }
      for (const v of variants) {
        const sku = String(v?.sku || "").trim();
        if (!sku || seen.has(sku)) continue;
        seen.add(sku);
        const vt = v.title && v.title !== "Default Title" ? ` / ${v.title}` : "";
        out.push({ sku, label: `${title}${vt} (${sku})`, title: `${title}${vt}`, price: Number(v.price) || 0 });
      }
    }
    return out.sort((a, b) => a.label.localeCompare(b.label));
  }, [products, data?.native_products]);
  const optionOf = useMemo(() => Object.fromEntries(skuOptions.map((o) => [o.sku, o])), [skuOptions]);
  const costOf = (sku) => costs[sku] ?? costs[optionOf[sku]?.costKey];
  const titleOf = (sku) => optionOf[sku]?.title || sku;

  const own = useMemo(() => {
    const m = {};
    for (const r of data?.products || []) m[`${r.level}:${r.object_id}`] = r.sku;
    return m;
  }, [data]);

  const adsetsOf = (cid) => (data?.adsets || []).filter((x) => x.campaign_id === cid);
  const adsOf = (sid) => (data?.ads || []).filter((x) => x.adset_id === sid);
  const statOf = (level, id) => data?.stats?.[level]?.[id] || blank;
  const autoSku = (id) => { const a = data?.auto_info?.[id]; return data?.auto_products?.[id] || (a?.id ? `#${a.id}` : null); };
  const skuForAd = (ad) => own[`ad:${ad.id}`] || own[`adset:${ad.adset_id}`] || own[`campaign:${ad.campaign_id}`] || autoSku(ad.id); // last: by the product link in the ad

  // profit of an ad (null when its SKU or the SKU's cost is unknown)
  const adProfit = (ad) => {
    const s = statOf("ad", ad.id);
    const sku = skuForAd(ad);
    const cost = sku ? costOf(sku) : undefined;
    if (cost === undefined) return null;
    return s.revenue - s.purchases * cost - s.spend;
  };
  // ad set / campaign: the sum over its ads; "partial" when some ad with spend has no costed SKU
  const sumProfit = (ads) => {
    let total = 0; let partial = false; let any = false;
    for (const ad of ads) {
      const p = adProfit(ad);
      if (p === null) { if (statOf("ad", ad.id).spend > 0) partial = true; continue; }
      total += p; any = true;
    }
    return { value: any ? total : null, partial };
  };
  const beRoas = (sku) => {
    const price = optionOf[sku]?.price;
    const cost = costOf(sku);
    if (!sku || !price || cost === undefined || price <= cost) return "—";
    return (price / (price - cost)).toFixed(2);
  };

  const setSku = async (level, id, sku) => {
    setBusy(`sku:${id}`);
    const { data: d } = await call("/meta-ad-set-product", { level, object_id: id, sku: sku || null });
    setBusy("");
    if (d?.success) {
      setData((prev) => {
        if (!prev) return prev;
        const rest = (prev.products || []).filter((r) => !(r.level === level && r.object_id === id));
        return { ...prev, products: sku ? [...rest, { level, object_id: id, sku }] : rest };
      });
      return;
    }
    setError(d?.error || "save_failed");
  };

  const update = async (level, id, fields) => {
    setBusy(`up:${id}`);
    const { data: d } = await call("/meta-ad-update", { level, object_id: id, ...fields });
    setBusy("");
    if (d?.success) { setBudgetEdit(null); await load(true); return; }
    setError(d?.meta_message ? `${T("updateFailed")} (${d.meta_message})` : T("updateFailed"));
  };

  const acc = data?.account;
  const totals = data?.stats?.total || blank;
  const allProfit = sumProfit(data?.ads || []);
  const errText = { meta_no_ad_account: T("noAdAccount"), meta_token_invalid: T("reconnect"), ads_unavailable: T("unavailable") }[error] || (error ? `${T("unavailable")} (${error})` : "");

  const cell = { padding: "9px 10px", borderBottom: "1px solid var(--ne-border-inner, var(--ne-border))", fontSize: 12.5, whiteSpace: "nowrap", textAlign: "right" };
  const nameCell = { ...cell, textAlign: "left", whiteSpace: "normal", minWidth: 220 };

  const statusPill = (level, x) => {
    const on = x.status === "ACTIVE";
    return (
      <button type="button" className={`ne-adt-switch${on ? " on" : ""}`} disabled={!!busy} aria-pressed={on} title={x.effective_status || x.status}
        onClick={() => update(level, x.id, { status: on ? "PAUSED" : "ACTIVE" })}><span /></button>
    );
  };

  const budgetCell = (level, x) => {
    if (level === "ad") return <td style={cell}>—</td>;
    if (budgetEdit && budgetEdit.id === x.id) {
      return (
        <td style={cell}>
          <span style={{ display: "inline-flex", gap: 4 }}>
            <input dir="ltr" inputMode="numeric" value={budgetEdit.value} onChange={(e) => setBudgetEdit({ ...budgetEdit, value: e.target.value.replace(/\D/g, "").slice(0, 8) })} style={{ width: 80, padding: "4px 6px", fontSize: 12 }} aria-label={T("dailyBudget")} />
            <button type="button" className="ne-acc-outline" disabled={!!busy || !budgetEdit.value} onClick={() => update(level, x.id, { daily_budget: Number(budgetEdit.value) })}>{T("save")}</button>
          </span>
        </td>
      );
    }
    if (x.daily_budget) return <td style={cell}><button type="button" className="ne-asset-link" style={{ marginTop: 0 }} onClick={() => setBudgetEdit({ level, id: x.id, value: String(Math.round(x.daily_budget)) })}>{rs(x.daily_budget)}/{T("day")}</button></td>;
    if (x.lifetime_budget) return <td style={cell}>{rs(x.lifetime_budget)} {T("lifetime")}</td>;
    return <td style={{ ...cell, color: "var(--ne-muted)" }}>{level === "adset" ? T("campaignBudget") : "—"}</td>;
  };

  // the product a row stands for: picked here, taken from the level above, or found in the ads under it
  const productOf = (level, x) => {
    const mine = own[`${level}:${x.id}`];
    if (mine) return { kind: "picked", sku: mine };
    const up = level === "ad" && own[`adset:${x.adset_id}`] ? ["adset", own[`adset:${x.adset_id}`]] : level !== "campaign" && own[`campaign:${x.campaign_id}`] ? ["campaign", own[`campaign:${x.campaign_id}`]] : null;
    if (up) return { kind: "above", from: up[0], sku: up[1] };
    const ads = level === "ad" ? [x] : level === "adset" ? adsOf(x.id) : (data?.ads || []).filter((a) => a.campaign_id === x.id);
    const found = {}, others = {};
    let byHand = false;
    for (const ad of ads) {
      const sku = skuForAd(ad);
      const auto = data?.auto_info?.[ad.id];
      if (sku) {
        const hand = own[`ad:${ad.id}`] || own[`adset:${ad.adset_id}`];
        if (hand) byHand = true;
        found[sku] = hand ? titleOf(sku) : auto?.title || titleOf(sku);
      } else if (auto?.other) others[`${auto.site}/${auto.other}`] = auto;
    }
    const skus = Object.keys(found), far = Object.values(others);
    if (skus.length === 1 && !far.length) return { kind: byHand ? "below" : "auto", sku: skus[0], title: found[skus[0]] };
    if (skus.length) return { kind: "mixed", count: skus.length + far.length, titles: [...Object.values(found), ...far.map((o) => o.other)] };
    if (far.length) return { kind: "other", title: far.length === 1 ? far[0].other.replace(/-/g, " ") : `${far.length} ${T("productsWord")}`, site: far[0].site, own: far.every((o) => o.own) };
    return { kind: "none" };
  };

  const skuCell = (level, id, p) => {
    const first = p.kind === "above" ? titleOf(p.sku) : p.kind === "auto" || p.kind === "below" || p.kind === "other" ? p.title : p.kind === "mixed" ? `${p.count} ${T("productsWord")}` : p.kind === "picked" ? T("backToAuto") : T("pickProduct");
    const note = { picked: T("srcPicked"), above: T(`srcAbove_${p.from}`), auto: T("srcAuto"), below: T("srcBelow"), mixed: T("srcMixed"), other: p.own ? T("srcGone") : p.site ? `${T("srcOther")}: ${p.site}` : T("srcOther"), none: level === "ad" ? T("srcNone") : null }[p.kind];
    const known = p.kind !== "picked" || !!optionOf[p.sku];
    return (
      <td style={{ ...cell, textAlign: "left" }}>
        <select value={p.kind === "picked" ? p.sku : ""} disabled={!!busy || data?.products_available === false} onChange={(e) => setSku(level, id, e.target.value)} aria-label={T("product")}
          title={p.titles ? p.titles.join(", ") : p.kind === "picked" ? titleOf(p.sku) : first}
          style={{ width: 210, maxWidth: 210, fontSize: 12, padding: "4px 6px", textOverflow: "ellipsis", background: "var(--ne-surface)", border: "1px solid var(--ne-border)", borderRadius: 7, fontWeight: p.kind === "none" ? 400 : 600, color: p.kind === "none" ? "var(--ne-muted)" : "var(--ne-text)" }}>
          <option value="">{first}</option>
          {!known && <option value={p.sku}>{p.sku}</option>}
          {skuOptions.map((o) => <option key={o.sku} value={o.sku}>{o.label}</option>)}
        </select>
        {note && <span style={{ display: "block", marginTop: 3, fontSize: 11, color: p.kind === "other" || p.kind === "mixed" ? "var(--ne-warning)" : "var(--ne-muted)" }}>{note}</span>}
      </td>
    );
  };

  const row = (level, x, depth, extra) => {
    const s = statOf(level, x.id);
    const profit = extra.profit;
    const product = productOf(level, x);
    return (
      <tr key={`${level}-${x.id}`} className={`ne-adt-row ne-adt-${level}`}>
        <td style={{ ...nameCell, paddingLeft: 10 + depth * 22 }}>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
            {extra.toggle ? <button type="button" className="ne-adt-caret" onClick={extra.toggle} aria-expanded={!!extra.open} aria-label={T("expand")}><Icon name={extra.open ? "chevronDown" : "chevronRight"} size={13} /></button> : <span style={{ width: 20 }} />}
            {statusPill(level, x)}
            {x.thumbnail && <img src={x.thumbnail} alt="" width={28} height={28} style={{ borderRadius: 6, objectFit: "cover" }} />}
            <button type="button" className="ne-acc-outline" style={{ padding: "3px 8px", fontSize: 11 }} title="Edit" onClick={() => setEditing({ level, id: x.id })}><Icon name="edit" size={11} /></button>
            {level === "campaign" && winners[x.id] && (
              <button type="button" className="ne-acc-outline" style={{ padding: "3px 9px", fontSize: 11, fontWeight: 700, color: "var(--ne-success)", borderColor: "var(--ne-success)" }}
                title={`${winners[x.id].winners.length} ad set ka ROAS pichle 3 din mein 3.5+ hai`} onClick={() => setScaling(x)}>Scale</button>
            )}
            {level === "campaign" && x.status === "ACTIVE" && !x.daily_budget && !x.lifetime_budget && (
              <button type="button" className="ne-acc-outline" style={{ padding: "3px 9px", fontSize: 11, fontWeight: 700, whiteSpace: "nowrap" }}
                title="Best ad set duplicate karke naye creatives aur budget add karein" disabled={!!budgeting} onClick={() => setBudgeting(x)}>Add budget</button>
            )}
            <span>
              <span style={{ fontWeight: 600, display: "block" }}>{x.name || x.id}</span>
              <span style={{ fontSize: 11, color: "var(--ne-muted)" }}>{T(`level_${level}`)} · {String(x.effective_status || x.status || "").toLowerCase().replace(/_/g, " ")}</span>
            </span>
          </span>
        </td>
        {budgetCell(level, x)}
        <td style={cell}>{rs(s.spend)}</td>
        <td style={cell}>{num(s.purchases)}</td>
        <td style={cell}>{s.purchases > 0 ? rs(s.spend / s.purchases) : "—"}</td>
        <td style={cell}>{rs(s.revenue)}</td>
        <td style={cell}>{roas(s.revenue, s.spend)}</td>
        {skuCell(level, x.id, product)}
        <td style={{ ...cell, fontWeight: 700, color: profit.value === null ? "var(--ne-muted)" : profit.value >= 0 ? "var(--ne-success)" : "var(--ne-danger)" }}>
          {profit.value === null ? "—" : rs(profit.value)}{profit.partial && <span title={T("partial")} style={{ marginLeft: 4 }}>*</span>}
        </td>
        <td style={cell}>{beRoas(product.sku)}</td>
      </tr>
    );
  };

  if (!storeId) return null;

  return (
    <div className="ne-adt">
      <div className="ne-adt-head">
        <div>
          <h2 style={{ margin: 0, fontSize: 16 }}>{T("title")}</h2>
          <p style={{ margin: "2px 0 0", fontSize: 12, color: "var(--ne-muted)" }}>{T("subtitle")}</p>
        </div>
        <button type="button" className="ne-acc-outline" onClick={() => { load(true); loadWinners(true); }} disabled={loading}><Icon name="refresh" size={13} /> {loading ? T("loading") : T("refresh")}</button>
      </div>
      {data && (data.cached || data.stale_parts) && (
        <div style={{ fontSize: 11.5, color: data.stale || data.stale_parts ? "var(--ne-warning)" : "var(--ne-muted)", marginBottom: 8 }}>
          {data.stale || data.stale_parts
            ? `Meta ne abhi limit lagayi hai: ${data.stale_parts ? "kuch hissa" : "data"} pichla saved dikh raha hai${data.age_s != null ? ` (${Math.max(1, Math.round(data.age_s / 60))} minute purana)` : ""}. Thori der baad Refresh karein.`
            : `Data ${Math.max(1, Math.round((data.age_s || 0) / 60))} minute purana (Meta ki calls bachane ke liye). Taaza ke liye Refresh.`}
        </div>
      )}

      {errText && <div className="ne-assets-warn" style={{ marginBottom: 10 }}>{errText}</div>}

      {acc && (
        <div className="ne-adt-account">
          <span><strong>{acc.name || acc.id}</strong> · {acc.status === 1 ? T("accountActive") : acc.status === 2 ? T("accountDisabled") : acc.status === 3 ? T("accountUnsettled") : `${T("accountStatus")} ${acc.status ?? "—"}`}</span>
          <span>{T("amountSpent")}: <strong>{rs(acc.amount_spent)}</strong></span>
          {acc.balance !== null && <span>{T("balance")}: <strong>{rs(acc.balance)}</strong></span>}
          {acc.spend_cap > 0 && <span>{T("spendCap")}: <strong>{rs(acc.spend_cap)}</strong></span>}
          {acc.payment_method && <span>{T("payment")}: <strong>{acc.payment_method}</strong></span>}
          <a href={`https://business.facebook.com/billing_hub/accounts/details?asset_id=${acc.id}`} target="_blank" rel="noopener noreferrer" className="ne-asset-link" style={{ marginTop: 0 }}>{T("billing")}</a>
        </div>
      )}
      {acc && <MetaBilling key={acc.id} call={call} account={acc} T={T} reloadKey={data?.saved_at} />}

      {data && (
        <div className="ne-adt-cards">
          {[[T("spend"), rs(totals.spend)], [T("purchases"), num(totals.purchases)], [T("revenue"), rs(totals.revenue)], ["ROAS", roas(totals.revenue, totals.spend)], [T("profit"), allProfit.value === null ? "—" : `${rs(allProfit.value)}${allProfit.partial ? "*" : ""}`]].map(([k, v]) => (
            <div key={k} className="ne-adt-card"><span>{k}</span><strong>{v}</strong></div>
          ))}
        </div>
      )}

      {data && (
        <div style={{ overflowX: "auto", border: "1px solid var(--ne-border)", borderRadius: 12, background: "var(--ne-surface-2)" }}>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead>
              <tr>
                {[T("name"), T("budget"), T("spend"), T("purchases"), T("costPerPurchase"), T("revenue"), "ROAS", T("product"), T("profit"), T("beRoas")].map((h, i) => (
                  <th key={h} style={{ ...cell, textAlign: i === 0 || i === 7 ? "left" : "right", fontSize: 11.5, color: "var(--ne-muted)", fontWeight: 700, background: "var(--ne-surface)" }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(data.campaigns || []).length === 0 && <tr><td colSpan={10} style={{ ...cell, textAlign: "center", color: "var(--ne-muted)" }}>{T("empty")}</td></tr>}
              {(data.campaigns || []).map((c) => {
                const sets = adsetsOf(c.id);
                const cOpen = !!open[c.id];
                const cAds = (data.ads || []).filter((a) => a.campaign_id === c.id);
                return (
                  <Fragment key={c.id}>
                    {row("campaign", c, 0, { toggle: () => setOpen((o) => ({ ...o, [c.id]: !cOpen })), open: cOpen, profit: sumProfit(cAds) })}
                    {cOpen && sets.map((st) => {
                      const sOpen = !!open[st.id];
                      return (
                        <Fragment key={st.id}>
                          {row("adset", st, 1, { toggle: () => setOpen((o) => ({ ...o, [st.id]: !sOpen })), open: sOpen, profit: sumProfit(adsOf(st.id)) })}
                          {sOpen && adsOf(st.id).map((ad) => {
                            const p = adProfit(ad);
                            return row("ad", ad, 2, { profit: { value: p, partial: p === null && statOf("ad", ad.id).spend > 0 } });
                          })}
                        </Fragment>
                      );
                    })}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {data && <p style={{ fontSize: 11.5, color: "var(--ne-muted)", marginTop: 8 }}>{T("footnote")}</p>}
      {editing && (
        <AdsManagerEditor storeId={storeId} tree={data} start={editing} onClose={() => setEditing(null)} onChanged={() => load(true)}
          onNewChild={(parent) => { setEditing(null); setAdding(parent); }} />
      )}
      {budgeting && <AddBudget storeId={storeId} campaign={budgeting} onClose={() => setBudgeting(null)} onDone={() => { load(true); loadWinners(true); }} />}
      {scaling && <ScaleCampaign campaign={scaling} info={winners[scaling.id]} call={call} onClose={() => setScaling(null)} onDone={() => { load(true); loadWinners(true); }} />}
      {adding && <AdsManagerEditor storeId={storeId} tree={data} create={adding} onClose={() => setAdding(null)} onChanged={() => load(true)} />}
    </div>
  );
}
