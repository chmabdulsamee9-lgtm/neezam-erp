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
import { OBJECTIVES, BID_STRATEGIES, GOALS, ATTRIBUTIONS, EVENTS, CTAS, SPECIAL, campaignForm, adsetForm, adForm, blankAd, creativeOut, diff } from "./amModel";
import { targetingForMeta } from "./amTargeting";

const rs = (n) => (n == null || !Number.isFinite(Number(n)) ? "—" : `Rs ${Math.round(Number(n)).toLocaleString()}`);
const objLabel = (k) => OBJECTIVES.find((o) => o[0] === k)?.[1] || k;

/** Page / Instagram picker with pictures */
function IdentityPicker({ options, value, onChange, empty }) {
  const [open, setOpen] = useState(false);
  const cur = options.find((o) => o.id === value);
  return (
    <div style={{ position: "relative" }}>
      <button type="button" onClick={() => setOpen(!open)} style={{ ...S.input, display: "flex", alignItems: "center", gap: 10, cursor: "pointer", textAlign: "left" }}>
        {cur?.picture ? <img src={cur.picture} alt="" width={28} height={28} style={{ borderRadius: "50%", objectFit: "cover" }} /> : <span style={{ width: 28, height: 28, borderRadius: "50%", background: "var(--ne-border)", display: "grid", placeItems: "center", fontSize: 12, fontWeight: 700 }}>{(cur?.label || "?").slice(0, 1)}</span>}
        <span style={{ flex: 1, fontWeight: 600 }}>{cur ? cur.label : empty}</span><span style={S.muted}>▾</span>
      </button>
      {open && (
        <div style={S.dropdown}>
          {options.map((o) => (
            <button key={o.id || "none"} type="button" style={{ ...S.dropItem, display: "flex", alignItems: "center", gap: 10 }} onClick={() => { onChange(o.id); setOpen(false); }}>
              {o.picture ? <img src={o.picture} alt="" width={28} height={28} style={{ borderRadius: "50%", objectFit: "cover" }} /> : <span style={{ width: 28, height: 28, borderRadius: "50%", background: "var(--ne-border)" }} />}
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

function CampaignPanel({ f, set, isNew, obj }) {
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
        {!f.cbo && isNew && <label style={S.check}><input type="checkbox" checked={f.budget_sharing} onChange={(e) => set({ budget_sharing: e.target.checked })} /> Budget sharing: ad sets apna 20% tak budget aapas mein share kar sakein</label>}
        <Field label="Campaign spending limit (optional)" hint="Poori campaign ka kul kharch is se zyada nahi hoga.">
          <input type="number" style={{ ...S.input, maxWidth: 220 }} value={f.spend_cap} onChange={(e) => set({ spend_cap: e.target.value })} placeholder="Rs" />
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
            <Field label={`Conversion event · pixel ${obj?.promoted_object?.pixel_id || identity?.pixel_id || "connect nahi"}`}>
              {isNew ? <select style={S.input} value={f.event} onChange={(e) => set({ event: e.target.value })}>{EVENTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select> : <b style={{ fontSize: 13 }}>{obj?.promoted_object?.custom_event_type || "—"}</b>}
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
          <Field label="Ad set spending limits (optional)" hint="Campaign budget mein se is ad set par roz kam az kam / zyada se zyada kitna kharch ho.">
            <div style={S.grid2}>
              <input type="number" style={S.input} value={f.daily_min_spend_target} onChange={(e) => set({ daily_min_spend_target: e.target.value })} placeholder="Daily minimum (Rs)" />
              <input type="number" style={S.input} value={f.daily_spend_cap} onChange={(e) => set({ daily_spend_cap: e.target.value })} placeholder="Daily maximum (Rs)" />
            </div>
          </Field>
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

function AdPanel({ storeId, a, set, isNew, identity, destination, onConnectPages, onApplyContent, busy }) {
  const [lib, setLib] = useState(false);
  const products = useStoreProducts(storeId, identity?.base_url);
  const pages = useMemo(() => identity?.pages || [], [identity]);
  const igs = useMemo(() => {
    const all = [...pages.map((p) => p.instagram).filter(Boolean), ...(identity?.instagram_accounts || [])];
    return all.filter((x, i) => all.findIndex((y) => y.id === x.id) === i);
  }, [pages, identity]);
  const m = a.media;
  const usesPost = m?.kind === "post" || m?.kind === "instagram";
  return (
    <>
      <Section title="Ad name" done={!!a.name}><input style={S.input} value={a.name} onChange={(e) => set({ name: e.target.value })} placeholder="Jaise: Video 7 - Shop now" /></Section>
      <Section title="Identity" done={!!a.page_id} hint="Ad kis naam aur tasveer se chalega."
        right={!identity?.page_permission && onConnectPages ? <button type="button" style={S.btn(false)} onClick={onConnectPages}>Page aur Instagram connect karein</button> : null}>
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
        </div>
        {!identity?.page_permission && <p style={S.muted}>Pages ke naam, tasveerein aur posts ke liye "Page aur Instagram connect karein" dabayein (Meta ek dafa ijazat maangega).</p>}
      </Section>
      <Section title="Ad creative" done={!!m} hint="Media, text aur button.">
        <Field label="Media">
          <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
            <div style={{ width: 110, height: 110, borderRadius: 10, border: "1px solid var(--ne-border)", overflow: "hidden", background: "var(--ne-bg)", display: "grid", placeItems: "center" }}>
              {(m?.url || m?.thumbnail_url || m?.picture) ? <img src={m.url || m.thumbnail_url || m.picture} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : <span style={S.muted}>Koi media nahi</span>}
            </div>
            <div style={{ display: "grid", gap: 6 }}>
              <b style={{ fontSize: 13 }}>{m ? { image: "Tasveer", video: "Video", post: "Facebook post", instagram: "Instagram post" }[m.kind] : "Video ya tasveer chunein"}</b>
              {m?.name && <span style={S.muted}>{String(m.name).slice(0, 60)}</span>}
              <div style={{ display: "flex", gap: 6 }}><button type="button" style={S.btn(true)} onClick={() => setLib(true)}>{m ? "Media badlein" : "Media library"}</button>{m && <button type="button" style={S.btn(false)} onClick={() => set({ media: null })}>Hatayein</button>}</div>
            </div>
          </div>
        </Field>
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
      {a.enhancements && Object.keys(a.enhancements).length > 0 && (
        <Section title={`Advantage+ creative enhancements (${Object.values(a.enhancements).filter((x) => x?.enroll_status === "OPT_IN").length}/${Object.keys(a.enhancements).length})`} done
          hint="Meta ad ko har shakhs ke hisaab se thora badal deta hai. Yahan har feature on / off karein (naya content lagane par lagta hai).">
          <div style={S.posGrid}>
            {Object.entries(a.enhancements).map(([k, v]) => (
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
                  <select style={S.input} value={products.find((p) => p.url === a.link)?.url || (a.link === identity?.base_url ? a.link : "")} onChange={(e) => e.target.value && set({ link: e.target.value })}>
                    <option value="">{products.length ? "Product chunein" : "Products load ho rahe hain..."}</option>
                    {identity?.base_url && <option value={identity.base_url}>Store ka home page</option>}
                    {products.map((p) => <option key={p.handle} value={p.url}>{p.title}</option>)}
                  </select>
                </Field>
                <Field label="Display link (optional)"><input style={S.input} value={a.display_link} onChange={(e) => set({ display_link: e.target.value })} placeholder={identity?.base_url?.replace("https://", "") || "store.pk"} /></Field>
              </div>
              <Field label="Website URL"><input dir="ltr" style={S.input} value={a.link} onChange={(e) => set({ link: e.target.value.trim() })} placeholder="https://..." /></Field>
            </>
          )}
        </Section>
      )}
      <Section title="Tracking" done hint="Is ad account ka pixel khud track hota hai.">
        <Field label="Website events"><span style={{ fontSize: 13 }}>Pixel {identity?.pixel_id || "connect nahi (Meta Connect mein chunein)"}</span></Field>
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
  const publish = async () => {
    const c = forms["campaign:new"], s = forms["adset:new"], a = forms["ad:new"];
    if (!a?.media || !a?.page_id) { setSel({ level: "ad", id: "new" }); setMsg({ err: true, text: "Ad mein Page aur media chunein." }); return; }
    setBusy(true); setMsg(null);
    const parentCampaign = create.campaign || null;
    const cbo = parentCampaign ? !!(forms[`campaign:${campaignId}`]?.cbo) : !!c?.cbo;
    const d = await amApi(storeId, "create", {
      campaign_id: parentCampaign?.id || create.adset?.campaign_id, adset_id: create.adset?.id,
      campaign_name: c?.name, objective: c?.objective, cbo: c?.cbo, budget_mode: cbo ? c?.budget_mode : s?.budget_mode, budget: cbo ? c?.budget : s?.budget, bid_strategy: cbo ? c?.bid_strategy : s?.bid_strategy,
      special_ad_categories: c?.special_ad_categories, budget_sharing: c?.budget_sharing,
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
    setMsg({ text: "Draft ban gaya: Meta mein paused hai. Ads Manager mein check karke On karein." });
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
            {f && sel.level === "campaign" && <CampaignPanel f={f} set={set} isNew={sel.id === "new"} obj={objs[key]} />}
            {f && sel.level === "adset" && <AdsetPanel storeId={storeId} f={f} set={set} isNew={sel.id === "new"} campaign={campForm} identity={identity} audiences={audiences} obj={objs[key]} />}
            {f && sel.level === "ad" && <AdPanel storeId={storeId} a={f} set={set} isNew={sel.id === "new"} identity={identity} destination={destination} onConnectPages={connectPages} onApplyContent={applyContent} busy={busy} />}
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
          {sel.level === "ad" && f && <><b style={{ fontSize: 12.5 }}>Ad preview</b><AdPreview ad={{ ...f, destination }} identity={identity} /></>}
          {sel.level === "adset" && f && <div style={{ ...S.card, gap: 6 }}><b style={{ fontSize: 12.5 }}>Audience ka khulasa</b><span style={S.muted}>{[(f.targeting?.geo_locations?.countries || []).join(", "), ...(f.targeting?.geo_locations?.regions || []).map((r) => r.name), ...(f.targeting?.geo_locations?.cities || []).map((c) => c.name)].filter(Boolean).join(", ") || "—"}</span><span style={S.muted}>{f.targeting?.targeting_automation?.advantage_audience === 1 ? "Advantage+ audience on" : "Advantage+ audience off"} · {f.targeting?.publisher_platforms ? "Manual placements" : "Advantage+ placements"}</span></div>}
        </aside>
      </div>
      <footer style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 16px", background: "var(--ne-surface)", borderTop: "1px solid var(--ne-border)" }}>
        <span style={{ flex: 1, fontSize: 13, color: msg?.err ? "var(--ne-danger)" : "var(--ne-success)" }}>{msg?.text || (dirty ? "Tabdeeliyan save nahi hui" : "")}</span>
        <button type="button" style={S.btn(false)} onClick={onClose}>Band karein</button>
        {isCreate ? <button type="button" style={S.btn(true)} disabled={busy} onClick={publish}>{busy ? "Ban raha hai..." : "Draft banayein (paused)"}</button>
          : sel.level !== "ad" || dirty ? <button type="button" style={{ ...S.btn(true), opacity: dirty ? 1 : 0.5 }} disabled={busy || !dirty} onClick={save}>{busy ? "Save ho raha hai..." : "Save karein"}</button> : null}
      </footer>
    </div>
  );
}
