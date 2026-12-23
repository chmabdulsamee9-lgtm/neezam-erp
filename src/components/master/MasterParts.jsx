// Master Dashboard building blocks (2026-12-12 redesign): tabs, stat tiles, the tools grid and the account lists
// (partners, suppliers, resellers) with "Enter" — the same as entering a brand's store, for their own portals.
import { useMemo, useState } from "react";
import Icon from "../Icon";
import { mCard, mMuted, mBtn, mInput, useIsNarrow, masterApi } from "./masterUi";

/** one row of pill tabs; scrolls sideways on a phone */
export function MasterTabs({ tabs, active, onChange }) {
  return (
    <div role="tablist" style={{ display: "flex", gap: 6, overflowX: "auto", padding: "2px 0 6px", scrollbarWidth: "thin" }}>
      {tabs.map((t) => (
        <button key={t.key} role="tab" aria-selected={active === t.key} onClick={() => onChange(t.key)}
          style={{ ...mBtn(active === t.key), borderRadius: 999, padding: "8px 14px", flexShrink: 0 }}>
          <Icon name={t.icon} size={13} /> {t.label}
          {t.count != null && <span style={{ fontSize: 11, padding: "1px 7px", borderRadius: 999, background: active === t.key ? "rgba(255,255,255,.25)" : t.alert ? "var(--ne-warning)" : "var(--ne-surface)", color: active === t.key ? "#fff" : t.alert ? "#1A1300" : "var(--ne-muted)" }}>{t.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function StatTile({ icon, label, value, color = "var(--ne-accent)", onClick }) {
  return (
    <button onClick={onClick} style={{ ...mCard, padding: "12px 14px", display: "flex", alignItems: "center", gap: 10, cursor: onClick ? "pointer" : "default", textAlign: "left", color: "var(--ne-text)", minWidth: 0 }}>
      <span style={{ width: 34, height: 34, borderRadius: 10, display: "grid", placeItems: "center", background: `color-mix(in srgb, ${color} 16%, transparent)`, color, flexShrink: 0 }}><Icon name={icon} size={16} /></span>
      <span style={{ minWidth: 0 }}>
        <span style={{ display: "block", fontSize: 18, fontWeight: 800, lineHeight: 1.1 }}>{value ?? "…"}</span>
        <span style={{ display: "block", fontSize: 11, color: "var(--ne-muted)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{label}</span>
      </span>
    </button>
  );
}

const TOOLS = [
  { group: "Paise", items: [
    { to: "/master-dashboard/billing", icon: "card", title: "Payments", sub: "Plans, checkout, promo codes, bank transfers" },
    { to: "/master-dashboard/nex", icon: "truck", title: "NeX", sub: "DEX account, KYC, rate card, statements" },
    { to: "/master-dashboard/services", icon: "megaphone", title: "Services", sub: "Neezi Ads, CS Support: requests, rates, hisab" },
    { to: "/master-dashboard/partners", icon: "team", title: "Partners program", sub: "Partners, team, payouts, agreements" },
    { to: "/master-dashboard/marketplace", icon: "shop", title: "Marketplace", sub: "Suppliers, products, wholesale orders" },
  ] },
  { group: "Growth", items: [
    { to: "/master-dashboard/seo", icon: "chart", title: "SEO Agent", sub: "Keywords, blog drafts, publish" },
    { to: "/master-dashboard/ui-editor", icon: "palette", title: "UI Editor", sub: "Portal ka look" },
  ] },
  { group: "Nigrani", items: [
    { to: "/master-dashboard/dev-monitor", icon: "activity-log", title: "Dev Monitor", sub: "Errors, worker logs" },
    { to: "/master-dashboard/gemini-monitor", icon: "zap", title: "Gemini usage", sub: "AI calls aur kharcha" },
    { to: "/master-dashboard/agnes-monitor", icon: "sparkle", title: "Agnes AI", sub: "Agnes calls" },
  ] },
];

export function ToolsGrid({ navigate, extra }) {
  return (
    <div style={{ display: "grid", gap: 16 }}>
      {TOOLS.map((g) => (
        <div key={g.group} style={{ display: "grid", gap: 8 }}>
          <div style={{ fontSize: 11, fontWeight: 800, color: "var(--ne-muted)", textTransform: "uppercase", letterSpacing: ".4px" }}>{g.group}</div>
          <div style={{ display: "grid", gap: 10, gridTemplateColumns: "repeat(auto-fill, minmax(230px, 1fr))" }}>
            {g.items.map((it) => (
              <button key={it.to} onClick={() => navigate(it.to)} style={{ ...mCard, padding: 14, display: "flex", gap: 12, alignItems: "center", cursor: "pointer", textAlign: "left", color: "var(--ne-text)" }}>
                <span style={{ width: 38, height: 38, borderRadius: 11, display: "grid", placeItems: "center", background: "var(--ne-accent-soft, rgba(99,102,241,.14))", color: "var(--ne-accent)", flexShrink: 0 }}><Icon name={it.icon} size={17} /></span>
                <span style={{ minWidth: 0 }}><b style={{ display: "block", fontSize: 13.5 }}>{it.title}</b><span style={{ ...mMuted, fontSize: 11.5 }}>{it.sub}</span></span>
              </button>
            ))}
          </div>
        </div>
      ))}
      {extra}
    </div>
  );
}

const KIND = {
  partner: { label: "Partners", host: "partners", path: "/partners", admin: "/master-dashboard/partners", icon: "team", empty: "Koi partner nahi." },
  supplier: { label: "Suppliers", host: "supplier", path: "/supplier", admin: "/master-dashboard/marketplace", icon: "package", empty: "Koi supplier nahi. Suppliers supplier.eneezam.com par signup karte hain." },
  reseller: { label: "Resellers", host: "resellers", path: "/resellers", admin: "/master-dashboard/marketplace", icon: "shop", empty: "Koi reseller nahi." },
};
const STATUS_COLOR = { approved: "var(--ne-success)", submitted: "var(--ne-warning)", kyc_pending: "var(--ne-muted)", rejected: "var(--ne-danger)", suspended: "var(--ne-danger)" };

/** where an account's portal opens: its own site, or /partners etc. on a dev build */
function portalUrl(kind, token) {
  const h = window.location.hostname;
  const dev = h.includes("pages.dev") || h === "localhost" || h === "127.0.0.1";
  const base = dev ? `${window.location.origin}${KIND[kind].path}` : `https://${KIND[kind].host}.eneezam.com/`;
  return `${base}#ne-enter=${encodeURIComponent(token)}`;
}

export function AccountsTab({ kind, list, cfUrl, navigate }) {
  const k = KIND[kind];
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(null);
  const [msg, setMsg] = useState("");
  const narrow = useIsNarrow();
  const names = useMemo(() => Object.fromEntries((Array.isArray(list) ? list : []).map((a) => [a.id, a.name])), [list]);
  const rows = useMemo(() => {
    const all = Array.isArray(list) ? list : [];
    const s = q.trim().toLowerCase();
    return s ? all.filter((a) => [a.name, a.email, a.phone, a.code].some((v) => String(v || "").toLowerCase().includes(s))) : all;
  }, [list, q]);
  const enter = async (a) => {
    setMsg(""); setBusy(a.id);
    // the tab opens now (a pop-up opened after the request would be blocked), and goes to the portal when the token is in
    const w = window.open("about:blank", "_blank");
    const d = await masterApi(cfUrl, "enter", { kind, id: a.id });
    setBusy(null);
    if (d.error || !d.token_hash) { w?.close(); setMsg(`${a.name}: ${d.error || "login nahi bana"}`); return; }
    if (w) w.location.assign(portalUrl(kind, d.token_hash)); else window.location.assign(portalUrl(kind, d.token_hash));
  };
  if (list === undefined) return <div style={mMuted}>Load ho raha hai...</div>;
  if (list?.error) return <div style={{ ...mMuted, color: "var(--ne-danger)" }}>{list.error}</div>;
  return (
    <div style={{ display: "grid", gap: 12 }}>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <div style={{ position: "relative", flex: "1 1 220px" }}>
          <span style={{ position: "absolute", left: 10, top: 9, color: "var(--ne-muted)" }}><Icon name="search" size={14} /></span>
          <input style={{ ...mInput, paddingLeft: 32 }} placeholder={`${k.label}: naam, email, phone dhoondein`} value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <button style={mBtn(false)} onClick={() => navigate(k.admin)}><Icon name="settings" size={13} /> {kind === "partner" ? "Partners program" : "Marketplace"} settings</button>
      </div>
      {msg && <div role="alert" style={{ ...mMuted, color: "var(--ne-danger)" }}>{msg}</div>}
      {!rows.length && <div style={mMuted}>{q ? "Kuch nahi mila." : k.empty}</div>}
      <div style={{ display: "grid", gap: 10, gridTemplateColumns: narrow ? "1fr" : "repeat(auto-fill, minmax(280px, 1fr))" }}>
        {rows.map((a) => (
          <div key={a.id} style={{ ...mCard, padding: 14, display: "grid", gap: 10, alignContent: "start" }}>
            <div style={{ display: "flex", gap: 10, alignItems: "start", justifyContent: "space-between" }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 800, fontSize: 14.5, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{a.name || "—"}</div>
                <div style={{ ...mMuted, fontSize: 11.5, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{a.email}{a.phone ? ` · ${a.phone}` : ""}</div>
              </div>
              {kind === "supplier" && a.status && <span style={{ fontSize: 10.5, fontWeight: 800, color: STATUS_COLOR[a.status] || "var(--ne-muted)", border: `1px solid ${STATUS_COLOR[a.status] || "var(--ne-border)"}`, borderRadius: 999, padding: "2px 8px", flexShrink: 0 }}>{a.status}</span>}
              {kind === "partner" && <span style={{ fontSize: 10.5, fontWeight: 800, color: a.active ? "var(--ne-success)" : "var(--ne-muted)", border: `1px solid ${a.active ? "var(--ne-success)" : "var(--ne-border)"}`, borderRadius: 999, padding: "2px 8px", flexShrink: 0 }}>{a.parent_id ? "Sub-partner" : "Partner"}{a.active ? "" : " · band"}</span>}
            </div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", fontSize: 11.5 }}>
              {kind === "partner" && <span style={{ ...pill }}>{a.stores ?? 0} stores</span>}
              {kind === "partner" && a.code && <span style={{ ...pill }}>Code {a.code}</span>}
              {kind === "partner" && a.parent_id && <span style={{ ...pill }}>Team: {names[a.parent_id] || "partner"}</span>}
              {kind === "supplier" && <span style={{ ...pill }}>{a.products ?? 0} products</span>}
              {kind === "reseller" && <span style={{ ...pill }}>{a.orders ?? 0} orders</span>}
              {a.created_at && <span style={{ ...pill }}>Since {new Date(a.created_at).toLocaleDateString("en-PK", { day: "2-digit", month: "short", year: "numeric" })}</span>}
            </div>
            <button style={{ ...mBtn(true), width: "100%" }} disabled={busy === a.id} onClick={() => enter(a)} title={`${a.name} ke ${k.host}.eneezam.com account mein naye tab mein`}>
              {busy === a.id ? "Khul raha hai..." : `→ Enter (${k.host}.eneezam.com)`}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
const pill = { padding: "2px 8px", borderRadius: 999, background: "var(--ne-surface)", border: "1px solid var(--ne-border)", color: "var(--ne-muted)" };
