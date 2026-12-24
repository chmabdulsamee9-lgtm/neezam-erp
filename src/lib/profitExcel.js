import { summarize, periodsOf, metrics, cities, parcelStatement } from "./profitCalc";

// The Profit / Loss Excel: the chosen period (Summary, Products, Variants, Orders, Cities, Ads) and every month, week and statement.

// the same order as on the page: sale, product, courier one by one (delivered and returned parcels), return / lost, advertiser fee, services
const LIVE = [["Came from", "from", 11], ["Settled", "settled", 9], ["Invested", "invested", 12, "#,##0;[Red]-#,##0"]];
const LINES = [["Sales (COD)", "sale", 1], ["Product cost", "cost", -1], ["Packing", "packing", -1], ["Shipping fee", "c_ship", -1], ["Fuel", "c_fuel", -1], ["VAT", "c_vat", -1], ["Income tax", "t_inc", -1], ["Sales tax", "t_sales", -1], ["Loss on returned goods", "return_loss", -1], ["Lost / damaged", "lost_loss", -1], ["Advertiser fee", "fee", -1], ["Neezi Ads fee", "svc_ads", -1], ["CS fee", "svc_cs", -1]];
const pick = (x, s) => (s === "now" ? x.real : s === "approved" ? x.approved_est : x[s]);

