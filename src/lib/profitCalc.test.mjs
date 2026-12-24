import { test } from "node:test";
import assert from "node:assert/strict";
import { shift, periodOf, periodsOf, prepare, summarize, metrics, simulator, findings, dayLines, parcelStatement, campaigns, cities, ruleAmount, orderNo } from "./profitCalc.js";

const near = (a, b, m) => assert.ok(Math.abs(a - b) < 1e-6, `${m || ""} ${a} != ${b}`);
// toothpaste: 80 + 10 packing, loses the packing when it comes back
let n = 0;
const order = (stage, d, extra = {}) => ({ id: String(++n), no: `#${n}`, d, stage, booked: ["pending", "cancelled", "approved"].includes(stage) ? null : d, closed: ["delivered", "returned", "lost"].includes(stage) ? "2026-12-10" : null, city: "Lahore", cod: 1000, ship: 180, tax: 40, lines: [["TP", 1, 1000, 90, 10, 10]], att: 1, fail: null, reason: null, ...extra });
const base = (orders, more = {}) => ({ today: "2026-12-19", from: "2026-12-01", orders, variants: { TP: { product: "1", variant: "1 tube", cost: 90 }, CL: { product: "2", variant: "", cost: null } }, names: { 1: "Toothpaste", 2: "Clock" }, settings: { meta_tax_pct: 0, delivered_fee: 0 }, expenses: [], ads: { connected: true, total: 0, rows: [], list: {}, foreign: {} }, ...more });

test("periods: week Mon-Sun, month, courier statement Mon-Wed and Thu-Sun", () => {
  assert.deepEqual(periodOf("week", "2026-12-19"), { from: "2026-12-14", to: "2026-12-20" });
  assert.deepEqual(periodOf("month", "2026-02-10"), { from: "2026-02-01", to: "2026-02-28" });
  assert.deepEqual(periodOf("statement", "2026-12-16"), { from: "2026-12-14", to: "2026-12-16" });
  assert.deepEqual(periodOf("statement", "2026-12-20"), { from: "2026-12-17", to: "2026-12-20" });
  assert.deepEqual(periodsOf("statement", "2026-12-10", "2026-12-19").map((p) => p.from), ["2026-12-17", "2026-12-14", "2026-12-10"]);
  assert.equal(periodsOf("month", "2026-10-05", "2026-12-19").length, 3);
});

const mixed = () => [order("delivered", "2026-12-02"), order("delivered", "2026-12-03"), order("returned", "2026-12-03"), order("lost", "2026-12-04"), order("transit", "2026-12-05"), order("returning", "2026-12-05"), order("approved", "2026-12-06"), order("pending", "2026-12-06"), order("cancelled", "2026-12-06"), order("courier_cancelled", "2026-12-06")];
const ads = { connected: true, total: 700, rows: [["a", "2026-12-02", 500], ["b", "2026-12-03", 100], ["a", "2026-11-30", 100]], list: { a: { name: "A", product: "1" }, b: { name: "B", product: null } }, foreign: {} };

test("an order period: funnel, money and scenarios", () => {
  const p = prepare(base(mixed(), { ads, expenses: [{ category: "salary", amount: 50, expense_date: "2026-12-05" }] }));
  p.ratioFor = () => 0.5;
  const s = summarize(p, { from: "2026-12-01", to: "2026-12-31" }), t = s.total;
  assert.deepEqual([t.orders, t.confirmed, t.dispatched, t.delivered, t.returned, t.pending, t.cancelled, t.approved], [10, 8, 6, 2, 1, 1, 1, 1]);
  const del = 1000 - 90 - 220, ret = -190, lost = -90;
  near(t.margin.now, 2 * del + ret + lost);
  near(t.profit.now, 2 * del + ret + lost - 600 - 50);
  near(t.profit.expected, 2 * del + ret + lost + ret + (0.5 * del + 0.5 * ret) - 650, "the confirmed order of 13 days ago that was never booked is not coming");
  near(t.profit.best, 2 * del + ret + lost + ret + del - 650);
  near(t.profit.approved, 7 * del - 650);
  near(s.orders.reduce((a, o) => a + o.profit, 0), t.profit.now + 50, "the orders add up to the period");
  near(s.unlinked, 100);
  const m = metrics(t);
  near(m.cpa_order, 60); near(m.cpa_confirmed, 75); near(m.cpa_delivered, 300); near(m.confirm, 0.8); near(m.delivery, 2 / 6); near(m.settled, 2 / 3); near(m.return_each, 190);
});

