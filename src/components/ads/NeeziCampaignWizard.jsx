// "Setup campaign with Neezi" (user 2026-12-12): product -> budget -> identity -> Sales -> content, then Neezi writes the
// texts and builds the campaign (all PAUSED), and switches it on at the end. The steps run like the Neezi theme setup:
// a timeline; closing the window keeps it going (a small pill shows the progress). Setup rules: neeziPlan.js.
import { useEffect, useMemo, useRef, useState } from "react";
import { amApi, amError, DEFAULT_URL_TAGS } from "../../lib/metaAm";
import { S } from "./amStyles";
import { rs, Step, ProductPicker, BudgetFields, ContentFields, RunView, useCreatives, planOf } from "./neeziParts";
import { lowestPrice, budgetTiers, planCampaign, NEEZI_TARGETING, neeziEnhancements } from "./neeziPlan";

export default function NeeziCampaignWizard({ storeId, storeName, open, onClose, onDone }) {
  const [identity, setIdentity] = useState(null);
  const [products, setProducts] = useState(null);
  const [productId, setProductId] = useState("");
  const [budget, setBudget] = useState("");
  const [pageId, setPageId] = useState("");
  const [igId, setIgId] = useState("");
  const [run, setRun] = useState(null); // { steps: [{ label, state }], error, done, ids }
  const running = useRef(false);
  const cr = useCreatives(storeId), { media } = cr;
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
  const { rec: recCreatives, plan } = planOf(price, budget, media.length);
  const link = product && identity?.base_url ? `${identity.base_url}/products/${product.handle}` : "";
  const ready = product && Number(budget) >= tiers.min && pageId && media.length > 0 && !cr.uploads.active && link && identity?.pixel_id;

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
          <RunView run={run} onRetry={launch} doneText="Campaign live ho gayi. Ads Manager mein dekhein." />
        ) : !identity || products === null ? <div style={S.muted}>Load ho raha hai...</div> : (
          <>
            <Step n={1} title="Product" done={!!product}>
              <ProductPicker products={products} value={productId} onChange={pickProduct} />
            </Step>

            <Step n={2} title="Budget (rozana)" done={product && Number(budget) >= tiers.min}>
              {product ? (
                <BudgetFields price={price} budget={budget} setBudget={setBudget} />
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
              <ContentFields storeId={storeId} pageId={pageId} igId={igId} price={price} budget={budget} cr={cr} />
            </Step>

            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button type="button" style={S.btn(true)} disabled={!ready} onClick={() => window.confirm(`Campaign live hogi: ${rs(budget)} rozana, ${plan.adsets.length} ad sets (${product.title}). Meta is ka kharcha ad account se lega. Shuru karein?`) && launch()}>Neezi ke sath setup karein</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
