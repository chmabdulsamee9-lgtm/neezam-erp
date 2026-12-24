import { useState, useEffect, useMemo, useRef } from "react";
import { supabase } from "../supabase";
import Icon from "../components/Icon";
import { ProductsSkeleton } from "../components/Skeletons";
import { useLanguage, useTranslation } from "../i18n";
import ProductCost from "../components/ProductCost";
import { useProductCosts } from "../lib/productCosts";
import { getCachedProducts, saveProductsBulk, upsertProduct, getProductsMeta, setProductsMeta } from "../productsCache";
import { generateSku, isDuplicateSku } from "../utils/skuGenerator";
import EneezamProducts from "../components/EneezamProducts";
import { thumbUrl } from "../lib/shopifyImage";

const CF_URL = "https://neezam-erp.chmabdulsamee9.workers.dev";
const PAGE_SIZE = 500;
const PER_PAGE_OPTIONS = [20, 50, 100];
const BULK_FIELDS = ["vendor", "product_type", "tags", "status", "collection"];
const CREATE_NEW_COLLECTION = "__create_new__";

// Costing — ported from ProductCosting.jsx (merged into the unified card)
const DEFAULT_COMPONENT_KEYS = ["component_1", "component_2", "component_3"];
const DEFAULT_COMPONENT_LABELS = { component_1: "Product cost", component_2: "Packing", component_3: "Other" };
const toDateStr = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const humanizeKey = (key, extraLabel) => {
  const m = /^extra_(\d+)$/.exec(key);
  if (m) return `${extraLabel} ${m[1]}`;
  return key.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
};

const firstVariant = (row) => row?.raw_data?.variants?.[0] || {};

const draftKey = (productId, fieldKey) => `${productId}::${fieldKey}`;

// Reusable inline-editable cell — every plain text/number cell (vendor, product_type,
// sku, price, compare_at_price, and each expanded variant's own copies) goes through
// this so drafts/commit-on-blur/Enter-to-save stay consistent everywhere.
// Defined at module scope (NOT inside ProductsManagement's body) so its component
// identity is stable across re-renders — defining it inside the parent's render body
// would give React a brand-new component type every keystroke, forcing it to unmount
// and remount the underlying <input> (and its focus) on every single character typed.
function EditableCell({ drafts, setFieldDraft, clearFieldDraft, productId, fieldKey, initialValue, onCommit, type = "text", disabled, style, placeholder }) {
  const dk = draftKey(productId, fieldKey);
  const value = Object.prototype.hasOwnProperty.call(drafts, dk) ? drafts[dk] : (initialValue != null ? String(initialValue) : "");
  return (
    <input type={type} step={type === "number" ? "0.01" : undefined} disabled={disabled} value={value} placeholder={placeholder}
      onChange={(e) => setFieldDraft(productId, fieldKey, e.target.value)}
      onBlur={() => {
        const dv = drafts[dk];
        clearFieldDraft(productId, fieldKey);
        if (dv === undefined) return;
        onCommit(dv);
      }}
      onKeyDown={(e) => { if (e.key === "Enter") e.target.blur(); }}
      style={style} />
  );
}

const COST_INPUT_STYLE = { width: 68, padding: "5px 7px", borderRadius: 7, border: "1px solid var(--ne-border)", background: "var(--ne-bg)", color: "var(--ne-text)", fontSize: 11.5, boxSizing: "border-box" };
const COST_FIELD_LABEL_STYLE = { fontSize: 9.5, color: "var(--ne-muted-2)", textTransform: "uppercase", letterSpacing: "0.03em", fontWeight: 700, display: "block", marginBottom: 2 };

// One cost-component number input with its own local typing buffer, committed on blur/Enter.
// Self-contained (no shared drafts dict needed) since it's a module-scope component with a
// stable identity — safe to re-render without losing focus.
function CostComponentInput({ label, placeholder, value, onCommit }) {
  const [local, setLocal] = useState(value ?? "");
  useEffect(() => { setLocal(value ?? ""); }, [value]);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
      <span style={COST_FIELD_LABEL_STYLE}>{label}</span>
      <input type="number" step="0.01" placeholder={placeholder} value={local}
        onChange={(e) => setLocal(e.target.value)}
        onBlur={() => onCommit(local)}
        onKeyDown={(e) => { if (e.key === "Enter") e.target.blur(); }}
        style={COST_INPUT_STYLE} />
    </div>
  );
}

// Cost breakdown editor (fixed component keys + numbered "Extra N" slots + any named extras +
// "Add Another") — shared between the unified product card and the New Product modal's
// per-variant-row cost section, so the breakdown UI lives in exactly one place.
function CostComponentsEditor({ componentKeys, componentLabels, values, extraCount, onChangeValue, onAddExtra, t }) {
  const extraKeys = Object.keys(values || {}).filter((k) => !componentKeys.includes(k));
  const numberedExtraKeys = extraKeys.filter((k) => /^extra_\d+$/.test(k)).sort((a, b) => Number(a.split("_")[1]) - Number(b.split("_")[1]));
  const namedExtraKeys = extraKeys.filter((k) => !/^extra_\d+$/.test(k)).sort();
  const slotCount = Math.max(extraCount || 0, numberedExtraKeys.length);
  return (
    <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-end" }}>
      {componentKeys.map((key) => (
        <CostComponentInput key={key} label={componentLabels[key] || key} placeholder={t("products.costComponentPlaceholder")}
          value={values?.[key] != null ? String(values[key]) : ""} onCommit={(v) => onChangeValue(key, v)} />
      ))}
      {[...Array(slotCount)].map((_, idx) => {
        const n = idx + 1;
        const key = `extra_${n}`;
        return (
          <CostComponentInput key={key} label={`${t("products.extraPrefix")} ${n}`} placeholder={t("products.costComponentPlaceholder")}
            value={values?.[key] != null ? String(values[key]) : ""} onCommit={(v) => onChangeValue(key, v)} />
        );
      })}
      {namedExtraKeys.map((key) => (
        <CostComponentInput key={key} label={humanizeKey(key, t("products.extraPrefix"))} placeholder={t("products.costComponentPlaceholder")}
          value={values?.[key] != null ? String(values[key]) : ""} onCommit={(v) => onChangeValue(key, v)} />
      ))}
      <button type="button" onClick={onAddExtra}
        style={{ background: "transparent", border: "1px dashed var(--ne-border)", borderRadius: 7, color: "var(--ne-accent)", cursor: "pointer", fontSize: 10.5, padding: "5px 8px" }}>
        {t("products.addAnotherComponent")}
      </button>
    </div>
  );
}

async function fetchAllProductsFromSupabase(storeId) {
  let allRows = [];
  let from = 0;
  while (true) {
    const { data, error } = await supabase
      .from("products_cache")
      .select("*")
      .eq("store_id", storeId)
      .range(from, from + PAGE_SIZE - 1);
    if (error) throw error;
    if (!data || data.length === 0) break;
    allRows = allRows.concat(data);
    if (data.length < PAGE_SIZE) break;
    from += PAGE_SIZE;
  }
  return allRows;
}

async function fetchProductsDelta(storeId, since) {
  let allRows = [];
  let from = 0;
  while (true) {
    const { data, error } = await supabase
      .from("products_cache")
      .select("*")
      .eq("store_id", storeId)
      .gt("synced_at", since)
      .range(from, from + PAGE_SIZE - 1);
    if (error) throw error;
    if (!data || data.length === 0) break;
    allRows = allRows.concat(data);
    if (data.length < PAGE_SIZE) break;
    from += PAGE_SIZE;
  }
  return allRows;
}