test("a statement period holds the parcels that were delivered or came back in it", () => {
  const p = prepare(base([order("delivered", "2026-12-01", { closed: "2026-12-08" }), order("returned", "2026-12-01", { closed: "2026-12-09" }), order("delivered", "2026-12-08", { closed: "2026-12-11" }), order("transit", "2026-12-08")], { ads }));
  const s = summarize(p, { from: "2026-12-07", to: "2026-12-09", basis: "statement" });
  assert.deepEqual([s.total.orders, s.total.delivered, s.total.returned, s.total.ads], [2, 1, 1, 0]);
  assert.equal(metrics(s.total, "statement").cpa_order, null);
});

test("all periods together give the same profit as the whole time", () => {
  const p = prepare(base(mixed(), { ads }));
  for (const kind of ["week", "month"]) {
    const sum = periodsOf(kind, "2026-11-28", "2026-12-19").reduce((a, x) => a + summarize(p, x).total.profit.now, 0);
    near(sum, summarize(p, { from: "2026-11-01", to: "2026-12-31" }).total.profit.now, kind);
  }
});

test("two products share the parcel's COD and charges; typed ad spend counts only without Meta; fee and ad tax", () => {
  const o = order("delivered", "2026-12-02", { cod: 2000, lines: [["TP", 1, 500, 90, 10, 10], ["CL", 1, 1500, null, 0, 0]] });
  const exp = [{ category: "ad_spend", amount: 200, expense_date: "2026-12-02" }];
  const s = summarize(prepare(base([o], { expenses: exp, settings: { meta_tax_pct: 5, delivered_fee: 80 }, ads: { connected: false, total: 0, rows: [], list: {}, foreign: {} } })), { from: "2026-12-01", to: "2026-12-31" });
  near(s.products.find((x) => x.id === "1").now.sale, 500);
  near(s.total.profit.now, 2000 - 90 - 220 - 80 - 210);
  assert.equal(s.total.missing_cost, 1);
  assert.equal(summarize(prepare(base([o], { expenses: exp, ads })), { from: "2026-12-01", to: "2026-12-31" }).total.ads, 600);
});

test("simulator starts at the expected profit and moves the right way", () => {
  const p = prepare(base([...mixed(), order("returned", "2026-12-02")], { ads }));
  const s = summarize(p, { from: "2026-12-01", to: "2026-12-31" }), sim = simulator(s, p);
  near(sim.run({}), s.total.profit.expected);
  assert.ok(sim.run({ delivery: sim.base.delivery + 0.1 }) > sim.run({}));
  assert.ok(sim.run({ cpa: sim.base.cpa + 10 }) < sim.run({}));
  near(sim.run({ cpa: sim.base.cpa - 1 }) - sim.run({}), s.total.orders);
});

test("findings: what is wrong and where money is", () => {
  const p = prepare(base([order("approved", "2026-12-10"), order("transit", "2026-12-01"), order("delivered", "2026-12-01", { cod: 100 }), order("delivered", "2026-12-01", { lines: [["CL", 1, 1000, null, 0, 0]] })]));
  const ids = findings(p, summarize(p, { from: "2026-12-01", to: "2026-12-31" })).map((f) => f.id);
  for (const id of ["not_booked", "stuck", "below_cost", "missing_cost"]) assert.ok(ids.includes(id), id);
});

