// Settings > Neezi Ads / CS Support: the brand reads the rates and terms and applies; after eNeezam's approval (Master
// Dashboard > Services) the fee account shows here: every charged order, NeX deductions and direct transfers. Worker services.js.
import { useCallback, useEffect, useState } from "react";
import Icon from "../components/Icon";
import { SettingsCard } from "../components/SettingsUI";
import { mBtn, mInput, mMuted } from "../components/master/masterUi";
import ServiceTerms from "../components/services/ServiceTerms";
import { Rates, Tiles, Charges, Payments } from "../components/services/svcParts";
import { SERVICE, svcApi, balanceTiles, day, money, today } from "../lib/svcApi";

const ABOUT = {
  ads: {
    lead: "Aap ke Meta ads Neezi lagata aur chalata hai: creative, text, audience, campaign aur budget ka khayal.",
    points: ["Fee sirf delivered order par, cancel aur return free", "Approve hote hi menu mein Meta Ads khul jata hai", "Meta ka ad budget aap ke apne ad account se jata hai"],
  },
  cs: {
    lead: "eNeezam ki team aap ke customers ko sambhalti hai: order confirmation, courier booking, courier complaints aur sawal.",
    points: ["Fee sirf booked order par", "Call aur WhatsApp eNeezam ke numbers se", "Hiring, training aur salary ka jhanjhat nahi"],
  },
};
const head = { margin: 0, fontSize: 14, fontWeight: 700, color: "var(--ne-text)" };

function DirectPay({ storeId, service, bank, onDone }) {
  const [f, setF] = useState({ amount: "", ref: "", paid_on: today() });
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const send = async (e) => {
    e.preventDefault();
    setBusy(true); setMsg("");
    const d = await svcApi("pay-submit", { store_id: storeId, service, ...f, amount: Number(f.amount) });
    setBusy(false);
    if (d.error) { setMsg(d.error); return; }
    setF({ amount: "", ref: "", paid_on: today() });
    onDone();
  };
  const field = (k, label, props) => <label style={{ ...mMuted, display: "grid", gap: 4, flex: "1 1 150px" }}>{label}<input required style={mInput} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} {...props} /></label>;
  return (
    <form onSubmit={send} style={{ display: "grid", gap: 10 }}>
      <h3 style={head}>Direct transfer</h3>
      {bank?.bank
        ? <p style={{ ...mMuted, margin: 0 }}>Is account mein bhejein: <b style={{ color: "var(--ne-text)" }}>{bank.bank} · {bank.title} · {bank.account || bank.iban}</b>{bank.account && bank.iban ? ` · IBAN ${bank.iban}` : ""}</p>
        : <p style={{ ...mMuted, margin: 0 }}>Bank account ki tafseel support@eneezam.com se lein.</p>}
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "end" }}>
        {field("amount", "Kitni raqam bheji", { type: "number", min: 1, step: "0.01" })}
        {field("paid_on", "Tareekh", { type: "date", max: today() })}
        {field("ref", "Transaction ID", { maxLength: 120 })}
        <button style={mBtn(true)} disabled={busy}>{busy ? "Bhej rahe hain..." : "Payment batayein"}</button>
      </div>
      {msg && <div role="alert" style={{ color: "var(--ne-danger)", fontSize: 12.5 }}>{msg}</div>}
    </form>
  );
}

