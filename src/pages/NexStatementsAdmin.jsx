// Master Dashboard › NeX › Statements (eNeezam owner): every NeX brand's statement for one DEX cycle. Save it, change any
// row (the merchant's NeX Statement shows the same rows), check it against the courier's file, mark it verified and
// release the payment. Data: worker nex-statements.js /nex-st/admin/*.
import { useCallback, useEffect, useMemo, useState } from "react";
import Icon from "../components/Icon";
import { nexStApi } from "../lib/nexApi";
import { buildCsvFromRows, downloadCsv } from "../utils/csvExport";

const card = { background: "var(--ne-surface-2)", border: "1px solid var(--ne-border)", borderRadius: 14, padding: 18 };
const input = { padding: "6px 8px", borderRadius: 8, border: "1px solid var(--ne-border)", background: "var(--ne-surface)", color: "var(--ne-text)", fontSize: 12.5, boxSizing: "border-box" };
const changed = { borderColor: "var(--ne-warning)", background: "color-mix(in srgb, var(--ne-warning) 10%, var(--ne-surface))" };
const cell = { ...input, padding: "3px 5px", borderRadius: 6, fontSize: 11.5, width: 74 };
const btn = (primary, danger) => ({ background: primary ? "var(--ne-grad)" : "transparent", color: primary ? "#fff" : danger ? "var(--ne-danger)" : "var(--ne-text)", border: primary ? "none" : `1px solid ${danger ? "var(--ne-danger)" : "var(--ne-border)"}`, borderRadius: 9, padding: "7px 12px", fontSize: 12, fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap" });
const muted = { color: "var(--ne-muted)", fontSize: 12.5 };
const th = { padding: "6px 6px", textAlign: "left", fontSize: 10.5, color: "var(--ne-muted)", textTransform: "uppercase", whiteSpace: "nowrap", borderBottom: "1px solid var(--ne-border)", position: "sticky", top: 0, background: "var(--ne-surface-2)" };
const td = { padding: "4px 6px", fontSize: 12, whiteSpace: "nowrap", borderBottom: "1px solid var(--ne-border)" };
const money = (n) => `Rs. ${(Number(n) || 0).toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
const STATUS = { draft: ["Draft (merchant ko abhi nahi dikhti)", "var(--ne-warning)"], verified: ["Verified", "var(--ne-accent)"], released: ["Paid", "var(--ne-success)"] };
const VERIFY = { ok: ["Match", "var(--ne-success)"], mismatch: ["Farq", "var(--ne-danger)"], missing: ["File mein nahi", "var(--ne-warning)"] };

// the DEX cycles (Mon–Wed, Thu–Sun, PKT), same as the worker's getDexStatementPeriod()
const PKT = 5 * 3600 * 1000;
const dayStr = (d) => new Date(d.getTime() + PKT).toISOString().slice(0, 10);
function cycleOf(date) {
  const pkt = new Date(date.getTime() + PKT);
  const mon = (pkt.getUTCDay() + 6) % 7;
  const mid = Date.UTC(pkt.getUTCFullYear(), pkt.getUTCMonth(), pkt.getUTCDate()) - PKT;
  const [off, len] = mon <= 2 ? [-mon, 3] : [-(mon - 3), 4];
  const start = new Date(mid + off * 86400000);
  const end = new Date(start.getTime() + len * 86400000);
  return { from: dayStr(start), to: dayStr(new Date(end.getTime() - 1)), start };
}
const showDay = (s) => new Date(`${s}T12:00:00Z`).toLocaleDateString("en-PK", { day: "2-digit", month: "short", year: "numeric" });

// ---------- courier file (DEX export / payment sheet, .xlsx or .csv) ----------
const text = (v) => {
  if (v == null) return "";
  if (typeof v === "object") {
    if (v.richText) return v.richText.map((r) => r.text).join("");
    if (v.text) return String(v.text);
    if (v.result != null) return String(v.result);
    if (v instanceof Date) return v.toISOString();
  }
  return String(v);
};
async function readSheet(file) {
  if (/\.csv$/i.test(file.name)) {
    const Papa = (await import("papaparse")).default;
    const res = Papa.parse(await file.text(), { skipEmptyLines: true });
    const [head = [], ...rows] = res.data;
    return { headers: head.map((h) => String(h).trim()), rows };
  }
  const { default: ExcelJS } = await import("exceljs");
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await file.arrayBuffer());
  const sheet = wb.worksheets[0];
  if (!sheet) return { headers: [], rows: [] };
  // the header row is the first row that names a tracking column (some sheets have a title above it)
  let headRow = 1;
  for (let r = 1; r <= Math.min(10, sheet.rowCount); r++) {
    const vals = (sheet.getRow(r).values || []).map(text).join(" ").toLowerCase();
    if (/tracking|consignment|\bcn\b/.test(vals)) { headRow = r; break; }
  }
  const headers = [];
  sheet.getRow(headRow).eachCell({ includeEmpty: true }, (c, i) => { headers[i - 1] = text(c.value).trim(); });
  const rows = [];
  sheet.eachRow((row, i) => {
    if (i <= headRow) return;
    const r = [];
    row.eachCell({ includeEmpty: true }, (c, j) => { r[j - 1] = text(c.value).trim(); });
    rows.push(r);
  });
  return { headers, rows };
}
const guess = (headers, re, not) => headers.findIndex((h) => re.test(h.toLowerCase()) && !(not && not.test(h.toLowerCase())));
const num = (v) => { const x = Number(String(v ?? "").replace(/[^0-9.-]/g, "")); return String(v ?? "").trim() === "" || !Number.isFinite(x) ? null : x; };

function CourierFile({ period, onDone }) {
  const [sheet, setSheet] = useState(null);
  const [cols, setCols] = useState({ tracking: -1, status: -1, cod: -1, weight: -1, shipping: -1, vat: -1, fuel: -1, payable: -1, charges: -1 });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const pick = async (file) => {
    if (!file) return;
    setMsg(""); setSheet(null);
    try {
      const s = await readSheet(file);
      if (!s.rows.length) { setMsg("File mein koi row nahi mili."); return; }
      setSheet({ ...s, name: file.name });
      // DEX statement file: Tracking No., Final Status, COD Amount, Billing Weight, Shipping Fee, ShippingFee VAT,
      // Fuel Surcharge, Return Shipping Fee / Failed Delivery Fee / COD Surcharge Fee, Payable Amount
      const st = guess(s.headers, /final status$/) >= 0 ? guess(s.headers, /final status$/) : guess(s.headers, /status/, /time|date|oms|reason/);
      setCols({
        tracking: guess(s.headers, /^tracking|tracking no|consignment|\bcn\b/, /original/),
        status: st >= 0 ? st : guess(s.headers, /status/),
        cod: guess(s.headers, /cod amount|^cod$|collect/, /surcharge|charge|fee/),
        weight: guess(s.headers, /billing weight/) >= 0 ? guess(s.headers, /billing weight/) : guess(s.headers, /weight/),
        shipping: guess(s.headers, /shipping fee/, /paid|return|vat/),
        vat: guess(s.headers, /vat/),
        fuel: guess(s.headers, /fuel/),
        payable: guess(s.headers, /payable/),
        charges: -1,
      });
    } catch (e) { setMsg(`File parhi nahi ja saki: ${e.message}`); }
  };
  const run = async () => {
    if (cols.tracking < 0) { setMsg("Tracking number wala column chunein."); return; }
    // a return's fee ("Return Shipping Fee" / "Failed Delivery Fee") is its shipping fee (user 2026-12-12): it goes in the
    // shipping column (its VAT is in the VAT column already); the COD surcharge counts as DEX's other charges
    const returnCols = sheet.headers.map((h, i) => (/return shipping|failed delivery/i.test(h || "") ? i : -1)).filter((i) => i >= 0);
    const otherCols = sheet.headers.map((h, i) => (/cod surcharge/i.test(h || "") ? i : -1)).filter((i) => i >= 0);
    // income / sales tax DEX itself took in the file: kept per parcel and shown as a payment difference by itself
    const taxCols = sheet.headers.map((h, i) => (/^(income|sales) tax$/i.test((h || "").trim()) ? i : -1)).filter((i) => i >= 0);
    const at = (r, k) => (cols[k] >= 0 ? num(r[cols[k]]) : null);
    // DEX sometimes moves a parcel to a new tracking number; the old one (what eNeezam booked) is in "Original TrackingNumber"
    const origCol = sheet.headers.findIndex((h) => /original\s*tracking/i.test(h || ""));
    const dateCol = sheet.headers.findIndex((h) => /final status date/i.test(h || ""));
    const rows = sheet.rows.map((r) => {
      const others = otherCols.map((i) => num(r[i])).filter((x) => x !== null);
      return {
        tracking: String(r[cols.tracking] || "").trim(),
        original_tracking: origCol >= 0 ? String(r[origCol] || "").trim() : "",
        date: dateCol >= 0 ? String(r[dateCol] || "").trim() : "",
        status: cols.status >= 0 ? r[cols.status] || "" : "",
        cod: at(r, "cod"), weight: cols.weight >= 0 ? r[cols.weight] || "" : "",
        shipping: (() => { const sh = at(r, "shipping"), rf = returnCols.map((i) => num(r[i])).filter((x) => x !== null); return sh === null && !rf.length ? null : Math.abs(sh || 0) + rf.reduce((a, b) => a + Math.abs(b), 0); })(),
        vat: at(r, "vat"), fuel: at(r, "fuel"), payable: at(r, "payable"),
        other: others.length ? others.reduce((a, b) => a + Math.abs(b), 0) : null,
        tax: (() => { const tx = taxCols.map((i) => num(r[i])).filter((x) => x !== null); return tx.length ? tx.reduce((a, b) => a + Math.abs(b), 0) : null; })(),
        charges: at(r, "charges"),
      };
    }).filter((r) => /\d/.test(r.tracking));
    setBusy(true); setMsg("");
    const d = await nexStApi("verify", { period_start: period, rows });
    setBusy(false);
    if (d.error) { setMsg(d.error); return; }
    setMsg(`Check ho gaya (${rows.length} parcels file mein): ${d.matched} match, ${d.mismatch} mein farq, ${d.missing} courier file mein nahi.${d.added_from_file ? ` ${d.added_from_file} parcel sirf DEX file mein the: ab is cycle mein dikh rahe hain ("DEX file se"). Brand ki statement Save / "Naye parcels" karein to yeh is statement mein aa jayenge aur doosri (unpaid) statement se nikal jayenge.` : ""}${d.not_in_statement_count ? ` File ke ${d.not_in_statement_count} parcel eNeezam mein NeX ke kisi order se nahi mile.` : ""}`);
    onDone(d.view);
  };
  const sel = (k, label) => (
    <label style={{ ...muted, display: "grid", gap: 3 }}>{label}
      <select style={input} value={cols[k]} onChange={(e) => setCols({ ...cols, [k]: Number(e.target.value) })}>
        <option value={-1}>—</option>
        {sheet.headers.map((h, i) => <option key={i} value={i}>{h || `Column ${i + 1}`}</option>)}
      </select>
    </label>
  );
  return (
    <div style={{ border: "1px dashed var(--ne-border)", borderRadius: 10, padding: 12, display: "grid", gap: 8 }}>
      <b style={{ fontSize: 13 }}>Courier se check</b>
      <span style={muted}>DEX ki is cycle ki statement file (Export Orders, Excel ya CSV) daalein. Har parcel tracking number se milega: status, COD aur DEX ka rate (default NeX rate card se) check hoga, billing weight (kg) aur DEX ke charges save honge taake farq nazar aaye. Income aur sales tax hum khud lagate hain.</span>
      <input type="file" accept=".xlsx,.csv" onChange={(e) => pick(e.target.files?.[0])} />
      {sheet && (
        <>
          <span style={muted}>{sheet.name}: {sheet.rows.length} rows. Columns theek hain to Check karein.</span>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(160px,1fr))", gap: 8 }}>
            {sel("tracking", "Tracking number")}{sel("status", "Status")}{sel("cod", "COD amount")}{sel("weight", "Billing weight")}
            {sel("shipping", "Shipping fee")}{sel("vat", "VAT")}{sel("fuel", "Fuel")}{sel("payable", "Payable")}
          </div>
          <div><button style={btn(true)} disabled={busy} onClick={run}>{busy ? "Check ho raha hai..." : "Check karein"}</button></div>
        </>
      )}
      {msg && <span style={{ fontSize: 12.5 }}>{msg}</span>}
    </div>
  );
}

// ---------- "Copy details": the brand's payable and its payout account (NeX KYC), one per line ----------
function CopyDetails({ b, amount }) {
  const [done, setDone] = useState("");
  const k = b.bank;
  const ok = Boolean(k && (k.iban || k.account_number));
  const copy = async () => {
    const text = [
      `Payable amount: ${money(amount)}`,
      `Account title: ${k.account_title || "-"}`,
      `IBAN: ${k.iban || k.account_number || "-"}`,
      `Bank name: ${k.bank_name || "-"}`,
    ].join("\n");
    try { await navigator.clipboard.writeText(text); setDone("Copied ✓"); } catch { setDone("Copy nahi hua"); }
    setTimeout(() => setDone(""), 1800);
  };
  return (
    <button type="button" style={{ ...btn(false), padding: "3px 8px", fontSize: 11, opacity: ok ? 1 : 0.5, cursor: ok ? "pointer" : "not-allowed" }} disabled={!ok}
      title={ok ? "Payable amount, account title, IBAN aur bank name copy karein" : "Is brand ki NeX KYC mein bank details nahi hain"} onClick={copy}>
      {done || "Copy details"}
    </button>
  );
}

// ---------- one brand's statement controls ----------
/** one brand's Neezi Ads / CS charges on a cycle: { ads, cs, net, rest }; rest = more than this payment, left for the next */
function brandFees(b, payable, running) {
  const n = (v) => Number(v) || 0, due = b.fees_due || {}, left = Math.max(0, payable);
  let ads, cs;
  if (b.statement?.status === "released") {
    ads = n(b.fees_paid?.ads); cs = n(b.fees_paid?.cs);
    return { ads, cs, rest: 0, net: Math.round((payable - n(b.statement.service_fee)) * 100) / 100 };
  }
  if (running) {
    const soFar = (k) => n(b.fees_running?.[k]) + (b.fees_elsewhere ? 0 : n(due[k]));
    ads = soFar("ads"); cs = soFar("cs");
  } else { ads = Math.min(n(due.ads), left); cs = Math.min(n(due.cs), left - ads); }
  const held = Math.min(ads + cs, left);
  return { ads, cs, rest: ads + cs - held, net: Math.round((payable - held) * 100) / 100 };
}

function BrandRow({ b, period, running, reload, setMsg, unsaved = 0 }) {
  const st = b.statement;
  const [open, setOpen] = useState(null); // "release" | "fuel"
  const [form, setForm] = useState({});
  const [busy, setBusy] = useState(false);
  const call = async (path, body, ok) => {
    setBusy(true);
    const d = await nexStApi(path, body);
    setBusy(false);
    setMsg(d.error || ok);
    if (!d.error) { setOpen(null); reload(); }
  };
  const [label, color] = st ? STATUS[st.status] : ["Save nahi hui (andaza)", "var(--ne-muted)"];
  const t = b.totals;
  // Neezi Ads / CS Support fees this brand owes up to the cycle's end, held back from this payment (never more than it)
  const due = b.fees_due || {};
  const feeLeft = Math.max(0, Math.round(t.payable * 100) / 100);
  const adsFee = Math.min(Number(due.ads) || 0, feeLeft);
  const startFees = { ads: adsFee, cs: Math.min(Number(due.cs) || 0, Math.round((feeLeft - adsFee) * 100) / 100) };
  // typed fees above what is owed or above the payment itself: the worker refuses them, so the button waits
  const typedFees = (Number(form.fees?.ads) || 0) + (Number(form.fees?.cs) || 0);
  const feeTooBig = typedFees > 0 && (typedFees > t.payable + 0.001 || ["ads", "cs"].some((k) => (Number(form.fees?.[k]) || 0) > (Number(due[k]) || 0) + 0.001));
  const startPay = Math.round((t.payable - startFees.ads - startFees.cs) * 100) / 100;
  // the Ads and CS columns: taken (paid), so far (cycle still running), else what this payment will be cut by
  const shown = brandFees(b, t.payable, running);
  const { net: netPay, rest: feeRest } = shown;
  const setFee = (k, v) => {
    const fees = { ...form.fees, [k]: v };
    setForm({ ...form, fees, paid_amount: Math.round((t.payable - (Number(fees.ads) || 0) - (Number(fees.cs) || 0)) * 100) / 100 });
  };
  const has = Boolean(st) || t.count > 0;
  const est = st ? {} : { color: "var(--ne-muted)", fontStyle: "italic" };
  return (
    <>
      <tr>
        <td style={{ ...td, fontWeight: 700 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span>{b.brand_name || "-"}</span>
            <CopyDetails b={b} amount={has ? netPay : null} />
          </div>
        </td>
        <td style={{ ...td, ...est }}>{has ? `${t.count} (${t.delivered} D / ${t.returned} R)` : "-"}</td>
        <td style={{ ...td, ...est }}>{has ? money(t.cod) : "-"}</td>
        <td style={{ ...td, ...est }}>{has ? money(t.shipping) : "-"}</td>
        <td style={{ ...td, ...est }}>{has ? `${money(t.fuel)}${st?.fuel_pct != null ? ` (${st.fuel_pct}%)` : ""}` : "-"}</td>
        <td style={{ ...td, ...est }}>{has ? money(t.vat + t.income_tax + t.sales_tax) : "-"}</td>
        <td style={{ ...td, fontWeight: 700, ...est, color: t.payable >= 0 ? "var(--ne-success)" : "var(--ne-danger)" }}>{has ? money(t.payable) : "-"}</td>
        {["ads", "cs"].map((k) => <td key={k} style={{ ...td, ...est, ...(shown[k] > 0 ? { color: "var(--ne-danger)" } : {}) }}>{shown[k] > 0 ? `−${money(shown[k])}` : "-"}</td>)}
        <td style={{ ...td, fontWeight: 700, ...est, color: netPay >= 0 ? "var(--ne-success)" : "var(--ne-danger)" }}>{has ? money(netPay) : "-"}{feeRest > 0.004 && <div style={{ ...muted, fontWeight: 400, fontSize: 11 }}>{money(feeRest)} agli payment se</div>}</td>
        <td style={td}>{st ? <span>{t.courier_rows > 0 && <span style={{ ...muted, fontSize: 11 }}>DEX {money(t.dex_cost ?? t.courier_charges)} · farq <b style={{ color: t.margin >= 0 ? "var(--ne-success)" : "var(--ne-danger)" }}>{money(t.margin)}</b><br /></span>}<span style={{ color: "var(--ne-success)" }}>{b.checked}✓</span> {b.mismatched > 0 && <span style={{ color: "var(--ne-danger)" }}>{b.mismatched}✗</span>} {b.missing > 0 && <span style={{ color: "var(--ne-warning)" }}>{b.missing}?</span>}</span> : "-"}</td>
        <td style={{ ...td, color, fontWeight: 700 }}>{label}{st?.status === "released" && <div style={{ ...muted, fontWeight: 400, fontSize: 11 }}>{money(st.paid_amount)} · {st.payment_ref} · {st.paid_on}</div>}</td>
        <td style={td}>
          <div style={{ display: "flex", gap: 5 }}>
            {!st && <button style={btn(true)} disabled={busy} title="Yeh rows save ho jayengi: phir aap edit, courier se check aur payment release kar sakte hain, aur merchant ko yahi statement dikhegi" onClick={() => call("generate", { period_start: period, store_id: b.store_id }, `${b.brand_name} ki statement ban gayi. Ab rows edit karein, courier file se check karein, phir Verified aur Payment release.`)}>Statement banayein</button>}
            {st && st.status !== "released" && <button style={btn(b.pending_from_file > 0)} disabled={busy} title="Is cycle ke naye NeX parcels add karein (purani rows aur edits wese hi rehti hain). DEX file wale parcels doosri unpaid statement se nikal kar yahan aa jate hain." onClick={() => call("generate", { period_start: period, store_id: b.store_id }, "Naye parcels add ho gaye.")}>Naye parcels{b.pending_from_file > 0 ? ` (${b.pending_from_file} file se)` : ""}</button>}
            {st && st.status !== "released" && <button style={btn(false)} onClick={() => { setForm({ fuel_pct: st.fuel_pct ?? "", note: st.note || "" }); setOpen(open === "fuel" ? null : "fuel"); }}>Fuel % / note</button>}
            {st?.status === "draft" && <button style={btn(true)} disabled={busy} onClick={() => (unsaved === 0 || window.confirm(`${b.brand_name} ki ${unsaved} rows badli hain lekin save nahi hui. Unke baghair Verified karein?`)) && (b.mismatched + b.missing === 0 || window.confirm(`${b.mismatched + b.missing} parcels courier se match nahi hue. Phir bhi Verified karein?`)) && call("status", { statement_id: st.id, action: "verify" }, "Verified.")}>Verified</button>}
            {st?.status === "verified" && <button style={btn(true)} onClick={() => { setForm({ fees: startFees, paid_amount: startPay, paid_on: dayStr(new Date()), payment_ref: "" }); setOpen(open === "release" ? null : "release"); }}>Mark as paid</button>}
            {st && st.status !== "draft" && <button style={btn(false, true)} disabled={busy} onClick={() => window.confirm(st.status === "released" ? "Payment release wapas lein? Statement dobara Draft ho jayegi (paise wapas nahi aate, sirf record)." : "Dobara Draft karein?") && call("status", { statement_id: st.id, action: "reopen" }, "Statement dobara Draft hai.")}>{st.status === "released" ? "Paid wapas" : "Draft"}</button>}
          </div>
        </td>
      </tr>
      {open === "fuel" && (
        <tr><td colSpan={13} style={{ ...td, whiteSpace: "normal", background: "var(--ne-surface)" }}>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "end" }}>
            <label style={{ ...muted, display: "grid", gap: 3 }}>Fuel % (is statement ki har row par; khaali = rate card wala)
              <input style={{ ...input, width: 120 }} type="number" min="0" max="100" step="0.01" value={form.fuel_pct} onChange={(e) => setForm({ ...form, fuel_pct: e.target.value })} />
            </label>
            <label style={{ ...muted, display: "grid", gap: 3, flex: 1, minWidth: 200 }}>Note (merchant ko dikhega)
              <input style={input} maxLength={500} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
            </label>
            <button style={btn(true)} disabled={busy} onClick={() => call("statement-save", { statement_id: st.id, note: form.note, ...(String(form.fuel_pct).trim() !== "" ? { fuel_pct: Number(form.fuel_pct) } : {}) }, "Save ho gaya: fuel aur VAT har row par dobara hisaab hue.")}>Save</button>
            <button style={btn(false)} disabled={busy} title="Courier file ka billing weight har row par lagayein: shipping is merchant ke NeX rate card se dobara banegi" onClick={() => window.confirm("Courier file ka billing weight har row par lagayein? Shipping, fuel aur VAT merchant ke rate card se dobara banenge.") && call("statement-save", { statement_id: st.id, apply_billing_weight: true }, "Billing weight lag gaya, charges dobara hisaab hue.")}>Courier weight lagayein</button>
          </div>
        </td></tr>
      )}
      {open === "release" && (
        <tr><td colSpan={13} style={{ ...td, whiteSpace: "normal", background: "var(--ne-surface)" }}>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "end" }}>
            <span style={{ ...muted, width: "100%" }}>Pehle merchant ke bank (KYC wala account) mein payment khud bhejein, phir yahan record karein. Merchant ko apni NeX Statement mein "Payment released" aur reference dikhega.</span>
            {[["ads", "Neezi Ads fee"], ["cs", "CS Support fee"]].filter(([k]) => Number(due[k]) > 0).map(([k, l]) => (
              <label key={k} style={{ ...muted, display: "grid", gap: 3 }} title="Is payment se katega aur service ke hisab mein likha jayega. 0 = is dafa na kaatein">{l} (baqi {money(due[k])})<input style={{ ...input, width: 130 }} type="number" min="0" max={due[k]} step="0.01" value={form.fees?.[k] ?? ""} onChange={(e) => setFee(k, e.target.value)} /></label>
            ))}
            <label style={{ ...muted, display: "grid", gap: 3 }}>Amount<input style={{ ...input, width: 130 }} type="number" step="0.01" value={form.paid_amount} onChange={(e) => setForm({ ...form, paid_amount: e.target.value })} /></label>
            <label style={{ ...muted, display: "grid", gap: 3 }}>Tareekh<input style={input} type="date" value={form.paid_on} onChange={(e) => setForm({ ...form, paid_on: e.target.value })} /></label>
            <label style={{ ...muted, display: "grid", gap: 3, flex: 1, minWidth: 180 }}>Transaction ID / reference<input style={input} maxLength={120} value={form.payment_ref} onChange={(e) => setForm({ ...form, payment_ref: e.target.value })} /></label>
            <button style={btn(true)} disabled={busy || !String(form.payment_ref).trim() || feeTooBig} onClick={() => call("status", { statement_id: st.id, action: "release", payment_ref: form.payment_ref, paid_on: form.paid_on, paid_amount: Number(form.paid_amount), service_fees: form.fees }, "Paid mark ho gaya. Merchant ko apni NeX Statement mein Paid aur reference dikhega.")}>Paid mark karein</button>
            {feeTooBig && <div style={{ color: "var(--ne-danger)", fontSize: 12, flexBasis: "100%" }}>Fee baqi raqam ya is payment se zyada hai.</div>}
          </div>
        </td></tr>
      )}
    </>
  );
}

// ---------- one editable row ----------
const NUMS = [["weight_kg", "kg", 52], ["cod_amount", "COD", 78], ["shipping_fee", "Shipping", 64], ["fuel_pct", "Fuel %", 52], ["fuel_adjustment", "Fuel", 60], ["vat_pct", "VAT %", 50], ["vat", "VAT", 60], ["income_tax", "Inc. tax", 60], ["sales_tax", "Sales tax", 60]];
// one row: changes stay on the screen (yellow) until Save (this row) or Save selected / Save all
const NUMS_REST = NUMS.filter(([f]) => f !== "weight_kg");
const stack = { display: "grid", gap: 3 };
function LineRow({ l, locked, draft, onEdit, onUndo, onSave, selected, onSelect, onDeleted, setMsg, fuelPct }) {
  const dirty = draft && Object.keys(draft).length > 0;
  const val = (f) => (draft && f in draft ? draft[f] : l[f] ?? "");
  const set = (f, v) => onEdit(l.id, f, v);
  const mark = (f) => (draft && f in draft ? changed : {});
  const txt = (field, w, extra = {}) => <input style={{ ...cell, width: w, ...extra, ...mark(field) }} disabled={locked} value={val(field)} onChange={(e) => set(field, e.target.value)} />;
  const v = l.verify_state && VERIFY[l.verify_state];
  const cost = dexCostOf(l, fuelPct), margin = marginOf(l, fuelPct);
  const fc = fileChecks(l);
  return (
    <tr title={l.id ? undefined : "Andaza: is brand ki statement abhi bani nahi. Upar 'Statement banayein' dabayein phir edit ho sakega."} style={{ background: dirty ? "color-mix(in srgb, var(--ne-warning) 12%, transparent)" : l.verify_state === "mismatch" ? "color-mix(in srgb, var(--ne-danger) 8%, transparent)" : undefined, opacity: l.id ? 1 : 0.7, verticalAlign: "top" }}>
      <td style={td}>{!locked && <input type="checkbox" checked={selected} onChange={(e) => onSelect(l.id, e.target.checked)} />}</td>
      <td style={td}><div style={stack}>
        <span style={{ ...muted, fontSize: 11 }}>{l.status_at ? new Date(l.status_at).toLocaleDateString("en-PK", { day: "2-digit", month: "short" }) : "-"}</span>
        {txt("brand_name", 105, { fontWeight: 700 })}
        {txt("order_no", 105)}
        {l.note && /DEX file se/.test(l.note) && <span style={{ fontSize: 10.5, fontWeight: 700, color: "var(--ne-accent)" }}>{l.note}{l.pending_add ? " · Naye parcels dabayein" : ""}</span>}
      </div></td>
      <td style={td}><div style={stack}>
        {txt("city", 120)}
        {txt("tracking_no", 120)}
        <select style={{ ...cell, width: 120, ...mark("status") }} disabled={locked} value={val("status")} onChange={(e) => set("status", e.target.value)}>
          <option>Delivered</option><option>Returned</option>
        </select>
      </div></td>
      <td style={td}><div style={stack}>
        <input title="Weight (kg) — badlein to shipping merchant ke rate card se" style={{ ...cell, width: 62, ...mark("weight_kg") }} type="number" min="0" step="0.01" disabled={locked} value={val("weight_kg")} onChange={(e) => set("weight_kg", e.target.value)} />
        {l.billing_weight_kg != null ? <FileVal label="DEX" unit="kg" {...fc.weight} /> : <span style={{ ...muted, fontSize: 11 }} title="DEX file abhi check nahi hui">DEX -</span>}
      </div></td>
      <td style={td} title={l.courier_shipping != null ? `DEX file: shipping ${l.courier_shipping} + VAT ${l.courier_vat ?? 0} + other ${l.courier_other ?? 0} + fuel ${fuelPct.toFixed(2)}%` : `Default NeX rate (DEX ka) + VAT + fuel ${fuelPct.toFixed(2)}% (DEX file ke baghair, andaza)`}>{cost != null ? money(cost) : <span style={muted}>-</span>}</td>
      <td style={{ ...td, fontWeight: 700, color: margin >= 0 ? "var(--ne-success)" : "var(--ne-danger)" }}>{margin != null ? money(margin) : <span style={muted}>-</span>}</td>
      {NUMS_REST.map(([f, , w]) => (
        <td key={f} style={td}>
          {f === "shipping_fee" ? (
            <div style={stack}>
              {l.courier_shipping != null ? <FileVal label="DEX:" {...fc.shipping} /> : <span style={{ fontSize: 11, ...muted }} title={l.dex_exp_ship != null ? `DEX file abhi check nahi hui. Default NeX rate (DEX ka): ${money(l.dex_exp_ship)}` : "DEX file abhi check nahi hui"}>DEX: -</span>}
              <input title="Merchant ke rate card ki shipping" style={{ ...cell, width: w, ...mark(f) }} type="number" min="0" step="0.01" disabled={locked} value={val(f)} onChange={(e) => set(f, e.target.value)} />
            </div>
          ) : <input style={{ ...cell, width: w, ...mark(f) }} type="number" min="0" step="0.01" disabled={locked} value={val(f)} onChange={(e) => set(f, e.target.value)} />}
        </td>
      ))}
      <td style={{ ...td, fontWeight: 700, color: Number(l.net_payable) >= 0 ? "var(--ne-success)" : "var(--ne-danger)" }}>{dirty ? <span style={muted} title="Save karne par dobara hisaab hoga">Save karein</span> : money(l.net_payable)}</td>
      <td style={{ ...td, fontSize: 11 }} title={l.verify_note || ""}>{v ? <span style={{ color: v[1], fontWeight: 700 }}>{v[0]}</span> : <span style={muted}>-</span>}
        <FileVal label="COD" {...fc.cod} /><FileVal label="VAT" {...fc.vat} /><FileVal label="Payable" {...fc.payable} />
        {l.verify_note && <div style={{ ...muted, fontSize: 10.5, whiteSpace: "normal", maxWidth: 140 }}>{l.verify_note}</div>}</td>
      <td style={td}>{txt("note", 110)}</td>
      <td style={td}>
        <div style={{ display: "flex", gap: 4 }}>
          {dirty && <button style={{ ...btn(true), padding: "3px 9px" }} onClick={() => onSave([l.id])}>Save</button>}
          {dirty && <button style={{ ...btn(false), padding: "3px 7px" }} title="Badlao wapas" onClick={() => onUndo(l.id)}>↺</button>}
          {!locked && !dirty && <button style={{ ...btn(false, true), padding: "3px 7px" }} title="Row hatayein" onClick={async () => { if (!window.confirm(`${l.order_no || l.tracking_no} is statement se hatayein?`)) return; const d = await nexStApi("line-delete", { line_id: l.id }); if (d.error) setMsg(d.error); else onDeleted(l.id); }}><Icon name="trash" size={12} /></button>}
        </div>
      </td>
    </tr>
  );
}

// one DEX cycle as a card, like the merchant's statement: the overview always, "See More" for brands and rows
function Line({ label, value, minus }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, marginBottom: 5 }}>
      <span style={{ color: "var(--ne-muted-2)" }}>{label}</span>
      <span style={{ color: minus ? "var(--ne-danger)" : "var(--ne-text)", fontWeight: minus ? 400 : 600 }}>{minus ? `-${money(value)}` : money(value)}</span>
    </div>
  );
}
const block = { background: "var(--ne-surface)", borderRadius: 10, padding: "12px 14px" };
const blockTitle = { fontSize: 10.5, color: "var(--ne-muted)", textTransform: "uppercase", letterSpacing: ".3px", marginBottom: 8, fontWeight: 700 };

function PeriodCard({ cycle, current }) {
  const period = cycle.from;
  const [view, setView] = useState(null);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [brand, setBrand] = useState("");
  const [q, setQ] = useState("");
  const [onlyIssues, setOnlyIssues] = useState(false);
  const [showFile, setShowFile] = useState(false);
  const [drafts, setDrafts] = useState({}); // { lineId: { field: value } } not saved yet
  const [picked, setPicked] = useState(() => new Set());
  const [saving, setSaving] = useState(false);

  const editLine = (id, f, v) => setDrafts((all) => {
    const line = view.lines.find((x) => x.id === id);
    const own = { ...(all[id] || {}) };
    if (String(v) === String(line?.[f] ?? "")) delete own[f]; else own[f] = v;
    const next = { ...all, [id]: own };
    if (!Object.keys(own).length) delete next[id];
    return next;
  });
  const undoLine = (id) => setDrafts((all) => { const next = { ...all }; delete next[id]; return next; });
  const pickLine = (id, on) => setPicked((p) => { const n = new Set(p); if (on) n.add(id); else n.delete(id); return n; });
  const NUM_FIELDS = new Set(NUMS.map((x) => x[0]));
  const saveLines = async (ids) => {
    const items = ids.filter((id) => drafts[id]).map((id) => ({ line_id: id, fields: Object.fromEntries(Object.entries(drafts[id]).map(([f, v]) => [f, NUM_FIELDS.has(f) ? (v === "" ? 0 : Number(v)) : v])) }));
    if (!items.length) { setMsg("Chuni hui rows mein koi badlao nahi."); return; }
    setSaving(true); setMsg("");
    const d = await nexStApi("lines-save", { items });
    setSaving(false);
    if (d.error) { setMsg(d.error); return; }
    for (const ln of d.lines || []) patchLine(ln);
    setDrafts((all) => { const next = { ...all }; for (const ln of d.lines || []) delete next[ln.id]; return next; });
    setPicked(new Set());
    setMsg(`${(d.lines || []).length} rows save ho gayin${d.failed?.length ? `, ${d.failed.length} nahi hui: ${d.failed[0].error}` : ""}. Weight, COD ya % badla tha to charges merchant ke rate card se dobara bane.`);
  };

  const load = useCallback(async () => {
    const d = await nexStApi("period", { period_start: period });
    if (d.error) { setError(d.error); return; }
    setError(""); setView(d);
  }, [period]);
  useEffect(() => { load(); }, [load]);

  const generateAll = async () => {
    if (!window.confirm(`${showDay(cycle.from)} – ${showDay(cycle.to)}: sab brands ki statement banayein? Rows save hongi aur merchant ko yahi statement dikhegi.`)) return;
    setBusy(true); setMsg("");
    const d = await nexStApi("generate", { period_start: period });
    setBusy(false);
    if (d.error) { setMsg(d.error); return; }
    setMsg(`${d.stores} brands: ${d.created} nayi statement, ${d.added} parcels add hue${d.skipped_released ? `, ${d.skipped_released} release ho chuki (nahi chheri)` : ""}.`);
    setView(d.view);
  };

  const statusOf = useMemo(() => Object.fromEntries((view?.brands || []).filter((b) => b.statement).map((b) => [b.statement.id, b.statement.status])), [view]);
  const lines = useMemo(() => (view?.lines || []).filter((l) =>
    (!brand || l.store_id === brand) &&
    (!onlyIssues || l.verify_state === "mismatch" || l.verify_state === "missing") &&
    (!q || [l.order_no, l.tracking_no, l.brand_name, l.city].some((v) => String(v || "").toLowerCase().includes(q.toLowerCase())))), [view, brand, q, onlyIssues]);

  const editable = lines.filter((l) => l.id && statusOf[l.statement_id] !== "released");
  // a saved row comes back from the worker; the brand totals follow
  const patchLine = (saved) => setView((v) => {
    const all = v.lines.map((l) => (l.id === saved.id ? { ...l, ...saved } : l));
    return { ...v, lines: all, brands: v.brands.map((b) => (b.statement ? { ...b, totals: totalsOf(all.filter((l) => l.statement_id === b.statement.id)) } : b)) };
  });
  const dropLine = (id) => setView((v) => {
    const all = v.lines.filter((l) => l.id !== id);
    return { ...v, lines: all, brands: v.brands.map((b) => (b.statement ? { ...b, totals: totalsOf(all.filter((l) => l.statement_id === b.statement.id)) } : b)) };
  });

  const exportCsv = (e) => {
    e?.stopPropagation();
    const head = ["Brand", "Order No.", "Tracking No.", "Status", "Date", "City", "Province", "Weight kg", "COD", "Shipping", "Fuel %", "Fuel", "VAT %", "VAT", "Income tax", "Sales tax", "Net payable", "Courier status", "Courier COD", "Billing kg", "DEX charge", "Farq", "Check", "Check note", "Note", "Saved"];
    const rows = (view?.lines || []).map((l) => [l.brand_name, l.order_no, l.tracking_no, l.status, l.status_at ? dayStr(new Date(l.status_at)) : "", l.city, l.province, l.weight_kg, l.cod_amount, l.shipping_fee, l.fuel_pct, l.fuel_adjustment, l.vat_pct, l.vat, l.income_tax, l.sales_tax, l.net_payable, l.courier_status, l.courier_cod, l.billing_weight_kg, dexCostOf(l, fuel.pct), marginOf(l, fuel.pct), l.verify_state, l.verify_note, l.note, l.id ? "yes" : "andaza"]);
    downloadCsv(`NeX-statement-${cycle.from}-to-${cycle.to}.csv`, buildCsvFromRows(head, rows));
  };

  const fuel = view ? dexFuelPct(view.lines, view.dex_payment) : { pct: DEFAULT_DEX_FUEL, amount: null, from: "default" };
  const t = view ? totalsOf(view.lines, fuel.pct) : null;
  const linesOf = (b) => view.lines.filter((l) => (b.statement ? l.statement_id === b.statement.id : !l.id && l.store_id === b.store_id));
  // the brands' Neezi Ads / CS charges together
  const svc = (view?.brands || []).reduce((a, b) => {
    const f = brandFees(b, totalsOf(linesOf(b), fuel.pct).payable, view.running);
    return { ads: a.ads + f.ads, cs: a.cs + f.cs, rest: a.rest + f.rest, net: a.net + f.net };
  }, { ads: 0, cs: 0, rest: 0, net: 0 });
  const saved = (view?.brands || []).filter((b) => b.statement);
  const released = saved.filter((b) => b.statement.status === "released").length;
  const days = Math.round((Date.parse(`${cycle.to}T00:00:00Z`) - Date.parse(`${cycle.from}T00:00:00Z`)) / 86400000) + 1;
  return (
    <div style={{ ...card, padding: 0, overflow: "hidden" }}>
      <div onClick={() => setOpen(!open)} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, padding: "14px 18px", cursor: "pointer", flexWrap: "wrap" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <Icon name="calculator" size={15} style={{ color: "var(--ne-accent)" }} />
          <div>
            <div style={{ fontSize: 13, fontWeight: 700 }}>{showDay(cycle.from)} — {showDay(cycle.to)}{current && <span style={{ ...muted, fontWeight: 400 }}> (chal raha)</span>}</div>
            <div style={{ fontSize: 10.5, color: "var(--ne-muted-2)" }}>Days: {days}</div>
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          {t && <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            {/* every brand of the cycle saved and paid to the merchant */}
            {saved.length > 0 && saved.length === view.brands.length && released === saved.length && <span title="Is cycle ki sab statements merchants ko paid ho chuki hain" style={{ fontSize: 11, fontWeight: 800, color: "var(--ne-success)", border: "1px solid var(--ne-success)", borderRadius: 999, padding: "2px 9px", background: "color-mix(in srgb, var(--ne-success) 10%, transparent)" }}>✓ Paid</span>}
            <div style={{ fontSize: 13, fontWeight: 700, color: t.payable >= 0 ? "var(--ne-success)" : "var(--ne-danger)" }}>{money(t.payable)}</div>
          </div>}
          {t && t.count > 0 && <button onClick={exportCsv} title="Is cycle ki rows (CSV)" style={{ ...btn(false), padding: "5px 8px" }}><Icon name="download" size={13} /></button>}
          <button style={{ ...btn(false), padding: "5px 10px", fontSize: 11 }}>{open ? "See Less" : "See More"}</button>
        </div>
      </div>
      {!view && !error && <div style={{ ...muted, padding: "0 18px 14px" }}>Load ho raha hai...</div>}
      {error && <div style={{ padding: "0 18px 14px", color: "var(--ne-danger)", fontSize: 12 }}>{error} <button style={btn(false)} onClick={load}>Dobara</button></div>}
      {view && (
        <div style={{ padding: "0 18px 14px" }}>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", fontSize: 10.5, color: "var(--ne-muted-2)", marginBottom: 8 }}>
            <span>Total Orders: <b style={{ color: "var(--ne-text)" }}>{t.count}</b></span>
            <span>Delivered: <b style={{ color: "var(--ne-text)" }}>{t.delivered}</b></span>
            <span>Returned: <b style={{ color: "var(--ne-text)" }}>{t.returned}</b></span>
            <span>Brands: <b style={{ color: "var(--ne-text)" }}>{view.brands.length}</b></span>
            <span>Saved: <b style={{ color: saved.length < view.brands.length ? "var(--ne-warning)" : "var(--ne-text)" }}>{saved.length}/{view.brands.length}</b></span>
            {released > 0 && <span>Payment released: <b style={{ color: "var(--ne-success)" }}>{released}</b></span>}
          </div>
          {t.count === 0 ? <div style={muted}>Is cycle mein koi NeX parcel deliver ya return nahi hua.</div> : (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(250px,1fr))", gap: 14 }}>
              <DexPayoutBlock t={t} period={period} payment={view.dex_payment} fuel={fuel} onSaved={load} />
              <div style={block}>
                <div style={blockTitle}>Tax aur fuel</div>
                <Line label="Income Tax (merchant se)" value={t.income_tax} />
                <Line label="Sales Tax (merchant se)" value={t.sales_tax} />
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, marginBottom: 3, fontWeight: 700 }}>
                  <span>DEX fuel adjustment</span>
                  <span style={{ color: "var(--ne-danger)" }}>-{money(fuel.amount ?? t.dex_fuel)}</span>
                </div>
                <div style={{ ...muted, fontSize: 11 }}>{fuel.from === "payment" ? <>File payable − is cycle ki apni raqam = <b>{fuel.pct.toFixed(2)}%</b> DEX shipping par (fuel aur us ka VAT). Yeh sirf eNeezam ke margin mein lagta hai; merchants apne rate card ka fuel dete hain.</> : <>DEX ki payment likhne tak {DEFAULT_DEX_FUEL}% DEX shipping par (andaza, sab se zyada jitna aaya). Payment likhte hi asal % lagega aur farq margin mein.</>}</div>
              </div>
              <div style={block}>
                <div style={blockTitle}>Merchants ka hisaab</div>
                <Line label="Total COD" value={t.cod} />
                <Line label="Shipping" value={t.shipping} minus />
                <Line label="Fuel" value={t.fuel} minus />
                <Line label="VAT" value={t.vat} minus />
                <Line label="Income + sales tax" value={t.income_tax + t.sales_tax} minus />
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, fontWeight: 700 }}><span>{svc.ads + svc.cs > 0 ? "Courier payable" : "Merchants ko dena"}</span><span>{money(t.payable)}</span></div>
                {svc.ads + svc.cs > 0 && (
                  <div style={{ marginTop: 5 }}>
                    <Line label={`Ads charges${view.running ? " (ab tak)" : ""}`} value={svc.ads} minus />
                    <Line label={`CS charges${view.running ? " (ab tak)" : ""}`} value={svc.cs} minus />
                    {svc.rest > 0.004 && <Line label="Agli payment se katenge" value={svc.rest} />}
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, fontWeight: 700 }}><span>Net payable</span><span style={{ color: "var(--ne-success)" }}>{money(svc.net)}</span></div>
                  </div>
                )}
              </div>
              <div style={block}>
                <div style={blockTitle}>eNeezam ka hisaab</div>
                <Line label="Merchant se courier charges" value={t.merchant_courier} />
                <Line label="Merchant se income + sales tax" value={t.merchant_tax} />
                <Line label={`DEX ka kharcha (shipping + VAT + fuel ${fuel.pct.toFixed(2)}%)`} value={t.dex_cost} minus />
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, marginBottom: 5, fontWeight: 700 }}><span>Farq (margin)</span><span style={{ color: t.margin >= 0 ? "var(--ne-success)" : "var(--ne-danger)" }}>{money(t.margin)}</span></div>
                {svc.ads + svc.cs > 0 && (
                  <div title="Is cycle ki NeX payments se kati (ya katne wali) fee. Direct transfer wale brands ki fee is mein nahi.">
                    <Line label={`Ads margin${view.running ? " (ab tak)" : ""}`} value={svc.ads} />
                    <Line label={`CS margin${view.running ? " (ab tak)" : ""}`} value={svc.cs} />
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, marginBottom: 5, fontWeight: 700 }}><span>Service margin (Ads + CS)</span><span style={{ color: "var(--ne-success)" }}>{money(svc.ads + svc.cs)}</span></div>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, fontWeight: 700 }}><span>Total margin</span><span style={{ color: t.margin + svc.ads + svc.cs >= 0 ? "var(--ne-success)" : "var(--ne-danger)" }}>{money(t.margin + svc.ads + svc.cs)}</span></div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {open && view && (
        <div style={{ borderTop: "1px solid var(--ne-border)", padding: "14px 18px", display: "grid", gap: 12 }}>
          {msg && <div role="status" style={{ fontSize: 13, padding: "8px 10px", border: "1px solid var(--ne-border)", borderRadius: 9, background: "var(--ne-surface)" }}>{msg}</div>}
          {view.brands.length > 0 && (
            <>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                {saved.length < view.brands.length && <button style={btn(true)} disabled={busy} onClick={generateAll}><Icon name="refresh" size={13} /> {busy ? "Ban rahi hai..." : "Sab brands ki statement banayein"}</button>}
                {saved.length > 0 && <button style={btn(false)} disabled={busy} onClick={generateAll}>Naye parcels add karein</button>}
                <button style={btn(false)} onClick={() => setShowFile(!showFile)}><Icon name="upload" size={13} /> Courier file se check</button>
              </div>
              {showFile && <CourierFile period={period} onDone={(v) => setView(v)} />}
              <div style={{ overflowX: "auto" }}>
                <table style={{ borderCollapse: "collapse", width: "100%" }}>
                  <thead><tr>{["Brand", "Parcels", "COD", "Shipping", "Fuel", "VAT + tax", "Courier payable", "Ads", "CS", "Net payable", "Courier check", "Status", ""].map((h) => <th key={h} style={th}>{h}</th>)}</tr></thead>
                  <tbody>{view.brands.map((b) => <BrandRow key={b.store_id} b={{ ...b, totals: totalsOf(linesOf(b), fuel.pct) }} period={period} running={view.running} reload={load} setMsg={setMsg} unsaved={b.statement ? view.lines.filter((l) => l.statement_id === b.statement.id && drafts[l.id]).length : 0} />)}</tbody>
                </table>
              </div>
            </>
          )}
          {view.lines.length > 0 && (
            <>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                <select style={input} value={brand} onChange={(e) => setBrand(e.target.value)}>
                  <option value="">Sab brands</option>
                  {view.brands.filter((b) => b.statement || b.totals.count).map((b) => <option key={b.store_id} value={b.store_id}>{b.brand_name}</option>)}
                </select>
                <input style={{ ...input, minWidth: 200 }} placeholder="Order, tracking, city dhoondein" value={q} onChange={(e) => setQ(e.target.value)} />
                <label style={{ fontSize: 12.5, display: "flex", gap: 6, alignItems: "center" }}><input type="checkbox" checked={onlyIssues} onChange={(e) => setOnlyIssues(e.target.checked)} /> Sirf farq / file mein nahi</label>
                <span style={muted}>{lines.length} rows · halki rows andaza hain (statement abhi bani nahi). Row badlein to woh peeli ho jati hai: us row ka Save dabayein, ya rows chun kar "Save selected".</span>
              </div>
              {(Object.keys(drafts).length > 0 || picked.size > 0) && (
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", padding: "8px 10px", borderRadius: 10, background: "color-mix(in srgb, var(--ne-warning) 12%, var(--ne-surface))", border: "1px solid var(--ne-warning)" }}>
                  <b style={{ fontSize: 12.5 }}>{Object.keys(drafts).length} rows badli hain (save nahi) · {picked.size} chuni hain</b>
                  <button style={btn(true)} disabled={saving || !picked.size} onClick={() => saveLines([...picked])}>{saving ? "Save ho raha hai..." : `Save selected (${[...picked].filter((id) => drafts[id]).length})`}</button>
                  <button style={btn(false)} disabled={saving || !Object.keys(drafts).length} onClick={() => saveLines(Object.keys(drafts))}>Save all ({Object.keys(drafts).length})</button>
                  <button style={btn(false)} disabled={saving} onClick={() => { setDrafts({}); setPicked(new Set()); }}>Sab badlao wapas</button>
                </div>
              )}
              <div style={{ overflow: "auto", maxHeight: 560, border: "1px solid var(--ne-border)", borderRadius: 10 }}>
                <table style={{ borderCollapse: "collapse", width: "100%" }}>
                  <thead><tr>
                    <th style={th}><input type="checkbox" title="Sab chunein" checked={editable.length > 0 && editable.every((l) => picked.has(l.id))} onChange={(e) => setPicked(e.target.checked ? new Set(editable.map((l) => l.id)) : new Set())} /></th>
                    {["Date · Brand · Order", "City · Tracking · Status", "Weight · Billing", "DEX kharcha", "Farq (margin)", ...NUMS_REST.map((x) => (x[0] === "shipping_fee" ? "Shipping (DEX · rate card)" : x[1])), "Payable", "Courier", "Note", ""].map((h, i) => <th key={i} style={th}>{h}</th>)}
                  </tr></thead>
                  <tbody>{lines.map((l) => <LineRow key={l.id || l.preview_key} l={l} locked={!l.id || statusOf[l.statement_id] === "released"} draft={l.id ? drafts[l.id] : null} onEdit={editLine} onUndo={undoLine} onSave={saveLines} selected={picked.has(l.id)} onSelect={pickLine} onDeleted={dropLine} setMsg={setMsg} fuelPct={fuel.pct} />)}</tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

// the DEX side of a cycle: what its file says, what came from DEX, and the part of that payment that belongs to other
// cycles ("farq", + or -, with the reason) so a DEX mistake and its correction stay on record
function DexPayoutBlock({ t, period, payment, fuel, onSaved }) {
  const [edit, setEdit] = useState(false);
  const [f, setF] = useState({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const hasFile = t.file_rows > 0;
  // no DEX file yet: DEX's shipping and VAT by the default NeX card (its rates), as an estimate
  const shipShown = hasFile ? t.file_shipping : t.exp_ship, vatShown = hasFile ? t.file_vat : t.exp_vat;
  const payable = hasFile ? t.file_payable : t.cod - shipShown - vatShown;
  const got = payment ? +payment.amount : null;
  const adj = payment ? Number(payment.adjustment) || 0 : 0;
  const expected = t.cod - t.dex_cost; // DEX should send this for the cycle (13% fuel until its payment is written)
  const save = async () => {
    setBusy(true); setErr("");
    const d = await nexStApi("dex-payment", { period_start: period, amount: Number(f.amount), adjustment: String(f.adjustment).trim() === "" ? 0 : Number(f.adjustment), adjustment_reason: f.adjustment_reason, received_on: f.received_on, ref: f.ref, note: f.note });
    setBusy(false);
    if (d.error) { setErr(d.error); return; }
    setEdit(false); onSaved();
    window.alert(d.fuel_pct != null ? `Save ho gaya. Is cycle ki apni raqam ${money(d.own)}: DEX ka fuel (us ke VAT samet) ${d.fuel_pct.toFixed(2)}% bana. Yeh sirf eNeezam ke margin mein laga, merchants ki rows wese hi hain.` : `Save ho gaya. ${d.note || ""}`);
  };
  return (
    <div style={block}>
      <div style={blockTitle}>DEX statement {hasFile && <span style={{ textTransform: "none", fontWeight: 400 }}>({t.file_rows} parcels file se)</span>}</div>
      {!hasFile && <div style={{ ...muted, fontSize: 11.5, marginBottom: 5 }}>See More mein "Courier file se check" se DEX ki file daalein.</div>}
      <Line label="Total COD Amount" value={hasFile ? t.file_cod : t.cod} />
      <Line label={hasFile ? "Total Shipping Fee" : "Total Shipping Fee (andaza)"} value={shipShown} minus />
      <Line label={hasFile ? "VAT" : "VAT (andaza)"} value={vatShown} minus />
      {t.file_tax > 0 && (
        <div style={{ fontSize: 11.5, margin: "2px 0 4px", padding: "6px 8px", borderRadius: 8, background: "color-mix(in srgb, var(--ne-danger) 10%, transparent)" }}>
          <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 700 }}><span>Payment farq (file check se)</span><span style={{ color: "var(--ne-danger)" }}>-{money(t.file_tax)}</span></div>
          <div style={muted}>Wajah: DEX ne apni file mein income + sales tax kaata. Yeh DEX ko nahi lena chahiye: wapas aaye to us cycle mein "Payment farq" (+) likhein.</div>
        </div>
      )}
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, marginBottom: 5, fontWeight: 700 }}><span>Payable (fuel ke baghair)</span><span>{money(payable)}</span></div>
      {got != null ? (
        <>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, marginBottom: 3, fontWeight: 700 }}><span>DEX se aayi{payment.received_on ? ` (${payment.received_on})` : ""}</span><span style={{ color: "var(--ne-success)" }}>{money(got)}</span></div>
          {adj !== 0 && (
            <div style={{ fontSize: 11.5, margin: "2px 0 4px", padding: "6px 8px", borderRadius: 8, background: `color-mix(in srgb, ${adj > 0 ? "var(--ne-success)" : "var(--ne-danger)"} 10%, transparent)` }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 700 }}><span>Payment farq ({adj > 0 ? "doosri cycle ka, zyada aaya" : "kam aaya"})</span><span style={{ color: adj > 0 ? "var(--ne-success)" : "var(--ne-danger)" }}>{adj > 0 ? "+" : ""}{money(adj)}</span></div>
              {payment.adjustment_reason && <div style={muted}>Wajah: {payment.adjustment_reason}</div>}
              <div style={{ display: "flex", justifyContent: "space-between" }}><span>Is cycle ki apni raqam</span><b>{money(got - adj)}</b></div>
            </div>
          )}
          {payment.ref && <div style={{ ...muted, fontSize: 11 }}>Ref: {payment.ref}{payment.note ? ` · ${payment.note}` : ""}</div>}
        </>
      ) : <div style={{ ...muted, fontSize: 11.5 }}>DEX se aayi raqam abhi nahi likhi. Andaza (fuel {fuel.pct.toFixed(0)}%): {money(expected)} aani chahiye.</div>}
      {!edit && <button style={{ ...btn(false), padding: "4px 10px", fontSize: 11, marginTop: 4 }} onClick={(e) => { e.stopPropagation(); setF({ amount: got ?? "", adjustment: adj || "", adjustment_reason: payment?.adjustment_reason || "", received_on: payment?.received_on || dayStr(new Date()), ref: payment?.ref || "", note: payment?.note || "" }); setEdit(true); }}>{got != null ? "Aayi raqam / farq badlein" : "DEX se aayi raqam likhein"}</button>}
      {edit && (
        <div style={{ display: "grid", gap: 6, marginTop: 6 }} onClick={(e) => e.stopPropagation()}>
          <input style={input} type="number" step="0.01" placeholder="Bank mein jo raqam aayi" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} />
          <label style={{ ...muted, fontSize: 11, display: "grid", gap: 3 }}>Payment farq: is raqam mein doosri cycle ka hissa (+ zyada aaya, − kam aaya). Khaali = koi farq nahi.
            <input style={input} type="number" step="0.01" placeholder="e.g. 5284 ya -1406" value={f.adjustment} onChange={(e) => setF({ ...f, adjustment: e.target.value })} />
          </label>
          {String(f.adjustment).trim() !== "" && Number(f.adjustment) !== 0 && <input style={input} maxLength={300} placeholder="Farq ki wajah (zaroori)" value={f.adjustment_reason} onChange={(e) => setF({ ...f, adjustment_reason: e.target.value })} />}
          <input style={input} type="date" value={f.received_on} onChange={(e) => setF({ ...f, received_on: e.target.value })} />
          <input style={input} maxLength={120} placeholder="Statement number / transaction ID" value={f.ref} onChange={(e) => setF({ ...f, ref: e.target.value })} />
          <input style={input} maxLength={300} placeholder="Note" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />
          <div style={{ display: "flex", gap: 6 }}>
            <button style={btn(true)} disabled={busy || String(f.amount).trim() === "" || (Number(f.adjustment) !== 0 && String(f.adjustment).trim() !== "" && !String(f.adjustment_reason).trim())} onClick={save}>Save</button>
            <button style={btn(false)} onClick={() => setEdit(false)}>Rehne dein</button>
          </div>
          {err && <span style={{ color: "var(--ne-danger)", fontSize: 12 }}>{err}</span>}
        </div>
      )}
    </div>
  );
}

// every saved statement together: what merchants were charged, what DEX took and sent, what is still to come, the margin
function SummaryBlock() {
  const [s, setS] = useState(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    let off = false;
    nexStApi("summary", {}).then((d) => { if (off) return; if (d.error) setErr(d.error); else setS(d); });
    return () => { off = true; };
  }, []);
  if (err) return <div style={{ ...card, padding: 14, color: "var(--ne-danger)", fontSize: 12.5 }}>Totals nahi aaye: {err}</div>;
  if (!s) return <div style={{ ...card, padding: 14, ...muted }}>Totals load ho rahe hain...</div>;
  const t = s.totals;
  const tile = (label, value, color, sub) => (
    <div style={{ ...block, display: "grid", gap: 2 }}>
      <span style={{ ...blockTitle, marginBottom: 0 }}>{label}</span>
      <b style={{ fontSize: 16, color: color || "var(--ne-text)" }}>{money(value)}</b>
      {sub && <span style={{ ...muted, fontSize: 10.5 }}>{sub}</span>}
    </div>
  );
  const allMargin = t.margin + (t.ads_margin || 0) + (t.cs_margin || 0);
  const withAdj = s.cycles.filter((c) => c.adjustment);
  return (
    <div style={{ ...card, padding: 14, display: "grid", gap: 10 }}>
      <b>Sab statements ka total <span style={{ ...muted, fontWeight: 400 }}>({s.cycles.length} cycles, {t.count} parcels{s.cycles.some((c) => !c.saved) ? "; jo cycles abhi save nahi hui un ka andaza bhi shamil" : ""})</span></b>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 8 }}>
        {tile("Total COD", t.cod)}
        {tile("Shipping (merchants se)", t.m_shipping)}
        {tile("Fuel (merchants se)", t.m_fuel)}
        {tile("VAT (merchants se)", t.m_vat)}
        {tile("DEX shipping", t.dex_shipping, null, `VAT ${money(t.dex_vat)} · other ${money(t.dex_other)}`)}
        {tile("DEX fuel", t.dex_fuel, null, "payment wali cycles mein asal, baqi 13%")}
        {tile("DEX se aayi", t.received, "var(--ne-success)", t.adjustment ? `farq (doosri cycles ka) ${money(t.adjustment)}` : null)}
        {t.file_tax > 0 && tile("DEX ne file mein tax kaata", t.file_tax, "var(--ne-danger)", "file check se; wapas aana chahiye")}
        {tile("DEX se aani baqi", t.pending, t.pending > 0 ? "var(--ne-warning)" : null, "jin cycles ki payment nahi likhi (andaza)")}
        {tile("Merchants ko dena", t.merchant_payable, null, `diya ${money(t.merchants_paid)} · baqi ${money(t.merchants_pending)}`)}
        {tile("Margin (farq)", t.margin, t.margin >= 0 ? "var(--ne-success)" : "var(--ne-danger)")}
        {tile("Ads margin", t.ads_margin || 0, "var(--ne-success)", "NeX se kati + baqi")}
        {tile("CS margin", t.cs_margin || 0, "var(--ne-success)", "NeX se kati + baqi")}
        {tile("Service margin", (t.ads_margin || 0) + (t.cs_margin || 0), "var(--ne-success)", "Ads + CS")}
        {tile("Total margin", allMargin, allMargin >= 0 ? "var(--ne-success)" : "var(--ne-danger)", "farq + service margin")}
      </div>
      {withAdj.length > 0 && (
        <div style={{ display: "grid", gap: 3 }}>
          <span style={{ ...blockTitle, marginBottom: 0 }}>Payment farq record</span>
          {withAdj.map((c) => <span key={c.period_start} style={{ fontSize: 12 }}>{showDay(c.period_start)}: <b style={{ color: c.adjustment > 0 ? "var(--ne-success)" : "var(--ne-danger)" }}>{c.adjustment > 0 ? "+" : ""}{money(c.adjustment)}</b>{c.adjustment_reason ? ` · ${c.adjustment_reason}` : ""}</span>)}
        </div>
      )}
    </div>
  );
}

const PER_PAGE = 10;
export default function NexStatementsAdmin() {
  const [first, setFirst] = useState(undefined); // first PKT day with a NeX parcel, null = none yet
  const [page, setPage] = useState(1);
  useEffect(() => {
    let off = false;
    nexStApi("list", {}).then((d) => { if (!off) setFirst(d.first_day || null); });
    return () => { off = true; };
  }, []);
  const cycles = useMemo(() => {
    if (first === undefined) return [];
    const out = [];
    let c = cycleOf(new Date());
    while (out.length < 520) { out.push(c); if (!first || c.from <= first) break; c = cycleOf(new Date(c.start.getTime() - 1)); }
    return out;
  }, [first]);
  const pages = Math.max(1, Math.ceil(cycles.length / PER_PAGE));
  const shown = cycles.slice((page - 1) * PER_PAGE, page * PER_PAGE);
  return (
    <div style={{ display: "grid", gap: 10 }}>
      <div style={{ ...card, padding: 14 }}>
        <b>NeX statements</b>
        <div style={muted}>Har DEX cycle (Mon–Wed, Thu–Sun) mein sab NeX brands ki statement, bilkul merchant wali statement ki tarah. "See More" mein har brand aur har row. Jo row aap badlenge, merchant ki NeX Statement mein wahi dikhegi.</div>
        <div style={{ ...muted, fontSize: 11.5, marginTop: 4 }}>Tareeqa: <b>1.</b> Statement banayein (jab tak nahi banti, numbers rate card ka andaza hain) · <b>2.</b> Ghalat row edit karein · <b>3.</b> Courier file se check · <b>4.</b> Verified (merchant ko statement isi waqt dikhti hai, billing weight ke saath) · <b>5.</b> Payment bhej kar Mark as paid.</div>
      </div>
      <SummaryBlock />
      {first === undefined && <div style={card}>Load ho raha hai...</div>}
      {shown.map((c) => <PeriodCard key={c.from} cycle={c} current={c.from === cycles[0]?.from} />)}
      {pages > 1 && (
        <div style={{ display: "flex", gap: 6, justifyContent: "center", alignItems: "center" }}>
          <button style={btn(false)} disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
          <span style={muted}>Page {page} / {pages}</span>
          <button style={btn(false)} disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</button>
        </div>
      )}
    </div>
  );
}

function totalsOf(lines, fuelPct = DEFAULT_DEX_FUEL) {
  const t = { count: 0, delivered: 0, returned: 0, cod: 0, shipping: 0, fuel: 0, vat: 0, income_tax: 0, sales_tax: 0, payable: 0, courier_rows: 0, courier_charges: 0, merchant_courier: 0, merchant_tax: 0, margin: 0, dex_cost: 0, file_rows: 0, file_payable: 0, file_charges: 0, file_shipping: 0, file_vat: 0, file_cod: 0, dex_fuel: 0, file_tax: 0, exp_ship: 0, exp_vat: 0 };
  for (const l of lines) {
    const m = marginOf(l, fuelPct);
    if (m != null) { t.courier_rows++; t.dex_cost += dexCostOf(l, fuelPct); t.merchant_courier += (+l.shipping_fee || 0) + (+l.fuel_adjustment || 0) + (+l.vat || 0); t.merchant_tax += (+l.income_tax || 0) + (+l.sales_tax || 0); t.margin += m; }
    if (l.courier_shipping != null || l.courier_charges != null || l.courier_payable != null) {
      t.file_rows++; t.file_charges += +l.courier_charges || 0; t.courier_charges += +l.courier_charges || 0; t.file_payable += +l.courier_payable || 0;
      t.file_shipping += +l.courier_shipping || 0; t.file_vat += +l.courier_vat || 0; t.file_cod += +l.courier_cod || 0; t.file_tax += +l.courier_tax || 0;
      t.dex_fuel += ((+l.courier_shipping || 0) * fuelPct) / 100;
    }
    else if (l.dex_exp_ship != null) { t.exp_ship += +l.dex_exp_ship || 0; t.exp_vat += +l.dex_exp_vat || 0; t.dex_fuel += ((+l.dex_exp_ship || 0) * fuelPct) / 100; }
    t.count++; if (l.status === "Returned") t.returned++; else t.delivered++;
    t.cod += +l.cod_amount || 0; t.shipping += +l.shipping_fee || 0; t.fuel += +l.fuel_adjustment || 0; t.vat += +l.vat || 0;
    t.income_tax += +l.income_tax || 0; t.sales_tax += +l.sales_tax || 0; t.payable += +l.net_payable || 0;
  }
  return t;
}

// DEX's fuel for a cycle: what its file says it pays (without fuel) less what really came, as a % of the file's shipping fee;
// 13% until the payment is written down
const DEFAULT_DEX_FUEL = 13;
// the payment's adjustment (money for other cycles, + or -) is left out: only this cycle's own money sets the fuel
function dexFuelPct(lines, payment) {
  const base = totalsOf(lines, 0);
  if (!payment || payment.amount == null || !base.file_shipping) return { pct: DEFAULT_DEX_FUEL, amount: null, from: "default" };
  const own = Number(payment.amount) - (Number(payment.adjustment) || 0);
  const amount = base.file_payable - own;
  return { pct: (amount / base.file_shipping) * 100, amount, from: "payment", own };
}

// what eNeezam takes from the merchant for the courier (shipping + fuel + VAT) less what DEX took for the parcel
// eNeezam's margin on a parcel: everything taken from the merchant (shipping + fuel + VAT + income tax + sales tax) less
// what DEX took; DEX takes no income / sales tax, so those stay with eNeezam (user 2026-12-06)
function marginOf(l, fuelPct = DEFAULT_DEX_FUEL) {
  const cost = dexCostOf(l, fuelPct);
  if (cost == null) return null;
  return (+l.shipping_fee || 0) + (+l.fuel_adjustment || 0) + (+l.vat || 0) + (+l.income_tax || 0) + (+l.sales_tax || 0) - cost;
}
// what DEX takes for a parcel: the file's shipping + VAT + other fees, and the cycle's fuel % on the shipping fee;
// before the DEX file, the default NeX card (DEX's rates) + 13% fuel + VAT on shipping
function dexCostOf(l, fuelPct = DEFAULT_DEX_FUEL) {
  // a row in DEX's file (a returned parcel there has no shipping fee, only return fees and a payable) uses the file
  if (l.courier_shipping != null || l.courier_payable != null || l.courier_charges != null) return (+l.courier_shipping || 0) + (+l.courier_vat || 0) + (+l.courier_other || 0) + ((+l.courier_shipping || 0) * fuelPct) / 100;
  if (l.dex_exp_ship != null) return (+l.dex_exp_ship || 0) + (+l.dex_exp_vat || 0) + ((+l.dex_exp_ship || 0) * fuelPct) / 100;
  return l.dex_expected != null ? +l.dex_expected : null;
}

// a DEX file value against what it should be: green when it matches (within Rs 1), red when not
const near = (a, b) => a != null && b != null && Math.abs(Number(a) - Number(b)) <= 1;
function FileVal({ label, value, ok, title, unit = "rs" }) {
  if (value == null) return null;
  return <div style={{ fontSize: 10.5, color: ok ? "var(--ne-success)" : "var(--ne-danger)", fontWeight: 600 }} title={title}>{label} {unit === "kg" ? `${Number(value)} kg` : money(value)}</div>;
}
/** the courier file's numbers of a row, each green (matches) or red (does not) */
function fileChecks(l) {
  const exp = (k) => (l[k] != null ? Number(l[k]) : null);
  const cod = l.status === "Delivered" ? Number(l.cod_amount) || 0 : 0;
  // a returned parcel: DEX takes its return shipping fee (in the shipping column), VAT and any other fees
  const expPay = l.status === "Returned" ? -((Number(l.courier_shipping) || 0) + (Number(l.courier_other) || 0) + (Number(l.courier_vat) || 0))
    : exp("dex_exp_ship") != null ? cod - exp("dex_exp_ship") - (exp("dex_exp_vat") || 0) - (Number(l.courier_other) || 0) : null;
  return {
    cod: { value: l.courier_cod, ok: near(l.courier_cod, cod), title: `eNeezam COD ${money(cod)}` },
    weight: { value: l.billing_weight_kg, ok: l.billing_weight_kg != null && Number(l.billing_weight_kg) <= (Number(l.weight_kg) || 0.5) + 0.001, title: `DEX ka billing weight; merchant se ${Number(l.weight_kg) || 0.5} kg ka liya` },
    shipping: l.status === "Returned"
      ? { value: l.courier_shipping, ok: l.courier_shipping != null && Number(l.courier_shipping) <= (exp("dex_exp_ship") ?? Infinity) + 1, title: `Return shipping fee; delivery rate ${money(exp("dex_exp_ship"))} se zyada nahi honi chahiye` }
      : { value: l.courier_shipping, ok: near(l.courier_shipping, exp("dex_exp_ship")), title: `Default NeX rate (DEX ka) ${money(exp("dex_exp_ship"))}` },
    vat: l.status === "Returned"
      ? { value: l.courier_vat, ok: near(l.courier_vat, (((Number(l.courier_shipping) || 0) + (Number(l.courier_other) || 0)) * 16) / 100), title: "Return shipping fee par 16% VAT" }
      : { value: l.courier_vat, ok: near(l.courier_vat, exp("dex_exp_vat")), title: `Hona chahiye ${money(exp("dex_exp_vat"))}` },
    payable: { value: l.courier_payable, ok: near(l.courier_payable, expPay), title: `Hona chahiye ${money(expPay)} (COD − DEX shipping − VAT − other)` },
  };
}
