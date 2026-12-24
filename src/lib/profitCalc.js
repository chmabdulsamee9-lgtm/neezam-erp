// Profit / Loss: every number on the page (user 2026-12-19). Pure, tested in profitCalc.test.mjs. The worker's /profit/data gives
// each order with its money facts and the ad spend per day; here they become weeks, months, courier statements, products and orders.
//
// Two ways to look at a period:
//   by order      the orders that CAME IN on those days and what became of them (week, month, custom). Ads of the same days, so
//                 CPA, confirmation and delivery all speak about the same orders.
//   by statement  the parcels that were delivered or came back on those days: what the courier's statement of the period pays. With
//                 the payment facts (data.facts) every order is in exactly one statement (o.sday, user 2026-12-24): one that is not
//                 closed yet in the running one, so all statements together are the same numbers as all months or weeks.
// Three answers for an order period: now (settled parcels only), expected (open orders as the store's record says, see RECORD), best
// (all of them delivered). "approved" = every confirmed order counted as delivered, before any return.

// "real" is the profit the page shows first. User 2026-12-24, every store: every parcel whose outcome is known counts at once,
// delivered as profit, on its way back or returned as loss, also before the courier pays (firm = paid; the statement's own amounts
// replace the estimate then), less what cancelled orders cost after 7 days. What went into the other orders is "invested". Ads
// there: a campaign's spend of the day over the orders of that campaign that day, nothing on an organic order. data.facts =
// the worker sent each order's source and payment; without it "real" is the same as "now" (every closed parcel, all ads).
export const SCENARIOS = ["now", "expected", "best", "approved", "real"];
const DAY = 86400000;
const at = (d) => Date.parse(`${d}T00:00:00Z`);
export const shift = (d, n) => new Date(at(d) + n * DAY).toISOString().slice(0, 10);
export const daysBetween = (a, b) => Math.round((at(b) - at(a)) / DAY);
const weekday = (d) => (new Date(at(d)).getUTCDay() + 6) % 7; // 0 = Monday

/** the period of a kind that holds a day: week (Mon-Sun), month, statement (courier cycle: Mon-Wed, Thu-Sun) */
export function periodOf(kind, day) {
  if (kind === "month") { const from = `${day.slice(0, 7)}-01`; return { from, to: shift(`${shift(from, 32).slice(0, 7)}-01`, -1) }; }
  const w = weekday(day), mon = shift(day, -w);
  if (kind === "statement") return w <= 2 ? { from: mon, to: shift(mon, 2) } : { from: shift(mon, 3), to: shift(mon, 6) };
  return { from: mon, to: shift(mon, 6) };
}
/** every period from the first day to today, newest first */
export function periodsOf(kind, first, today) {
  const out = [];
  for (let p = periodOf(kind, today); p.to >= first && out.length < 400; p = periodOf(kind, shift(p.from, -1))) out.push(p);
  return out;
}

// c_del + c_ret = c_ship: shipping of delivered and of returned parcels
// c_ship + c_fuel + c_vat = courier + return_courier and t_inc + t_sales = tax: the courier's charges one by one, only to show them
const FIELDS = ["sale", "cost", "packing", "courier", "tax", "return_loss", "return_courier", "lost_loss", "fee", "fee_b", "svc_ads", "svc_cs", "c_ship", "c_del", "c_ret", "c_fuel", "c_vat", "t_inc", "t_sales"];
const money = () => Object.fromEntries(FIELDS.map((f) => [f, 0]));
const addTo = (t, o, w = 1) => { for (const f of FIELDS) t[f] += o[f] * w; };
/** money in, less everything that depends on the parcel (before ads and other expenses) */
export const margin = (m) => m.sale - m.cost - m.packing - m.courier - m.tax - m.return_loss - m.return_courier - m.lost_loss - m.fee - m.fee_b - m.svc_ads - m.svc_cs;

// Expenses with a rule (user 2026-12-24, profit_expenses): per = "delivered" or "booked" (each such order: Rs, or % of its COD), "ads" (% of
// the ad spend: tax) or "total" (one amount). They count for orders that came in on some days, for order numbers, or always. An
// amount for some days or a month is spread evenly over those days, so a week carries its own part.
/** "#1278" -> 1278 */
export const orderNo = (no) => { const m = String(no ?? "").match(/\d+/g); return m ? Number(m[m.length - 1]) : null; };
const onDay = (r, d) => (!r.from_day || d >= r.from_day) && (!r.to_day || d <= r.to_day);
const onOrder = (r, o) => { if (r.from_no == null) return onDay(r, o.d); const n = orderNo(o.no); return n != null && n >= r.from_no && n <= r.to_no; };
const each = (r, o) => (r.unit === "pct" ? (o.cod * r.amount) / 100 : Number(r.amount));
const feesOf = (rules, o) => { const f = { delivered: 0, booked: 0 }; for (const r of rules) if (r.per in f && onOrder(r, o)) f[r.per] += each(r, o); return f; };
/** an order's part of the ads without the tax on them */
const netAds = (p, o) => o.ads_share / (1 + p.adTax(o.d));
const monthDays = (d) => { const m = periodOf("month", d); return daysBetween(m.from, m.to) + 1; };
/** what a rule costs in a period (list = its orders; by "statement" = also their ads, not the spend of those days) */
export function ruleAmount(p, r, list, from, to, by) {
  if (r.per === "ads" && by === "statement") return list.reduce((a, o) => a + (onDay(r, o.d) ? (netAds(p, o) * r.amount) / 100 : 0), 0);
  if (r.per === "ads") return p.adRows.reduce((a, x) => a + (x.day >= from && x.day <= to && onDay(r, x.day) ? (x.spend * r.amount) / 100 : 0), 0);
  const of = (o) => (r.per === "booked" ? !!o.booked : o.stage === "delivered");
  if (r.per !== "total") return list.reduce((a, o) => a + (of(o) && onOrder(r, o) ? each(r, o) : 0), 0);
  if (r.from_no != null) { const all = p.orders.filter((o) => onOrder(r, o)).length; return all ? (r.amount * list.filter((o) => onOrder(r, o)).length) / all : 0; }
  // every month: the whole of the first month counts, from its first day
  const a = r.monthly ? periodOf("month", r.from_day).from : r.from_day, z = r.to_day ? (r.monthly ? periodOf("month", r.to_day).to : r.to_day) : to;
  const first = a > from ? a : from, last = z < to ? z : to;
  if (first > last) return 0;
  if (!r.monthly) return (r.amount * (daysBetween(first, last) + 1)) / (daysBetween(a, z) + 1);
  let sum = 0;
  for (let d = first; d <= last;) { const end = periodOf("month", d).to, stop = end < last ? end : last; sum += (r.amount * (daysBetween(d, stop) + 1)) / monthDays(d); d = shift(stop, 1); }
  return sum;
}
/** the rules of a store; data from before them (tests, an old worker) has them as settings */
const rulesOf = (data) => (data.rules || [["ads", "pct", data.settings?.meta_tax_pct], ["delivered", "rs", data.settings?.delivered_fee]].filter(([, , n]) => Number(n) > 0).map(([per, unit, amount]) => ({ per, unit, amount }))).map((r) => ({ ...r, amount: Number(r.amount) || 0, from_no: r.from_no == null ? null : Number(r.from_no), to_no: r.to_no == null ? null : Number(r.to_no) }));

