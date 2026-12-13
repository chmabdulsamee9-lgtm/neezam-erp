// Full-screen Ads Manager editor, modelled on Meta's: the campaign -> ad sets -> ads tree on the left, the selected
// level's settings as cards in the middle, its numbers and the ad preview on the right, a save bar at the bottom.
// Edits an existing campaign (every setting Meta lets change) or builds a new campaign / ad set / ad (created paused).
import { useEffect, useMemo, useState } from "react";
import { amApi, amError, CF_URL } from "../../lib/metaAm";
import { workerFetch } from "../../lib/storeApi";
import { useStoreProducts } from "./adsShared";
import { S } from "./amStyles";
import { Section, Field, Toggle, Choice } from "./amUi";
import { TargetingEditor } from "./TargetingEditor";
import MediaLibrary from "./MediaLibrary";
import { OBJECTIVES, BID_STRATEGIES, GOALS, ATTRIBUTIONS, EVENTS, CTAS, SPECIAL, PREVIEW_FORMATS, campaignForm, adsetForm, adForm, blankAd, creativeOut, contentKey, diff } from "./amModel";
import { targetingForMeta } from "./amTargeting";

const rs = (n) => (n == null || !Number.isFinite(Number(n)) ? "—" : `Rs ${Math.round(Number(n)).toLocaleString()}`);
const objLabel = (k) => OBJECTIVES.find((o) => o[0] === k)?.[1] || k;

