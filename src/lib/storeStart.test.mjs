import { test } from "node:test";
import assert from "node:assert/strict";
import { storeStart, storesStats } from "./storeStart.js";
import { isRepeatable } from "./fetchResilience.js";
import { kindOf } from "./instantRules.js";

const run = async (answer, wantNotes = true) => {
  const got = {}, asked = [], reported = [];
  await storeStart({
    storeId: "S", wantNotes, ask: async () => { if (answer instanceof Error) throw answer; return answer; },
    old: {
      access: async () => { asked.push("access"); return { ads: true, cs: true }; },
      couriers: async () => { asked.push("couriers"); return { couriers: { dex: { connected: true }, nex: { kyc: "pending" } } }; },
      notes: async () => { asked.push("notes"); return { notes: [{ message: "old" }] }; },
    },
    on: { access: (x) => { got.access = x; }, couriers: (x) => { got.couriers = x; }, notes: (x) => { got.notes = x; } },
    report: (p) => reported.push(p),
  });
  return { got, asked, reported };
};

test("a full answer needs no other request", async () => {
  const r = await run({ access: { ads: false, cs: false }, couriers: { dex: true, nex: true }, notes: [] });
  assert.deepEqual(r, { got: { access: { ads: false, cs: false }, couriers: { dex: true, nex: true }, notes: [] }, asked: [], reported: [] });
});
test("only the missing part is asked the old way, and reported", async () => {
  const r = await run({ access: { ads: false, cs: false }, couriers: null, notes: [] });
  assert.deepEqual(r.asked, ["couriers"]);
  assert.deepEqual(r.reported, ["couriers"]);
  assert.deepEqual(r.got.couriers, { dex: true, nex: false });
});
test("no answer at all: the three old requests, same result", async () => {
  for (const a of [new Error("down"), { error: "HTTP 500" }, null]) assert.deepEqual((await run(a)).asked, ["access", "couriers", "notes"]);
});
test("staff: no courier answer and no second question", async () => {
  const r = await run({ access: { ads: true, cs: false }, couriers: false, notes: [] });
  assert.deepEqual(r.asked, []);
  assert.ok(!("couriers" in r.got));
});
test("notes are left alone when they were closed", async () => {
  assert.deepEqual((await run({ access: { ads: true }, couriers: { dex: true, nex: true } }, false)).asked, []);
});

test("counts of all stores in one call; a missing store or an error is asked alone", async () => {
  const calls = [];
  const rpc = (mode) => async (name, a) => {
    calls.push(name);
    if (name === "get_store_stats") return { data: [{ lifetime_count: 7 }] };
    if (mode === "error") return { data: null, error: { message: "x" } };
    if (mode === "throw") throw new Error("x");
    return { data: a.p_store_ids.filter((i) => mode !== "missing" || i !== "b").map((i) => ({ store_id: i, lifetime_count: 1 })) };
  };
  const m = await storesStats(rpc("ok"), ["a", "b"]);
  assert.deepEqual([m.a.lifetime_count, m.b.lifetime_count, calls.length], [1, 1, 1]);
  assert.equal((await storesStats(rpc("missing"), ["a", "b"])).b.lifetime_count, 7);
  for (const mode of ["error", "throw"]) assert.deepEqual(Object.values(await storesStats(rpc(mode), ["a", "b"])).map((x) => x.lifetime_count), [7, 7]);
  assert.deepEqual(await storesStats(rpc("ok"), []), {});
});

test("both new calls are safe to repeat and do not make saved answers old", () => {
  assert.ok(isRepeatable("POST", "https://api.eneezam.com/get-store-start"));
  assert.ok(isRepeatable("POST", "https://api.eneezam.com/sb/rest/v1/rpc/get_stores_stats"));
  for (const path of ["/get-store-start", "/sb/rest/v1/rpc/get_stores_stats"]) assert.equal(kindOf({ method: "POST", path, page: "/pnl", sinceStart: 99999 }), "");
});