const share = (o) => {
  const w = o.lines.map(([, q, p]) => q * p), sum = w.reduce((a, b) => a + b, 0);
  return w.map((x) => (sum > 0 ? x / sum : 1 / o.lines.length));
};
/** what one line adds when its parcel is delivered, comes back or is lost; open = what an order costs before that (or when it never
 *  goes out). eNeezam's own fees, o.sv = [Neezi Ads, CS, CS charged so far]: ads only on delivery, CS as soon as it is booked. */
function lineMoney(o, i, s, fees) {
  const [, qty, , unit, pack, loss] = o.lines[i];
  const full = (unit || 0) * qty, packing = (pack || 0) * qty;
  const [sAds = 0, sCs = 0, csNow = 0] = o.sv || [], svc_cs = sCs * s, fee_b = fees.booked * s;
  const [, fuel = 0, vat = 0, inc = o.tax] = o.f || [];
  const parts = { c_ship: (o.ship - fuel - vat) * s, c_fuel: fuel * s, c_vat: vat * s };
  return {
    delivered: { ...money(), sale: o.cod * s, cost: full - packing, packing, courier: o.ship * s, tax: o.tax * s, fee: fees.delivered * s, fee_b, svc_ads: sAds * s, svc_cs, ...parts, c_del: parts.c_ship, t_inc: inc * s, t_sales: (o.tax - inc) * s },
    returned: { ...money(), return_loss: loss * qty, return_courier: o.ship * s, fee_b, svc_cs, ...parts, c_ret: parts.c_ship },
    lost: { ...money(), lost_loss: full, fee_b, svc_cs },
    open: { ...money(), fee_b: o.booked ? fee_b : 0, svc_cs: csNow * s },
  };
}

const CLOSED = new Set(["delivered", "returned", "lost"]);
const ratio = (c, min) => (c && c.delivered + c.returned >= min ? c.delivered / (c.delivered + c.returned) : null);

// Expected (user 2026-12-24): how the store's own orders of 30 days ended, up to 7 days ago, so the courier has closed them. A store
// without such a record: 20% of the orders are cancelled and 65% of the parcels that go out are delivered.
// A cancelled order's ads are cut from the real profit only when the order is 7 days old (user 2026-12-24): it is cancelled the same
// day, but the sales of its day are paid a week later, so a running store showed nothing but loss.
export const CUT_AFTER = 7;
export const RECORD = { days: 30, wait: 7, min: 20, go: 0.8, delivery: 0.65, late: 0.18 };
// User 2026-12-24: a parcel still on the way more than 7 days after it was booked is taken as a return at once, with its charges. Of 2,096
// such parcels of all stores 18% were delivered in the end (docs/sql/2026-12-24-delivered-after-days-report.sql; every store 10 to 24%):
// that is RECORD.late, used for the expected profit. When one is delivered after all it becomes a normal delivery. Not one the courier never took.
export const LATE_AFTER = 7;
const notTaken = (o) => o.stage === "transit" && /ready.?to.?ship/i.test(o.status || "");
const overdue = (o, today) => !!o.booked && o.booked < shift(today, -LATE_AFTER);
const isLate = (o, today) => o.stage === "transit" && !notTaken(o) && overdue(o, today);
/** user 2026-12-24: an order of 7 days ago that never went out (not confirmed, not booked, or not taken by the courier) is no longer
 *  invested: its ads are gone like those of a cancelled order. When it is sent after all it counts as an open parcel again. */
const isStale = (o, today) => (notTaken(o) ? overdue(o, today) : (o.stage === "pending" || o.stage === "approved") && o.d <= shift(today, -CUT_AFTER));
/** really came back or is on its way back: a late parcel only counts so in money */
const cameBack = (o) => !o.late && (o.end || o.stage) === "returned";
const WENT = new Set(["transit", "returning", "delivered", "returned", "lost"]);

/** orders with their lines' money, and what the store's record says: p.exp = { own, go (part of the orders that is sent),
 *  delivery (part of the parcels that is delivered), orders, closed, from, to } */
