// "Setup campaign with Neezi" (user 2026-12-12): product -> budget -> identity -> Sales -> content, then Neezi writes the
// texts and builds the campaign (all PAUSED), and switches it on at the end. The steps run like the Neezi theme setup:
// a timeline; closing the window keeps it going (a small pill shows the progress). Setup rules: neeziPlan.js.
import { useEffect, useMemo, useRef, useState } from "react";
import { amApi, amError, DEFAULT_URL_TAGS } from "../../lib/metaAm";
import { S } from "./amStyles";
import MediaLibrary, { mediaKey, UploadList } from "./MediaLibrary";
import useMediaUploads from "./useMediaUploads";
import { lowestPrice, budgetTiers, budgetOptions, budgetStep, recommendedCreatives, planCampaign, NEEZI_TARGETING, neeziEnhancements } from "./neeziPlan";

const rs = (n) => `Rs ${Math.round(Number(n) || 0).toLocaleString("en-PK")}`;
const firstImage = (p) => (typeof p?.images?.[0] === "string" ? p.images[0] : p?.images?.[0]?.src) || p?.image?.src || p?.image || null;

function Step({ n, title, done, children }) {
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
function ProductPicker({ products, value, onChange }) {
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

export default function NeeziCampaignWizard({ storeId, storeName, open, onClose, onDone }) {
  const [identity, setIdentity] = useState(null);
  const [products, setProducts] = useState(null);
  const [productId, setProductId] = useState("");
  const [budget, setBudget] = useState("");
  const [pageId, setPageId] = useState("");
  const [igId, setIgId] = useState("");
  const [media, setMedia] = useState([]);
  const [lib, setLib] = useState(false);
  const [run, setRun] = useState(null); // { steps: [{ label, state }], error, done, ids }
  const running = useRef(false);
  /** adds a creative (once) or takes it out; add = true never takes out */
  const toggleMedia = (m, add) => setMedia((x) => {
    const has = x.some((y) => mediaKey(y) === mediaKey(m));
    return has ? (add ? x : x.filter((y) => mediaKey(y) !== mediaKey(m))) : [...x, m];
  });
  const uploads = useMediaUploads(storeId, (m) => toggleMedia(m, true));
  // what a failed run already made (texts, campaign, ad sets, ads): "Dobara koshish" goes on from there, no second campaign
  const made = useRef(null);

  useEffect(() => {
    if (!open || identity) return;
    amApi(storeId, "identity").then((d) => {
      setIdentity(d);
      const p = (d.pages || [])[0];
      if (p) { setPageId(p.id); setIgId(p.instagram?.id || ""); }
    });
    fetch(`https://api.eneezam.com/get-store-products?store_id=${storeId}`).then((r) => r.json()).then((d) => setProducts((d.products || []).filter((p) => p.handle && lowestPrice(p)))).catch(() => setProducts([]));
  }, [open, identity, storeId]);

  const product = useMemo(() => (products || []).find((p) => String(p.id) === productId) || null, [products, productId]);
  const price = lowestPrice(product);
  const tiers = budgetTiers(price);
  const page = (identity?.pages || []).find((p) => p.id === pageId) || null;
  const recCreatives = price && budget ? recommendedCreatives(budget, price) : 2;
  const link = product && identity?.base_url ? `${identity.base_url}/products/${product.handle}` : "";
  const ready = product && Number(budget) >= tiers.min && pageId && media.length > 0 && !uploads.active && link && identity?.pixel_id;
  const okBudget = !!product && Number(budget) >= tiers.min;
  const plan = okBudget ? planCampaign({ budget: Number(budget), price, creatives: media.length || recCreatives }) : null;
  const usedIn = (i) => (plan?.adsets || []).flatMap((s, k) => (s.ads.some((a) => a.creative === i) ? [k + 1] : []));
  const heavy = plan && media.length > 0 && plan.adsets[0].budget > tiers.min * 2 + 1;
  const shortBy = Math.max(0, recCreatives - media.length);

  const pickProduct = (id) => {
    setProductId(id);
    const p = (products || []).find((x) => String(x.id) === id);
    if (p) setBudget(String(budgetTiers(lowestPrice(p)).recommended));
  };

  const launch = async () => {
    if (running.current || !ready) return;
    running.current = true;
    const plan = planCampaign({ budget: Number(budget), price, creatives: media.length });
    const steps = [
      { key: "texts", label: `Neezi ${plan.texts} text${plan.texts > 1 ? "s" : ""} likh raha hai` },
      ...plan.adsets.flatMap((s, i) => s.ads.map((_, j) => ({ key: `ad${i}-${j}`, label: `Ad set ${i + 1} · Ad ${j + 1} ban raha hai` }))),
      { key: "live", label: "Campaign live ho rahi hai" },
    ].map((s) => ({ ...s, state: "wait" }));
    const set = (key, state, note) => setRun((r) => ({ ...r, steps: r.steps.map((s) => (s.key === key ? { ...s, state, note: note ?? s.note } : s)) }));
    const prev = made.current;
    if (!prev) made.current = { texts: null, campaignId: null, adsets: {}, ads: {} };
    const keepMade = made.current;
    setRun({ steps: steps.map((s) => (s.key === "texts" && keepMade.texts) || keepMade.ads[s.key] ? { ...s, state: "done" } : s), error: null, done: false, minimized: false });
    const fail = (key, msg) => { set(key, "error", msg); setRun((r) => ({ ...r, error: msg, resumable: !!keepMade.campaignId })); running.current = false; };

    if (!keepMade.texts) {
      set("texts", "run");
      const tx = await amApi(storeId, "neezi-texts", { title: product.title, description: product.body_html || product.description || "", price, brand: storeName, count: plan.texts });
      if (tx.error || !tx.texts?.length) return fail("texts", amError(tx) || "Text nahi bana");
      keepMade.texts = tx.texts;
    }
    const texts = keepMade.texts;
    set("texts", "done", texts[0].headline);

    const day = new Date().toLocaleDateString("en-GB").replace(/\//g, "-");
    const campaignName = `Neezi - ${product.title.slice(0, 60)} - Sales - ${day}`;
    let campaignId = keepMade.campaignId;
    let withStd = true;
    const created = { adsets: [], ads: [] };
    for (const [i, s] of plan.adsets.entries()) {
      let adsetId = keepMade.adsets[i] || null;
      for (const [j, slot] of s.ads.entries()) {
        const key = `ad${i}-${j}`;
        if (keepMade.ads[key]) continue;
        set(key, "run");
        const m = media[slot.creative];
        const t = texts[slot.text] || texts[0];
        const creative = (withStandard) => ({
          name: `V${slot.creative + 1} - ${["A", "B", "C", "D"][slot.text]}`, page_id: pageId, instagram_user_id: igId || undefined, destination: "WEBSITE", source: "media",
          video_id: m.kind === "video" ? m.id : undefined, thumbnail_url: m.kind === "video" ? m.thumbnail_url : undefined, image_hash: m.kind === "image" ? m.hash : undefined,
          messages: [t.primary], headlines: [t.headline], descriptions: [t.description || ""], cta: "SHOP_NOW", link, url_tags: DEFAULT_URL_TAGS,
          degrees_of_freedom_spec: neeziEnhancements({ withStandard }),
        });
        const body = (withStandard) => ({
          publish: false, child_status: "ACTIVE", ad_name: `V${slot.creative + 1}${["", " - Text B", " - Text C", " - Text D"][slot.text]}`, creative: creative(withStandard),
          ...(campaignId ? { campaign_id: campaignId } : { campaign_name: campaignName, objective: "OUTCOME_SALES", cbo: false, budget_sharing: false, special_ad_categories: [] }),
          ...(adsetId ? { adset_id: adsetId } : {
            adset_name: `Neezi ${product.title.slice(0, 40)} - Ad set ${i + 1} - ${s.budget}`, destination: "WEBSITE", pixel_id: identity.pixel_id,
            optimization_goal: "OFFSITE_CONVERSIONS", attribution: "7d_click_1d_view_1d_engaged", budget_mode: "daily", budget: s.budget,
            bid_strategy: "LOWEST_COST_WITHOUT_CAP", targeting_json: NEEZI_TARGETING,
          }),
        });
        const keep = (d) => {
          // whatever was made stays in use, even when the ad itself failed (else a retry would make a second campaign)
          if (d.campaign_id) { campaignId = d.campaign_id; keepMade.campaignId = campaignId; }
          if (d.adset_id && d.adset_id !== adsetId) { adsetId = d.adset_id; keepMade.adsets[i] = adsetId; created.adsets.push(d.adset_id); }
        };
        let d = await amApi(storeId, "create", body(withStd));
        keep(d);
        // Meta has retired "standard enhancements" for some accounts: the same ad without it, in the same campaign / ad set
        if (d.error && withStd && /standard enhancement/i.test(amError(d))) { withStd = false; d = await amApi(storeId, "create", body(false)); keep(d); }
        if (d.error || !d.ad_id) return fail(key, [amError(d) || "Ad nahi bana", d.repair && !d.repair.ok ? `(eNeezam ne Page ki ijazat khud lene ki koshish ki: ${d.repair.message || d.repair.step})` : ""].filter(Boolean).join(" "));
        created.ads.push(d.ad_id);
        keepMade.ads[key] = d.ad_id;
        set(key, "done");
      }
    }
    set("live", "run");
    // ad sets and ads are already On inside the paused campaign: one change starts it (and any that are still paused)
    for (let k = 0; k < 20; k++) {
      const d = await amApi(storeId, "activate-campaign", { campaign_id: campaignId });
      if (d.error) return fail("live", `${amError(d)} (campaign Paused bani hai, Ads Manager editor se "Poori campaign On" dabayein)`);
      if (d.ok) break;
      set("live", "run", `Meta ki speed limit: ${d.left ?? "kuch"} baaqi, ${d.retry_after} second ruk kar dobara`);
      await new Promise((r) => setTimeout(r, (d.retry_after || 35) * 1000));
    }
    set("live", "done");
    setRun((r) => ({ ...r, done: true, campaignId }));
    made.current = null;
    running.current = false;
    onDone?.();
  };

  const pill = run && run.minimized;
  if (!open && !pill) return null;
  if (pill || (!open && run)) {
    const cur = run.steps.find((s) => s.state === "run") || run.steps.findLast?.((s) => s.state === "done");
    return (
      <button type="button" onClick={() => setRun((r) => ({ ...r, minimized: false }))} style={{ position: "fixed", right: 16, bottom: 16, zIndex: 1000010, ...S.btn(true), borderRadius: 999, padding: "10px 16px" }}>
        {run.error ? "Neezi: masla aaya, dekhein" : run.done ? "Neezi: campaign live ✓" : `Neezi: ${cur?.label || "kaam jari"}...`}
      </button>
    );
  }

  return (
    <div className="nz" role="dialog" aria-modal="true" aria-label="Setup campaign with Neezi" style={{ position: "fixed", inset: 0, background: "rgba(15,18,30,.55)", zIndex: 1000005, display: "grid", placeItems: "center", padding: 12 }}>
      <div style={{ width: 720, maxWidth: "100%", maxHeight: "92vh", overflowY: "auto", background: "var(--ne-surface)", borderRadius: 16, boxShadow: "0 24px 70px rgba(0,0,0,.35)", padding: 18, display: "grid", gap: 12, gridTemplateColumns: "minmax(0,1fr)", boxSizing: "border-box" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
          <div><b style={{ fontSize: 17 }}>✨ Setup campaign with Neezi</b><div style={S.muted}>Sales campaign: Neezi texts likhega, ad sets aur ads banayega, phir live karega.</div></div>
          <button type="button" style={S.btn(false)} onClick={() => (run && !run.done && !run.error ? setRun((r) => ({ ...r, minimized: true })) : (setRun(null), (made.current = null), onClose()))}>{run && !run.done && !run.error ? "Chhupayein (kaam jari rahega)" : "Band karein"}</button>
        </div>

        {run ? (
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
                <button type="button" style={S.btn(true)} onClick={() => launch()}>Dobara koshish (isi campaign mein)</button>
                <span style={S.muted}>Jo ban chuka hai (campaign, ad set, ads) wahi rahega, sirf baaqi banega.</span>
              </div>
            )}
            {run.done && <div style={{ color: "var(--ne-success)", fontWeight: 700 }}>Campaign live ho gayi. Ads Manager mein dekhein.</div>}
          </div>
        ) : !identity || products === null ? <div style={S.muted}>Load ho raha hai...</div> : (
          <>
            <Step n={1} title="Product" done={!!product}>
              <ProductPicker products={products} value={productId} onChange={pickProduct} />
            </Step>

            <Step n={2} title="Budget (rozana)" done={product && Number(budget) >= tiers.min}>
              {product ? (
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
                  <label style={{ display: "grid", gap: 4, fontSize: 12 }}>Ya apna budget likhein
                    <input style={S.input} inputMode="numeric" value={budget} onChange={(e) => setBudget(e.target.value.replace(/\D/g, ""))} />
                  </label>
                  {!okBudget && <span style={{ color: "var(--ne-danger)", fontSize: 12 }}>Kam se kam {rs(tiers.min)} rozana (qeemat ka 60%).</span>}
                  {okBudget && <span style={S.muted}>{budgetStep(budget, price)}x budget: {budgetStep(budget, price)} ad set{budgetStep(budget, price) > 1 ? "s" : ""} aur {recCreatives} creatives recommended.</span>}
                </>
              ) : <span style={S.muted}>Pehle product chunein.</span>}
            </Step>

            <Step n={3} title="Identity" done={!!pageId}>
              <div style={S.grid2}>
                <label style={{ display: "grid", gap: 4, fontSize: 12 }}>Facebook Page (recommended)
                  <select style={S.input} value={pageId} onChange={(e) => { setPageId(e.target.value); const p = identity.pages.find((x) => x.id === e.target.value); setIgId(p?.instagram?.id || ""); }}>
                    {!(identity.pages || []).length && <option value="">Koi Page nahi mila</option>}
                    {(identity.pages || []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                </label>
                <label style={{ display: "grid", gap: 4, fontSize: 12 }}>Instagram
                  <select style={S.input} value={igId} onChange={(e) => setIgId(e.target.value)}>
                    <option value="">Facebook Page hi use karein</option>
                    {page?.instagram && <option value={page.instagram.id}>@{page.instagram.username}</option>}
                  </select>
                </label>
                <div style={{ fontSize: 12 }}>Threads<div style={{ ...S.muted }}>{igId ? "Instagram account use hoga" : "Facebook Page use hoga"}</div></div>
                <div style={{ fontSize: 12 }}>WhatsApp<div style={S.muted}>{page?.whatsapp || identity.whatsapp ? `+${String(page?.whatsapp || identity.whatsapp).replace(/^\+/, "")}` : "Facebook Page use hoga"}</div></div>
              </div>
            </Step>

            <Step n={4} title="Campaign" done>
              <div style={{ ...S.subBox, borderColor: "var(--ne-accent)" }}><b>Sales</b><span style={S.muted}> · website par purchase (pixel {identity.pixel_name || identity.pixel_id || "—"})</span></div>
              {!identity.pixel_id && <span style={{ color: "var(--ne-danger)", fontSize: 12 }}>Pixel connect nahi. Meta Connect mein pixel chunein.</span>}
            </Step>

            <Step n={5} title={`Content (${media.length}) · recommended ${recCreatives}`} done={media.length > 0}>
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
                      <button type="button" className="nz-x" aria-label={`${m.name || `V${i + 1}`} hatayein`} onClick={() => toggleMedia(m)}>×</button>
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
            </Step>

            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button type="button" style={S.btn(true)} disabled={!ready} onClick={() => window.confirm(`Campaign live hogi: ${rs(budget)} rozana, ${plan.adsets.length} ad sets (${product.title}). Meta is ka kharcha ad account se lega. Shuru karein?`) && launch()}>Neezi ke sath setup karein</button>
            </div>
          </>
        )}
      </div>
      {lib && <MediaLibrary storeId={storeId} pageId={pageId} instagramId={igId} onClose={() => setLib(false)} multi picked={media} onToggle={toggleMedia} uploads={uploads} max={okBudget ? recCreatives : undefined} />}
    </div>
  );
}
