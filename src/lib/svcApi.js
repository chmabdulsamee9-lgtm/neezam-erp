import { nexApi } from "./nexApi";

/** POST to the worker's /svc routes (worker services.js): Neezi Ads and CS Support. Never throws: { error } on failure. */
export const svcApi = (path, body = {}) => nexApi(path, body, "svc");

export const SERVICE = {
  ads: { name: "Neezi Ads", icon: "megaphone", per: "delivered order", when: "Deliver hua" },
  cs: { name: "CS Support", icon: "phone", per: "booked order", when: "Book hua" },
};
export const money = (v) => `Rs ${(Math.round((Number(v) || 0) * 100) / 100).toLocaleString("en-PK")}`;
export const day = (iso) => (iso ? new Date(iso).toLocaleDateString("en-GB", { timeZone: "Asia/Karachi", day: "numeric", month: "short", year: "numeric" }) : "-");
export const today = () => new Date(Date.now() + 5 * 3600000).toISOString().slice(0, 10);
/** "Rs 2,000 tak" / "Rs 2,001 se 3,999" / "Rs 4,000 ya zyada" */
export const slabLabel = (slabs, i) => {
  const n = (v) => Number(v).toLocaleString("en-PK");
  const from = i ? Number(slabs[i - 1].upto) + 1 : 0, upto = slabs[i].upto;
  if (upto === null) return i ? `Rs ${n(from)} ya zyada` : "Har order";
  return i ? `Rs ${n(from)} se ${n(upto)}` : `Rs ${n(upto)} tak`;
};

/** a brand's account as [label, value, colour] tiles */
export const balanceTiles = (service, b) => [
  [service === "ads" ? "Delivered orders" : "Booked orders", Number(b?.orders || 0).toLocaleString("en-PK")],
  ["Kul fee", money(b?.charged)],
  ["NeX se kati", money(b?.paid_nex)],
  ["Direct transfer", money(b?.paid_direct)],
  ...(b?.due === undefined ? [] : [["Abhi dena hai", money(b.due), Number(b.due) > 0 ? "var(--ne-danger)" : "var(--ne-success)"]]),
  Number(b?.balance) < 0 ? ["Advance", money(-b.balance), "var(--ne-success)"] : ["Overall balance", money(b?.balance), Number(b?.balance) > 0 ? "var(--ne-warning)" : "var(--ne-success)"],
];
export const payWay = (p) => (p.method === "nex" && !p.nex_statements ? "NeX payment se (pehle)" : p.method === "nex" ? `NeX statement ${p.nex_statements ? `${day(p.nex_statements.period_start)} - ${day(p.nex_statements.period_end)}` : ""}` : "Direct transfer");
