// Profit / Loss report: the money lines and the Excel file (Summary, Monthly, Products, Variants).

// [field, Roman Urdu, English, sign]
export const LINES = [
  ["sale", "Sale (COD)", "Sales (COD)", 1],
  ["cost", "Product cost", "Product cost", -1],
  ["packing", "Packing", "Packing", -1],
  ["courier", "Courier charges (tax ke saath)", "Courier charges (with tax)", -1],
  ["return_loss", "Return ka nuqsan", "Loss on returns", -1],
  ["lost_loss", "Gum / damage parcel", "Lost / damaged parcels", -1],
  ["ads", "Ads", "Ads", -1],
  ["ads_tax", "Ads pe tax", "Tax on ads", -1],
  ["fee", "Delivered order fee", "Fee per delivered order", -1],
  ["other", "Salary aur baqi kharcha", "Salary and other expenses", -1],
];
export const SCENARIOS = ["now", "expected", "best"];
export const lineValue = (x, scenario, f) => (["ads", "ads_tax", "other"].includes(f) ? x[f] || 0 : x[scenario][f]);
/** delivered share of the parcels that are decided */
export const doneRatio = (x) => (x.delivered + x.returned ? x.delivered / (x.delivered + x.returned) : null);

export async function downloadProfitExcel(d, name) {
  const { default: ExcelJS } = await import("exceljs");
  const wb = new ExcelJS.Workbook();
  const M = "#,##0;[Red]-#,##0";
  const sheet = (title, cols, rows) => {
    const ws = wb.addWorksheet(title, { views: [{ state: "frozen", ySplit: 1 }] });
    ws.columns = cols.map(([header, key, width, fmt]) => ({ header, key, width, style: fmt ? { numFmt: fmt } : {} }));
    ws.getRow(1).eachCell((c) => {
      c.font = { bold: true, color: { argb: "FFFFFFFF" } };
      c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1A1A1A" } };
    });
    rows.forEach((r) => ws.addRow(r));
    return ws;
  };
  const t = d.total;
  const sum = sheet("Summary", [["", "k", 34], ["Now (settled)", "now", 18, M], ["Expected", "expected", 18, M], ["100% delivered", "best", 18, M]],
    LINES.map(([f, , en, sign]) => ({ k: en, ...Object.fromEntries(SCENARIOS.map((s) => [s, sign * lineValue(t, s, f)])) })));
  sum.addRow({ k: "NET PROFIT", now: t.now.profit, expected: t.expected.profit, best: t.best.profit }).font = { bold: true };
  sum.addRow({});
  const facts = [["From", d.since], ["To", d.until], ["Parcels", t.parcels], ["Delivered", t.delivered], ["Returned", t.returned], ["With courier", t.transit], ["Returning", t.returning], ["Lost / damaged", t.lost]];
  facts.forEach(([k, now]) => sum.addRow({ k, now }));

  const cols = (first) => [[first, "name", 46], ["Parcels", "parcels", 10], ["Delivered", "delivered", 10], ["Returned", "returned", 10], ["With courier", "pending", 12], ["Lost", "lost", 8], ["Delivery %", "ratio", 11, "0%"],
    ...LINES.map(([f, , en]) => [en, f, 16, M]), ["Net profit now", "p_now", 16, M], ["Expected profit", "p_expected", 16, M], ["Profit if 100%", "p_best", 16, M]];
  const row = (x, n) => ({ name: n, parcels: x.parcels, delivered: x.delivered, returned: x.returned, pending: x.transit + x.returning, lost: x.lost, ratio: doneRatio(x),
    ...Object.fromEntries(LINES.map(([f]) => [f, lineValue(x, "now", f)])), p_now: x.now.profit, p_expected: x.expected.profit, p_best: x.best.profit });
  sheet("Monthly", cols("Month"), d.months.map((m) => row(m, m.month)));
  sheet("Products", cols("Product"), d.products.map((p) => row(p, p.title)));
  sheet("Variants", [["Product", "p", 46], ["SKU", "key", 24], ["Variant", "variant", 34], ["Cost + packing", "cost", 14, M], ["Return amount", "back", 14, M], ["Parcels", "parcels", 10], ["Delivered", "delivered", 10], ["Returned", "returned", 10], ["Profit before ads", "profit", 16, M]],
    d.products.flatMap((p) => p.variants.map((v) => ({ p: p.title, key: v.key, variant: v.variant, cost: v.unit_cost, back: v.return_value, parcels: v.parcels, delivered: v.delivered, returned: v.returned, profit: v.now.profit }))));

  const blob = new Blob([await wb.xlsx.writeBuffer()], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${name.replace(/[^\w-]+/g, "-")}-Profit-Loss-${d.since}-to-${d.until}.xlsx`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
