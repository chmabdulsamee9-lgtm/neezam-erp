import { useState, useEffect } from "react";
import Icon from "../components/Icon";
import AdsTree from "../components/AdsTree";
import AdsManagerEditor from "../components/ads/AdsManagerEditor";
import NeeziCampaignWizard from "../components/ads/NeeziCampaignWizard";
import { useLanguage, useTranslation } from "../i18n";

const DATE_FILTER_LABEL_KEYS = { today: "dashboard.dateFilter.today", yesterday: "dashboard.dateFilter.yesterday", "7days": "dashboard.dateFilter.7days", "30days": "dashboard.dateFilter.30days" };
const DATE_FILTERS = [
  { value: "today", metaPreset: "today" },
  { value: "yesterday", metaPreset: "yesterday" },
  { value: "7days", metaPreset: "last_7d" },
  { value: "30days", metaPreset: "last_30d" },
  { value: "this_month", metaPreset: "this_month", label: "This month" },
  { value: "last_month", metaPreset: "last_month", label: "Last month" },
  { value: "maximum", metaPreset: "maximum", label: "Maximum" },
];

// Meta Ads: the Ads Manager (campaign -> ad set -> ad with stats, products, profit, full editing) and a new campaign
// wizard. The old spend banner, ROAS strip and campaigns list below it were removed (user 2026-12-09).
export default function AdsAnalytics({ storeId, ordersStore }) {
  const [lang] = useLanguage();
  const t = useTranslation(lang);
  const [dateFilter, setDateFilter] = useState("today");
  const [isMobile, setIsMobile] = useState(typeof window !== "undefined" && window.innerWidth <= 760);
  const [wizard, setWizard] = useState(false);
  const [neezi, setNeezi] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [today] = useState(() => new Date().toISOString().slice(0, 10));
  const [custom, setCustom] = useState(() => ({ since: new Date(Date.now() - 6 * 86400000).toISOString().slice(0, 10), until: new Date().toISOString().slice(0, 10) }));

  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth <= 760);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const isConnected = !!ordersStore?.meta_ad_account_id;
  const dateBtnStyle = (type) => ({
    padding: "6px 14px", borderRadius: 20, fontSize: 11, cursor: "pointer", fontWeight: 700, border: "1px solid",
    borderColor: dateFilter === type ? "transparent" : "var(--ne-border)",
    background: dateFilter === type ? "var(--ne-grad)" : "var(--ne-surface-2)",
    color: dateFilter === type ? "#fff" : "var(--ne-muted)",
  });

  if (!isConnected) {
    return (
      <div style={{ padding: isMobile ? "1rem" : "1.5rem", color: "var(--ne-text)" }}>
        <h1 style={{ margin: 0, fontSize: 18, fontWeight: 700, display: "flex", alignItems: "center", gap: 8 }}><Icon name="megaphone" size={17} /> {t("ads.title")}</h1>
        <div style={{ marginTop: "1.5rem", background: "var(--ne-surface-2)", border: "1px solid var(--ne-border)", borderRadius: 14, padding: "2rem", textAlign: "center", color: "var(--ne-muted)" }}>
          <div style={{ marginBottom: 8, display: "flex", justifyContent: "center" }}><Icon name="megaphone" size={32} /></div>
          {t("ads.notConnected")} <strong>{t("ads.metaConnectLink")}</strong> {t("ads.notConnectedSuffix")}
        </div>
      </div>
    );
  }

  return (
    <div style={{ padding: isMobile ? "1rem" : "1.5rem", color: "var(--ne-text)" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1rem", flexWrap: "wrap", gap: 10 }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 18, fontWeight: 700, display: "flex", alignItems: "center", gap: 8 }}><Icon name="megaphone" size={17} /> {t("ads.title")}</h1>
          <p style={{ margin: "2px 0 0", fontSize: 11.5, color: "var(--ne-muted)" }}>{ordersStore?.meta_ad_account_name || "Meta Ads"}</p>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button onClick={() => setNeezi(true)}
            style={{ padding: "8px 16px", borderRadius: 9, border: "none", background: "var(--ne-grad)", color: "#fff", fontSize: 12, fontWeight: 700, cursor: "pointer" }}>
            ✨ Setup campaign with Neezi
          </button>
          <button onClick={() => setWizard(true)}
            style={{ padding: "8px 16px", borderRadius: 9, border: "1px solid var(--ne-border)", background: "transparent", color: "var(--ne-text)", fontSize: 12, fontWeight: 700, cursor: "pointer" }}>
            {t("ads.newCampaign")}
          </button>
        </div>
        <NeeziCampaignWizard storeId={storeId} storeName={ordersStore?.store_name} open={neezi} onClose={() => setNeezi(false)} onDone={() => setReloadKey((k) => k + 1)} />
      </div>

      <div style={{ display: "flex", gap: 7, marginBottom: "1rem", flexWrap: "wrap" }}>
        {DATE_FILTERS.map((f) => (
          <button key={f.value} style={dateBtnStyle(f.value)} onClick={() => setDateFilter(f.value)}>{f.label || t(DATE_FILTER_LABEL_KEYS[f.value])}</button>
        ))}
        <button style={dateBtnStyle("custom")} onClick={() => setDateFilter("custom")}>Custom date</button>
        {dateFilter === "custom" && (
          <span style={{ display: "inline-flex", gap: 6, alignItems: "center", fontSize: 12 }}>
            <input type="date" value={custom.since} max={custom.until} onChange={(e) => e.target.value && setCustom((c) => ({ ...c, since: e.target.value }))} style={{ padding: "5px 8px", borderRadius: 8, border: "1px solid var(--ne-border)", background: "var(--ne-surface-2)", color: "var(--ne-text)" }} />
            <span>—</span>
            <input type="date" value={custom.until} min={custom.since} max={today} onChange={(e) => e.target.value && setCustom((c) => ({ ...c, until: e.target.value }))} style={{ padding: "5px 8px", borderRadius: 8, border: "1px solid var(--ne-border)", background: "var(--ne-surface-2)", color: "var(--ne-text)" }} />
          </span>
        )}
      </div>

      <AdsTree storeId={storeId} ordersStore={ordersStore} reloadKey={reloadKey} datePreset={DATE_FILTERS.find((f) => f.value === dateFilter)?.metaPreset || "today"} timeRange={dateFilter === "custom" ? custom : null} />

      {wizard && <AdsManagerEditor storeId={storeId} create={{}} onClose={() => setWizard(false)} onChanged={() => setReloadKey((k) => k + 1)} />}
    </div>
  );
}
