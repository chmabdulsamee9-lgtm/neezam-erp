// Audience + placements editor that works on Meta's own targeting object (a copy of it), so every setting Meta has
// (regions, cities, interests, custom audiences, languages, exclusions...) is shown, can be changed, and is never lost.
import { useEffect, useState } from "react";
import { amApi } from "../../lib/metaAm";
import { Section, Chip, Toggle, Field, Pills } from "./amUi";
import { S } from "./amStyles";
import { DEFAULT_TARGETING } from "./amTargeting";

const FB_POS = [["feed", "Feed"], ["profile_feed", "Profile feed"], ["story", "Stories"], ["facebook_reels", "Reels"], ["facebook_reels_overlay", "Reels overlay"], ["video_feeds", "Video feeds"], ["instream_video", "In-stream videos"], ["marketplace", "Marketplace"], ["search", "Search results"], ["right_hand_column", "Right column"], ["notification", "Notifications"]];
const IG_POS = [["stream", "Feed"], ["profile_feed", "Profile feed"], ["story", "Stories"], ["reels", "Reels"], ["explore", "Explore"], ["explore_home", "Explore home"], ["ig_search", "Search results"]];
const MS_POS = [["messenger_home", "Inbox"], ["story", "Stories"], ["sponsored_messages", "Sponsored messages"]];
const AN_POS = [["classic", "Native, banner, interstitial"], ["rewarded_video", "Rewarded videos"]];
const PLATFORMS = [["facebook", "Facebook", "facebook_positions", FB_POS], ["instagram", "Instagram", "instagram_positions", IG_POS], ["messenger", "Messenger", "messenger_positions", MS_POS], ["audience_network", "Audience Network", "audience_network_positions", AN_POS]];


