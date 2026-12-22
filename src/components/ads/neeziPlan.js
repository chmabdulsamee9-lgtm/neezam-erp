// Neezi campaign setup (user 2026-12-12): the fixed Sales setup and how a budget and the merchant's videos / pictures
// become ad sets and ads. Pure, tested in neeziPlan.test.mjs.
//   budget: minimum = 60% of the product's lowest variant price, recommended = 120% (per day)
//   budget steps (user 2026-12-22): every whole minimum in the budget (1x, 2x, 3x...) is worth 1 ad set with 2 ads
//   fewer creatives than that: 1 ad set per 2 creatives, more only when an ad set would get over 2x the minimum; every ad set
//   always has 2 ads and a creative is used at most twice (4x + 6 creatives = 3 ad sets, 5x + 4 creatives = 3 ad sets)
//   ads take the creatives in turn (adset 1: v1 v2, adset 2: v3 v4); a creative used again gets a different text

export const NEEZI_MIN_PCT = 0.6;
export const NEEZI_REC_PCT = 1.2;

/** the product's lowest variant price, or null */
export function lowestPrice(product) {
  const prices = (product?.variants || []).map((v) => Number(v.price)).filter((x) => x > 0);
  if (prices.length) return Math.min(...prices);
  const p = Number(product?.price);
  return p > 0 ? p : null;
}

export function budgetTiers(price) {
  const p = Number(price) || 0;
  return { min: Math.round(p * NEEZI_MIN_PCT), recommended: Math.round(p * NEEZI_REC_PCT) };
}
/** the choices of the wizard: 1x (minimum) to 5x, with their ad sets and creatives */
export const budgetOptions = (price) => [1, 2, 3, 4, 5].map((x) => ({ x, budget: Math.round((Number(price) || 0) * NEEZI_MIN_PCT * x), adsets: x, creatives: x * 2 }));

/** how many whole minimums are in the budget (at least 1); the half rupee is the rounding of the choices */
export const budgetStep = (budget, price) => { const min = Number(price) * NEEZI_MIN_PCT; return min > 0 ? Math.max(1, Math.floor((Number(budget) + 0.5) / min)) : 1; };
export const recommendedCreatives = (budget, price) => budgetStep(budget, price) * 2;
export function adsetCount(budget, price, creatives) {
  const step = budgetStep(budget, price), n = Math.max(1, Number(creatives) || 1);
  return Math.min(step, n, Math.max(Math.ceil(n / 2), Math.ceil(step / 2)));
}

/**
 * { adsets: [{ budget, ads: [{ creative, text }] }], texts } — creative / text are indexes; texts = how many text sets
 * Neezi has to write. A slot reuses a creative already placed -> the next text for that creative.
 */
export function planCampaign({ budget, price, creatives }) {
  const n = Math.max(1, Number(creatives) || 1);
  const sets = adsetCount(budget, price, n);
  const per = Math.round(Number(budget) / sets);
  const used = {};
  let texts = 1;
  const adsets = [];
  let slot = 0;
  for (let s = 0; s < sets; s++) {
    const ads = [];
    for (let a = 0; a < 2; a++, slot++) {
      const creative = slot % n;
      const text = used[creative] || 0;
      used[creative] = text + 1;
      texts = Math.max(texts, text + 1);
      ads.push({ creative, text });
    }
    adsets.push({ budget: per, ads });
  }
  return { adsets, texts };
}

// the Sales setup (screenshots 2026-12-12): Pakistan, all genders, 18-65, Advantage+ audience off, manual placements,
// mobile only
export const NEEZI_TARGETING = {
  geo_locations: { countries: ["PK"], location_types: ["home", "recent"] },
  age_min: 18, age_max: 65,
  targeting_automation: { advantage_audience: 0 },
  publisher_platforms: ["facebook", "instagram", "audience_network"],
  facebook_positions: ["feed", "story", "facebook_reels"],
  instagram_positions: ["stream", "story", "reels"],
  audience_network_positions: ["rewarded_video"],
  device_platforms: ["mobile"],
};

// Advantage+ creative enhancements: these four on, the rest off
const ENH_ON = ["enhance_cta", "inline_comment", "reveal_details_over_time", "standard_enhancements"];
const ENH_OFF = ["ads_with_benefits", "advantage_plus_creative", "creative_stickers", "ig_video_native_subtitle", "product_browsing", "show_destination_blurbs", "text_optimizations", "video_auto_crop", "video_filtering", "video_uncrop"];
export function neeziEnhancements({ withStandard = true } = {}) {
  const spec = {};
  for (const k of ENH_ON) if (withStandard || k !== "standard_enhancements") spec[k] = { enroll_status: "OPT_IN" };
  for (const k of ENH_OFF) spec[k] = { enroll_status: "OPT_OUT" };
  return { creative_features_spec: spec };
}