export default function ServiceSettings({ service, storeId, onOpenSection, onAccess, onOpenAds }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [accept, setAccept] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [showTerms, setShowTerms] = useState(false);
  const meta = SERVICE[service];

  const load = useCallback(async () => {
    const d = await svcApi("state", { store_id: storeId });
    if (d.error) { setError(d.error); return; }
    setError(""); setData(d);
    onAccess?.(storeId, d.services.ads?.app?.status === "approved");
  }, [storeId, onAccess]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- the state is set after the request
  useEffect(() => { load(); }, [load]);

  const act = async (path, body) => {
    setBusy(true); setError("");
    const d = await svcApi(path, { store_id: storeId, service, ...body });
    setBusy(false);
    if (d.error) { setError(d.error); return; }
    load();
  };

  if (!data) return (
    <SettingsCard>{error ? <div role="alert" style={{ fontSize: 13 }}><span style={{ color: "var(--ne-danger)" }}>{error}</span> <button style={mBtn(false)} onClick={load}>Dobara koshish karein</button></div> : <span style={mMuted}>Load ho raha hai...</span>}</SettingsCard>
  );

  const s = data.services[service], app = s.app, status = app?.status;
  const on = status === "approved", waiting = status === "submitted";
  const kycOk = data.kyc === "approved";
  const free = on && app.fee_free;
  const badge = on ? ["On", "var(--ne-success)"] : waiting ? ["Approval ka intezar", "var(--ne-warning)"] : status === "rejected" ? ["Approve nahi hui", "var(--ne-danger)"] : status === "stopped" ? ["Band", "var(--ne-muted)"] : ["Off", "var(--ne-muted)"];
  const used = Number(s.balance?.orders) > 0 || s.payments.length > 0;

  return (
    <div style={{ padding: "1.25rem 0 2rem", color: "var(--ne-text)" }}>
      <SettingsCard>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
          <h2 style={{ margin: 0, fontSize: 17, fontWeight: 800, display: "flex", gap: 8, alignItems: "center" }}><Icon name={meta.icon} size={17} /> {meta.name}</h2>
          <span style={{ fontSize: 11.5, fontWeight: 800, color: badge[1], border: `1px solid ${badge[1]}`, borderRadius: 999, padding: "3px 10px" }}>{badge[0]}</span>
        </div>
        <p style={{ margin: "8px 0 10px", fontSize: 13.5, lineHeight: 1.55 }}>{ABOUT[service].lead}</p>
        <ul style={{ margin: 0, padding: 0, listStyle: "none", display: "grid", gap: 6, fontSize: 12.5 }}>
          {ABOUT[service].points.map((p) => <li key={p} style={{ display: "flex", gap: 7, alignItems: "center" }}><Icon name="check" size={12} style={{ color: "var(--ne-success)" }} /> {p}</li>)}
        </ul>
        {on && service === "ads" && <button style={{ ...mBtn(true), marginTop: 14 }} onClick={onOpenAds}>Meta Ads kholein</button>}
      </SettingsCard>

      <SettingsCard style={{ display: "grid", gap: 10 }}>
        <h3 style={head}>{s.own_rate && !free ? "Aap ka khaas rate" : "Rates"}</h3>
        {free ? <p style={{ ...mMuted, margin: 0 }}>Aap ke brand par abhi is service ki koi fee nahi lagti.</p> : (
          <>
            <Rates service={service} slabs={s.slabs} />
            <p style={{ ...mMuted, margin: 0 }}>{on
              ? (app.pay_mode === "nex" ? "Fee aap ki NeX payment se khud kat jati hai." : "Fee aap direct bank transfer se dete hain.")
              : "Fee aap ki NeX payment se katti hai, alag invoice nahi."}</p>
          </>
        )}
      </SettingsCard>

      {(used || (on && !free)) && (
        <SettingsCard style={{ display: "grid", gap: 16 }}>
          <h3 style={head}>{service === "ads" ? "Advertising ka hisab" : "CS Support ka hisab"}</h3>
          {s.since && <p style={{ ...mMuted, margin: "0 0 10px" }}>Hisab {day(s.since)} se aane wale orders ka hai.</p>}
          <Tiles items={balanceTiles(service, s.balance)} />
          {Number(s.balance?.waiting) > 0 && <p style={{ ...mMuted, margin: 0 }}>{money(s.balance.waiting)} ki transfer check ho rahi hai.</p>}
          {on && app.pay_mode === "direct" && <DirectPay storeId={storeId} service={service} bank={data.bank} onDone={load} />}
          <div style={{ display: "grid", gap: 8 }}><h3 style={head}>Payments</h3><Payments list={s.payments} /></div>
          <div style={{ display: "grid", gap: 8 }}><h3 style={head}>Orders</h3><Charges storeId={storeId} service={service} path="charges" /></div>
        </SettingsCard>
      )}

      {waiting && (
        <SettingsCard style={{ display: "grid", gap: 10 }}>
          <h3 style={head}>Request eNeezam ke paas hai</h3>
          <p style={{ ...mMuted, margin: 0 }}>{day(app.requested_at)} ko bheji gayi. Approve hote hi service on ho jayegi aur email aayegi.</p>
          <div><button style={mBtn(false, true)} disabled={busy} onClick={() => act("withdraw")}>Request wapas lein</button></div>
        </SettingsCard>
      )}

      {!on && !waiting && (
        <SettingsCard style={{ display: "grid", gap: 14 }}>
          <h3 style={head}>{status ? "Dobara apply karein" : "Apply karein"}</h3>
          {status === "rejected" && app.review_note && <div role="alert" style={{ border: "1px solid var(--ne-danger)", borderRadius: 10, padding: "9px 12px", fontSize: 12.5 }}><b style={{ color: "var(--ne-danger)" }}>Wajah:</b> {app.review_note}</div>}
          <div style={{ display: "flex", gap: 10, alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", border: "1px solid var(--ne-border)", borderRadius: 11, padding: "10px 12px", fontSize: 13 }}>
            <span style={{ display: "flex", gap: 8, alignItems: "center" }}><Icon name={kycOk ? "check" : "warning"} size={14} style={{ color: kycOk ? "var(--ne-success)" : "var(--ne-warning)" }} />
              {kycOk ? "NeX courier ki KYC approved hai. Alag KYC nahi chahiye." : data.kyc === "submitted" ? "NeX ki KYC check ho rahi hai. Approve hote hi yahan apply karein." : "Is service ke liye NeX courier lazmi hai. Pehle us ki KYC karein."}</span>
            {!kycOk && data.kyc !== "submitted" && <button style={mBtn(true)} onClick={() => onOpenSection?.("courier-connect")}>NeX shuru karein</button>}
          </div>
          {!s.active ? <p style={{ ...mMuted, margin: 0 }}>Yeh service abhi nayi requests nahi le rahi.</p> : (
            <>
              <div>
                <h3 style={{ ...head, marginBottom: 8 }}>Terms aur conditions</h3>
                <div tabIndex={0} role="region" aria-label="Terms aur conditions" style={{ maxHeight: 300, overflowY: "auto", border: "1px solid var(--ne-border)", borderRadius: 11, padding: 14, background: "var(--ne-surface)" }}><ServiceTerms service={service} /></div>
              </div>
              <label style={{ ...mMuted, display: "grid", gap: 4 }}>eNeezam ke liye note (marzi ho to)
                <textarea style={mInput} rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
              </label>
              <label style={{ display: "flex", gap: 8, alignItems: "flex-start", fontSize: 13, lineHeight: 1.5 }}>
                <input type="checkbox" checked={accept} onChange={(e) => setAccept(e.target.checked)} style={{ marginTop: 3 }} />
                <span>Main ne terms parh li hain aur qubool hain. Product (faulty, fake ya counterfeit bhi) ki poori zimmedari brand owner ki hai, eNeezam ki nahi.</span>
              </label>
              <div><button style={{ ...mBtn(true), opacity: accept && kycOk && !busy ? 1 : 0.5 }} disabled={!accept || !kycOk || busy} onClick={() => act("apply", { accept_terms: true, terms_version: s.terms_version, note })}>{busy ? "Bhej rahe hain..." : "Approval ke liye bhejein"}</button></div>
            </>
          )}
        </SettingsCard>
      )}
      {error && <div role="alert" style={{ color: "var(--ne-danger)", fontSize: 13, marginBottom: 14 }}>{error}</div>}

      {(on || waiting) && (
        <SettingsCard style={{ display: "grid", gap: 10 }}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
            <h3 style={head}>Terms aur conditions</h3>
            <button style={mBtn(false)} aria-expanded={showTerms} onClick={() => setShowTerms(!showTerms)}>{showTerms ? "Band karein" : "Parhein"}</button>
          </div>
          {app.terms_accepted_at && <p style={{ ...mMuted, margin: 0 }}>{day(app.terms_accepted_at)} ko qubool ki gayin (version {app.terms_version}).</p>}
          {showTerms && <ServiceTerms service={service} />}
        </SettingsCard>
      )}
    </div>
  );
}