test("parcel statement: a day's ads over all orders of that day, and the parcels add up to the period's profit", () => {
  const list = [...mixed(), order("cancelled", "2026-12-02", { f: [100, 12, 18, 20, 20] }), order("delivered", "2026-12-02", { ship: 130, f: [100, 12, 18, 20, 20] })];
  const spend = { ...ads, rows: [["a", "2026-12-02", 600], ["b", "2026-12-03", 100], ["a", "2026-12-09", 70]] };
  const p = prepare(base(list, { ads: spend, settings: { meta_tax_pct: 10, delivered_fee: 0 }, expenses: [{ category: "salary", amount: 50, expense_date: "2026-12-05" }] }));
  const s = summarize(p, { from: "2026-12-01", to: "2026-12-31" }), t = parcelStatement(p, s);
  const on = (d) => t.rows.filter((r) => r.d === d);
  assert.deepEqual(on("2026-12-02").map((r) => Math.round(r.ads)), [220, 220, 220], "cancelled orders carry their share too");
  near(on("2026-12-03")[0].ads, 55);
  near(on("2026-12-04")[0].ads, 0);
  const cancelled = on("2026-12-02").find((r) => r.group === "cancelled");
  near(cancelled.profit, -220); near(cancelled.shipping, 0);
  const del = on("2026-12-02").find((r) => r.fuel);
  assert.deepEqual([del.shipping, del.fuel, del.vat], [100, 12, 18]);
  near(del.profit, 1000 - 90 - 130 - 40 - 220);
  near(t.idle, 77, "a day with ads and no order");
  near(t.net, s.total.profit.now);
  near(t.days.reduce((a, d) => a + d.spend, 0), s.total.ads + s.total.ads_tax);
  assert.deepEqual(Object.fromEntries(Object.entries(t.groups).map(([k, g]) => [k, g.n])), { delivered: 3, returned: 1, lost: 1, cancelled: 3, open: 4 });
  near(Object.values(t.groups).reduce((a, g) => a + g.profit, 0), t.total.profit);
});

test("parcel statement of a courier statement: the ads of the day the order came in", () => {
  const p = prepare(base([order("delivered", "2026-12-02", { closed: "2026-12-08" }), order("pending", "2026-12-02")], { ads }));
  const t = parcelStatement(p, summarize(p, { from: "2026-12-07", to: "2026-12-09", basis: "statement" }));
  assert.equal(t.rows.length, 1); near(t.rows[0].ads, 250); near(t.idle, 0);
});

test("the courier's charges one by one add up to what the parcel pays", () => {
  const p = prepare(base([order("delivered", "2026-12-02", { ship: 130, tax: 40, f: [100, 12, 18, 25, 15] }), order("returned", "2026-12-02", { ship: 130, f: [100, 12, 18, 0, 0] }), order("delivered", "2026-12-03")]));
  const n = summarize(p, { from: "2026-12-01", to: "2026-12-31" }).total.now;
  near(n.c_ship + n.c_fuel + n.c_vat, n.courier + n.return_courier);
  near(n.t_inc + n.t_sales, n.tax);
  assert.deepEqual([n.c_fuel, n.c_vat, n.t_inc, n.t_sales], [24, 36, 65, 15], "no f: everything is shipping fee and income tax");
});

test("services: the Neezi Ads fee only on delivery, CS on every booked parcel, also one still on the way", () => {
  const sv = { sv: [100, 35, 35] }, d = "2026-12-02";
  const list = [order("delivered", d, sv), order("returned", d, sv), order("transit", d, sv), order("approved", d, { sv: [100, 35, 0] }), order("pending", d, { sv: [100, 35, 0] }), order("courier_cancelled", d, sv)];
  const range = { from: "2026-12-01", to: "2026-12-31" };
  const p = prepare(base(list)), plain = prepare(base(list.map((o) => ({ ...o, sv: undefined }))));
  p.ratioFor = plain.ratioFor = () => 0.5;
  const s = summarize(p, range), a = s.total, b = summarize(plain, range).total;
  assert.deepEqual([a.now.svc_ads, a.now.svc_cs], [100, 140]);
  near(b.profit.now - a.profit.now, 240);
  near(b.profit.expected - a.profit.expected, 100 + 50 + 4 * 35);
  near(b.profit.best - a.profit.best, 200 + 4 * 35);
  near(b.profit.approved - a.profit.approved, 400 + 5 * 35);
  near(s.orders.reduce((x, o) => x + o.profit, 0), a.profit.now, "the orders add up");
  near(s.products.reduce((x, o) => x + o.profit.now, 0), a.profit.now, "the products add up");
  const t = parcelStatement(p, s);
  near(t.net, a.profit.now);
  near(t.rows.find((o) => o.stage === "transit").profit, -35);
  const sim = simulator(s, p);
  near(sim.run({}), a.profit.expected);
});

