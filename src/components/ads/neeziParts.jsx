/* eslint-disable react-refresh/only-export-components */
// Pieces shared by "Setup campaign with Neezi" (NeeziCampaignWizard) and "Add budget" (AddBudget): the same budget steps, the same
// ad set rule (neeziPlan.js) and the same content list.
import { useState } from "react";
import { S } from "./amStyles";
import MediaLibrary, { mediaKey, UploadList } from "./MediaLibrary";
import useMediaUploads from "./useMediaUploads";
import { lowestPrice, budgetTiers, budgetOptions, budgetStep, recommendedCreatives, planCampaign } from "./neeziPlan";

export const rs = (n) => `Rs ${Math.round(Number(n) || 0).toLocaleString("en-PK")}`;
const firstImage = (p) => (typeof p?.images?.[0] === "string" ? p.images[0] : p?.images?.[0]?.src) || p?.image?.src || p?.image || null;

export function Step({ n, title, done, children }) {
  return (
    <div style={{ ...S.subBox, display: "grid", gap: 8, gridTemplateColumns: "minmax(0,1fr)" }}>
      <b style={{ fontSize: 13.5, display: "flex", gap: 8, alignItems: "center" }}>
        <span style={{ width: 22, height: 22, borderRadius: 99, display: "grid", placeItems: "center", fontSize: 11, color: "#fff", background: done ? "var(--ne-success)" : "var(--ne-grad)" }}>{done ? "✓" : n}</span>{title}
      </b>
      {children}
    </div>
  );
}

