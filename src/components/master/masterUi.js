// Master Dashboard shared styles, hooks and the worker call (components in MasterParts.jsx).
import { useEffect, useState } from "react";
import { supabase } from "../../supabase";

export const mCard = { background: "var(--ne-surface-2)", border: "1px solid var(--ne-border)", borderRadius: 14, padding: 16 };
export const mMuted = { color: "var(--ne-muted)", fontSize: 12.5 };
export const mBtn = (primary, danger) => ({
  padding: "8px 14px", borderRadius: 10, fontSize: 12.5, fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap",
  display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6,
  border: primary ? "none" : `1px solid ${danger ? "var(--ne-danger)" : "var(--ne-border)"}`,
  background: primary ? "var(--ne-grad)" : "transparent", color: primary ? "#fff" : danger ? "var(--ne-danger)" : "var(--ne-text)",
});
export const mInput = { width: "100%", padding: "9px 12px", borderRadius: 10, border: "1px solid var(--ne-border)", background: "var(--ne-bg)", color: "var(--ne-text)", fontSize: 13, boxSizing: "border-box" };

export function useIsNarrow(px = 700) {
  const [narrow, setNarrow] = useState(typeof window !== "undefined" && window.innerWidth <= px);
  useEffect(() => {
    const on = () => setNarrow(window.innerWidth <= px);
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, [px]);
  return narrow;
}

export async function masterApi(cfUrl, path, body) {
  try {
    const { data: { session } } = await supabase.auth.getSession();
    const res = await fetch(`${cfUrl}/master/${path}`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${session?.access_token}` }, body: JSON.stringify(body) });
    return (await res.json().catch(() => null)) || { error: `HTTP ${res.status}` };
  } catch (err) { return { error: err.message || "Connection problem" }; }
}

export function useMasterAccounts(cfUrl) {
  const [data, setData] = useState({});
  useEffect(() => {
    let off = false;
    for (const kind of ["partner", "supplier", "reseller"]) {
      masterApi(cfUrl, "accounts", { kind }).then((d) => { if (!off) setData((x) => ({ ...x, [kind]: d.error ? { error: d.error } : d.accounts })); });
    }
    return () => { off = true; };
  }, [cfUrl]);
  return data;
}

