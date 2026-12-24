import { useState, useMemo, useEffect, lazy, Suspense } from "react";
import { useSearchParams } from "react-router-dom";
import { supabase } from "../supabase";
import Icon from "../components/Icon";
import InitialsAvatar from "../components/InitialsAvatar";
import { SettingsCard, settingsInputStyle, settingsLabelStyle } from "../components/SettingsUI";
import { useLanguage, useTranslation } from "../i18n";
import { workerFetch } from "../lib/storeApi";
import { isDevEnv } from "../App";
import useIsMobile from "../hooks/useIsMobile";

// Admin UI overhaul, Part C — Settings is now a Shopify-style shell: a client-side-filtered
// "Search settings" list on the left/top, a store-identity block, and a bottom user row that
// links to /accounts (profile + password live there now). Every section — Add New Brand,
// WhatsApp, Courier Connect, Meta Connect, Team, Activity Log — renders inline via
// `activeSection` without leaving /settings, gated by the same hasAccess/role checks App.jsx
// uses for their standalone routes.
const WhatsApp = lazy(() => import("./WhatsApp"));
const CourierConnect = lazy(() => import("./CourierConnect"));
const MetaConnect = lazy(() => import("./MetaConnect"));
const Team = lazy(() => import("./Team"));
const ActivityLog = lazy(() => import("./ActivityLog"));
const CheckoutSettings = lazy(() => import("./CheckoutSettings"));
const ShippingSettings = lazy(() => import("./ShippingSettings"));
const GeneralSettings = lazy(() => import("./GeneralSettings"));
const PaymentSettings = lazy(() => import("./PaymentSettings"));
const TaxSettings = lazy(() => import("./TaxSettings"));
// paid services run by eNeezam: the brand applies, eNeezam approves in Master Dashboard > Services
const ServiceSettings = lazy(() => import("./ServiceSettings"));
// Domains: the native store, its subdomain and custom domains (moved here from Store Connect, which now only connects Shopify)
const StoreConnect = lazy(() => import("./StoreConnect"));
const NotifySettings = lazy(() => import("./NotifySettings"));

