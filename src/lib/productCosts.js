// The cost of product variants, the same one the Profit/Loss page uses (see components/ProductCost.jsx).
import { useCallback, useEffect, useState } from "react";
import { supabase } from "../supabase";
import { workerFetch } from "./storeApi";

const CF_URL = "https://neezam-erp.chmabdulsamee9.workers.dev";
const norm = (s) => String(s || "").trim().toLowerCase().replace(/\s+/g, " ");

/** the key a cost is saved under (worker shared/profit-core.js lineOf) */
export const costKey = (sku, title, variant) => String(sku || "").trim() || [String(title || "").trim(), variant && variant !== "Default Title" && variant !== "Default" ? variant : ""].filter(Boolean).join(" - ");

async function readAll(table, columns, storeId, narrow = (q) => q) {
  const out = [];
  for (let from = 0; from < 20000; from += 1000) {
    const { data, error } = await narrow(supabase.from(table).select(columns).eq("store_id", storeId)).order("sku").range(from, from + 999);
    if (error) throw error;
    out.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  return out;
}

/** { costOf(sku, title, variant) -> { cost, packing, back } | null, saveCost(body) -> error text | null } */
export function useProductCosts(storeId) {
  const [map, setMap] = useState({});
  const load = useCallback(async () => {
    const [rows, packs] = await Promise.all([
      readAll("product_costs", "sku,cost_price,return_value,effective_from", storeId),
      readAll("product_cost_components", "sku,cost_price", storeId, (q) => q.eq("component_name", "component_2")),
    ]);
    const today = new Date(Date.now() + 5 * 3600000).toISOString().slice(0, 10);
    const pack = Object.fromEntries(packs.map((r) => [norm(r.sku), Number(r.cost_price) || 0]));
    const best = {};
    for (const r of rows) {
      const k = norm(r.sku), day = r.effective_from || "";
      if (day > today || (best[k] && best[k].day >= day)) continue;
      const cost = Number(r.cost_price) || 0;
      best[k] = { day, cost, packing: Math.min(cost, pack[k] || 0), back: r.return_value == null ? null : Number(r.return_value) };
    }
    return best;
  }, [storeId]);
  useEffect(() => {
    let alive = true;
    if (storeId) load().then((m) => alive && setMap(m)).catch(() => {});
    return () => { alive = false; };
  }, [storeId, load]);
  const costOf = (sku, title, variant) => map[norm(costKey(sku, title, variant))] || map[norm(costKey("", title, variant))] || null;
  const saveCost = async (body) => {
    const { data } = await workerFetch(CF_URL, "/profit/set-cost", { method: "POST", body: JSON.stringify({ store_id: storeId, ...body }) });
    if (!data?.ok) return data?.error || "Network error";
    await load().then(setMap).catch(() => {});
    return null;
  };
  return { costOf, saveCost };
}
