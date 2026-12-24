// What the portal asks each time a store opens, in one request (worker start.js, POST /get-store-start) instead of three.
// A part the answer does not hold is asked the old way, alone: the page never waits for, or loses, more than that one part.

/** @param on { access(d), couriers(d), notes(list) } are called as soon as their part is known
 *  @param old { access(), couriers(), notes() } the three old requests, with their old answers
 *  @param report (part) => void, told each time the old way was needed */
export async function storeStart({ storeId, wantNotes, ask, old, on, report = () => {} }) {
  const d = (await Promise.resolve(ask({ store_id: storeId, notes: wantNotes })).catch(() => null)) || {};
  const jobs = [];
  const backup = (part, give) => { report(part, d.error); jobs.push(Promise.resolve(old[part]()).then(give).catch(() => {})); };

  if (typeof d.access?.ads === "boolean") on.access(d.access);
  else backup("access", (x) => { if (typeof x?.ads === "boolean") on.access(x); });

  // false = this user may not see the couriers (staff): nothing to ask again
  if (d.couriers) on.couriers(d.couriers);
  else if (d.couriers !== false) backup("couriers", (x) => { if (x?.couriers) on.couriers({ dex: !!x.couriers.dex?.connected, nex: x.couriers.nex?.kyc === "approved" }); });

  if (wantNotes) {
    if (Array.isArray(d.notes)) on.notes(d.notes);
    else backup("notes", (x) => { if (Array.isArray(x?.notes)) on.notes(x.notes); });
  }
  await Promise.all(jobs);
}

/** the order counts of many stores in one database call; { [store id]: counts }. A store it does not answer for is asked alone. */
export async function storesStats(rpc, ids, report = () => {}) {
  const map = {};
  if (!ids.length) return map;
  let failed = null;
  try {
    const { data, error } = await rpc("get_stores_stats", { p_store_ids: ids });
    if (error) failed = error.message || "error";
    for (const r of data || []) map[r.store_id] = r;
  } catch (err) { failed = err?.message || "error"; }
  const missing = ids.filter((id) => !map[id]);
  if (missing.length) report("stats", failed);
  await Promise.all(missing.map(async (id) => {
    try { const { data } = await rpc("get_store_stats", { p_store_id: id }); map[id] = data?.[0] || {}; } catch { map[id] = {}; }
  }));
  return map;
}
