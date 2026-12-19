/* eslint-disable react-refresh/only-export-components */
// Small shared pieces of the Profit / Loss page.

export const rs = (n) => {
  if (n == null || !Number.isFinite(Number(n))) return "—";
  const v = Math.round(Number(n));
  return `${v < 0 ? "-" : ""}Rs ${Math.abs(v).toLocaleString("en-PK")}`;
};
export const pct = (n) => (n == null || !Number.isFinite(n) ? "—" : `${Math.round(n * 100)}%`);
export const tone = (n) => (Math.round(n) < 0 ? "neg" : Math.round(n) > 0 ? "pos" : "");
const fmt = (d, o) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { timeZone: "UTC", ...o });
export const dayName = (d) => (d ? fmt(d, { day: "numeric", month: "short" }) : "—");
export function periodName(kind, p) {
  if (kind === "month") return fmt(p.from, { month: "long", year: "numeric" });
  return `${p.from.slice(0, 7) === p.to.slice(0, 7) ? Number(p.from.slice(8)) : dayName(p.from)} - ${dayName(p.to)}`;
}
export const periodShort = (kind, p) => (kind === "month" ? fmt(p.from, { month: "short" }) : dayName(p.from));

export const Money = ({ n, className = "" }) => <td className={`${tone(n ?? 0)} ${className}`}>{rs(n)}</td>;

/** status -> name and colour, the same everywhere on the page */
export const STAGES = {
  pending: ["Confirm nahi hue", "Not confirmed yet", "var(--ne-muted)"],
  cancelled: ["Cancel", "Cancelled", "var(--ne-muted)"],
  approved: ["Confirm, book nahi hue", "Confirmed, not booked", "var(--ne-warning)"],
  courier_cancelled: ["Courier ne nahi uthaya", "Not picked up", "var(--ne-muted)"],
  transit: ["Raste mein", "On the way", "var(--ne-accent)"],
  returning: ["Wapas aa rahe hain", "Coming back", "var(--ne-warning)"],
  delivered: ["Delivered", "Delivered", "var(--ne-success)"],
  returned: ["Returned", "Returned", "var(--ne-danger)"],
  lost: ["Gum / damage", "Lost / damaged", "var(--ne-danger)"],
};

/** the money lines of a summary row for a scenario: [id, Roman Urdu, English, amount (minus = cost)] */
export function moneyLines(x, scenario) {
  const m = scenario === "approved" ? x.approved_est : x[scenario];
  return [
    ["sale", "Sale (COD)", "Sales (COD)", m.sale],
    ["cost", "Product cost", "Product cost", -m.cost],
    ["packing", "Packing", "Packing", -m.packing],
    ["courier", "Delivered parcel ki courier fee", "Courier fee, delivered parcels", -m.courier],
    ["tax", "Tax jo courier kaat leta hai", "Tax withheld by the courier", -m.tax],
    ["return_courier", "Returned parcel ki courier fee", "Courier fee, returned parcels", -m.return_courier],
    ["return_loss", "Return pe packing / product ka nuqsan", "Packing and product lost on returns", -m.return_loss],
    ["lost_loss", "Gum / damage parcel", "Lost / damaged parcels", -m.lost_loss],
    ["ads", "Ads", "Ads", -x.ads],
    ["ads_tax", "Ads pe tax", "Tax on ads", -x.ads_tax],
    ["fee", "Delivered order fee", "Fee per delivered order", -m.fee],
    ["other", "Salary aur baqi kharcha", "Salary and other expenses", -x.other],
  ];
}
