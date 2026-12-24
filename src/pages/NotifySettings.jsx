// Settings > Notifications: what this person is told about, when and with which sound. The choices belong to the person, not to the
// store or the device, and are saved at once. Defaults and limits: worker shared/notify-core.js.
import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import Icon from "../components/Icon";
import Toggle from "../components/Toggle";
import { useLanguage } from "../i18n";
import { nexApi } from "../lib/nexApi";
import { IN_APP, hasPush, setupPush } from "../lib/appShell";
import { turnOffWebPush, turnOnWebPush, webPushStatus } from "../lib/webPush";
import "./notify.css";

// kind -> [icon, title, about], Roman Urdu and English
const TEXT = {
  new_order: ["package", ["Naya order", "Foran, tasveer aur Call / WhatsApp button ke sath"], ["New order", "At once, with the picture and the Call / WhatsApp buttons"]],
  pending: ["pending", ["Pending yaad-dehani", "Jab orders der tak confirm na hon"], ["Pending reminder", "When orders wait too long to be confirmed"]],
  booked: ["clipboard", ["Orders book hue", "Aakhri booking ke baad kul tadaad"], ["Orders booked", "The total, after the last booking"]],
  picked: ["truck", ["Pickup ho gaya", "Courier ne kitne parcel uthaye"], ["Picked up", "How many parcels the courier took"]],
  pickup_failed: ["warning", ["Pickup nahi hua", "Order numbers ke sath"], ["Pickup failed", "With the order numbers"]],
  dispatched: ["send", ["Dispatch ho gaye", "Kitne parcel raaste mein hain"], ["Dispatched", "How many parcels are on their way"]],
  out: ["map", ["Delivery ke liye nikle", "Rider ke paas kitne parcel hain"], ["Out for delivery", "How many parcels are with the rider"]],
  attempt_failed: ["error", ["Delivery nahi ho saki", "Order number ke sath, taake customer se foran baat ho"], ["Delivery attempt failed", "With the order number, so you can call the customer"]],
  delivered: ["check", ["Deliver hue", "Kul tadaad aur raqam"], ["Delivered", "The total number and amount"]],
  returned: ["undo", ["Wapas aaye", "Kul tadaad aur raqam"], ["Returned", "The total number and amount"]],
  ads: ["megaphone", ["Ads ki warning", "Paisa lag raha ho aur order na aa raha ho"], ["Ads warning", "When money is spent but no order comes"]],
  report: ["chart", ["Roz ki report", "Orders, delivery, ads aur profit ek jagah"], ["Daily report", "Orders, delivery, ads and profit together"]],
};
const GROUPS = [[["Orders", "Orders"], ["new_order", "pending"]], [["Courier", "Courier"], ["booked", "picked", "pickup_failed", "dispatched", "out", "attempt_failed", "delivered", "returned"]], [["Ads aur report", "Ads and report"], ["ads", "report"]]];
const ITEMS = [["orders", "Orders", "Orders"], ["delivery", "Delivery aur return", "Delivery and returns"], ["ads", "Ads ka kharcha", "Ad spend"], ["profit", "Profit / nuqsan", "Profit / loss"], ["courier", "Courier payment", "Courier payment"], ["stores", "Har store alag", "Each store"]];
const FIELDS = [["photo", "Tasveer", "Picture"], ["sku", "SKU", "SKU"], ["amount", "Raqam", "Amount"], ["city", "Shehar", "City"]];
const WAIT = [0, 3, 5, 10, 15, 30, 60, 120, 180], HOURS = [1, 2, 3, 4, 6, 8, 12, 24], SPEND = [500, 1000, 1500, 2000, 3000, 5000, 10000, 20000];