export function prepare(data) {
  const rules = rulesOf(data), taxes = rules.filter((r) => r.per === "ads");
  const hist = { all: { delivered: 0, returned: 0 } };
  const hTo = shift(data.today, -RECORD.wait - 1), hFrom = shift(hTo, 1 - RECORD.days);
  let first = data.today, seen = 0, went = 0;
  const orders = data.orders.map((o) => {
    const s = share(o), fees = feesOf(rules, o);
    const lines = o.lines.map((l, i) => ({ key: l[0], product: data.variants[l[0]]?.product || l[0], qty: l[1], price: l[2], unit: l[3], share: s[i], m: lineMoney(o, i, s[i], fees) }));
    if (o.d < first) first = o.d;
    if (o.d >= hFrom && o.d <= hTo) {
      seen++;
      if (WENT.has(o.stage)) went++;
      const end = o.stage === "returning" ? "returned" : o.stage;
      if (end === "delivered" || end === "returned") {
        hist.all[end]++;
        for (const p of new Set(lines.map((l) => l.product))) { hist[p] = hist[p] || { delivered: 0, returned: 0 }; hist[p][end]++; }
      }
    }
    return { ...o, lines, missing: lines.some((l) => l.unit == null) };
  });
  // at least two weeks of the 30 days and 20 closed parcels: the first parcels of a new store are all deliveries, returns come later
  const closed = hist.all.delivered + hist.all.returned, own = closed >= RECORD.min && first <= shift(hTo, -13);
  const exp = { own, go: own ? went / seen : RECORD.go, delivery: own ? ratio(hist.all, 1) : RECORD.delivery, orders: seen, closed, from: hFrom, to: hTo };
  const store = exp.delivery, ratioFor = (p) => (own ? ratio(hist[p], 20) : null) ?? store;
  const ads = data.ads.rows.map(([ad, day, spend]) => ({ ad, day, spend, product: data.ads.list[ad]?.product || null }));
  for (const o of orders) { o.stale = isStale(o, data.today); o.fresh = o.stage === "pending" && !o.stale; } // an old one is not coming any more
  const p = { ...data, orders, exp, ratio: store, ratioFor, adRows: ads, rules, adTax: (d) => taxes.reduce((a, r) => a + (onDay(r, d) ? r.amount : 0), 0) / 100 };
  if (data.facts) shareAds(p);
  return p;
}

/** the day whose statement an order belongs to: the day the courier closed it; one that is over without a parcel the day it is taken
 *  off (7 days old); every open one, also late or coming back, today: it goes to the running statement until it is closed */
function statementDay(o, today) {
  if (CLOSED.has(o.stage)) return o.closed || o.booked || o.d;
  if (o.settled || !o.counted) return today;
  const day = notTaken(o) ? shift(o.booked, LATE_AFTER + 1) : shift(o.d, CUT_AFTER);
  return day < today ? day : today;
}
const nameKey = (s) => String(s || "").replace(/\+/g, " ").slice(0, 100).trim().replace(/\s+/g, " ").toLowerCase();
/** every order's part of the ads (with their tax), and what it stands for now. Spend of campaigns that no order names
 *  goes over the day's orders whose campaign is not known, or else over all its ad orders. A day without any known ad order: over
 *  all its orders. p.idle = days with spend but no order at all */
function shareAds(p) {
  const typed = typedAds(p);
  const days = new Map(), day = (d) => { if (!days.has(d)) days.set(d, { spend: new Map(), all: 0, orders: [] }); return days.get(d); };
  const add = (d, k, net) => { const x = day(d), n = net * (1 + p.adTax(d)); x.all += n; x.spend.set(k, (x.spend.get(k) || 0) + n); };
  if (typed) { for (const e of p.expenses) if (e.category === "ad_spend" && e.expense_date) add(e.expense_date, "", Number(e.amount) || 0); }
  else for (const a of p.adRows) add(a.day, nameKey(p.ads.list[a.ad]?.campaign), a.spend);
  for (const o of p.orders) {
    o.ads_share = 0;
    // the outcome is known: delivered, returned, lost, or on its way back (a return already), or late. firm = the courier has paid it
    o.late = isLate(o, p.today);
    o.end = o.stage === "returning" || o.late ? "returned" : CLOSED.has(o.stage) ? o.stage : null;
    o.settled = !!o.end;
    o.firm = CLOSED.has(o.stage) && o.paid === true;
    o.group = o.end || (o.stale ? "cancelled" : groupOf(o.stage));
    o.hold = o.group === "cancelled" && o.d > shift(p.today, -CUT_AFTER);
    o.counted = o.settled || (o.group === "cancelled" && !o.hold); // is in the real profit
    o.sday = statementDay(o, p.today);
    day(o.d).orders.push(o);
  }
  p.idle = new Map(); p.adDays = new Map();
  for (const [d, x] of days) {
    let from = x.orders.filter((o) => o.src != null);
    if (!from.length) from = x.orders;
    p.adDays.set(d, { spend: x.all, orders: x.orders.length, from: x.orders.filter((o) => o.src != null).length });
    if (!from.length) { if (x.all) p.idle.set(d, x.all); continue; }
    const named = new Map(), rest = [];
    for (const o of from) { const k = nameKey(o.src); if (k && x.spend.has(k)) named.set(k, [...(named.get(k) || []), o]); else rest.push(o); }
    let left = x.all;
    for (const [k, list] of named) { left -= x.spend.get(k); for (const o of list) o.ads_share += x.spend.get(k) / list.length; }
    const to = rest.length ? rest : from;
    if (left > 0.005) for (const o of to) o.ads_share += left / to.length;
  }
  for (const o of p.orders) {
    const out = o.stage === "transit";
    o.inv = { ads: 0, goods: 0, cs: 0 };
    for (const l of o.lines) l.inv = o.group === "open" ? { ads: o.ads_share * l.share, goods: out ? (l.unit || 0) * l.qty : 0, cs: openCost(l) } : { ads: 0, goods: 0, cs: 0 };
    for (const l of o.lines) for (const k of ["ads", "goods", "cs"]) o.inv[k] += l.inv[k];
    o.invested = o.inv.ads + o.inv.goods + o.inv.cs;
  }
}
/** delivered or returned, and the courier has not sent the money: not in a statement yet, or in one that is not paid */
const owed = (o) => (o.stage === "delivered" || o.stage === "returned") && !o.paid;
/** what a booked order has cost besides its ads and goods: CS and the store's own fees per booked order */
const openCost = (l) => l.m.open.svc_cs + l.m.open.fee_b;
/** a line's part in what is settled (or lost with a cancelled order), invested, still to be paid by the courier, or gone on a cancelled order */
function addDirect(x, o, l) {
  const ads = o.ads_share * l.share, m = l.m[o.end];
  if (o.settled) { addTo(x.real, m); x.ads_real += ads; if (o.firm) x.firm += margin(m) - ads; }
  else if (o.hold) x.hold += ads + openCost(l);
  else if (o.group === "cancelled") { addTo(x.real, l.m.open); x.ads_real += ads; x.gone += ads + openCost(l); } // this money does not come back
  else for (const k of ["ads", "goods", "cs"]) x.inv[k] += l.inv[k];
  if (o.stage !== "delivered" && o.stage !== "returned") return;
  const pays = m.sale - m.courier - m.tax - m.return_courier; // what the courier owes for it
  if (owed(o)) { x.due += pays; x.due_fees += m.svc_ads + m.svc_cs; if (o.stated) x.due_stated += pays; }
  else if (o.courier && o.courier !== "NeX") x.unknown += pays; // we are not told when another courier pays
  else x.got += pays;
}