/** search box with results under it */
function SearchAdd({ storeId, kind, placeholder, onPick }) {
  const [q, setQ] = useState("");
  const [items, setItems] = useState([]);
  useEffect(() => {
    if (q.trim().length < 2) return undefined;
    let on = true;
    const t = setTimeout(() => amApi(storeId, "search", { kind, q }).then((d) => on && setItems(d.items || [])), 300);
    return () => { on = false; clearTimeout(t); };
  }, [q, kind, storeId]);
  const shown = q.trim().length < 2 ? [] : items;
  return (
    <div style={{ position: "relative" }}>
      <input style={S.input} value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder} />
      {shown.length > 0 && (
        <div style={S.dropdown}>
          {shown.map((x) => (
            <button key={`${x.type}-${x.key}`} type="button" style={S.dropItem} onClick={() => { onPick(x); setQ(""); setItems([]); }}>
              <span style={{ fontWeight: 600 }}>{x.name}</span>
              <span style={S.muted}>{[x.type, x.region, x.country_name, x.audience_size ? `${Number(x.audience_size).toLocaleString()} log` : null, x.path ? x.path.slice(0, -1).join(" › ") : null].filter(Boolean).join(" · ")}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function TargetingEditor({ storeId, value, onChange, audiences }) {
  const t = value || DEFAULT_TARGETING;
  const set = (patch) => onChange({ ...t, ...patch });
  const geo = t.geo_locations || {};
  const setGeo = (patch) => set({ geo_locations: { ...geo, ...patch } });
  const advantage = t.targeting_automation?.advantage_audience === 1;
  const ages = t.age_range && advantage ? t.age_range : [t.age_min || 18, t.age_max || 65];
  const setAges = (a, b) => (advantage ? set({ age_range: [a, b] }) : set({ age_min: a, age_max: b, age_range: undefined }));
  const flex = t.flexible_spec || [];
  const first = flex[0] || {};
  const detail = ["interests", "behaviors", "work_positions", "education_statuses", "life_events", "family_statuses", "income", "industries", "relationship_statuses"].flatMap((k) => (first[k] || []).map((x) => ({ ...x, kind: k })));
  const setFirst = (next) => { const rest = flex.slice(1); const clean = Object.fromEntries(Object.entries(next).filter(([, v]) => Array.isArray(v) && v.length)); set({ flexible_spec: Object.keys(clean).length || rest.length ? [clean, ...rest].filter((g) => Object.keys(g).length) : undefined }); };
  const excl = t.exclusions || {};
  const exclList = ["interests", "behaviors"].flatMap((k) => (excl[k] || []).map((x) => ({ ...x, kind: k })));
  const manual = Array.isArray(t.publisher_platforms) && t.publisher_platforms.length > 0;
  const devices = t.device_platforms || [];

  /** a searched place added to a location set (geo = included, ex = excluded) */
  const withPlace = (g, x, exclude) => {
    if (x.type === "country") return { ...g, countries: [...new Set([...(g.countries || []), x.key])] };
    if (x.type === "region") return { ...g, regions: [...(g.regions || []).filter((r) => r.key !== x.key), { key: x.key, name: x.name, country: x.country_code }] };
    if (x.type === "city") return { ...g, cities: [...(g.cities || []).filter((r) => r.key !== x.key), { key: x.key, name: x.name, region: x.region, country: x.country_code, ...(exclude ? {} : { radius: 25, distance_unit: "kilometer" }) }] };
    if (x.type === "zip") return { ...g, zips: [...(g.zips || []).filter((r) => r.key !== x.key), { key: x.key, name: x.name }] };
    if (x.type === "geo_market") return { ...g, geo_markets: [...(g.geo_markets || []).filter((r) => r.key !== x.key), { key: x.key, name: x.name }] };
    return g;
  };
  const [geoMode, setGeoMode] = useState("include");
  const [menu, setMenu] = useState(null);
  const exGeo = t.excluded_geo_locations || {};
  const addGeo = (x) => (geoMode === "exclude" ? set({ excluded_geo_locations: withPlace(exGeo, x, true) }) : set({ geo_locations: withPlace(geo, x, false) }));
  /** Meta's "Exclude location": the place moves from the included to the excluded list */
  const excludeChip = (c) => {
    const item = (geo[c.k] || []).find((x) => (typeof x === "string" ? x : x.key) === c.key);
    if (!item) return;
    const rest = (geo[c.k] || []).filter((x) => x !== item);
    const moved = typeof item === "string" ? item : (({ radius, distance_unit, ...r }) => r)(item); // eslint-disable-line no-unused-vars
    set({ geo_locations: { ...geo, [c.k]: rest }, excluded_geo_locations: { ...exGeo, [c.k]: [...(exGeo[c.k] || []), moved] } });
  };
  const dropGeo = (k, key) => setGeo({ [k]: (geo[k] || []).filter((x) => (typeof x === "string" ? x : x.key) !== key) });
  const geoChips = [
    ...(geo.countries || []).map((c) => ({ k: "countries", key: c, label: c === "PK" ? "Pakistan" : c })),
    ...(geo.regions || []).map((r) => ({ k: "regions", key: r.key, label: r.name || `Region ${r.key}` })),
    ...(geo.cities || []).map((c) => ({ k: "cities", key: c.key, label: `${c.name || `City ${c.key}`}${c.radius ? ` +${c.radius} ${c.distance_unit === "mile" ? "mi" : "km"}` : ""}`, city: c })),
    ...(geo.zips || []).map((z) => ({ k: "zips", key: z.key, label: z.name || z.key })),
    ...(geo.geo_markets || []).map((z) => ({ k: "geo_markets", key: z.key, label: z.name || z.key })),
    ...(geo.custom_locations || []).map((c, i) => ({ k: "custom_locations", key: `${c.latitude},${c.longitude}`, label: `${c.name || "Pin"} ${c.radius || ""}${c.distance_unit === "mile" ? "mi" : "km"}`, idx: i })),
  ];
  const auds = audiences || [];
  const audName = (a) => a.name || auds.find((x) => x.id === a.id)?.name || a.id;

  return (
    <>
      <Section title="Audience controls" done hint="Meta in hadon se bahar kabhi nahi jata, chahe Advantage+ on ho.">
        <Field label="Locations">
          <div style={S.chips}>
            {geoChips.map((c) => (
              <Chip key={`${c.k}-${c.key}`} onRemove={() => (c.k === "custom_locations" ? setGeo({ custom_locations: (geo.custom_locations || []).filter((_, i) => i !== c.idx) }) : dropGeo(c.k, c.key))}>
                <span style={{ color: "var(--ne-success)", fontWeight: 700 }}>✓</span> {c.label}
                {c.k !== "custom_locations" && geoChips.length > 1 && (
                  <span style={{ position: "relative" }}>
                    <button type="button" title="Options" onClick={() => setMenu(menu === `${c.k}-${c.key}` ? null : `${c.k}-${c.key}`)} style={{ border: "none", background: "transparent", cursor: "pointer", color: "var(--ne-text)", padding: "0 4px" }}>⋯</button>
                    {menu === `${c.k}-${c.key}` && (
                      <span style={{ ...S.dropdown, display: "grid", width: 200, left: "auto", right: 0 }}>
                        <button type="button" style={S.dropItem} onClick={() => { excludeChip(c); setMenu(null); }}>⊘ Exclude location</button>
                        <button type="button" style={S.dropItem} onClick={() => { dropGeo(c.k, c.key); setMenu(null); }}>Hatayein</button>
                      </span>
                    )}
                  </span>
                )}
                {c.city && (
                  <select style={S.chipSelect} value={c.city.radius || 0} onChange={(e) => setGeo({ cities: (geo.cities || []).map((x) => (x.key === c.key ? { ...x, radius: Number(e.target.value) || undefined, distance_unit: "kilometer" } : x)) })}>
                    {[0, 10, 17, 25, 40, 50, 80].map((r) => <option key={r} value={r}>{r ? `+${r} km` : "sirf shehar"}</option>)}
                  </select>
                )}
              </Chip>
            ))}
            {!geoChips.length && <span style={{ ...S.muted, color: "var(--ne-danger)" }}>Kam az kam ek location chahiye</span>}
          </div>
          <div style={{ display: "flex", gap: 6 }}>
            <select style={{ ...S.input, width: 120, flexShrink: 0 }} value={geoMode} onChange={(e) => setGeoMode(e.target.value)}><option value="include">Include</option><option value="exclude">Exclude</option></select>
            <div style={{ flex: 1 }}><SearchAdd storeId={storeId} kind="geo" placeholder={geoMode === "exclude" ? "Jahan ad NA chale: shehar, province..." : "Mulk, province, shehar ya zip dhoondein (jaise Lahore)"} onPick={addGeo} /></div>
          </div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 6 }}>
            <Pills value={(geo.location_types || ["home", "recent"]).join(",")} onChange={(v) => setGeo({ location_types: v.split(",") })}
              options={[["home,recent", "Wahan rehne ya haal hi mein maujood"], ["home", "Sirf wahan rehne wale"], ["recent", "Sirf haal hi mein wahan"], ["travel_in", "Wahan safar kar rahe"]]} />
          </div>
        </Field>
        {(t.excluded_geo_locations && Object.values(t.excluded_geo_locations).some((v) => Array.isArray(v) && v.length)) && (
          <Field label="Excluded locations"><div style={S.chips}>{Object.entries(t.excluded_geo_locations).flatMap(([k, v]) => (Array.isArray(v) ? v : []).map((x) => <Chip key={`${k}-${x.key || x}`} onRemove={() => set({ excluded_geo_locations: { ...t.excluded_geo_locations, [k]: v.filter((y) => y !== x) } })}><span style={{ color: "var(--ne-danger)", fontWeight: 700 }}>⊘</span> {x.name || (x === "PK" ? "Pakistan" : x.key || x)}</Chip>))}</div></Field>
        )}
        <div style={S.grid2}>
          <Field label={advantage ? "Minimum age (control)" : "Umar"}>
            <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
              <select style={S.input} value={advantage ? t.age_min || 18 : ages[0]} onChange={(e) => (advantage ? set({ age_min: Number(e.target.value) }) : setAges(Number(e.target.value), ages[1]))}>{Array.from({ length: advantage ? 8 : 48 }, (_, i) => 18 + i).map((a) => <option key={a} value={a}>{a}</option>)}</select>
              {!advantage && <><span>—</span><select style={S.input} value={ages[1]} onChange={(e) => setAges(ages[0], Number(e.target.value))}>{Array.from({ length: 48 }, (_, i) => 18 + i).map((a) => <option key={a} value={a}>{a === 65 ? "65+" : a}</option>)}</select></>}
            </div>
          </Field>
          <Field label="Languages">
            <div style={S.chips}>{(t.locales || []).map((l) => <Chip key={l} onRemove={() => set({ locales: (t.locales || []).filter((x) => x !== l) })}>{t._locale_names?.[l] || `Language ${l}`}</Chip>)}{!(t.locales || []).length && <span style={S.muted}>Sab languages</span>}</div>
            <SearchAdd storeId={storeId} kind="locale" placeholder="Language dhoondein (Urdu, English...)" onPick={(x) => set({ locales: [...new Set([...(t.locales || []), Number(x.key)])], _locale_names: { ...(t._locale_names || {}), [Number(x.key)]: x.name } })} />
          </Field>
        </div>
        <Field label="Custom audiences ko nikalna (exclude)">
          <div style={S.chips}>{(t.excluded_custom_audiences || []).map((a) => <Chip key={a.id} onRemove={() => set({ excluded_custom_audiences: (t.excluded_custom_audiences || []).filter((x) => x.id !== a.id) })}>{audName(a)}</Chip>)}</div>
          <select style={S.input} value="" onChange={(e) => { const a = auds.find((x) => x.id === e.target.value); if (a) set({ excluded_custom_audiences: [...(t.excluded_custom_audiences || []), { id: a.id, name: a.name }] }); }}>
            <option value="">+ Audience exclude karein</option>{auds.filter((a) => !(t.excluded_custom_audiences || []).some((x) => x.id === a.id)).map((a) => <option key={a.id} value={a.id}>{a.name}{a.size ? ` (${Number(a.size).toLocaleString()})` : ""}</option>)}
          </select>
        </Field>
      </Section>

      <Section title="Audience" done right={<Toggle on={advantage} label="Advantage+ audience" onChange={(on) => set({ targeting_automation: { ...(t.targeting_automation || {}), advantage_audience: on ? 1 : 0 }, ...(on ? { age_range: [t.age_min || 18, t.age_max || 65] } : { age_range: undefined, age_min: (t.age_range || [])[0] || t.age_min, age_max: (t.age_range || [])[1] || t.age_max }) })} />}
        hint={advantage ? "Neeche wali cheezein Meta ke liye suggestion hain: zaroorat ho to woh in se aage bhi log dhoondega." : "Neeche wali cheezein pakki hadein hain."}>
        <Field label="Custom audiences">
          <div style={S.chips}>{(t.custom_audiences || []).map((a) => <Chip key={a.id} onRemove={() => set({ custom_audiences: (t.custom_audiences || []).filter((x) => x.id !== a.id) })}>{audName(a)}</Chip>)}</div>
          <select style={S.input} value="" onChange={(e) => { const a = auds.find((x) => x.id === e.target.value); if (a) set({ custom_audiences: [...(t.custom_audiences || []), { id: a.id, name: a.name }] }); }}>
            <option value="">+ Custom / lookalike audience</option>{auds.filter((a) => !(t.custom_audiences || []).some((x) => x.id === a.id)).map((a) => <option key={a.id} value={a.id}>{a.name} · {a.subtype}{a.size ? ` (${Number(a.size).toLocaleString()})` : ""}</option>)}
          </select>
        </Field>
        <div style={S.grid2}>
          {advantage && (
            <Field label="Umar (suggestion)">
              <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                <select style={S.input} value={ages[0]} onChange={(e) => setAges(Number(e.target.value), ages[1])}>{Array.from({ length: 48 }, (_, i) => 18 + i).map((a) => <option key={a} value={a}>{a}</option>)}</select><span>—</span>
                <select style={S.input} value={ages[1]} onChange={(e) => setAges(ages[0], Number(e.target.value))}>{Array.from({ length: 48 }, (_, i) => 18 + i).map((a) => <option key={a} value={a}>{a === 65 ? "65+" : a}</option>)}</select>
              </div>
            </Field>
          )}
          <Field label="Gender">
            <Pills value={(t.genders || []).length === 1 ? String(t.genders[0]) : "all"} onChange={(v) => set({ genders: v === "all" ? undefined : [Number(v)] })} options={[["all", "Sab"], ["2", "Aurtein"], ["1", "Mard"]]} />
          </Field>
        </div>
        <Field label="Detailed targeting (interests, behaviours, demographics)">
          <div style={S.chips}>{detail.map((x) => <Chip key={`${x.kind}-${x.id}`} onRemove={() => setFirst({ ...first, [x.kind]: (first[x.kind] || []).filter((y) => y.id !== x.id) })}>{x.name || x.id}<span style={S.muted}> · {x.kind}</span></Chip>)}</div>
          <SearchAdd storeId={storeId} kind="interest" placeholder="Interest dhoondein (jaise Beauty, Skin care, Online shopping)" onPick={(x) => setFirst({ ...first, interests: [...(first.interests || []).filter((y) => y.id !== x.id), { id: x.id, name: x.name }] })} />
          {flex.length > 1 && <p style={S.muted}>Aur {flex.length - 1} "narrow" group(s) bhi hain (in mein se bhi har group se match zaroori); woh wese hi rahenge.</p>}
        </Field>
        <Field label="Detailed targeting exclude">
          <div style={S.chips}>{exclList.map((x) => <Chip key={`${x.kind}-${x.id}`} onRemove={() => set({ exclusions: { ...excl, [x.kind]: (excl[x.kind] || []).filter((y) => y.id !== x.id) } })}>{x.name || x.id}</Chip>)}</div>
          <SearchAdd storeId={storeId} kind="interest" placeholder="Jinhein nikalna hai un ka interest" onPick={(x) => set({ exclusions: { ...excl, interests: [...(excl.interests || []).filter((y) => y.id !== x.id), { id: x.id, name: x.name }] } })} />
        </Field>
      </Section>

      <Section title="Placements" done right={<Pills value={manual ? "manual" : "auto"} onChange={(v) => (v === "auto"
        ? set({ publisher_platforms: undefined, facebook_positions: undefined, instagram_positions: undefined, messenger_positions: undefined, audience_network_positions: undefined })
        : set({ publisher_platforms: ["facebook", "instagram"], facebook_positions: ["feed", "story", "facebook_reels", "video_feeds", "marketplace"], instagram_positions: ["stream", "story", "reels", "explore"] }))}
        options={[["auto", "Advantage+ placements"], ["manual", "Manual"]]} />}
        hint={manual ? "Sirf in jagahon par ad chalega." : "Meta khud un jagahon par dikhata hai jahan log sab se zyada jawab dete hain (behtar result)."}>
        <Field label="Devices">
          <Pills value={devices.length === 1 ? devices[0] : "all"} onChange={(v) => set({ device_platforms: v === "all" ? undefined : [v] })} options={[["all", "Sab devices"], ["mobile", "Sirf mobile"], ["desktop", "Sirf desktop"]]} />
        </Field>
        {manual && PLATFORMS.map(([p, label, key, list]) => {
          const on = (t.publisher_platforms || []).includes(p);
          return (
            <div key={p} style={S.subBox}>
              <label style={S.check}><input type="checkbox" checked={on} onChange={(e) => set({ publisher_platforms: e.target.checked ? [...(t.publisher_platforms || []), p] : (t.publisher_platforms || []).filter((x) => x !== p), [key]: e.target.checked ? list.map(([k]) => k).slice(0, 3) : undefined })} /> <b>{label}</b></label>
              {on && <div style={S.posGrid}>{list.map(([k, l]) => <label key={k} style={S.check}><input type="checkbox" checked={(t[key] || []).includes(k)} onChange={(e) => set({ [key]: e.target.checked ? [...(t[key] || []), k] : (t[key] || []).filter((x) => x !== k) })} />{l}</label>)}</div>}
            </div>
          );
        })}
      </Section>
    </>
  );
}