function Pick({ label, value, list, text, onChange, small }) {
  const all = list.includes(value) ? list : [...list, value].sort((a, b) => a - b);
  return (
    <label className={`nt-pick${small ? " small" : ""}`}><span>{label}</span>
      <select value={value} onChange={(e) => onChange(Number(e.target.value))}>{all.map((v) => <option key={v} value={v}>{text(v)}</option>)}</select>
    </label>
  );
}
const Time = ({ label, value, onChange }) => <label className="nt-pick"><span>{label}</span><input type="time" value={value} onChange={(e) => e.target.value && onChange(e.target.value)} /></label>;
const Chip = ({ on, onChange, children }) => <button type="button" className={`nt-chip${on ? " on" : ""}`} aria-pressed={on} onClick={() => onChange(!on)}>{on && <Icon name="check" size={12} />}{children}</button>;

function ThisDevice({ userId, L, devices, onChanged }) {
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    let alive = true;
    const look = () => { if (!document.hidden) (IN_APP ? setupPush(userId) : webPushStatus(userId)).then((s) => alive && setStatus(s)).catch(() => alive && setStatus("none")); };
    look();
    document.addEventListener("visibilitychange", look); // back from the phone's settings
    return () => { alive = false; document.removeEventListener("visibilitychange", look); };
  }, [userId]);
  const turn = async (on) => {
    setBusy(true); setError("");
    try {
      if (IN_APP) setStatus(await setupPush(userId, true));
      else if (on) { const r = await turnOnWebPush(userId); setStatus(r.status); if (r.error) setError(L("On nahi ho saka. Dobara koshish karein.", "Could not turn it on. Please try again.")); }
      else { await turnOffWebPush(); setStatus("off"); }
    } catch { setError(L("On nahi ho saka. Dobara koshish karein.", "Could not turn it on. Please try again.")); }
    setBusy(false);
    onChanged();
  };
  const here = IN_APP ? L("Is phone par", "On this phone") : L("Is computer par", "On this computer");
  const say = {
    on: IN_APP ? L("Notifications on hain", "Notifications are on") : L("On hain. Portal band ho tab bhi aayengi, bas browser chalta rahe.", "On. They come even when the portal is closed, as long as the browser is running."),
    off: L("Abhi band hain", "Off right now"), ask: L("Abhi band hain", "Off right now"),
    blocked: IN_APP ? L("Phone ki setting mein band hain. On karein dabayein aur ijazat dein.", "Turned off in the phone settings. Press Turn on and allow them.") : L("Browser ne rok rakhi hain. Address ke saath wale taale par click kar ke Notifications ko Allow karein, phir page dobara kholein.", "The browser blocks them. Click the lock next to the address, set Notifications to Allow, then open the page again."),
    none: IN_APP && !hasPush() ? L("App purani hai, nayi version install karein", "This app is old, install the new version") : L("Ye browser notifications nahi deta. Chrome ya Edge mein kholein.", "This browser has no notifications. Open it in Chrome or Edge."),
  }[status];
  const phones = devices.filter((d) => d.kind !== "web").length, webs = devices.length - phones;
  return (
    <section className="nt-card nt-here">
      <span className="nt-ic"><Icon name={IN_APP ? "mobile" : "desktop"} size={18} /></span>
      <div className="nt-tx">
        <strong>{here}</strong>
        <span>{error || say || "…"}</span>
        <small>{L(`Aapke account se jure hue: ${phones} phone, ${webs} computer`, `Connected to your account: ${phones} phone${phones === 1 ? "" : "s"}, ${webs} computer${webs === 1 ? "" : "s"}`)}</small>
      </div>
      {(status === "off" || status === "ask" || (status === "blocked" && IN_APP)) && <button className="nt-main" disabled={busy} onClick={() => turn(true)}>{busy ? "…" : L("On karein", "Turn on")}</button>}
      {status === "on" && !IN_APP && <button className="nt-plain" disabled={busy} onClick={() => turn(false)}>{busy ? "…" : L("Band karein", "Turn off")}</button>}
    </section>
  );
}