/** the product list with each product's picture, name and lowest price (a native select cannot show pictures) */
export function ProductPicker({ products, value, onChange }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const cur = products.find((p) => String(p.id) === value) || null;
  const row = (p) => (
    <span style={{ display: "flex", gap: 10, alignItems: "center", minWidth: 0, textAlign: "left" }}>
      {firstImage(p) ? <img src={firstImage(p)} alt="" style={{ width: 40, height: 40, objectFit: "cover", borderRadius: 8, flexShrink: 0 }} /> : <span style={{ width: 40, height: 40, borderRadius: 8, background: "var(--ne-border)", flexShrink: 0 }} />}
      <span style={{ minWidth: 0 }}><span style={{ display: "block", fontSize: 13, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.title}</span><span style={{ ...S.muted, fontSize: 11.5 }}>{rs(lowestPrice(p))} se</span></span>
    </span>
  );
  const list = products.filter((p) => !q || p.title.toLowerCase().includes(q.toLowerCase()));
  return (
    <div style={{ position: "relative" }}>
      <button type="button" onClick={() => setOpen(!open)} style={{ ...S.input, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, cursor: "pointer", minHeight: 52 }}>
        {cur ? row(cur) : <span style={S.muted}>Product chunein</span>}<span aria-hidden>▾</span>
      </button>
      {open && (
        <div style={{ position: "absolute", left: 0, right: 0, top: "calc(100% + 4px)", zIndex: 5, background: "var(--ne-surface)", border: "1px solid var(--ne-border)", borderRadius: 12, boxShadow: "0 12px 30px rgba(0,0,0,.25)", maxHeight: 320, overflowY: "auto", padding: 6, display: "grid", gap: 2 }}>
          <input style={S.input} placeholder="Product dhoondein" value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
          {list.map((p) => (
            <button key={p.id} type="button" onClick={() => { onChange(String(p.id)); setOpen(false); setQ(""); }}
              style={{ border: "none", borderRadius: 10, padding: 6, cursor: "pointer", background: String(p.id) === value ? "var(--ne-accent-soft, rgba(99,102,241,.14))" : "transparent", color: "var(--ne-text)" }}>{row(p)}</button>
          ))}
          {!list.length && <span style={{ ...S.muted, padding: 8 }}>Kuch nahi mila.</span>}
        </div>
      )}
    </div>
  );
}

/** the chosen creatives, with the uploads that fill them */
export function useCreatives(storeId) {
  const [media, setMedia] = useState([]);
  /** adds a creative (once) or takes it out; add = true never takes out */
  const toggle = (m, add) => setMedia((x) => {
    const has = x.some((y) => mediaKey(y) === mediaKey(m));
    return has ? (add ? x : x.filter((y) => mediaKey(y) !== mediaKey(m))) : [...x, m];
  });
  const uploads = useMediaUploads(storeId, (m) => toggle(m, true));
  return { media, toggle, uploads };
}

/** { tiers, ok: the budget is enough, rec: creatives it asks for, plan } */
export function planOf(price, budget, count) {
  const tiers = budgetTiers(price), ok = !!price && Number(budget) >= tiers.min;
  const rec = price && budget ? recommendedCreatives(budget, price) : 2;
  return { tiers, ok, rec, plan: ok ? planCampaign({ budget: Number(budget), price, creatives: count || rec }) : null };
}

export function BudgetFields({ price, budget, setBudget, label = "Ya apna budget likhein" }) {
  const { tiers, ok: okBudget, rec: recCreatives } = planOf(price, budget, 0);
  return (
    <>
      <div className="nz-tiers">
        {budgetOptions(price).map((o) => (
          <button key={o.x} type="button" className="nz-tier" aria-pressed={Number(budget) === o.budget} onClick={() => setBudget(String(o.budget))}>
            <span className="tag">{o.x === 1 ? "Kam se kam" : o.x === 2 ? "Recommended" : `${o.x}x budget`}</span>
            <b>{rs(o.budget)}</b>
            <span>{o.adsets} ad set{o.adsets > 1 ? "s" : ""}, {o.creatives} creatives</span>
          </button>
        ))}
      </div>
      <label style={{ display: "grid", gap: 4, fontSize: 12 }}>{label}
        <input style={S.input} inputMode="numeric" value={budget} onChange={(e) => setBudget(e.target.value.replace(/\D/g, ""))} />
      </label>
      {!okBudget && <span style={{ color: "var(--ne-danger)", fontSize: 12 }}>Kam se kam {rs(tiers.min)} rozana (qeemat ka 60%).</span>}
      {okBudget && <span style={S.muted}>{budgetStep(budget, price)}x budget: {budgetStep(budget, price)} ad set{budgetStep(budget, price) > 1 ? "s" : ""} aur {recCreatives} creatives recommended.</span>}
    </>
  );
}

export function ContentFields({ storeId, pageId, igId, price, budget, cr }) {
  const [lib, setLib] = useState(false);
  const { media, toggle, uploads } = cr;
  const { tiers, ok: okBudget, rec: recCreatives, plan } = planOf(price, budget, media.length);
  const usedIn = (i) => (plan?.adsets || []).flatMap((s, k) => (s.ads.some((a) => a.creative === i) ? [k + 1] : []));
  const heavy = plan && media.length > 0 && plan.adsets[0].budget > tiers.min * 2 + 1;
  const shortBy = Math.max(0, recCreatives - media.length);
  return (
    <>
      <span style={S.muted}>Reel (9:16 video) sab se behtar. Is budget par {recCreatives} creatives recommended hain, har ad set mein 2 lagte hain.</span>
      <div className="nz-list">
        {media.map((m, i) => {
          const sets = usedIn(i);
          return (
            <div key={mediaKey(m)} className={`nz-item ${plan && !sets.length ? "off" : ""}`}>
              <div className="nz-thumb">{m.thumbnail_url || m.url ? <img src={m.thumbnail_url || m.url} alt="" /> : "▶"}</div>
              <div style={{ minWidth: 0 }}>
                <div className="nz-name" title={m.name}>{m.name || (m.kind === "video" ? "Video" : "Tasveer")}</div>
                <div className="nz-meta">V{i + 1} · {m.kind === "video" ? `Video${m.length ? `, ${Math.round(m.length)}s` : ""}` : "Tasveer"}{plan && (sets.length ? ` · Ad set ${sets.join(", ")}` : " · is budget par use nahi hogi")}</div>
              </div>
              <button type="button" className="nz-x" aria-label={`${m.name || `V${i + 1}`} hatayein`} onClick={() => toggle(m)}>×</button>
            </div>
          );
        })}
      </div>
      {uploads.jobs.some((j) => j.state !== "done") && <UploadList jobs={uploads.jobs.filter((j) => j.state !== "done")} uploads={uploads} />}
      <button type="button" className="nz-add" onClick={() => setLib(true)}>+ {media.length ? "Aur videos ya tasveerein" : "Videos ya tasveerein chunein"}</button>
      {plan && media.length > 0 && (
        <>
          <b style={{ fontSize: 12.5 }}>Aise banega: {plan.adsets.length} ad set{plan.adsets.length > 1 ? "s" : ""}, har ek {rs(plan.adsets[0].budget)} rozana</b>
          <div className="nz-plan">
            {plan.adsets.map((s, k) => (
              <div key={k} className="nz-set"><div><span>Ad set {k + 1}</span><span>{rs(s.budget)}</span></div>
                {s.ads.map((a, j) => <p key={j} title={media[a.creative]?.name}>V{a.creative + 1}{a.text ? " (naya text)" : ""} · {media[a.creative]?.name || "—"}</p>)}
              </div>
            ))}
          </div>
          {shortBy > 0 && <span style={{ ...S.muted, ...(heavy ? { color: "var(--ne-danger)" } : {}) }}>{heavy ? "Har ad set par budget zyada hai. " : ""}{shortBy} creatives aur lagayein to poore {budgetStep(budget, price)} ad sets banenge.</span>}
        </>
      )}
      {lib && <MediaLibrary storeId={storeId} pageId={pageId} instagramId={igId} onClose={() => setLib(false)} multi picked={media} onToggle={toggle} uploads={uploads} max={okBudget ? recCreatives : undefined} />}
    </>
  );
}

/** the steps of a running setup, its error with "try again", and the end */
export function RunView({ run, onRetry, doneText }) {
  return (
    <div style={{ display: "grid", gap: 8 }}>
      {run.steps.map((s) => (
        <div key={s.key} style={{ display: "flex", gap: 10, alignItems: "center", fontSize: 13 }}>
          <span style={{ width: 22, height: 22, borderRadius: 99, display: "grid", placeItems: "center", fontSize: 12, color: "#fff", background: s.state === "done" ? "var(--ne-success)" : s.state === "error" ? "var(--ne-danger)" : s.state === "run" ? "var(--ne-accent)" : "var(--ne-border)" }}>{s.state === "done" ? "✓" : s.state === "error" ? "!" : s.state === "run" ? "…" : ""}</span>
          <span style={{ fontWeight: s.state === "run" ? 700 : 500 }}>{s.label}</span>
          {s.note && <span style={{ ...S.muted, fontSize: 11.5 }}>{s.note}</span>}
        </div>
      ))}
      {run.error && <div role="alert" style={{ color: "var(--ne-danger)", fontSize: 13 }}>{run.error}</div>}
      {run.error && run.resumable && (
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <button type="button" style={S.btn(true)} onClick={() => onRetry()}>Dobara koshish (isi campaign mein)</button>
          <span style={S.muted}>Jo ban chuka hai (campaign, ad set, ads) wahi rahega, sirf baaqi banega.</span>
        </div>
      )}
      {run.done && <div style={{ color: "var(--ne-success)", fontWeight: 700 }}>{doneText}</div>}
    </div>
  );
}
