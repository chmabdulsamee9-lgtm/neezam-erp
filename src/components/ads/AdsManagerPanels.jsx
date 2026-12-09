// Ads Manager panels: the editor of a campaign / ad set / ad (every field Meta lets change) and the new campaign wizard
// (campaign -> ad set -> ad, created paused = a draft). Worker: meta-am.js.
import { useEffect, useState } from "react";
import { amApi, amError, OBJECTIVE_LABELS } from "../../lib/metaAm";
import { CreativeForm } from "./AdCreative";
import { blankCreative, creativePayload, targetingForm, ui } from "./adsShared";

const drawer = { position: "fixed", top: 0, right: 0, bottom: 0, width: 640, maxWidth: "100vw", background: "var(--ne-surface)", borderLeft: "1px solid var(--ne-border)", boxShadow: "-12px 0 40px rgba(0,0,0,.35)", zIndex: 1000001, display: "flex", flexDirection: "column" };
const shade = { position: "fixed", inset: 0, background: "rgba(0,0,0,.4)", zIndex: 1000000 };
const FB_POS = [["feed", "Facebook feed"], ["story", "Facebook stories"], ["facebook_reels", "Facebook reels"], ["video_feeds", "Video feeds"], ["marketplace", "Marketplace"], ["search", "Search"]];
const IG_POS = [["stream", "Instagram feed"], ["story", "Instagram stories"], ["reels", "Instagram reels"], ["explore", "Explore"], ["profile_feed", "Profile feed"]];
const toLocal = (iso) => (iso ? new Date(new Date(iso).getTime() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16) : "");

export function TargetingForm({ value, onChange }) {
  // which sections the user changed: only those are sent, the rest of the ad set's targeting stays as Meta has it
  const SECTION = { countries: "geo", age_min: "age", age_max: "age", gender: "gender", placements: "placements", facebook_positions: "placements", instagram_positions: "placements", advantage_audience: "advantage" };
  const set = (p) => onChange({ ...value, ...p, touched: [...new Set([...(value.touched || []), ...Object.keys(p).map((k) => SECTION[k]).filter(Boolean)])] });
  const toggle = (k, v) => set({ [k]: value[k].includes(v) ? value[k].filter((x) => x !== v) : [...value[k], v] });
  return (
    <div style={{ display: "grid", gap: 10 }}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(130px,1fr))", gap: 10 }}>
        <label style={ui.label}>Mulk (country code)<input style={ui.input} value={value.countries} onChange={(e) => set({ countries: e.target.value.toUpperCase() })} placeholder="PK" /></label>
        <label style={ui.label}>Umar (kam az kam)<input type="number" min={18} max={65} style={ui.input} value={value.age_min} onChange={(e) => set({ age_min: e.target.value })} /></label>
        <label style={ui.label}>Umar (zyada se zyada)<input type="number" min={18} max={65} style={ui.input} value={value.age_max} onChange={(e) => set({ age_max: e.target.value })} /></label>
        <label style={ui.label}>Gender
          <select style={ui.input} value={value.gender} onChange={(e) => set({ gender: e.target.value })}><option value="all">Sab</option><option value="female">Aurtein</option><option value="male">Mard</option></select>
        </label>
      </div>
      {value.cities?.length > 0 && <p style={ui.hint}>Is ad set mein {value.cities.length} shehar chune hue hain; woh wese hi rahenge.</p>}
      <label style={{ ...ui.label, flexDirection: "row", display: "flex", gap: 8, alignItems: "center", fontWeight: 500 }}>
        <input type="checkbox" checked={value.advantage_audience} onChange={(e) => set({ advantage_audience: e.target.checked })} /> Advantage+ audience (Meta khud behtar log dhoondta hai)
      </label>
      <div style={{ display: "flex", gap: 6 }}>
        <button type="button" style={ui.pill(value.placements === "auto")} onClick={() => set({ placements: "auto" })}>Advantage+ placements</button>
        <button type="button" style={ui.pill(value.placements === "manual")} onClick={() => set({ placements: "manual" })}>Manual placements</button>
      </div>
      {value.placements === "manual" && (
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 4 }}>
          {FB_POS.map(([k, l]) => <label key={`fb-${k}`} style={{ fontSize: 12.5, display: "flex", gap: 6 }}><input type="checkbox" checked={value.facebook_positions.includes(k)} onChange={() => toggle("facebook_positions", k)} />{l}</label>)}
          {IG_POS.map(([k, l]) => <label key={`ig-${k}`} style={{ fontSize: 12.5, display: "flex", gap: 6 }}><input type="checkbox" checked={value.instagram_positions.includes(k)} onChange={() => toggle("instagram_positions", k)} />{l}</label>)}
        </div>
      )}
    </div>
  );
}

