// Media library like Meta's: upload, the ad account's images and videos, the Page's Facebook posts and Instagram posts.
// Everything lives in Meta (the ad account library); eNeezam stores no file. Returns one pick:
// { kind: "image", hash, url } | { kind: "video", id, thumbnail_url } | { kind: "post", id, picture } | { kind: "instagram", id, picture }
import { useEffect, useRef, useState } from "react";
import { amApi, amError, uploadImage, uploadVideo, waitForVideo } from "../../lib/metaAm";
import { S } from "./amStyles";
import "./neeziMedia.css";

const TABS = [["upload", "Upload", "Computer se video ya tasveer"], ["images", "Images", "Ad account ki tasveerein"], ["videos", "Videos", "Ad account ki videos"], ["page_posts", "Facebook posts", "Page ki posts"], ["instagram", "Instagram posts", "Instagram account ki posts"]];

/** what makes a picked file the same file */
// eslint-disable-next-line react-refresh/only-export-components
export const mediaKey = (m) => `${m.kind}:${m.hash || m.id}`;
const mb = (n) => `${(n / 1048576).toFixed(1)} MB`;

/** every upload with its own progress */
export function UploadList({ jobs, uploads }) {
  return (
    <div className="nz-list" role="status">
      {jobs.map((j) => {
        const p = j.p != null ? Math.round(j.p * 100) : null;
        const text = j.state === "wait" ? "Line mein hai" : j.state === "up" ? (p == null || p >= 100 ? "Meta ko ja rahi hai..." : `${p}% upload`) : j.state === "process" ? `Meta process kar raha hai${p != null ? ` · ${p}%` : "..."}` : j.state === "done" ? "Ho gayi ✓" : j.error;
        return (
          <div key={j.id} className="nz-item" style={{ gridTemplateColumns: "minmax(0,1fr) auto" }}>
            <div><div className="nz-name" title={j.name}>{j.name}</div><div className={`nz-meta ${j.state === "error" ? "bad" : ""}`}>{mb(j.size)} · {text}</div>
              {(j.state === "up" || j.state === "process") && <div className="nz-bar"><i className={p == null ? "wait" : ""} style={{ width: `${Math.max(3, p ?? 0)}%` }} /></div>}</div>
            {j.state === "error" && <div style={{ display: "flex", gap: 4, alignItems: "center" }}><button type="button" style={{ ...S.btn(false), padding: "5px 12px", fontSize: 12 }} onClick={() => uploads.retry(j.id)}>Dobara</button><button type="button" className="nz-x" aria-label={`${j.name} hatayein`} onClick={() => uploads.remove(j.id)}>×</button></div>}
          </div>
        );
      })}
    </div>
  );
}

/**
 * One pick: onPick(media) closes it. Many (the Neezi wizard): picked = the chosen ones, onToggle(media) adds or removes one,
 * uploads = useMediaUploads, max = how many can be chosen.
 */