/** ad spend typed by hand counts only when there is none from Meta */
const typedAds = (p) => !p.ads.total && (!p.ads.connected || !!p.ads.error);

/** a parcel the courier has: one booked over 7 days ago and still "Ready to ship" was never sent */
const sent = (o) => WENT.has(o.stage) && !o.stale;
const counts = () => ({ orders: 0, unsent: 0, old_pending: 0, old_approved: 0, pending: 0, cancelled: 0, confirmed: 0, approved: 0, courier_cancelled: 0, dispatched: 0, transit: 0, returning: 0, delivered: 0, returned: 0, lost: 0, back: 0, late: 0, missing_cost: 0 });
const row = () => ({ ...counts(), ads: 0, ads_tax: 0, now: money(), expected: money(), best: money(), approved_est: money(), real: money(), ads_real: 0, inv: { ads: 0, goods: 0, cs: 0 }, firm: 0, gone: 0, hold: 0, due: 0, due_fees: 0, due_n: 0, due_stated: 0, due_stated_n: 0, got: 0, got_n: 0, unknown: 0, unknown_n: 0, real_n: 0, real_delivered: 0 });
function count(x, o) {
  x.orders++;
  if (o.missing) x.missing_cost++;
  x[o.stage]++;
  if (cameBack(o)) x.back++; // on its way back counts as returned when payments are known
  if (o.late) x.late++; // these are in transit too
  if (o.settled) { x.real_n++; if (o.stage === "delivered") x.real_delivered++; }
  if (o.group && owed(o)) { x.due_n++; if (o.stated) x.due_stated_n++; }
  else if (o.group && (o.stage === "delivered" || o.stage === "returned")) x[o.courier && o.courier !== "NeX" ? "unknown_n" : "got_n"]++;
  if (o.stale && (o.stage === "pending" || o.stage === "approved")) x[`old_${o.stage}`]++; // 7 days old: not open any more
  if (o.stage === "pending" || o.stage === "cancelled") return;
  x.confirmed++;
  if (sent(o)) x.dispatched++; else if (o.stage === "transit") x.unsent++; // unsent: in transit too
}
/** adds a line (or a whole order's lines) to the scenarios */
function addLine(x, o, l, r, go) {
  if (CLOSED.has(o.stage)) for (const k of ["now", "expected", "best"]) addTo(x[k], l.m[o.stage]);
  else if (o.stage === "returning") { addTo(x.expected, l.m.returned); addTo(x.best, l.m.returned); }
  else if (!o.stale && (o.stage === "transit" || o.stage === "approved")) { if (o.late) r = RECORD.late; addTo(x.expected, l.m.delivered, r); addTo(x.expected, l.m.returned, 1 - r); addTo(x.best, l.m.delivered); }
  else {
    addTo(x.approved_est, l.m.open);
    if (o.fresh) { addTo(x.expected, l.m.delivered, go * r); addTo(x.expected, l.m.returned, go * (1 - r)); addTo(x.expected, l.m.open, 1 - go); addTo(x.best, l.m.delivered); }
    else for (const k of ["expected", "best"]) addTo(x[k], l.m.open);
  }
  if (!CLOSED.has(o.stage)) addTo(x.now, l.m.open);
  if (!["pending", "cancelled", "courier_cancelled"].includes(o.stage)) addTo(x.approved_est, l.m.delivered);
}

/**
 * The whole report of one period. basis "order" or "statement" (see the top).
 * With data.facts a statement has the same facts as any period, so basis is "order" then and by says which it is.
 * Returns { from, to, basis, by, total, products, variants, orders, ads, expenses, unlinked, foreign }; every row has the counts, ads and
 * the money per scenario, plus profit per scenario (after ads, tax on ads and, for the total, the other expenses).
 */