test("profit only on paid parcels, the rest is invested, ads by campaign, none on an organic order", () => {
  const d = "2026-12-02", sv = [100, 35, 35], o = (stage, src, more) => order(stage, d, { src, sv, ...more });
  const list = [o("delivered", "Camp A", { paid: true }), o("delivered", "Camp+A", { paid: false }), o("returned", "Camp A", { paid: true }), o("transit", "Camp B", { booked: "2026-12-18" }), o("pending", "Camp B", { sv: [100, 35, 0] }), o("cancelled", "Camp A", { sv: [0, 0, 0] }), o("delivered", null, { paid: true })];
  const spend = { connected: true, total: 1000, rows: [["a", d, 400], ["b", d, 200], ["c", d, 70], ["a", "2026-12-09", 30]], list: { a: { campaign: "Camp A", product: "1" }, b: { campaign: "Camp B", product: "1" }, c: { campaign: "Camp C", product: null } }, foreign: {} };
  const p = prepare(base(list, { ads: spend, facts: true })), s = summarize(p, { from: "2026-12-01", to: "2026-12-31" }), t = s.total;
  const rest = 70 / 6; // campaign C has no order of its own: over the day's six ad orders
  assert.deepEqual(p.orders.map((x) => x.group), ["delivered", "delivered", "returned", "open", "cancelled", "cancelled", "delivered"], "the order not confirmed for 17 days is over");
  for (const [i, n] of [100 + rest, 100 + rest, 100 + rest, 100 + rest, 100 + rest, 100 + rest, 0].entries()) near(p.orders[i].ads_share, n, `order ${i}`);
  const del = 1000 - 90 - 220 - 135, ret = -190 - 35;
  near(t.firm, 2 * del + ret - 2 * (100 + rest), "of it paid");
  near(t.profit.real, 3 * del + ret - 5 * (100 + rest) - 30, "with the ads of the cancelled and the old unconfirmed order and of the day without orders");
  near(t.inv.ads, 100 + rest); near(t.inv.goods, 90); near(t.inv.cs, 35);
  near(t.gone, 2 * (100 + rest)); near(t.idle, 30);
  near(t.due, 1000 - 220); near(t.due_fees, 135);
  assert.deepEqual([t.real_n, t.real_delivered, t.due_n], [4, 3, 1]);
  near(t.ads_real + t.inv.ads, t.ads + t.ads_tax, "all the ads are somewhere");
  near(s.products.reduce((a, x) => a + x.profit.real, 0), t.profit.real + 30);
  near(s.orders.filter((x) => x.settled || x.group === "cancelled").reduce((a, x) => a + x.profit, 0), t.profit.real + 30);
  const st = parcelStatement(p, s);
  near(st.rows[6].ads, 0); near(st.days.find((x) => x.day === d).profit, t.profit.real + 30);
  assert.deepEqual([st.days.find((x) => x.day === d).orders, st.days.find((x) => x.day === d).from], [7, 6]);
  const old = summarize(prepare(base(list, { ads: spend })), { from: "2026-12-01", to: "2026-12-31" }).total;
  near(old.profit.real, old.profit.now, "other stores as before");
});

test("expected goes by the store's orders of 30 days up to 7 days ago; a store without a record: 20% cancelled, 65% delivered", () => {
  const many = (k, stage, d) => Array.from({ length: k }, () => order(stage, d));
  // today 19 Dec: the record is 12 Nov to 11 Dec
  const old = [...many(30, "delivered", "2026-11-12"), ...many(8, "returned", "2026-12-11"), ...many(2, "returning", "2026-12-11"), ...many(8, "cancelled", "2026-11-20"), ...many(2, "pending", "2026-12-01")];
  const outside = [...many(50, "returned", "2026-11-11"), ...many(50, "cancelled", "2026-12-12")];
  const p = prepare(base([...old, ...outside]));
  assert.deepEqual([p.exp.own, p.exp.from, p.exp.to, p.exp.go, p.exp.delivery], [true, "2026-11-12", "2026-12-11", 0.8, 0.75]);
  const young = prepare(base([...many(30, "delivered", "2026-12-05"), ...many(12, "pending", "2026-12-18"), ...many(3, "pending", "2026-12-05")]));
  assert.deepEqual([young.exp.own, young.exp.go, young.exp.delivery], [false, 0.8, 0.65]);
  const t = summarize(young, { from: "2026-12-18", to: "2026-12-18" }).total, del = 1000 - 90 - 220, ret = -190;
  near(t.profit.expected, 12 * 0.8 * (0.65 * del + 0.35 * ret));
  near(t.profit.best, 12 * del);
  near(summarize(young, { from: "2026-12-05", to: "2026-12-05" }).total.profit.expected, 30 * del, "an old pending order is not coming");
});

