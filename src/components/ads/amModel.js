// Ads Manager editor: Meta objects <-> editor forms, and the payloads the worker (meta-am.js) wants.
import { DEFAULT_URL_TAGS } from "../../lib/metaAm";
import { DEFAULT_TARGETING, targetingForMeta } from "./amTargeting";

export const toLocal = (iso) => (iso ? new Date(new Date(iso).getTime() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16) : "");
export const OBJECTIVES = [
  ["OUTCOME_SALES", "Sales", "Purchases, checkout aur catalog sales (COD stores ke liye behtar)"],
  ["OUTCOME_TRAFFIC", "Traffic", "Log website ya WhatsApp par aayein"],
  ["OUTCOME_ENGAGEMENT", "Engagement", "Messages (WhatsApp), video views, likes"],
  ["OUTCOME_LEADS", "Leads", "Form, calls, messages se leads"],
  ["OUTCOME_AWARENESS", "Awareness", "Zyada se zyada logon tak pahunch"],
];
export const BID_STRATEGIES = [
  ["LOWEST_COST_WITHOUT_CAP", "Highest volume", "Budget mein zyada se zyada results"],
  ["COST_CAP", "Cost per result goal", "Ek result ki average qeemat ka goal"],
  ["LOWEST_COST_WITH_BID_CAP", "Bid cap", "Har auction mein zyada se zyada bid"],
  ["LOWEST_COST_WITH_MIN_ROAS", "ROAS goal", "Kam az kam itna return (value goal ke sath)"],
];
export const GOALS = {
  OUTCOME_SALES: [["OFFSITE_CONVERSIONS", "Maximize number of conversions"], ["VALUE", "Maximize value of conversions"], ["LANDING_PAGE_VIEWS", "Maximize landing page views"], ["LINK_CLICKS", "Maximize link clicks"], ["IMPRESSIONS", "Maximize impressions"], ["REACH", "Maximize daily unique reach"]],
  OUTCOME_TRAFFIC: [["LANDING_PAGE_VIEWS", "Maximize landing page views"], ["LINK_CLICKS", "Maximize link clicks"], ["REACH", "Maximize daily unique reach"], ["IMPRESSIONS", "Maximize impressions"]],
  OUTCOME_ENGAGEMENT: [["CONVERSATIONS", "Maximize conversations (WhatsApp)"], ["POST_ENGAGEMENT", "Maximize engagement"], ["THRUPLAY", "Maximize ThruPlay views"], ["IMPRESSIONS", "Maximize impressions"]],
  OUTCOME_LEADS: [["OFFSITE_CONVERSIONS", "Maximize number of conversions"], ["CONVERSATIONS", "Maximize conversations"], ["LINK_CLICKS", "Maximize link clicks"]],
  OUTCOME_AWARENESS: [["REACH", "Maximize reach"], ["IMPRESSIONS", "Maximize impressions"], ["THRUPLAY", "Maximize ThruPlay views"]],
};
export const ATTRIBUTIONS = [["7d_click_1d_view", "7-day click or 1-day view (standard)"], ["7d_click_1d_view_1d_engaged", "7-day click, 1-day view, 1-day engaged view"], ["7d_click", "7-day click"], ["1d_click_1d_view", "1-day click or 1-day view"], ["1d_click", "1-day click"]];
export const EVENTS = [["PURCHASE", "Purchase"], ["INITIATED_CHECKOUT", "Initiate checkout"], ["ADD_TO_CART", "Add to cart"], ["VIEW_CONTENT", "View content"], ["LEAD", "Lead"], ["COMPLETE_REGISTRATION", "Complete registration"], ["CONTACT", "Contact"]];
export const CTAS = [["SHOP_NOW", "Shop now"], ["ORDER_NOW", "Order now"], ["BUY_NOW", "Buy now"], ["LEARN_MORE", "Learn more"], ["SEE_MORE", "See more"], ["GET_OFFER", "Get offer"], ["SIGN_UP", "Sign up"], ["CONTACT_US", "Contact us"], ["SEND_MESSAGE", "Send message"], ["WHATSAPP_MESSAGE", "Send WhatsApp message"], ["NO_BUTTON", "No button"]];
export const SPECIAL = [["FINANCIAL_PRODUCTS_SERVICES", "Financial products and services"], ["EMPLOYMENT", "Employment"], ["HOUSING", "Housing"], ["ISSUES_ELECTIONS_POLITICS", "Social issues, elections or politics"]];

export const attributionKey = (spec) => {
  const s = (spec || []).map((x) => `${x.event_type}:${x.window_days}`).sort().join(",");
  return { "CLICK_THROUGH:7,VIEW_THROUGH:1": "7d_click_1d_view", "CLICK_THROUGH:7": "7d_click", "CLICK_THROUGH:1": "1d_click", "CLICK_THROUGH:1,VIEW_THROUGH:1": "1d_click_1d_view", "CLICK_THROUGH:7,ENGAGED_VIDEO_VIEW:1,VIEW_THROUGH:1": "7d_click_1d_view_1d_engaged" }[s] || "";
};

