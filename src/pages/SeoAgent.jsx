// Master Dashboard › SEO Agent (eNeezam owner only): keywords, Agnes article drafts, approve / publish to eneezam.com/blog,
// copies to Dev.to / Hashnode (canonical back to eneezam.com) and the site audit. Data: worker seo-agent.js (/seo/admin/*).
import { useCallback, useEffect, useState } from "react";
import Icon from "../components/Icon";
import { supabase } from "../supabase";

const CF = "https://neezam-erp.chmabdulsamee9.workers.dev";
async function seoApi(path, body = {}) {
  try {
    const { data: { session } } = await supabase.auth.getSession();
    const res = await fetch(`${CF}/seo/admin/${path}`, { method: "POST", headers: { Authorization: `Bearer ${session?.access_token}`, "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => null);
    return data || { error: `HTTP ${res.status}` };
  } catch (err) {
    return { error: err.message || "Connection problem" };
  }
}

const card = { background: "var(--ne-surface-2)", border: "1px solid var(--ne-border)", borderRadius: 14, padding: 18 };
const input = { width: "100%", padding: "8px 10px", borderRadius: 8, border: "1px solid var(--ne-border)", background: "var(--ne-surface)", color: "var(--ne-text)", fontSize: 13, boxSizing: "border-box" };
const btn = (primary, danger) => ({ background: primary ? "var(--ne-grad)" : "transparent", color: primary ? "#fff" : danger ? "var(--ne-danger)" : "var(--ne-text)", border: primary ? "none" : `1px solid ${danger ? "var(--ne-danger)" : "var(--ne-border)"}`, borderRadius: 9, padding: "7px 12px", fontSize: 12.5, fontWeight: 700, cursor: "pointer" });
const muted = { color: "var(--ne-muted)", fontSize: 12.5 };
const day = (d) => (d ? new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : "-");

function PostCard({ p, secrets, busy, run }) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState(p.title);
  const [meta, setMeta] = useState(p.meta_description || "");
  const [note, setNote] = useState("");
  const live = `https://eneezam.com/blog/${p.slug}`;
  const syn = p.syndication || {};
  return (
    <div style={{ ...card, display: "grid", gap: 10 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
        <div style={{ minWidth: 0 }}>
          <b style={{ fontSize: 14.5 }}>{p.title}</b>
          <div style={muted}>Keyword: {p.keyword} · {p.lang === "ur" ? "Roman Urdu" : "English"} · {p.words || 0} words · {day(p.created_at)}{p.status === "published" ? ` · Live ${day(p.published_at)}` : ""}</div>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button style={btn(false)} onClick={() => setOpen(!open)}>{open ? "Band karein" : "Parhein / edit"}</button>
          {p.status === "draft" && <button style={btn(true)} disabled={busy} onClick={() => run(() => seoApi("post-save", { id: p.id, title, meta_description: meta, status: "published" }), "Publish ho gaya: eneezam.com/blog par live.")}>Approve + publish</button>}
          {p.status === "draft" && <button style={btn(false, true)} disabled={busy} onClick={() => run(() => seoApi("post-save", { id: p.id, status: "rejected" }), "Reject kar diya.")}>Reject</button>}
          {p.status === "published" && <a style={{ ...btn(false), textDecoration: "none" }} href={live} target="_blank" rel="noreferrer">Live dekhein</a>}
          {p.status === "published" && <button style={btn(false, true)} disabled={busy} onClick={() => run(() => seoApi("post-save", { id: p.id, status: "draft" }), "Post wapas draft (site se hat gayi).")}>Unpublish</button>}
        </div>
      </div>
      {p.status === "published" && (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", fontSize: 12.5 }}>
          <span style={muted}>Doosri sites (canonical link eneezam.com par):</span>
          {syn.devto?.url ? <a href={syn.devto.url} target="_blank" rel="noreferrer">Dev.to ✓</a> : <button style={btn(false)} disabled={busy || !secrets.devto} title={secrets.devto ? "" : "DEVTO_API_KEY worker secret chahiye"} onClick={() => run(() => seoApi("syndicate", { id: p.id, target: "devto" }), "Dev.to par chhap gaya.")}>Dev.to par bhejein</button>}
          {syn.hashnode?.url ? <a href={syn.hashnode.url} target="_blank" rel="noreferrer">Hashnode ✓</a> : <button style={btn(false)} disabled={busy || !secrets.hashnode} title={secrets.hashnode ? "" : "HASHNODE_TOKEN + HASHNODE_PUBLICATION_ID chahiye"} onClick={() => run(() => seoApi("syndicate", { id: p.id, target: "hashnode" }), "Hashnode par chhap gaya.")}>Hashnode par bhejein</button>}
        </div>
      )}
      {open && (
        <div style={{ display: "grid", gap: 10 }}>
          <label style={{ display: "grid", gap: 4, ...muted }}>Title ({title.length}/65)<input style={input} value={title} onChange={(e) => setTitle(e.target.value)} /></label>
          <label style={{ display: "grid", gap: 4, ...muted }}>Meta description ({meta.length}/155)<textarea style={{ ...input, minHeight: 54 }} value={meta} onChange={(e) => setMeta(e.target.value)} /></label>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button style={btn(false)} disabled={busy} onClick={() => run(() => seoApi("post-save", { id: p.id, title, meta_description: meta }), "Save ho gaya.")}>Title / description save</button>
          </div>
          {/* body_html is built by the worker from the model's text with every string escaped (shared/seo-core.js) */}
          <div className="seo-prev" style={{ background: "var(--ne-surface)", border: "1px solid var(--ne-border)", borderRadius: 10, padding: "6px 16px", fontSize: 14, lineHeight: 1.65, maxHeight: 460, overflowY: "auto" }} dangerouslySetInnerHTML={{ __html: p.body_html }} />
          {p.status !== "published" && (
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
              <input style={{ ...input, flex: "1 1 260px", width: "auto" }} placeholder="Note for a new version (e.g. zyada examples, Lahore ka zikr)" value={note} onChange={(e) => setNote(e.target.value)} />
              <button style={btn(false)} disabled={busy} onClick={() => run(() => seoApi("generate", { keyword_id: p.keyword_id || undefined, keyword: p.keyword_id ? undefined : p.keyword, lang: p.lang, note }), "Naya version draft mein aa gaya.")}>Dobara likho</button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function SeoAgent({ onExit }) {
  const [state, setState] = useState(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [tab, setTab] = useState("draft");
  const [kw, setKw] = useState({ keyword: "", lang: "en", priority: 5 });
  const [cfg, setCfg] = useState({ enabled: false, per_week: 3 });

  const apply = useCallback((r) => {
    if (r.error) { setMsg(r.error); return; }
    setState(r);
    setCfg({ enabled: !!r.settings?.enabled, per_week: r.settings?.per_week || 3 });
  }, []);
  const load = useCallback(async () => apply(await seoApi("state")), [apply]);
  useEffect(() => {
    let off = false;
    seoApi("state").then((r) => { if (!off) apply(r); });
    return () => { off = true; };
  }, [apply]);

  const run = async (fn, ok) => {
    setBusy(true); setMsg("");
    const r = await fn();
    setBusy(false);
    setMsg(r?.error ? `Masla: ${r.error}` : (ok || "Ho gaya."));
    await load();
    return r;
  };

  // master pages fill the app shell, which does not scroll itself: this wrapper does (same as PartnersAdmin / NexAdmin)
  const shell = (children) => <div className="ne-app-shell ne-master" style={{ height: "100%", overflow: "auto" }}>{children}</div>;
  if (!state) return shell(<div style={{ padding: 24, display: "grid", gap: 12 }}><div>{msg || "Load ho raha hai..."}</div><button style={btn(false)} onClick={onExit}>← Master Dashboard</button></div>);
  const posts = state.posts.filter((p) => p.status === tab);
  const count = (s) => state.posts.filter((p) => p.status === s).length;
  const audit = state.settings?.last_audit;

  return shell(
    <div style={{ padding: "20px 24px 48px", display: "grid", gap: 16, maxWidth: 1100 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <div>
          <h2 style={{ margin: 0, display: "flex", alignItems: "center", gap: 8 }}><Icon name="sparkle" size={18} /> SEO Agent</h2>
          <div style={muted}>Agnes keywords se articles likhta hai, aap approve karte hain, phir eneezam.com/blog par live. Kuch bhi aap ki approval ke baghair live nahi hota.</div>
        </div>
        <button style={btn(false)} onClick={onExit}>← Master Dashboard</button>
      </div>
      {msg && <div style={{ ...card, padding: "10px 14px", fontSize: 13 }}>{msg}</div>}

      <div style={{ ...card, display: "flex", gap: 14, flexWrap: "wrap", alignItems: "center" }}>
        <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13 }}><input type="checkbox" checked={cfg.enabled} onChange={(e) => setCfg({ ...cfg, enabled: e.target.checked })} /> Roz khud draft likho (cron)</label>
        <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13 }}>Har hafte <input type="number" min={1} max={14} style={{ ...input, width: 70 }} value={cfg.per_week} onChange={(e) => setCfg({ ...cfg, per_week: e.target.value })} /> articles</label>
        <button style={btn(false)} disabled={busy} onClick={() => run(() => seoApi("settings", cfg), "Settings save.")}>Save</button>
        <span style={{ flex: 1 }} />
        <button style={btn(true)} disabled={busy} onClick={() => run(() => seoApi("generate", {}), "Naya draft tayyar (Drafts mein dekhein).")}>{busy ? "Agnes likh raha hai..." : "Abhi ek article likho"}</button>
      </div>

      <div style={{ ...card, display: "grid", gap: 10 }}>
        <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
          <b>Keywords ({state.keywords.length})</b>
          {state.keywords.length === 0 && <button style={btn(false)} disabled={busy} onClick={() => run(() => seoApi("seed-keywords"), "20 shuruati keywords daal diye.")}>Shuruati 20 keywords daalo</button>}
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <input style={{ ...input, flex: "1 1 260px", width: "auto" }} placeholder="Naya keyword, jaise: courier booking software Pakistan" value={kw.keyword} onChange={(e) => setKw({ ...kw, keyword: e.target.value })} />
          <select style={{ ...input, width: 130 }} value={kw.lang} onChange={(e) => setKw({ ...kw, lang: e.target.value })}><option value="en">English</option><option value="ur">Roman Urdu</option></select>
          <select style={{ ...input, width: 110 }} value={kw.priority} onChange={(e) => setKw({ ...kw, priority: Number(e.target.value) })}>{[10, 8, 5, 3, 1].map((n) => <option key={n} value={n}>Priority {n}</option>)}</select>
          <button style={btn(false)} disabled={busy || kw.keyword.trim().length < 3} onClick={async () => { const r = await run(() => seoApi("keyword-save", kw), "Keyword add ho gaya."); if (!r?.error) setKw({ ...kw, keyword: "" }); }}>Add</button>
        </div>
        <div style={{ display: "grid", gap: 4, maxHeight: 260, overflowY: "auto" }}>
          {state.keywords.map((k) => (
            <div key={k.id} style={{ display: "flex", gap: 10, alignItems: "center", fontSize: 13, padding: "4px 0", borderBottom: "1px solid var(--ne-border)" }}>
              <span style={{ flex: 1 }}>{k.keyword}</span>
              <span style={muted}>{k.lang === "ur" ? "Roman Urdu" : "English"} · P{k.priority} · {k.last_used_at ? `likha ${day(k.last_used_at)}` : "abhi nahi likha"}</span>
              <button style={btn(false)} disabled={busy} onClick={() => run(() => seoApi("generate", { keyword_id: k.id }), "Draft tayyar.")}>Likho</button>
              <button style={btn(false, true)} disabled={busy} onClick={() => run(() => seoApi("keyword-delete", { id: k.id }), "Keyword hata diya.")}>×</button>
            </div>
          ))}
        </div>
      </div>

      <div style={{ display: "flex", gap: 8 }}>
        {[["draft", "Drafts"], ["published", "Live"], ["rejected", "Rejected"]].map(([s, t]) => <button key={s} style={btn(tab === s)} onClick={() => setTab(s)}>{t} ({count(s)})</button>)}
      </div>
      {posts.length === 0 ? <p style={muted}>Yahan abhi kuch nahi.</p> : posts.map((p) => <PostCard key={p.id} p={p} secrets={state.secrets} busy={busy} run={run} />)}

      <div style={{ ...card, display: "grid", gap: 8 }}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <b>Site audit {audit ? <span style={muted}>· {day(audit.at)} · {audit.pages} pages · {audit.with_issues} mein masla</span> : null}</b>
          <button style={btn(false)} disabled={busy} onClick={() => run(() => seoApi("audit"), "Audit ho gaya.")}>Audit chalao</button>
        </div>
        {audit?.results?.filter((r) => r.issues.length).map((r) => (
          <div key={r.url} style={{ fontSize: 12.5 }}><a href={r.url} target="_blank" rel="noreferrer">{r.url.replace("https://eneezam.com", "") || "/"}</a> <span style={{ color: "var(--ne-warning)" }}>{r.issues.join(" · ")}</span></div>
        ))}
        {audit && !audit.with_issues && <div style={muted}>Har page theek hai.</div>}
      </div>
    </div>
  );
}
