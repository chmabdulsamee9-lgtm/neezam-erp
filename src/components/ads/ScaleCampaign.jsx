// "Scale" for an ad set budget (ABO) campaign (user 2026-12-19, worker /meta-am/scale, shared/meta-scale.js):
// winners = ad sets with Meta ROAS 3.5+ over the last 3 full days. They are duplicated in the same campaign with the
// same settings and the same ads on the same posts (likes and comments carry over), at the new daily budget, and go
// live at once. No timeline: "Scaling your campaign..." and then done, or the error with Retry (goes on, no 2nd copy).
import { useState } from "react";

const rs = (n) => `Rs ${Math.round(Number(n) || 0).toLocaleString()}`;

export default function ScaleCampaign({ campaign, info, call, onClose, onDone }) {
  const [mode, setMode] = useState("recommended");
  const [custom, setCustom] = useState("");
  const [state, setState] = useState("pick"); // pick | running | done | error
  const [error, setError] = useState("");
  const [jobId] = useState(() => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
  const winners = info?.winners || [];
  const nameOf = (id) => winners.find((w) => w.adset_id === id)?.name || id;
  const opts = info?.options || {};
  const customTotal = Number(custom) || 0;
  const customItems = customTotal > 0 && customTotal <= (opts.custom_max || 0)
    ? (() => { const sum = winners.reduce((s, w) => s + w.budget, 0); return winners.map((w) => ({ adset_id: w.adset_id, budget: Math.round((customTotal * w.budget) / sum) })); })()
    : [];
  const chosen = mode === "custom" ? { items: customItems, total: customTotal } : opts[mode] || { items: [] };
  const can = chosen.items?.length > 0 && state !== "running";

  const run = async () => {
    setState("running"); setError("");
    const { data: d } = await call("/meta-am/scale", { campaign_id: campaign.id, mode, custom_total: mode === "custom" ? customTotal : undefined, job_id: jobId });
    if (d?.ok) { setState("done"); onDone?.(); return; }
    setError([d?.error, d?.meta_message].filter(Boolean).join(" — ") || "Scale nahi hua");
    setState("error");
  };

  const box = { background: "var(--ne-surface)", border: "1px solid var(--ne-border)", borderRadius: 10, padding: "10px 12px" };
  const choice = (key, title, sub, body) => (
    <label key={key} style={{ ...box, display: "block", cursor: "pointer", borderColor: mode === key ? "var(--ne-accent)" : "var(--ne-border)" }}>
      <span style={{ display: "flex", gap: 8, alignItems: "center", fontWeight: 700, fontSize: 13 }}>
        <input type="radio" name="scale-mode" checked={mode === key} onChange={() => setMode(key)} disabled={state !== "pick"} />
        {title} <span style={{ fontWeight: 400, color: "var(--ne-muted)", fontSize: 12 }}>{sub}</span>
      </span>
      <div style={{ marginTop: 6, marginLeft: 24, fontSize: 12 }}>{body}</div>
    </label>
  );
  const itemsText = (p) => (p?.items || []).map((i) => <div key={i.adset_id}>{nameOf(i.adset_id)} → <b>{rs(i.budget)}/din</b> (naya ad set)</div>);

  return (
    <div onClick={state === "running" ? undefined : onClose} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.55)", zIndex: 1000000, display: "flex", alignItems: "center", justifyContent: "center", padding: 12 }}>
      <div onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Campaign scale" style={{ background: "var(--ne-surface-2)", border: "1px solid var(--ne-border)", borderRadius: 16, width: 560, maxWidth: "100%", maxHeight: "88vh", overflow: "auto", color: "var(--ne-text)", padding: 18, display: "grid", gap: 12 }}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
          <h2 style={{ margin: 0, fontSize: 15 }}>Scale: {campaign.name}</h2>
          {state !== "running" && <button type="button" aria-label="Band karein" onClick={onClose} style={{ background: "none", border: "none", color: "var(--ne-muted)", cursor: "pointer", fontSize: 20 }}>×</button>}
        </div>

        {state === "running" && <div style={{ ...box, textAlign: "center", padding: 24, fontWeight: 700 }}>Scaling your campaign...</div>}

        {state === "done" && (
          <div style={{ ...box, color: "var(--ne-success)", fontWeight: 700 }}>
            Campaign scale ho gaya ✓
            <div style={{ fontWeight: 400, color: "var(--ne-text)", fontSize: 12, marginTop: 6 }}>{itemsText(chosen)}</div>
            <div style={{ marginTop: 10 }}><button type="button" className="ne-acc-outline" onClick={onClose}>Theek hai</button></div>
          </div>
        )}

        {(state === "pick" || state === "error") && (
          <>
            <div style={{ ...box, fontSize: 12 }}>
              <div style={{ fontWeight: 700, marginBottom: 4 }}>Pichle 3 din mein 3.5+ ROAS wale ad sets</div>
              {winners.map((w) => <div key={w.adset_id}>{w.name} · ROAS <b>{w.roas.toFixed(2)}</b> · {rs(w.budget)}/din</div>)}
            </div>
            {choice("minimum", "Minimum", winners.length > 1 ? "sab se acha ad set, 100%" : "125%", itemsText(opts.minimum))}
            {choice("recommended", "Recommended", winners.length > 1 ? "har winner, 200%" : "150%", itemsText(opts.recommended))}
            {choice("custom", "Custom", `zyada se zyada ${rs(opts.custom_max)}/din`, (
              <>
                <input dir="ltr" inputMode="numeric" placeholder="Kul budget / din" value={custom} disabled={state !== "pick"} onChange={(e) => { setCustom(e.target.value.replace(/\D/g, "").slice(0, 8)); setMode("custom"); }} style={{ width: 160, padding: "5px 8px", fontSize: 12 }} />
                {customTotal > (opts.custom_max || 0) && <div style={{ color: "var(--ne-danger)", marginTop: 4 }}>Zyada se zyada {rs(opts.custom_max)}</div>}
                {mode === "custom" && itemsText({ items: customItems })}
              </>
            ))}
            <p style={{ margin: 0, fontSize: 11.5, color: "var(--ne-muted)", lineHeight: 1.6 }}>
              Winner ad set usi campaign mein duplicate hoga: wohi settings aur wohi ads, purani post ke saath (likes aur comments bhi saath). Sirf naya budget lagega aur naya ad set foran ON ho jayega. Purana ad set waisa hi rahega.
            </p>
            {state === "error" && <div role="alert" style={{ color: "var(--ne-danger)", fontSize: 12.5 }}>{error}</div>}
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button type="button" disabled={!can} onClick={run} style={{ padding: "9px 18px", borderRadius: 9, border: "none", background: "var(--ne-grad)", color: "#fff", fontWeight: 700, cursor: can ? "pointer" : "not-allowed", opacity: can ? 1 : 0.6 }}>
                {state === "error" ? "Retry" : `Scale karein (${rs(chosen.total)}/din)`}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
