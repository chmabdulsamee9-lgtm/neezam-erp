import { useState } from "react";
import { supabase } from "../supabase";
import ProfitReport from "../components/ProfitReport";
import { useLanguage, useTranslation } from "../i18n";

// Profit / Loss: the report (components/ProfitReport.jsx) and the form for expenses typed by hand.

const CATEGORIES = ["salary", "misc", "ad_spend"];
const CF_URL = "https://neezam-erp.chmabdulsamee9.workers.dev";
const pktToday = () => new Date(Date.now() + 5 * 3600 * 1000).toISOString().slice(0, 10);

export default function ProfitLoss({ storeId, ordersStore, cfUrl = CF_URL }) {
  const [lang] = useLanguage();
  const t = useTranslation(lang);
  const [reportKey, setReportKey] = useState(0); // reloads the report after an expense is added
  const [form, setForm] = useState(null); // the open expense form
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const open = () => { setError(""); setForm({ category: "salary", amount: "", expense_date: pktToday(), notes: "" }); };

  const add = async (e) => {
    e.preventDefault();
    if (!(Number(form.amount) > 0)) { setError(t("pnl.validAmountRequired")); return; }
    setSaving(true); setError("");
    const { data: { user } } = await supabase.auth.getUser();
    const { error: err } = await supabase.from("expenses").insert({ store_id: storeId, category: form.category, amount: Number(form.amount), expense_date: form.expense_date, notes: form.notes.trim() || null, created_by: user?.id || null });
    setSaving(false);
    if (err) { setError(err.message); return; }
    setForm(null);
    setReportKey((k) => k + 1);
  };

  return (
    <div className="pf-page">
      <ProfitReport key={storeId} storeId={storeId} storeName={ordersStore?.store_name || "store"} cfUrl={cfUrl} reloadKey={reportKey} onAddExpense={open} />
      {form && (
        <div className="pf-modal" role="dialog" aria-modal="true" aria-label={t("pnl.addExpense")} onKeyDown={(e) => e.key === "Escape" && setForm(null)}>
          <form onSubmit={add}>
            <h2>{t("pnl.addExpense")}</h2>
            <select autoFocus aria-label={t("pnl.addExpense")} value={form.category} onChange={set("category")}>{CATEGORIES.map((c) => <option key={c} value={c}>{t(`pnl.expenseCategory.${c}`)}</option>)}</select>
            <input type="number" step="0.01" min="0" placeholder={t("pnl.amountPlaceholder")} aria-label={t("pnl.amountPlaceholder")} value={form.amount} onChange={set("amount")} />
            <input type="date" aria-label="Date" value={form.expense_date} onChange={set("expense_date")} required />
            <textarea rows={2} placeholder={t("pnl.notesPlaceholder")} aria-label={t("pnl.notesPlaceholder")} value={form.notes} onChange={set("notes")} />
            {error && <p role="alert">{error}</p>}
            <div><button type="submit" className="pf-btn primary" disabled={saving}>{saving ? t("pnl.addingExpense") : t("pnl.addExpenseButton")}</button><button type="button" className="pf-btn" onClick={() => setForm(null)}>{t("pnl.cancel")}</button></div>
          </form>
        </div>
      )}
    </div>
  );
}