function ShopifyProductsPanel({ storeId, ordersStore, cfUrl = CF_URL }) {
  const [lang] = useLanguage();
  const t = useTranslation(lang);
  const eneezamId = ordersStore?.eneezam_id;

  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [isMobile, setIsMobile] = useState(typeof window !== "undefined" && window.innerWidth <= 760);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(20);
  const [selectedIds, setSelectedIds] = useState(new Set());

  const [showNewProductModal, setShowNewProductModal] = useState(false);
  const emptyNewProductRow = () => ({ option1: "", option2: "", option3: "", price: "", compare_at_price: "", sku: "", stock: "", supplierId: "", returnValue: "", cost: {}, costExtraCount: 0 });
  const [newProductForm, setNewProductForm] = useState({ title: "", vendor: "", product_type: "", tags: "", optionNames: ["", "", ""], rows: [emptyNewProductRow()] });
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState("");

  const [editingProduct, setEditingProduct] = useState(null);
  const [editForm, setEditForm] = useState({ title: "", vendor: "", product_type: "", tags: "", status: "active", price: "", compare_at_price: "", sku: "", body_html: "", images: [] });
  const [newImageUrl, setNewImageUrl] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState("");

  const [showBulkEditModal, setShowBulkEditModal] = useState(false);
  const [bulkField, setBulkField] = useState("vendor");
  const [bulkValue, setBulkValue] = useState("");
  const [bulkApplying, setBulkApplying] = useState(false);
  const [bulkProgress, setBulkProgress] = useState(0);
  const [bulkResults, setBulkResults] = useState(null);
  const [newBulkCollectionTitle, setNewBulkCollectionTitle] = useState("");
  const [bulkCollectionCreating, setBulkCollectionCreating] = useState(false);

  const [showGenerateSkusModal, setShowGenerateSkusModal] = useState(false);
  const [generateSkusPreview, setGenerateSkusPreview] = useState([]); // [{product, variant, productTitle, variantTitle, sku}]
  const [generateSkusApplying, setGenerateSkusApplying] = useState(false);
  const [generateSkusResult, setGenerateSkusResult] = useState(null); // { successCount, failures: [{productTitle, variantTitle, error}] }

  // ---- Collections (Phase 1 endpoints) ----
  const [storeCollections, setStoreCollections] = useState([]); // [{shopify_collection_id, title, ...}]
  const [productCollections, setProductCollections] = useState({}); // { [shopify_product_id]: [shopify_collection_id,...] }

  // ---- Inline-edit / sync-status plumbing ----
  const [drafts, setDrafts] = useState({}); // `${productId}::${fieldKey}` -> in-progress string
  const [syncStatus, setSyncStatus] = useState({}); // { [productId]: 'pending' | 'synced' }
  const syncTimeoutsRef = useRef({});
  const [editingTitleId, setEditingTitleId] = useState(null);
  const [pendingChanges, setPendingChanges] = useState({}); // { [shopify_product_id]: { fields: {title?, vendor?, product_type?}, variants: { [variantId]: {sku?, price?, compare_at_price?} }, supabase: { [sku]: {stock?, cost?: {key: val}, supplier_id?, return_value?} } } }
  const [cardSaving, setCardSaving] = useState({}); // { [shopify_product_id]: true }
  const [cardSaveErrors, setCardSaveErrors] = useState({}); // { [shopify_product_id]: { variantId?, message } }
  const [archivedVariants, setArchivedVariants] = useState({}); // { [shopify_product_id]: [{id, variant_data, archived_at}, ...] }

  // ---- Inventory (merged from InventoryManagement.jsx) ----
  const [inventoryLevels, setInventoryLevels] = useState([]); // [{id, product_id (products_cache.id), variant_sku, quantity, location_name}]
  const [stockDrafts, setStockDrafts] = useState({}); // sku -> draft qty string
  const [savingStockSku, setSavingStockSku] = useState(null);

  // ---- Costing (merged from ProductCosting.jsx) ----
  const [costComponents, setCostComponents] = useState({}); // { [sku]: { [component_name]: number } }
  const titleCosts = useProductCosts(storeId);
  const [costRates, setCostRates] = useState({}); // { [sku]: { id, cost_price, return_value, supplier_id, effective_from } } — current effective row
  const [costLabels, setCostLabels] = useState(DEFAULT_COMPONENT_LABELS);
  const [suppliers, setSuppliers] = useState([]);
  const [expandedCostSku, setExpandedCostSku] = useState(null); // which variant's cost breakdown is expanded
  const [costExtraCounts, setCostExtraCounts] = useState({}); // { [sku]: n } — min visible numbered extra-slots

  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth <= 760);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  useEffect(() => {
    if (storeId && eneezamId) loadProducts();
  }, [storeId, eneezamId]);

  useEffect(() => {
    if (storeId) loadCollections();
  }, [storeId]);

  useEffect(() => {
    if (storeId) loadArchivedVariants();
  }, [storeId]);

  useEffect(() => {
    if (storeId) loadInventoryAndCosting();
  }, [storeId]);

  useEffect(() => {
    const timeouts = syncTimeoutsRef.current;
    return () => {
      Object.values(timeouts).forEach((id) => clearTimeout(id));
    };
  }, []);

  // BookedOrders.jsx/Orders.jsx wala established pattern: cache mein data ho to turant
  // dikhao (spinner ke bina), phir background mein delta-sync karo (synced_at se) —
  // yeh sirf products_cache (Supabase) refresh karta hai, "Sync to Shopify" button
  // alag/explicit action hai jo asal Shopify API se naye products khींchta hai.
  const loadProducts = async () => {
    setError("");
    try {
      const cached = await getCachedProducts(eneezamId);
      if (cached.length > 0) {
        setProducts(cached);
        setLoading(false);
        const metaKey = `productsLastSyncedAt-${eneezamId}`;
        const lastSyncedAt = (await getProductsMeta(metaKey)) || "2000-01-01T00:00:00Z";
        const loadStartTime = new Date().toISOString();
        fetchProductsDelta(storeId, lastSyncedAt)
          .then(async (deltaRows) => {
            if (deltaRows.length > 0) {
              await saveProductsBulk(eneezamId, deltaRows);
              setProducts((prev) => {
                const map = {};
                prev.forEach((p) => { map[p.shopify_product_id] = p; });
                deltaRows.forEach((p) => { map[p.shopify_product_id] = p; });
                return Object.values(map);
              });
            }
            await setProductsMeta(metaKey, loadStartTime);
          })
          .catch((err) => console.log("Products delta sync error:", err.message));
        return;
      }

      setLoading(true);
      const loadStartTime = new Date().toISOString();
      const all = await fetchAllProductsFromSupabase(storeId);
      setProducts(all);
      await saveProductsBulk(eneezamId, all);
      await setProductsMeta(`productsLastSyncedAt-${eneezamId}`, loadStartTime);
    } catch (err) {
      setError(err.message);
    }
    setLoading(false);
  };

  const loadCollections = async () => {
    try {
      const [{ data: collRows }, { data: assocRows }] = await Promise.all([
        supabase.from("store_collections").select("*").eq("store_id", storeId),
        supabase.from("product_collections").select("*").eq("store_id", storeId),
      ]);
      setStoreCollections(collRows || []);
      const map = {};
      (assocRows || []).forEach((r) => {
        if (!map[r.shopify_product_id]) map[r.shopify_product_id] = [];
        map[r.shopify_product_id].push(r.shopify_collection_id);
      });
      setProductCollections(map);
    } catch (err) {
      console.log("Collections load error:", err.message);
    }
  };

  const loadArchivedVariants = async () => {
    try {
      const { data, error } = await supabase.from("product_variant_archive").select("*").eq("store_id", storeId).is("restored_at", null);
      if (error) throw error;
      const map = {};
      (data || []).forEach((row) => {
        if (!map[row.shopify_product_id]) map[row.shopify_product_id] = [];
        map[row.shopify_product_id].push(row);
      });
      setArchivedVariants(map);
    } catch (err) {
      console.log("Archived variants load error:", err.message);
    }
  };

  // Inventory + Costing — merged in from InventoryManagement.jsx / ProductCosting.jsx.
  // Both join to products purely by SKU text (inventory_levels.variant_sku, product_costs.sku) —
  // there's no real foreign key to a Shopify variant_id, so matching happens at render time.
  const loadInventoryAndCosting = async () => {
    try {
      const [
        { data: invRows, error: invErr },
        { data: costRows, error: costErr },
        { data: compRows, error: compErr },
        { data: labelRows, error: labelErr },
        { data: supplierRows, error: supplierErr },
      ] = await Promise.all([
        supabase.from("inventory_levels").select("*").eq("store_id", storeId),
        supabase.from("product_costs").select("*").eq("store_id", storeId),
        supabase.from("product_cost_components").select("*").eq("store_id", storeId),
        supabase.from("cost_component_labels").select("*").eq("store_id", storeId),
        supabase.from("suppliers").select("id, name").eq("store_id", storeId).order("name"),
      ]);
      if (invErr) throw invErr;
      if (costErr) throw costErr;
      if (compErr) throw compErr;
      if (labelErr) throw labelErr;
      if (supplierErr) throw supplierErr;

      setInventoryLevels(invRows || []);

      // product_costs is versioned (multiple rows per SKU, one per effective_from) — pick each
      // SKU's most recent row whose effective_from <= today, same rule as ProductCosting.jsx.
      const todayStr = toDateStr(new Date());
      const sorted = [...(costRows || [])].sort((a, b) => (b.effective_from || "0000-01-01").localeCompare(a.effective_from || "0000-01-01"));
      const rateMap = {};
      sorted.forEach((r) => {
        const ef = r.effective_from || "0000-01-01";
        if (ef > todayStr) return;
        if (rateMap[r.sku]) return;
        rateMap[r.sku] = { id: r.id, cost_price: Number(r.cost_price) || 0, return_value: r.return_value != null ? Number(r.return_value) : null, supplier_id: r.supplier_id || null, effective_from: ef };
      });
      setCostRates(rateMap);

      const compMap = {};
      (compRows || []).forEach((r) => {
        if (!compMap[r.sku]) compMap[r.sku] = {};
        compMap[r.sku][r.component_name] = Number(r.cost_price);
      });
      setCostComponents(compMap);

      const labelMap = { ...DEFAULT_COMPONENT_LABELS };
      (labelRows || []).forEach((r) => { labelMap[r.component_key] = r.label; });
      setCostLabels(labelMap);

      setSuppliers(supplierRows || []);
    } catch (err) {
      console.log("Inventory/costing load error:", err.message);
    }
  };

  // sku -> [{id, quantity, location_name}] — a SKU can have rows at multiple locations
  const inventoryRowsForSku = (sku) => (sku ? inventoryLevels.filter((r) => r.variant_sku === sku) : []);
  const stockTotalForSku = (sku) => inventoryRowsForSku(sku).reduce((sum, r) => sum + (Number(r.quantity) || 0), 0);

  // sku -> total cost: sum of components if any exist, else fall back to the legacy single cost_price
  const costTotalForSku = (sku) => {
    if (!sku) return 0;
    const compMap = costComponents[sku];
    if (compMap && Object.keys(compMap).length > 0) {
      return Object.values(compMap).reduce((sum, v) => sum + (Number(v) || 0), 0);
    }
    return costRates[sku]?.cost_price ?? 0;
  };

  const getCostInputValue = (sku, key) => {
    const dk = draftKey(sku, `cost-${key}`);
    if (Object.prototype.hasOwnProperty.call(drafts, dk)) return drafts[dk];
    const saved = baseComponents(sku)[key];
    return saved != null ? String(saved) : "";
  };

  // the saved components of a SKU; a cost saved as one number counts as the first component
  const baseComponents = (sku) => {
    const saved = costComponents[sku];
    if (saved && Object.keys(saved).length > 0) return saved;
    return costRates[sku]?.cost_price ? { component_1: costRates[sku].cost_price } : {};
  };

  // Saves what changed on a SKU's costing (components, supplier, return value) with ONE product_costs row.
  // Saved one by one, every step started from the values as they were before the save, so changing two
  // things at once lost one of them.
  const saveCosting = async (sku, entry) => {
    if (!sku) return;
    const overrides = {};
    if (entry.supplier_id !== undefined) overrides.supplier_id = entry.supplier_id || null;
    if (entry.return_value !== undefined) {
      const back = String(entry.return_value ?? "").trim();
      overrides.return_value = back === "" ? null : Number(back);
    }
    if (entry.cost) {
      const nextMap = { ...baseComponents(sku) };
      for (const [key, raw] of Object.entries(entry.cost)) {
        const value = Number(String(raw ?? "").trim()) || 0;
        if (value) nextMap[key] = value; else delete nextMap[key];
      }
      const now = new Date().toISOString();
      const gone = Object.keys(costComponents[sku] || {}).filter((k) => !(k in nextMap));
      if (gone.length) {
        const { error } = await supabase.from("product_cost_components").delete().eq("store_id", storeId).eq("sku", sku).in("component_name", gone);
        if (error) throw error;
      }
      const rows = Object.entries(nextMap).map(([component_name, cost_price]) => ({ store_id: storeId, sku, component_name, cost_price, updated_at: now }));
      if (rows.length) {
        const { error } = await supabase.from("product_cost_components").upsert(rows, { onConflict: "store_id,sku,component_name" });
        if (error) throw error;
      }
      overrides.cost_price = Object.values(nextMap).reduce((sum, v) => sum + (Number(v) || 0), 0);
      setCostComponents((prev) => ({ ...prev, [sku]: nextMap }));
    }
    await upsertCostRate(sku, overrides);
  };

  // Shared helper — updates (or creates) today's product_costs row for a SKU, carrying forward
  // whichever fields aren't explicitly overridden.
  const upsertCostRate = async (sku, overrides) => {
    const existing = costRates[sku];
    const todayStr = toDateStr(new Date());
    const payload = {
      cost_price: overrides.cost_price ?? existing?.cost_price ?? 0,
      return_value: overrides.return_value !== undefined ? overrides.return_value : (existing?.return_value ?? null),
      supplier_id: overrides.supplier_id !== undefined ? overrides.supplier_id : (existing?.supplier_id ?? null),
      updated_at: new Date().toISOString(),
    };
    let saved;
    if (existing && existing.effective_from === todayStr) {
      const { data, error } = await supabase.from("product_costs").update(payload).eq("id", existing.id).select().single();
      if (error) throw error;
      saved = data;
    } else {
      const { data, error } = await supabase.from("product_costs")
        .upsert({ store_id: storeId, sku, effective_from: todayStr, ...payload }, { onConflict: "store_id,sku,effective_from" })
        .select().single();
      if (error) throw error;
      saved = data;
    }
    setCostRates((prev) => ({ ...prev, [sku]: { id: saved.id, cost_price: Number(saved.cost_price) || 0, return_value: saved.return_value != null ? Number(saved.return_value) : null, supplier_id: saved.supplier_id || null, effective_from: saved.effective_from } }));
  };

  const addAnotherCostExtra = (sku) => {
    setCostExtraCounts((prev) => ({ ...prev, [sku]: (prev[sku] || 0) + 1 }));
  };

  // Stock — if a SKU has exactly 0 or 1 inventory_levels row, inline-edit writes straight to it
  // (creating one if none exists, product_id = this product's products_cache.id — the products_cache
  // table's OWN primary key, not shopify_product_id, matching InventoryManagement.jsx's convention).
  // If a SKU has rows at 2+ locations, the total isn't directly editable here (ambiguous which
  // location to adjust) — it's shown as a read-only total with a per-location breakdown tooltip.
  const saveStock = async (product, sku, rawValue) => {
    if (!sku) return;
    const trimmed = String(rawValue ?? "").trim();
    const value = trimmed === "" ? 0 : Number(trimmed) || 0;
    setSavingStockSku(sku);
    try {
      const rows = inventoryRowsForSku(sku);
      if (rows.length === 1) {
        const { error } = await supabase.from("inventory_levels").update({ quantity: value, updated_at: new Date().toISOString() }).eq("id", rows[0].id);
        if (error) throw error;
        setInventoryLevels((prev) => prev.map((r) => (r.id === rows[0].id ? { ...r, quantity: value } : r)));
      } else {
        const { data, error } = await supabase.from("inventory_levels").insert({
          store_id: storeId, product_id: product.id, variant_sku: sku, quantity: value, location_name: null,
        }).select().single();
        if (error) throw error;
        setInventoryLevels((prev) => [...prev, data]);
      }
    } finally {
      setSavingStockSku(null);
    }
  };

  const collectionTitlesForProduct = (productId) => {
    const ids = productCollections[productId] || [];
    return ids.map((id) => storeCollections.find((c) => c.shopify_collection_id === id)?.title).filter(Boolean);
  };

  // Reuses a sibling variant's own SKU prefix (up to its first "-") as the base code for a
  // new SKU, so every variant of the same product shares one product-code prefix.
  const productBaseCodeFromSiblings = (variants, excludeVariantId) => {
    const sibling = variants.find((v) => v.id !== excludeVariantId && v.sku);
    return sibling ? String(sibling.sku).split("-")[0] : null;
  };

  const openGenerateMissingSkusModal = () => {
    const batchSet = new Map(storeWideSkuMap);
    const preview = [];
    products.forEach((p) => {
      const variants = p.raw_data?.variants || [];
      variants.forEach((v) => {
        if (v.sku) return;
        const base = productBaseCodeFromSiblings(variants, v.id);
        const sku = generateSku({ productTitle: p.raw_data?.title, variantTitle: v.title, existingProductBaseCode: base, existingStoreSkuSet: batchSet });
        batchSet.set(sku.toLowerCase(), v.id);
        preview.push({
          product: p, variant: v,
          productTitle: p.raw_data?.title || "—",
          variantTitle: v.title && v.title !== "Default Title" ? v.title : t("products.defaultVariant"),
          sku,
        });
      });
    });
    setGenerateSkusPreview(preview);
    setGenerateSkusResult(null);
    setShowGenerateSkusModal(true);
  };

  const applyGenerateMissingSkus = async () => {
    setGenerateSkusApplying(true);
    const failures = [];
    const byProduct = new Map();
    generateSkusPreview.forEach((entry) => {
      const pid = entry.product.shopify_product_id;
      if (!byProduct.has(pid)) byProduct.set(pid, { product: entry.product, entries: [] });
      byProduct.get(pid).entries.push(entry);
    });
    for (const { product, entries } of byProduct.values()) {
      try {
        const updates = { variants: entries.map((e) => ({ id: e.variant.id, sku: e.sku })) };
        const result = await saveProductUpdate(product, updates);
        if (!result.success) throw new Error(t("products.saveFailed"));
      } catch (err) {
        entries.forEach((e) => failures.push({ productTitle: e.productTitle, variantTitle: e.variantTitle, error: err.message }));
      }
    }
    setGenerateSkusApplying(false);
    setGenerateSkusResult({ successCount: generateSkusPreview.length - failures.length, failures });
    if (failures.length === 0) {
      logActivity("bulk_sku_generation", { count: generateSkusPreview.length });
      setShowGenerateSkusModal(false);
    }
  };

  const logActivity = async (actionType, details) => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      await supabase.from("activity_log").insert({
        store_id: storeId, user_id: user.id, user_name: user.email,
        action_type: actionType, order_id: null, details: details || null,
      });
    } catch {
      // best-effort — never block the actual action on an activity-log failure
    }
  };

  const authedFetch = async (path, opts = {}) => {
    const { data: { session } } = await supabase.auth.getSession();
    const res = await fetch(`${cfUrl}${path}`, {
      ...opts,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${session?.access_token}`, ...(opts.headers || {}) },
    });
    return res.json();
  };

  // ---------- Generic per-product Shopify save (used by every inline cell, the
  // status toggle, and the edit modal) — drives the sync-pending/synced badge. ----------
  const saveProductUpdate = async (product, updates) => {
    const productId = product.shopify_product_id;
    if (syncTimeoutsRef.current[productId]) {
      clearTimeout(syncTimeoutsRef.current[productId]);
      delete syncTimeoutsRef.current[productId];
    }
    setSyncStatus((prev) => ({ ...prev, [productId]: "pending" }));
    try {
      const data = await authedFetch("/shopify-product-update", {
        method: "POST",
        body: JSON.stringify({ store_id: storeId, product_id: productId, updates }),
      });
      if (data.error) {
        setError(data.error);
        setSyncStatus((prev) => { const n = { ...prev }; delete n[productId]; return n; });
        return { success: false };
      }
      const row = { store_id: storeId, shopify_product_id: String(data.product.id), raw_data: data.product, synced_at: new Date().toISOString() };
      setProducts((prev) => prev.map((p) => (p.shopify_product_id === row.shopify_product_id ? row : p)));
      await upsertProduct(eneezamId, row);
      setSyncStatus((prev) => ({ ...prev, [productId]: "synced" }));
      syncTimeoutsRef.current[productId] = setTimeout(() => {
        setSyncStatus((prev) => { const n = { ...prev }; delete n[productId]; return n; });
        delete syncTimeoutsRef.current[productId];
      }, 2500);
      return { success: true, product: data.product };
    } catch (err) {
      setError(err.message);
      setSyncStatus((prev) => { const n = { ...prev }; delete n[productId]; return n; });
      return { success: false };
    }
  };

  const setFieldDraft = (productId, fieldKey, val) => setDrafts((prev) => ({ ...prev, [draftKey(productId, fieldKey)]: val }));
  const clearFieldDraft = (productId, fieldKey) => setDrafts((prev) => {
    const dk = draftKey(productId, fieldKey);
    if (!(dk in prev)) return prev;
    const n = { ...prev };
    delete n[dk];
    return n;
  });

  const commitProductField = (product, field, rawValue) => {
    const current = product.raw_data?.[field] || "";
    const productId = product.shopify_product_id;
    setPendingChanges((prev) => {
      const existing = prev[productId] || { fields: {}, variants: {} };
      const fields = { ...existing.fields };
      if (rawValue === current) delete fields[field]; else fields[field] = rawValue;
      const stillHasVariants = Object.keys(existing.variants).length > 0;
      if (Object.keys(fields).length === 0 && !stillHasVariants) {
        const n = { ...prev }; delete n[productId]; return n;
      }
      return { ...prev, [productId]: { ...existing, fields } };
    });
  };

  const commitVariantField = (product, variant, field, rawValue) => {
    const current = variant[field] != null ? String(variant[field]) : "";
    const productId = product.shopify_product_id;
    setPendingChanges((prev) => {
      const existing = prev[productId] || { fields: {}, variants: {} };
      const variants = { ...existing.variants };
      const vExisting = { ...(variants[variant.id] || {}) };
      if (String(rawValue ?? "") === current) delete vExisting[field]; else vExisting[field] = rawValue;
      if (Object.keys(vExisting).length === 0) delete variants[variant.id]; else variants[variant.id] = vExisting;
      const stillHasFields = Object.keys(existing.fields).length > 0;
      if (Object.keys(variants).length === 0 && !stillHasFields) {
        const n = { ...prev }; delete n[productId]; return n;
      }
      return { ...prev, [productId]: { ...existing, variants } };
    });
  };

  // Stages a Supabase-only field (stock / cost component / supplier / return value) into
  // pendingChanges without saving — the unified per-card Save button is what actually
  // persists it (via saveCardChanges below), batched together with any Shopify-bound edits.
  const stageSupabaseField = (product, sku, group, key, rawValue, currentValue) => {
    const productId = product.shopify_product_id;
    const isReverted = String(rawValue ?? "") === String(currentValue ?? "");
    setPendingChanges((prev) => {
      const existing = prev[productId] || { fields: {}, variants: {}, supabase: {} };
      const supabaseEntry = { ...(existing.supabase || {}) };
      const skuEntry = { ...(supabaseEntry[sku] || {}) };
      if (group === "cost") {
        const costMap = { ...(skuEntry.cost || {}) };
        if (isReverted) delete costMap[key]; else costMap[key] = rawValue;
        if (Object.keys(costMap).length > 0) skuEntry.cost = costMap; else delete skuEntry.cost;
      } else if (isReverted) {
        delete skuEntry[group];
      } else {
        skuEntry[group] = rawValue;
      }
      if (Object.keys(skuEntry).length > 0) supabaseEntry[sku] = skuEntry; else delete supabaseEntry[sku];
      const stillHasOther = Object.keys(existing.fields).length > 0 || Object.keys(existing.variants).length > 0;
      if (Object.keys(supabaseEntry).length === 0 && !stillHasOther) {
        const n = { ...prev }; delete n[productId]; return n;
      }
      return { ...prev, [productId]: { ...existing, supabase: supabaseEntry } };
    });
  };

  const isCardDirty = (productId) => {
    const pending = pendingChanges[productId];
    if (!pending) return false;
    return Object.keys(pending.fields || {}).length > 0
      || Object.keys(pending.variants || {}).length > 0
      || Object.values(pending.supabase || {}).some((e) => Object.keys(e).length > 0);
  };

  // Local-only reset — drops the card's pending state (Shopify-bound fields/variants
  // including any staged Generate-SKU result, plus staged stock/cost/supplier/return-value
  // edits) back to last-saved, without calling any save/API endpoint.
  const discardCardChanges = (productId) => {
    setPendingChanges((prev) => { const n = { ...prev }; delete n[productId]; return n; });
    setCardSaveErrors((prev) => { const n = { ...prev }; delete n[productId]; return n; });
  };

  // Catches a dirty variant's new SKU colliding with any other SKU in the store — including
  // another variant on the SAME card that's also being renamed in this save, which the plain
  // store-wide map wouldn't know about yet.
  const checkCardSkuDuplicates = (pending) => {
    const augmented = new Map(storeWideSkuMap);
    Object.entries(pending.variants || {}).forEach(([vId, f]) => {
      if (f.sku != null) augmented.set(String(f.sku).trim().toLowerCase(), vId);
    });
    for (const [vId, f] of Object.entries(pending.variants || {})) {
      if (f.sku == null) continue;
      if (isDuplicateSku(f.sku, augmented, vId)) return { variantId: vId, sku: f.sku };
    }
    return null;
  };

  const saveCardChanges = async (product) => {
    const productId = product.shopify_product_id;
    const pending = pendingChanges[productId];
    if (!pending) return;

    const dup = checkCardSkuDuplicates(pending);
    if (dup) {
      setCardSaveErrors((prev) => ({ ...prev, [productId]: { variantId: dup.variantId, message: t("products.duplicateSkuError") } }));
      return;
    }
    setCardSaveErrors((prev) => { const n = { ...prev }; delete n[productId]; return n; });
    setCardSaving((prev) => ({ ...prev, [productId]: true }));

    try {
      if (Object.keys(pending.fields || {}).length > 0 || Object.keys(pending.variants || {}).length > 0) {
        const updates = { ...pending.fields };
        if (Object.keys(pending.variants || {}).length > 0) {
          updates.variants = Object.entries(pending.variants).map(([variantId, fields]) => ({ id: variantId, ...fields }));
        }
        const result = await saveProductUpdate(product, updates);
        if (!result.success) throw new Error(t("products.saveFailed"));
      }

      for (const [sku, entry] of Object.entries(pending.supabase || {})) {
        if (entry.stock !== undefined) await saveStock(product, sku, entry.stock);
        if (entry.cost || entry.supplier_id !== undefined || entry.return_value !== undefined) await saveCosting(sku, entry);
      }

      setPendingChanges((prev) => { const n = { ...prev }; delete n[productId]; return n; });
    } catch (err) {
      setCardSaveErrors((prev) => ({ ...prev, [productId]: { message: err.message || t("products.saveFailed") } }));
    }
    setCardSaving((prev) => { const n = { ...prev }; delete n[productId]; return n; });
  };

  // Flips ONLY between Shopify's "active"/"draft" status via the existing generic
  // product-update endpoint — must never touch "archived" or call the separate
  // archive/restore variant endpoints (archiveVariant/restoreVariant), which are a
  // distinct, deliberate action triggered only from the footer trash/undo icons.
  const toggleStatus = (product) => {
    const current = product.raw_data?.status || "active";
    const next = current === "active" ? "draft" : "active";
    saveProductUpdate(product, { status: next });
  };

  const archiveVariant = async (product, variant) => {
    const productId = product.shopify_product_id;
    setSyncStatus((prev) => ({ ...prev, [productId]: "pending" }));
    try {
      const data = await authedFetch("/shopify-variant-archive", {
        method: "POST",
        body: JSON.stringify({ store_id: storeId, product_id: productId, variant }),
      });
      if (data.error) {
        setError(data.error);
        setSyncStatus((prev) => { const n = { ...prev }; delete n[productId]; return n; });
        return;
      }
      const all = await fetchAllProductsFromSupabase(storeId);
      setProducts(all);
      await saveProductsBulk(eneezamId, all);
      await loadArchivedVariants();
    } catch (err) {
      setError(err.message);
    }
    setSyncStatus((prev) => { const n = { ...prev }; delete n[productId]; return n; });
  };

  const restoreVariant = async (product, archiveRow) => {
    const productId = product.shopify_product_id;
    setSyncStatus((prev) => ({ ...prev, [productId]: "pending" }));
    try {
      const data = await authedFetch("/shopify-variant-restore", {
        method: "POST",
        body: JSON.stringify({ store_id: storeId, product_id: productId, archive_id: archiveRow.id }),
      });
      if (data.error) {
        setError(data.error);
        setSyncStatus((prev) => { const n = { ...prev }; delete n[productId]; return n; });
        return;
      }
      const all = await fetchAllProductsFromSupabase(storeId);
      setProducts(all);
      await saveProductsBulk(eneezamId, all);
      await loadArchivedVariants();
    } catch (err) {
      setError(err.message);
    }
    setSyncStatus((prev) => { const n = { ...prev }; delete n[productId]; return n; });
  };

  const resetNewProductForm = () => setNewProductForm({ title: "", vendor: "", product_type: "", tags: "", optionNames: ["", "", ""], rows: [emptyNewProductRow()] });

  const updateNewProductRow = (idx, patch) => setNewProductForm((f) => ({ ...f, rows: f.rows.map((r, i) => (i === idx ? { ...r, ...patch } : r)) }));
  const addNewProductRow = () => setNewProductForm((f) => (f.rows.length >= 100 ? f : { ...f, rows: [...f.rows, emptyNewProductRow()] }));
  const removeNewProductRow = (idx) => setNewProductForm((f) => (f.rows.length <= 1 ? f : { ...f, rows: f.rows.filter((_, i) => i !== idx) }));

  const generateSkuForNewProductRow = (idx) => {
    const row = newProductForm.rows[idx];
    const variantTitle = [row.option1, row.option2, row.option3].filter(Boolean).join(" / ");
    const batchSet = new Map(storeWideSkuMap);
    newProductForm.rows.forEach((r, i) => { if (i !== idx && r.sku.trim()) batchSet.set(r.sku.trim().toLowerCase(), `row-${i}`); });
    const existingBase = newProductForm.rows.find((r, i) => i !== idx && r.sku.trim())?.sku.split("-")[0] || null;
    const sku = generateSku({ productTitle: newProductForm.title, variantTitle, existingProductBaseCode: existingBase, existingStoreSkuSet: batchSet });
    updateNewProductRow(idx, { sku });
  };

  const createNewProduct = async (e) => {
    e.preventDefault();
    setCreateError("");
    if (!newProductForm.title.trim()) { setCreateError(t("products.titleRequired")); return; }

    const rows = newProductForm.rows;
    const optionNames = newProductForm.optionNames.map((n) => n.trim()).filter(Boolean);
    if (rows.length > 1 && optionNames.length === 0) { setCreateError(t("products.option1NameRequired")); return; }

    const seenSkus = new Map();
    for (const row of rows) {
      const sku = row.sku.trim();
      if (!sku) continue;
      const lower = sku.toLowerCase();
      if (seenSkus.has(lower) || isDuplicateSku(sku, storeWideSkuMap)) {
        setCreateError(t("products.duplicateSkuError"));
        return;
      }
      seenSkus.set(lower, true);
    }

    setCreating(true);
    try {
      const useOptions = rows.length > 1 && optionNames.length > 0;
      const productPayload = {
        title: newProductForm.title.trim(),
        vendor: newProductForm.vendor.trim() || undefined,
        product_type: newProductForm.product_type.trim() || undefined,
        tags: newProductForm.tags.trim() || undefined,
      };
      if (useOptions) {
        productPayload.options = optionNames.map((name) => ({ name }));
        productPayload.variants = rows.map((row) => {
          const v = { price: row.price || "0", compare_at_price: row.compare_at_price || undefined, sku: row.sku.trim() || undefined };
          if (newProductForm.optionNames[0].trim()) v.option1 = row.option1 || undefined;
          if (newProductForm.optionNames[1].trim()) v.option2 = row.option2 || undefined;
          if (newProductForm.optionNames[2].trim()) v.option3 = row.option3 || undefined;
          return v;
        });
      } else {
        const row = rows[0];
        productPayload.variants = [{ price: row.price || "0", compare_at_price: row.compare_at_price || undefined, sku: row.sku.trim() || undefined }];
      }

      const data = await authedFetch("/shopify-product-create", { method: "POST", body: JSON.stringify({ store_id: storeId, product: productPayload }) });
      if (data.error) { setCreateError(data.error); setCreating(false); return; }
      const row = { store_id: storeId, shopify_product_id: String(data.product.id), raw_data: data.product, synced_at: new Date().toISOString() };
      setProducts((prev) => [row, ...prev]);
      await upsertProduct(eneezamId, row);

      // Follow-up Supabase-only records (stock/cost/supplier/return value) per row with a SKU,
      // matched to the Shopify-returned variants in the same order they were submitted — reuses
      // the exact same save functions Part D's unified card uses.
      const { data: cacheRow } = await supabase.from("products_cache").select("id").eq("store_id", storeId).eq("shopify_product_id", row.shopify_product_id).single();
      const productForFollowUp = { ...row, id: cacheRow?.id };
      const returnedVariants = data.product.variants || [];
      const followUpFailures = [];
      for (let i = 0; i < rows.length; i++) {
        const formRow = rows[i];
        const sku = formRow.sku.trim();
        if (!sku || !returnedVariants[i]) continue;
        try {
          if (formRow.stock.trim() !== "") await saveStock(productForFollowUp, sku, formRow.stock);
          const cost = Object.fromEntries(Object.entries(formRow.cost || {}).filter(([, val]) => String(val ?? "").trim() !== ""));
          const entry = { ...(Object.keys(cost).length ? { cost } : {}), ...(formRow.supplierId ? { supplier_id: formRow.supplierId } : {}), ...(formRow.returnValue.trim() !== "" ? { return_value: formRow.returnValue } : {}) };
          if (Object.keys(entry).length) await saveCosting(sku, entry);
        } catch (err) {
          followUpFailures.push({ sku, error: err.message });
        }
      }
      if (followUpFailures.length > 0) {
        setError(`${t("products.newProductFollowUpError")}: ${followUpFailures.map((f) => `${f.sku} (${f.error})`).join(", ")}`);
      }
      logActivity("product_create", { shopify_product_id: row.shopify_product_id, variant_count: rows.length });

      setShowNewProductModal(false);
      resetNewProductForm();
    } catch (err) {
      setCreateError(err.message);
    }
    setCreating(false);
  };

  const openEditProduct = (row) => {
    const v = firstVariant(row);
    setEditingProduct(row);
    setEditForm({
      title: row.raw_data?.title || "",
      vendor: row.raw_data?.vendor || "",
      product_type: row.raw_data?.product_type || "",
      tags: row.raw_data?.tags || "",
      status: row.raw_data?.status || "active",
      price: v.price || "",
      compare_at_price: v.compare_at_price || "",
      sku: v.sku || "",
      body_html: row.raw_data?.body_html || "",
      images: (row.raw_data?.images || []).map((img) => ({ id: img.id, src: img.src })),
    });
    setNewImageUrl("");
    setEditError("");
  };

  const addEditImage = () => {
    const url = newImageUrl.trim();
    if (!url) return;
    setEditForm((f) => ({ ...f, images: [...f.images, { src: url }] }));
    setNewImageUrl("");
  };

  const removeEditImage = (idx) => setEditForm((f) => ({ ...f, images: f.images.filter((_, i) => i !== idx) }));

  const saveEditProduct = async (e) => {
    e.preventDefault();
    setEditError("");
    setSavingEdit(true);
    try {
      const v = firstVariant(editingProduct);
      const updates = {
        title: editForm.title.trim(),
        vendor: editForm.vendor.trim(),
        product_type: editForm.product_type.trim(),
        tags: editForm.tags.trim(),
        status: editForm.status,
        body_html: editForm.body_html,
        images: editForm.images.map((img) => (img.id ? { id: img.id } : { src: img.src })),
        variants: [{ id: v.id, price: editForm.price, compare_at_price: editForm.compare_at_price, sku: editForm.sku }],
      };
      const data = await authedFetch("/shopify-product-update", {
        method: "POST",
        body: JSON.stringify({ store_id: storeId, product_id: editingProduct.shopify_product_id, updates }),
      });
      if (data.error) { setEditError(data.error); setSavingEdit(false); return; }
      const row = { store_id: storeId, shopify_product_id: String(data.product.id), raw_data: data.product, synced_at: new Date().toISOString() };
      setProducts((prev) => prev.map((p) => (p.shopify_product_id === row.shopify_product_id ? row : p)));
      await upsertProduct(eneezamId, row);
      setEditingProduct(null);
    } catch (err) {
      setEditError(err.message);
    }
    setSavingEdit(false);
  };

  const toggleSelect = (id) => {
    setSelectedIds((prev) => {
      const n = new Set(prev);
      n.has(id) ? n.delete(id) : n.add(id);
      return n;
    });
  };

  const createBulkCollection = async () => {
    const title = newBulkCollectionTitle.trim();
    if (!title) return;
    setBulkCollectionCreating(true);
    try {
      const data = await authedFetch("/shopify-collection-create", { method: "POST", body: JSON.stringify({ store_id: storeId, title }) });
      if (data.error) {
        setError(data.error);
      } else {
        const newRow = { shopify_collection_id: String(data.collection.id), title: data.collection.title, handle: data.collection.handle, collection_type: "custom" };
        setStoreCollections((prev) => [...prev, newRow]);
        setBulkValue(newRow.shopify_collection_id);
        setNewBulkCollectionTitle("");
      }
    } catch (err) {
      setError(err.message);
    }
    setBulkCollectionCreating(false);
  };

  const applyBulkEdit = async () => {
    setBulkApplying(true);
    setBulkProgress(0);
    const targets = products.filter((p) => selectedIds.has(p.shopify_product_id));
    const results = [];
    for (const p of targets) {
      try {
        if (bulkField === "collection") {
          const data = await authedFetch("/shopify-product-collections-update", {
            method: "POST",
            body: JSON.stringify({ store_id: storeId, product_id: p.shopify_product_id, add_collection_ids: [bulkValue], remove_collection_ids: [] }),
          });
          if (data.error) {
            results.push({ id: p.shopify_product_id, name: p.raw_data?.title, success: false, error: data.error });
          } else {
            setProductCollections((prev) => {
              const n = { ...prev };
              const list = n[p.shopify_product_id] || [];
              n[p.shopify_product_id] = list.includes(bulkValue) ? list : [...list, bulkValue];
              return n;
            });
            results.push({ id: p.shopify_product_id, name: p.raw_data?.title, success: true });
          }
        } else {
          const updates = { [bulkField]: bulkValue };
          const data = await authedFetch("/shopify-product-update", {
            method: "POST",
            body: JSON.stringify({ store_id: storeId, product_id: p.shopify_product_id, updates }),
          });
          if (data.error) {
            results.push({ id: p.shopify_product_id, name: p.raw_data?.title, success: false, error: data.error });
          } else {
            const row = { store_id: storeId, shopify_product_id: String(data.product.id), raw_data: data.product, synced_at: new Date().toISOString() };
            setProducts((prev) => prev.map((x) => (x.shopify_product_id === row.shopify_product_id ? row : x)));
            await upsertProduct(eneezamId, row);
            results.push({ id: p.shopify_product_id, name: p.raw_data?.title, success: true });
          }
        }
      } catch (err) {
        results.push({ id: p.shopify_product_id, name: p.raw_data?.title, success: false, error: err.message });
      }
      setBulkProgress((c) => c + 1);
    }
    setBulkApplying(false);
    setShowBulkEditModal(false);
    setBulkResults(results);
    setSelectedIds(new Set());
    setBulkValue("");
    setNewBulkCollectionTitle("");
  };

  // Store-wide SKU -> variant_id map, rebuilt whenever products changes (including right
  // after a successful save), used for collision checks in Part D's save gate and Part E's
  // SKU generator.
  const storeWideSkuMap = useMemo(() => {
    const m = new Map();
    products.forEach((p) => {
      (p.raw_data?.variants || []).forEach((v) => {
        if (v.sku) m.set(String(v.sku).trim().toLowerCase(), v.id);
      });
    });
    return m;
  }, [products]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      const title = (p.raw_data?.title || "").toLowerCase();
      const vendor = (p.raw_data?.vendor || "").toLowerCase();
      const sku = (p.raw_data?.variants || []).map((v) => (v.sku || "").toLowerCase()).join(" ");
      const matchSearch = !q || title.includes(q) || vendor.includes(q) || sku.includes(q);
      const matchStatus = statusFilter === "All" || p.raw_data?.status === statusFilter;
      return matchSearch && matchStatus;
    });
  }, [products, search, statusFilter]);

  const totalPages = Math.ceil(filtered.length / perPage) || 1;
  const pagedProducts = filtered.slice((page - 1) * perPage, page * perPage);

  const inputStyle = {
    width: "100%", padding: "9px 12px", borderRadius: 9, border: "1px solid var(--ne-border)",
    background: "var(--ne-bg)", color: "var(--ne-text)", fontSize: 13, boxSizing: "border-box", marginBottom: 10,
  };
  // Single shared card padding — previously `cardStyle` declared "18px 20px" but the real product
  // cards hardcoded a different "14px 16px", so the two never actually agreed. One value now, used
  // by both the empty-state card and the real product cards.
  const CARD_PADDING = "16px 18px";
  const cardStyle = { background: "var(--ne-surface-2)", border: "1px solid var(--ne-border)", borderRadius: 14, padding: CARD_PADDING };
  const cellInputStyle = {
    width: 90, padding: "5px 7px", borderRadius: 7, border: "1px solid var(--ne-border)",
    background: "var(--ne-bg)", color: "var(--ne-text)", fontSize: 11.5, boxSizing: "border-box",
  };
  const numCellInputStyle = { ...cellInputStyle, width: 68 };
  const SUPPLIER_CELL_WIDTH = 110;
  const COST_CELL_WIDTH = 80;
  // One shared column template for EVERY variant row on the page, SKU-present or not —
  // defined once here so the SKU/Price/Compare-At columns sit at identical x-positions
  // across every card regardless of which layout a given row renders.
  const VARIANT_GRID_COLUMNS = `${cellInputStyle.width}px ${numCellInputStyle.width}px ${numCellInputStyle.width}px ${numCellInputStyle.width}px ${COST_CELL_WIDTH}px ${SUPPLIER_CELL_WIDTH}px ${numCellInputStyle.width}px`;
  // The variant-title/option label is itself a fixed-width FIRST column of that same
  // template (not a separate flex item before it), so a long title never shifts the
  // SKU/Price/etc. columns that follow it — it wraps onto extra lines instead.
  const VARIANT_LABEL_WIDTH = 170;
  const VARIANT_ROW_GRID_COLUMNS = `${VARIANT_LABEL_WIDTH}px ${VARIANT_GRID_COLUMNS}`;
  const badgeStyle = { display: "inline-flex", alignItems: "center", gap: 4, padding: "2px 8px", borderRadius: 10, fontSize: 9.5, fontWeight: 700, whiteSpace: "nowrap" };
  const fieldLabelStyle = { fontSize: 9.5, color: "var(--ne-muted-2)", textTransform: "uppercase", letterSpacing: "0.03em", fontWeight: 700, display: "block", marginBottom: 2 };
  const iconBtnStyle = (color) => ({ background: "transparent", border: "none", color, cursor: "pointer", padding: 4, display: "inline-flex", alignItems: "center", justifyContent: "center", borderRadius: 6 });

  if (!ordersStore?.shopify_url) {
    return (
      <div style={{ padding: isMobile ? "1rem" : "1.5rem", color: "var(--ne-text)" }}>
        <h1 style={{ margin: 0, fontSize: 18, fontWeight: 700, display: "flex", alignItems: "center", gap: 8 }}><Icon name="products" size={17} /> {t("products.title")}</h1>
        <div style={{ ...cardStyle, marginTop: "1.5rem", textAlign: "center", color: "var(--ne-muted)" }}>
          {t("products.connectStoreFirst")}
        </div>
      </div>
    );
  }

  return (
    <div style={{ padding: isMobile ? "1rem" : "1.5rem", color: "var(--ne-text)" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.75rem", flexWrap: "wrap", gap: 8 }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 18, fontWeight: 700, display: "flex", alignItems: "center", gap: 8 }}><Icon name="products" size={17} /> {t("products.title")}</h1>
          <p style={{ margin: "2px 0 0", fontSize: 11.5, color: "var(--ne-muted)" }}>{ordersStore?.store_name} — {filtered.length}</p>
        </div>
        <div className="ne-even2" style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
          <button onClick={openGenerateMissingSkusModal}
            style={{ padding: "7px 14px", borderRadius: 8, border: "1px solid var(--ne-border)", background: "transparent", color: "var(--ne-text)", fontSize: 11.5, fontWeight: 700, cursor: "pointer" }}>
            {t("products.generateMissingSkus")}
          </button>
          <button onClick={() => { resetNewProductForm(); setCreateError(""); setShowNewProductModal(true); }}
            style={{ padding: "7px 14px", borderRadius: 8, border: "none", background: "var(--ne-grad)", color: "#fff", fontSize: 11.5, fontWeight: 700, cursor: "pointer" }}>
            {t("products.newProduct")}
          </button>
        </div>
      </div>

      {error && (
        <div style={{ marginBottom: 10, padding: "8px 12px", borderRadius: 9, fontSize: 12, background: "var(--ne-danger-soft)", color: "var(--ne-danger)", display: "flex", alignItems: "center", gap: 6 }}>
          <Icon name="error" size={12} /> {error}
        </div>
      )}

      <div className="ne-even2" style={{ display: "flex", gap: 6, marginBottom: "0.75rem", flexWrap: "wrap", alignItems: "center" }}>
        <div className="all" style={{ position: "relative", flex: 1, minWidth: 180 }}>
          <Icon name="search" size={12} style={{ position: "absolute", left: 9, top: "50%", transform: "translateY(-50%)", color: "var(--ne-muted-2)" }} />
          <input className="ne-filter ne-filter-input" type="text" placeholder={t("products.searchPlaceholder")} value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            style={{ width: "100%", boxSizing: "border-box", padding: "7px 10px 7px 27px", borderRadius: 9, border: "1px solid var(--ne-border)", background: "var(--ne-surface-2)", color: "var(--ne-text)", fontSize: 11.5 }} />
        </div>
        <select className="ne-filter" value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
          style={{ padding: "7px 10px", borderRadius: 9, border: "1px solid var(--ne-border)", background: "var(--ne-surface-2)", color: "var(--ne-text)", fontSize: 11.5 }}>
          <option value="All">{t("products.allStatus")}</option>
          <option value="active">{t("products.status.active")}</option>
          <option value="draft">{t("products.status.draft")}</option>
          <option value="archived">{t("products.status.archived")}</option>
        </select>
        <select className="ne-filter" value={perPage} onChange={(e) => { setPerPage(Number(e.target.value)); setPage(1); }}
          style={{ padding: "7px 10px", borderRadius: 9, border: "1px solid var(--ne-border)", background: "var(--ne-surface-2)", color: "var(--ne-text)", fontSize: 11.5 }}>
          {PER_PAGE_OPTIONS.map((n) => <option key={n} value={n}>{n} / page</option>)}
        </select>
        {selectedIds.size > 0 && (
          <div className="all" style={{ display: "flex", gap: 6, alignItems: "center" }}>
            <span style={{ fontSize: 11.5, color: "var(--ne-muted)", fontWeight: 600 }}>{selectedIds.size} {t("products.selectedSuffix")}</span>
            <button onClick={() => setShowBulkEditModal(true)}
              style={{ padding: "7px 14px", borderRadius: 8, border: "none", background: "var(--ne-grad)", color: "#fff", fontSize: 11.5, fontWeight: 700, cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 6 }}>
              <Icon name="edit" size={12} /> {t("products.bulkEdit")}
            </button>
          </div>
        )}
      </div>

      {loading ? (
        <ProductsSkeleton />
      ) : filtered.length === 0 ? (
        <div style={{ ...cardStyle, textAlign: "center", color: "var(--ne-muted-2)", fontSize: 12 }}>
          {products.length === 0 ? t("products.noProducts") : t("products.noProductsFiltered")}
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {pagedProducts.map((p) => {
            const status = p.raw_data?.status || "active";
            const image = p.raw_data?.image?.src || p.raw_data?.images?.[0]?.src;
            const shopifyAdminUrl = `https://${ordersStore?.shopify_url}/admin/products/${p.shopify_product_id}`;
            const shopifyStorefrontUrl = p.raw_data?.handle ? `https://${ordersStore?.shopify_url}/products/${p.raw_data.handle}` : null;
            const productId = p.shopify_product_id;
            const variants = p.raw_data?.variants || [];
            const collectionTitles = collectionTitlesForProduct(productId);
            const status2 = syncStatus[productId];
            const archived = archivedVariants[productId] || [];

            const dirty = isCardDirty(productId);
            const saving = !!cardSaving[productId];
            const saveError = cardSaveErrors[productId];

            const statusZone = (
              <div style={{ display: "flex", flexDirection: isMobile ? "row" : "column", alignItems: isMobile ? "center" : "flex-end", gap: 6, flexShrink: 0 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  {dirty && (
                    <button onClick={() => saveCardChanges(p)} disabled={saving}
                      style={{ display: "inline-flex", alignItems: "center", gap: 4, background: "var(--ne-accent)", color: "#fff", border: "none", borderRadius: 7, padding: "4px 10px", fontSize: 11, fontWeight: 700, cursor: saving ? "default" : "pointer", opacity: saving ? 0.7 : 1 }}>
                      <Icon name={saving ? "refresh" : "check"} size={11} />
                      {saving ? t("products.saving") : t("products.save")}
                    </button>
                  )}
                  {dirty && (
                    <button onClick={() => discardCardChanges(productId)} disabled={saving} title={t("products.discardChanges")}
                      style={{ display: "inline-flex", alignItems: "center", gap: 4, background: "transparent", color: "var(--ne-muted)", border: "1px solid var(--ne-border)", borderRadius: 7, padding: "4px 10px", fontSize: 11, fontWeight: 700, cursor: saving ? "default" : "pointer", opacity: saving ? 0.7 : 1 }}>
                      <Icon name="close" size={11} />
                      {t("products.discardChanges")}
                    </button>
                  )}
                  <button onClick={() => toggleStatus(p)} disabled={status2 === "pending"} title={t(`products.status.${status}`) || status}
                    style={{ width: 34, height: 18, borderRadius: 10, border: "none", cursor: status2 === "pending" ? "default" : "pointer", position: "relative", background: status === "active" ? "var(--ne-success)" : "var(--ne-border)", flexShrink: 0 }}>
                    <span style={{ position: "absolute", top: 2, left: status === "active" ? 17 : 2, width: 14, height: 14, borderRadius: "50%", background: "#fff", transition: "left .15s" }} />
                  </button>
                </div>
                {status2 === "pending" && (
                  <span style={{ ...badgeStyle, background: "var(--ne-warning-soft)", color: "var(--ne-warning)" }}>
                    <Icon name="refresh" size={9} /> {t("products.syncPending")}
                  </span>
                )}
                {status2 === "synced" && (
                  <span style={{ ...badgeStyle, background: "var(--ne-success-soft)", color: "var(--ne-success)" }}>
                    <Icon name="check" size={9} /> {t("products.synced")}
                  </span>
                )}
                {saveError && (
                  <span style={{ fontSize: 10, color: "var(--ne-danger)", maxWidth: 160, textAlign: isMobile ? "left" : "right" }}>{saveError.message}</span>
                )}
              </div>
            );

            return (
              <div key={productId} style={{ background: "var(--ne-surface-2)", border: "1px solid var(--ne-border)", borderRadius: 14, padding: CARD_PADDING }}>
                {/* ===== ZONE 1 — Header: identity + status ===== */}
                <div style={{ display: "flex", alignItems: "flex-start", gap: 10 }}>
                  <input type="checkbox" checked={selectedIds.has(productId)} onChange={() => toggleSelect(productId)} style={{ cursor: "pointer", marginTop: 4, flexShrink: 0 }} />
                  {image ? (
                    <img src={thumbUrl(image, 44)} alt="" loading="lazy" style={{ width: 44, height: 44, borderRadius: 8, objectFit: "cover", flexShrink: 0 }} />
                  ) : (
                    <div style={{ width: 44, height: 44, borderRadius: 8, background: "var(--ne-surface)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                      <Icon name="package" size={16} style={{ color: "var(--ne-muted-2)" }} />
                    </div>
                  )}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    {editingTitleId === productId ? (
                      <div>
                        <span style={fieldLabelStyle}>{t("products.titleLabel")}</span>
                        <EditableCell drafts={drafts} setFieldDraft={setFieldDraft} clearFieldDraft={clearFieldDraft} productId={productId} fieldKey="title" initialValue={pendingChanges[productId]?.fields?.title ?? p.raw_data?.title}
                          placeholder={t("products.titlePlaceholder")}
                          onCommit={(val) => { commitProductField(p, "title", val); setEditingTitleId(null); }}
                          style={{ ...cellInputStyle, width: "100%", fontSize: 13 }} />
                      </div>
                    ) : (
                      <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
                        {shopifyStorefrontUrl ? (
                          <a href={shopifyStorefrontUrl} target="_blank" rel="noreferrer" title={t("products.viewOnStorefront")}
                            style={{ color: "var(--ne-text)", textDecoration: "none", fontWeight: 700, fontSize: 13.5 }}>
                            {p.raw_data?.title || "—"}
                          </a>
                        ) : (
                          <span style={{ fontWeight: 700, fontSize: 13.5, color: "var(--ne-text)" }}>{p.raw_data?.title || "—"}</span>
                        )}
                        <Icon name="edit" size={10} style={{ cursor: "pointer", flexShrink: 0, color: "var(--ne-muted-2)" }}
                          onClick={() => setEditingTitleId(productId)} />
                      </div>
                    )}
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 6, alignItems: "flex-end" }}>
                      <div style={{ width: isMobile ? "calc(50% - 4px)" : "auto" }}>
                        <span style={fieldLabelStyle}>{t("products.vendorLabel")}</span>
                        <EditableCell drafts={drafts} setFieldDraft={setFieldDraft} clearFieldDraft={clearFieldDraft} productId={productId} fieldKey="vendor" initialValue={pendingChanges[productId]?.fields?.vendor ?? p.raw_data?.vendor}
                          placeholder={t("products.vendorPlaceholder")}
                          onCommit={(val) => commitProductField(p, "vendor", val)} style={{ ...cellInputStyle, width: isMobile ? "100%" : 90 }} />
                      </div>
                      <div style={{ width: isMobile ? "calc(50% - 4px)" : "auto" }}>
                        <span style={fieldLabelStyle}>{t("products.typeLabel")}</span>
                        <EditableCell drafts={drafts} setFieldDraft={setFieldDraft} clearFieldDraft={clearFieldDraft} productId={productId} fieldKey="product_type" initialValue={pendingChanges[productId]?.fields?.product_type ?? p.raw_data?.product_type}
                          placeholder={t("products.typePlaceholder")}
                          onCommit={(val) => commitProductField(p, "product_type", val)} style={{ ...cellInputStyle, width: isMobile ? "100%" : 90 }} />
                      </div>
                      {isMobile && statusZone}
                    </div>
                    {collectionTitles.length > 0 && (
                      <div style={{ fontSize: 10, color: "var(--ne-muted-2)", marginTop: 4 }}>{collectionTitles.join(", ")}</div>
                    )}
                  </div>
                  {!isMobile && statusZone}
                </div>

                {/* ===== ZONE 2 — Variants: SKU/price + inventory + costing, per variant ===== */}
                <div style={{ marginTop: 10, paddingTop: 10, borderTop: "1px solid var(--ne-border)", display: "flex", flexDirection: "column", gap: 8 }}>
                  {variants.map((variant) => {
                    const sku = variant.sku || "";
                    const variantTitle = variant.title && variant.title !== "Default Title" ? variant.title : null;
                    const invRows = inventoryRowsForSku(sku);
                    const stockTotal = stockTotalForSku(sku);
                    const stockTooltip = invRows.length > 1 ? invRows.map((r) => `${r.location_name || t("products.noLocationLabel")}: ${r.quantity ?? 0}`).join(", ") : undefined;
                    const costTotal = costTotalForSku(sku);
                    const rate = costRates[sku];
                    const hasCost = !!rate || Object.keys(costComponents[sku] || {}).length > 0;
                    const isExpanded = expandedCostSku === sku;

                    return (
                      <div key={variant.id} style={{ background: "var(--ne-surface)", border: "1px solid var(--ne-border)", borderRadius: 10, padding: "8px 10px" }}>
                        <div style={{ display: "flex", flexDirection: isMobile ? "column" : "row", gap: 8, alignItems: isMobile ? "stretch" : "flex-start" }}>
                          <div style={isMobile
                            ? { display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)", gap: 8, width: "100%", alignItems: "end" }
                            : { display: "grid", gridTemplateColumns: VARIANT_ROW_GRID_COLUMNS, gap: 8, alignItems: "end", flex: 1 }}>
                            {!isMobile && (
                              <div style={{ fontSize: 10.5, color: "var(--ne-muted-2)", fontWeight: 600, whiteSpace: "normal", overflowWrap: "break-word", alignSelf: "center" }}>
                                {variantTitle || ""}
                              </div>
                            )}
                            {isMobile && variantTitle && (
                              <div style={{ fontSize: 10.5, color: "var(--ne-muted-2)", fontWeight: 600, gridColumn: "1 / -1" }}>{variantTitle}</div>
                            )}
                            <div style={isMobile ? { gridColumn: "1 / -1" } : undefined}>
                              <span style={fieldLabelStyle}>{t("products.skuLabel")}</span>
                              <EditableCell drafts={drafts} setFieldDraft={setFieldDraft} clearFieldDraft={clearFieldDraft} productId={productId} fieldKey={`sku-${variant.id}`} initialValue={pendingChanges[productId]?.variants?.[variant.id]?.sku ?? variant.sku}
                                placeholder={t("products.skuEnterPlaceholder")}
                                onCommit={(val) => commitVariantField(p, variant, "sku", val)} style={{ ...cellInputStyle, width: isMobile ? "100%" : cellInputStyle.width, fontFamily: "monospace" }} />
                            </div>
                            <div>
                              <span style={fieldLabelStyle}>{t("products.priceLabel")}</span>
                              <EditableCell drafts={drafts} setFieldDraft={setFieldDraft} clearFieldDraft={clearFieldDraft} productId={productId} fieldKey={`price-${variant.id}`} type="number" initialValue={pendingChanges[productId]?.variants?.[variant.id]?.price ?? variant.price}
                                placeholder="0.00"
                                onCommit={(val) => commitVariantField(p, variant, "price", val)} style={{ ...numCellInputStyle, width: isMobile ? "100%" : numCellInputStyle.width }} />
                            </div>
                            <div>
                              <span style={fieldLabelStyle}>{t("products.compareAtLabel")}</span>
                              <EditableCell drafts={drafts} setFieldDraft={setFieldDraft} clearFieldDraft={clearFieldDraft} productId={productId} fieldKey={`cap-${variant.id}`} type="number" initialValue={pendingChanges[productId]?.variants?.[variant.id]?.compare_at_price ?? variant.compare_at_price}
                                placeholder="0.00"
                                onCommit={(val) => commitVariantField(p, variant, "compare_at_price", val)} style={{ ...numCellInputStyle, width: isMobile ? "100%" : numCellInputStyle.width }} />
                            </div>

                            {sku ? (
                              <>
                                <div>
                                  <span style={fieldLabelStyle}>{t("products.stockLabel")}</span>
                                  {invRows.length > 1 ? (
                                    <span title={stockTooltip} style={{ ...numCellInputStyle, width: isMobile ? "100%" : numCellInputStyle.width, display: "inline-block", textAlign: "center", cursor: "help" }}>{stockTotal}</span>
                                  ) : (
                                    <EditableCell drafts={drafts} setFieldDraft={setFieldDraft} clearFieldDraft={clearFieldDraft} productId={`stock-${sku}`} fieldKey="qty" type="number" initialValue={pendingChanges[productId]?.supabase?.[sku]?.stock ?? stockTotal}
                                      placeholder="0" disabled={savingStockSku === sku}
                                      onCommit={(val) => stageSupabaseField(p, sku, "stock", null, val, stockTotal)} style={{ ...numCellInputStyle, width: isMobile ? "100%" : numCellInputStyle.width }} />
                                  )}
                                </div>
                                <div>
                                  <span style={fieldLabelStyle}>{t("products.costLabel")}</span>
                                  <div onClick={() => setExpandedCostSku(isExpanded ? null : sku)} title={t("products.costExpandTooltip")}
                                    style={{ ...numCellInputStyle, width: isMobile ? "100%" : COST_CELL_WIDTH, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 4 }}>
                                    {hasCost ? <span>Rs. {costTotal.toLocaleString()}</span> : <span style={{ color: "var(--ne-danger)", fontWeight: 700 }}>{t("products.addCost")}</span>}
                                    <Icon name={isExpanded ? "chevronDown" : "chevronRight"} size={9} />
                                  </div>
                                </div>
                                <div>
                                  <span style={fieldLabelStyle}>{t("products.supplierLabel")}</span>
                                  <select value={pendingChanges[productId]?.supabase?.[sku]?.supplier_id ?? (rate?.supplier_id || "")}
                                    onChange={(e) => stageSupabaseField(p, sku, "supplier_id", null, e.target.value, rate?.supplier_id || "")}
                                    style={{ ...cellInputStyle, width: isMobile ? "100%" : SUPPLIER_CELL_WIDTH }}>
                                    <option value="">{t("products.noSupplierOption")}</option>
                                    {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                                  </select>
                                </div>
                                <div>
                                  <span style={fieldLabelStyle}>{t("products.returnValueLabel")}</span>
                                  <EditableCell drafts={drafts} setFieldDraft={setFieldDraft} clearFieldDraft={clearFieldDraft} productId={`return-${sku}`} fieldKey="rv" type="number" initialValue={pendingChanges[productId]?.supabase?.[sku]?.return_value ?? rate?.return_value}
                                    placeholder="0.00"
                                    onCommit={(val) => stageSupabaseField(p, sku, "return_value", null, val, rate?.return_value != null ? String(rate.return_value) : "")} style={{ ...numCellInputStyle, width: isMobile ? "100%" : numCellInputStyle.width }} />
                                </div>
                              </>
                            ) : (
                              <div style={{ gridColumn: isMobile ? "1 / -1" : "5 / span 4", width: isMobile ? "100%" : undefined, display: "flex", alignItems: "center", gap: 6, background: "transparent", border: "1px solid var(--ne-border)", color: "var(--ne-muted)", borderRadius: 7, padding: "5px 9px", fontSize: 10.5, alignSelf: "stretch" }}>
                                <Icon name="warning" size={11} style={{ flexShrink: 0, color: "var(--ne-warning)" }} />
                                <span>{t("products.setSkuPrompt")}</span>
                                <button type="button" title={t("products.generateSkuTooltip")}
                                  onClick={() => {
                                    const base = productBaseCodeFromSiblings(variants, variant.id);
                                    const newSku = generateSku({ productTitle: p.raw_data?.title, variantTitle: variant.title, existingProductBaseCode: base, existingStoreSkuSet: storeWideSkuMap });
                                    commitVariantField(p, variant, "sku", newSku);
                                  }}
                                  style={{ ...iconBtnStyle("var(--ne-warning)"), marginLeft: "auto", padding: "3px 8px", border: "1px solid var(--ne-border)", borderRadius: 7, display: "inline-flex", alignItems: "center", gap: 4, fontSize: 10.5, fontWeight: 700, whiteSpace: "nowrap" }}>
                                  <Icon name="refresh" size={12} />
                                  {t("products.autoGenerateSku")}
                                </button>
                              </div>
                            )}
                          </div>

                          <button onClick={() => archiveVariant(p, variant)} disabled={status2 === "pending"} title={t("products.archiveVariantTooltip")}
                            style={{ ...iconBtnStyle("var(--ne-muted)"), marginLeft: isMobile ? 0 : "auto", alignSelf: isMobile ? "flex-end" : "center", cursor: status2 === "pending" ? "default" : "pointer" }}>
                            <Icon name="trash" size={12} />
                          </button>
                        </div>

                        {/* no SKU (or its cost was saved before it got one): the cost under "title - variant", as in Profit/Loss */}
                        {(!sku || (!hasCost && titleCosts.costOf("", p.raw_data?.title, variant.title))) && (
                          <div style={{ marginTop: 8 }}><ProductCost costs={titleCosts} sku={sku} title={p.raw_data?.title} variant={variant.title} price={variant.price} /></div>
                        )}

                        {sku && isExpanded && (
                          <div style={{ marginTop: 8, paddingTop: 8, borderTop: "1px dashed var(--ne-border)" }}>
                            <CostComponentsEditor componentKeys={DEFAULT_COMPONENT_KEYS} componentLabels={costLabels}
                              values={{ ...baseComponents(sku), ...(pendingChanges[productId]?.supabase?.[sku]?.cost || {}) }}
                              extraCount={costExtraCounts[sku] || 0}
                              onChangeValue={(key, val) => stageSupabaseField(p, sku, "cost", key, val, getCostInputValue(sku, key))}
                              onAddExtra={() => addAnotherCostExtra(sku)} t={t} />
                          </div>
                        )}
                      </div>
                    );
                  })}

                  {archived.length > 0 && (
                    <div style={{ marginTop: 2, paddingTop: 8, borderTop: "1px dashed var(--ne-border)" }}>
                      <div style={{ fontSize: 10, color: "var(--ne-muted-2)", fontWeight: 700, textTransform: "uppercase", marginBottom: 4 }}>{t("products.archivedVariants")}</div>
                      {archived.map((row) => (
                        <div key={row.id} style={{ display: "flex", alignItems: "center", gap: 8, opacity: 0.55, marginTop: 4 }}>
                          <span style={{ fontSize: 10.5, color: "var(--ne-muted-2)", minWidth: 90, flexShrink: 0 }}>
                            {row.variant_data?.title && row.variant_data.title !== "Default Title" ? row.variant_data.title : t("products.defaultVariant")}
                          </span>
                          <span style={{ fontSize: 10.5, color: "var(--ne-muted-2)", fontFamily: "monospace" }}>{row.variant_data?.sku || "—"}</span>
                          <span style={{ fontSize: 10.5, color: "var(--ne-muted-2)" }}>{row.variant_data?.price ?? "—"}</span>
                          <button onClick={() => restoreVariant(p, row)} disabled={status2 === "pending"} title={t("products.restoreVariantTooltip")}
                            style={{ ...iconBtnStyle("var(--ne-success)"), marginLeft: "auto", cursor: status2 === "pending" ? "default" : "pointer" }}>
                            <Icon name="undo" size={12} />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* ===== ZONE 3 — Footer: actions ===== */}
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 10, paddingTop: 10, borderTop: "1px solid var(--ne-border)", flexWrap: "wrap", gap: 8 }}>
                  <span style={{ fontSize: 10.5, color: "var(--ne-muted-2)" }}>
                    {t("products.table.syncedAt")}: {p.synced_at ? new Date(p.synced_at).toLocaleString("en-PK", { dateStyle: "short", timeStyle: "short" }) : "—"}
                  </span>
                  <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                    <button onClick={() => openEditProduct(p)} title={t("products.edit")} style={iconBtnStyle("var(--ne-accent)")}>
                      <Icon name="edit" size={13} />
                    </button>
                    <a href={shopifyAdminUrl} target="_blank" rel="noreferrer" title={t("products.viewInShopify")} style={iconBtnStyle("var(--ne-muted)")}>
                      <Icon name="link" size={13} />
                    </a>
                    {shopifyStorefrontUrl && (
                      <a href={shopifyStorefrontUrl} target="_blank" rel="noreferrer" title={t("products.viewOnStorefront")} style={iconBtnStyle("var(--ne-muted)")}>
                        <Icon name="shop" size={13} />
                      </a>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Pagination */}
      {!loading && filtered.length > 0 && (
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: "0.75rem", flexWrap: "wrap", gap: 8 }}>
          <span style={{ fontSize: 11, color: "var(--ne-muted-2)" }}>
            {t("products.showing")} {((page - 1) * perPage) + 1}–{Math.min(page * perPage, filtered.length)} {t("products.of")} {filtered.length}
          </span>
          <div style={{ display: "flex", gap: 4 }}>
            <button onClick={() => setPage(1)} disabled={page === 1} style={{ padding: "4px 9px", borderRadius: 7, border: "1px solid var(--ne-border)", background: page === 1 ? "transparent" : "var(--ne-surface-2)", color: page === 1 ? "var(--ne-muted-2)" : "var(--ne-muted)", fontSize: 11, cursor: page === 1 ? "default" : "pointer" }}>«</button>
            <button onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page === 1} style={{ padding: "4px 9px", borderRadius: 7, border: "1px solid var(--ne-border)", background: page === 1 ? "transparent" : "var(--ne-surface-2)", color: page === 1 ? "var(--ne-muted-2)" : "var(--ne-muted)", fontSize: 11, cursor: page === 1 ? "default" : "pointer" }}>‹</button>
            {[...Array(Math.min(5, totalPages))].map((_, idx) => {
              const p = Math.max(1, Math.min(page - 2, totalPages - 4)) + idx;
              return <button key={p} onClick={() => setPage(p)} style={{ padding: "4px 9px", borderRadius: 7, border: "1px solid var(--ne-border)", background: page === p ? "var(--ne-grad)" : "var(--ne-surface-2)", color: page === p ? "#fff" : "var(--ne-muted)", fontSize: 11, cursor: "pointer", fontWeight: page === p ? 700 : 400 }}>{p}</button>;
            })}
            <button onClick={() => setPage((p) => Math.min(totalPages, p + 1))} disabled={page === totalPages} style={{ padding: "4px 9px", borderRadius: 7, border: "1px solid var(--ne-border)", background: page === totalPages ? "transparent" : "var(--ne-surface-2)", color: page === totalPages ? "var(--ne-muted-2)" : "var(--ne-muted)", fontSize: 11, cursor: page === totalPages ? "default" : "pointer" }}>›</button>
            <button onClick={() => setPage(totalPages)} disabled={page === totalPages} style={{ padding: "4px 9px", borderRadius: 7, border: "1px solid var(--ne-border)", background: page === totalPages ? "transparent" : "var(--ne-surface-2)", color: page === totalPages ? "var(--ne-muted-2)" : "var(--ne-muted)", fontSize: 11, cursor: page === totalPages ? "default" : "pointer" }}>»</button>
          </div>
        </div>
      )}

      {/* New Product Modal */}
      {showNewProductModal && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000000 }}>
          <div style={{ background: "var(--ne-surface-2)", border: "1px solid var(--ne-border)", borderRadius: 16, width: 620, maxWidth: "94vw", maxHeight: "88vh", overflowY: "auto", boxShadow: "0 12px 40px rgba(0,0,0,0.6)" }}>
            <div style={{ padding: "14px 18px", borderBottom: "1px solid var(--ne-border)" }}>
              <h2 style={{ margin: 0, fontSize: 15, color: "var(--ne-text)" }}>{t("products.newProductTitle")}</h2>
            </div>
            <form onSubmit={createNewProduct} style={{ padding: "16px 18px" }}>
              <input type="text" placeholder={t("products.titlePlaceholder")} value={newProductForm.title}
                onChange={(e) => setNewProductForm((f) => ({ ...f, title: e.target.value }))} style={inputStyle} />
              <input type="text" placeholder={t("products.vendorPlaceholder")} value={newProductForm.vendor}
                onChange={(e) => setNewProductForm((f) => ({ ...f, vendor: e.target.value }))} style={inputStyle} />
              <input type="text" placeholder={t("products.typePlaceholder")} value={newProductForm.product_type}
                onChange={(e) => setNewProductForm((f) => ({ ...f, product_type: e.target.value }))} style={inputStyle} />
              <input type="text" placeholder={t("products.tagsPlaceholder")} value={newProductForm.tags}
                onChange={(e) => setNewProductForm((f) => ({ ...f, tags: e.target.value }))} style={inputStyle} />

              <div style={{ display: "flex", gap: 8, marginBottom: 10 }}>
                {[0, 1, 2].map((i) => (
                  <input key={i} type="text" placeholder={`${t("products.optionNameLabel")} ${i + 1}`} value={newProductForm.optionNames[i]}
                    onChange={(e) => setNewProductForm((f) => { const n = [...f.optionNames]; n[i] = e.target.value; return { ...f, optionNames: n }; })}
                    disabled={i > 0 && !newProductForm.optionNames[i - 1].trim()}
                    style={{ ...inputStyle, marginBottom: 0, flex: 1 }} />
                ))}
              </div>

              <label style={{ color: "var(--ne-muted)", fontSize: 12, display: "block", marginBottom: 6, fontWeight: 600 }}>{t("products.newProductVariantsHeading")}</label>
              {newProductForm.rows.map((row, idx) => (
                <div key={idx} style={{ border: "1px solid var(--ne-border)", borderRadius: 10, padding: 10, marginBottom: 8 }}>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "flex-end" }}>
                    {newProductForm.optionNames[0].trim() && (
                      <input type="text" placeholder={newProductForm.optionNames[0]} value={row.option1}
                        onChange={(e) => updateNewProductRow(idx, { option1: e.target.value })} style={{ ...cellInputStyle, marginBottom: 0 }} />
                    )}
                    {newProductForm.optionNames[1].trim() && (
                      <input type="text" placeholder={newProductForm.optionNames[1]} value={row.option2}
                        onChange={(e) => updateNewProductRow(idx, { option2: e.target.value })} style={{ ...cellInputStyle, marginBottom: 0 }} />
                    )}
                    {newProductForm.optionNames[2].trim() && (
                      <input type="text" placeholder={newProductForm.optionNames[2]} value={row.option3}
                        onChange={(e) => updateNewProductRow(idx, { option3: e.target.value })} style={{ ...cellInputStyle, marginBottom: 0 }} />
                    )}
                    <input type="number" step="0.01" placeholder={t("products.pricePlaceholder")} value={row.price}
                      onChange={(e) => updateNewProductRow(idx, { price: e.target.value })} style={{ ...numCellInputStyle, marginBottom: 0 }} />
                    <input type="number" step="0.01" placeholder={t("products.compareAtPricePlaceholder")} value={row.compare_at_price}
                      onChange={(e) => updateNewProductRow(idx, { compare_at_price: e.target.value })} style={{ ...numCellInputStyle, marginBottom: 0 }} />
                    <div style={{ display: "flex", gap: 4, alignItems: "center" }}>
                      <input type="text" placeholder={t("products.skuPlaceholder")} value={row.sku}
                        onChange={(e) => updateNewProductRow(idx, { sku: e.target.value })} style={{ ...cellInputStyle, marginBottom: 0, fontFamily: "monospace" }} />
                      <button type="button" title={t("products.generateSkuTooltip")} onClick={() => generateSkuForNewProductRow(idx)}
                        style={{ ...iconBtnStyle("var(--ne-warning)"), padding: 3 }}>
                        <Icon name="refresh" size={12} />
                      </button>
                    </div>
                    {newProductForm.rows.length > 1 && (
                      <button type="button" title={t("products.removeVariantRowTooltip")} onClick={() => removeNewProductRow(idx)}
                        style={{ ...iconBtnStyle("var(--ne-muted)"), marginLeft: "auto" }}>
                        <Icon name="trash" size={12} />
                      </button>
                    )}
                  </div>

                  {row.sku.trim() && (
                    <div style={{ marginTop: 8, display: "flex", gap: 8, flexWrap: "wrap", alignItems: "flex-end" }}>
                      <div>
                        <span style={fieldLabelStyle}>{t("products.openingStockLabel")}</span>
                        <input type="number" placeholder="0" value={row.stock}
                          onChange={(e) => updateNewProductRow(idx, { stock: e.target.value })} style={numCellInputStyle} />
                      </div>
                      <div>
                        <span style={fieldLabelStyle}>{t("products.supplierLabel")}</span>
                        <select value={row.supplierId} onChange={(e) => updateNewProductRow(idx, { supplierId: e.target.value })}
                          style={{ ...cellInputStyle, width: SUPPLIER_CELL_WIDTH }}>
                          <option value="">{t("products.noSupplierOption")}</option>
                          {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                        </select>
                      </div>
                      <div>
                        <span style={fieldLabelStyle}>{t("products.returnValueLabel")}</span>
                        <input type="number" step="0.01" placeholder="0.00" value={row.returnValue}
                          onChange={(e) => updateNewProductRow(idx, { returnValue: e.target.value })} style={numCellInputStyle} />
                      </div>
                    </div>
                  )}

                  {row.sku.trim() && (
                    <div style={{ marginTop: 8, paddingTop: 8, borderTop: "1px dashed var(--ne-border)" }}>
                      <CostComponentsEditor componentKeys={DEFAULT_COMPONENT_KEYS} componentLabels={costLabels}
                        values={row.cost} extraCount={row.costExtraCount}
                        onChangeValue={(key, val) => updateNewProductRow(idx, { cost: { ...row.cost, [key]: val } })}
                        onAddExtra={() => updateNewProductRow(idx, { costExtraCount: (row.costExtraCount || 0) + 1 })} t={t} />
                    </div>
                  )}
                </div>
              ))}
              <button type="button" onClick={addNewProductRow} disabled={newProductForm.rows.length >= 100}
                style={{ background: "transparent", border: "1px dashed var(--ne-border)", borderRadius: 9, color: "var(--ne-accent)", cursor: newProductForm.rows.length >= 100 ? "default" : "pointer", fontSize: 12, padding: "7px 12px", marginBottom: 4 }}>
                {t("products.addVariantRow")}
              </button>
              <p style={{ margin: "0 0 12px", fontSize: 10.5, color: "var(--ne-muted-2)" }}>{t("products.variantLimitNote")}</p>

              {createError && <p style={{ color: "var(--ne-danger)", fontSize: 12, marginBottom: 10 }}>{createError}</p>}

              <div style={{ display: "flex", gap: 8 }}>
                <button type="submit" disabled={creating}
                  style={{ flex: 1, padding: "10px", background: creating ? "var(--ne-border)" : "var(--ne-success)", color: creating ? "var(--ne-muted)" : "#0A2E1A", border: "none", borderRadius: 9, fontSize: 13, fontWeight: 700, cursor: creating ? "default" : "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}>
                  {creating ? t("products.creating") : (<><Icon name="check" size={13} /> {t("products.create")}</>)}
                </button>
                <button type="button" onClick={() => setShowNewProductModal(false)}
                  style={{ padding: "10px 16px", background: "transparent", color: "var(--ne-muted)", border: "1px solid var(--ne-border)", borderRadius: 9, fontSize: 13, cursor: "pointer" }}>
                  {t("products.cancel")}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Product Modal */}
      {editingProduct && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000000 }}>
          <div style={{ background: "var(--ne-surface-2)", border: "1px solid var(--ne-border)", borderRadius: 16, width: 480, maxWidth: "94vw", maxHeight: "88vh", overflowY: "auto", boxShadow: "0 12px 40px rgba(0,0,0,0.6)" }}>
            <div style={{ padding: "14px 18px", borderBottom: "1px solid var(--ne-border)" }}>
              <h2 style={{ margin: 0, fontSize: 15, color: "var(--ne-text)", display: "flex", alignItems: "center", gap: 8 }}><Icon name="edit" size={13} /> {t("products.editProductTitle")}</h2>
            </div>
            <form onSubmit={saveEditProduct} style={{ padding: "16px 18px" }}>
              <input type="text" placeholder={t("products.titlePlaceholder")} value={editForm.title}
                onChange={(e) => setEditForm((f) => ({ ...f, title: e.target.value }))} style={inputStyle} />
              <input type="text" placeholder={t("products.vendorPlaceholder")} value={editForm.vendor}
                onChange={(e) => setEditForm((f) => ({ ...f, vendor: e.target.value }))} style={inputStyle} />
              <input type="text" placeholder={t("products.typePlaceholder")} value={editForm.product_type}
                onChange={(e) => setEditForm((f) => ({ ...f, product_type: e.target.value }))} style={inputStyle} />
              <input type="text" placeholder={t("products.tagsPlaceholder")} value={editForm.tags}
                onChange={(e) => setEditForm((f) => ({ ...f, tags: e.target.value }))} style={inputStyle} />
              <input type="number" step="0.01" placeholder={t("products.compareAtPricePlaceholder")} value={editForm.compare_at_price}
                onChange={(e) => setEditForm((f) => ({ ...f, compare_at_price: e.target.value }))} style={inputStyle} />
              <input type="number" step="0.01" placeholder={t("products.pricePlaceholder")} value={editForm.price}
                onChange={(e) => setEditForm((f) => ({ ...f, price: e.target.value }))} style={inputStyle} />
              <input type="text" placeholder={t("products.skuPlaceholder")} value={editForm.sku}
                onChange={(e) => setEditForm((f) => ({ ...f, sku: e.target.value }))} style={inputStyle} />
              <label style={{ color: "var(--ne-muted)", fontSize: 12, display: "block", marginBottom: 4, fontWeight: 600 }}>{t("products.statusLabel")}</label>
              <select value={editForm.status} onChange={(e) => setEditForm((f) => ({ ...f, status: e.target.value }))} style={inputStyle}>
                <option value="active">{t("products.status.active")}</option>
                <option value="draft">{t("products.status.draft")}</option>
                <option value="archived">{t("products.status.archived")}</option>
              </select>

              <label style={{ color: "var(--ne-muted)", fontSize: 12, display: "block", marginBottom: 4, fontWeight: 600 }}>{t("products.descriptionLabel")}</label>
              <textarea rows={4} placeholder={t("products.descriptionPlaceholder")} value={editForm.body_html}
                onChange={(e) => setEditForm((f) => ({ ...f, body_html: e.target.value }))} style={{ ...inputStyle, resize: "vertical", fontFamily: "inherit" }} />

              <label style={{ color: "var(--ne-muted)", fontSize: 12, display: "block", marginBottom: 6, fontWeight: 600 }}>{t("products.imagesLabel")}</label>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
                {editForm.images.map((img, idx) => (
                  <div key={img.id || img.src} style={{ position: "relative" }}>
                    <img src={thumbUrl(img.src, 56)} alt="" loading="lazy" style={{ width: 56, height: 56, borderRadius: 8, objectFit: "cover", border: "1px solid var(--ne-border)" }} />
                    <button type="button" onClick={() => removeEditImage(idx)} title={t("products.removeImage")}
                      style={{ position: "absolute", top: -6, right: -6, width: 18, height: 18, borderRadius: "50%", border: "none", background: "var(--ne-danger)", color: "#fff", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}>
                      <Icon name="close" size={9} />
                    </button>
                  </div>
                ))}
              </div>
              <div style={{ display: "flex", gap: 6, marginBottom: 12 }}>
                <input type="text" placeholder={t("products.imageUrlPlaceholder")} value={newImageUrl}
                  onChange={(e) => setNewImageUrl(e.target.value)} style={{ ...inputStyle, marginBottom: 0, flex: 1 }} />
                <button type="button" onClick={addEditImage}
                  style={{ padding: "0 14px", borderRadius: 9, border: "1px solid var(--ne-border)", background: "var(--ne-surface)", color: "var(--ne-text)", fontSize: 12, fontWeight: 700, cursor: "pointer" }}>
                  {t("products.addImage")}
                </button>
              </div>

              {editError && <p style={{ color: "var(--ne-danger)", fontSize: 12, marginBottom: 10 }}>{editError}</p>}

              <div style={{ display: "flex", gap: 8 }}>
                <button type="submit" disabled={savingEdit}
                  style={{ flex: 1, padding: "10px", background: savingEdit ? "var(--ne-border)" : "var(--ne-grad)", color: "#fff", border: "none", borderRadius: 9, fontSize: 13, fontWeight: 700, cursor: savingEdit ? "default" : "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}>
                  {savingEdit ? t("products.saving") : (<><Icon name="check" size={13} /> {t("products.save")}</>)}
                </button>
                <button type="button" onClick={() => setEditingProduct(null)}
                  style={{ padding: "10px 16px", background: "transparent", color: "var(--ne-muted)", border: "1px solid var(--ne-border)", borderRadius: 9, fontSize: 13, cursor: "pointer" }}>
                  {t("products.cancel")}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Bulk Edit Modal */}
      {showBulkEditModal && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000000 }}>
          <div style={{ background: "var(--ne-surface-2)", border: "1px solid var(--ne-border)", borderRadius: 16, width: 380, maxWidth: "94vw", boxShadow: "0 12px 40px rgba(0,0,0,0.6)" }}>
            <div style={{ padding: "14px 18px", borderBottom: "1px solid var(--ne-border)" }}>
              <h2 style={{ margin: 0, fontSize: 15, color: "var(--ne-text)", display: "flex", alignItems: "center", gap: 8 }}><Icon name="edit" size={13} /> {t("products.bulkEditTitle")}</h2>
              <p style={{ margin: "3px 0 0", fontSize: 11.5, color: "var(--ne-muted)" }}>{selectedIds.size} {t("products.bulkEditHintPrefix")}</p>
            </div>
            <div style={{ padding: "16px 18px" }}>
              <label style={{ color: "var(--ne-muted)", fontSize: 12, display: "block", marginBottom: 4, fontWeight: 600 }}>{t("products.fieldLabel")}</label>
              <select value={bulkField} onChange={(e) => { setBulkField(e.target.value); setBulkValue(""); }} style={inputStyle}>
                {BULK_FIELDS.map((f) => <option key={f} value={f}>{t(`products.field.${f}`)}</option>)}
              </select>
              {bulkField === "status" ? (
                <select value={bulkValue} onChange={(e) => setBulkValue(e.target.value)} style={inputStyle}>
                  <option value="">—</option>
                  <option value="active">{t("products.status.active")}</option>
                  <option value="draft">{t("products.status.draft")}</option>
                  <option value="archived">{t("products.status.archived")}</option>
                </select>
              ) : bulkField === "collection" ? (
                <>
                  <select value={bulkValue} onChange={(e) => setBulkValue(e.target.value)} style={inputStyle}>
                    <option value="">—</option>
                    {storeCollections.map((c) => <option key={c.shopify_collection_id} value={c.shopify_collection_id}>{c.title}</option>)}
                    <option value={CREATE_NEW_COLLECTION}>{t("products.createNewCollection")}</option>
                  </select>
                  {bulkValue === CREATE_NEW_COLLECTION && (
                    <div style={{ display: "flex", gap: 6, marginBottom: 10 }}>
                      <input type="text" placeholder={t("products.newCollectionNamePlaceholder")} value={newBulkCollectionTitle}
                        onChange={(e) => setNewBulkCollectionTitle(e.target.value)} style={{ ...inputStyle, marginBottom: 0, flex: 1 }} />
                      <button type="button" onClick={createBulkCollection} disabled={bulkCollectionCreating || !newBulkCollectionTitle.trim()}
                        style={{ padding: "0 14px", borderRadius: 9, border: "none", background: "var(--ne-grad)", color: "#fff", fontSize: 12, fontWeight: 700, cursor: "pointer" }}>
                        {bulkCollectionCreating ? "..." : t("products.create")}
                      </button>
                    </div>
                  )}
                </>
              ) : (
                <input type="text" placeholder={t("products.valueLabel")} value={bulkValue} onChange={(e) => setBulkValue(e.target.value)} style={inputStyle} />
              )}

              <div style={{ display: "flex", gap: 8 }}>
                <button onClick={applyBulkEdit} disabled={bulkApplying || !bulkValue || bulkValue === CREATE_NEW_COLLECTION}
                  style={{ flex: 1, padding: "10px", background: (bulkApplying || !bulkValue || bulkValue === CREATE_NEW_COLLECTION) ? "var(--ne-border)" : "var(--ne-grad)", color: "#fff", border: "none", borderRadius: 9, fontSize: 13, fontWeight: 700, cursor: (bulkApplying || !bulkValue) ? "default" : "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}>
                  {bulkApplying ? `${t("products.applying")} ${bulkProgress}/${selectedIds.size}` : (<><Icon name="check" size={13} /> {t("products.apply")}</>)}
                </button>
                <button type="button" onClick={() => setShowBulkEditModal(false)} disabled={bulkApplying}
                  style={{ padding: "10px 16px", background: "transparent", color: "var(--ne-muted)", border: "1px solid var(--ne-border)", borderRadius: 9, fontSize: 13, cursor: "pointer" }}>
                  {t("products.cancel")}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Bulk Result Modal */}
      {bulkResults && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000001 }}>
          <div style={{ background: "var(--ne-surface-2)", border: "1px solid var(--ne-border)", borderRadius: 16, width: 420, maxWidth: "94vw", maxHeight: "75vh", display: "flex", flexDirection: "column", boxShadow: "0 12px 40px rgba(0,0,0,0.6)" }}>
            <div style={{ padding: "14px 18px", borderBottom: "1px solid var(--ne-border)" }}>
              <h2 style={{ margin: 0, fontSize: 15, color: "var(--ne-text)" }}>{t("products.bulkResultTitle")}</h2>
              <p style={{ margin: "3px 0 0", fontSize: 11.5, color: "var(--ne-muted)", display: "flex", alignItems: "center", gap: 10 }}>
                <span style={{ display: "flex", alignItems: "center", gap: 4 }}><Icon name="check" size={11} /> {bulkResults.filter((r) => r.success).length} {t("products.successSuffix")}</span>
                <span style={{ display: "flex", alignItems: "center", gap: 4 }}><Icon name="close" size={11} /> {bulkResults.filter((r) => !r.success).length} {t("products.failedSuffix")}</span>
              </p>
            </div>
            <div style={{ flex: 1, overflowY: "auto", padding: "10px 18px" }}>
              {bulkResults.map((r) => (
                <div key={r.id} style={{ display: "flex", gap: 8, fontSize: 11, marginBottom: 6, alignItems: "flex-start" }}>
                  <span style={{ display: "flex", alignItems: "center" }}><Icon name={r.success ? "check" : "close"} size={11} /></span>
                  <div>
                    <div style={{ color: "var(--ne-text)", fontWeight: 600 }}>{r.name}</div>
                    {!r.success && <div style={{ color: "var(--ne-danger)" }}>{r.error}</div>}
                  </div>
                </div>
              ))}
            </div>
            <div style={{ padding: "12px 18px", borderTop: "1px solid var(--ne-border)", display: "flex", justifyContent: "flex-end" }}>
              <button onClick={() => setBulkResults(null)}
                style={{ padding: "8px 16px", borderRadius: 9, border: "none", background: "var(--ne-grad)", color: "#fff", fontSize: 12, fontWeight: 700, cursor: "pointer" }}>
                {t("products.close")}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Generate Missing SKUs Modal */}
      {showGenerateSkusModal && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000000 }}>
          <div style={{ background: "var(--ne-surface-2)", border: "1px solid var(--ne-border)", borderRadius: 16, width: 520, maxWidth: "94vw", maxHeight: "80vh", display: "flex", flexDirection: "column", boxShadow: "0 12px 40px rgba(0,0,0,0.6)" }}>
            <div style={{ padding: "14px 18px", borderBottom: "1px solid var(--ne-border)" }}>
              <h2 style={{ margin: 0, fontSize: 15, color: "var(--ne-text)", display: "flex", alignItems: "center", gap: 8 }}><Icon name="refresh" size={13} /> {t("products.generateMissingSkusModalTitle")}</h2>
              {!generateSkusResult && (
                <p style={{ margin: "3px 0 0", fontSize: 11.5, color: "var(--ne-muted)" }}>{generateSkusPreview.length}</p>
              )}
            </div>

            {generateSkusResult ? (
              <>
                <div style={{ flex: 1, overflowY: "auto", padding: "10px 18px" }}>
                  <p style={{ margin: "0 0 10px", fontSize: 12, color: generateSkusResult.failures.length ? "var(--ne-danger)" : "var(--ne-success)" }}>
                    {generateSkusResult.failures.length ? t("products.generateMissingSkusPartialFailure") : t("products.generateMissingSkusSuccess")}
                    {" "}({generateSkusResult.successCount}/{generateSkusResult.successCount + generateSkusResult.failures.length})
                  </p>
                  {generateSkusResult.failures.map((f, i) => (
                    <div key={i} style={{ fontSize: 11, marginBottom: 6 }}>
                      <div style={{ color: "var(--ne-text)", fontWeight: 600 }}>{f.productTitle} — {f.variantTitle}</div>
                      <div style={{ color: "var(--ne-danger)" }}>{f.error}</div>
                    </div>
                  ))}
                </div>
                <div style={{ padding: "12px 18px", borderTop: "1px solid var(--ne-border)", display: "flex", justifyContent: "flex-end" }}>
                  <button onClick={() => setShowGenerateSkusModal(false)}
                    style={{ padding: "8px 16px", borderRadius: 9, border: "none", background: "var(--ne-grad)", color: "#fff", fontSize: 12, fontWeight: 700, cursor: "pointer" }}>
                    {t("products.close")}
                  </button>
                </div>
              </>
            ) : generateSkusPreview.length === 0 ? (
              <div style={{ padding: "16px 18px" }}>
                <p style={{ margin: 0, fontSize: 12.5, color: "var(--ne-muted)" }}>{t("products.generateMissingSkusEmpty")}</p>
                <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 14 }}>
                  <button onClick={() => setShowGenerateSkusModal(false)}
                    style={{ padding: "8px 16px", borderRadius: 9, border: "1px solid var(--ne-border)", background: "transparent", color: "var(--ne-muted)", fontSize: 12, cursor: "pointer" }}>
                    {t("products.close")}
                  </button>
                </div>
              </div>
            ) : (() => {
              const previewIssues = generateSkusPreview.map((entry, i) => {
                const sku = entry.sku.trim();
                if (!sku) return "empty";
                if (isDuplicateSku(sku, storeWideSkuMap)) return "duplicate";
                const dupInList = generateSkusPreview.some((other, j) => j !== i && other.sku.trim().toLowerCase() === sku.toLowerCase());
                return dupInList ? "duplicate" : null;
              });
              const hasAnyIssue = previewIssues.some(Boolean);
              return (
                <>
                  <div style={{ flex: 1, overflowY: "auto", padding: "10px 18px" }}>
                    <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11.5 }}>
                      <thead>
                        <tr style={{ textAlign: "left", color: "var(--ne-muted-2)", fontSize: 10 }}>
                          <th style={{ padding: "4px 6px" }}>{t("products.generateMissingSkusColProduct")}</th>
                          <th style={{ padding: "4px 6px" }}>{t("products.generateMissingSkusColVariant")}</th>
                          <th style={{ padding: "4px 6px" }}>{t("products.generateMissingSkusColSku")}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {generateSkusPreview.map((entry, i) => (
                          <tr key={i} style={{ borderTop: "1px solid var(--ne-border)" }}>
                            <td style={{ padding: "4px 6px", color: "var(--ne-text)" }}>{entry.productTitle}</td>
                            <td style={{ padding: "4px 6px", color: "var(--ne-muted)" }}>{entry.variantTitle}</td>
                            <td style={{ padding: "4px 6px" }}>
                              <input type="text" value={entry.sku}
                                onChange={(e) => setGenerateSkusPreview((prev) => prev.map((row, j) => (j === i ? { ...row, sku: e.target.value } : row)))}
                                style={{ ...cellInputStyle, width: "100%", fontFamily: "monospace", borderColor: previewIssues[i] ? "var(--ne-danger)" : cellInputStyle.border }} />
                              {previewIssues[i] === "duplicate" && <div style={{ fontSize: 10, color: "var(--ne-danger)", marginTop: 2 }}>{t("products.duplicateSkuError")}</div>}
                              {previewIssues[i] === "empty" && <div style={{ fontSize: 10, color: "var(--ne-danger)", marginTop: 2 }}>{t("products.skuEnterPlaceholder")}</div>}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div style={{ padding: "12px 18px", borderTop: "1px solid var(--ne-border)", display: "flex", gap: 8, justifyContent: "flex-end" }}>
                    <button type="button" onClick={() => setShowGenerateSkusModal(false)} disabled={generateSkusApplying}
                      style={{ padding: "8px 16px", background: "transparent", color: "var(--ne-muted)", border: "1px solid var(--ne-border)", borderRadius: 9, fontSize: 12, cursor: "pointer" }}>
                      {t("products.generateMissingSkusCancel")}
                    </button>
                    <button onClick={applyGenerateMissingSkus} disabled={generateSkusApplying || hasAnyIssue}
                      style={{ padding: "8px 16px", borderRadius: 9, border: "none", background: (generateSkusApplying || hasAnyIssue) ? "var(--ne-border)" : "var(--ne-grad)", color: "#fff", fontSize: 12, fontWeight: 700, cursor: (generateSkusApplying || hasAnyIssue) ? "default" : "pointer", display: "flex", alignItems: "center", gap: 6 }}>
                      {generateSkusApplying ? t("products.generateMissingSkusSaving") : (<><Icon name="check" size={12} /> {t("products.generateMissingSkusConfirm")}</>)}
                    </button>
                  </div>
                </>
              );
            })()}
          </div>
        </div>
      )}
    </div>
  );
}

