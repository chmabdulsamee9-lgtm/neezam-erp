// Master Dashboard > Services (eNeezam owner): Neezi Ads and CS Support. Requests to approve, each brand's rates, how it pays
// (cut from NeX or direct transfer) and its account, direct transfers to confirm, the default rates. Worker services.js /svc/admin/*.
import { useCallback, useEffect, useState } from "react";
import Icon from "../components/Icon";
import Toggle from "../components/Toggle";
import { mCard, mMuted, mBtn, mInput } from "../components/master/masterUi";
import { MasterTabs } from "../components/master/MasterParts";
import StartPicker from "../components/services/StartPicker";
import Statements from "../components/services/Statements";
import BankAccounts from "../components/services/BankAccounts";
import { Table, Tiles, Payments, PayStatus } from "../components/services/svcParts";
import { SERVICE, svcApi, balanceTiles, payWay, money, day, today, slabLabel } from "../lib/svcApi";

const STATUS = { submitted: ["Approve karein", "var(--ne-warning)"], approved: ["On", "var(--ne-success)"], rejected: ["Rejected", "var(--ne-danger)"], stopped: ["Band", "var(--ne-muted)"] };
const small = { ...mInput, padding: "7px 9px" };
const lab = { ...mMuted, display: "grid", gap: 4 };

/** fee slabs as inputs; the last row is open-ended */
function SlabEditor({ slabs, onChange }) {
  const set = (i, k, v) => onChange(slabs.map((s, j) => (j === i ? { ...s, [k]: v } : s)));
  return (
    <div style={{ display: "grid", gap: 6, maxWidth: 430 }}>
      {slabs.map((s, i) => (
        <div key={i} style={{ display: "grid", gridTemplateColumns: "1fr 1fr 34px", gap: 8, alignItems: "end" }}>
          <label style={lab}>{s.upto === null ? "Cart" : "Cart (tak)"}
            {s.upto === null ? <span style={{ ...small, color: "var(--ne-muted)" }}>{i ? `${Number(slabs[i - 1].upto || 0) + 1} ya zyada` : "Har order"}</span>
              : <input style={small} type="number" min={1} value={s.upto} onChange={(e) => set(i, "upto", e.target.value)} />}
          </label>
          <label style={lab}>Fee Rs<input style={small} type="number" min={0} value={s.fee} onChange={(e) => set(i, "fee", e.target.value)} /></label>
          {s.upto !== null ? <button style={{ ...mBtn(false, true), padding: 8 }} aria-label="Yeh slab hatayein" onClick={() => onChange(slabs.filter((_, j) => j !== i))}><Icon name="trash" size={13} /></button> : <span />}
        </div>
      ))}
      {slabs.length < 6 && <button style={{ ...mBtn(false), justifySelf: "start" }} onClick={() => onChange([...slabs.slice(0, -1), { upto: "", fee: "" }, slabs[slabs.length - 1]])}><Icon name="plus" size={12} /> Slab</button>}
    </div>
  );
}
const noStart = { by: "date", value: "", ready: false };
const startBody = (s) => (s.value.trim() ? { start: { by: s.by, value: s.value.trim() } } : {});
const startWaits = (s) => s.value.trim() !== "" && !s.ready;
const typed = (slabs) => slabs.map((s) => ({ upto: s.upto === null ? null : s.upto === "" ? "" : Number(s.upto), fee: s.fee }));