test("the example agreed with the user: 12 orders, 4,000 ads, 8 sent, 5 delivered make 560", () => {
  const d = "2026-12-05", mk = (stage, src, cod, cost, more = {}) => order(stage, d, { src, cod, ship: 200, tax: cod * 0.04, sv: stage === "cancelled" ? [80, 30, 0] : [80, 30, 30], lines: [[src === "B" ? "CL" : "TP", 1, cod, cost + 20, 20, 20]], paid: true, ...more });
  const A = (st, src = "A") => mk(st, src, 1500, 200), B = (st) => mk(st, "B", 2000, 300);
  const rows = [A("delivered"), A("delivered"), A("returned"), A("returned"), A("cancelled"), B("delivered"), B("delivered"), B("returned"), B("cancelled"), B("cancelled"), A("delivered", null), A("cancelled", null)];
  const spend = { connected: true, total: 4000, rows: [["a", d, 1500], ["b", d, 2500]], list: { a: { campaign: "A", product: "1" }, b: { campaign: "B", product: "2" } }, foreign: {} };
  const run = (list) => summarize(prepare(base(list, { ads: spend, facts: true })), { from: d, to: d });
  const s = run(rows);
  near(s.total.profit.real, 560); near(s.total.profit.expected, 560); near(s.total.invested, 0);
  near(s.products.find((x) => x.id === "1").profit.real, 730); near(s.products.find((x) => x.id === "2").profit.real, -170);
  const sent = run(rows.map((o) => (o.stage === "cancelled" ? o : { ...o, stage: "transit", booked: "2026-12-18", closed: null, paid: false }))).total;
  near(sent.profit.real, -1300); near(sent.invested, 5000);
  // the same day looked at 3 days later: the cancelled orders' 1,300 are not cut yet, the expected profit already has them
  const young = summarize(prepare({ ...base(rows.map((o) => (o.stage === "cancelled" ? o : { ...o, stage: "transit", closed: null, paid: false })), { ads: spend, facts: true }), today: "2026-12-08" }), { from: d, to: d }).total;
  near(young.profit.real, 0); near(young.hold, 1300); near(young.gone, 0); near(young.invested, 5000); near(young.profit.expected, sent.profit.expected);
  const st = (today) => { const p = prepare({ ...base(rows.map((o) => (o.stage === "delivered" ? { ...o, paid: false } : o)), { ads: spend, facts: true }), today }); return parcelStatement(p, summarize(p, { from: d, to: d })); };
  { const o = st("2026-12-11").rows.find((x) => x.stage === "delivered"); assert.deepEqual([o.counted, o.firm], [true, false], "delivered, not paid: counts, not firm"); }
  const back = parcelStatement(...((p) => [p, summarize(p, { from: d, to: d })])(prepare(base(rows.map((o) => (o.stage === "returned" ? { ...o, stage: "returning", closed: null } : o)), { ads: spend, facts: true })))).rows.find((o) => o.stage === "returning");
  near(back.profit, -(200 + 20 + 30 + 300)); assert.deepEqual([back.counted, back.firm], [true, false], "coming back is a loss at once"); assert.equal(back.if_delivered, undefined, "a parcel on its way back is not going to be delivered");
  near(st("2026-12-11").days[0].profit, 1860); near(st("2026-12-12").days[0].profit, 560);
  const stated = run(rows.map((o) => ({ ...o, paid: false, stated: true }))).total;
  near(stated.profit.real, 560, "in a statement that is not paid yet: counts"); near(stated.due, 8500 - 340 - 1600); assert.deepEqual([stated.due_n, stated.due_stated_n, stated.got], [8, 8, 0]); near(stated.due_stated, stated.due);
  near(s.total.got, 6560); assert.deepEqual([s.total.got_n, s.total.due], [8, 0]);
  const dex = run(rows.map((o) => ({ ...o, courier: "DEX" }))).total;
  near(dex.unknown, 6560); assert.equal(dex.got, 0, "no payment record of another courier");
  const half = run(rows.map((o) => (o.stage === "returned" ? { ...o, stage: "returning", closed: null, paid: false } : o))).total;
  near(half.profit.real, 560); near(half.firm, 3710); near(half.invested, 0);
});