export function summarize(p, { from, to, basis: by = "order" }) {
  const live = !!p.facts && by === "statement", basis = p.facts ? "order" : by;
  const inDays = (d) => !!d && d >= from && d <= to;
  const list = p.orders.filter((o) => inDays(live ? o.sday : by === "statement" ? o.closed : o.d));
  const total = row(), products = new Map(), variants = new Map();
  const get = (m, k, extra) => { if (!m.has(k)) m.set(k, { ...row(), ...extra }); return m.get(k); };
  for (const o of list) {
    count(total, o);
    const seen = new Set();
    for (const l of o.lines) {
      const pr = get(products, l.product, { id: l.product, title: p.names[l.product] || l.product });
      const v = get(variants, l.key, { key: l.key, product: l.product, name: p.variants[l.key]?.variant || "" });
      if (!seen.has(l.product)) { seen.add(l.product); count(pr, o); }
      if (!seen.has(`v ${l.key}`)) { seen.add(`v ${l.key}`); count(v, o); }
      const r = p.ratioFor(l.product);
      for (const x of [total, pr, v]) { addLine(x, o, l, r, p.exp.go); if (p.facts) addDirect(x, o, l); }
    }
  }
  // ads: Meta's spend per day; the spend typed by hand counts only when there is none from Meta
  const exp = p.expenses.filter((e) => inDays(e.expense_date));
  const typedRows = exp.filter((e) => e.category === "ad_spend");
  const typed = typedRows.reduce((a, e) => a + (Number(e.amount) || 0), 0);
  const useTyped = typedAds(p);
  const perAd = new Map();
  let spend = useTyped ? typed : 0, unlinked = useTyped ? typed : 0;
  if (useTyped) for (const e of typedRows) total.ads_tax += (Number(e.amount) || 0) * p.adTax(e.expense_date);
  if (live) {
    // a statement carries the ads of its own orders, whenever they were spent
    spend = 0; unlinked = 0; total.ads_tax = 0;
    for (const o of list) {
      const net = netAds(p, o), tax = o.ads_share - net;
      spend += net; total.ads_tax += tax;
      for (const l of o.lines) { const x = products.get(l.product); x.ads += net * l.share; x.ads_tax += tax * l.share; }
    }
  }
  for (const a of p.adRows) {
    if (!inDays(a.day)) continue;
    const tax = a.spend * p.adTax(a.day);
    if (!live) { spend += a.spend; total.ads_tax += tax; }
    if (!perAd.has(a.ad)) perAd.set(a.ad, { ad: a.ad, ...p.ads.list[a.ad], spend: 0 });
    perAd.get(a.ad).spend += a.spend;
    if (live) continue;
    if (a.product) { const x = get(products, a.product, { id: a.product, title: p.names[a.product] || a.product }); x.ads += a.spend; x.ads_tax += tax; }
    else unlinked += a.spend;
  }
  // days with ads but without any order: taken off after 7 days, in a statement on that day
  total.idle = 0;
  if (p.facts) for (const [d, n] of p.idle) {
    const over = d <= shift(p.today, -CUT_AFTER);
    if (!inDays(!live ? d : over ? shift(d, CUT_AFTER) : p.today)) continue;
    total[over ? "idle" : "hold"] += n;
    if (live) { const net = n / (1 + p.adTax(d)); spend += net; total.ads_tax += n - net; }
  }
  total.ads = spend;
  const costs = p.rules.map((r) => ({ ...r, cost: ruleAmount(p, r, list, from, to, by) }));
  const other = exp.filter((e) => ["salary", "misc"].includes(e.category)).reduce((a, e) => a + (Number(e.amount) || 0), 0) + costs.reduce((a, r) => a + (r.per === "total" ? r.cost : 0), 0);
  const finish = (x, rest = 0) => {
    const { ads_tax } = x;
    x.other = rest;
    if (!p.facts) { x.real = x.now; x.ads_real = x.ads + ads_tax; x.real_n = x.delivered + x.returned + x.lost; x.real_delivered = x.delivered; }
    x.invested = x.inv.ads + x.inv.goods + x.inv.cs;
    x.margin = { real: margin(x.real), now: margin(x.now), expected: margin(x.expected), best: margin(x.best), approved: margin(x.approved_est) };
    x.profit = Object.fromEntries(SCENARIOS.map((s) => [s, x.margin[s] - (s === "real" ? x.ads_real : x.ads + ads_tax) - rest]));
    return x;
  };
  total.ads_real += total.idle; // ads of a day without any order are gone too
  finish(total, other);
  // each order's part of the ads: its product's spend over the orders of that product, the rest over all orders
  const part = new Map();
  for (const pr of products.values()) if (pr.ads && pr.orders) part.set(pr.id, (pr.ads + pr.ads_tax) / pr.orders);
  const spread = list.length ? (spend + total.ads_tax - [...products.values()].reduce((a, pr) => a + (pr.orders ? pr.ads + pr.ads_tax : 0), 0)) / list.length : 0;
  const orders = list.map((o) => {
    const ads = p.facts ? o.ads_share : (spread + [...new Set(o.lines.map((l) => l.product))].reduce((a, id) => a + (part.get(id) || 0), 0));
    const m = money();
    for (const l of o.lines) addTo(m, l.m[(p.facts ? o.end : CLOSED.has(o.stage) && o.stage) || "open"]);
    return { ...o, m, ads, before_ads: margin(m), profit: margin(m) - ads };
  });
  const foreign = Object.entries(p.ads.foreign || {}).reduce((a, [d, n]) => a + (inDays(d) ? n : 0), 0);
  return {
    from, to, basis, by, live: !!p.facts, total, orders, unlinked, foreign, typed, typed_counted: useTyped && typed > 0, expenses: exp, rules: costs,
    products: [...products.values()].map((x) => finish(x)).sort((a, b) => b.orders - a.orders || b.ads - a.ads),
    variants: [...variants.values()].map((x) => finish(x)).sort((a, b) => b.orders - a.orders),
    ads: [...perAd.values()].sort((a, b) => b.spend - a.spend),
  };
}