function BrandCard({ row, defaults, payments, accounts, run, busy }) {
  const [open, setOpen] = useState(row.status === "submitted");
  const [own, setOwn] = useState(Boolean(row.slabs));
  const [slabs, setSlabs] = useState(row.slabs || defaults);
  const [mode, setMode] = useState(row.pay_mode);
  const [free, setFree] = useState(row.fee_free);
  const [note, setNote] = useState("");
  const [pay, setPay] = useState({ amount: "", ref: "", paid_on: today(), method: "direct" });
  const [start, setStart] = useState(noStart);
  const [recount, setRecount] = useState(false);
  const [bank, setBank] = useState(row.account_id || "");
  const id = { store_id: row.store_id, service: row.service };
  const terms = { slabs: own ? typed(slabs) : null, pay_mode: mode, account_id: bank || null, fee_free: free, ...(free ? {} : startBody(start)), ...(!free && recount ? { recount: true } : {}) };
  const since = row.periods?.[0]?.from;
  const blocked = busy || (!free && startWaits(start));
  const wait = row.status === "submitted";
  const [label, color] = STATUS[row.status];
  const name = row.kyc?.brand_name || row.stores?.store_name || "-";
  return (
    <div style={{ ...mCard, display: "grid", gap: 14 }}>
      <button onClick={() => setOpen(!open)} aria-expanded={open} style={{ all: "unset", cursor: "pointer", display: "flex", gap: 10, justifyContent: "space-between", alignItems: "center", flexWrap: "wrap" }}>
        <span style={{ display: "flex", gap: 9, alignItems: "center" }}><Icon name={SERVICE[row.service].icon} size={15} /><b style={{ fontSize: 14 }}>{name}</b><span style={mMuted}>{SERVICE[row.service].name}</span></span>
        <span style={{ display: "flex", gap: 12, alignItems: "center", fontSize: 12.5 }}>
          {row.fee_free ? <span style={mMuted}>Bina fee</span> : <span>{row.slabs ? "Khaas rate" : "Default rate"} · {row.pay_mode === "nex" ? "NeX se" : "Direct"}</span>}
          {row.account.due > 0 && <b style={{ color: "var(--ne-warning)" }}>Dena hai {money(row.account.due)}</b>}
          <b style={{ color }}>{label}</b><Icon name={open ? "chevronUp" : "chevronDown"} size={13} />
        </span>
      </button>
      {open && (
        <>
          <div style={mMuted}>
            {row.kyc ? <>{row.kyc.contact_name} · {row.kyc.mobile} · NeX KYC: <b>{row.kyc.status}</b></> : "NeX KYC nahi hui"}
            {" · "}{row.terms_accepted_at ? `Terms ${row.terms_version} qubool: ${day(row.terms_accepted_at)}` : "Terms qubool nahi ki (eNeezam ne khud on ki)"}
            {row.note && <div style={{ marginTop: 6, color: "var(--ne-text)" }}>"{row.note}"</div>}
            {row.review_note && <div style={{ marginTop: 6 }}>Note: {row.review_note}</div>}
          </div>
          {!wait && <Tiles items={balanceTiles(row.service, { ...row.balance, due: row.account.due })} />}

          <div style={{ display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fit, minmax(270px, 1fr))" }}>
            <div style={{ display: "grid", gap: 10, alignContent: "start" }}>
              <b style={{ fontSize: 13 }}>Rate</b>
              <span style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 12.5 }}><Toggle on={free} onChange={setFree} label="Bina fee" /> Bina fee (koi charge nahi)</span>
              {!free && <span style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 12.5 }}><Toggle on={own} onChange={setOwn} label="Khaas rate" /> Is brand ka khaas rate</span>}
              {!free && (own ? <SlabEditor slabs={slabs} onChange={setSlabs} /> : <span style={mMuted}>Default: {defaults.map((s, i) => `${slabLabel(defaults, i)} = ${money(s.fee)}`).join(", ")}</span>)}
            </div>
            <div style={{ display: "grid", gap: 10, alignContent: "start" }}>
              <b style={{ fontSize: 13 }}>Fee kaise milegi</b>
              {[["nex", "NeX payment se khud kate", "Statement 'Mark as paid' karte waqt fee khud minus hoti hai"], ["direct", "Direct transfer", "Brand khud bhejta hai, NeX payment poori jati hai"]].map(([k, t, sub]) => (
                <label key={k} style={{ display: "flex", gap: 8, fontSize: 12.5, alignItems: "flex-start" }}><input type="radio" name={`pay-${row.store_id}-${row.service}`} checked={mode === k} onChange={() => setMode(k)} style={{ marginTop: 2 }} /><span><b>{t}</b><br /><span style={mMuted}>{sub}</span></span></label>
              ))}
              {mode === "direct" && <label style={lab}>Brand ko yeh account dikhega<select style={small} value={bank} onChange={(e) => setBank(e.target.value)}><option value="">Default account</option>{accounts.map((a) => <option key={a.id} value={a.id}>{a.bank} · {a.title}</option>)}</select></label>}
            </div>
          </div>

          {!free && (row.status !== "stopped") && (
            <div style={{ display: "grid", gap: 8, borderTop: "1px solid var(--ne-border)", paddingTop: 12 }}>
              <b style={{ fontSize: 13 }}>Hisab kahan se shuru ho</b>
              <span style={mMuted}>{since ? <>Abhi: <b>{day(since)}</b> se aane wale orders. </> : wait ? "Khali chhorein to approve hone ke baad ke orders. " : "Khali chhorein to Save ke baad ke orders. "}Brand ne service pehle se li hui hai to us ki tareekh ya pehla order number likhein.</span>
              <StartPicker storeId={row.store_id} service={row.service} slabs={own ? typed(slabs) : null} recount={recount} value={start} onChange={setStart} />
              {since && <span style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 12.5 }}><Toggle on={recount} onChange={setRecount} label="Pehle ke orders par bhi yehi rate" /> Pehle ginay gaye orders par bhi yehi rate lagayein</span>}
            </div>
          )}

          {wait && <label style={lab}>Wajah (sirf reject ke liye, brand ko dikhegi)<input style={mInput} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} /></label>}
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {wait ? (
              <>
                <button style={mBtn(true)} disabled={blocked} onClick={() => run("review", { ...id, action: "approve", ...terms }, `${name}: approve ho gayi.`)}>Approve</button>
                <button style={mBtn(false, true)} disabled={busy || !note.trim()} onClick={() => run("review", { ...id, action: "reject", note }, "Wajah ke sath wapas bhej di.")}>Reject</button>
              </>
            ) : (
              <>
                <button style={mBtn(true)} disabled={blocked} onClick={() => run("save", { ...id, ...terms }, terms.start || terms.recount ? "Save ho gaya. Hisab dobara lag gaya." : "Save ho gaya. Naya rate agle orders par lagega.")}>Save</button>
                {row.status === "approved"
                  ? <button style={mBtn(false, true)} disabled={busy} onClick={() => window.confirm(`${name} ki ${SERVICE[row.service].name} band karein? Pehle ke orders ka hisab rahega.`) && run("save", { ...id, status: "stopped" }, "Service band kar di.")}>Service band karein</button>
                  : <button style={mBtn(false)} disabled={busy} onClick={() => run("save", { ...id, ...terms, status: "approved" }, "Service on kar di.")}>Dobara on karein</button>}
              </>
            )}
          </div>
          {!wait && (!row.fee_free || row.account.statements.length > 0) && (
            <>
              <b style={{ fontSize: 13 }}>Statements</b>
              <Statements account={row.account} storeId={row.store_id} service={row.service} payMode={row.pay_mode} path="admin/charges" busy={busy} onPay={(p) => run("statement-pay", { ...id, ...p }, `${name}: statement paid mark ho gayi.`)} />
            </>
          )}
          {!wait && !row.fee_free && (
            <>
              <b style={{ fontSize: 13 }}>Pehle ki ya ikatthi payment likhein <span style={mMuted}>(sab se purani unpaid statement se shuru ho kar lagti hai)</span></b>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "end" }}>
                <label style={lab}>Raqam<input style={{ ...small, width: 120 }} type="number" min={1} value={pay.amount} onChange={(e) => setPay({ ...pay, amount: e.target.value })} /></label>
                <label style={lab}>Tareekh<input style={small} type="date" value={pay.paid_on} onChange={(e) => setPay({ ...pay, paid_on: e.target.value })} /></label>
                <label style={lab}>Kaise mili<select style={small} value={pay.method} onChange={(e) => setPay({ ...pay, method: e.target.value })}><option value="direct">Direct transfer</option><option value="nex">NeX payment se pehle kati</option></select></label>
                <label style={{ ...lab, flex: "1 1 160px" }}>Transaction ID (marzi ho to)<input style={small} maxLength={120} value={pay.ref} onChange={(e) => setPay({ ...pay, ref: e.target.value })} /></label>
                <button style={mBtn(false)} disabled={busy || !(Number(pay.amount) > 0)} onClick={() => run("payment-add", { ...id, ...pay, amount: Number(pay.amount), old: true }, `${money(pay.amount)} likh li.`).then((ok) => ok && setPay({ ...pay, amount: "", ref: "" }))}>Payment likhein</button>
              </div>
            </>
          )}
          {payments.length > 0 && <Payments list={payments} />}
        </>
      )}
    </div>
  );
}

