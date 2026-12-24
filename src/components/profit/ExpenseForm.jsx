/* eslint-disable react-refresh/only-export-components */
import { useMemo, useState } from "react";
import { ruleAmount, periodOf } from "../../lib/profitCalc";
import { rs, dayName, periodName } from "./bits";

// Add or change an expense (user 2026-12-24): what it is taken on (each delivered or booked order, % of the ads, or one amount) and for
// which orders (always, a month, some days, order numbers). Kept in profit_expenses, counted in lib/profitCalc.js.

const NAMES = [["Salary", "Salary", "total"], ["Rent", "Rent", "total"], ["Ads tax", "Ads tax", "ads"], ["Advertiser fee", "Advertiser fee", "delivered"], ["Packing", "Packing", "booked"]];
export const PER = {
  delivered: ["Har delivered order pe", "Each delivered order", "Sirf jo parcel deliver ho jaye", "Only parcels that are delivered"],
  booked: ["Har booked order pe", "Each booked order", "Courier pe book hote hi, return ho to bhi", "As soon as it is booked, also when it comes back"],
  ads: ["Ads ke kharche pe %", "% of ad spend", "Maslan Meta ads ka tax", "For example the tax on Meta ads"],
  total: ["Ek raqam", "One amount", "Salary, rent ya koi aur kharcha", "Salary, rent or any other cost"],
};
const WHEN = { always: ["Hamesha", "Always"], day: ["Ek din", "One day"], month: ["Ek mahina", "One month"], monthly: ["Har mahine", "Every month"], dates: ["Tareekh se tareekh", "From day to day"], orders: ["Order number se", "By order number"] };
const CHOICES = { total: ["month", "monthly", "day", "dates", "orders"], delivered: ["always", "month", "dates", "orders"], booked: ["always", "month", "dates", "orders"], ads: ["always", "month", "dates"] };

const whenOf = (r) => {
  if (r.from_no != null) return "orders";
  if (r.monthly) return "monthly";
  if (!r.from_day && !r.to_day) return "always";
  if (r.per === "total" && r.from_day === r.to_day) return "day";
  if (r.from_day) { const m = periodOf("month", r.from_day); if (m.from === r.from_day && m.to === r.to_day) return "month"; }
  return "dates";
};
/** "Dec 2026", "from 1 Dec", "orders 1001 - 1100" */
export function whenText(r, L) {
  const w = whenOf(r), y = (d) => `${dayName(d)} ${d.slice(0, 4)}`;
  if (w === "orders") return L(`Order ${r.from_no} se ${r.to_no}`, `Orders ${r.from_no} to ${r.to_no}`);
  if (w === "always") return L("Hamesha", "Always");
  if (w === "month") return periodName("month", { from: r.from_day });
  if (w === "monthly") return `${L("Har mahine", "Every month")}, ${periodName("month", { from: r.from_day })} ${L("se", "on")}${r.to_day ? ` ${periodName("month", { from: r.to_day })} ${L("tak", "(last)")}` : ""}`;
  if (w === "day") return y(r.from_day);
  if (!r.to_day) return L(`${y(r.from_day)} se aage`, `From ${y(r.from_day)}`);
  if (!r.from_day) return L(`${y(r.to_day)} tak`, `Until ${y(r.to_day)}`);
  return L(`${y(r.from_day)} se ${y(r.to_day)}`, `${y(r.from_day)} to ${y(r.to_day)}`);
}
export const amountText = (r) => (r.unit === "pct" ? `${Number(r.amount)}%` : rs(r.amount));