test("expenses with a rule: per delivered, per booked, % of ads, an amount for days, months or order numbers", () => {
  const dec = { from: "2026-12-01", to: "2026-12-31" }, all = { from_day: null, to_day: null, from_no: null, to_no: null, monthly: false };
  const o = (stage, d, no) => order(stage, d, { no: `#${no}`, src: "Camp A" });
  const list = [o("delivered", "2026-12-02", 101), o("delivered", "2026-12-05", 102), o("returned", "2026-12-05", 103), { ...o("transit", "2026-12-05", 104), booked: "2026-12-18" }, o("pending", "2026-12-05", 105)];
  const spend = { connected: true, total: 500, rows: [["a", "2026-12-02", 100], ["a", "2026-12-05", 400]], list: { a: { campaign: "Camp A", product: "1" } }, foreign: {} };
  const run = (rules, x = dec) => { const p = prepare(base(list, { ads: spend, facts: true, rules })); return [p, summarize(p, x)]; };
  const [, plain] = run([]), diff = (rules, k = "real", x = dec) => summarize(prepare(base(list, { ads: spend, facts: true })), x).total.profit[k] - run(rules, x)[1].total.profit[k];
  near(diff([{ ...all, per: "delivered", unit: "rs", amount: 80 }]), 160);
  near(diff([{ ...all, per: "delivered", unit: "pct", amount: 5 }]), 100, "5% of the COD");
  near(diff([{ ...all, per: "delivered", unit: "rs", amount: 80, from_day: "2026-12-05" }]), 80);
  near(diff([{ ...all, per: "delivered", unit: "rs", amount: 80, from_no: 101, to_no: 101 }]), 80);
  { const [, s] = run([{ ...all, per: "booked", unit: "rs", amount: 10 }]); near(plain.total.profit.real - s.total.profit.real, 30, "two delivered and one returned"); near(s.total.invested - plain.total.invested, 10, "the one on the way is invested"); near(s.rules[0].cost, 40); near(s.orders.reduce((a, x) => a + x.m.fee_b, 0), 40); }
  near(diff([{ ...all, per: "ads", unit: "pct", amount: 10, from_day: "2026-12-03" }]), 30, "10% of the 300 on two closed orders of 5 Dec and one that was never confirmed");
  near(diff([{ ...all, per: "ads", unit: "pct", amount: 10 }], "now"), 50);
  near(diff([{ ...all, per: "total", unit: "rs", amount: 3100, from_day: "2026-12-01", to_day: "2026-12-31" }]), 3100);
  near(diff([{ ...all, per: "total", unit: "rs", amount: 3100, from_day: "2026-12-01", to_day: "2026-12-31" }], "real", { from: "2026-12-01", to: "2026-12-07" }), 700, "a week carries its days");
  near(diff([{ ...all, per: "total", unit: "rs", amount: 900, from_no: 101, to_no: 103 }], "real", { from: "2026-12-05", to: "2026-12-05" }), 600);
  const p = run([])[0], rent = { ...all, per: "total", unit: "rs", amount: 3100, from_day: "2026-11-15", monthly: true };
  near(ruleAmount(p, rent, [], "2026-10-01", "2026-12-31"), 6200); near(ruleAmount(p, rent, [], "2026-11-28", "2026-12-02"), 3 * 3100 / 30 + 200);
  near(ruleAmount(p, { ...rent, to_day: "2026-11-30" }, [], "2026-10-01", "2026-12-31"), 3100);
  assert.deepEqual([orderNo("#1278"), orderNo("DR-2-55"), orderNo("x"), orderNo(null)], [1278, 55, null, null]);
  const c = campaigns(p, plain);
  assert.deepEqual([c.length, c[0].orders, c[0].confirmed, c[0].dispatched, c[0].delivered, c[0].back], [1, 5, 4, 4, 2, 1]);
  near(c[0].spend, 500); near(c[0].profit, plain.total.profit.real);
  assert.deepEqual(cities(plain).map((x) => [x.sent, x.delivered, x.returned, x.rate]), [[4, 2, 1, 0.5]]);
});