function Defaults({ s, run, busy }) {
  const [slabs, setSlabs] = useState(s.slabs);
  const [active, setActive] = useState(s.active);
  return (
    <div style={{ ...mCard, display: "grid", gap: 12, alignContent: "start" }}>
      <b>{SERVICE[s.service].name} <span style={mMuted}>/ {SERVICE[s.service].per}</span></b>
      <SlabEditor slabs={slabs} onChange={setSlabs} />
      <span style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 12.5 }}><Toggle on={active} onChange={setActive} label="Nayi requests" /> Nayi requests lein</span>
      <div><button style={mBtn(true)} disabled={busy} onClick={() => run("defaults", { service: s.service, slabs: typed(slabs), active }, "Default rates save ho gaye.")}>Save</button></div>
    </div>
  );
}

function AddBrand({ data, service, run, busy }) {
  const [f, setF] = useState({ store_id: "", free: false });
  const [start, setStart] = useState(noStart);
  const has = new Set(data.stores.map((s) => `${s.store_id}|${s.service}`));
  return (
    <div style={{ ...mCard, display: "grid", gap: 10 }}>
      <b style={{ fontSize: 13 }}>{SERVICE[service].name}: brand khud add karein</b>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "end" }}>
      <label style={{ ...lab, flex: "1 1 200px" }}>Brand
        <select style={small} value={f.store_id} onChange={(e) => { setF({ ...f, store_id: e.target.value }); setStart(noStart); }}><option value="">Brand chunein</option>{data.stores_list.filter((s) => !has.has(`${s.id}|${service}`)).map((s) => <option key={s.id} value={s.id}>{s.store_name}</option>)}</select>
      </label>
      <label style={lab}>Fee<select style={small} value={f.free ? "free" : "fee"} onChange={(e) => setF({ ...f, free: e.target.value === "free" })}><option value="fee">Default rate</option><option value="free">Bina fee</option></select></label>
      </div>
      {!f.free && f.store_id && (
        <>
          <span style={mMuted}>Kahan se shuru hua? Khali chhorein to aaj ke baad ke orders.</span>
          <StartPicker key={f.store_id} storeId={f.store_id} service={service} slabs={null} recount={false} value={start} onChange={setStart} />
        </>
      )}
      <div><button style={mBtn(true)} disabled={busy || !f.store_id || (!f.free && startWaits(start))} onClick={() => run("save", { store_id: f.store_id, service, status: "approved", fee_free: f.free, ...(f.free ? {} : startBody(start)) }, "On kar di. Khaas rate ya purani payment likhni ho to brand kholein.").then((ok) => { if (ok) { setF({ ...f, store_id: "" }); setStart(noStart); } })}>On karein</button></div>
    </div>
  );
}