export default function ExpenseForm({ p, s, name: period, rule, onSave, onClose, L }) {
  const [f, setF] = useState(() => (rule
    ? { ...rule, amount: String(Number(rule.amount)), when: whenOf(rule), month: (rule.from_day || p.today).slice(0, 7), last: rule.monthly && rule.to_day ? rule.to_day.slice(0, 7) : "", from: rule.from_day || "", to: rule.to_day || "", a: rule.from_no ?? "", z: rule.to_no ?? "" }
    : { name: "", per: "delivered", unit: "rs", amount: "", when: "always", month: p.today.slice(0, 7), last: "", from: p.today, to: "", a: "", z: "" }));
  const [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const set = (o) => { setErr(""); setF((x) => ({ ...x, ...o })); };
  const setPer = (per, more = {}) => set({ ...more, per, unit: per === "ads" ? "pct" : per === "total" ? "rs" : f.unit, when: CHOICES[per].includes(f.when) ? f.when : CHOICES[per][0] });
  const body = useMemo(() => {
    const m = (x) => periodOf("month", `${x}-01`), days = { from_day: null, to_day: null, from_no: null, to_no: null, monthly: false }, num = (v) => (v === "" ? null : Number(v));
    if (f.when === "month" && f.month) Object.assign(days, { from_day: m(f.month).from, to_day: m(f.month).to });
    if (f.when === "monthly" && f.month) Object.assign(days, { from_day: m(f.month).from, to_day: f.last ? m(f.last).to : null, monthly: true });
    if (f.when === "day") Object.assign(days, { from_day: f.from || null, to_day: f.from || null });
    if (f.when === "dates") Object.assign(days, { from_day: f.from || null, to_day: f.to || null });
    if (f.when === "orders") Object.assign(days, { from_no: num(f.a), to_no: num(f.z) });
    return { name: f.name.trim(), per: f.per, unit: f.per === "ads" ? "pct" : f.per === "total" ? "rs" : f.unit, amount: Number(f.amount) || 0, ...days };
  }, [f]);
  const ready = body.amount > 0 && (f.when === "always" || (f.when === "orders" ? body.from_no != null && body.to_no != null && body.from_no <= body.to_no : (body.from_day || (f.when === "dates" && f.per !== "total" && body.to_day)) && (f.when !== "dates" || f.per !== "total" || body.to_day) && !(body.from_day && body.to_day && body.from_day > body.to_day)));
  const now = ready ? ruleAmount(p, body, s.orders, s.from, s.to, s.by) : null;
  const save = async (e) => {
    e.preventDefault();
    if (!body.name) return setErr(L("Kharche ka naam likhein", "Give the expense a name"));
    if (!ready) return setErr(L("Raqam aur kab wala hissa poora karein", "Fill in the amount and when it counts"));
    setBusy(true);
    const r = await onSave({ ...body, ...(rule ? { id: rule.id } : {}) });
    setBusy(false);
    if (r) setErr(r);
  };
  const pct = f.per === "ads" || (f.per !== "total" && f.unit === "pct");
  const seg = (label, list, value, pick) => <div className="pf-seg small" role="group" aria-label={label}>{list.map(([k, t]) => <button key={k} type="button" aria-pressed={value === k} onClick={() => pick(k)}>{t}</button>)}</div>;
  const field = (label, k, type, more = {}) => <label>{label}<input type={type} value={f[k]} onChange={(e) => set({ [k]: type === "text" ? e.target.value.replace(/\D/g, "") : e.target.value })} {...more} /></label>;
  return (
    <div className="pf-modal" role="dialog" aria-modal="true" aria-label={L("Kharcha", "Expense")} onKeyDown={(e) => e.key === "Escape" && onClose()}>
      <form className="pf-exp" onSubmit={save}>
        <h2>{rule ? L("Kharcha badlein", "Change the expense") : L("Kharcha add karein", "Add expense")}</h2>
        <label>{L("Naam", "Name")}<input autoFocus maxLength={80} value={f.name} placeholder={L("Maslan Salary, Rent, Ads tax", "For example Salary, Rent, Ads tax")} onChange={(e) => set({ name: e.target.value })} /></label>
        {!rule && <div className="pf-chips">{NAMES.map(([k, t, per]) => <button key={k} type="button" aria-pressed={f.name === t} onClick={() => setPer(per, { name: t })}>{t}</button>)}</div>}
        <fieldset><legend>{L("Kis pe lagega", "What it is taken on")}</legend>
          <div className="pf-per">{Object.entries(PER).map(([k, [ur, en, nur, nen]]) => <button key={k} type="button" aria-pressed={f.per === k} onClick={() => setPer(k)}><b>{L(ur, en)}</b><small>{L(nur, nen)}</small></button>)}</div>
        </fieldset>
        <div className="pf-line">
          <label>{pct ? L("Kitne %", "Percent") : f.when === "monthly" ? L("Har mahine ki raqam (Rs)", "Amount per month (Rs)") : L("Raqam (Rs)", "Amount (Rs)")}<input inputMode="decimal" value={f.amount} placeholder="0" onChange={(e) => set({ amount: e.target.value.replace(/[^\d.]/g, "") })} /></label>
          {(f.per === "delivered" || f.per === "booked") && seg(L("Rs ya %", "Rs or %"), [["rs", "Rs"], ["pct", L("COD ka %", "% of COD")]], f.unit, (unit) => set({ unit }))}
        </div>
        <fieldset><legend>{L("Kab ya kin orders pe", "When, or on which orders")}</legend>
          {seg(L("Kab", "When"), CHOICES[f.per].map((k) => [k, L(...WHEN[k])]), f.when, (when) => set({ when }))}
          <div className="pf-line">
            {(f.when === "month" || f.when === "monthly") && field(f.when === "month" ? L("Mahina", "Month") : L("Is mahine se", "From this month"), "month", "month")}
            {f.when === "monthly" && field(L("Is mahine tak (khali = chalta rahe)", "Until (empty = goes on)"), "last", "month")}
            {f.when === "day" && field(L("Tareekh", "Date"), "from", "date")}
            {f.when === "dates" && <>{field(L("Is tareekh se", "From"), "from", "date")}{field(f.per === "total" ? L("Is tareekh tak", "To") : L("Is tareekh tak (khali = aage bhi)", "To (empty = goes on)"), "to", "date")}</>}
            {f.when === "orders" && <>{field(L("Is order number se", "From order number"), "a", "text", { inputMode: "numeric", placeholder: "1001" })}{field(L("Is order number tak", "To order number"), "z", "text", { inputMode: "numeric", placeholder: "1100" })}</>}
          </div>
        </fieldset>
        <div className="pf-preview" aria-live="polite">{now == null ? L("Raqam aur kab wala hissa poora karein to yahan dikhega ke is period mein kitna katega.", "Fill in the amount and when it counts to see what it takes in this period.") : <>{period}: <b>{rs(now)}</b> {L("katega", "will be taken off")}</>}</div>
        {err && <p role="alert">{err}</p>}
        <div className="pf-line"><button type="submit" className="pf-btn primary" disabled={busy}>{busy ? L("Save ho raha hai...", "Saving...") : L("Save karein", "Save")}</button><button type="button" className="pf-btn" onClick={onClose}>{L("Band karein", "Close")}</button></div>
      </form>
    </div>
  );
}
