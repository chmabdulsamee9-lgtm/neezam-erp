/* eslint-disable react-refresh/only-export-components */
// Small shared pieces of the Profit / Loss page.

export const rs = (n) => {
  if (n == null || !Number.isFinite(Number(n))) return "—";
  const v = Math.round(Number(n));
  return `${v < 0 ? "-" : ""}Rs ${Math.abs(v).toLocaleString("en-PK")}`;
};
/** a number in a table (the page is in rupees): no "Rs", so the columns stay narrow */
export const num = (n) => rs(n).replace("Rs ", "");
export const pct = (n) => (n == null || !Number.isFinite(n) ? "—" : `${Math.round(n * 100)}%`);
export const tone = (n) => (Math.round(n) < 0 ? "neg" : Math.round(n) > 0 ? "pos" : "");
const fmt = (d, o) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { timeZone: "UTC", ...o });
export const dayName = (d) => (d ? fmt(d, { day: "numeric", month: "short" }) : "—");
export function periodName(kind, p) {
  if (kind === "month") return fmt(p.from, { month: "long", year: "numeric" });
  return `${p.from.slice(0, 7) === p.to.slice(0, 7) ? Number(p.from.slice(8)) : dayName(p.from)} - ${dayName(p.to)}`;
}
export const periodShort = (kind, p) => (kind === "month" ? fmt(p.from, { month: "short" }) : dayName(p.from));

/** a count and what part of another it is: "39  24%" */
export const Share = ({ n, of, title, low, hide = "hide-s" }) => <td className={`${hide} ${low ? "neg" : ""}`} title={title}>{n.toLocaleString("en-PK")}{of > 0 && <small className="pf-of">{pct(n / of)}</small>}</td>;

export const Money = ({ n, className = "" }) => <td className={`${tone(n ?? 0)} ${className}`}>{num(n)}</td>;

/** status -> name and colour, the same everywhere on the page */
export const STAGES = {
  pending: ["Confirm nahi hue", "Not confirmed yet", "var(--ne-muted)"],
  cancelled: ["Cancel", "Cancelled", "var(--ne-muted)"],
  approved: ["Confirm, book nahi hue", "Confirmed, not booked", "var(--ne-warning)"],
  courier_cancelled: ["Courier ne nahi uthaya", "Not picked up", "var(--ne-muted)"],
  transit: ["Raste mein", "On the way", "var(--ne-accent)"],
  late: ["Raste mein, 7+ din", "On the way, 7+ days", "var(--ne-warning)"],
  returning: ["Wapas aa rahe hain", "Coming back", "var(--ne-warning)"],
  delivered: ["Delivered", "Delivered", "var(--ne-success)"],
  returned: ["Returned", "Returned", "var(--ne-danger)"],
  lost: ["Gum / damage", "Lost / damaged", "var(--ne-danger)"],
};
