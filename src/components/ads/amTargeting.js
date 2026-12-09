// Meta targeting helpers shared by the Ads Manager editor.
export const DEFAULT_TARGETING = { geo_locations: { countries: ["PK"], location_types: ["home", "recent"] }, age_min: 18, age_max: 65, targeting_automation: { advantage_audience: 1 } };

/** what goes to Meta: our helper keys (names of languages) and empty values removed */
export function targetingForMeta(t) {
  const out = JSON.parse(JSON.stringify(t || {}));
  delete out._locale_names;
  for (const k of Object.keys(out)) if (out[k] === undefined || out[k] === null) delete out[k];
  return out;
}