/** Page / Instagram picker with pictures */
function IdentityPicker({ options, value, onChange, empty, square }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const cur = options.find((o) => o.id === value);
  const r = square ? 6 : "50%", sz = square ? 40 : 28;
  const shown = q ? options.filter((o) => `${o.label} ${o.sub || ""}`.toLowerCase().includes(q.toLowerCase())) : options;
  return (
    <div style={{ position: "relative" }}>
      <button type="button" onClick={() => setOpen(!open)} style={{ ...S.input, borderRadius: 12, display: "flex", alignItems: "center", gap: 10, cursor: "pointer", textAlign: "left" }}>
        {cur?.picture ? <img src={cur.picture} alt="" width={sz} height={sz} style={{ borderRadius: r, objectFit: "cover", flexShrink: 0 }} /> : <span style={{ width: sz, height: sz, borderRadius: r, background: "var(--ne-border)", display: "grid", placeItems: "center", fontSize: 12, fontWeight: 700, flexShrink: 0 }}>{(cur?.label || "?").slice(0, 1)}</span>}
        <span style={{ flex: 1, fontWeight: 600, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{cur ? cur.label : empty}</span><span style={S.muted}>▾</span>
      </button>
      {open && (
        <div style={{ ...S.dropdown, maxHeight: 360 }}>
          {options.length > 8 && <div style={{ padding: 8, position: "sticky", top: 0, background: "var(--ne-surface)" }}><input autoFocus style={S.input} placeholder="Dhoondein" value={q} onChange={(e) => setQ(e.target.value)} /></div>}
          {shown.map((o) => (
            <button key={o.id || "none"} type="button" style={{ ...S.dropItem, display: "flex", alignItems: "center", gap: 10, background: o.id === value ? "var(--ne-accent-soft, rgba(99,102,241,.1))" : "transparent" }} onClick={() => { onChange(o.id); setOpen(false); setQ(""); }}>
              {o.picture ? <img src={o.picture} alt="" width={sz} height={sz} style={{ borderRadius: r, objectFit: "cover", flexShrink: 0 }} /> : <span style={{ width: sz, height: sz, borderRadius: r, background: "var(--ne-border)", flexShrink: 0 }} />}
              <span><b>{o.label}</b>{o.sub && <span style={{ ...S.muted, display: "block" }}>{o.sub}</span>}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Facebook feed style preview of the ad */
function AdPreview({ ad, identity }) {
  const page = identity?.pages?.find((p) => p.id === ad.page_id);
  const m = ad.media;
  const pic = m?.url || m?.thumbnail_url || m?.picture;
  const text = (ad.messages || [])[0] || "";
  const cta = CTAS.find((c) => c[0] === (ad.destination === "WHATSAPP" ? "WHATSAPP_MESSAGE" : ad.cta))?.[1];
  let host;
  try { host = ad.display_link || new URL(ad.link).hostname.toUpperCase(); } catch { host = ""; }
  return (
    <div style={{ ...S.card, padding: 0, overflow: "hidden", gap: 0 }}>
      <div style={{ padding: "10px 12px", display: "flex", gap: 8, alignItems: "center" }}>
        {page?.picture ? <img src={page.picture} alt="" width={34} height={34} style={{ borderRadius: "50%" }} /> : <span style={{ width: 34, height: 34, borderRadius: "50%", background: "var(--ne-border)" }} />}
        <div><b style={{ fontSize: 13 }}>{page?.name || "Facebook Page"}</b><div style={{ ...S.muted, fontSize: 11 }}>Sponsored · 🌐</div></div>
      </div>
      {text && <div style={{ padding: "0 12px 10px", fontSize: 12.5, whiteSpace: "pre-wrap", maxHeight: 92, overflow: "hidden" }}>{text}</div>}
      <div style={{ aspectRatio: m?.kind === "video" ? "4 / 5" : "1", background: "var(--ne-bg)", position: "relative" }}>
        {pic ? <img src={pic} alt="" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} /> : <div style={{ height: "100%", display: "grid", placeItems: "center", ...S.muted }}>Media chunein</div>}
        {m?.kind === "video" && <span style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", fontSize: 40, color: "rgba(255,255,255,.9)", textShadow: "0 2px 10px rgba(0,0,0,.5)" }}>▶</span>}
      </div>
      {m?.kind !== "post" && (
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, padding: "10px 12px", background: "var(--ne-bg)" }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ ...S.muted, fontSize: 10.5 }}>{ad.destination === "WHATSAPP" ? "WHATSAPP" : host}</div>
            <b style={{ fontSize: 13, display: "block", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{(ad.headlines || [])[0] || ""}</b>
            <div style={{ ...S.muted, fontSize: 11 }}>{(ad.descriptions || [])[0] || ""}</div>
          </div>
          {cta && cta !== "No button" && <span style={{ padding: "7px 12px", borderRadius: 6, background: "var(--ne-border)", fontSize: 12, fontWeight: 700, whiteSpace: "nowrap" }}>{cta}</span>}
        </div>
      )}
    </div>
  );
}

/** Meta's own preview (playable, per placement), like "Advanced preview" in Ads Manager */
function PlacementPreview({ storeId, adId, creative, ready, big }) {
  const [format, setFormat] = useState("MOBILE_FEED_STANDARD");
  const [res, setRes] = useState(null);
  const ckey = creative ? JSON.stringify(creative) : "";
  useEffect(() => {
    if (!ready) return undefined;
    let on = true;
    Promise.resolve().then(() => on && setRes({ loading: true }));
    const t = setTimeout(() => {
      amApi(storeId, "preview", { ad_format: format, ...(ckey ? { creative: JSON.parse(ckey) } : { ad_id: adId }) }).then((d) => on && setRes(d));
    }, ckey ? 700 : 0);
    return () => { on = false; clearTimeout(t); };
  }, [storeId, adId, ckey, format, ready]);
  const box = big ? 360 : 286;
  const w = res?.width || 320, h = res?.height || 560;
  const scale = Math.min(1, box / w);
  return (
    <div style={{ display: "grid", gap: 8 }}>
      <select style={S.input} value={format} onChange={(e) => setFormat(e.target.value)}>{PREVIEW_FORMATS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
      <div style={{ width: box, height: Math.round(h * scale), minHeight: 120, borderRadius: 10, overflow: "hidden", background: "var(--ne-bg)", border: "1px solid var(--ne-border)", position: "relative" }}>
        {res?.src && <iframe title="Ad preview" src={res.src} width={w} height={h} scrolling="no" style={{ border: 0, transform: `scale(${scale})`, transformOrigin: "0 0", display: "block" }} allow="autoplay; encrypted-media" />}
        {(!res || res.loading) && <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", ...S.muted }}>{ready ? "Preview ban raha hai..." : "Page aur media chunein"}</div>}
        {res?.error && <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", padding: 12, textAlign: "center", ...S.muted }}>{amError(res)}</div>}
      </div>
    </div>
  );
}

/** every placement side by side (Meta's "Advanced preview") */
function AllPreviews({ storeId, adId, creative, onClose }) {
  return (
    <div role="dialog" aria-modal="true" aria-label="Sab placements" onClick={onClose} style={{ position: "fixed", inset: 0, background: "rgba(15,18,30,.6)", zIndex: 1000010, overflowY: "auto", padding: 20 }}>
      <div onClick={(e) => e.stopPropagation()} style={{ background: "var(--ne-surface)", borderRadius: 14, padding: 18, maxWidth: 1200, margin: "0 auto", display: "grid", gap: 14 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}><b style={{ fontSize: 16 }}>Har placement ka preview</b><button type="button" style={S.btn(false)} onClick={onClose}>Band karein</button></div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 18 }}>
          {PREVIEW_FORMATS.slice(0, 9).map((_, i) => <PreviewAt key={i} i={i} storeId={storeId} adId={adId} creative={creative} />)}
        </div>
      </div>
    </div>
  );
}
function PreviewAt({ i, storeId, adId, creative }) {
  const [res, setRes] = useState(null);
  const [k, label] = PREVIEW_FORMATS[i];
  useEffect(() => {
    let on = true;
    amApi(storeId, "preview", { ad_format: k, ...(creative ? { creative } : { ad_id: adId }) }).then((d) => on && setRes(d));
    return () => { on = false; };
  }, [storeId, adId, creative, k]);
  const w = res?.width || 320, h = res?.height || 560, scale = Math.min(1, 340 / w);
  return (
    <div style={{ display: "grid", gap: 6, width: 340 }}>
      <b style={{ fontSize: 13 }}>{label}</b>
      <div style={{ width: 340, height: Math.round(h * scale), minHeight: 120, overflow: "hidden", borderRadius: 10, background: "var(--ne-bg)", border: "1px solid var(--ne-border)" }}>
        {res?.src ? <iframe title={label} src={res.src} width={w} height={h} scrolling="no" style={{ border: 0, transform: `scale(${scale})`, transformOrigin: "0 0" }} allow="autoplay; encrypted-media" /> : <div style={{ padding: 16, ...S.muted }}>{res?.error ? amError(res) : "Ban raha hai..."}</div>}
      </div>
    </div>
  );
}

function MultiText({ label, values, onChange, max, area, placeholder, hint }) {
  const list = values?.length ? values : [""];
  return (
    <Field label={label} hint={hint}>
      {list.map((v, i) => (
        <div key={i} style={{ display: "flex", gap: 6, alignItems: "flex-start" }}>
          {area ? <textarea style={{ ...S.input, minHeight: 90, fontFamily: "inherit" }} maxLength={max} value={v} placeholder={placeholder} onChange={(e) => onChange(list.map((x, j) => (j === i ? e.target.value : x)))} />
            : <input style={S.input} maxLength={max} value={v} placeholder={placeholder} onChange={(e) => onChange(list.map((x, j) => (j === i ? e.target.value : x)))} />}
          {list.length > 1 && <button type="button" style={{ ...S.btn(false), padding: "6px 10px" }} onClick={() => onChange(list.filter((_, j) => j !== i))}>×</button>}
        </div>
      ))}
      {list.length < 5 && <div><button type="button" style={{ ...S.btn(false), padding: "5px 10px", fontSize: 12 }} onClick={() => onChange([...list, ""])}>+ Aur option ({list.length}/5)</button></div>}
    </Field>
  );
}

function CampaignPanel({ f, set, isNew, obj, identity }) {
  return (
    <>
      <Section title="Campaign name" done={!!f.name}><input style={S.input} value={f.name} onChange={(e) => set({ name: e.target.value })} placeholder="Jaise: Toothpaste - Sales - Dec" /></Section>
      <Section title="Campaign details" done>
        <Field label="Buying type"><span style={{ fontSize: 13 }}>Auction</span></Field>
        <Field label="Campaign objective" hint={isNew ? null : "Objective campaign banne ke baad Meta nahi badalne deta."}>
          {isNew ? <div style={S.grid2}>{OBJECTIVES.map(([k, l, t]) => <Choice key={k} on={f.objective === k} title={l} text={t} onClick={() => set({ objective: k })} />)}</div> : <b style={{ fontSize: 13 }}>{objLabel(f.objective)}</b>}
        </Field>
        <Field label="Special ad categories" hint="Sirf tab jab ad credit, naukri, ghar ya siyasat ke baare mein ho.">
          {isNew ? <div style={S.posGrid}>{SPECIAL.map(([k, l]) => <label key={k} style={S.check}><input type="checkbox" checked={f.special_ad_categories.includes(k)} onChange={(e) => set({ special_ad_categories: e.target.checked ? [...f.special_ad_categories, k] : f.special_ad_categories.filter((x) => x !== k) })} />{l}</label>)}</div>
            : <span style={{ fontSize: 13 }}>{f.special_ad_categories.length ? f.special_ad_categories.join(", ") : "None"}</span>}
        </Field>
        {f.objective === "OUTCOME_SALES" && (
          <Field label="Product data (catalog)" hint="On karein to ad catalog ke products khud dikhata hai (Advantage+ catalog ads): har shakhs ko us ke pasand ke products.">
            {isNew ? (identity?.catalog_id
              ? <Toggle on={!!f.catalog} label={f.catalog ? `Catalog: ${identity.catalog_name || identity.catalog_id}` : "Off: apni video / tasveer"} onChange={(v) => set({ catalog: v })} />
              : <span style={S.muted}>No catalog available (Meta Connect mein catalog chunein)</span>)
              : <b style={{ fontSize: 13 }}>{f.catalog ? `Catalog ${f.catalog_id}` : "No catalog"}</b>}
          </Field>
        )}
      </Section>
      <Section title="Budget" done={!f.cbo || !!f.budget} right={f.cbo ? <span style={{ ...S.chip, background: "rgba(16,185,129,.14)" }}>Advantage+ on</span> : null}>
        <Field label="Budget strategy">
          {isNew ? (
            <div style={S.grid2}>
              <Choice on={f.cbo} title="Campaign budget" text="Meta budget ko behtar ad sets mein khud baant'ta hai (Advantage+)" onClick={() => set({ cbo: true })} />
              <Choice on={!f.cbo} title="Ad set budget" text="Har ad set ka apna budget; jahan rakha wahi kharch" onClick={() => set({ cbo: false })} />
            </div>
          ) : <b style={{ fontSize: 13 }}>{f.cbo ? "Campaign budget (Advantage+)" : "Ad set budget"}</b>}
        </Field>
        {f.cbo && (
          <div style={S.grid2}>
            <Field label="Budget">
              <div style={{ display: "flex", gap: 6 }}>
                {isNew ? <select style={{ ...S.input, width: 150 }} value={f.budget_mode} onChange={(e) => set({ budget_mode: e.target.value })}><option value="daily">Daily budget</option><option value="lifetime">Lifetime budget</option></select> : <span style={{ ...S.input, width: 150, display: "flex", alignItems: "center" }}>{f.budget_mode === "lifetime" ? "Lifetime" : "Daily"}</span>}
                <input type="number" style={S.input} value={f.budget} onChange={(e) => set({ budget: e.target.value })} placeholder="Rs" />
              </div>
              {f.budget_mode === "daily" && f.budget && <span style={S.muted}>Roz takreeban {rs(f.budget)}; kisi din zyada se zyada {rs(f.budget * 1.75)} aur hafte mein {rs(f.budget * 7)}.</span>}
            </Field>
            <Field label="Campaign bid strategy">
              <select style={S.input} value={f.bid_strategy} onChange={(e) => set({ bid_strategy: e.target.value })}>{BID_STRATEGIES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
              <span style={S.muted}>{BID_STRATEGIES.find((b) => b[0] === f.bid_strategy)?.[2]}</span>
            </Field>
          </div>
        )}
        {!f.cbo && (
          <Field label="Budget sharing" hint="Ad sets apne budget ka 20% tak un ad sets ko de sakte hain jin ke results behtar hain (Meta ka 'Share some of your budget with other ad sets').">
            <Toggle on={!!f.budget_sharing} label={f.budget_sharing ? "On: ad sets 20% tak budget share karein" : "Off"} onChange={(v) => set({ budget_sharing: v })} />
          </Field>
        )}
        <Field label="Campaign spending limit (optional)" hint="Poori campaign ka kul kharch is se zyada nahi hoga. Khaali chhorein to koi limit nahi.">
          <div style={{ display: "flex", gap: 6, maxWidth: 320 }}>
            <input type="number" style={S.input} value={f.spend_cap} onChange={(e) => set({ spend_cap: e.target.value })} placeholder="Rs (None added)" />
            {f.spend_cap !== "" && <button type="button" style={S.btn(false)} onClick={() => set({ spend_cap: "" })}>Hatayein</button>}
          </div>
        </Field>
        {obj?.budget_remaining != null && <span style={S.muted}>Bacha budget: {rs(obj.budget_remaining)}</span>}
      </Section>
    </>
  );
}

function AdsetPanel({ storeId, f, set, isNew, campaign, identity, audiences, obj }) {
  const objective = campaign?.objective || "OUTCOME_SALES";
  const goals = GOALS[objective] || GOALS.OUTCOME_SALES;
  const cbo = !!campaign?.cbo;
  const [wa, setWa] = useState(identity?.whatsapp ? `0${String(identity.whatsapp).slice(2)}` : "");
  const [waMsg, setWaMsg] = useState("");
  const saveWa = async () => { const d = await amApi(storeId, "whatsapp", { number: wa }); setWaMsg(d.error ? amError(d) : "Number save ho gaya."); };
  return (
    <>
      <Section title="Ad set name" done={!!f.name}><input style={S.input} value={f.name} onChange={(e) => set({ name: e.target.value })} placeholder="Jaise: Pakistan 18-45 Advantage+" /></Section>
      <Section title="Conversion" done>
        <Field label="Conversion location">
          {isNew ? (
            <div style={S.grid2}>
              <Choice on={f.destination === "WEBSITE"} title="Website" text="Log store ke product page par jayein" onClick={() => set({ destination: "WEBSITE" })} />
              <Choice on={f.destination === "WHATSAPP"} title="WhatsApp" text="Log WhatsApp par message karein" onClick={() => set({ destination: "WHATSAPP", optimization_goal: "CONVERSATIONS" })} />
            </div>
          ) : <b style={{ fontSize: 13 }}>{obj?.destination_type === "WHATSAPP" ? "WhatsApp" : obj?.destination_type && obj.destination_type !== "UNDEFINED" ? obj.destination_type : "Website"}</b>}
        </Field>
        {f.destination === "WHATSAPP" && (
          <Field label="WhatsApp number" hint="Yeh number Facebook Page se juda hona chahiye (Page settings › Linked accounts › WhatsApp).">
            <div style={{ display: "flex", gap: 6 }}><input style={S.input} inputMode="tel" placeholder="03xxxxxxxxx" value={wa} onChange={(e) => setWa(e.target.value)} /><button type="button" style={S.btn(false)} onClick={saveWa}>Save</button></div>
            {waMsg && <span style={S.muted}>{waMsg}</span>}
          </Field>
        )}
        <div style={S.grid2}>
          <Field label="Performance goal">
            {isNew ? <select style={S.input} value={f.optimization_goal || (f.destination === "WHATSAPP" ? "CONVERSATIONS" : goals[0][0])} onChange={(e) => set({ optimization_goal: e.target.value })}>{goals.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
              : <b style={{ fontSize: 13 }}>{goals.find((g) => g[0] === obj?.optimization_goal)?.[1] || obj?.optimization_goal}</b>}
          </Field>
          {f.destination === "WEBSITE" && ["OUTCOME_SALES", "OUTCOME_LEADS"].includes(objective) && (
            <Field label={`Conversion event · ${(() => { const px = obj?.promoted_object?.pixel_id || identity?.pixel_id; return !px ? "pixel connect nahi" : String(px) === String(identity?.pixel_id) && identity?.pixel_name ? `${identity.pixel_name} (${px})` : `Pixel ${px}`; })()}`}>
              {isNew ? <select style={S.input} value={f.event} onChange={(e) => set({ event: e.target.value })}>{EVENTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select> : <b style={{ fontSize: 13 }}>{obj?.promoted_object?.custom_event_type || "—"}</b>}
            </Field>
          )}
          {campaign?.catalog && (
            <Field label="Product set (catalog)" hint="Ad mein in products se Meta khud chunega.">
              {isNew ? <select style={S.input} value={f.product_set_id} onChange={(e) => set({ product_set_id: e.target.value })}>
                <option value="">Product set chunein</option>{(identity?.product_sets || []).map((p) => <option key={p.id} value={p.id}>{p.name}{p.count != null ? ` (${p.count})` : ""}</option>)}
              </select> : <b style={{ fontSize: 13 }}>{(identity?.product_sets || []).find((p) => p.id === f.product_set_id)?.name || f.product_set_id || "—"}</b>}
            </Field>
          )}
          <Field label="Attribution setting">
            {isNew ? <select style={S.input} value={f.attribution} onChange={(e) => set({ attribution: e.target.value })}>{ATTRIBUTIONS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select> : <b style={{ fontSize: 13 }}>{ATTRIBUTIONS.find((a) => a[0] === f.attribution)?.[1] || "Standard"}</b>}
          </Field>
          {["COST_CAP", "LOWEST_COST_WITH_BID_CAP"].includes(cbo ? campaign.bid_strategy : f.bid_strategy) && <Field label={(cbo ? campaign.bid_strategy : f.bid_strategy) === "COST_CAP" ? "Cost per result goal (Rs)" : "Bid cap (Rs)"}><input type="number" style={S.input} value={f.bid_amount} onChange={(e) => set({ bid_amount: e.target.value })} /></Field>}
          {(cbo ? campaign.bid_strategy : f.bid_strategy) === "LOWEST_COST_WITH_MIN_ROAS" && <Field label="ROAS goal (jaise 2.5)"><input type="number" step="0.1" style={S.input} value={f.roas_floor} onChange={(e) => set({ roas_floor: e.target.value })} /></Field>}
        </div>
      </Section>
      <Section title="Budget & schedule" done>
        {!cbo ? (
          <div style={S.grid2}>
            <Field label="Budget">
              <div style={{ display: "flex", gap: 6 }}>
                {isNew ? <select style={{ ...S.input, width: 150 }} value={f.budget_mode} onChange={(e) => set({ budget_mode: e.target.value })}><option value="daily">Daily budget</option><option value="lifetime">Lifetime budget</option></select> : <span style={{ ...S.input, width: 150, display: "flex", alignItems: "center" }}>{f.budget_mode === "lifetime" ? "Lifetime" : "Daily"}</span>}
                <input type="number" style={S.input} value={f.budget} onChange={(e) => set({ budget: e.target.value })} placeholder="Rs" />
              </div>
            </Field>
            <Field label="Bid strategy"><select style={S.input} value={f.bid_strategy} onChange={(e) => set({ bid_strategy: e.target.value })}>{BID_STRATEGIES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
          </div>
        ) : (
          <>
            <Field label="Budget strategy"><span style={{ fontSize: 13 }}>Campaign budget ({campaign?.budget_mode === "lifetime" ? "lifetime" : "daily"} {campaign?.budget ? rs(campaign.budget) : ""}) Meta behtar ad sets mein khud baant'ta hai.</span></Field>
            {campaign?.budget_mode === "lifetime" ? (
              <Field label="Ad set spending limits (optional) · lifetime" hint="Campaign ke lifetime budget mein se is ad set par kul kam az kam / zyada se zyada kitna kharch ho.">
                <div style={S.grid2}>
                  <input type="number" style={S.input} value={f.lifetime_min_spend_target} onChange={(e) => set({ lifetime_min_spend_target: e.target.value })} placeholder="Minimum (Rs)" />
                  <input type="number" style={S.input} value={f.lifetime_spend_cap} onChange={(e) => set({ lifetime_spend_cap: e.target.value })} placeholder="Maximum (Rs)" />
                </div>
              </Field>
            ) : (
              <Field label="Ad set spending limits (optional) · daily" hint="Campaign budget mein se is ad set par roz kam az kam / zyada se zyada kitna kharch ho. Khaali = None.">
                <div style={S.grid2}>
                  <input type="number" style={S.input} value={f.daily_min_spend_target} onChange={(e) => set({ daily_min_spend_target: e.target.value })} placeholder="Daily minimum (Rs)" />
                  <input type="number" style={S.input} value={f.daily_spend_cap} onChange={(e) => set({ daily_spend_cap: e.target.value })} placeholder="Daily maximum (Rs)" />
                </div>
              </Field>
            )}
          </>
        )}
        <div style={S.grid2}>
          <Field label="Start date"><input type="datetime-local" style={S.input} value={f.start_time} onChange={(e) => set({ start_time: e.target.value })} /></Field>
          <Field label={`End date${f.budget_mode === "lifetime" || campaign?.budget_mode === "lifetime" ? "" : " (optional)"}`}><input type="datetime-local" style={S.input} value={f.end_time} onChange={(e) => set({ end_time: e.target.value })} /></Field>
        </div>
      </Section>
      <TargetingEditor storeId={storeId} value={f.targeting} onChange={(t) => set({ targeting: t })} audiences={audiences} />
    </>
  );
}

function AdPanel({ storeId, a, set, isNew, identity, destination, onConnectPages, onApplyContent, busy, catalog, productSetId }) {
  const [lib, setLib] = useState(false);
  const products = useStoreProducts(storeId, identity?.base_url);
  const pages = useMemo(() => identity?.pages || [], [identity]);
  // Instagram: the chosen Page's own account; when the Page has none, the business's named accounts (user 2026-12-12)
  const page = pages.find((p) => p.id === a.page_id) || null;
  const igs = useMemo(() => {
    if (page?.instagram) return [page.instagram];
    const all = (identity?.instagram_accounts || []).filter((x) => x.username);
    return all.filter((x, i) => all.findIndex((y) => y.id === x.id) === i);
  }, [page, identity]);
  const waNumber = page?.whatsapp || identity?.whatsapp || null;
  const m = a.media;
  const usesPost = m?.kind === "post" || m?.kind === "instagram";
  const needConnect = identity && (!identity.page_permission || !identity.instagram_permission);
  const setupOn = [(a.site_links || []).some((x) => x.title && x.url), !!a.associated_product_set_id].filter(Boolean).length;
  const enh = Object.entries(a.enhancements || {}).filter(([k]) => !["site_extensions", "product_extensions"].includes(k));
  return (
    <>
      <Section title="Ad name" done={!!a.name}><input style={S.input} value={a.name} onChange={(e) => set({ name: e.target.value })} placeholder="Jaise: Video 7 - Shop now" /></Section>
      <Section title="Identity" done={!!a.page_id} hint="Ad kis naam aur tasveer se chalega."
        right={null}>
        <div style={S.grid2}>
          <Field label="Facebook Page">
            <IdentityPicker value={a.page_id} onChange={(id) => { const p = pages.find((x) => x.id === id); set({ page_id: id, instagram_user_id: p?.instagram?.id || a.instagram_user_id }); }} empty={pages.length ? "Page chunein" : "Koi Page nahi mila"}
              options={pages.map((p) => ({ id: p.id, label: p.name, picture: p.picture, sub: p.instagram ? `Instagram @${p.instagram.username}` : `ID ${p.id}` }))} />
            {!pages.some((p) => p.id === a.page_id) && <input dir="ltr" style={S.input} inputMode="numeric" value={a.page_id} onChange={(e) => set({ page_id: e.target.value.replace(/\D/g, "") })} placeholder="Ya Page ID likhein" />}
          </Field>
          <Field label="Instagram account">
            <IdentityPicker value={a.instagram_user_id} onChange={(id) => set({ instagram_user_id: id })} empty="Facebook Page hi use karein"
              options={[{ id: "", label: "Facebook Page hi use karein", sub: "Instagram par Page ka naam aur tasveer" }, ...igs.map((x) => ({ id: x.id, label: `@${x.username || x.id}`, picture: x.picture }))]} />
          </Field>
          <Field label="Threads profile">
            <div style={{ ...S.input, display: "flex", alignItems: "center", color: "var(--ne-muted)" }}>{a.instagram_user_id ? "Instagram account use hoga" : "Facebook Page use hoga"}</div>
          </Field>
          <Field label="WhatsApp phone number">
            <div style={{ ...S.input, display: "flex", alignItems: "center", color: waNumber ? "var(--ne-text)" : "var(--ne-muted)" }}>{waNumber ? `+${String(waNumber).replace(/^\+/, "")}` : "Facebook Page use hoga"}</div>
          </Field>
        </div>
        {needConnect && <p style={S.muted}>Pages ke naam, tasveerein aur Instagram ke liye Meta Connect page se store ko ek dafa dobara connect karein (ab ek hi connect mein sab ijazat aati hai).</p>}
      </Section>
      <Section title="Ad creative" done={!!m || a.catalog_ad} hint="Media, text aur button.">
        {catalog && (
          <Field label="Creative source">
            <div style={S.grid2}>
              <Choice on={!a.catalog_ad} title="Manual upload" text="Apni video / tasveer" onClick={() => set({ catalog_ad: false })} />
              <Choice on={!!a.catalog_ad} title="Catalog (product media)" text="Catalog ke products ki tasveerein, Meta khud chunega" onClick={() => set({ catalog_ad: true, product_set_id: productSetId || a.product_set_id })} />
            </div>
          </Field>
        )}
        {!a.catalog_ad && <Field label="Media">
          <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
            <div style={{ width: 120, aspectRatio: m?.width && m?.height ? `${m.width} / ${m.height}` : "1", maxHeight: 200, borderRadius: 10, border: "1px solid var(--ne-border)", overflow: "hidden", background: "#111", display: "grid", placeItems: "center" }}>
              {(m?.url || m?.thumbnail_url || m?.picture) ? <img src={m.url || m.thumbnail_url || m.picture} alt="" style={{ width: "100%", height: "100%", objectFit: "contain" }} /> : <span style={S.muted}>Koi media nahi</span>}
            </div>
            <div style={{ display: "grid", gap: 6 }}>
              <b style={{ fontSize: 13 }}>{m ? { image: "Tasveer", video: "Video", post: "Facebook post", instagram: "Instagram post" }[m.kind] : "Video ya tasveer chunein"}</b>
              {m?.name && <span style={S.muted}>{String(m.name).slice(0, 60)}</span>}
              <div style={{ display: "flex", gap: 6 }}><button type="button" style={S.btn(true)} onClick={() => setLib(true)}>{m ? "Media badlein" : "Media library"}</button>{m && <button type="button" style={S.btn(false)} onClick={() => set({ media: null })}>Hatayein</button>}</div>
            </div>
          </div>
        </Field>}
        {!usesPost && (
          <>
            <MultiText label="Primary text" area max={2000} values={a.messages} onChange={(v) => set({ messages: v })} placeholder="Ad ka asal paigham" hint="Ek se zyada likhein to Meta har shakhs ke liye behtar wala dikhata hai (optimize text per person)." />
            <MultiText label="Headline" max={255} values={a.headlines} onChange={(v) => set({ headlines: v })} placeholder="Mukhtasar headline" />
            <MultiText label="Description" max={255} values={a.descriptions} onChange={(v) => set({ descriptions: v })} placeholder="Optional" />
          </>
        )}
        {m?.kind === "post" && <p style={S.muted}>Facebook post wesi hi chalegi: us ka text, link aur button post wala.</p>}
        {destination !== "WHATSAPP" && m?.kind !== "post" && (
          <div style={S.grid2}>
            <Field label="Call to action"><select style={S.input} value={a.cta} onChange={(e) => set({ cta: e.target.value })}>{CTAS.filter((c) => !["WHATSAPP_MESSAGE"].includes(c[0])).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
          </div>
        )}
        <Field label="Multi-advertiser ads"><Toggle on={a.multi_advertiser} label={a.multi_advertiser ? "On: ad doosre ads ke sath bhi dikh sakta hai" : "Off"} onChange={(v) => set({ multi_advertiser: v })} /></Field>
      </Section>
      {destination !== "WHATSAPP" && !a.catalog_ad && (m?.kind === "image" || m?.kind === "video") && (
        <Section title={`Creative setup (${setupOn}/2)`} done hint="Meta ki tarah: ad ke neeche site links aur catalog ke products (Meta tab dikhata hai jab results behtar hon).">
          <Field label="Site links" hint="Ad ke neeche aur links (sirf Facebook feed). Har link ka chhota naam (25 harf) aur URL.">
            {(a.site_links || []).map((l, i) => (
              <div key={i} style={{ display: "flex", gap: 6 }}>
                <input style={{ ...S.input, maxWidth: 200 }} maxLength={25} placeholder="Naam (jaise Toothpaste)" value={l.title} onChange={(e) => set({ site_links: a.site_links.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)) })} />
                <input dir="ltr" style={S.input} placeholder="https://..." value={l.url} onChange={(e) => set({ site_links: a.site_links.map((x, j) => (j === i ? { ...x, url: e.target.value.trim() } : x)) })} />
                <button type="button" style={{ ...S.btn(false), padding: "6px 10px" }} onClick={() => set({ site_links: a.site_links.filter((_, j) => j !== i) })}>×</button>
              </div>
            ))}
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {(a.site_links || []).length < 10 && <button type="button" style={{ ...S.btn(false), padding: "5px 10px", fontSize: 12 }} onClick={() => set({ site_links: [...(a.site_links || []), { title: "", url: "" }] })}>+ Site link</button>}
              {(a.site_links || []).length < 10 && products.length > 0 && (
                <select style={{ ...S.input, maxWidth: 260 }} value="" onChange={(e) => { const p = products.find((x) => x.url === e.target.value); if (p) set({ site_links: [...(a.site_links || []), { title: p.title.slice(0, 25), url: p.url }] }); }}>
                  <option value="">+ Store ka product as site link</option>{products.map((p) => <option key={p.handle} value={p.url}>{p.title}</option>)}
                </select>
              )}
            </div>
          </Field>
          <Field label="Products" hint="Catalog ke products ad ke neeche dikhein (Meta ka 'Show products').">
            {identity?.catalog_id ? (
              <select style={S.input} value={a.associated_product_set_id} onChange={(e) => set({ associated_product_set_id: e.target.value })}>
                <option value="">Off</option>{(identity.product_sets || []).map((p) => <option key={p.id} value={p.id}>{p.name}{p.count != null ? ` (${p.count} products)` : ""}</option>)}
              </select>
            ) : <span style={S.muted}>No catalog available (Meta Connect mein catalog chunein)</span>}
          </Field>
        </Section>
      )}
      {enh.length > 0 && (
        <Section title={`Advantage+ creative enhancements (${enh.filter(([, x]) => x?.enroll_status === "OPT_IN").length}/${enh.length})`} done
          hint="Meta ad ko har shakhs ke hisaab se thora badal deta hai. Yahan har feature on / off karein (naya content lagane par lagta hai).">
          <div style={S.posGrid}>
            {enh.map(([k, v]) => (
              <label key={k} style={S.check}>
                <input type="checkbox" checked={v?.enroll_status === "OPT_IN"} onChange={(e) => set({ enhancements: { ...a.enhancements, [k]: { ...(v || {}), enroll_status: e.target.checked ? "OPT_IN" : "OPT_OUT" } } })} />
                {k.replace(/_/g, " ")}
              </label>
            ))}
          </div>
        </Section>
      )}
      {m?.kind !== "post" && (
        <Section title="Destination" done={destination === "WHATSAPP" || /^https:\/\//.test(a.link)}>
          {destination === "WHATSAPP" ? <p style={{ fontSize: 13, margin: 0 }}>Button "Send WhatsApp message": customer Page se jude WhatsApp number par chat kholega.</p> : (
            <>
              <div style={S.grid2}>
                <Field label="Store ka product">
                  <IdentityPicker square value={products.find((p) => p.url === a.link)?.url || (a.link === identity?.base_url ? a.link : "")} onChange={(v) => v && set({ link: v })}
                    empty={products.length ? "Product chunein" : "Products load ho rahe hain..."}
                    options={[...(identity?.base_url ? [{ id: identity.base_url, label: "Store ka home page", sub: identity.base_url.replace("https://", "") }] : []), ...products.map((p) => ({ id: p.url, label: p.title, picture: p.image, sub: `/products/${p.handle}` }))]} />
                </Field>
                <Field label="Display link (optional)"><input style={S.input} value={a.display_link} onChange={(e) => set({ display_link: e.target.value })} placeholder={identity?.base_url?.replace("https://", "") || "store.pk"} /></Field>
              </div>
              <Field label="Website URL"><input dir="ltr" style={S.input} value={a.link} onChange={(e) => set({ link: e.target.value.trim() })} placeholder="https://..." /></Field>
            </>
          )}
        </Section>
      )}
      <Section title="Tracking" done hint="Is ad account ka pixel khud track hota hai.">
        <Field label="Website events"><span style={{ fontSize: 13 }}>{identity?.pixel_id ? <><b>{identity.pixel_name || "Pixel"}</b> <span style={S.muted}>({identity.pixel_id})</span></> : "Pixel connect nahi (Meta Connect mein chunein)"}</span></Field>
        <Field label="URL parameters" hint="Orders mein Meta ka campaign / ad set / ad naam aata hai (utm)."><input dir="ltr" style={S.input} value={a.url_tags} onChange={(e) => set({ url_tags: e.target.value })} /></Field>
      </Section>
      {!isNew && (
        <div style={{ ...S.card, borderColor: "var(--ne-accent)" }}>
          <b style={{ fontSize: 13.5 }}>Content badalna</b>
          <p style={{ ...S.muted, margin: 0 }}>Meta purana content nahi badalta: naya content banta hai aur ad us par chala jata hai (Meta dobara review karta hai). Sirf naam ya On/Off ke liye neeche "Save" kaafi hai.</p>
          <div><button type="button" style={S.btn(true)} disabled={busy} onClick={onApplyContent}>{busy ? "Laga raha hoon..." : "Naya content lagayein"}</button></div>
        </div>
      )}
      {lib && <MediaLibrary storeId={storeId} pageId={a.page_id} instagramId={a.instagram_user_id} onConnectPages={onConnectPages} onClose={() => setLib(false)} onPick={(media) => { set({ media }); setLib(false); }} />}
    </>
  );
}

/**
 * start: { level, id } to edit (tree: the AdsTree data); or create: { campaign } / { adset } / {} for a new one
 */
export default function AdsManagerEditor({ storeId, tree, start, create, onClose, onChanged, onNewChild }) {
  const isCreate = !!create;
  const [identity, setIdentity] = useState(null);
  const [audiences, setAudiences] = useState([]);
  const [sel, setSel] = useState(isCreate ? { level: create.adset ? "ad" : create.campaign ? "adset" : "campaign", id: "new" } : start);
  const [objs, setObjs] = useState({}); // "level:id" -> Meta object
  const [forms, setForms] = useState({}); // "level:id" -> form
  const [base, setBase] = useState({}); // "level:id" -> form as loaded
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const [allPrev, setAllPrev] = useState(false);

  useEffect(() => {
    let on = true;
    amApi(storeId, "identity").then((d) => on && setIdentity(d));
    amApi(storeId, "audiences").then((d) => on && setAudiences(d.items || []));
    return () => { on = false; };
  }, [storeId]);

  // the tree of the campaign being edited
  const campaignId = isCreate ? create.campaign?.id || create.adset?.campaign_id || null
    : start.level === "campaign" ? start.id : start.level === "adset" ? tree?.adsets?.find((x) => x.id === start.id)?.campaign_id : tree?.ads?.find((x) => x.id === start.id)?.campaign_id;
  const camp = tree?.campaigns?.find((c) => c.id === campaignId);
  const sets = (tree?.adsets || []).filter((x) => x.campaign_id === campaignId);
  const adsOf = (sid) => (tree?.ads || []).filter((x) => x.adset_id === sid);
  const key = `${sel.level}:${sel.id}`;

  // load the selected object (edit) or make the new forms (create)
  useEffect(() => {
    if (forms[key]) return undefined;
    let on = true;
    if (sel.id === "new") {
      if (sel.level === "ad" && !identity) return undefined;
      const f = sel.level === "campaign" ? campaignForm({}) : sel.level === "adset" ? adsetForm({}) : blankAd(identity);
      Promise.resolve().then(() => on && (setForms((x) => ({ ...x, [key]: f })), setBase((x) => ({ ...x, [key]: f }))));
      return () => { on = false; };
    }
    amApi(storeId, "get", { level: sel.level, id: sel.id }).then((d) => {
      if (!on) return;
      if (d.error) { setMsg({ err: true, text: amError(d) }); return; }
      const f = sel.level === "campaign" ? campaignForm(d.object) : sel.level === "adset" ? adsetForm(d.object) : adForm(d.object, identity);
      setObjs((x) => ({ ...x, [key]: d.object }));
      setForms((x) => ({ ...x, [key]: f }));
      setBase((x) => ({ ...x, [key]: JSON.parse(JSON.stringify(f)) }));
    });
    return () => { on = false; };
  }, [key, sel, storeId, identity, forms]);

  // the campaign settings an ad set needs (objective, budget strategy) — loaded in the background
  useEffect(() => {
    if (!campaignId || forms[`campaign:${campaignId}`]) return;
    amApi(storeId, "get", { level: "campaign", id: campaignId }).then((d) => {
      if (d.error) return;
      const f = campaignForm(d.object);
      setObjs((x) => ({ ...x, [`campaign:${campaignId}`]: d.object }));
      setForms((x) => (x[`campaign:${campaignId}`] ? x : { ...x, [`campaign:${campaignId}`]: f }));
      setBase((x) => (x[`campaign:${campaignId}`] ? x : { ...x, [`campaign:${campaignId}`]: JSON.parse(JSON.stringify(f)) }));
    });
  }, [campaignId, storeId, forms]);

  const f = forms[key];
  const set = (patch) => setForms((x) => ({ ...x, [key]: { ...x[key], ...patch } }));
  const campForm = isCreate && !create.campaign && !create.adset ? forms["campaign:new"] : forms[`campaign:${campaignId}`];
  const adsetFormNow = isCreate && !create.adset ? forms["adset:new"] : sel.level === "ad" && !isCreate ? forms[`adset:${tree?.ads?.find((x) => x.id === sel.id)?.adset_id}`] : null;
  const destination = sel.level === "ad" && !isCreate ? f?.destination : (adsetFormNow?.destination || "WEBSITE");
  const dirty = !isCreate && f && base[key] && Object.keys(diff(sel.level, f, base[key])).length > 0;

  const connectPages = async () => {
    const { data } = await workerFetch(CF_URL, "/meta-oauth-start", { method: "POST", body: JSON.stringify({ store_id: storeId, return_to: window.location.origin, pages: true }) });
    if (data?.url) window.location.href = data.url; else setMsg({ err: true, text: data?.error || "Meta connect nahi khula" });
  };

  const save = async () => {
    setBusy(true); setMsg(null);
    const fields = diff(sel.level, f, base[key]);
    const d = await amApi(storeId, "update", { level: sel.level, id: sel.id, fields });
    setBusy(false);
    if (d.error) { setMsg({ err: true, text: amError(d) }); return; }
    setBase((x) => ({ ...x, [key]: JSON.parse(JSON.stringify(f)) }));
    setMsg({ text: "Save ho gaya. Meta par tabdeeli lag gayi." });
    onChanged?.();
  };
  const applyContent = async () => {
    setBusy(true); setMsg(null);
    const d = await amApi(storeId, "ad-content", { ad_id: sel.id, creative: { ...creativeOut(f, f.destination), name: `${f.name || "Ad"} ${new Date().toISOString().slice(0, 10)}` } });
    setBusy(false);
    setMsg(d.error ? { err: true, text: amError(d) } : { text: "Naya content ad par lag gaya. Meta dobara review karega." });
    if (!d.error) onChanged?.();
  };
  const duplicate = async () => {
    if (!window.confirm(`Yeh ${sel.level === "campaign" ? "campaign (sab ad sets aur ads ke sath)" : sel.level === "adset" ? "ad set (sab ads ke sath)" : "ad"} duplicate karein? Copy paused banegi.`)) return;
    setBusy(true); setMsg(null);
    const d = await amApi(storeId, "duplicate", { level: sel.level, id: sel.id });
    setBusy(false);
    if (d.error) { setMsg({ err: true, text: amError(d) }); return; }
    setMsg({ text: `Duplicate ban gaya (paused)${d.id ? ` · ID ${d.id}` : ""}. List mein " - Copy" naam se hai.` });
    onChanged?.();
  };
  const remove = async () => {
    const what = sel.level === "campaign" ? "campaign (sab ad sets aur ads ke sath)" : sel.level === "adset" ? "ad set (sab ads ke sath)" : "ad";
    if (!window.confirm(`Yeh ${what} Meta se DELETE karein? Yeh wapas nahi hoga.`)) return;
    setBusy(true); setMsg(null);
    const d = await amApi(storeId, "delete", { level: sel.level, id: sel.id });
    setBusy(false);
    if (d.error) { setMsg({ err: true, text: amError(d) }); return; }
    setMsg({ text: "Delete ho gaya." });
    onChanged?.();
  };
  // the whole campaign on (its ads, ad sets and itself), waiting whenever Meta says too many changes in a row
  const campaignOn = async () => {
    if (!window.confirm("Poori campaign On karein? Is ke sab ad sets aur ads On honge aur budget kharch hona shuru hoga.")) return;
    setBusy(true); setMsg(null);
    for (let k = 0; k < 20; k++) {
      const d = await amApi(storeId, "activate-campaign", { campaign_id: sel.id });
      if (d.error) { setBusy(false); setMsg({ err: true, text: amError(d) }); return; }
      if (d.ok) break;
      setMsg({ text: `Meta ki speed limit: ${d.left ?? "kuch"} baaqi, ${d.retry_after} second ruk kar dobara...` });
      await new Promise((r) => setTimeout(r, (d.retry_after || 35) * 1000));
    }
    setBusy(false);
    setMsg({ text: "Poori campaign On ho gayi." });
    onChanged?.();
  };
  const publish = async (live) => {
    const c = forms["campaign:new"], s = forms["adset:new"], a = forms["ad:new"];
    const catalogOn = !!(c?.catalog || forms[`campaign:${campaignId}`]?.catalog);
    if (!a?.page_id || (!a?.media && !a?.catalog_ad)) { setSel({ level: "ad", id: "new" }); setMsg({ err: true, text: "Ad mein Page aur media chunein." }); return; }
    if (catalogOn && s && !s.product_set_id) { setSel({ level: "adset", id: "new" }); setMsg({ err: true, text: "Ad set mein product set chunein." }); return; }
    if (live && !window.confirm("Publish: campaign, ad set aur ad abhi On ho jayenge aur Meta review ke baad budget kharch hona shuru ho jayega. Publish karein?")) return;
    setBusy(true); setMsg(null);
    const parentCampaign = create.campaign || null;
    const cbo = parentCampaign ? !!(forms[`campaign:${campaignId}`]?.cbo) : !!c?.cbo;
    const d = await amApi(storeId, "create", {
      campaign_id: parentCampaign?.id || create.adset?.campaign_id, adset_id: create.adset?.id,
      campaign_name: c?.name, objective: c?.objective, cbo: c?.cbo, budget_mode: cbo ? c?.budget_mode : s?.budget_mode, budget: cbo ? c?.budget : s?.budget, bid_strategy: cbo ? c?.bid_strategy : s?.bid_strategy,
      special_ad_categories: c?.special_ad_categories, budget_sharing: c?.budget_sharing, spend_cap: c?.spend_cap || undefined, catalog: !!c?.catalog, publish: !!live,
      product_set_id: (a.catalog_ad ? a.product_set_id : null) || s?.product_set_id || undefined,
      lifetime_min_spend_target: s?.lifetime_min_spend_target, lifetime_spend_cap: s?.lifetime_spend_cap,
      adset_name: s?.name, destination: s?.destination || "WEBSITE", event: s?.event, optimization_goal: s?.optimization_goal || undefined, attribution: s?.attribution,
      bid_amount: s?.bid_amount, roas_floor: s?.roas_floor, daily_min_spend_target: s?.daily_min_spend_target, daily_spend_cap: s?.daily_spend_cap,
      start_time: s?.start_time || undefined, end_time: s?.end_time || undefined, targeting_json: s ? targetingForMeta(s.targeting) : undefined,
      page_id: a.page_id, whatsapp: identity?.whatsapp, ad_name: a.name, creative: { ...creativeOut(a, s?.destination || "WEBSITE"), name: a.name || c?.name || "Ad" },
    });
    setBusy(false);
    if (d.error) {
      setMsg({ err: true, text: `${amError(d)}${d.campaign_id ? " · Campaign ban gayi (paused)" : ""}${d.adset_id ? " · Ad set ban gaya (paused)" : ""}` });
      if (d.campaign_id || d.adset_id) onChanged?.();
      return;
    }
    setMsg({ text: live ? "Publish ho gaya: Meta review ke baad ad chalna shuru hoga." : "Draft ban gaya: Meta mein paused hai. Jab chahein On karein." });
    onChanged?.();
  };

  const stat = (level, id) => tree?.stats?.[level]?.[id];
  const s0 = !isCreate ? stat(sel.level, sel.id) : null;
  const node = (level, id, label, depth, status) => (
    <button key={`${level}-${id}`} type="button" onClick={() => setSel({ level, id })}
      style={{ display: "flex", alignItems: "center", gap: 8, width: "100%", padding: `9px 10px 9px ${10 + depth * 18}px`, border: "none", borderRadius: 8, cursor: "pointer", textAlign: "left", background: sel.level === level && sel.id === id ? "var(--ne-accent-soft, rgba(99,102,241,.14))" : "transparent", color: "var(--ne-text)", fontSize: 13 }}>
      <span style={{ fontSize: 12, opacity: 0.7 }}>{level === "campaign" ? "📁" : level === "adset" ? "▦" : "▢"}</span>
      <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontWeight: sel.level === level && sel.id === id ? 700 : 500 }}>{label}</span>
      {status && <span style={{ width: 7, height: 7, borderRadius: "50%", background: status === "ACTIVE" ? "var(--ne-success)" : "var(--ne-border)" }} />}
    </button>
  );
  const nm = (k, fallback) => forms[k]?.name || fallback;

  return (
    <div role="dialog" aria-modal="true" aria-label="Ads Manager editor" style={{ position: "fixed", inset: 0, zIndex: 1000005, background: "var(--ne-bg)", display: "grid", gridTemplateRows: "auto 1fr auto" }}>
      <header style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 16px", background: "var(--ne-surface)", borderBottom: "1px solid var(--ne-border)" }}>
        <b style={{ fontSize: 15 }}>{isCreate ? "Naya campaign" : "Edit"}</b>
        <span style={{ ...S.muted, flex: 1, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{[camp?.name || nm("campaign:new", "New campaign"), sel.level !== "campaign" ? (sel.level === "adset" ? nm(key, "Ad set") : "Ad set") : null, sel.level === "ad" ? nm(key, "Ad") : null].filter(Boolean).join("  ›  ")}</span>
        {!isCreate && f && <button type="button" style={S.btn(false)} disabled={busy} onClick={duplicate}>⧉ Duplicate</button>}
        {!isCreate && f && <button type="button" style={{ ...S.btn(false), color: "var(--ne-danger)" }} disabled={busy} onClick={remove}>🗑 Delete</button>}
        {!isCreate && f && sel.level === "campaign" && <button type="button" style={S.btn(true)} disabled={busy} onClick={campaignOn}>▶ Poori campaign On</button>}
        {!isCreate && f && <Toggle on={f.status === "ACTIVE"} label={f.status === "ACTIVE" ? "On" : "Off"} onChange={(on) => set({ status: on ? "ACTIVE" : "PAUSED" })} />}
        <button type="button" style={S.btn(false)} onClick={onClose}>Band karein</button>
      </header>
      <div style={{ display: "grid", gridTemplateColumns: "260px minmax(0,1fr) 320px", minHeight: 0 }}>
        <nav style={{ borderRight: "1px solid var(--ne-border)", background: "var(--ne-surface)", padding: 8, overflowY: "auto" }}>
          {isCreate ? (
            <>
              {create.campaign || create.adset ? node("campaign", campaignId, camp?.name || "Campaign", 0, camp?.status) : node("campaign", "new", nm("campaign:new", "New campaign"), 0)}
              {create.adset ? node("adset", create.adset.id, create.adset.name || "Ad set", 1, create.adset.status) : node("adset", "new", nm("adset:new", "New ad set"), 1)}
              {node("ad", "new", nm("ad:new", "New ad"), 2)}
            </>
          ) : (
            <>
              {camp && node("campaign", camp.id, nm(`campaign:${camp.id}`, camp.name), 0, camp.status)}
              {sets.map((st) => (
                <div key={st.id}>
                  {node("adset", st.id, nm(`adset:${st.id}`, st.name), 1, st.status)}
                  {adsOf(st.id).map((ad) => node("ad", ad.id, nm(`ad:${ad.id}`, ad.name), 2, ad.status))}
                  {onNewChild && <button type="button" onClick={() => onNewChild({ adset: st })} style={{ ...S.muted, border: "none", background: "transparent", cursor: "pointer", padding: "4px 0 6px 52px", textAlign: "left", width: "100%" }}>+ Naya ad</button>}
                </div>
              ))}
              {onNewChild && camp && <button type="button" onClick={() => onNewChild({ campaign: camp })} style={{ ...S.muted, border: "none", background: "transparent", cursor: "pointer", padding: "6px 0 6px 34px", textAlign: "left", width: "100%" }}>+ Naya ad set</button>}
            </>
          )}
        </nav>
        <main style={{ overflowY: "auto", padding: "18px 22px 40px" }}>
          <div style={{ maxWidth: 760, margin: "0 auto", display: "grid", gap: 14 }}>
            {!f && <div style={S.card}><span style={S.muted}>Load ho raha hai...</span></div>}
            {f && sel.level === "campaign" && <CampaignPanel f={f} set={set} isNew={sel.id === "new"} obj={objs[key]} identity={identity} />}
            {f && sel.level === "adset" && <AdsetPanel storeId={storeId} f={f} set={set} isNew={sel.id === "new"} campaign={campForm} identity={identity} audiences={audiences} obj={objs[key]} />}
            {f && sel.level === "ad" && <AdPanel storeId={storeId} a={f} set={set} isNew={sel.id === "new"} identity={identity} destination={destination} onConnectPages={connectPages} onApplyContent={applyContent} busy={busy} catalog={!!campForm?.catalog} productSetId={adsetFormNow?.product_set_id || forms[`adset:${tree?.ads?.find((x) => x.id === sel.id)?.adset_id}`]?.product_set_id || create?.adset?.product_set_id} />}
          </div>
        </main>
        <aside style={{ borderLeft: "1px solid var(--ne-border)", background: "var(--ne-surface)", padding: 14, overflowY: "auto", display: "grid", alignContent: "start", gap: 12 }}>
          <div style={{ ...S.card, gap: 8 }}>
            <b style={{ fontSize: 13 }}>{f?.name || (sel.level === "campaign" ? "Campaign" : sel.level === "adset" ? "Ad set" : "Ad")}</b>
            <span style={S.muted}>{isCreate ? "Draft (abhi Meta par nahi)" : `${f?.status === "ACTIVE" ? "On" : "Off"} · ${objs[key]?.effective_status ? String(objs[key].effective_status).toLowerCase().replace(/_/g, " ") : ""}`}</span>
            {s0 && <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, fontSize: 12.5 }}>
              <span>Spend<br /><b>{rs(s0.spend)}</b></span><span>Orders<br /><b>{s0.purchases || 0}</b></span>
              <span>Revenue<br /><b>{rs(s0.revenue)}</b></span><span>ROAS<br /><b>{s0.spend > 0 ? (s0.revenue / s0.spend).toFixed(2) : "—"}</b></span>
            </div>}
          </div>
          {sel.level === "ad" && f && (() => {
            const changed = sel.id === "new" || (base[key] && contentKey(f, destination) !== contentKey(base[key], destination));
            const cr = changed ? { ...creativeOut(f, destination), name: f.name || "Preview" } : null;
            const ready = !!f.page_id && (!!f.media || f.catalog_ad);
            return (
              <>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}><b style={{ fontSize: 12.5 }}>Ad preview</b>{ready && <button type="button" style={{ ...S.btn(false), padding: "4px 9px", fontSize: 11.5 }} onClick={() => setAllPrev(true)}>Sab placements</button>}</div>
                {ready ? <PlacementPreview storeId={storeId} adId={sel.id === "new" ? null : sel.id} creative={cr} ready={ready} /> : <AdPreview ad={{ ...f, destination }} identity={identity} />}
                {allPrev && <AllPreviews storeId={storeId} adId={sel.id === "new" ? null : sel.id} creative={cr} onClose={() => setAllPrev(false)} />}
              </>
            );
          })()}
          {sel.level === "adset" && f && <div style={{ ...S.card, gap: 6 }}><b style={{ fontSize: 12.5 }}>Audience ka khulasa</b><span style={S.muted}>{[(f.targeting?.geo_locations?.countries || []).join(", "), ...(f.targeting?.geo_locations?.regions || []).map((r) => r.name), ...(f.targeting?.geo_locations?.cities || []).map((c) => c.name)].filter(Boolean).join(", ") || "—"}</span><span style={S.muted}>{f.targeting?.targeting_automation?.advantage_audience === 1 ? "Advantage+ audience on" : "Advantage+ audience off"} · {f.targeting?.publisher_platforms ? "Manual placements" : "Advantage+ placements"}</span></div>}
        </aside>
      </div>
      <footer style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 16px", background: "var(--ne-surface)", borderTop: "1px solid var(--ne-border)" }}>
        <span style={{ flex: 1, fontSize: 13, color: msg?.err ? "var(--ne-danger)" : "var(--ne-success)" }}>{msg?.text || (dirty ? "Tabdeeliyan save nahi hui" : "")}</span>
        <button type="button" style={S.btn(false)} onClick={onClose}>Band karein</button>
        {isCreate ? <>
          <button type="button" style={S.btn(false)} disabled={busy} onClick={() => publish(false)}>{busy ? "Ban raha hai..." : "Draft mein save (paused)"}</button>
          <button type="button" style={S.btn(true)} disabled={busy} onClick={() => publish(true)}>{busy ? "..." : "Publish"}</button>
        </>
          : sel.level !== "ad" || dirty ? <button type="button" style={{ ...S.btn(true), opacity: dirty ? 1 : 0.5 }} disabled={busy || !dirty} onClick={save}>{busy ? "Save ho raha hai..." : "Save karein"}</button> : null}
      </footer>
    </div>
  );
}