function Kind({ kind, value, L, lang, onChange, order, onOrder }) {
  const [icon, ur, en] = TEXT[kind], [title, about] = lang === "en" ? en : ur;
  const [test, setTest] = useState("");
  const set = (k) => (v) => onChange({ ...value, [k]: v });
  const send = async () => {
    setTest("…");
    const r = await nexApi("test", { kind }, "notify");
    setTest(r.success ? L("Bhej di", "Sent") : r.error || L("Nahi ja saki", "Not sent"));
    setTimeout(() => setTest(""), 5000);
  };
  const minutes = (m) => (m === 0 ? L("foran", "at once") : m < 60 ? L(`${m} minute baad`, `after ${m} minutes`) : L(`${m / 60} ghante baad`, `after ${m / 60} hour${m === 60 ? "" : "s"}`));
  const hours = (h) => L(`${h} ghante`, `${h} hour${h === 1 ? "" : "s"}`);
  return (
    <div className="nt-kind">
      <div className="nt-row">
        <span className="nt-ic"><Icon name={icon} size={16} /></span>
        <div className="nt-tx"><strong>{title}</strong><span>{about}</span></div>
        <Toggle on={value.on} onChange={set("on")} label={title} />
      </div>
      {value.on && (
        <div className="nt-more">
          <button type="button" className={`nt-chip${value.sound ? " on" : ""}`} aria-pressed={value.sound} onClick={() => set("sound")(!value.sound)}><Icon name="bell" size={12} />{value.sound ? L("Awaaz on", "Sound on") : L("Khamosh", "Silent")}</button>
          <button type="button" className="nt-test" onClick={send} disabled={test === "…"}>{test || "Test"}</button>
          {"wait" in value && <Pick small label={L("Batayein", "Tell me")} value={value.wait} list={WAIT} text={minutes} onChange={set("wait")} />}
          {"after" in value && <Pick label={L("Pehli baar", "First after")} value={value.after} list={HOURS} text={(h) => L(`${h} ghante baad`, hours(h))} onChange={set("after")} />}
          {"every" in value && <Pick label={L("Phir har", "Then every")} value={value.every} list={HOURS} text={hours} onChange={set("every")} />}
          {"limit" in value && <Pick label={L("Itna kharcha ho jaye", "Spent without an order")} value={value.limit} list={SPEND} text={(n) => `Rs ${n.toLocaleString("en-US")}`} onChange={set("limit")} />}
          {"time" in value && <Time label={L("Roz", "Every day at")} value={value.time} onChange={set("time")} />}
          {kind === "new_order" && <div className="nt-line"><span>{L("Notification mein dikhayein:", "Show in the notification:")}</span>{FIELDS.map(([k, u, e]) => <Chip key={k} on={order[k]} onChange={(v) => onOrder({ ...order, [k]: v })}>{L(u, e)}</Chip>)}</div>}
          {kind === "report" && <div className="nt-line"><span>{L("Report mein ho:", "In the report:")}</span>{ITEMS.map(([k, u, e]) => <Chip key={k} on={value.items[k]} onChange={(v) => set("items")({ ...value.items, [k]: v })}>{L(u, e)}</Chip>)}<Link className="nt-link" to="/daily-report">{L("Aaj ki report dekhein", "See today's report")}</Link></div>}
        </div>
      )}
    </div>
  );
}