export async function downloadProfitExcel(p, s, name) {
  const { default: ExcelJS } = await import("exceljs");
  const wb = new ExcelJS.Workbook();
  const M = "#,##0;[Red]-#,##0", P = "0%";
  const sheet = (title, cols, rows) => {
    const ws = wb.addWorksheet(title, { views: [{ state: "frozen", ySplit: 1 }] });
    ws.columns = cols.map(([header, key, width, fmt]) => ({ header, key, width, style: fmt ? { numFmt: fmt } : {} }));
    ws.getRow(1).eachCell((c) => { c.font = { bold: true, color: { argb: "FFFFFFFF" } }; c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1A1A1A" } }; });
    rows.forEach((r) => ws.addRow(r));
    if (rows.length) ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: cols.length } };
    return ws;
  };
  const t = s.total, m = metrics(t, s.basis), order = s.basis === "order";
  const sc = order ? ["now", "expected", "best", "approved"] : ["now"];
  const sum = sheet("Summary", [["", "k", 38], [s.live ? "Settled + cancelled" : "So far", "now", 16, M], ...(order ? [["Expected", "expected", 16, M], ["Rest all delivered", "best", 18, M], ["All confirmed delivered", "approved", 22, M]] : [])],
    LINES.map(([k, f, sign]) => ({ k, ...Object.fromEntries(sc.map((x) => [x, sign * pick(t, x)[f]])) })));
  sum.autoFilter = undefined;
  for (const [k, n] of [["Ads (with tax)", t.ads + t.ads_tax], ["Salary and other expenses", t.other]]) sum.addRow({ k, ...Object.fromEntries(sc.map((x) => [x, -(x === "now" && k.startsWith("Ads") ? t.ads_real : n)])) });
  sum.addRow({ k: "NET PROFIT", ...t.profit, now: t.profit.real }).font = { bold: true };
  sum.addRow({});
  if (s.live) { for (const [k, now] of [["Invested: ads", t.inv.ads], ["Invested: product + packing", t.inv.goods], ["Invested: CS fee", t.inv.cs], ["Received from the courier", t.got], ["Still to come from the courier", t.due], ["Of it in a statement that is not paid", t.due_stated], ["Other couriers, no record of the payment", t.unknown], ["Of it gone on cancelled orders", -t.gone], ["On cancelled orders, not taken off yet", -t.hold], ["Of it ads on days without any order", -t.idle]]) sum.addRow({ k, now }); sum.addRow({}); }
  const facts = [["From", s.from], ["To", s.to], ["Counted by", order ? "day the order came in" : "day the parcel was delivered or returned"], ["Orders", t.orders], ...(order ? [["Confirmed", t.confirmed], ["Cancelled", t.cancelled], ["Not confirmed yet", t.pending], ["Dispatched", t.dispatched], ["On the way", t.transit], ["Coming back", t.returning]] : []), ["Delivered", t.delivered], ["Returned", t.returned], ["Lost / damaged", t.lost],
    ...(order ? [["Confirmation %", m.confirm, P], ["Dispatch %", m.dispatch, P]] : []), ["Delivery %", m.delivery, P], ...(order ? [["CPA per order received", m.cpa_order], ["CPA per confirmed order", m.cpa_confirmed], ["Break-even CPA per order", m.breakeven_order]] : []), ["CPA per delivered order", m.cpa_delivered], ["Average sale per delivered", m.aov], ["ROAS", m.roas, "0.00"], ["Profit per delivered order", m.profit_delivered], ["Loss per returned parcel", m.return_each], ["Total loss on returns", m.return_total], ...(order ? [["Expected: orders cancelled", 1 - p.exp.go, P], ["Expected: sent parcels delivered", p.exp.delivery, P], ["Expected goes by", p.exp.own ? `own orders ${p.exp.from} to ${p.exp.to}` : "default, too little record yet"]] : [])];
  for (const [k, now, f] of facts) { const r = sum.addRow({ k, now: now ?? "" }); if (f) r.getCell("now").numFmt = f; }

  const cols = (first) => [[first, "name", 40], ["Orders", "orders", 9], ["Confirmed", "confirmed", 11], ["Dispatched", "dispatched", 11], ["Delivered", "delivered", 10], ["Returned", "returned", 10], ["Delivery %", "ratio", 11, P],
    ...LINES.map(([k, f]) => [k, f, 16, M]), ["Ads (with tax)", "ads", 14, M], ["Other expenses", "other", 14, M], ["CPA per order", "cpa", 13, M], ["CPA per delivered", "cpad", 16, M], ...(s.live ? [["Invested", "invested", 14, M]] : []), [s.live ? "Real profit" : "Net profit so far", "p_now", 20, M], ["Expected profit", "p_expected", 16, M]];
  const row = (x, n, basis = s.basis) => { const k = metrics(x, basis); return { name: n, orders: x.orders, confirmed: x.confirmed, dispatched: x.dispatched, delivered: x.delivered, returned: x.returned, ratio: k.delivery, ...Object.fromEntries(LINES.map(([, f]) => [f, x.real[f]])), ads: x.ads_real, invested: s.live ? x.invested : null, other: x.other, cpa: k.cpa_order, cpad: k.cpa_delivered, p_now: x.profit.real, p_expected: x.profit.expected }; };
  sheet("Products", cols("Product"), s.products.map((x) => row(x, x.title)));
  sheet("Variants", [["Product", "p", 40], ["SKU", "key", 24], ["Variant", "v", 30], ["Cost + packing", "cost", 14, M], ["Worth when returned", "back", 18, M], ["Orders", "orders", 9], ["Delivered", "delivered", 10], ["Returned", "returned", 10], ["Profit before ads", "profit", 16, M]],
    s.variants.map((v) => ({ p: p.names[v.product], key: v.key, v: v.name, cost: p.variants[v.key]?.cost, back: p.variants[v.key]?.back, orders: v.orders, delivered: v.delivered, returned: v.returned, profit: v.margin.now })));
  sheet("Orders", [["Order", "no", 14], ["Order date", "d", 12], ["Booked", "booked", 12], ["Closed", "closed", 12], ["Status", "status", 22], ["City", "city", 18], ["Courier", "courier", 9], ["Items", "items", 34], ["COD", "cod", 11, M], ["Sale counted", "sale", 13, M], ["Product cost", "cost", 13, M], ["Packing", "packing", 10, M], ["Shipping fee", "c_ship", 13, M], ["Fuel", "c_fuel", 10, M], ["VAT", "c_vat", 10, M], ["Income tax", "t_inc", 11, M], ["Sales tax", "t_sales", 11, M], ["Return / lost loss", "loss", 16, M], ["Advertiser fee", "fee", 14, M], ["Neezi Ads fee", "svc_ads", 14, M], ["CS fee", "svc_cs", 10, M], ["Share of ads", "ads", 13, M], ...(s.live ? LIVE : []), [s.live ? "Profit when settled" : "Profit", "profit", 18, M]],
    s.orders.map((o) => ({ no: o.no, d: o.d, booked: o.booked, closed: o.closed, status: o.status, city: o.city, courier: o.courier, items: o.lines.map((l) => `${l.qty} x ${l.key}`).join(", "), cod: o.cod, settled: o.settled ? "yes" : "", invested: o.invested, from: o.src == null ? "organic" : "ad", ...o.m, loss: o.m.return_loss + o.m.lost_loss, ads: o.ads, profit: o.profit })));
  const st = parcelStatement(p, s);
  sheet("Parcel statement", [["Order date", "d", 12], ["Order", "no", 14], ["Tracking", "tr", 20], ["Status", "status", 22], ["Booked", "booked", 12], ["Closed", "closed", 12], ["City", "city", 18], ["Courier", "courier", 9], ["Weight kg", "kg", 10], ["Items", "items", 34], ["Order COD", "cod", 12, M], ["COD received", "sale", 13, M], ["Product cost", "cost", 13, M], ["Packing", "packing", 10, M], ["Shipping fee", "shipping", 13, M], ["Fuel", "fuel", 10, M], ["VAT", "vat", 10, M], ["Income tax", "t_inc", 11, M], ["Sales tax", "t_sales", 11, M], ["Return / lost loss", "loss", 16, M], ["Advertiser fee", "fee", 14, M], ["Neezi Ads fee", "svc_ads", 14, M], ["CS fee", "svc_cs", 10, M], ["Ad spend that day", "spend", 17, M], ["Orders that day", "n", 15], ["Ad spend per order", "ads", 18, M], ...(s.live ? LIVE : []), [s.live ? "Profit when settled" : "Profit / loss", "profit", 18, M]],
    st.rows.map((o) => { const d = st.days.find((x) => x.day === o.d); return { ...o, ...o.m, settled: o.settled ? "yes" : "", from: o.src == null ? "organic" : "ad", items: o.lines.map((l) => `${l.qty} x ${l.key}`).join(", "), kg: o.booked ? o.kg : null, loss: o.loss, spend: d.spend, n: d.orders }; }));
  sheet("Day by day", [["Date", "day", 12], ["Orders that day", "orders", 15], ["Ad spend", "spend", 13, M], ["Ad spend per order", "per", 18, M], ["Delivered", "delivered", 10], ["Returned", "returned", 10], ["Cancelled", "cancelled", 10], ["Still open", "open", 10], ["COD received", "sale", 14, M], ["Profit / loss", "profit", 14, M]],
    st.days.map((d) => ({ ...d, profit: d.orders ? d.profit : -d.spend })));
  sheet("Cities", [["City", "city", 24], ["Delivered", "delivered", 10], ["Returned", "returned", 10], ["Delivery %", "ratio", 11, P], ["Lost on returns", "lost", 15, M], ["Profit after ads", "profit", 16, M]], cities(s));
  sheet("Ads", [["Ad", "name", 34], ["Campaign", "campaign", 40], ["Product", "p", 40], ["Spend", "spend", 13, M]], s.ads.map((a) => ({ ...a, p: a.product ? p.names[a.product] : "" })));
  for (const [title, kind] of [["Monthly", "month"], ["Weekly", "week"], ["Statements", "statement"]]) {
    const basis = kind === "statement" ? "statement" : "order";
    sheet(title, cols("Period"), periodsOf(kind, p.from, p.today).map((x) => row(summarize(p, { ...x, basis }).total, kind === "month" ? x.from.slice(0, 7) : `${x.from} to ${x.to}`, basis)));
  }

  const blob = new Blob([await wb.xlsx.writeBuffer()], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${name.replace(/[^\w-]+/g, "-")}-Profit-Loss-${s.from}-to-${s.to}.xlsx`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
