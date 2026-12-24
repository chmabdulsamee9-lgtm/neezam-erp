import { useState, useEffect, useRef } from "react";
import { supabase } from "../supabase";
import Icon from "../components/Icon";
import { useLanguage, useTranslation } from "../i18n";
import { useSyncContext } from "../context/SyncContext";

const REDIRECT_URI = "https://neezam-erp.pages.dev/auth/callback";
const CF_URL = "https://neezam-erp.chmabdulsamee9.workers.dev";

const SCOPES = [
  "read_orders",
  "write_orders",
  "read_order_edits",
  "write_order_edits",
  "read_products",
  "write_products",
  "read_product_listings",
  "write_product_listings",
  "read_customers",
  "write_customers",
  "read_inventory",
  "write_inventory",
  "read_discounts",
  "write_discounts",
  "read_locations",
  "write_locations",
  "read_fulfillments",
  "write_fulfillments",
  "read_returns",
  "write_returns",
  "read_draft_orders",
  "write_draft_orders",
  "read_shipping",
  "write_shipping",
  "read_price_rules",
  "write_price_rules",
  "read_gift_cards",
  "write_gift_cards",
  "read_marketing_events",
  "write_marketing_events",
  "read_reports",
  "write_reports",
  "read_content",
  "write_content",
  "read_files",
  "write_files",
  "read_themes",
  "write_themes",
  "read_publications",
  "write_publications",
  "read_checkouts",
  "write_checkouts",
  "read_analytics",
  "read_translations",
  "write_translations",
  "read_metaobjects",
  "write_metaobjects",
  "read_legal_policies",
].join(",");