test("a parcel on the way for more than 7 days counts as a return until it is delivered; one the courier never took does not", () => {
  // today 19 Dec: booked 11 Dec is late, 12 Dec is not
  const o = (stage, booked, more) => order(stage, booked, { src: "A", sv: [100, 35, 35], status: "Shipping", ...more });
  const list = [o("transit", "2026-12-11"), o("transit", "2026-12-12"), o("transit", "2026-12-01", { status: "Ready to ship" }), o("returned", "2026-12-11", { paid: true })];
  const of = (rows) => { const p = prepare(base(rows, { facts: true })); return [p, summarize(p, { from: "2026-12-01", to: "2026-12-31" })]; };
  const [p, s] = of(list), t = s.total, ret = -190 - 35, del = 1000 - 90 - 220 - 135;
  assert.deepEqual(p.orders.map((x) => x.late), [true, false, false, false]);
  near(t.profit.real, 2 * ret - 35, "of the one never taken only its CS fee"); near(t.inv.goods, 90); near(t.inv.cs, 35);
  assert.deepEqual([t.late, t.back, t.transit, t.dispatched, t.due_n], [1, 1, 3, 3, 0], "the one never taken is not dispatched");
  assert.deepEqual([metrics(t).returned_n, metrics(t).way_n, t.unsent], [2, 1, 1]);
  near(metrics(t).return_each, 190);
  const one = of([list[0]])[1].total;
  near(one.profit.expected, 0.18 * del + 0.82 * ret); near(one.profit.best, del);
  const r = parcelStatement(p, s).rows.find((x) => x.late);
  near(r.profit, ret); near(r.if_delivered, del); assert.deepEqual([r.counted, r.firm, r.invested], [true, false, 0]);
  near(of([{ ...list[0], stage: "delivered", closed: "2026-12-19" }])[1].total.profit.real, del, "delivered after all");
  assert.deepEqual(cities(s).map((c) => [c.sent, c.returned]), [[3, 1]]);
});

test("an order of 7 days ago that never went out is a loss, not invested; sent after all it is open again", () => {
  const spend = (d) => ({ connected: true, total: 300, rows: [["a", d, 300]], list: { a: { campaign: "A", product: "1" } }, foreign: {} });
  const run = (o, d) => summarize(prepare(base([order(o.stage, d, { src: "A", sv: [100, 35, o.booked ? 35 : 0], status: "", ...o })], { ads: spend(d), facts: true })), { from: "2026-12-01", to: "2026-12-31" }).total;
  for (const stage of ["pending", "approved"]) {
    const old = run({ stage }, "2026-12-12"), young = run({ stage }, "2026-12-13"); // today 19 Dec
    near(old.profit.real, -300, stage); near(old.invested, 0); near(old.gone, 300); near(old.profit.expected, -300);
    near(young.profit.real, 0, stage); near(young.invested, 300); assert.ok(young.profit.expected > -300);
  }
  const ready = run({ stage: "transit", status: "Ready to ship", booked: "2026-12-10" }, "2026-12-09");
  near(ready.profit.real, -335, "ads and the CS fee, the goods are still here"); near(ready.invested, 0);
  near(run({ stage: "transit", status: "Shipping", booked: "2026-12-15" }, "2026-12-05").invested, 300 + 90 + 35, "an old order sent four days ago is still open");
});