function useIdentity(storeId) {
  const [identity, setIdentity] = useState(null);
  const reload = () => amApi(storeId, "identity").then(setIdentity);
  useEffect(() => { let on = true; amApi(storeId, "identity").then((d) => on && setIdentity(d)); return () => { on = false; }; }, [storeId]);
  return [identity, reload];
}

/** the store's WhatsApp number for click-to-WhatsApp ads */
export function WhatsAppBox({ storeId, identity, onSaved }) {
  const [n, setN] = useState(identity?.whatsapp ? `0${String(identity.whatsapp).slice(2)}` : "");
  const [msg, setMsg] = useState("");
  const save = async () => {
    const d = await amApi(storeId, "whatsapp", { number: n });
    setMsg(d.error ? amError(d) : "Save ho gaya.");
    if (!d.error) onSaved?.(d.whatsapp);
  };
  return (
    <div style={{ ...ui.box }}>
      <b style={{ fontSize: 13 }}>WhatsApp number (click-to-WhatsApp ads)</b>
      <div style={{ display: "flex", gap: 6 }}>
        <input style={ui.input} inputMode="tel" placeholder="03xxxxxxxxx" value={n} onChange={(e) => setN(e.target.value)} />
        <button type="button" style={ui.btn(true)} onClick={save}>Save</button>
      </div>
      <p style={ui.hint}>Yeh number Facebook Page se juda hona chahiye (Page settings › Linked accounts › WhatsApp). Juda na ho to Meta ad set bante waqt bata dega.</p>
      {msg && <span style={{ fontSize: 12 }}>{msg}</span>}
    </div>
  );
}