// eNeezam products appear once the store has somewhere to sell them: an eneezam.com subdomain (native store) or
// an active primary domain. Stores with Shopify get both tabs; native stores without Shopify get eNeezam products only.
export default function ProductsManagement({ storeId, ordersStore, cfUrl = CF_URL }) {
  const [lang] = useLanguage();
  const t = useTranslation(lang);
  const [connected, setConnected] = useState(false);
  const [storeUrl, setStoreUrl] = useState("");
  const [hasShopify, setHasShopify] = useState(true);
  const [tab, setTab] = useState("shopify");
  const [isMobile, setIsMobile] = useState(typeof window !== "undefined" && window.innerWidth <= 760);

  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth <= 760);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  useEffect(() => {
    let cancelled = false;
    setConnected(false);
    setTab("shopify");
    if (!storeId) return;
    supabase.from("stores").select("id, subdomain, shopify_url, store_custom_domains(domain, role, status)").eq("id", storeId).maybeSingle()
      .then(({ data }) => {
        if (cancelled) return;
        const domains = data?.store_custom_domains || [];
        const primary = domains.find((d) => d.role === "primary" && d.status === "active");
        // eNeezam products need a storefront to sell on: an eneezam.com subdomain or a connected domain
        setConnected(!!primary || !!data?.subdomain);
        setHasShopify(!!data?.shopify_url);
        setStoreUrl(primary ? `https://${primary.domain}` : data?.subdomain ? `https://${data.subdomain}.eneezam.com` : "");
        if (!data?.shopify_url && (primary || data?.subdomain)) setTab("eneezam");
      }, () => {});
    return () => { cancelled = true; };
  }, [storeId]);

  const pad = isMobile ? "1rem" : "1.5rem";
  const tabBtn = (key) => ({
    padding: "8px 16px", border: "none", borderBottom: tab === key ? "2px solid var(--ne-accent)" : "2px solid transparent",
    background: "transparent", color: tab === key ? "var(--ne-text)" : "var(--ne-muted)", fontSize: 13, fontWeight: 700, cursor: "pointer",
  });

  return (
    <>
      {connected && hasShopify && (
        <div style={{ paddingTop: pad, margin: `0 ${pad}`, display: "flex", gap: 4, borderBottom: "1px solid var(--ne-border)", overflowX: "auto" }}>
          <button type="button" onClick={() => setTab("shopify")} style={tabBtn("shopify")}>{t("products.tabShopify")}</button>
          <button type="button" onClick={() => setTab("eneezam")} style={tabBtn("eneezam")}>{t("products.tabEneezam")}</button>
        </div>
      )}
      {connected && tab === "eneezam"
        ? <div style={{ padding: pad }}><EneezamProducts storeId={storeId} ordersStore={ordersStore} cfUrl={cfUrl} storeUrl={storeUrl} isMobile={isMobile} hasShopify={hasShopify} /></div>
        : <ShopifyProductsPanel storeId={storeId} ordersStore={ordersStore} cfUrl={cfUrl} />}
    </>
  );
}