/** the groups of the parcel statement */
export const groupOf = (stage) => (CLOSED.has(stage) ? stage : stage === "cancelled" || stage === "courier_cancelled" ? "cancelled" : "open");

/**
 * The parcel statement of a summary s: every order with its own charges, and the ads by DAY: what was spent on the day the order came
 * in, over all the orders of that day (cancelled ones too). The share is the same in every view, also in a courier statement.
 * Returns { rows, days, groups, total, idle, other, net }; idle = spend of days without any order. By order, net is the period's profit.
 */
export function parcelStatement(p, s) {
  const inDays = (d) => d >= s.from && d <= s.to;
  const tax = (d) => 1 + p.adTax(d);
  const days = new Map();
  const day = (d) => { if (!days.has(d)) days.set(d, { day: d, spend: 0, orders: 0, per: 0, sale: 0, profit: 0, shown: 0, delivered: 0, returned: 0, lost: 0, cancelled: 0, open: 0 }); return days.get(d); };
  for (const o of p.orders) day(o.d).orders++;
  if (typedAds(p)) { for (const e of p.expenses) if (e.category === "ad_spend" && e.expense_date) day(e.expense_date).spend += (Number(e.amount) || 0) * tax(e.expense_date); }
  else for (const a of p.adRows) day(a.day).spend += a.spend * tax(a.day);
  for (const d of days.values()) d.per = d.orders ? d.spend / d.orders : 0;

  const total = { n: 0, ...money(), shipping: 0, fuel: 0, vat: 0, loss: 0, ads: 0, profit: 0, won: 0, lost_n: 0 };
  const groups = Object.fromEntries(["delivered", "returned", "lost", "cancelled", "open"].map((g) => [g, { n: 0, ads: 0, profit: 0 }]));
  if (p.facts) for (const [d, x] of p.adDays) Object.assign(day(d), { spend: x.spend, from: x.from, per: x.orders ? x.spend / (x.from || x.orders) : 0 });
  const rows = s.orders.map((o) => {
    const d = day(o.d), group = groupOf(o.stage), ads = p.facts ? o.ads_share : d.per, profit = o.before_ads - ads;
    const r = { ...o, group: p.facts ? o.group : group, shipping: o.m.c_ship, fuel: o.m.c_fuel, vat: o.m.c_vat, loss: o.m.return_loss + o.m.lost_loss, ads, profit };
    if (group === "open") { const m = money(); if (!o.end || o.late) { for (const l of o.lines) addTo(m, l.m.delivered); r.if_delivered = margin(m) - ads; } }
    for (const f of FIELDS) total[f] += o.m[f];
    for (const f of ["shipping", "fuel", "vat", "loss", "ads", "profit"]) total[f] += r[f];
    total.n++;
    if (group === "delivered") total[profit < 0 ? "lost_n" : "won"]++;
    groups[group].n++; groups[group].ads += ads; groups[group].profit += profit;
    d.shown++; d[group]++; if (!p.facts || o.counted) { d.sale += o.m.sale; d.profit += profit; } d.invested = (d.invested || 0) + (o.invested || 0);
    return r;
  });
  const order = s.by === "order";
  const idle = p.facts && !order ? s.total.idle : order ? [...days.values()].reduce((a, d) => a + (!d.orders && inDays(d.day) ? d.spend : 0), 0) : 0;
  const other = s.total.other;
  return { rows, days: [...days.values()].filter((d) => d.shown || (order && inDays(d.day) && d.spend)).sort((a, b) => b.day.localeCompare(a.day)), groups, total, idle, other, net: total.profit - idle - other };
}

/** rows of the order statement by the day the orders came in, newest first: the same counts and the same money, one line per day
 *  (a day is a row like a period's: metrics() works on it). stages = what its orders are now */
export function dayLines(rows) {
  const m = new Map();
  for (const o of rows) {
    if (!m.has(o.d)) m.set(o.d, { day: o.d, ...row(), other: 0, invested: 0, counted: 0, stages: {}, margin: { expected: 0, real: 0 }, profit: { real: 0, expected: null } });
    const x = m.get(o.d), g = o.late ? "late" : o.stage === "returning" ? o.stage : groupOf(o.stage);
    count(x, o);
    x.stages[g] = (x.stages[g] || 0) + 1;
    x.ads += o.ads; x.invested += o.invested || 0;
    if (o.counted === false) continue; // still open: not in the real profit yet
    x.counted++; x.ads_real += o.ads; x.profit.real += o.profit;
    for (const f of FIELDS) x.real[f] += o.m[f];
  }
  return [...m.values()].sort((a, b) => b.day.localeCompare(a.day));
}