export function campaignForm(o = {}) {
  return {
    name: o.name || "", status: o.status || "PAUSED", objective: o.objective || "OUTCOME_SALES",
    cbo: o.id ? o.daily_budget != null || o.lifetime_budget != null : true,
    budget_mode: o.lifetime_budget != null ? "lifetime" : "daily",
    budget: o.daily_budget ?? o.lifetime_budget ?? "", bid_strategy: o.bid_strategy || "LOWEST_COST_WITHOUT_CAP", spend_cap: o.spend_cap ?? "",
    special_ad_categories: (o.special_ad_categories || []).filter((x) => x !== "NONE"), budget_sharing: !!o.is_adset_budget_sharing_enabled,
    catalog: !!o.promoted_object?.product_catalog_id, catalog_id: o.promoted_object?.product_catalog_id || null,
  };
}

export function adsetForm(o = {}) {
  return {
    name: o.name || "", status: o.status || "PAUSED",
    destination: o.destination_type === "WHATSAPP" ? "WHATSAPP" : "WEBSITE",
    optimization_goal: o.optimization_goal || "", event: o.promoted_object?.custom_event_type || "PURCHASE",
    attribution: attributionKey(o.attribution_spec) || "7d_click_1d_view",
    budget_mode: o.lifetime_budget != null ? "lifetime" : "daily", budget: o.daily_budget ?? o.lifetime_budget ?? "",
    bid_strategy: o.bid_strategy || "LOWEST_COST_WITHOUT_CAP", bid_amount: o.bid_amount ?? "", roas_floor: o.bid_constraints?.roas_average_floor ? o.bid_constraints.roas_average_floor / 10000 : "",
    daily_min_spend_target: o.daily_min_spend_target ?? "", daily_spend_cap: o.daily_spend_cap ?? "",
    lifetime_min_spend_target: o.lifetime_min_spend_target ?? "", lifetime_spend_cap: o.lifetime_spend_cap ?? "",
    product_set_id: o.promoted_object?.product_set_id || "", pixel_id: o.promoted_object?.pixel_id || "",
    start_time: toLocal(o.start_time), end_time: toLocal(o.end_time),
    targeting: o.targeting ? JSON.parse(JSON.stringify(o.targeting)) : JSON.parse(JSON.stringify(DEFAULT_TARGETING)),
  };
}

/** an ad's current content as the editor form (single creative or an asset feed with several texts) */
export function adForm(o = {}, identity) {
  const cr = o.creative || {};
  const oss = cr.object_story_spec || {};
  const ld = oss.link_data || {}, vd = oss.video_data || {};
  // an asset feed counts only when it holds the ad's texts / media (some ads carry one with just message extensions)
  const af = cr.asset_feed_spec;
  const feed = af && (af.bodies || af.titles || af.videos || af.images) ? af : null;
  const texts = (arr) => (arr || []).map((x) => x.text).filter(Boolean);
  const page = oss.page_id || identity?.pages?.[0]?.id || "";
  const pageIg = identity?.pages?.find((p) => p.id === page)?.instagram?.id;
  const src = cr.creative_sourcing_spec || {};
  const media = feed?.videos?.[0] ? { kind: "video", id: feed.videos[0].video_id, thumbnail_url: feed.videos[0].thumbnail_url || cr.thumbnail_url }
    : feed?.images?.[0] ? { kind: "image", hash: feed.images[0].hash, url: cr.image_url || cr.thumbnail_url }
      : vd.video_id ? { kind: "video", id: vd.video_id, thumbnail_url: vd.image_url || cr.thumbnail_url }
        : ld.image_hash ? { kind: "image", hash: ld.image_hash, url: cr.image_url || cr.thumbnail_url }
          : cr.effective_object_story_id && !oss.link_data && !oss.video_data && !oss.template_data ? { kind: "post", id: cr.effective_object_story_id, picture: cr.thumbnail_url } : null;
  return {
    name: o.name || "", status: o.status || "PAUSED", page_id: page,
    instagram_user_id: oss.instagram_user_id || cr.instagram_user_id || pageIg || (o.id ? "" : identity?.instagram_accounts?.[0]?.id || ""),
    media, messages: feed ? texts(feed.bodies) : [ld.message || vd.message || cr.body || ""].filter((x) => x !== undefined),
    headlines: feed ? texts(feed.titles) : [ld.name || vd.title || cr.title || ""], descriptions: feed ? texts(feed.descriptions) : [ld.description || vd.link_description || ""],
    cta: (feed?.call_to_action_types || [])[0] || (ld.call_to_action || vd.call_to_action)?.type || cr.call_to_action_type || "SHOP_NOW",
    link: feed?.link_urls?.[0]?.website_url || ld.link || vd.call_to_action?.value?.link || cr.link_url || "",
    display_link: feed?.link_urls?.[0]?.display_url || ld.caption || "", url_tags: cr.url_tags ?? DEFAULT_URL_TAGS,
    multi_advertiser: cr.contextual_multi_ads ? cr.contextual_multi_ads.enroll_status !== "OPT_OUT" : true,
    enhancements: cr.degrees_of_freedom_spec?.creative_features_spec ? JSON.parse(JSON.stringify(cr.degrees_of_freedom_spec.creative_features_spec)) : null,
    // Creative setup (like Meta's): site links and products from the catalog
    site_links: (src.site_links_spec || []).map((x) => ({ title: x.site_link_title || "", url: x.site_link_url || "" })),
    associated_product_set_id: src.associated_product_set_id || "",
    catalog_ad: !!(cr.product_set_id || oss.template_data), product_set_id: cr.product_set_id || "",
    destination: cr.call_to_action_type === "WHATSAPP_MESSAGE" || (ld.call_to_action || vd.call_to_action)?.type === "WHATSAPP_MESSAGE" ? "WHATSAPP" : "WEBSITE",
  };
}

