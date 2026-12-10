// Shared pieces of the Ads Manager panels (styles, store products, form <-> Meta payload).
import { useEffect, useState } from "react";
import { DEFAULT_URL_TAGS } from "../../lib/metaAm";

export const ui = {
  input: { width: "100%", padding: "8px 10px", borderRadius: 8, border: "1px solid var(--ne-border)", background: "var(--ne-bg)", color: "var(--ne-text)", fontSize: 13, boxSizing: "border-box" },
  label: { display: "grid", gap: 4, fontSize: 12, fontWeight: 600, color: "var(--ne-text)" },
  hint: { fontSize: 11.5, color: "var(--ne-muted)", margin: 0, lineHeight: 1.5 },
  box: { border: "1px solid var(--ne-border)", borderRadius: 12, padding: 12, background: "var(--ne-surface-2)", display: "grid", gap: 10 },
  btn: (primary) => ({ padding: "8px 14px", borderRadius: 9, border: primary ? "none" : "1px solid var(--ne-border)", background: primary ? "var(--ne-grad)" : "var(--ne-surface-2)", color: primary ? "#fff" : "var(--ne-text)", fontSize: 12.5, fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap" }),
  pill: (on) => ({ padding: "6px 11px", borderRadius: 999, border: `1px solid ${on ? "transparent" : "var(--ne-border)"}`, background: on ? "var(--ne-grad)" : "var(--ne-surface-2)", color: on ? "#fff" : "var(--ne-text)", fontSize: 12, fontWeight: 600, cursor: "pointer" }),
  err: { color: "var(--ne-danger)", fontSize: 12.5 },
};

/** the store's products with their page links (for the website destination) */
export function useStoreProducts(storeId, baseUrl) {
  const [list, setList] = useState([]);
  useEffect(() => {
    if (!storeId || !baseUrl) return;
    fetch(`https://api.eneezam.com/get-store-products?store_id=${storeId}`).then((r) => r.json()).then((d) => {
      setList((d.products || []).filter((p) => p.handle).map((p) => ({ handle: p.handle, title: p.title, url: `${baseUrl}/products/${p.handle}`, image: (typeof p.images?.[0] === "string" ? p.images[0] : p.images?.[0]?.src) || p.image || null })));
    }).catch(() => setList([]));
  }, [storeId, baseUrl]);
  return list;
}

export const blankCreative = (identity) => ({
  page_id: identity?.pages?.[0]?.id || "",
  instagram_user_id: identity?.pages?.[0]?.instagram?.id || identity?.instagram_accounts?.[0]?.id || "",
  media: null, message: "", headline: "", description: "", cta: "SHOP_NOW", link: "", url_tags: DEFAULT_URL_TAGS, name: "",
});

/** what the worker's buildCreative wants, from the form */
export function creativePayload(c, destination) {
  const m = c.media || {};
  return {
    name: c.name, page_id: c.page_id, instagram_user_id: c.instagram_user_id || undefined, destination,
    source: m.kind === "post" ? "post" : m.kind === "instagram" ? "instagram" : "media",
    post_id: m.kind === "post" ? m.id : undefined, instagram_media_id: m.kind === "instagram" ? m.id : undefined,
    image_hash: m.kind === "image" ? m.hash : undefined, video_id: m.kind === "video" ? m.id : undefined, thumbnail_url: m.kind === "video" ? m.thumbnail_url : undefined,
    message: c.message, headline: c.headline, description: c.description, cta: destination === "WHATSAPP" ? "WHATSAPP_MESSAGE" : c.cta, link: c.link, url_tags: c.url_tags,
  };
}

/** the form shape of Meta's targeting */
export function targetingForm(t = {}) {
  const geo = t.geo_locations || {};
  return {
    countries: (geo.countries || ["PK"]).join(","), cities: geo.cities || [],
    // an Advantage+ ad set keeps the chosen ages as a suggestion (age_range); the control stays 18-65
    age_min: (t.age_range && t.age_range[0]) || t.age_min || 18, age_max: (t.age_range && t.age_range[1]) || t.age_max || 65,
    gender: (t.genders || []).length === 1 ? (t.genders[0] === 1 ? "male" : "female") : "all",
    placements: t.publisher_platforms ? "manual" : "auto",
    facebook_positions: t.facebook_positions || ["feed", "story", "facebook_reels"], instagram_positions: t.instagram_positions || ["stream", "story", "reels"],
    advantage_audience: t.targeting_automation ? t.targeting_automation.advantage_audience !== 0 : true,
  };
}