export default function Settings({ profile, onBack, hasAccess, currentStoreInfo, userEmail, storeId, storeName, eneezamId, cfUrl, onOpenOnlineStore, onStoreNameChanged, onOpenAds, onAdsService }) {
  const [lang] = useLanguage();
  const t = useTranslation(lang);
  const [backHover, setBackHover] = useState(false);
  const [selectedSection, setActiveSection] = useState(null);
  const [search, setSearch] = useState("");
  // phones: Settings is a drill-down (list screen, then the section with a back bar); desktop keeps the side-by-side panel
  const isMobile = useIsMobile();
  const [mobileDetail, setMobileDetail] = useState(false);
  const openSection = (id) => { setActiveSection(id); setMobileDetail(true); };

  // brand card (name + primary domain) shown under "Search settings"; refreshed when General is saved
  const [brand, setBrand] = useState({ name: "", domain: "" });
  useEffect(() => {
    let alive = true;
    if (!storeId || !cfUrl) return undefined;
    workerFetch(cfUrl, `/get-general-settings?store_id=${storeId}`).then(({ status, data }) => {
      if (alive && status === 200) setBrand({ name: data.store_name || "", domain: data.primary_domain || "" });
    });
    return () => { alive = false; };
  }, [storeId, cfUrl]);
  const cardName = brand.name || currentStoreInfo?.store_name || storeName || "";

  // ---- Add new brand ----
  const [brandName, setBrandName] = useState("");
  const [brandSaving, setBrandSaving] = useState(false);
  const [brandError, setBrandError] = useState("");
  const [brandSuccess, setBrandSuccess] = useState(false);

  const isPrivileged = profile?.role === "admin" || profile?.role === "creator";

  const localSections = useMemo(() => {
    const items = [];
    // the user, 2026-12-24: not on portal.eneezam.com, only on dev. Rendering below follows this list (activeSection).
    if (isDevEnv() && isPrivileged) items.push({ id: "brand", label: t("settings.addNewBrand"), icon: "store" });
    return items;
  }, [isPrivileged, t]);

  // Rendered inline below; each entry only exists if it passes the same hasAccess/role check
  // App.jsx applies to the standalone route, and rendering is keyed off this list.
  const embeddedSections = useMemo(() => {
    const items = [];
    items.push({ id: "general", label: t("settings.general"), icon: "settings" }); // every store member; editing is admin/creator only
    items.push({ id: "notifications", label: t("settings.notifications"), icon: "bell" }); // the person's own; which kinds is decided by the worker
    if (hasAccess?.("store-connect")) items.push({ id: "domains", label: t("settings.domains"), icon: "link" });
    if (hasAccess?.("whatsapp")) items.push({ id: "whatsapp", label: t("nav.whatsapp"), icon: "comment" });
    if (hasAccess?.("courier-connect")) items.push({ id: "courier-connect", label: t("nav.courier-connect"), icon: "truck" });
    if (hasAccess?.("meta-connect")) items.push({ id: "meta-connect", label: t("nav.meta-connect"), icon: "chart" });
    if (isPrivileged) {
      items.push({ id: "neezi-ads", label: "Neezi Ads", icon: "megaphone" });
      items.push({ id: "cs-support", label: "CS Support", icon: "phone" });
      items.push({ id: "checkout-settings", label: t("settings.checkout"), icon: "card" });
      items.push({ id: "shipping-settings", label: t("settings.shipping"), icon: "truck" });
      items.push({ id: "payment-settings", label: t("settings.payments"), icon: "cash" });
      items.push({ id: "tax-settings", label: t("settings.taxes"), icon: "calculator" });
      items.push({ id: "team", label: t("nav.team"), icon: "team" });
      items.push({ id: "activity-log", label: t("nav.activity-log"), icon: "activity-log" });
    }
    return items;
  }, [hasAccess, isPrivileged, t]);

  const allSections = [...localSections, ...embeddedSections];
  const filteredSections = search.trim()
    ? allSections.filter((s) => s.label.toLowerCase().includes(search.trim().toLowerCase()))
    : allSections;
  const isAllowed = (id) => allSections.some((s) => s.id === id);
  // Only an allowed section can ever be active; defaults to the first one the user may see.
  const activeSection = isAllowed(selectedSection) ? selectedSection : (allSections[0]?.id ?? null);

  // ?section=<id> (from global search) picks the section, then is stripped so the URL stays /settings.
  const [searchParams, setSearchParams] = useSearchParams();
  const sectionParam = searchParams.get("section");
  useEffect(() => {
    if (!sectionParam) return;
    if (isAllowed(sectionParam)) { setActiveSection(sectionParam); setMobileDetail(true); }
    setSearchParams({}, { replace: true });
  }, [sectionParam]);

  const addBrand = async (e) => {
    e.preventDefault();
    setBrandError("");
    setBrandSuccess(false);
    if (!brandName.trim()) { setBrandError(t("settings.brandNameRequired")); return; }
    setBrandSaving(true);
    try {
      const { data: storeData, error: storeError } = await supabase
        .from("stores")
        .insert({ store_name: brandName.trim(), user_id: profile.id })
        .select("id")
        .single();
      if (storeError) { setBrandError(storeError.message); setBrandSaving(false); return; }
      const { error: linkError } = await supabase.from("user_stores").insert({
        user_id: profile.id,
        store_id: storeData.id,
      });
      if (linkError) { setBrandError(linkError.message); setBrandSaving(false); return; }
      setBrandName("");
      setBrandSuccess(true);
    } catch (err) {
      setBrandError(err.message);
    }
    setBrandSaving(false);
  };

  return (
    <div className="ne-settings-shell">
      {(!isMobile || !mobileDetail) && (
      <div className="ne-settings-nav">
        <button className="ne-settings-back" onClick={() => onBack?.()}
          onMouseEnter={() => setBackHover(true)} onMouseLeave={() => setBackHover(false)}>
          <Icon name="chevronLeft" size={15} />
          <span>{backHover ? t("action.back") : t("settings.title")}</span>
        </button>
        {currentStoreInfo && (
          <div className="ne-settings-storeblock">
            <Icon name="store" size={13} /> {currentStoreInfo.store_name}
          </div>
        )}
        <div className="ne-settings-search">
          <Icon name="search" size={14} />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t("settings.searchPlaceholder")} />
        </div>
        <div role="button" tabIndex={0} title={t("settings.openGeneral")} className={`ne-settings-storecard${activeSection === "general" ? " active" : ""}`}
          onClick={() => openSection("general")} onKeyDown={(e) => { if (e.key === "Enter") openSection("general"); }}>
          <InitialsAvatar name={cardName || "S"} size={34} />
          <div style={{ minWidth: 0 }}>
            <div className="ne-settings-storecard-name">{cardName || "—"}</div>
            <div className="ne-settings-storecard-sub">{brand.domain || t("storeGeneral.domainNone")}</div>
          </div>
        </div>
        <div className="ne-settings-navlist">
          {filteredSections.map((s) => (
            <div key={s.id}
              className={`ne-settings-navitem${activeSection === s.id && !isMobile ? ' active' : ''}`}
              onClick={() => openSection(s.id)}>
              <Icon name={s.icon} size={14} /> {s.label}
            </div>
          ))}
          {filteredSections.length === 0 && (
            <div className="ne-settings-navempty">{t("settings.noMatch")}</div>
          )}
        </div>
        <a className="ne-settings-userrow ne-settings-userrow-link" href="/accounts" target="_blank" rel="noopener noreferrer" title={t("accounts.title")}>
          <InitialsAvatar name={profile?.full_name || userEmail} size={30} />
          <div className="ne-settings-userrow-text">
            <div className="ne-settings-userrow-name">{profile?.full_name || "—"}</div>
            <div className="ne-settings-userrow-email">{userEmail}</div>
          </div>
          <Icon name="chevronRight" size={13} style={{ marginLeft: "auto", opacity: 0.6 }} />
        </a>
      </div>
      )}

      {(!isMobile || mobileDetail) && (
      <div className="ne-settings-body">
        {isMobile && (
          <button className="ne-settings-mback" onClick={() => setMobileDetail(false)}>
            <Icon name="chevronLeft" size={16} /> <span>{t("nav.settings")}</span>
            <span className="ne-settings-mback-current">{allSections.find((x) => x.id === activeSection)?.label || ""}</span>
          </button>
        )}
        <div className="ne-settings-column" key={activeSection}>
        {embeddedSections.some((s) => s.id === activeSection) && (
          <Suspense fallback={null}>
            {activeSection === "domains" && <StoreConnect storeId={storeId} mode="domains" />}
            {activeSection === "whatsapp" && <WhatsApp storeId={storeId} role={profile?.role} />}
            {activeSection === "courier-connect" && <CourierConnect storeId={storeId} />}
            {activeSection === "meta-connect" && <MetaConnect storeId={storeId} storeName={cardName} />}
            {(activeSection === "neezi-ads" || activeSection === "cs-support") && (
              <ServiceSettings key={`${activeSection}-${storeId}`} service={activeSection === "neezi-ads" ? "ads" : "cs"} storeId={storeId} onOpenSection={openSection} onAccess={onAdsService} onOpenAds={onOpenAds} />
            )}
            {activeSection === "general" && (
              <GeneralSettings storeId={storeId} cfUrl={cfUrl} canEdit={isPrivileged} onOpenOnlineStore={onOpenOnlineStore}
                onSaved={({ storeName: n }) => { setBrand((b) => ({ ...b, name: n })); onStoreNameChanged?.(n); }} />
            )}
            {activeSection === "payment-settings" && <PaymentSettings storeId={storeId} cfUrl={cfUrl} />}
            {activeSection === "tax-settings" && <TaxSettings storeId={storeId} cfUrl={cfUrl} />}
            {activeSection === "checkout-settings" && <CheckoutSettings storeId={storeId} cfUrl={cfUrl} />}
            {activeSection === "shipping-settings" && <ShippingSettings storeId={storeId} cfUrl={cfUrl} />}
            {activeSection === "notifications" && <NotifySettings userId={profile?.id} />}
            {activeSection === "team" && <Team storeId={storeId} storeName={storeName} eneezamId={eneezamId} cfUrl={cfUrl} />}
            {activeSection === "activity-log" && <ActivityLog storeId={storeId} />}
          </Suspense>
        )}

        {!activeSection && (
          <SettingsCard>
            <p style={{ margin: 0, fontSize: 13, color: "var(--ne-muted)" }}>{t("settings.pickSection")}</p>
          </SettingsCard>
        )}

        {activeSection === "brand" && isPrivileged && (
          <SettingsCard>
            <h2 style={{ margin: "0 0 1rem", fontSize: 15, color: "var(--ne-text)", fontWeight: 700 }}>{t("settings.addNewBrand")}</h2>
            <p style={{ fontSize: 12, color: "var(--ne-muted)", margin: "0 0 10px" }}>{t("settings.addBrandHint")}</p>
            <form onSubmit={addBrand}>
              <label style={settingsLabelStyle}>{t("settings.brandNameLabel")}</label>
              <input type="text" placeholder={t("settings.brandNamePlaceholder")} value={brandName} onChange={e => setBrandName(e.target.value)} style={settingsInputStyle} />

              {brandError && <p style={{ color: "var(--ne-danger)", fontSize: 12, marginBottom: 10 }}>{brandError}</p>}
              {brandSuccess && <p style={{ color: "var(--ne-success)", fontSize: 12, marginBottom: 10, display: "flex", alignItems: "center", gap: 5 }}><Icon name="check" size={11} /> {t("settings.brandAdded")}</p>}

              <button type="submit" disabled={brandSaving}
                style={{ padding: "10px 20px", background: brandSaving ? "var(--ne-border)" : "var(--ne-success)", color: brandSaving ? "var(--ne-muted)" : "#0A2E1A", border: "none", borderRadius: 9, fontSize: 13, fontWeight: 700, cursor: brandSaving ? "default" : "pointer" }}>
                {brandSaving ? t("settings.addingBrand") : t("settings.addBrandButton")}
              </button>
            </form>
          </SettingsCard>
        )}
        </div>
      </div>
      )}
    </div>
  );
}