/** the creative payload the worker's buildCreative takes */
export function creativeOut(a, destination) {
  const m = a.media || {};
  const clean = (arr) => (arr || []).map((x) => String(x || "").trim()).filter(Boolean);
  return {
    name: a.name, page_id: a.page_id, instagram_user_id: a.instagram_user_id || undefined, destination,
    source: a.catalog_ad ? "catalog" : m.kind === "post" ? "post" : m.kind === "instagram" ? "instagram" : "media",
    product_set_id: a.catalog_ad ? a.product_set_id || undefined : undefined,
    ...(destination !== "WHATSAPP" && !a.catalog_ad && (m.kind === "image" || m.kind === "video") ? {
      site_links: (a.site_links || []).filter((x) => x.title && x.url), associated_product_set_id: a.associated_product_set_id || "",
    } : {}),
    post_id: m.kind === "post" ? m.id : undefined, instagram_media_id: m.kind === "instagram" ? m.id : undefined,
    image_hash: m.kind === "image" ? m.hash : undefined, video_id: m.kind === "video" ? m.id : undefined, thumbnail_url: m.kind === "video" ? m.thumbnail_url : undefined,
    messages: clean(a.messages), headlines: clean(a.headlines), descriptions: clean(a.descriptions),
    cta: destination === "WHATSAPP" ? "WHATSAPP_MESSAGE" : a.cta, link: a.link, display_link: a.display_link, url_tags: a.url_tags, multi_advertiser: a.multi_advertiser,
    ...(a.enhancements ? { degrees_of_freedom_spec: { creative_features_spec: a.enhancements } } : {}),
  };
}

/** only what changed, in the worker's update fields */
export function diff(level, now, was) {
  const out = {};
  const ch = (k) => JSON.stringify(now[k]) !== JSON.stringify(was[k]);
  for (const k of ["name", "status"]) if (ch(k)) out[k] = now[k];
  if (level === "campaign") {
    if (now.cbo && ch("budget")) out[now.budget_mode === "lifetime" ? "lifetime_budget" : "daily_budget"] = now.budget;
    if (now.cbo && ch("bid_strategy")) out.bid_strategy = now.bid_strategy;
    if (ch("spend_cap")) out.spend_cap = now.spend_cap;
    if (!now.cbo && ch("budget_sharing")) out.budget_sharing = !!now.budget_sharing;
  }
  if (level === "adset") {
    if (ch("budget") && now.budget !== "") out[now.budget_mode === "lifetime" ? "lifetime_budget" : "daily_budget"] = now.budget;
    for (const k of ["bid_strategy", "bid_amount", "roas_floor", "daily_min_spend_target", "daily_spend_cap", "lifetime_min_spend_target", "lifetime_spend_cap", "start_time", "end_time"]) if (ch(k)) out[k] = now[k];
    if (ch("targeting")) out.targeting_json = targetingForMeta(now.targeting);
  }
  return out;
}

export const blankAd = (identity) => adForm({ creative: { url_tags: DEFAULT_URL_TAGS } }, identity);

/** Meta's placements for the ad preview (generatepreviews ad_format) */
export const PREVIEW_FORMATS = [
  ["MOBILE_FEED_STANDARD", "Facebook Feed"], ["FACEBOOK_STORY_MOBILE", "Facebook Stories"], ["FACEBOOK_REELS_MOBILE", "Facebook Reels"],
  ["INSTAGRAM_STANDARD", "Instagram Feed"], ["INSTAGRAM_STORY", "Instagram Stories"], ["INSTAGRAM_REELS", "Instagram Reels"],
  ["INSTAGRAM_EXPLORE_CONTEXTUAL", "Instagram Explore"], ["INSTAGRAM_PROFILE_FEED", "Instagram profile feed"], ["MARKETPLACE_MOBILE", "Marketplace"],
  ["DESKTOP_FEED_STANDARD", "Facebook Feed (desktop)"], ["RIGHT_COLUMN_STANDARD", "Right column"], ["MESSENGER_MOBILE_INBOX_MEDIA", "Messenger inbox"],
];

/** the parts of an ad that make its content (a change here needs "Naya content lagayein") */
export const contentKey = (a, destination) => JSON.stringify({ ...creativeOut(a || {}, destination), name: undefined });