const div = (a, b) => (b ? a / b : null);
/** the rates and the cost per order of a summary's row (total or a product) */
export function metrics(x, basis = "order") {
  const ads = x.ads + x.ads_tax, n = x.real, done = x.ads_real; // done: the ads of orders that are over; those of open orders are invested
  const before = x.margin.expected; // what the orders bring before ads
  return {
    confirm: basis === "order" ? div(x.confirmed, x.orders) : null,
    cancel: basis === "order" ? div(x.cancelled, x.orders) : null,
    dispatch: basis === "order" ? div(x.dispatched, x.confirmed) : null,
    // user 2026-12-24: delivered of all the parcels that were sent, also those still on the way; settled = of those that are over
    // one that is late counts with the returned, like its money; delivered + returned + lost + on the way = dispatched
    delivery: div(x.delivered, x.dispatched), returned_n: x.back + x.late, returned: div(x.back + x.late, x.dispatched), way_n: x.transit - x.late - x.unsent, way: div(x.transit - x.late - x.unsent, x.dispatched), settled: div(x.delivered, x.delivered + x.back),
    cpa_order: basis === "order" ? div(ads, x.orders) : null,
    cpa_confirmed: basis === "order" ? div(ads, x.confirmed) : null,
    cpa_delivered: div(done, x.delivered),
    breakeven_order: basis === "order" ? div(before, x.orders) : null,
    breakeven_delivered: div(x.margin.real, x.delivered),
    roas: div(n.sale, done), aov: div(n.sale, x.delivered),
    profit_delivered: div(x.profit.real, x.real_delivered), margin_pct: div(x.profit.real, x.real.sale),
    courier_delivered: div(n.courier + n.tax, x.delivered), cost_delivered: div(n.cost + n.packing, x.delivered),
    return_total: n.return_courier + n.return_loss, return_each: div(n.return_courier + n.return_loss, x.back + x.late),
    return_on_delivered: div(n.return_courier + n.return_loss, x.delivered),
  };
}

/** profit when the rates change: { confirm, delivery (0..1), cpa, aov } against the period's own rates. Starts from the expected
 *  profit, so leaving the rates as they are gives exactly that number. */
export function simulator(s, p) {
  const x = s.total, n = x.now;
  if (s.basis !== "order" || !x.orders || !x.confirmed || !x.delivered || !x.returned) return null;
  const cs = (n.svc_cs + n.fee_b) / Math.max(1, x.dispatched); // CS is paid for every booked parcel, delivered or not
  const del = (n.sale - n.cost - n.packing - n.courier - n.tax - n.fee - n.svc_ads) / x.delivered - cs;
  const ret = (n.return_courier + n.return_loss) / x.returned + cs;
  const pend = s.orders.filter((o) => o.fresh).length * p.exp.go, open = x.transit + x.approved + pend, ended = x.delivered + x.returned + x.returning;
  const base = { confirm: (x.confirmed + pend) / x.orders, delivery: ended + open ? (x.delivered + open * (p.ratio ?? x.delivered / (x.delivered + x.returned))) / (ended + open) : 0, cpa: (x.ads + x.ads_tax) / x.orders, aov: n.sale / x.delivered };
  const ships = 1 - (x.courier_cancelled + x.lost) / x.confirmed;
  const model = (r) => x.orders * r.confirm * ships * (r.delivery * (del + r.aov - base.aov) - (1 - r.delivery) * ret) - x.orders * r.cpa;
  const zero = model(base);
  return { base, run: (r) => x.profit.expected + model({ ...base, ...r }) - zero, del, ret };
}

const top = (list, by) => {
  const m = new Map();
  for (const x of list) { // "Mind change" and "Mind Change" are one reason
    const name = String(by(x) || "").trim(), k = name.toLowerCase();
    if (k) m.set(k, [m.get(k)?.[0] || name, (m.get(k)?.[1] || 0) + 1]);
  }
  return [...m.values()].sort((a, b) => b[1] - a[1]);
};

/** each campaign's orders in the period and what they came to; "" = ad orders whose campaign is not known, null = organic */
export function campaigns(p, s) {
  const m = new Map(), get = (k, name) => { if (!m.has(k)) m.set(k, { key: k, name, spend: 0, orders: 0, confirmed: 0, dispatched: 0, delivered: 0, back: 0, way: 0, invested: 0, profit: 0 }); return m.get(k); };
  const known = new Map();
  for (const a of p.adRows) if (s.by === "statement" || (a.day >= s.from && a.day <= s.to)) { const n = p.ads.list[a.ad]?.campaign || "", k = nameKey(n); known.set(k, n); if (s.by !== "statement") get(k, n).spend += a.spend * (1 + p.adTax(a.day)); }
  for (const o of s.orders) {
    const k = o.src == null ? null : nameKey(o.src), x = known.has(k) || k === null ? get(k, known.get(k) ?? null) : get("", "");
    x.orders++; x.invested += o.invested || 0;
    if (s.by === "statement") x.spend += o.ads_share || 0;
    if (o.stage !== "pending" && o.stage !== "cancelled") { x.confirmed++; if (sent(o)) x.dispatched++; }
    if (o.stage === "delivered") x.delivered++;
    if (o.late || cameBack(o)) x.back++; else if (o.stage === "transit" && sent(o)) x.way++;
    if (o.counted) x.profit += o.profit;
  }
  return [...m.values()].sort((a, b) => b.spend - a.spend || b.orders - a.orders);
}

/** delivered and returned parcels per city (sent = all that went there), with the money they brought */
export function cities(s) {
  const m = new Map();
  for (const o of s.orders) {
    const end = o.end || o.stage;
    if (!sent(o)) continue;
    const k = (o.city || "-").toLowerCase();
    if (!m.has(k)) m.set(k, { city: o.city || "-", sent: 0, delivered: 0, returned: 0, late: 0, gone: 0, profit: 0, lost: 0 });
    const c = m.get(k);
    c.sent++;
    if (end === "lost") c.gone++;
    if (end !== "delivered" && end !== "returned") continue;
    c[o.late ? "late" : end]++;
    c.profit += o.profit;
    if (end === "returned") c.lost += o.m.return_courier + o.m.return_loss;
  }
  return [...m.values()].map((c) => ({ ...c, rate: c.delivered / c.sent, ratio: ratio(c, 1) })).sort((a, b) => b.sent - a.sent);
}
export const failReasons = (s) => top(s.orders.filter(cameBack), (o) => o.fail);
export const cancelReasons = (s) => top(s.orders.filter((o) => o.stage === "cancelled"), (o) => o.reason);

