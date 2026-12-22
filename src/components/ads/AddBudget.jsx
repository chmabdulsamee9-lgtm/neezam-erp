// "Add budget" on a running campaign (user 2026-12-22): the budget steps and the creatives rule of a new Neezi campaign, but in THIS
// campaign: its best ad set is duplicated (worker /meta-am/best-adset, copy-adset) once per planned ad set and gets new creatives.
// Page, link and text come from the best ad; a creative used a second time gets a new text by Neezi. The old ad sets stay as they
// are. The copies are paused until every ad is in them, then they go ON (adsets-on).
import { useEffect, useMemo, useRef, useState } from "react";
import { amApi, amError, DEFAULT_URL_TAGS } from "../../lib/metaAm";
import { S } from "./amStyles";
import { rs, Step, ProductPicker, BudgetFields, ContentFields, RunView, useCreatives, planOf } from "./neeziParts";
import { lowestPrice, budgetTiers, planCampaign, neeziEnhancements } from "./neeziPlan";

const handleOf = (link) => { const m = /\/products\/([^/?#]+)/.exec(String(link || "")); try { return m ? decodeURIComponent(m[1]).toLowerCase() : null; } catch { return null; } };
const result = (a) => { const x = a.last3 || a.last30; return x ? `ROAS ${x.roas == null ? "—" : x.roas.toFixed(2)}, ${x.purchases} orders, ${a.last3 ? "3 din" : "30 din"}` : "30 din mein nahi chala"; };

export default function AddBudget({ storeId, campaign, onClose, onDone }) {
  const [info, setInfo] = useState(null); // worker best-adset, or { error }
  const [adsetId, setAdsetId] = useState("");
  const [products, setProducts] = useState(null);
  const [identity, setIdentity] = useState(null);
  const [productId, setProductId] = useState("");
  const [typed, setTyped] = useState(null); // null = the recommended budget of the product
  const [edited, setEdited] = useState(null); // { of: ad set id, primary, headline }: the best ad's text, changed here
  const [run, setRun] = useState(null);
  const cr = useCreatives(storeId), { media } = cr;
  const running = useRef(false), made = useRef(null); // what a failed run already made: a retry goes on from there

  useEffect(() => {
    let on = true;
    amApi(storeId, "best-adset", { campaign_id: campaign.id, adset_id: adsetId || undefined }).then((d) => { if (on) setInfo(d); });
    return () => { on = false; };
  }, [storeId, campaign.id, adsetId]);
  useEffect(() => {
    let on = true;
    amApi(storeId, "identity").then((d) => on && setIdentity(d));
    fetch(`https://api.eneezam.com/get-store-products?store_id=${storeId}`).then((r) => r.json()).then((d) => on && setProducts((d.products || []).filter((p) => p.handle && lowestPrice(p)))).catch(() => on && setProducts([]));
    return () => { on = false; };
  }, [storeId]);

  const src = info?.source || null, base = (info?.adsets || []).find((a) => a.id === info.picked) || null;
  const loadingSet = !!adsetId && info && !info.error && info.picked !== adsetId;
  const linked = useMemo(() => { const h = handleOf(src?.link); return h ? (products || []).find((p) => String(p.handle).toLowerCase() === h) || null : null; }, [src, products]);
  const product = linked || (products || []).find((p) => String(p.id) === productId) || null;
  const price = lowestPrice(product);
  const budget = typed ?? (product ? String(budgetTiers(price).recommended) : "");
  const { ok, rec, plan } = planOf(price, budget, media.length);
  const pageId = src?.page_id || identity?.pages?.[0]?.id || "", igId = src?.instagram_user_id || "";
  const link = src?.link || (product && identity?.base_url ? `${identity.base_url}/products/${product.handle}` : "");
  // "Free Delivery" only when this product really gets it (user 2026-12-22): else the best ad's text is left out and Neezi writes one
  const free = info?.free_from != null && price > 0 && price >= info.free_from;
  const promises = (x) => /free\s*(home\s*)?(delivery|shipping)/i.test(x);
  const dropped = !free && promises(`${src?.headline || ""} ${src?.primary || ""} ${src?.description || ""}`);
  const words = edited && edited.of === info?.picked ? edited : dropped ? { primary: "", headline: "" } : { primary: src?.primary || "", headline: src?.headline || "" };
  const editText = (k, v) => setEdited({ ...words, of: info.picked, [k]: v });
  const ready = base && product && ok && pageId && link && media.length > 0 && !cr.uploads.active && !loadingSet;

  const launch = async () => {
    if (running.current || !ready) return;
    running.current = true;
    if (!made.current) made.current = { texts: null, adsets: {}, ads: {}, left: null };
    const keep = made.current, p = planCampaign({ budget: Number(budget), price, creatives: media.length });
    const own = words.primary.trim() && words.headline.trim() ? { primary: words.primary.trim(), headline: words.headline.trim(), description: dropped ? "" : src?.description || "" } : null;
    const need = p.texts - (own ? 1 : 0); // texts Neezi has to write
    const steps = [
      ...(need > 0 ? [{ key: "texts", label: `Neezi ${need} naya text likh raha hai` }] : []),
      ...p.adsets.flatMap((s, i) => [{ key: `set${i}`, label: `Best ad set duplicate ho raha hai (${i + 1}/${p.adsets.length})` }, ...s.ads.map((_, j) => ({ key: `ad${i}-${j}`, label: `Ad set ${i + 1}, ad ${j + 1}: naya creative lag raha hai` }))]),
      { key: "live", label: "Naye ad sets ON ho rahe hain" },
    ];
    const finished = (k) => (k === "texts" && keep.texts) || keep.ads[k] || (k.startsWith("set") && keep.adsets[k]?.ok);
    setRun({ steps: steps.map((s) => ({ ...s, state: finished(s.key) ? "done" : "wait" })), error: null, done: false, minimized: false });
    const set = (key, state, note) => setRun((r) => ({ ...r, steps: r.steps.map((s) => (s.key === key ? { ...s, state, note: note ?? s.note } : s)) }));
    const fail = (key, msg) => { set(key, "error"); setRun((r) => ({ ...r, error: msg, resumable: true, minimized: false })); running.current = false; };

    if (need > 0 && !keep.texts) {
      set("texts", "run");
      const tx = await amApi(storeId, "neezi-texts", { title: product.title, description: product.body_html || product.description || "", price, brand: identity?.store_name || undefined, count: need });
      if (tx.error || !tx.texts?.length) return fail("texts", amError(tx) || "Text nahi bana");
      keep.texts = tx.texts;
      set("texts", "done");
    }
    const texts = [...(own ? [own] : []), ...(keep.texts || [])];
    let withStd = true;
    for (const [i, s] of p.adsets.entries()) {
      const sk = `set${i}`;
      if (!keep.adsets[sk]?.ok) {
        set(sk, "run");
        const d = await amApi(storeId, "copy-adset", { adset_id: base.id, budget: s.budget, new_id: keep.adsets[sk]?.id, name: `${base.name.replace(/ - Add budget.*$/, "").slice(0, 140)} - Add budget ${i + 1} - ${s.budget}` });
        if (d.adset_id) keep.adsets[sk] = { id: d.adset_id, ok: !!d.ok };
        if (!d.ok) return fail(sk, amError(d) || "Ad set duplicate nahi hua");
        set(sk, "done");
      }
      for (const [j, slot] of s.ads.entries()) {
        const key = `ad${i}-${j}`;
        if (keep.ads[key]) continue;
        set(key, "run");
        const m = media[slot.creative], t = texts[slot.text] || texts[0], name = `${(m.name || `V${slot.creative + 1}`).replace(/\.[a-z0-9]{2,4}$/i, "").slice(0, 80)}${slot.text ? " - Text B" : ""}`;
        const make = (withStandard) => amApi(storeId, "create", {
          publish: false, child_status: "ACTIVE", campaign_id: campaign.id, adset_id: keep.adsets[sk].id, ad_name: name,
          creative: {
            name, page_id: pageId, instagram_user_id: igId || undefined, destination: "WEBSITE", source: "media",
            video_id: m.kind === "video" ? m.id : undefined, thumbnail_url: m.kind === "video" ? m.thumbnail_url : undefined, image_hash: m.kind === "image" ? m.hash : undefined,
            messages: [t.primary], headlines: [t.headline], descriptions: [t.description || ""], cta: "SHOP_NOW", link, url_tags: src?.url_tags || DEFAULT_URL_TAGS,
            degrees_of_freedom_spec: neeziEnhancements({ withStandard }),
          },
        });
        let d = await make(withStd);
        // Meta has retired "standard enhancements" for some accounts: the same ad without it
        if (d.error && withStd && /standard enhancement/i.test(amError(d))) { withStd = false; d = await make(false); }
        if (d.error || !d.ad_id) return fail(key, amError(d) || "Ad nahi bana");
        keep.ads[key] = d.ad_id;
        set(key, "done");
      }
    }
    set("live", "run");
    keep.left = keep.left || p.adsets.map((_, i) => keep.adsets[`set${i}`].id);
    for (let k = 0; keep.left.length; k++) {
      const d = await amApi(storeId, "adsets-on", { campaign_id: campaign.id, adset_ids: keep.left });
      if (Array.isArray(d.left)) keep.left = d.left;
      if (d.ok) break;
      if (d.error || k >= 40) return fail("live", amError(d) || "Meta ki speed limit, thori der baad dobara koshish karein");
      set("live", "run", `Meta ki speed limit: ${keep.left.length} baaqi, ${d.retry_after} second ruk kar dobara`);
      await new Promise((r) => setTimeout(r, (d.retry_after || 35) * 1000));
    }
    set("live", "done", "");
    setRun((r) => ({ ...r, done: true }));
    running.current = false;
    onDone?.();
  };

  const busy = run && !run.done && !run.error;
  if (run?.minimized) {
    const cur = run.steps.find((s) => s.state === "run");
    return (
      <button type="button" onClick={() => setRun((r) => ({ ...r, minimized: false }))} style={{ position: "fixed", right: 16, bottom: 16, zIndex: 1000010, ...S.btn(true), borderRadius: 999, padding: "10px 16px" }}>
        {run.done ? "Add budget: ho gaya ✓" : `Add budget: ${cur?.label || "kaam jari"}...`}
      </button>
    );
  }
  const loading = !info || products === null || identity === null;
  return (
    <div className="nz" role="dialog" aria-modal="true" aria-label="Add budget" style={{ position: "fixed", inset: 0, background: "rgba(15,18,30,.55)", zIndex: 1000005, display: "grid", placeItems: "center", padding: 12 }}>
      <div style={{ width: 720, maxWidth: "100%", maxHeight: "92vh", overflowY: "auto", background: "var(--ne-surface)", color: "var(--ne-text)", borderRadius: 16, boxShadow: "0 24px 70px rgba(0,0,0,.35)", padding: 18, display: "grid", gap: 12, gridTemplateColumns: "minmax(0,1fr)", boxSizing: "border-box", textAlign: "left", whiteSpace: "normal" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
          <div style={{ minWidth: 0 }}><b style={{ fontSize: 17 }}>Add budget</b><div style={{ ...S.muted, overflowWrap: "anywhere" }}>{campaign.name}</div></div>
          <button type="button" style={S.btn(false)} onClick={() => (busy ? setRun((r) => ({ ...r, minimized: true })) : onClose())}>{busy ? "Chhupayein (kaam jari rahega)" : "Band karein"}</button>
        </div>
        {run ? <RunView run={run} onRetry={launch} doneText="Budget add ho gaya. Naye ad sets ON hain." />
          : info?.error ? <div role="alert" style={{ color: "var(--ne-danger)", fontSize: 13 }}>{amError(info)}</div>
          : loading ? <div style={S.muted}>Best ad set dhoond raha hoon...</div> : (
            <>
              <Step n={1} title="Best ad set (yahi duplicate hoga)" done={!!base}>
                <select aria-label="Ad set" style={S.input} value={adsetId || info.picked} onChange={(e) => setAdsetId(e.target.value)}>
                  {[...info.adsets].sort((a, b) => (b.id === info.best) - (a.id === info.best)).map((a) => <option key={a.id} value={a.id}>{a.id === info.best ? "★ " : ""}{a.name} ({result(a)})</option>)}
                </select>
                {loadingSet ? <span style={S.muted}>Load ho raha hai...</span> : <span style={S.muted}>{base && `${result(base)}, abhi ${rs(base.budget)} rozana. `}{info.days ? `★ = pichle ${info.days} din ka sab se zyada ROAS. ` : ""}Audience aur settings wahi rahengi, sirf creatives naye honge. Purane ad sets waise hi chalte rahenge.</span>}
              </Step>
              <Step n={2} title="Kitna budget add karna hai (rozana)" done={ok}>
                {linked ? <span style={{ fontSize: 13 }}><b>{linked.title}</b> <span style={S.muted}>{rs(price)} se</span></span>
                  : <><span style={S.muted}>Ad ke link se product nahi mila. Budget ke hisab ke liye product chunein.</span><ProductPicker products={products} value={productId} onChange={(id) => { setProductId(id); setTyped(null); }} /></>}
                {product && <BudgetFields price={price} budget={budget} setBudget={setTyped} />}
              </Step>
              <Step n={3} title={`Naye creatives (${media.length}) · recommended ${rec}`} done={media.length > 0}>
                <ContentFields storeId={storeId} pageId={pageId} igId={igId} price={price} budget={budget} cr={cr} />
              </Step>
              <Step n={4} title={dropped ? "Text (Neezi naya likhega)" : "Text (best ad wala, badal sakte hain)"} done>
                <input aria-label="Headline" placeholder="Headline" style={S.input} value={words.headline} onChange={(e) => editText("headline", e.target.value)} />
                <textarea aria-label="Text" rows={words.primary ? 6 : 2} placeholder="Text" style={{ ...S.input, resize: "vertical", lineHeight: 1.45 }} value={words.primary} onChange={(e) => editText("primary", e.target.value)} />
                <span style={S.muted}>{dropped ? "Best ad ke text mein Free Delivery hai, lekin is product par delivery free nahi. Is liye Neezi naya text likhega. Apna text bhi likh sakte hain." : "Khali chhorein to Neezi naya text likhega."}</span>
                {!free && promises(`${words.headline} ${words.primary}`) && <span role="alert" style={{ color: "var(--ne-danger)", fontSize: 12.5 }}>Is product par delivery free nahi, "Free Delivery" hata dein.</span>}
              </Step>
              {(!pageId || !link) && <span role="alert" style={{ color: "var(--ne-danger)", fontSize: 12.5 }}>Is ad set ke ads se Facebook Page ya link nahi mila. Doosra ad set chunein.</span>}
              <div style={{ display: "flex", justifyContent: "flex-end" }}>
                <button type="button" style={{ ...S.btn(true), opacity: ready ? 1 : 0.55 }} disabled={!ready} onClick={() => window.confirm(`${rs(budget)} rozana is campaign mein add hoga, ${plan.adsets.length} naye ad sets foran live honge. Shuru karein?`) && launch()}>Budget add karein{ok ? ` (${rs(budget)}/din)` : ""}</button>
              </div>
            </>
          )}
      </div>
    </div>
  );
}