export default function NotifySettings({ userId }) {
  const [lang] = useLanguage();
  const L = (ur, en) => (lang === "en" ? en : ur);
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  const [find, setFind] = useState("");
  const waiting = useRef(null), timer = useRef(0);

  const load = useCallback(async () => {
    const d = await nexApi("prefs", {}, "notify");
    if (d.error) { setError(d.error); return; }
    setError("");
    // a choice made while this was on its way stays
    setData((was) => ({ ...d, prefs: waiting.current || was?.prefs || d.prefs }));
  }, []);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- the state is set after the request
  useEffect(() => { load(); }, [load]);

  const save = useCallback(async () => {
    clearTimeout(timer.current);
    const prefs = waiting.current;
    if (!prefs) return;
    waiting.current = null;
    setSaved("busy");
    const r = await nexApi("prefs-save", { prefs }, "notify");
    if (r.success) { setSaved(waiting.current ? "busy" : "ok"); return; }
    waiting.current = waiting.current || prefs;
    setSaved("error");
  }, []);
  // leaving the page at once still saves the last choice
  useEffect(() => () => { save(); }, [save]);
  const change = (prefs) => {
    setData((d) => ({ ...d, prefs }));
    waiting.current = prefs;
    clearTimeout(timer.current);
    timer.current = setTimeout(save, 500);
  };

  if (!data) return <div className="nt"><div className="nt-card nt-empty">{error ? <>{error} <button className="nt-plain" onClick={load}>{L("Dobara", "Try again")}</button></> : L("Load ho raha hai…", "Loading…")}</div></div>;
  const { prefs, kinds, stores } = data, setKind = (k, v) => change({ ...prefs, kinds: { ...prefs.kinds, [k]: v } });
  const off = new Set(prefs.off_stores), shown = stores.filter((s) => (s.name || "").toLowerCase().includes(find.trim().toLowerCase()));
  const setStore = (id, on) => change({ ...prefs, off_stores: on ? prefs.off_stores.filter((x) => x !== id) : [...prefs.off_stores, id] });
  const q = prefs.quiet, setQuiet = (part) => change({ ...prefs, quiet: { ...q, ...part } });
  return (
    <div className="nt">
      <p className="nt-lead">{L("Ye settings sirf aapke liye hain, aapke phone aur computer dono par lagti hain. Har tabdeeli khud save hoti hai.", "These settings are only yours and work on your phone and your computer. Every change is saved by itself.")}
        <span className={`nt-saved ${saved}`} role="status">{saved === "ok" ? L("✓ Save ho gaya", "✓ Saved") : saved === "busy" ? L("Save ho raha hai…", "Saving…") : saved === "error" ? <>{L("Save nahi hua.", "Not saved.")} <button className="nt-plain" onClick={save}>{L("Dobara", "Try again")}</button></> : ""}</span>
      </p>
      <ThisDevice userId={userId} L={L} devices={data.devices} onChanged={load} />
      {!IN_APP && <p className="nt-hint">{L("Computer par eNeezam ki apni awaaz tab aati hai jab portal kisi tab mein khula ho, warna computer ki apni awaaz aati hai.", "On a computer our own sound plays while the portal is open in a tab, otherwise you hear the computer's own sound.")}</p>}
      {GROUPS.map(([name, list]) => { const mine = list.filter((k) => kinds.includes(k)); return mine.length > 0 && (
        <section className="nt-card" key={name[1]}>
          <h2>{L(...name)}</h2>
          {mine.map((k) => <Kind key={k} kind={k} value={prefs.kinds[k]} L={L} lang={lang} onChange={(v) => setKind(k, v)} order={prefs.order} onOrder={(order) => change({ ...prefs, order })} />)}
        </section>
      ); })}
      <section className="nt-card">
        <div className="nt-kind">
          <div className="nt-row">
            <span className="nt-ic"><Icon name="clock" size={16} /></span>
            <div className="nt-tx"><strong>{L("Raat ka waqt", "Night time")}</strong><span>{L("Is dauran naya order khamoshi se aata hai, baqi sab subah ek sath", "New orders come silently, everything else together in the morning")}</span></div>
            <Toggle on={q.on} onChange={(on) => setQuiet({ on })} label={L("Raat ka waqt", "Night time")} />
          </div>
          {q.on && <div className="nt-more"><Time label={L("Se", "From")} value={q.from} onChange={(from) => setQuiet({ from })} /><Time label={L("Tak", "To")} value={q.to} onChange={(to) => setQuiet({ to })} /></div>}
        </div>
      </section>
      {stores.length > 1 && (
        <section className="nt-card">
          <h2>{L("Kaunse stores", "Which stores")} <small>{stores.length - stores.filter((s) => off.has(s.id)).length} / {stores.length}</small></h2>
          {stores.length > 8 && <input className="nt-find" value={find} onChange={(e) => setFind(e.target.value)} placeholder={L("Store dhoondein", "Find a store")} />}
          <div className="nt-stores">{shown.map((s) => <label key={s.id} className="nt-store"><span>{s.name || "—"}</span><Toggle on={!off.has(s.id)} onChange={(v) => setStore(s.id, v)} label={s.name} /></label>)}</div>
        </section>
      )}
    </div>
  );
}