/** what is wrong now and where money can be gained. Each: { id, level: bad | warn | tip, worth (Rs, or null), v (numbers for the
 *  text) }. Only said when there are enough orders to say it; worth is an estimate from the period's own numbers. */
export function findings(p, s) {
  const out = [], x = s.total, m = metrics(x, s.basis), sim = simulator(s, p);
  const add = (id, level, worth, v = {}) => out.push({ id, level, worth: worth == null ? null : Math.round(worth), v });
  const closed = x.delivered + x.back;

  // -- something is wrong in the data or in the work
  const missing = s.variants.filter((v) => p.variants[v.key]?.cost == null && v.confirmed > 0);
  if (missing.length) add("missing_cost", "bad", null, { n: missing.length, orders: x.missing_cost });
  if (s.basis === "order") {
    const late = s.orders.filter((o) => (p.facts ? o.late : o.stage === "transit" && o.booked && o.booked < shift(p.today, -LATE_AFTER)));
    if (late.length) add("stuck", "bad", late.reduce((a, o) => a + o.cod, 0), { n: late.length });
    const back = s.orders.filter((o) => o.stage === "returning" && o.booked && daysBetween(o.booked, p.today) >= 15);
    if (back.length) add("return_stuck", "warn", back.reduce((a, o) => a + o.lines.reduce((b, l) => b + (l.unit || 0) * l.qty, 0), 0), { n: back.length });
    const wait = s.orders.filter((o) => o.stage === "approved" && daysBetween(o.d, p.today) >= 2);
    if (wait.length) add("not_booked", "bad", wait.reduce((a, o) => a + o.cod, 0), { n: wait.length });
    const lost = s.orders.filter((o) => o.stage === "lost");
    if (lost.length) add("lost", "warn", lost.reduce((a, o) => a + o.cod, 0), { n: lost.length });
  }
  const under = s.orders.filter((o) => o.stage === "delivered" && !o.missing && o.before_ads < 0);
  if (under.length) add("below_cost", "bad", -under.reduce((a, o) => a + o.before_ads, 0), { n: under.length, list: under.slice(0, 5).map((o) => o.no) });
  if (s.unlinked > 0.1 * x.ads && s.unlinked > 1000) add("unlinked_ads", "warn", null, { spend: s.unlinked });

  // -- where the profit can grow
  if (sim) {
    if (closed >= 30) add("delivery", m.settled < 0.6 ? "bad" : "tip", sim.run({ delivery: Math.min(1, sim.base.delivery + 0.05) }) - x.profit.expected, { ratio: m.settled, lost: m.return_total, each: m.return_each, n: x.back });
    const be = m.breakeven_order;
    if (x.ads && be != null) {
      if (m.cpa_order > be) add("cpa_high", "bad", (m.cpa_order - be) * x.orders, { cpa: m.cpa_order, be });
      else add("cpa_ok", "tip", null, { cpa: m.cpa_order, be });
    }
    if (x.pending >= 5) add("pending", "tip", x.pending * sim.base.confirm * (sim.base.delivery * sim.del - (1 - sim.base.delivery) * sim.ret), { n: x.pending });
    if (x.orders >= 50 && m.confirm < 0.8) add("confirm", "warn", sim.run({ confirm: Math.min(1, sim.base.confirm + 0.05) }) - x.profit.expected, { ratio: m.confirm });
  }
  for (const pr of s.products) if (pr.ads > 1000 && pr.profit.expected < 0) add("product_loss", "bad", -pr.profit.expected, { title: pr.title, ads: pr.ads, delivered: pr.delivered });
  const bad = cities(s).filter((c) => c.delivered + c.returned >= 10 && m.settled != null && c.ratio <= m.settled - 0.15);
  if (bad.length) add("cities", "tip", bad.reduce((a, c) => a + c.lost, 0), { list: bad.slice(0, 6).map((c) => ({ city: c.city, ratio: c.ratio, n: c.delivered + c.returned })) });
  const why = failReasons(s), told = why.reduce((a, [, n]) => a + n, 0);
  if (told >= 20) add("reasons", "tip", null, { list: why.slice(0, 3).map(([reason, n]) => ({ reason, share: n / told })) });
  // parcels booked the same or the next day against later ones
  const speed = (f) => { const l = s.orders.filter((o) => o.booked && (o.stage === "delivered" || o.stage === "returned") && f(daysBetween(o.d, o.booked))); return { n: l.length, r: l.length ? l.filter((o) => o.stage === "delivered").length / l.length : 0 }; };
  const fast = speed((d) => d <= 1), slow = speed((d) => d >= 3);
  if (fast.n >= 30 && slow.n >= 30 && fast.r - slow.r >= 0.07) add("slow_booking", "tip", sim ? slow.n * (fast.r - slow.r) * (sim.del + sim.ret) : null, { fast: fast.r, slow: slow.r, n: slow.n });
  // a bigger pack that earns more per delivered order
  for (const pr of s.products.slice(0, 3)) {
    const vs = s.variants.filter((v) => v.product === pr.id && v.delivered >= 10 && p.variants[v.key]?.cost != null).map((v) => ({ name: v.name || v.key, n: v.delivered, returned: v.returned, each: v.margin.now / v.delivered }));
    if (vs.length < 2) continue;
    const main = [...vs].sort((a, b) => b.n - a.n)[0], best = [...vs].sort((a, b) => b.each - a.each)[0];
    if (best.name !== main.name && best.each - main.each >= 100) add("upsell", "tip", (best.each - main.each) * main.n * 0.1, { title: pr.title, main: main.name, mainEach: main.each, best: best.name, bestEach: best.each });
  }
  const rank = { bad: 0, warn: 1, tip: 2 };
  return out.sort((a, b) => rank[a.level] - rank[b.level] || (b.worth || 0) - (a.worth || 0));
}