test("months, weeks and statements are the same orders: every total is the sum of the order statement's lines", () => {
  // 60 orders of every kind over 7 weeks, so they cross weeks, months and statements
  const kinds = ["delivered", "returned", "returning", "transit", "transit", "pending", "approved", "cancelled", "lost", "courier_cancelled", "delivered", "transit"], today = "2026-12-19";
  const list = Array.from({ length: 60 }, (_, i) => {
    const stage = kinds[i % kinds.length], d = shift("2026-11-02", i % 48), sent = !["pending", "approved", "cancelled"].includes(stage), done = ["delivered", "returned", "lost"].includes(stage);
    return order(stage, d, { booked: sent ? shift(d, 1) : null, closed: done && i !== 10 ? [shift(d, 6), today].sort()[0] : null, status: i % 24 === 4 ? "Ready to ship" : "Shipping", src: i % 5 ? "A" : null, cod: 1000 + i, ship: 180, f: [130, 20, 30, 25, 15], sv: [100, 35, sent ? 35 : 0], paid: i % 2 === 0, courier: "NeX", stated: i % 2 === 0, lines: [[i % 3 ? "TP" : "CL", 1, 1000 + i, 90, 10, 10]] });
  });
  const days = Array.from({ length: 50 }, (_, i) => ["a", shift("2026-10-31", i), 100 + i]); // also days without any order
  const p = prepare(base(list, { facts: true, from: "2026-10-31", today, rules: [{ per: "ads", unit: "pct", amount: 6 }, { per: "delivered", unit: "rs", amount: 80 }, { per: "booked", unit: "rs", amount: 5 }], ads: { connected: true, total: 1, rows: days, list: { a: { campaign: "A", product: "1" } }, foreign: {} } }));
  const flat = (t) => ({ ...Object.fromEntries(Object.entries(t).filter(([, n]) => typeof n === "number")), ...Object.fromEntries(Object.entries(t.real).map(([k, n]) => [`real.${k}`, n])), ...Object.fromEntries(Object.entries(t.inv).map(([k, n]) => [`inv.${k}`, n])), ...Object.fromEntries(Object.entries(t.profit).map(([k, n]) => [`profit.${k}`, n])) });
  const add = (xs) => xs.reduce((a, x) => { for (const [k, n] of Object.entries(x)) a[k] = (a[k] || 0) + n; return a; }, {});
  const totals = {};
  for (const kind of ["month", "week", "statement"]) {
    const basis = kind === "statement" ? "statement" : "order", ps = periodsOf(kind, p.from, today), seen = [];
    const rows = ps.map((x) => {
      const s = summarize(p, { ...x, basis }), t = s.total, name = `${kind} ${x.from}`, on = s.orders.filter((o) => o.counted), m = metrics(t);
      seen.push(...s.orders.map((o) => o.id));
      near(t.profit.real, on.reduce((a, o) => a + o.profit, 0) - t.idle, `${name}: real profit`);
      near(t.ads_real, on.reduce((a, o) => a + o.ads, 0) + t.idle, `${name}: ads`);
      for (const f of ["sale", "cost", "packing", "c_ship", "c_del", "c_ret", "c_fuel", "c_vat", "t_inc", "t_sales", "svc_ads", "svc_cs", "fee", "fee_b"]) near(t.real[f], on.reduce((a, o) => a + o.m[f], 0), `${name}: ${f}`);
      near(t.real.c_ship, t.real.c_del + t.real.c_ret);
      near(t.invested, s.orders.reduce((a, o) => a + o.invested, 0), `${name}: invested`);
      near(s.products.reduce((a, r) => a + r.profit.real, 0) - t.idle, kind === "statement" ? t.profit.real : s.products.reduce((a, r) => a + r.profit.real, 0) - t.idle, `${name}: products`);
      assert.equal(t.delivered + m.returned_n + m.way_n + t.lost, t.dispatched, `${name}: every parcel is in one column`);
      const lines = dayLines(parcelStatement(p, s).rows), of = (f) => lines.reduce((a, x) => a + f(x), 0);
      near(of((x) => x.profit.real), t.profit.real + t.idle, `${name}: day by day`); near(of((x) => x.ads_real), t.ads_real - t.idle); near(of((x) => x.invested), t.invested);
      for (const f of ["orders", "confirmed", "dispatched", "delivered", "back", "late", "transit"]) assert.equal(of((x) => x[f]), t[f], `${name}: day by day ${f}`);
      for (const f of ["sale", "cost", "packing", "c_del", "c_ret", "c_fuel", "c_vat", "t_inc", "t_sales", "svc_ads", "svc_cs", "fee", "fee_b"]) near(of((x) => x.real[f]), t.real[f], `${name}: day by day ${f}`);
      assert.equal(t.pending - t.old_pending + t.approved - t.old_approved + m.way_n, s.orders.filter((o) => o.group === "open").length, `${name}: still open`);
      const c = campaigns(p, s); near(c.reduce((a, r) => a + r.profit, 0), t.profit.real + t.idle, `${name}: campaigns`); assert.equal(c.reduce((a, r) => a + r.back, 0), m.returned_n); assert.equal(c.reduce((a, r) => a + r.way, 0), m.way_n);
      if (kind === "statement") near(parcelStatement(p, s).net, s.orders.reduce((a, o) => a + o.profit, 0) - t.idle);
      return flat(t);
    });
    assert.deepEqual([...seen].sort(), list.map((o) => o.id).sort(), `${kind}: every order once`);
    const all = flat(summarize(p, { from: ps.at(-1).from, to: ps[0].to, basis }).total), sum = add(rows);
    for (const k of Object.keys(all)) if (k !== "other") near(sum[k], all[k], `${kind}: total line ${k}`);
    totals[kind] = all;
  }
  for (const k of Object.keys(totals.month)) for (const kind of ["week", "statement"]) near(totals[kind][k], totals.month[k], `${kind} against month: ${k}`);
  const run = summarize(p, { ...periodOf("statement", today), basis: "statement" }).total;
  assert.deepEqual([run.returning, run.late > 0, run.invested > 0], [5, true, true], "all that is not closed is in the running statement");
  near(summarize(p, { ...periodsOf("statement", p.from, today)[3], basis: "statement" }).total.invested, 0);
});