export default function StoreConnect({ storeId, mode = "shopify" }) {
  const [lang] = useLanguage();
  const t = useTranslation(lang);
  const [currentProfile, setCurrentProfile] = useState(null);
  const [stores, setStores] = useState([]);
  const [dnsTargets, setDnsTargets] = useState({ cname: "custom.eneezam.com", a: [] });
  const [domainInfo, setDomainInfo] = useState({}); // {[storeId:role]: { records: [TXT...], errors: [] }} from Cloudflare
  const autoChecked = useRef(new Set());
  useEffect(() => { fetch(`${CF_URL}/dns-targets`).then((r) => r.json()).then((d) => { if (d && d.cname) setDnsTargets(d); }).catch(() => {}); }, []);
  const [loading, setLoading] = useState(true);
  const [shopUrl, setShopUrl] = useState("");
  const [error, setError] = useState("");
  const [showInput, setShowInput] = useState(false);
  const [cacheCounts, setCacheCounts] = useState({});
  const [showNativeInput, setShowNativeInput] = useState(false);
  const [nativeSubdomain, setNativeSubdomain] = useState("");
  const [nativeStoreName, setNativeStoreName] = useState("");
  const [nativeAvailability, setNativeAvailability] = useState(null); // {checking, available, reason} | null
  const [nativeError, setNativeError] = useState("");
  const [nativeCreating, setNativeCreating] = useState(false);
  const [domainInputs, setDomainInputs] = useState({}); // {[storeId]: string} — new-domain text field
  const [domainBusy, setDomainBusy] = useState({}); // {[storeId]: bool} — add/remove in flight
  const [domainChecking, setDomainChecking] = useState({}); // {[storeId]: bool} — status check in flight
  const [domainError, setDomainError] = useState({}); // {[storeId]: string}
  const [, setDomainCname] = useState({}); // {[storeId]: {type, name, target} | null}
  const [copiedKey, setCopiedKey] = useState(""); // which copy button last showed "copied"
  const [showEnableNativeInput, setShowEnableNativeInput] = useState({}); // {[storeId]: bool}
  const [enableNativeInputs, setEnableNativeInputs] = useState({}); // {[storeId]: string}
  const [enableNativeAvailability, setEnableNativeAvailability] = useState({}); // {[storeId]: {checking, available, reason} | null}
  const [enableNativeBusy, setEnableNativeBusy] = useState({}); // {[storeId]: bool}
  const [enableNativeError, setEnableNativeError] = useState({}); // {[storeId]: string}
  const enableNativeTimers = useRef({}); // {[storeId]: timeoutId} — per-store debounce, since multiple cards can type at once
  const [toggleBusy, setToggleBusy] = useState({}); // {[storeId]: bool}
  const [toggleError, setToggleError] = useState({}); // {[storeId]: string}
  const { syncMap, startSync } = useSyncContext();
  const [isMobile, setIsMobile] = useState(typeof window !== "undefined" && window.innerWidth <= 760);

  useEffect(() => {
    fetchStores();
  }, [storeId]);

  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth <= 760);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  // Activity-log ke "author" field ke liye current user ka naam (BookedOrders.jsx/CourierConnect.jsx
  // ke currentProfile fetch jaisa hi pattern)
  useEffect(() => {
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      const { data } = await supabase.from("profiles").select("id, full_name, email").eq("id", user.id).single();
      setCurrentProfile(data || null);
    })();
  }, []);

  const logActivity = async (sId, actionType, details) => {
    if (!currentProfile || !sId) return;
    try {
      await supabase.from("activity_log").insert({
        store_id: sId,
        user_id: currentProfile.id,
        user_name: currentProfile.full_name || currentProfile.email,
        action_type: actionType,
        order_id: null,
        details: details || null,
      });
    } catch (err) {
      console.log("logActivity error:", err.message);
    }
  };

  // SECURITY: sirf current user ke apne brand ka store dikhana hai —
  // saare stores nahi (warna ek brand dusre ka data dekh leta)
  const fetchStores = async () => {
    setLoading(true);
    if (!storeId) {
      setStores([]);
      setLoading(false);
      return;
    }
    const { data } = await supabase
      .from("stores")
      .select("id, store_name, eneezam_id, shopify_url, platform, subdomain, custom_domain, custom_domain_status, store_custom_domains(domain, role, status)")
      .eq("id", storeId);
    setStores(data || []);
    setLoading(false);
    if (data) {
      data.forEach((store) => fetchCacheCount(store.id));
    }
  };

  const fetchCacheCount = async (sId) => {
    const { count } = await supabase
      .from("shopify_orders_cache")
      .select("*", { count: "exact", head: true })
      .eq("store_id", sId);
    setCacheCounts((prev) => ({ ...prev, [sId]: count ?? 0 }));
  };

  const handleConnect = async (urlOverride) => {
    setError("");
    const rawUrl = urlOverride || shopUrl;
    if (!rawUrl) {
      setError(t("store.urlRequired"));
      return;
    }
    let cleanUrl = rawUrl
      .replace("https://", "")
      .replace("http://", "")
      .replace(/\/$/, "");
    if (!cleanUrl.includes(".myshopify.com")) {
      cleanUrl = cleanUrl + ".myshopify.com";
    }
    // "state" ko OAuth ka standard round-trip param use karte hain taake eneezam_id
    // callback tak reliably pahunche, chahe is store ka shopify_url abhi null ho
    // (pehli-baar-connect) — Worker ke /shopify-token mein isi state se decide hota hai.
    const currentEneezamId = stores[0]?.eneezam_id;
    // client_id (public value, secret nahi) Worker se dynamically fetch karte hain — store ka
    // apna dedicated Shopify app ho to wahi milega, warna default shared app ka client_id.
    let clientId;
    try {
      const res = await fetch(`${CF_URL}/store-shopify-client-id?store_id=${encodeURIComponent(currentEneezamId || "")}`);
      const data = await res.json();
      if (data.error || !data.client_id) {
        setError(data.error || t("store.urlRequired"));
        return;
      }
      clientId = data.client_id;
    } catch (err) {
      setError(err.message);
      return;
    }
    const authUrl =
      `https://${cleanUrl}/admin/oauth/authorize` +
      `?client_id=${clientId}` +
      `&scope=${SCOPES}` +
      `&redirect_uri=${encodeURIComponent(REDIRECT_URI)}` +
      `&state=${encodeURIComponent(currentEneezamId || "")}`;
    // Actual DB-write (shopify_url set) OAuth callback (ShopifyCallback.jsx) mein hoti hai, is
    // component se navigate-away ho jane ke baad — is liye yahan connect-flow ke INITIATION
    // par hi log karte hain (yehi ek pakka signal hai jo is file ke scope mein milta hai)
    logActivity(storeId, "shopify_connected", { shopUrl: cleanUrl });
    window.location.href = authUrl;
  };

  // 500ms-debounced availability check as the user types the subdomain — mirrors the
  // worker's own validateSubdomain() reason codes, so the message shown here always matches
  // what the server would say.
  useEffect(() => {
    const value = nativeSubdomain.trim();
    if (!value) {
      setNativeAvailability(null);
      return;
    }
    setNativeAvailability({ checking: true });
    const timer = setTimeout(async () => {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        const res = await fetch(`${CF_URL}/check-subdomain-availability?subdomain=${encodeURIComponent(value)}`, {
          headers: { Authorization: `Bearer ${session?.access_token}` },
        });
        const data = await res.json();
        setNativeAvailability({ checking: false, available: !!data.available, reason: data.reason || null });
      } catch (err) {
        setNativeAvailability({ checking: false, available: false, reason: null, error: err.message });
      }
    }, 500);
    return () => clearTimeout(timer);
  }, [nativeSubdomain]);

  const subdomainReasonKey = {
    taken: "store.subdomainTaken",
    invalid_format: "store.subdomainInvalid",
    reserved: "store.subdomainReserved",
    too_short: "store.subdomainTooShort",
    too_long: "store.subdomainTooLong",
  };

  const handleCreateNativeStore = async () => {
    setNativeError("");
    if (!nativeAvailability?.available || !nativeStoreName.trim()) return;
    setNativeCreating(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch(`${CF_URL}/create-native-store`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session?.access_token}`,
        },
        body: JSON.stringify({ subdomain: nativeSubdomain.trim(), store_name: nativeStoreName.trim() }),
      });
      const data = await res.json();
      if (!data.success) {
        setNativeError(data.error || t("store.subdomainInvalid"));
        setNativeCreating(false);
        return;
      }
      setStores((prev) => [...prev, data.store]);
      logActivity(data.store.id, "native_store_created", { subdomain: data.store.subdomain });
      setShowNativeInput(false);
      setNativeSubdomain("");
      setNativeStoreName("");
      setNativeAvailability(null);
    } catch (err) {
      setNativeError(err.message);
    } finally {
      setNativeCreating(false);
    }
  };

  const handleCopy = async (key, value) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(""), 1500);
    } catch (err) {
      console.log("clipboard copy error:", err.message);
    }
  };

  // A store may register up to two domains: role 'primary' (serves real
  // content) and role 'alt' (optional, 301-redirects to the active primary).
  // Role is assigned server-side by /add-custom-domain based on what already
  // exists for the store — the frontend just points each slot's "Add" at
  // whichever slot is currently empty.
  const getDomainRow = (store, role) => (store.store_custom_domains || []).find((d) => d.role === role) || null;

  const handleAddCustomDomain = async (store, slotKey) => {
    const domain = (domainInputs[slotKey] || "").trim().toLowerCase();
    if (!domain) return;
    setDomainError((prev) => ({ ...prev, [slotKey]: "" }));
    setDomainBusy((prev) => ({ ...prev, [slotKey]: true }));
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch(`${CF_URL}/add-custom-domain`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session?.access_token}`,
        },
        body: JSON.stringify({ store_id: store.id, domain }),
      });
      const data = await res.json();
      if (!data.success) {
        setDomainError((prev) => ({ ...prev, [slotKey]: data.error || t("store.customDomainInvalid") }));
        return;
      }
      // the worker adds the www twin itself (www.brand.com -> brand.com); show its DNS record in the alt slot
      setDomainCname((prev) => ({ ...prev, [`${store.id}:${data.role}`]: data.cname_instructions, ...(data.www_domain ? { [`${store.id}:alt`]: (data.dns_records || [])[1] } : {}) }));
      setStores((prev) => prev.map((s) => (
        s.id === store.id
          ? { ...s, store_custom_domains: [...(s.store_custom_domains || []), { domain: data.domain, role: data.role, status: "pending" }, ...(data.www_domain ? [{ domain: data.www_domain, role: "alt", status: "pending" }] : [])] }
          : s
      )));
      if ((data.nameservers || []).length) setDomainInfo((prev) => ({ ...prev, [`${store.id}:${data.role}`]: { records: [], errors: [], nameservers: data.nameservers } }));
      setDomainInputs((prev) => ({ ...prev, [slotKey]: "" }));
      logActivity(store.id, "custom_domain_connected", { domain: data.domain, role: data.role });
    } catch (err) {
      setDomainError((prev) => ({ ...prev, [slotKey]: err.message }));
    } finally {
      setDomainBusy((prev) => ({ ...prev, [slotKey]: false }));
    }
  };

  const handleCheckCustomDomainStatus = async (store, role) => {
    const row = getDomainRow(store, role);
    if (!row) return;
    const slotKey = `${store.id}:${role}`;
    setDomainChecking((prev) => ({ ...prev, [slotKey]: true }));
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch(
        `${CF_URL}/check-custom-domain-status?store_id=${encodeURIComponent(store.id)}&domain=${encodeURIComponent(row.domain)}`,
        { headers: { Authorization: `Bearer ${session?.access_token}` } }
      );
      const data = await res.json();
      setDomainInfo((prev) => ({ ...prev, [slotKey]: { records: data.records || [], errors: data.errors || [], nameservers: data.nameservers || prev[slotKey]?.nameservers || [] } }));
      if (data.status) {
        setStores((prev) => prev.map((s) => (
          s.id === store.id
            ? { ...s, store_custom_domains: (s.store_custom_domains || []).map((d) => (d.role === role ? { ...d, status: data.status } : d)) }
            : s
        )));
      }
    } catch (err) {
      setDomainError((prev) => ({ ...prev, [slotKey]: err.message }));
    } finally {
      setDomainChecking((prev) => ({ ...prev, [slotKey]: false }));
    }
  };

  // pending domains are checked as soon as the page opens (and every 20 minutes by the server), so the merchant
  // sees the latest state and any TXT record Cloudflare still needs without pressing "Check status"
  useEffect(() => {
    for (const st of stores) for (const d of st.store_custom_domains || []) {
      const key = `${st.id}:${d.role}`;
      if (d.status !== "active" && !autoChecked.current.has(key)) { autoChecked.current.add(key); handleCheckCustomDomainStatus(st, d.role); }
    }
  }, [stores]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleRemoveCustomDomain = async (store, role) => {
    const row = getDomainRow(store, role);
    if (!row) return;
    const slotKey = `${store.id}:${role}`;
    if (!window.confirm(t("store.removeDomainConfirm"))) return;
    setDomainBusy((prev) => ({ ...prev, [slotKey]: true }));
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch(`${CF_URL}/remove-custom-domain`, {
        method: "DELETE",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session?.access_token}`,
        },
        body: JSON.stringify({ store_id: store.id, domain: row.domain }),
      });
      const data = await res.json();
      if (!data.success) {
        setDomainError((prev) => ({ ...prev, [slotKey]: data.error || t("store.customDomainInvalid") }));
        return;
      }
      setStores((prev) => prev.map((s) => (
        s.id === store.id
          ? { ...s, store_custom_domains: (s.store_custom_domains || []).filter((d) => d.role !== role) }
          : s
      )));
      setDomainCname((prev) => ({ ...prev, [slotKey]: null }));
      logActivity(store.id, "custom_domain_removed", { domain: row.domain, role });
    } catch (err) {
      setDomainError((prev) => ({ ...prev, [slotKey]: err.message }));
    } finally {
      setDomainBusy((prev) => ({ ...prev, [slotKey]: false }));
    }
  };

  const handleSetPrimaryDomain = async (store) => {
    const altRow = getDomainRow(store, "alt");
    if (!altRow) return;
    const slotKey = `${store.id}:makePrimary`;
    setDomainBusy((prev) => ({ ...prev, [slotKey]: true }));
    setDomainError((prev) => ({ ...prev, [slotKey]: "" }));
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch(`${CF_URL}/set-primary-domain`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session?.access_token}`,
        },
        body: JSON.stringify({ store_id: store.id, domain: altRow.domain }),
      });
      const data = await res.json();
      if (!data.success) {
        setDomainError((prev) => ({ ...prev, [slotKey]: data.error || t("store.customDomainInvalid") }));
        return;
      }
      setStores((prev) => prev.map((s) => {
        if (s.id !== store.id) return s;
        const domains = (s.store_custom_domains || []).map((d) => {
          if (d.role === "alt" && d.domain === altRow.domain) return { ...d, role: "primary" };
          if (d.role === "primary") return { ...d, role: "alt" };
          return d;
        });
        return { ...s, store_custom_domains: domains, custom_domain: altRow.domain };
      }));
      logActivity(store.id, "custom_domain_primary_changed", { domain: altRow.domain });
    } catch (err) {
      setDomainError((prev) => ({ ...prev, [slotKey]: err.message }));
    } finally {
      setDomainBusy((prev) => ({ ...prev, [slotKey]: false }));
    }
  };

  // Per-store debounced availability check for the "Enable Native Storefront" flow —
  // same reason-code mapping/UX as the top-level Create Native Store flow, just keyed
  // by store id since this can run on multiple store cards at once.
  const handleEnableNativeSubdomainChange = (storeId, rawValue) => {
    const value = rawValue.toLowerCase();
    setEnableNativeInputs((prev) => ({ ...prev, [storeId]: value }));
    if (enableNativeTimers.current[storeId]) clearTimeout(enableNativeTimers.current[storeId]);

    const trimmed = value.trim();
    if (!trimmed) {
      setEnableNativeAvailability((prev) => ({ ...prev, [storeId]: null }));
      return;
    }
    setEnableNativeAvailability((prev) => ({ ...prev, [storeId]: { checking: true } }));
    enableNativeTimers.current[storeId] = setTimeout(async () => {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        const res = await fetch(`${CF_URL}/check-subdomain-availability?subdomain=${encodeURIComponent(trimmed)}`, {
          headers: { Authorization: `Bearer ${session?.access_token}` },
        });
        const data = await res.json();
        setEnableNativeAvailability((prev) => ({ ...prev, [storeId]: { checking: false, available: !!data.available, reason: data.reason || null } }));
      } catch (err) {
        setEnableNativeAvailability((prev) => ({ ...prev, [storeId]: { checking: false, available: false, reason: null, error: err.message } }));
      }
    }, 500);
  };

  const handleEnableNativeStorefront = async (store) => {
    const availability = enableNativeAvailability[store.id];
    const subdomain = (enableNativeInputs[store.id] || "").trim();
    if (!availability?.available || !subdomain) return;
    setEnableNativeError((prev) => ({ ...prev, [store.id]: "" }));
    setEnableNativeBusy((prev) => ({ ...prev, [store.id]: true }));
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch(`${CF_URL}/enable-native-storefront`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session?.access_token}`,
        },
        body: JSON.stringify({ store_id: store.id, subdomain }),
      });
      const data = await res.json();
      if (!data.success) {
        setEnableNativeError((prev) => ({ ...prev, [store.id]: data.error || t("store.subdomainInvalid") }));
        return;
      }
      setStores((prev) => prev.map((s) => (
        s.id === store.id ? { ...s, subdomain: data.subdomain, ...(data.platform ? { platform: data.platform } : {}) } : s
      )));
      logActivity(store.id, "native_storefront_enabled", { subdomain: data.subdomain });
      setShowEnableNativeInput((prev) => ({ ...prev, [store.id]: false }));
      setEnableNativeInputs((prev) => ({ ...prev, [store.id]: "" }));
      setEnableNativeAvailability((prev) => ({ ...prev, [store.id]: null }));
    } catch (err) {
      setEnableNativeError((prev) => ({ ...prev, [store.id]: err.message }));
    } finally {
      setEnableNativeBusy((prev) => ({ ...prev, [store.id]: false }));
    }
  };

  const handleTogglePlatform = async (store, newPlatform) => {
    const confirmKey = newPlatform === "shopify" ? "store.toggleConfirmToShopify" : "store.toggleConfirmToNative";
    if (!window.confirm(t(confirmKey))) return;
    setToggleError((prev) => ({ ...prev, [store.id]: "" }));
    setToggleBusy((prev) => ({ ...prev, [store.id]: true }));
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch(`${CF_URL}/toggle-store-platform`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session?.access_token}`,
        },
        body: JSON.stringify({ store_id: store.id, platform: newPlatform }),
      });
      const data = await res.json();
      if (!data.success) {
        setToggleError((prev) => ({ ...prev, [store.id]: data.error || t("store.toggleFailed") }));
        return;
      }
      setStores((prev) => prev.map((s) => (
        s.id === store.id ? { ...s, platform: data.platform } : s
      )));
      logActivity(store.id, "store_platform_toggled", { platform: data.platform });
    } catch (err) {
      setToggleError((prev) => ({ ...prev, [store.id]: err.message }));
    } finally {
      setToggleBusy((prev) => ({ ...prev, [store.id]: false }));
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm(t("store.deleteConfirm"))) return;
    const store = stores.find((s) => s.id === id);
    await supabase.from("stores").delete().eq("id", id);
    logActivity(id, "shopify_disconnected", { shopUrl: store?.shopify_url });
    fetchStores();
  };

  // Refreshes the "X orders cached" chip once a store's sync transitions from syncing to
  // not-syncing (completed or failed) — the sync loop itself now lives in SyncContext, which
  // doesn't know about this UI-only cache-count display, so this watches syncMap reactively
  // instead of being called directly at the end of a sync function.
  const prevSyncingRef = useRef({});
  useEffect(() => {
    stores.forEach((store) => {
      const wasSyncing = prevSyncingRef.current[store.id];
      const isSyncing = !!syncMap[store.id]?.syncing;
      if (wasSyncing && !isSyncing) fetchCacheCount(store.id);
      prevSyncingRef.current[store.id] = isSyncing;
    });
  }, [syncMap, stores]);

  return (
    <div style={{ padding: isMobile ? "1rem" : "2rem", maxWidth: 800, margin: "0 auto" }}>

      {/* Header */}
      <div style={{ marginBottom: "2rem" }}>
        <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700, color: "var(--ne-text)", display: "flex", alignItems: "center", gap: 10 }}>
          <Icon name="link" size={19} /> {mode === "domains" ? t("settings.domains") : t("store.title")}
        </h1>
        <p style={{ margin: "4px 0 0", fontSize: 14, color: "var(--ne-muted)" }}>
          {mode === "domains" ? t("settings.domainsSubtitle") : t("store.subtitle")}
        </p>
      </div>

      {/* Add New Store Button - sirf tab dikhana jab abhi tak Shopify connect nahi hua,
          ya jab existing (abhi-tak-not-connected) store-card ke "Connect Shopify"
          button se showInput explicitly true kiya gaya ho */}
      {mode !== "domains" && (stores.length === 0 || showInput) && !loading && (
        !showInput ? (
          <button
            onClick={() => setShowInput(true)}
            style={{
              width: "100%",
              padding: "16px",
              background: "var(--ne-grad)",
              color: "#fff",
              border: "none",
              borderRadius: 14,
              fontSize: 16,
              fontWeight: 700,
              cursor: "pointer",
              marginBottom: "1.5rem",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 10,
              boxShadow: "0 6px 20px rgba(92,124,250,.25)",
            }}
          >
            <Icon name="shop" size={20} />
            {t("store.loginWithShopify")}
          </button>
        ) : (
          <div style={{
            background: "var(--ne-surface-2)",
            border: "1px solid var(--ne-border)",
            borderRadius: 14,
            padding: "1.5rem",
            marginBottom: "1.5rem",
          }}>
            <h2 style={{ margin: "0 0 1rem", fontSize: 16, color: "var(--ne-text)", fontWeight: 700 }}>
              {t("store.enterUrl")}
            </h2>
            <div style={{ display: "flex", flexDirection: isMobile ? "column" : "row", gap: 10 }}>
              <input
                type="text"
                placeholder="yourstore.myshopify.com"
                value={shopUrl}
                onChange={(e) => setShopUrl(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleConnect()}
                style={{
                  flex: 1,
                  padding: "10px 14px",
                  borderRadius: 9,
                  border: "1px solid var(--ne-border)",
                  background: "var(--ne-bg)",
                  color: "var(--ne-text)",
                  fontSize: 14,
                }}
              />
              <button
                onClick={() => handleConnect()}
                style={{
                  background: "var(--ne-grad)",
                  color: "#fff",
                  border: "none",
                  borderRadius: 9,
                  padding: "10px 20px",
                  fontSize: 14,
                  fontWeight: 700,
                  cursor: "pointer",
                  whiteSpace: "nowrap",
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                }}
              >
                <Icon name="link" size={13} /> {t("store.connect")}
              </button>
              <button
                onClick={() => { setShowInput(false); setError(""); }}
                style={{
                  background: "var(--ne-surface)",
                  border: "1px solid var(--ne-border)",
                  color: "var(--ne-text)",
                  borderRadius: 9,
                  padding: "10px 14px",
                  fontSize: 14,
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Icon name="close" size={13} />
              </button>
            </div>
            {error && (
              <p style={{ color: "var(--ne-danger)", fontSize: 13, marginTop: 8 }}>{error}</p>
            )}
            <p style={{ fontSize: 12, color: "var(--ne-muted-2)", marginTop: 8 }}>
              {t("store.connectHint")}
            </p>
          </div>
        )
      )}

      {/* Create Native Store — additive alongside Connect Shopify, never replacing it */}
      {/* one native store per account: once a store has its eneezam.com subdomain, it is managed below */}
      {/* a new native store only when there is no store yet; an existing (Shopify) store gets its eneezam.com
          address from its own card below, which turns it into a native store too */}
      {mode !== "shopify" && !loading && !showNativeInput && stores.length === 0 && (
        <button
          onClick={() => setShowNativeInput(true)}
          style={{
            width: "100%",
            padding: "14px",
            background: "var(--ne-surface-2)",
            color: "var(--ne-text)",
            border: "1px dashed var(--ne-border)",
            borderRadius: 14,
            fontSize: 15,
            fontWeight: 700,
            cursor: "pointer",
            marginBottom: "1.5rem",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 10,
          }}
        >
          <Icon name="shop" size={18} />
          {t("store.createNativeStoreButton")}
        </button>
      )}

      {mode !== "shopify" && showNativeInput && (
        <div style={{
          background: "var(--ne-surface-2)",
          border: "1px solid var(--ne-border)",
          borderRadius: 14,
          padding: "1.5rem",
          marginBottom: "1.5rem",
        }}>
          <h2 style={{ margin: "0 0 1rem", fontSize: 16, color: "var(--ne-text)", fontWeight: 700 }}>
            {t("store.createNativeStoreTitle")}
          </h2>

          <div style={{ marginBottom: 10 }}>
            <input
              type="text"
              placeholder={t("store.storeNamePlaceholder")}
              value={nativeStoreName}
              onChange={(e) => setNativeStoreName(e.target.value)}
              style={{
                width: "100%",
                padding: "10px 14px",
                borderRadius: 9,
                border: "1px solid var(--ne-border)",
                background: "var(--ne-bg)",
                color: "var(--ne-text)",
                fontSize: 14,
                boxSizing: "border-box",
              }}
            />
          </div>

          <div style={{ display: "flex", flexDirection: isMobile ? "column" : "row", gap: 10, alignItems: isMobile ? "stretch" : "center" }}>
            <input
              type="text"
              placeholder={t("store.subdomainPlaceholder")}
              value={nativeSubdomain}
              onChange={(e) => setNativeSubdomain(e.target.value.toLowerCase())}
              style={{
                flex: 1,
                padding: "10px 14px",
                borderRadius: 9,
                border: "1px solid var(--ne-border)",
                background: "var(--ne-bg)",
                color: "var(--ne-text)",
                fontSize: 14,
              }}
            />
            <span style={{ fontSize: 13, color: "var(--ne-muted)", whiteSpace: "nowrap" }}>
              .eneezam.com
            </span>
          </div>

          {nativeSubdomain.trim() && (
            <p style={{
              fontSize: 12.5, marginTop: 8, display: "flex", alignItems: "center", gap: 6,
              color: nativeAvailability?.checking
                ? "var(--ne-muted)"
                : nativeAvailability?.available
                  ? "var(--ne-success)"
                  : "var(--ne-danger)",
            }}>
              {nativeAvailability?.checking ? (
                <>{t("store.subdomainChecking")}</>
              ) : nativeAvailability?.available ? (
                <><Icon name="check" size={11} /> {t("store.subdomainAvailable")}</>
              ) : (
                <><Icon name="error" size={11} /> {t(subdomainReasonKey[nativeAvailability?.reason] || "store.subdomainInvalid")}</>
              )}
            </p>
          )}

          <div style={{ display: "flex", gap: 10, marginTop: 12 }}>
            <button
              onClick={handleCreateNativeStore}
              disabled={!nativeAvailability?.available || !nativeStoreName.trim() || nativeCreating}
              style={{
                background: (!nativeAvailability?.available || !nativeStoreName.trim() || nativeCreating) ? "var(--ne-border)" : "var(--ne-grad)",
                color: "#fff",
                border: "none",
                borderRadius: 9,
                padding: "10px 20px",
                fontSize: 14,
                fontWeight: 700,
                cursor: (!nativeAvailability?.available || !nativeStoreName.trim() || nativeCreating) ? "not-allowed" : "pointer",
                display: "flex",
                alignItems: "center",
                gap: 6,
              }}
            >
              <Icon name="shop" size={13} /> {nativeCreating ? t("store.creatingNativeStore") : t("store.createNativeStore")}
            </button>
            <button
              onClick={() => { setShowNativeInput(false); setNativeError(""); setNativeSubdomain(""); setNativeStoreName(""); setNativeAvailability(null); }}
              style={{
                background: "var(--ne-surface)",
                border: "1px solid var(--ne-border)",
                color: "var(--ne-text)",
                borderRadius: 9,
                padding: "10px 14px",
                fontSize: 14,
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Icon name="close" size={13} />
            </button>
          </div>

          {nativeError && (
            <p style={{ color: "var(--ne-danger)", fontSize: 13, marginTop: 8 }}>{nativeError}</p>
          )}
        </div>
      )}

      {/* Connected Store */}
      <h2 style={{ fontSize: 15, color: "var(--ne-muted)", marginBottom: 12, fontWeight: 600 }}>
        {t("store.yourStore")}
      </h2>

      {loading ? (
        <div style={{ textAlign: "center", padding: "2rem", color: "var(--ne-muted)" }}>
          {t("store.loading")}
        </div>
      ) : stores.length === 0 ? (
        <div style={{
          textAlign: "center", padding: "3rem",
          background: "var(--ne-surface-2)", border: "1px solid var(--ne-border)", borderRadius: 14, color: "var(--ne-muted)",
        }}>
          <p style={{ margin: 0, fontSize: 14 }}>{t("store.noStoreConnected")}</p>
        </div>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 12 }}>
          {stores.map((store) => {
          const syncEntry = syncMap[store.id] || {};
          const syncPct = syncEntry.totalCount ? Math.round((syncEntry.syncedCount / syncEntry.totalCount) * 100) : null;
          return (
            <div key={store.id} style={{
              background: "var(--ne-surface-2)",
              border: "1px solid var(--ne-border)",
              borderRadius: 14,
              padding: "1rem 1.25rem",
              boxShadow: "var(--ne-shadow-card, 0 2px 8px rgba(0,0,0,.18))",
            }}>
              <div style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between", flexWrap: "wrap", gap: 10,
                marginBottom: 12,
              }}>
                <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                  <div style={{
                    width: 44, height: 44, borderRadius: 12,
                    background: "var(--ne-surface)", display: "flex",
                    alignItems: "center", justifyContent: "center",
                    border: "1px solid var(--ne-border)"
                  }}>
                    <Icon name="shop" size={20} />
                  </div>
                  <div>
                    <p style={{ margin: 0, fontWeight: 700, fontSize: 15, color: "var(--ne-text)" }}>
                      {store.store_name}
                    </p>
                    <p style={{ margin: "2px 0 0", fontSize: 12, fontWeight: 600, color: "var(--ne-accent)" }}>
                      {store.eneezam_id || "—"}
                    </p>
                    <p style={{ margin: "2px 0 0", fontSize: 12, color: "var(--ne-muted-2)" }}>
                      {mode === "domains"
                        ? (store.subdomain ? `${store.subdomain}.eneezam.com` : "No eneezam.com address yet")
                        : store.platform === "native"
                          ? `${store.subdomain}.eneezam.com`
                          : (store.shopify_url || t("store.notConnectedYet"))}
                    </p>
                  </div>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  {store.shopify_url && store.subdomain ? (
                    <div style={{ display: "inline-flex", border: "1px solid var(--ne-border)", borderRadius: 20, overflow: "hidden" }}>
                      <button
                        onClick={() => store.platform !== "shopify" && handleTogglePlatform(store, "shopify")}
                        disabled={toggleBusy[store.id]}
                        style={{
                          border: "none", padding: "5px 12px", fontSize: 11, fontWeight: 700,
                          cursor: toggleBusy[store.id] ? "not-allowed" : "pointer",
                          background: store.platform === "shopify" ? "var(--ne-grad)" : "transparent",
                          color: store.platform === "shopify" ? "#fff" : "var(--ne-muted)",
                        }}
                      >
                        {t("store.toggleToShopify")}
                      </button>
                      <button
                        onClick={() => store.platform !== "native" && handleTogglePlatform(store, "native")}
                        disabled={toggleBusy[store.id]}
                        style={{
                          border: "none", padding: "5px 12px", fontSize: 11, fontWeight: 700,
                          cursor: toggleBusy[store.id] ? "not-allowed" : "pointer",
                          background: store.platform === "native" ? "var(--ne-grad)" : "transparent",
                          color: store.platform === "native" ? "#fff" : "var(--ne-muted)",
                        }}
                      >
                        {t("store.toggleToNative")}
                      </button>
                    </div>
                  ) : store.platform === "native" ? (
                    <span style={{
                      fontSize: 11, padding: "4px 12px",
                      background: "var(--ne-success-soft)", color: "var(--ne-success)",
                      borderRadius: 20, fontWeight: 700, display: "inline-flex", alignItems: "center", gap: 5,
                    }}>
                      <Icon name="shop" size={10} /> {t("store.platformNative")}
                    </span>
                  ) : mode === "domains" ? null : store.shopify_url ? (
                    <>
                      <span style={{
                        fontSize: 11, padding: "4px 12px",
                        background: "var(--ne-success-soft)", color: "var(--ne-success)",
                        borderRadius: 20, fontWeight: 700, display: "inline-flex", alignItems: "center", gap: 5,
                      }}>
                        <Icon name="check" size={10} /> {t("store.connected")}
                      </span>
                      <button
                        onClick={() => handleConnect(store.shopify_url)}
                        style={{
                          background: "transparent", color: "var(--ne-text)", border: "1px solid var(--ne-border)",
                          borderRadius: 20, padding: "4px 12px", fontSize: 11, fontWeight: 700, cursor: "pointer",
                          display: "inline-flex", alignItems: "center", gap: 5, whiteSpace: "nowrap",
                        }}
                      >
                        <Icon name="refresh" size={10} /> {t("store.reconnect")}
                      </button>
                    </>
                  ) : (
                    <>
                      <span style={{
                        fontSize: 11, padding: "4px 12px",
                        background: "var(--ne-warning-soft)", color: "var(--ne-warning)",
                        borderRadius: 20, fontWeight: 700, display: "inline-flex", alignItems: "center", gap: 5,
                      }}>
                        <Icon name="pending" size={10} /> {t("store.notConnected")}
                      </span>
                      <button
                        onClick={() => setShowInput(true)}
                        style={{
                          background: "var(--ne-grad)", color: "#fff", border: "none", borderRadius: 9,
                          padding: "6px 14px", fontSize: 12, fontWeight: 700, cursor: "pointer",
                          display: "inline-flex", alignItems: "center", gap: 6, whiteSpace: "nowrap",
                        }}
                      >
                        <Icon name="shop" size={12} /> {t("store.connectShopifyButton")}
                      </button>
                    </>
                  )}
                </div>
              </div>

              {toggleError[store.id] && (
                <p style={{ color: "var(--ne-danger)", fontSize: 12, marginBottom: 10, display: "flex", alignItems: "center", gap: 6 }}>
                  <Icon name="error" size={12} /> {toggleError[store.id]}
                </p>
              )}

              {/* CARD A — Shopify Connection: shown whenever shopify_url exists, regardless
                  of which platform is currently active */}
              {mode !== "domains" && store.shopify_url && (
                <div style={{
                  background: "var(--ne-surface)",
                  border: "1px solid var(--ne-border)",
                  borderRadius: 10,
                  padding: "12px 14px",
                  marginBottom: 12,
                }}>
                  <p style={{ margin: "0 0 10px", fontSize: 13, fontWeight: 700, color: "var(--ne-text)" }}>
                    {t("store.shopifyConnectionHeading")}
                  </p>

                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap", marginBottom: 10 }}>
                    <span style={{ fontSize: 13, color: "var(--ne-text)" }}>{store.shopify_url}</span>
                    <button
                      onClick={() => handleConnect(store.shopify_url)}
                      style={{
                        background: "transparent", color: "var(--ne-text)", border: "1px solid var(--ne-border)",
                        borderRadius: 20, padding: "4px 12px", fontSize: 11, fontWeight: 700, cursor: "pointer",
                        display: "inline-flex", alignItems: "center", gap: 5, whiteSpace: "nowrap",
                      }}
                    >
                      <Icon name="refresh" size={10} /> {t("store.reconnect")}
                    </button>
                  </div>

                  <div style={{
                    display: "flex",
                    flexDirection: isMobile ? "column" : "row",
                    alignItems: isMobile ? "flex-start" : "center",
                    justifyContent: "space-between",
                    gap: isMobile ? 10 : 0,
                  }}>
                    <div style={{ fontSize: 13, color: "var(--ne-muted)", display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                      <Icon name="database" size={13} /> <strong style={{ color: "var(--ne-text)" }}>{cacheCounts[store.id] ?? "..."}</strong> {t("store.ordersCached")}
                      {syncEntry.syncing && (
                        <span style={{ color: "var(--ne-accent)", marginLeft: 10, fontWeight: 600, display: "inline-flex", alignItems: "center", gap: 5 }}>
                          <Icon name="pending" size={11} /> {t("store.syncing")} {syncEntry.syncedCount?.toLocaleString() ?? 0}
                          {syncEntry.totalCount ? ` / ${syncEntry.totalCount.toLocaleString()} (${syncPct}%)` : ""}
                        </span>
                      )}
                    </div>
                    {store.platform === "native" ? (
                      <span style={{ fontSize: 12, color: "var(--ne-muted)", fontStyle: "italic", whiteSpace: "nowrap" }}>
                        {t("store.shopifyPausedNote")}
                      </span>
                    ) : (
                      <button
                        onClick={() => startSync(store)}
                        disabled={syncEntry.syncing}
                        style={{
                          background: syncEntry.syncing ? "var(--ne-border)" : "var(--ne-grad)",
                          color: "#fff",
                          border: "none",
                          borderRadius: 9,
                          padding: "8px 16px",
                          fontSize: 13,
                          fontWeight: 700,
                          cursor: syncEntry.syncing ? "not-allowed" : "pointer",
                          whiteSpace: "nowrap",
                          display: "flex",
                          alignItems: "center",
                          gap: 6,
                        }}
                      >
                        {syncEntry.syncing ? t("store.syncing") : (<><Icon name="refresh" size={13} /> {t("store.syncOrders")}</>)}
                      </button>
                    )}
                  </div>
                  {syncEntry.error && !syncEntry.syncing && (
                    <p style={{ color: "var(--ne-danger)", fontSize: 12, marginTop: 8, display: "flex", alignItems: "center", gap: 6 }}>
                      <Icon name="error" size={12} /> {syncEntry.error}
                    </p>
                  )}
                </div>
              )}

              {/* CARD B — Native Storefront: the enable-flow for a Shopify store with no
                  subdomain yet, or the subdomain + custom-domain UI once one exists. Always
                  rendered when there's a native-capable context — i.e. whenever shopify_url
                  is missing (pure/native-created store) or a subdomain can still be added. */}
              {mode !== "shopify" && (
              <div style={{
                background: "var(--ne-surface)",
                border: "1px solid var(--ne-border)",
                borderRadius: 10,
                padding: "12px 14px",
                marginBottom: 12,
              }}>
                <p style={{ margin: "0 0 10px", fontSize: 13, fontWeight: 700, color: "var(--ne-text)" }}>
                  {t("store.nativeStorefrontHeading")}
                </p>

                {/* Enable Native Storefront — additive, for an existing Shopify store that
                    doesn't have a subdomain yet (never creates a new store, just reserves a
                    subdomain on this one) */}
                {store.platform === "shopify" && !store.subdomain && mode === "domains" && (
                  <p style={{ margin: "0 0 10px", fontSize: 12.5, color: "var(--ne-muted)" }}>Choose your free eneezam.com address. Your eNeezam storefront is created on it right away; after that you can switch your store between Shopify and eNeezam, and connect your own domain.</p>
                )}
                {store.platform === "shopify" && !store.subdomain && (
                  !(mode === "domains" || showEnableNativeInput[store.id]) ? (
                    <button
                      onClick={() => setShowEnableNativeInput((prev) => ({ ...prev, [store.id]: true }))}
                      style={{
                        background: "var(--ne-bg)", color: "var(--ne-text)", border: "1px dashed var(--ne-border)",
                        borderRadius: 9, padding: "10px 14px", fontSize: 13, fontWeight: 700, cursor: "pointer",
                        width: "100%", display: "flex", alignItems: "center", justifyContent: "center", gap: 8,
                      }}
                    >
                      <Icon name="shop" size={14} /> {t("store.enableNativeStorefront")}
                    </button>
                  ) : (
                    <div>
                      <div style={{ display: "flex", flexDirection: isMobile ? "column" : "row", gap: 10, alignItems: isMobile ? "stretch" : "center" }}>
                        <input
                          type="text"
                          placeholder={t("store.subdomainPlaceholder")}
                          value={enableNativeInputs[store.id] || ""}
                          onChange={(e) => handleEnableNativeSubdomainChange(store.id, e.target.value)}
                          style={{
                            flex: 1, padding: "10px 14px", borderRadius: 9,
                            border: "1px solid var(--ne-border)", background: "var(--ne-bg)",
                            color: "var(--ne-text)", fontSize: 14,
                          }}
                        />
                        <span style={{ fontSize: 13, color: "var(--ne-muted)", whiteSpace: "nowrap" }}>.eneezam.com</span>
                        <button
                          onClick={() => handleEnableNativeStorefront(store)}
                          disabled={!enableNativeAvailability[store.id]?.available || enableNativeBusy[store.id]}
                          style={{
                            background: (!enableNativeAvailability[store.id]?.available || enableNativeBusy[store.id]) ? "var(--ne-border)" : "var(--ne-grad)",
                            color: "#fff", border: "none", borderRadius: 9, padding: "10px 16px",
                            fontSize: 13, fontWeight: 700, whiteSpace: "nowrap",
                            cursor: (!enableNativeAvailability[store.id]?.available || enableNativeBusy[store.id]) ? "not-allowed" : "pointer",
                          }}
                        >
                          {enableNativeBusy[store.id] ? t("store.creatingNativeStore") : t("store.createAddress")}
                        </button>
                        {mode !== "domains" && <button
                          onClick={() => setShowEnableNativeInput((prev) => ({ ...prev, [store.id]: false }))}
                          style={{
                            background: "transparent", border: "1px solid var(--ne-border)", color: "var(--ne-text)",
                            borderRadius: 9, padding: "10px 14px", fontSize: 14, cursor: "pointer",
                          }}
                        >
                          <Icon name="close" size={13} />
                        </button>}
                      </div>
                      {(enableNativeInputs[store.id] || "").trim() && (
                        <p style={{
                          fontSize: 12.5, marginTop: 8, display: "flex", alignItems: "center", gap: 6,
                          color: enableNativeAvailability[store.id]?.checking
                            ? "var(--ne-muted)"
                            : enableNativeAvailability[store.id]?.available
                              ? "var(--ne-success)"
                              : "var(--ne-danger)",
                        }}>
                          {enableNativeAvailability[store.id]?.checking ? (
                            <>{t("store.subdomainChecking")}</>
                          ) : enableNativeAvailability[store.id]?.available ? (
                            <><Icon name="check" size={11} /> {t("store.subdomainAvailable")}</>
                          ) : (
                            <><Icon name="error" size={11} /> {t(subdomainReasonKey[enableNativeAvailability[store.id]?.reason] || "store.subdomainInvalid")}</>
                          )}
                        </p>
                      )}
                      {enableNativeError[store.id] && (
                        <p style={{ color: "var(--ne-danger)", fontSize: 13, marginTop: 8 }}>{enableNativeError[store.id]}</p>
                      )}
                    </div>
                  )
                )}

                {/* Subdomain + custom domain connect — shown whenever the store HAS a
                    subdomain (regardless of whether it's the currently active platform),
                    muted with a paused note when platform !== 'native'. Rendered directly
                    inside Card B (no further nested bordered box) to read as one card. */}
                {!!store.subdomain && (
                  <div style={{ opacity: store.platform === "native" ? 1 : 0.6 }}>
                    <p style={{ margin: "0 0 4px", fontSize: 13, fontWeight: 700, color: "var(--ne-text)" }}>
                      {store.subdomain}.eneezam.com
                    </p>
                    {store.platform !== "native" && (
                      <p style={{ margin: "0 0 10px", fontSize: 12, color: "var(--ne-muted)" }}>
                        {t("store.nativePausedNote")}
                      </p>
                    )}
                    <p style={{ margin: "10px 0 10px", fontSize: 13, fontWeight: 700, color: "var(--ne-text)" }}>
                      {t("store.customDomainTitle")}
                    </p>

                    {["primary", "alt"].map((role) => {
                      const row = getDomainRow(store, role);
                      const slotKey = `${store.id}:${role}`;
                      const label = role === "primary" ? t("store.primaryDomainLabel") : t("store.altDomainLabel");
                      // The alt slot's "add" input only shows once a primary exists —
                      // it's an optional second domain, not a required pair.
                      if (!row && role === "alt" && !getDomainRow(store, "primary")) return null;

                      return (
                        <div key={role} style={{ marginBottom: 14 }}>
                          <p style={{ margin: "0 0 6px", fontSize: 12, fontWeight: 700, color: "var(--ne-muted)" }}>
                            {label}
                          </p>

                          {!row ? (
                            <div style={{ display: "flex", flexDirection: isMobile ? "column" : "row", gap: 10 }}>
                              <input
                                type="text"
                                placeholder={t("store.customDomainPlaceholder")}
                                value={domainInputs[slotKey] || ""}
                                onChange={(e) => setDomainInputs((prev) => ({ ...prev, [slotKey]: e.target.value.trim() }))}
                                style={{
                                  flex: 1, padding: "10px 14px", borderRadius: 9,
                                  border: "1px solid var(--ne-border)", background: "var(--ne-bg)",
                                  color: "var(--ne-text)", fontSize: 14,
                                }}
                              />
                              <button
                                onClick={() => handleAddCustomDomain(store, slotKey)}
                                disabled={!(domainInputs[slotKey] || "").trim() || domainBusy[slotKey]}
                                style={{
                                  background: (!(domainInputs[slotKey] || "").trim() || domainBusy[slotKey]) ? "var(--ne-border)" : "var(--ne-grad)",
                                  color: "#fff",
                                  border: "none",
                                  borderRadius: 9,
                                  padding: "10px 16px",
                                  fontSize: 13,
                                  fontWeight: 700,
                                  cursor: (!(domainInputs[slotKey] || "").trim() || domainBusy[slotKey]) ? "not-allowed" : "pointer",
                                  whiteSpace: "nowrap",
                                  display: "flex",
                                  alignItems: "center",
                                  gap: 6,
                                }}
                              >
                                <Icon name="link" size={13} />
                                {domainBusy[slotKey] ? t("store.customDomainConnecting") : t("store.connectDomainButton")}
                              </button>
                            </div>
                          ) : (
                            <div>
                              <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                                <span style={{ fontSize: 13, color: "var(--ne-text)", fontWeight: 600 }}>
                                  {row.domain}
                                </span>
                                {row.status === "active" ? (
                                  <span style={{
                                    fontSize: 11, padding: "3px 10px",
                                    background: "var(--ne-success-soft)", color: "var(--ne-success)",
                                    borderRadius: 20, fontWeight: 700,
                                  }}>
                                    {t("store.customDomainActive")}
                                  </span>
                                ) : row.status === "error" ? (
                                  <span style={{
                                    fontSize: 11, padding: "3px 10px",
                                    background: "var(--ne-danger-soft)", color: "var(--ne-danger)",
                                    borderRadius: 20, fontWeight: 700,
                                  }}>
                                    {t("store.customDomainError")}
                                  </span>
                                ) : (
                                  <span style={{
                                    fontSize: 11, padding: "3px 10px",
                                    background: "var(--ne-warning-soft)", color: "var(--ne-warning)",
                                    borderRadius: 20, fontWeight: 700,
                                  }}>
                                    {t("store.customDomainPending")}
                                  </span>
                                )}
                              </div>
                              <div style={{ display: "flex", gap: 10, marginTop: 10, flexWrap: "wrap" }}>
                                <button
                                  onClick={() => handleCheckCustomDomainStatus(store, role)}
                                  disabled={domainChecking[slotKey]}
                                  style={{
                                    background: "transparent", color: "var(--ne-text)", border: "1px solid var(--ne-border)",
                                    borderRadius: 9, padding: "6px 14px", fontSize: 12, fontWeight: 700,
                                    cursor: domainChecking[slotKey] ? "not-allowed" : "pointer",
                                    display: "inline-flex", alignItems: "center", gap: 6,
                                  }}
                                >
                                  <Icon name="refresh" size={11} />
                                  {domainChecking[slotKey] ? t("store.checkingStatus") : t("store.checkStatusButton")}
                                </button>
                                <button
                                  onClick={() => handleRemoveCustomDomain(store, role)}
                                  disabled={domainBusy[slotKey]}
                                  style={{
                                    background: "transparent", color: "var(--ne-danger)", border: "1px solid var(--ne-border)",
                                    borderRadius: 9, padding: "6px 14px", fontSize: 12, fontWeight: 700,
                                    cursor: domainBusy[slotKey] ? "not-allowed" : "pointer",
                                  }}
                                >
                                  {t("store.removeDomainButton")}
                                </button>
                                {role === "alt" && (
                                  <button
                                    onClick={() => handleSetPrimaryDomain(store)}
                                    disabled={domainBusy[`${store.id}:makePrimary`]}
                                    style={{
                                      background: "transparent", color: "var(--ne-text)", border: "1px solid var(--ne-border)",
                                      borderRadius: 9, padding: "6px 14px", fontSize: 12, fontWeight: 700,
                                      cursor: domainBusy[`${store.id}:makePrimary`] ? "not-allowed" : "pointer",
                                      display: "inline-flex", alignItems: "center", gap: 6,
                                    }}
                                  >
                                    <Icon name="sparkle" size={11} />
                                    {domainBusy[`${store.id}:makePrimary`] ? t("store.settingPrimary") : t("store.makePrimaryButton")}
                                  </button>
                                )}
                              </div>

                              {row.status !== "active" && (() => {
                                // DNS records for this domain, always visible while it is not active (also after a reload)
                                const d = row.domain;
                                const labels = d.split(".");
                                const apex = labels.length === 2 || (labels.length === 3 && /^(com|net|org|edu|gov|co)\.(pk|uk|in|ae|sa|au|nz)$/.test(labels.slice(1).join(".")));
                                const name = d.startsWith("www.") ? "www" : apex ? "@" : labels[0];
                                const main = [{ type: "CNAME", name, target: dnsTargets.cname || "custom.eneezam.com" }];
                                const alt = name === "@" ? (dnsTargets.a || []).map((ip) => ({ type: "A", name: "@", target: ip })) : [];
                                // one DNS record per row: Type | Name [Copy] | Value [Copy] — name on one line, value aligned under its header
                                const COLS = isMobile ? "52px 1fr" : "52px 250px 1fr";
                                const copyBtn = (key, text) => (
                                  <button onClick={() => handleCopy(key, text)} style={{ flexShrink: 0, background: "transparent", border: "1px solid var(--ne-border)", color: "var(--ne-text)", borderRadius: 6, padding: "2px 8px", fontSize: 11, cursor: "pointer" }}>
                                    {copiedKey === key ? t("store.copiedLabel") : t("store.copyButton")}
                                  </button>
                                );
                                const cell = { display: "flex", alignItems: "center", gap: 6, minWidth: 0 };
                                const code = { fontSize: 12, background: "var(--ne-bg)", padding: "3px 8px", borderRadius: 6 };
                                const recRow = (r, i, group) => {
                                  const copyKey = `${slotKey}-${group}-${i}`;
                                  return (
                                    <div key={copyKey} style={{ display: "grid", gridTemplateColumns: COLS, gap: 10, alignItems: "center", marginBottom: 8 }}>
                                      <code style={{ fontSize: 12, fontWeight: 700 }}>{r.type}</code>
                                      <div style={cell}><code style={{ ...code, whiteSpace: "nowrap" }}>{r.name}</code>{copyBtn(`${copyKey}-n`, r.name)}</div>
                                      <div style={{ ...cell, gridColumn: isMobile ? "1 / -1" : undefined }}><code style={{ ...code, flex: 1, overflowWrap: "anywhere" }}>{r.target}</code>{copyBtn(`${copyKey}-v`, r.target)}</div>
                                    </div>
                                  );
                                };
                                const base = d.replace(/^www\./, "");
                                // root domains: we host their DNS (created automatically when the domain was added), so the
                                // merchant only switches two nameservers; www rides along with the root domain
                                const rootRow = (store.store_custom_domains || []).find((x) => x.domain === base);
                                const ns = rootRow ? (domainInfo[`${store.id}:${rootRow.role}`]?.nameservers || []) : [];
                                if (ns.length && rootRow.domain !== row.domain) {
                                  return <p style={{ margin: "10px 0 0", fontSize: 12, color: "var(--ne-muted)" }}>Turns on together with {base}. Nothing to add for www.</p>;
                                }
                                const nsBox = ns.length > 0 && (
                                  <div style={{ marginTop: 12, padding: "12px 14px", background: "var(--ne-surface-2)", border: "1px solid var(--ne-border)", borderRadius: 9 }}>
                                    <p style={{ margin: "0 0 4px", fontSize: 12.5, fontWeight: 700, color: "var(--ne-text)" }}>One step: change the nameservers of {base}</p>
                                    <ol style={{ margin: "0 0 10px", paddingLeft: 18, fontSize: 12, color: "var(--ne-muted)", lineHeight: 1.7 }}>
                                      <li>Where you bought {base} (Hostinger, GoDaddy, IONOS, Namecheap…) open <b>DNS / Nameservers</b> → <b>Change nameservers</b> (or <b>Use custom nameservers</b>).</li>
                                      <li><b style={{ color: "var(--ne-text)" }}>Delete all the nameservers already there</b> (for example dns-parking.com, ui-dns.com, domaincontrol.com).</li>
                                      <li>Put <b style={{ color: "var(--ne-text)" }}>only these two</b>, leave the other boxes empty, and save:</li>
                                    </ol>
                                    {ns.map((n, i) => (
                                      <div key={n} style={{ ...cell, marginBottom: 8 }}>
                                        <code style={{ fontSize: 12, fontWeight: 700, width: 52 }}>NS {i + 1}</code>
                                        <code style={{ ...code, flex: 1, overflowWrap: "anywhere" }}>{n}</code>{copyBtn(`${slotKey}-ns-${i}`, n)}
                                      </div>
                                    ))}
                                    <p style={{ margin: "8px 0 0", fontSize: 11.5, color: "var(--ne-muted-2)" }}>
                                      Don&apos;t mix them with the old nameservers, or your store will open only some of the time. If your provider warns that your email or DNS settings will stop working there, that&apos;s fine: your email and other records are already copied over to us automatically, and it works even if the domain is still attached to Shopify or another platform. We check every 20 minutes and switch your store on by ourselves (usually within an hour, at most 24 hours).
                                    </p>
                                  </div>
                                );
                                const recordsBox = (
                                  <div style={{ marginTop: 12, padding: "12px 14px", background: "var(--ne-surface-2)", border: "1px solid var(--ne-border)", borderRadius: 9 }}>
                                    <p style={{ margin: "0 0 8px", fontSize: 12.5, fontWeight: 700, color: "var(--ne-text)" }}>Add this record where you bought {d.replace(/^www\./, "")} (Hostinger, GoDaddy, Namecheap…)</p>
                                    {!isMobile && <div style={{ display: "grid", gridTemplateColumns: COLS, gap: 10, fontSize: 11, color: "var(--ne-muted)", marginBottom: 4 }}><span>Type</span><span>Name / Host</span><span>Value / Target</span></div>}
                                    {main.map((r, i) => recRow(r, i, "c"))}
                                    {alt.length > 0 && (
                                      <>
                                        <p style={{ margin: "10px 0 6px", fontSize: 12, color: "var(--ne-text)" }}><b>Provider doesn&apos;t allow CNAME on @?</b> (Hostinger and GoDaddy often don&apos;t.) Skip the CNAME above and add these A records instead:</p>
                                        {alt.map((r, i) => recRow(r, i, "a"))}
                                      </>
                                    )}
                                    {(domainInfo[slotKey]?.records || []).length > 0 && (() => {
                                      const base = d.replace(/^www\./, "");
                                      const short = (n) => n.replace(new RegExp(`\\.${base.replace(/\./g, "\\.")}$`), "");
                                      const stuck = (domainInfo[slotKey]?.errors || []).some((e) => /cname|point/i.test(e));
                                      return (
                                        <div style={{ marginTop: 12, paddingTop: 10, borderTop: "1px dashed var(--ne-border)" }}>
                                          <p style={{ margin: "0 0 6px", fontSize: 12, color: "var(--ne-text)" }}>
                                            <b>Also add {domainInfo[slotKey].records.length > 1 ? "these TXT records" : "this TXT record"}</b> — it proves {base} is yours.{stuck ? " Your domain still reaches its old platform (for example Shopify). You don't have to remove it there: this record is enough." : ""}
                                          </p>
                                          {domainInfo[slotKey].records.map((r, i) => recRow({ type: "TXT", name: short(r.name), target: r.value }, i, "t"))}
                                        </div>
                                      );
                                    })()}
                                    <p style={{ margin: "8px 0 0", fontSize: 11.5, color: "var(--ne-muted-2)" }}>
                                      We check again every 20 minutes and turn it on by ourselves. Delete any old {name === "@" ? "@ (A / CNAME)" : `${name} (A / CNAME)`} records for this name first. In the Target box write only the value shown, not the word CNAME. {t("store.propagationNote")}
                                    </p>
                                  </div>
                                );
                                if (!nsBox) return recordsBox;
                                return (
                                  <>
                                    {nsBox}
                                    <details style={{ marginTop: 8 }}>
                                      <summary style={{ fontSize: 12, color: "var(--ne-muted)", cursor: "pointer" }}>Can&apos;t change nameservers? Add DNS records instead</summary>
                                      {recordsBox}
                                    </details>
                                  </>
                                );
                              })()}
                            </div>
                          )}

                          {domainError[slotKey] && (
                            <p style={{ color: "var(--ne-danger)", fontSize: 12, marginTop: 8 }}>{domainError[slotKey]}</p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
              )}
            </div>
          );})}
        </div>
      )}
    </div>
  );
}