// Meta targeting helpers shared by the Ads Manager editor.
export const DEFAULT_TARGETING = { geo_locations: { countries: ["PK"], location_types: ["home", "recent"] }, age_min: 18, age_max: 65, targeting_automation: { advantage_audience: 1 } };

/** what goes to Meta: our helper keys (names of languages) and empty values removed */
export function targetingForMeta(t) {
  const out = JSON.parse(JSON.stringify(t || {}));
  delete out._locale_names;
  for (const k of Object.keys(out)) if (out[k] === undefined || out[k] === null) delete out[k];
  // Meta refuses empty location lists: drop them, and an exclusion with nothing in it
  for (const g of ["geo_locations", "excluded_geo_locations"]) {
    if (!out[g]) continue;
    for (const k of Object.keys(out[g])) if (Array.isArray(out[g][k]) && !out[g][k].length && k !== "location_types") delete out[g][k];
    if (g === "excluded_geo_locations" && !Object.keys(out[g]).some((k) => Array.isArray(out[g][k]) && out[g][k].length && k !== "location_types")) delete out[g];
  }
  return out;
}