export default function MediaLibrary({ storeId, pageId, instagramId, onPick, onClose, onConnectPages, multi = false, picked = [], onToggle, uploads, max = Infinity }) {
  const [waiting, setWaiting] = useState({}); // videos Meta is still getting ready
  const [tab, setTab] = useState("upload");
  const [items, setItems] = useState(null);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(null); // { text, progress }
  const [q, setQ] = useState("");
  const [drag, setDrag] = useState(false);
  const fileRef = useRef(null);

  useEffect(() => {
    if (tab === "upload") return undefined;
    let on = true;
    const need = tab === "page_posts" ? (!pageId && "Pehle ad ka Facebook Page chunein.") : tab === "instagram" ? (!instagramId && "Pehle ad ka Instagram account chunein.") : null;
    if (need) { Promise.resolve().then(() => on && (setItems([]), setMsg({ text: need }))); return () => { on = false; }; }
    Promise.resolve().then(() => on && (setItems(null), setMsg(null)));
    amApi(storeId, "library", { kind: tab, page_id: pageId, instagram_user_id: instagramId }).then((d) => {
      if (!on) return;
      setItems(d.items || []);
      if (d.error) setMsg({ text: amError(d), permission: !!d.needs_permission });
    });
    return () => { on = false; };
  }, [tab, storeId, pageId, instagramId]);

  const upload = async (file) => {
    if (!file) return;
    setMsg(null);
    if (file.type.startsWith("video/") || /\.(mov|mp4|m4v)$/i.test(file.name)) {
      setBusy({ text: `${file.name} upload ho rahi hai`, progress: 0 });
      const up = await uploadVideo(storeId, file, (p) => setBusy({ text: `${file.name} upload ho rahi hai`, progress: p }));
      if (up.error) { setBusy(null); setMsg({ text: amError(up) }); return; }
      setBusy({ text: "Meta video process kar raha hai", progress: null });
      const v = await waitForVideo(storeId, up.video_id, (d) => d.processing != null && setBusy({ text: "Meta video process kar raha hai", progress: d.processing / 100 }));
      setBusy(null);
      if (v.error) { setMsg({ text: amError(v) }); return; }
      onPick({ kind: "video", id: up.video_id, thumbnail_url: v.thumbnail_url, name: file.name, length: v.length });
      return;
    }
    setBusy({ text: `${file.name} upload ho rahi hai`, progress: null });
    const d = await uploadImage(storeId, file);
    setBusy(null);
    if (d.error || !d.image_hash) { setMsg({ text: amError(d) || "Upload nahi hui" }); return; }
    onPick({ kind: "image", hash: d.image_hash, url: d.url, name: file.name });
  };

  const order = new Map(picked.map((m, i) => [mediaKey(m), i + 1]));
  const files = (list) => (multi ? uploads.add(list) : upload(list?.[0]));
  const toggle = async (m) => {
    const key = mediaKey(m);
    if (waiting[key]) return;
    setMsg(null);
    if (order.has(key)) { onToggle(m); return; }
    if (picked.length + Object.keys(waiting).length >= max) { setMsg({ text: `Is budget par ${max} creatives lagte hain. Aur lagane ke liye budget barhayein, ya kisi ko hatayein.` }); return; }
    if (m.kind === "video") {
      setWaiting((w) => ({ ...w, [key]: true }));
      const s = await waitForVideo(storeId, m.id);
      setWaiting((w) => { const n = { ...w }; delete n[key]; return n; });
      if (s.error) { setMsg({ text: amError(s) }); return; }
      onToggle({ ...m, thumbnail_url: s.thumbnail_url || m.thumbnail_url }, true);
      return;
    }
    onToggle(m, true);
  };

  const pickVideo = async (v) => {
    setBusy({ text: "Video tayyar kar raha hoon", progress: null });
    const s = await waitForVideo(storeId, v.id);
    setBusy(null);
    if (s.error) { setMsg({ text: amError(s) }); return; }
    onPick({ kind: "video", id: v.id, thumbnail_url: s.thumbnail_url || v.picture, name: v.title, length: v.length, width: v.width, height: v.height });
  };

  const list = (items || []).filter((x) => !q || `${x.name || ""} ${x.title || ""} ${x.message || ""} ${x.caption || ""}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="nz" role="dialog" aria-modal="true" aria-label="Media" onClick={onClose} style={{ position: "fixed", inset: 0, background: "rgba(15,18,30,.55)", zIndex: 1000010, display: "grid", placeItems: "center", padding: 16 }}>
      <div onClick={(e) => e.stopPropagation()} style={{ width: 980, maxWidth: "96vw", height: "82vh", background: "var(--ne-surface)", borderRadius: 14, boxShadow: "0 24px 70px rgba(0,0,0,.35)", display: "grid", gridTemplateRows: multi ? "auto minmax(0,1fr) auto" : "auto minmax(0,1fr)", overflow: "hidden" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "14px 18px", borderBottom: "1px solid var(--ne-border)" }}>
          <div><b style={{ fontSize: 16 }}>Media chunein</b><div style={S.muted}>Files Meta ke ad account library mein jati hain, eNeezam mein save nahi hoti.</div></div>
          <button type="button" style={S.btn(false)} onClick={onClose}>Band karein</button>
        </div>
        <div className="nz-lib" style={{ display: "grid", minHeight: 0 }}>
          <nav style={{ borderRight: "1px solid var(--ne-border)", padding: 10, display: "grid", alignContent: "start", gap: 4, background: "var(--ne-bg)" }}>
            {TABS.filter(([k]) => !multi || !["page_posts", "instagram"].includes(k)).map(([k, l, sub]) => (
              <button key={k} type="button" onClick={() => { setTab(k); setQ(""); }} style={{ textAlign: "left", padding: "9px 12px", borderRadius: 8, border: "none", cursor: "pointer", background: tab === k ? "var(--ne-accent-soft, rgba(99,102,241,.14))" : "transparent", color: tab === k ? "var(--ne-accent)" : "var(--ne-text)", display: "grid", gap: 1 }}>
                <b style={{ fontSize: 13 }}>{l}</b><span style={{ ...S.muted, fontSize: 11 }}>{sub}</span>
              </button>
            ))}
          </nav>
          <div style={{ padding: 16, overflowY: "auto", display: "grid", alignContent: "start", gap: 12 }}>
            {busy && (
              <div role="status" style={{ ...S.subBox, background: "var(--ne-bg)" }}>
                <b style={{ fontSize: 13 }}>{busy.text}{busy.progress != null ? ` · ${Math.round(busy.progress * 100)}%` : "..."}</b>
                <div style={{ height: 6, borderRadius: 99, background: "var(--ne-border)", overflow: "hidden" }}><div style={{ height: "100%", width: `${busy.progress != null ? Math.max(4, busy.progress * 100) : 40}%`, background: "var(--ne-grad)", transition: "width .3s" }} /></div>
              </div>
            )}
            {msg && (
              <div role="alert" style={{ ...S.subBox, borderColor: "var(--ne-warning)", background: "rgba(245,158,11,.08)" }}>
                <span style={{ fontSize: 13 }}>{msg.text}</span>
                {msg.permission && onConnectPages && <div><button type="button" style={S.btn(true)} onClick={onConnectPages}>Page aur Instagram connect karein</button></div>}
              </div>
            )}
            {tab === "upload" && (
              <div onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={(e) => { e.preventDefault(); setDrag(false); files(e.dataTransfer.files); }}
                onClick={() => !busy && fileRef.current?.click()}
                style={{ border: `2px dashed ${drag ? "var(--ne-accent)" : "var(--ne-border)"}`, borderRadius: 14, padding: multi && uploads.jobs.length ? "18px 20px" : "56px 20px", textAlign: "center", cursor: busy ? "default" : "pointer", background: drag ? "var(--ne-accent-soft, rgba(99,102,241,.08))" : "var(--ne-bg)", display: "grid", gap: 8, justifyItems: "center" }}>
                <div style={{ width: 54, height: 54, borderRadius: 14, display: "grid", placeItems: "center", background: "var(--ne-grad)", color: "#fff", fontSize: 26 }}>↑</div>
                <b style={{ fontSize: 15 }}>{multi ? "Videos ya tasveerein yahan chhorein, ya click karke chunein (ek sath kai)" : "Video ya tasveer yahan chhorein, ya click karke chunein"}</b>
                <span style={S.muted}>Video: MP4 / MOV, 9:16 (Reels, Stories) ya 1:1 / 4:5 (Feed), 95 MB tak · Tasveer: JPG / PNG, 1080×1080 ya 1080×1350</span>
                <input ref={fileRef} type="file" accept="video/*,image/jpeg,image/png" multiple={multi} style={{ display: "none" }} disabled={!!busy} onChange={(e) => { files(e.target.files); if (multi) e.target.value = ""; }} />
              </div>
            )}
            {tab === "upload" && multi && uploads.jobs.length > 0 && <UploadList jobs={uploads.jobs} uploads={uploads} />}
            {tab !== "upload" && (
              <>
                <input style={S.input} placeholder="Dhoondein" value={q} onChange={(e) => setQ(e.target.value)} />
                {!items && <span style={S.muted}>Load ho raha hai...</span>}
                {items && !list.length && !msg && <span style={S.muted}>Kuch nahi mila.</span>}
                {/* like Meta's library: each file in its own shape (9:16, 4:5, 1:1...) with its full name */}
                <div className="nz-libbody" style={{ columns: "4 170px", columnGap: 12 }}>
                  {list.map((x) => {
                    const pic = x.full || x.url || x.picture;
                    const label = x.name || x.title || x.message || x.caption || "";
                    const ratio = x.width && x.height ? `${x.width} / ${x.height}` : undefined;
                    const as = multi ? (tab === "images" ? { kind: "image", hash: x.hash, url: x.full || x.url, name: x.name, width: x.width, height: x.height } : { kind: "video", id: String(x.id), thumbnail_url: x.picture, name: x.title, length: x.length, width: x.width, height: x.height }) : null;
                    const no = as && order.get(mediaKey(as)), wait = as && waiting[mediaKey(as)];
                    const choose = () => { if (busy) return; if (multi) toggle(as); else if (tab === "images") onPick({ kind: "image", hash: x.hash, url: x.full || x.url, name: x.name, width: x.width, height: x.height });
                      else if (tab === "videos") pickVideo(x);
                      else if (tab === "page_posts") onPick({ kind: "post", id: x.id, picture: x.picture, name: label });
                      else onPick({ kind: "instagram", id: x.id, picture: x.picture, name: label }); };
                    return (
                      <div key={x.hash || x.id} className={`nz-card ${no || wait ? "on" : ""}`} role="button" aria-pressed={multi ? !!no : undefined} tabIndex={0} title={label} onClick={choose} onKeyDown={(e) => e.key === "Enter" && choose()}
                        style={{ breakInside: "avoid", marginBottom: 12, border: "1px solid var(--ne-border)", borderRadius: 12, overflow: "hidden", background: "var(--ne-surface)", cursor: busy ? "default" : "pointer", color: "var(--ne-text)" }}>
                        <div style={{ position: "relative", background: "#111", aspectRatio: ratio }}>
                          {pic ? <img src={pic} alt="" loading="lazy" style={{ width: "100%", height: ratio ? "100%" : "auto", objectFit: "contain", display: "block", borderRadius: 0 }} /> : <div style={{ aspectRatio: "1", display: "grid", placeItems: "center", ...S.muted }}>No preview</div>}
                          {multi && <span className="nz-check" aria-hidden="true">{wait ? "…" : no ? `✓ ${no}` : ""}</span>}
                          {(tab === "videos" || x.type === "VIDEO" || x.type === "REELS") && <span style={{ position: "absolute", left: 6, bottom: 6, background: "rgba(0,0,0,.65)", color: "#fff", fontSize: 11, padding: "2px 7px", borderRadius: 6 }}>▶ {x.length ? `${Math.round(x.length)}s` : "video"}</span>}
                          {x.width && x.height && <span style={{ position: "absolute", right: 6, bottom: 6, background: "rgba(0,0,0,.65)", color: "#fff", fontSize: 10.5, padding: "2px 6px", borderRadius: 6 }}>{x.width}×{x.height}</span>}
                        </div>
                        <div style={{ padding: "6px 8px", fontSize: 11.5, lineHeight: 1.35, wordBreak: "break-word", display: "-webkit-box", WebkitLineClamp: 3, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{label || "—"}</div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        </div>
        {multi && (
          <div className="nz-foot">
            <span style={{ fontSize: 13 }}><b>{picked.length}</b> chuni{Number.isFinite(max) ? ` (${max} tak)` : ""}{uploads.active > 0 && ` · ${uploads.active} upload jari, band karne se nahi rukegi`}</span>
            <button type="button" style={S.btn(true)} onClick={onClose}>Ho gaya</button>
          </div>
        )}
      </div>
    </div>
  );
}