/** editor drawer for one campaign / ad set / ad */
export function AdsEditor({ storeId, level, id, onClose, onSaved, onNewChild }) {
  const [obj, setObj] = useState(null);
  const [f, setF] = useState({});
  const [tg, setTg] = useState(null);
  const [identity] = useIdentity(storeId);
  const [content, setContent] = useState(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let on = true;
    amApi(storeId, "get", { level, id }).then((d) => {
      if (!on) return;
      if (d.error) { setMsg(amError(d)); return; }
      const o = d.object;
      setObj(o);
      setF({ name: o.name || "", status: o.status, daily_budget: o.daily_budget ?? "", lifetime_budget: o.lifetime_budget ?? "", bid_strategy: o.bid_strategy || "", spend_cap: o.spend_cap ?? "", bid_amount: o.bid_amount ?? "", start_time: toLocal(o.start_time), end_time: toLocal(o.end_time) });
      if (level === "adset") setTg(targetingForm(o.targeting));
    });
    return () => { on = false; };
  }, [storeId, level, id]);

  // the ad's current content as the starting point of "new content"
  useEffect(() => {
    if (level !== "ad" || !obj || !identity || content) return;
    const cr = obj.creative || {};
    const oss = cr.object_story_spec || {};
    const ld = oss.link_data || {}, vd = oss.video_data || {};
    Promise.resolve().then(() => setContent({
      ...blankCreative(identity), page_id: oss.page_id || identity.pages?.[0]?.id || "", instagram_user_id: oss.instagram_user_id || cr.instagram_user_id || "",
      message: ld.message || vd.message || cr.body || "", headline: ld.name || vd.title || cr.title || "", description: ld.description || vd.link_description || "",
      link: ld.link || vd.call_to_action?.value?.link || cr.link_url || "", cta: (ld.call_to_action || vd.call_to_action)?.type || "SHOP_NOW", url_tags: cr.url_tags || blankCreative().url_tags,
      media: vd.video_id ? { kind: "video", id: vd.video_id, thumbnail_url: vd.image_url || cr.thumbnail_url } : ld.image_hash ? { kind: "image", hash: ld.image_hash, url: cr.image_url || cr.thumbnail_url } : null,
    }));
  }, [level, obj, identity, content]);

  const save = async () => {
    setBusy(true); setMsg("");
    const fields = { name: f.name, status: f.status };
    if (level !== "ad") {
      if (obj.daily_budget != null || f.daily_budget !== "") fields.daily_budget = f.daily_budget;
      if (obj.lifetime_budget != null && f.lifetime_budget !== "") fields.lifetime_budget = f.lifetime_budget;
      if (f.bid_strategy) fields.bid_strategy = f.bid_strategy;
    }
    if (level === "campaign" && f.spend_cap !== "") fields.spend_cap = f.spend_cap;
    if (level === "adset") {
      if (f.bid_amount !== "") fields.bid_amount = f.bid_amount;
      if (f.start_time) fields.start_time = f.start_time;
      fields.end_time = f.end_time || "";
      if (tg.touched?.length) fields.targeting = tg;
    }
    const d = await amApi(storeId, "update", { level, id, fields });
    setBusy(false);
    if (d.error) { setMsg(amError(d)); return; }
    setMsg("Save ho gaya.");
    onSaved?.();
  };
  const saveContent = async () => {
    setBusy(true); setMsg("");
    const dest = obj.creative?.call_to_action_type === "WHATSAPP_MESSAGE" ? "WHATSAPP" : "WEBSITE";
    const d = await amApi(storeId, "ad-content", { ad_id: id, creative: { ...creativePayload(content, dest), name: `${f.name || "Ad"} ${new Date().toISOString().slice(0, 10)}` } });
    setBusy(false);
    if (d.error) { setMsg(amError(d)); return; }
    setMsg("Naya content ad par lag gaya. Meta dobara review karega.");
    onSaved?.();
  };

  const title = { campaign: "Campaign", adset: "Ad set", ad: "Ad" }[level];
  return (
    <>
      <div style={shade} onClick={onClose} />
      <aside style={drawer} role="dialog" aria-modal="true" aria-label={`${title} edit`}>
        <div style={{ padding: "14px 16px", borderBottom: "1px solid var(--ne-border)", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
          <div><b>{title} edit karein</b><div style={ui.hint}>{obj?.name || id}{obj?.objective ? ` · ${OBJECTIVE_LABELS[obj.objective] || obj.objective}` : ""}</div></div>
          <button type="button" style={ui.btn(false)} onClick={onClose}>Band karein</button>
        </div>
        <div style={{ padding: 16, overflowY: "auto", display: "grid", gap: 14, flex: 1, alignContent: "start" }}>
          {!obj && !msg && <span style={ui.hint}>Load ho raha hai...</span>}
          {obj && (
            <div style={ui.box}>
              <label style={ui.label}>Naam<input style={ui.input} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
              <div style={{ display: "flex", gap: 6 }}>
                <button type="button" style={ui.pill(f.status === "ACTIVE")} onClick={() => setF({ ...f, status: "ACTIVE" })}>On</button>
                <button type="button" style={ui.pill(f.status === "PAUSED")} onClick={() => setF({ ...f, status: "PAUSED" })}>Off (paused)</button>
              </div>
              {level !== "ad" && (
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 10 }}>
                  {(obj.lifetime_budget == null) && <label style={ui.label}>Daily budget (Rs)<input type="number" style={ui.input} value={f.daily_budget} onChange={(e) => setF({ ...f, daily_budget: e.target.value })} placeholder={level === "adset" ? "Campaign budget ho to khaali" : ""} /></label>}
                  {obj.lifetime_budget != null && <label style={ui.label}>Lifetime budget (Rs)<input type="number" style={ui.input} value={f.lifetime_budget} onChange={(e) => setF({ ...f, lifetime_budget: e.target.value })} /></label>}
                  {(obj.daily_budget != null || obj.lifetime_budget != null) && (
                    <label style={ui.label}>Bid strategy
                      <select style={ui.input} value={f.bid_strategy} onChange={(e) => setF({ ...f, bid_strategy: e.target.value })}>
                        <option value="LOWEST_COST_WITHOUT_CAP">Highest volume (lowest cost)</option>
                        <option value="COST_CAP">Cost per result goal (cost cap)</option>
                        <option value="LOWEST_COST_WITH_BID_CAP">Bid cap</option>
                        <option value="LOWEST_COST_WITH_MIN_ROAS">ROAS goal</option>
                      </select>
                    </label>
                  )}
                  {level === "campaign" && <label style={ui.label}>Spend cap (Rs)<input type="number" style={ui.input} value={f.spend_cap} onChange={(e) => setF({ ...f, spend_cap: e.target.value })} placeholder="Optional" /></label>}
                  {level === "adset" && ["COST_CAP", "LOWEST_COST_WITH_BID_CAP"].includes(f.bid_strategy) && <label style={ui.label}>Cost / bid (Rs)<input type="number" style={ui.input} value={f.bid_amount} onChange={(e) => setF({ ...f, bid_amount: e.target.value })} /></label>}
                </div>
              )}
              {level === "adset" && (
                <>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                    <label style={ui.label}>Shuru<input type="datetime-local" style={ui.input} value={f.start_time} onChange={(e) => setF({ ...f, start_time: e.target.value })} /></label>
                    <label style={ui.label}>Khatam (optional)<input type="datetime-local" style={ui.input} value={f.end_time} onChange={(e) => setF({ ...f, end_time: e.target.value })} /></label>
                  </div>
                  <p style={ui.hint}>Goal: {obj.optimization_goal || "—"}{obj.destination_type ? ` · ${obj.destination_type}` : ""}{obj.promoted_object?.custom_event_type ? ` · ${obj.promoted_object.custom_event_type}` : ""} (Meta yeh baad mein badalne nahi deta)</p>
                  {tg && <TargetingForm value={tg} onChange={setTg} />}
                </>
              )}
              <div><button type="button" style={ui.btn(true)} disabled={busy} onClick={save}>{busy ? "Save ho raha hai..." : "Save karein"}</button></div>
            </div>
          )}
          {obj && level === "ad" && (
            <div style={ui.box}>
              <b style={{ fontSize: 13 }}>Ad ka content</b>
              {!content ? <span style={ui.hint}>Load ho raha hai...</span> : <CreativeForm storeId={storeId} identity={identity} value={content} onChange={setContent} destination={obj.creative?.call_to_action_type === "WHATSAPP_MESSAGE" ? "WHATSAPP" : "WEBSITE"} />}
              <div><button type="button" style={ui.btn(true)} disabled={busy || !content} onClick={saveContent}>{busy ? "Laga raha hoon..." : "Naya content lagayein"}</button></div>
              <p style={ui.hint}>Meta purana content nahi badalta: naya content banta hai aur ad us par chala jata hai (ad dobara review hota hai).</p>
            </div>
          )}
          {obj && level !== "ad" && <div><button type="button" style={ui.btn(false)} onClick={() => onNewChild?.(level, obj)}>{level === "campaign" ? "+ Is campaign mein naya ad set aur ad" : "+ Is ad set mein naya ad"}</button></div>}
          {msg && <div role="status" style={{ fontSize: 13, color: /ho gaya|lag gaya/.test(msg) ? "var(--ne-success)" : "var(--ne-danger)" }}>{msg}</div>}
        </div>
      </aside>
    </>
  );
}

