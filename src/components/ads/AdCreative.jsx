// The content of an ad, like Meta's Ads Manager: identity (Page + Instagram), media (upload, the ad account's library,
// a Page post or an Instagram post), primary text, headline, description, call to action, website (a product of this
// store) or WhatsApp, URL parameters. Used by the new campaign wizard and by the ad editor.
import { useEffect, useMemo, useState } from "react";
import { amApi, amError, uploadImage, uploadVideo, waitForVideo, CTA_LABELS } from "../../lib/metaAm";
import { ui, useStoreProducts } from "./adsShared";

/** media library: { kind: "image", hash, url } | { kind: "video", id, thumbnail_url } | { kind: "post", id, picture } | { kind: "instagram", id, picture } */
export function MediaPicker({ storeId, pageId, instagramId, onPick, onClose }) {
  const [tab, setTab] = useState("upload");
  const [items, setItems] = useState(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState("");
  useEffect(() => {
    if (tab === "upload") return undefined;
    let on = true;
    const body = tab === "page_posts" ? { kind: tab, page_id: pageId } : tab === "instagram" ? { kind: tab, instagram_user_id: instagramId } : { kind: tab };
    if ((tab === "page_posts" && !pageId) || (tab === "instagram" && !instagramId)) { Promise.resolve().then(() => on && (setItems([]), setMsg(tab === "page_posts" ? "Pehle Facebook Page chunein." : "Pehle Instagram account chunein."))); return () => { on = false; }; }
    amApi(storeId, "library", body).then((d) => {
      if (!on) return;
      setItems(d.items || []);
      setMsg(d.error ? `${amError(d)}${d.needs_permission ? " · Is ke liye Meta se Page/Instagram ki ijazat chahiye." : ""}` : "");
    });
    return () => { on = false; };
  }, [tab, storeId, pageId, instagramId]);

  const upload = async (file) => {
    if (!file) return;
    setMsg("");
    if (file.type.startsWith("video/") || /\.(mov|mp4|m4v)$/i.test(file.name)) {
      setBusy("Video upload ho rahi hai 0%");
      const up = await uploadVideo(storeId, file, (p) => setBusy(`Video upload ho rahi hai ${Math.round(p * 100)}%`));
      if (up.error) { setBusy(""); setMsg(amError(up)); return; }
      setBusy("Meta video process kar raha hai...");
      const v = await waitForVideo(storeId, up.video_id, (d) => d.processing != null && setBusy(`Meta video process kar raha hai ${d.processing}%`));
      setBusy("");
      if (v.error) { setMsg(amError(v)); return; }
      onPick({ kind: "video", id: up.video_id, thumbnail_url: v.thumbnail_url, name: file.name });
      return;
    }
    setBusy("Tasveer upload ho rahi hai...");
    const d = await uploadImage(storeId, file);
    setBusy("");
    if (d.error || !d.image_hash) { setMsg(amError(d) || "Upload nahi hui"); return; }
    onPick({ kind: "image", hash: d.image_hash, url: d.url, name: file.name });
  };

  const pickVideo = async (v) => {
    setBusy("Video ki thumbnail le raha hoon...");
    const s = await waitForVideo(storeId, v.id);
    setBusy("");
    if (s.error) { setMsg(amError(s)); return; }
    onPick({ kind: "video", id: v.id, thumbnail_url: s.thumbnail_url, name: v.title });
  };

  const tile = { border: "1px solid var(--ne-border)", borderRadius: 10, overflow: "hidden", cursor: "pointer", background: "var(--ne-bg)", textAlign: "left", padding: 0, color: "var(--ne-text)" };
  return (
    <div role="dialog" aria-modal="true" onClick={onClose} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.55)", zIndex: 1000002, display: "grid", placeItems: "center", padding: 16 }}>
      <div onClick={(e) => e.stopPropagation()} style={{ ...ui.box, width: 760, maxWidth: "96vw", maxHeight: "86vh", overflow: "auto", background: "var(--ne-surface)" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
          <b>Media chunein</b>
          <button type="button" style={ui.btn(false)} onClick={onClose}>Band karein</button>
        </div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {[["upload", "Upload"], ["images", "Account images"], ["videos", "Account videos"], ["page_posts", "Facebook posts"], ["instagram", "Instagram posts"]].map(([k, l]) => (
            <button key={k} type="button" style={ui.pill(tab === k)} onClick={() => { setTab(k); setItems(null); setMsg(""); }}>{l}</button>
          ))}
        </div>
        {busy && <div role="status" style={{ fontSize: 13, fontWeight: 600 }}>{busy}</div>}
        {msg && <div role="alert" style={ui.err}>{msg}</div>}
        {tab === "upload" && (
          <label style={{ ...ui.box, borderStyle: "dashed", textAlign: "center", cursor: "pointer" }}>
            <span style={{ fontWeight: 700 }}>Video ya tasveer chunein</span>
            <span style={ui.hint}>Video: MP4 / MOV, 9:16 ya 1:1 behtar (95 MB tak). Tasveer: JPG / PNG, 1080×1080 ya 1080×1350.</span>
            <input type="file" accept="video/*,image/jpeg,image/png" style={{ display: "none" }} disabled={!!busy} onChange={(e) => upload(e.target.files?.[0])} />
          </label>
        )}
        {tab !== "upload" && !items && <span style={ui.hint}>Load ho raha hai...</span>}
        {tab !== "upload" && items && !items.length && !msg && <span style={ui.hint}>Kuch nahi mila.</span>}
        {tab !== "upload" && items && items.length > 0 && (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(130px,1fr))", gap: 10 }}>
            {items.map((x) => {
              const pic = x.url || x.picture;
              const label = x.name || x.title || x.message || x.caption || "";
              const choose = () => (tab === "images" ? onPick({ kind: "image", hash: x.hash, url: x.full || x.url, name: x.name })
                : tab === "videos" ? pickVideo(x)
                  : tab === "page_posts" ? onPick({ kind: "post", id: x.id, picture: x.picture, name: label })
                    : onPick({ kind: "instagram", id: x.id, picture: x.picture, name: label }));
              return (
                <button key={x.hash || x.id} type="button" style={tile} disabled={!!busy} onClick={choose}>
                  {pic ? <img src={pic} alt="" style={{ width: "100%", aspectRatio: "1", objectFit: "cover", display: "block" }} /> : <div style={{ aspectRatio: "1", display: "grid", placeItems: "center", fontSize: 11, color: "var(--ne-muted)" }}>No preview</div>}
                  <div style={{ padding: "5px 7px", fontSize: 11, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{x.length ? `${Math.round(x.length)}s · ` : ""}{label || "—"}</div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

export function CreativeForm({ storeId, identity, value, onChange, destination }) {
  const [picker, setPicker] = useState(false);
  const products = useStoreProducts(storeId, identity?.base_url);
  const set = (patch) => onChange({ ...value, ...patch });
  const pages = useMemo(() => identity?.pages || [], [identity]);
  const igs = useMemo(() => {
    const all = [...pages.map((p) => p.instagram).filter(Boolean), ...(identity?.instagram_accounts || [])];
    return all.filter((x, i) => all.findIndex((y) => y.id === x.id) === i);
  }, [pages, identity]);
  const m = value.media;
  const preview = m?.url || m?.thumbnail_url || m?.picture;
  const usesPost = m?.kind === "post" || m?.kind === "instagram";
  return (
    <div style={{ display: "grid", gap: 10 }}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))", gap: 10 }}>
        <label style={ui.label}>Facebook Page
          <select style={ui.input} value={value.page_id} onChange={(e) => { const p = pages.find((x) => x.id === e.target.value); set({ page_id: e.target.value, instagram_user_id: p?.instagram?.id || value.instagram_user_id }); }}>
            <option value="">{pages.length ? "Page chunein" : "Koi Page nahi mila"}</option>
            {pages.map((p) => <option key={p.id} value={p.id}>{p.name}{p.from_ads ? " (pehle ads se)" : ""}</option>)}
          </select>
        </label>
        <label style={ui.label}>Instagram account
          <select style={ui.input} value={value.instagram_user_id} onChange={(e) => set({ instagram_user_id: e.target.value })}>
            <option value="">Facebook Page hi (Instagram ke baghair)</option>
            {igs.map((x) => <option key={x.id} value={x.id}>@{x.username || x.id}</option>)}
          </select>
        </label>
      </div>
      {!pages.some((p) => p.id === value.page_id) && (
        <label style={ui.label}>Ya Page ID khud likhein<input dir="ltr" style={ui.input} inputMode="numeric" value={value.page_id} onChange={(e) => set({ page_id: e.target.value.replace(/\D/g, "") })} placeholder="Facebook Page ID (Page › About › Page transparency)" /></label>
      )}
      {!pages.length && <p style={{ ...ui.hint, color: "var(--ne-warning)" }}>Ad ke liye Facebook Page zaroori hai. Meta Business Settings mein Page ko is business portfolio mein add karein{identity?.business_id ? ` (${identity.business_id})` : ""}, phir yahan refresh karein.</p>}

      <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
        <div style={{ width: 96, height: 96, borderRadius: 10, border: "1px dashed var(--ne-border)", overflow: "hidden", display: "grid", placeItems: "center", background: "var(--ne-bg)" }}>
          {preview ? <img src={preview} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : <span style={ui.hint}>Media</span>}
        </div>
        <div style={{ display: "grid", gap: 6 }}>
          <span style={{ fontSize: 12.5, fontWeight: 600 }}>{m ? `${{ image: "Tasveer", video: "Video", post: "Facebook post", instagram: "Instagram post" }[m.kind]}${m.name ? `: ${String(m.name).slice(0, 40)}` : ""}` : "Koi media nahi chuna"}</span>
          <div style={{ display: "flex", gap: 6 }}>
            <button type="button" style={ui.btn(true)} onClick={() => setPicker(true)}>{m ? "Media badlein" : "Media chunein / upload"}</button>
            {m && <button type="button" style={ui.btn(false)} onClick={() => set({ media: null })}>Hatayein</button>}
          </div>
        </div>
      </div>

      {!usesPost && (
        <>
          <label style={ui.label}>Primary text<textarea style={{ ...ui.input, minHeight: 80, fontFamily: "inherit" }} maxLength={2000} value={value.message} onChange={(e) => set({ message: e.target.value })} placeholder="Ad ka asal paigham (pehli 125 harf sab se zyada dikhte hain)" /></label>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))", gap: 10 }}>
            <label style={ui.label}>Headline<input style={ui.input} maxLength={255} value={value.headline} onChange={(e) => set({ headline: e.target.value })} placeholder="Mukhtasar headline (40 harf tak behtar)" /></label>
            <label style={ui.label}>Description<input style={ui.input} maxLength={255} value={value.description} onChange={(e) => set({ description: e.target.value })} placeholder="Optional" /></label>
          </div>
        </>
      )}
      {m?.kind === "post" && <p style={ui.hint}>Facebook post wese hi chalegi (us ka text, link aur button post wala).</p>}

      {destination !== "WHATSAPP" && m?.kind !== "post" && (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))", gap: 10 }}>
            <label style={ui.label}>Call to action
              <select style={ui.input} value={value.cta} onChange={(e) => set({ cta: e.target.value })}>
                {["SHOP_NOW", "ORDER_NOW", "BUY_NOW", "LEARN_MORE", "GET_OFFER", "SIGN_UP", "CONTACT_US"].map((k) => <option key={k} value={k}>{CTA_LABELS[k]}</option>)}
              </select>
            </label>
            <label style={ui.label}>Store ka product
              <select style={ui.input} value={products.find((p) => p.url === value.link)?.url || ""} onChange={(e) => e.target.value && set({ link: e.target.value })}>
                <option value="">{products.length ? "Product chunein" : "Products load ho rahe hain..."}</option>
                {identity?.base_url && <option value={identity.base_url}>Store ka home page</option>}
                {products.map((p) => <option key={p.handle} value={p.url}>{p.title}</option>)}
              </select>
            </label>
          </div>
          <label style={ui.label}>Website URL<input dir="ltr" style={ui.input} value={value.link} onChange={(e) => set({ link: e.target.value.trim() })} placeholder="https://..." /></label>
        </>
      )}
      {destination === "WHATSAPP" && <p style={ui.hint}>Button: "Send WhatsApp message". Click par customer Page se jude WhatsApp number par chat kholega.</p>}
      {m?.kind !== "post" && (
        <label style={ui.label}>URL parameters<input dir="ltr" style={ui.input} value={value.url_tags} onChange={(e) => set({ url_tags: e.target.value })} /><span style={ui.hint}>Orders mein Meta ka campaign / ad naam aata hai (utm). Badalne ki zaroorat nahi.</span></label>
      )}
      {picker && <MediaPicker storeId={storeId} pageId={value.page_id} instagramId={value.instagram_user_id} onClose={() => setPicker(false)} onPick={(media) => { set({ media }); setPicker(false); }} />}
    </div>
  );
}