export default function ServicesAdmin({ onExit }) {
  const [data, setData] = useState(null);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState("ads");
  const load = useCallback(async () => {
    const d = await svcApi("admin/overview");
    if (d.error) setMsg({ bad: true, text: d.error }); else setData(d);
  }, []);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- the state is set after the request
  useEffect(() => { load(); }, [load]);
  const run = async (path, body, ok) => {
    setBusy(true); setMsg(null);
    const d = await svcApi(`admin/${path}`, body);
    setBusy(false);
    setMsg({ bad: Boolean(d.error), text: d.error || ok });
    if (!d.error) await load();
    return !d.error;
  };
  const rows = (service) => (data?.stores || []).filter((s) => s.service === service).sort((a, b) => (b.status === "submitted") - (a.status === "submitted") || b.account.due - a.account.due);
  const open = (service) => rows(service).filter((s) => s.status === "submitted").length;
  const direct = (data?.payments || []).filter((p) => p.method === "direct" || !p.statement_id);
  const toCheck = direct.filter((p) => p.status === "submitted").length;
  const sum = (service) => {
    const t = { orders: 0, charged: 0, paid_nex: 0, paid_direct: 0, balance: 0, due: 0 };
    for (const s of rows(service)) for (const k of Object.keys(t)) t[k] += Number(k === "due" ? s.account.due : s.balance?.[k]) || 0;
    return t;
  };
  const brandOf = (p) => data.stores.find((s) => s.store_id === p.store_id)?.kyc?.brand_name || p.stores?.store_name || "-";
  return (
    <div className="ne-app-shell ne-master" style={{ height: "100%", overflow: "auto" }}>
      <div style={{ padding: "20px 16px 50px", maxWidth: 1040, margin: "0 auto", display: "grid", gap: 14, color: "var(--ne-text)" }}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
          <div><h1 style={{ margin: 0, fontSize: 20, fontWeight: 800 }}>Services</h1><p style={{ ...mMuted, margin: "2px 0 0" }}>Neezi Ads aur CS Support: requests, rates aur hisab.</p></div>
          <button style={mBtn(false)} onClick={onExit}>Master Dashboard</button>
        </div>
        {msg && <div role={msg.bad ? "alert" : "status"} style={{ ...mCard, padding: 10, fontSize: 13, color: msg.bad ? "var(--ne-danger)" : "var(--ne-success)" }}>{msg.text} {!data && <button style={mBtn(false)} onClick={load}>Dobara koshish karein</button>}</div>}
        {!data && !msg && <div style={mMuted}>Load ho raha hai...</div>}
        {data && (
          <>
            <MasterTabs active={tab} onChange={setTab} tabs={[
              ...["ads", "cs"].map((k) => ({ key: k, label: SERVICE[k].name, icon: SERVICE[k].icon, count: open(k) || rows(k).length, alert: open(k) > 0 })),
              { key: "direct", label: "Payments", icon: "cash", count: toCheck || direct.length, alert: toCheck > 0 },
              { key: "rates", label: "Default rates", icon: "tag" },
              { key: "bank", label: "Bank accounts", icon: "card", count: data.accounts.length },
            ]} />
            {(tab === "ads" || tab === "cs") && (
              <>
                <Tiles items={balanceTiles(tab, sum(tab))} />
                {rows(tab).length === 0 && <p style={{ ...mMuted, margin: 0 }}>Abhi kisi brand ne apply nahi kiya.</p>}
                {rows(tab).map((r) => <BrandCard key={`${r.store_id}-${r.service}-${r.updated_at}`} row={r} defaults={data.settings.find((s) => s.service === tab).slabs} payments={data.payments.filter((p) => p.store_id === r.store_id && p.service === tab)} accounts={data.accounts} run={run} busy={busy} />)}
                <AddBrand key={tab} data={data} service={tab} run={run} busy={busy} />
              </>
            )}
            {tab === "direct" && (
              <div style={mCard}>
                <Table head={["Brand", "Service", "Tareekh", "Raqam", "Kaise", "Transaction ID", "Halat", ""]} empty="Abhi koi payment nahi."
                  rows={direct.map((p) => ({ key: p.id, cells: [<b key="b">{brandOf(p)}</b>, SERVICE[p.service].name, day(p.paid_on || p.created_at), money(p.amount), payWay(p), p.ref || "-", <PayStatus key="s" status={p.status} />,
                    <span key="x" style={{ display: "flex", gap: 6 }}>
                      {p.status === "submitted" && <button style={mBtn(true)} disabled={busy} onClick={() => window.confirm(`${money(p.amount)} aap ke bank mein aa gaye?`) && run("payment-review", { id: p.id, action: "confirm" }, "Payment confirm.")}>Mil gayi</button>}
                      {p.status !== "rejected" && <button style={mBtn(false, true)} disabled={busy} onClick={() => window.confirm("Yeh payment hisab se nikal dein?") && run("payment-review", { id: p.id, action: "reject" }, "Payment hisab se nikal di.")}>Nahi mili</button>}
                    </span>] }))} />
              </div>
            )}
            {tab === "bank" && <BankAccounts accounts={data.accounts} run={run} busy={busy} />}
            {tab === "rates" && (
              <>
                <p style={{ ...mMuted, margin: 0 }}>Yeh rates har us brand par lagte hain jis ka khaas rate nahi. Pehle ginay gaye orders ki fee nahi badalti.</p>
                <div style={{ display: "grid", gap: 14, gridTemplateColumns: "repeat(auto-fit, minmax(290px, 1fr))" }}>{data.settings.map((s) => <Defaults key={`${s.service}-${s.updated_at}`} s={s} run={run} busy={busy} />)}</div>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