/** new campaign -> ad set -> ad (paused); parent = { campaign: {id,name,objective} } or { adset: {...} } to add into one */
export function NewCampaignWizard({ storeId, parent, onClose, onCreated }) {
  const [identity, reloadIdentity] = useIdentity(storeId);
  const [step, setStep] = useState(parent?.adset ? 3 : parent?.campaign ? 2 : 1);
  const [c, setC] = useState({ campaign_name: "", objective: "OUTCOME_SALES", cbo: true, budget: "" });
  const [s, setS] = useState({ adset_name: "", budget: "", destination: "WEBSITE", event: "PURCHASE", start_time: "", targeting: targetingForm({}) });
  const [ad, setAd] = useState(null);
  const [adName, setAdName] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  useEffect(() => { if (identity && !ad) Promise.resolve().then(() => setAd(blankCreative(identity))); }, [identity, ad]);
  const objective = parent?.campaign?.objective || c.objective;
  const cbo = parent?.campaign ? !!(parent.campaign.daily_budget || parent.campaign.lifetime_budget) : c.cbo;

  const create = async () => {
    setBusy(true); setMsg("");
    const d = await amApi(storeId, "create", {
      campaign_id: parent?.campaign?.id || parent?.adset?.campaign_id, adset_id: parent?.adset?.id,
      campaign_name: c.campaign_name, objective: c.objective, cbo: c.cbo, budget: cbo ? c.budget : s.budget,
      adset_name: s.adset_name, destination: s.destination, event: s.event, start_time: s.start_time || undefined, page_id: ad.page_id, whatsapp: identity?.whatsapp,
      targeting: s.targeting, ad_name: adName, creative: { ...creativePayload(ad, s.destination), name: adName || c.campaign_name },
    });
    setBusy(false);
    if (d.error) { setMsg(`${amError(d)}${d.campaign_id ? " (campaign ban gayi, paused)" : ""}${d.adset_id ? " (ad set ban gaya, paused)" : ""}`); if (d.campaign_id || d.adset_id) onCreated?.(); return; }
    setMsg("Draft ban gaya: campaign, ad set aur ad Meta mein paused hain. Check karke On karein.");
    onCreated?.(d);
  };

  const steps = parent?.adset ? [3] : parent?.campaign ? [2, 3] : [1, 2, 3];
  return (
    <>
      <div style={shade} onClick={onClose} />
      <aside style={{ ...drawer, width: 720 }} role="dialog" aria-modal="true" aria-label="Naya campaign">
        <div style={{ padding: "14px 16px", borderBottom: "1px solid var(--ne-border)", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
          <div><b>{parent?.adset ? "Naya ad" : parent?.campaign ? "Naya ad set aur ad" : "Naya campaign"}</b><div style={ui.hint}>Sab kuch Meta mein paused (draft) banega. Aap check karke On karenge.</div></div>
          <button type="button" style={ui.btn(false)} onClick={onClose}>Band karein</button>
        </div>
        <div style={{ padding: "10px 16px", display: "flex", gap: 6 }}>
          {steps.map((n) => <button key={n} type="button" style={ui.pill(step === n)} onClick={() => setStep(n)}>{n === 1 ? "1. Campaign" : n === 2 ? "2. Ad set" : "3. Ad"}</button>)}
        </div>
        <div style={{ padding: "0 16px 16px", overflowY: "auto", display: "grid", gap: 14, flex: 1, alignContent: "start" }}>
          {step === 1 && (
            <div style={ui.box}>
              <label style={ui.label}>Campaign ka naam<input style={ui.input} value={c.campaign_name} onChange={(e) => setC({ ...c, campaign_name: e.target.value })} placeholder="Toothpaste - Sales - Dec" /></label>
              <label style={ui.label}>Objective
                <select style={ui.input} value={c.objective} onChange={(e) => setC({ ...c, objective: e.target.value })}>
                  {Object.entries(OBJECTIVE_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                </select>
              </label>
              <div style={{ display: "flex", gap: 6 }}>
                <button type="button" style={ui.pill(c.cbo)} onClick={() => setC({ ...c, cbo: true })}>Campaign budget (Advantage+)</button>
                <button type="button" style={ui.pill(!c.cbo)} onClick={() => setC({ ...c, cbo: false })}>Ad set budget</button>
              </div>
              {c.cbo && <label style={ui.label}>Daily budget (Rs)<input type="number" style={ui.input} value={c.budget} onChange={(e) => setC({ ...c, budget: e.target.value })} placeholder="e.g. 1500" /></label>}
              <div><button type="button" style={ui.btn(true)} disabled={!c.campaign_name || (c.cbo && !c.budget)} onClick={() => setStep(2)}>Aage: Ad set</button></div>
            </div>
          )}
          {step === 2 && (
            <div style={ui.box}>
              <label style={ui.label}>Ad set ka naam<input style={ui.input} value={s.adset_name} onChange={(e) => setS({ ...s, adset_name: e.target.value })} placeholder="Pakistan 18-45" /></label>
              <div style={{ display: "grid", gap: 6 }}>
                <span style={{ fontSize: 12, fontWeight: 600 }}>Log kahan jayenge</span>
                <div style={{ display: "flex", gap: 6 }}>
                  <button type="button" style={ui.pill(s.destination === "WEBSITE")} onClick={() => setS({ ...s, destination: "WEBSITE" })}>Website (store)</button>
                  <button type="button" style={ui.pill(s.destination === "WHATSAPP")} onClick={() => setS({ ...s, destination: "WHATSAPP" })}>WhatsApp</button>
                </div>
              </div>
              {s.destination === "WEBSITE" && ["OUTCOME_SALES", "OUTCOME_LEADS"].includes(objective) && (
                <label style={ui.label}>Conversion event (pixel {identity?.pixel_id || "connect nahi"})
                  <select style={ui.input} value={s.event} onChange={(e) => setS({ ...s, event: e.target.value })}>
                    {["PURCHASE", "INITIATED_CHECKOUT", "ADD_TO_CART", "VIEW_CONTENT", "LEAD"].map((k) => <option key={k} value={k}>{k}</option>)}
                  </select>
                </label>
              )}
              {s.destination === "WHATSAPP" && identity && <WhatsAppBox storeId={storeId} identity={identity} onSaved={() => reloadIdentity()} />}
              {!cbo && <label style={ui.label}>Daily budget (Rs)<input type="number" style={ui.input} value={s.budget} onChange={(e) => setS({ ...s, budget: e.target.value })} /></label>}
              <label style={ui.label}>Shuru (optional)<input type="datetime-local" style={ui.input} value={s.start_time} onChange={(e) => setS({ ...s, start_time: e.target.value })} /></label>
              <TargetingForm value={s.targeting} onChange={(t) => setS({ ...s, targeting: t })} />
              <div><button type="button" style={ui.btn(true)} disabled={!cbo && !s.budget} onClick={() => setStep(3)}>Aage: Ad</button></div>
            </div>
          )}
          {step === 3 && (
            <div style={ui.box}>
              <label style={ui.label}>Ad ka naam<input style={ui.input} value={adName} onChange={(e) => setAdName(e.target.value)} placeholder="Video 7 - Shop now" /></label>
              {!ad ? <span style={ui.hint}>Page aur Instagram load ho rahe hain...</span> : <CreativeForm storeId={storeId} identity={identity} value={ad} onChange={setAd} destination={s.destination} />}
              <div><button type="button" style={ui.btn(true)} disabled={busy || !ad?.media || !ad?.page_id} onClick={create}>{busy ? "Ban raha hai..." : "Draft banayein (paused)"}</button></div>
            </div>
          )}
          {msg && <div role="status" style={{ fontSize: 13, color: /Draft ban gaya/.test(msg) ? "var(--ne-success)" : "var(--ne-danger)" }}>{msg}</div>}
        </div>
      </aside>
    </>
  );
}
