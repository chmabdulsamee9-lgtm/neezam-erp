// Master Dashboard > Services > Bank accounts: where brands on direct transfer send their fee. One is the default;
// a brand can get another one in its own card.
import { useState } from "react";
import { mCard, mMuted, mBtn, mInput } from "../master/masterUi";

const lab = { ...mMuted, display: "grid", gap: 4 };
const blank = { bank: "", title: "", account: "", iban: "", is_default: false };

export default function BankAccounts({ accounts, run, busy }) {
  const [f, setF] = useState(null);
  const field = (k, l, props) => <label style={lab}>{l}<input style={mInput} value={f[k] || ""} onChange={(e) => setF({ ...f, [k]: e.target.value })} {...props} /></label>;
  return (
    <div style={{ display: "grid", gap: 14 }}>
      <p style={{ ...mMuted, margin: 0 }}>Direct transfer wale brands ko Settings mein default account dikhta hai. Kisi brand ko doosra account dena ho to us brand ke card mein chunein.</p>
      {accounts.map((a) => (
        <div key={a.id} style={{ ...mCard, display: "flex", gap: 12, justifyContent: "space-between", alignItems: "center", flexWrap: "wrap" }}>
          <div style={{ fontSize: 13 }}><b>{a.bank}</b> · {a.title}{a.is_default && <b style={{ color: "var(--ne-success)" }}> · Default</b>}<div style={mMuted}>{[a.account, a.iban && `IBAN ${a.iban}`].filter(Boolean).join(" · ")}</div></div>
          <span style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            <button style={mBtn(false)} disabled={busy} onClick={() => setF({ ...a })}>Edit</button>
            {!a.is_default && <button style={mBtn(false)} disabled={busy} onClick={() => run("account-save", { ...a, is_default: true }, "Default account badal gaya.")}>Default karein</button>}
            {!a.is_default && <button style={mBtn(false, true)} disabled={busy} onClick={() => window.confirm(`${a.bank} · ${a.title} hatayein? Jin brands ko yeh diya hai unhe default account dikhega.`) && run("account-delete", { id: a.id }, "Account hata diya.")}>Hatayein</button>}
          </span>
        </div>
      ))}
      {f ? (
        <div style={{ ...mCard, display: "grid", gap: 10 }}>
          <b style={{ fontSize: 13 }}>{f.id ? "Account edit karein" : "Naya account"}</b>
          <div style={{ display: "grid", gap: 10, gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))" }}>
            {field("bank", "Bank ka naam", { maxLength: 80 })}{field("title", "Account title", { maxLength: 120 })}{field("account", "Account number", { maxLength: 40 })}{field("iban", "IBAN", { maxLength: 40, placeholder: "PK..." })}
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button style={mBtn(true)} disabled={busy || !f.bank.trim() || !f.title.trim() || !(f.account || f.iban)} onClick={() => run("account-save", f, "Account save ho gaya.").then((ok) => ok && setF(null))}>Save</button>
            <button style={mBtn(false)} onClick={() => setF(null)}>Cancel</button>
          </div>
        </div>
      ) : <div><button style={mBtn(true)} onClick={() => setF(blank)}>Naya account</button></div>}
    </div>
  );
}
