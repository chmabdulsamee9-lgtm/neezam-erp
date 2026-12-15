import { useContext, useEffect, useMemo, useRef, useState } from "react";
import Icon from "../Icon";
import { supabase } from "../../supabase";
import { Field } from "../themeEditor/controls";
import { inputStyle } from "../themeEditor/controlStyles";
import { ThemeStoreContext } from "./themeStore";

// Store data the theme shows but does not keep itself: menus (store_menus) and collections (store_growth_collections).
// Made and changed here, inside the theme editor, through the worker's /growth/<kind> routes; the preview reloads after.

const CF_URL = "https://neezam-erp.chmabdulsamee9.workers.dev";

async function growthCall(kind, method, payload) {
  const { data: { session } } = await supabase.auth.getSession();
  const res = await fetch(`${CF_URL}/growth/${kind}`, { method, headers: { "Content-Type": "application/json", Authorization: `Bearer ${session?.access_token}` }, body: JSON.stringify(payload) }).catch(() => null);
  return res ? res.json().catch(() => ({ error: "failed" })) : { error: "network" };
}
const growthSave = (kind, storeId, item) => growthCall(kind, "POST", { store_id: storeId, item });

const small = { padding: "5px 10px", borderRadius: 8, border: "1px solid var(--ne-border)", background: "transparent", color: "var(--ne-text)", cursor: "pointer", fontSize: 12 };
const primary = { ...small, background: "var(--ne-accent)", borderColor: "var(--ne-accent)", color: "#fff", fontWeight: 700 };

function Dialog({ title, onClose, children, footer }) {
  return (
    <div role="dialog" aria-modal="true" aria-label={title} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
      style={{ position: "fixed", inset: 0, zIndex: 1000010, background: "rgba(15,15,25,.45)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
      <div style={{ width: "min(640px, 100%)", maxHeight: "88vh", display: "grid", gridTemplateRows: "auto 1fr auto", background: "var(--ne-surface)", color: "var(--ne-text)", borderRadius: 16, border: "1px solid var(--ne-border)", boxShadow: "0 20px 60px rgba(0,0,0,.25)" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "12px 16px", borderBottom: "1px solid var(--ne-border)" }}>
          <b style={{ flex: 1, fontSize: 14 }}>{title}</b>
          <button type="button" onClick={onClose} aria-label="Close" style={{ ...small, border: "none" }}><Icon name="close" size={16} /></button>
        </div>
        <div style={{ overflow: "auto", padding: 16 }}>{children}</div>
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, padding: "12px 16px", borderTop: "1px solid var(--ne-border)" }}>{footer}</div>
      </div>
    </div>
  );
}

/** store pages a menu item or a button can open: home, shop, cart, reviews, every collection, category and product */
function useLinkPicks(t) {
  const ctx = useContext(ThemeStoreContext) || {};
  const { collections = [], products = [], pages = [] } = ctx;
  return useMemo(() => {
    const cats = [...new Set(products.map((p) => p.category).filter(Boolean))];
    return [
      { value: "/", label: t("themeEditor.v2.linkHome") },
      { value: "/collection", label: t("themeEditor.v2.linkShopAll") },
      { value: "/cart", label: t("themeEditor.v2.linkCart") },
      { value: "/reviews", label: t("themeEditor.v2.linkReviews") },
      ...pages.map((p) => ({ value: `/pages/${p.handle}`, label: `${t("themeEditor.v2.pageWord")}: ${p.title}` })),
      ...collections.map((c) => ({ value: `/collection?c=${encodeURIComponent(c.handle)}`, label: `${t("themeEditor.v2.collection")}: ${c.title}` })),
      ...cats.map((c) => ({ value: `/collection?category=${encodeURIComponent(c)}`, label: `${t("themeEditor.v2.category")}: ${c}` })),
      ...products.slice(0, 80).map((p) => ({ value: `/products/${encodeURIComponent(p.handle)}`, label: `${t("themeEditor.v2.product")}: ${p.title}` })),
    ];
  }, [collections, products, pages, t]);
}

function LinkInput({ value, onChange, picks, t, label }) {
  return (
    <div style={{ display: "grid", gap: 4, minWidth: 0 }}>
      <input type="text" value={value || ""} placeholder="/collection" aria-label={label} onChange={(e) => onChange(e.target.value)} style={inputStyle} />
      <select value="" aria-label={`${label}: ${t("themeEditor.v2.pickPage")}`} onChange={(e) => e.target.value && onChange(e.target.value)} style={{ ...inputStyle, padding: "5px 8px", fontSize: 12 }}>
        <option value="">{t("themeEditor.v2.pickPage")}</option>
        {picks.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
      </select>
    </div>
  );
}

/** menu: header / footer links come from a store menu; pick one, change it or make a new one here */
export function MenuControl({ label, value, onChange, t }) {
  const ctx = useContext(ThemeStoreContext) || {};
  const menus = ctx.menus || [];
  const [edit, setEdit] = useState(null);
  const current = menus.find((m) => m.handle === value);
  const openNew = () => setEdit({ title: menus.some((m) => m.handle === "main-menu") ? "" : "Main menu", handle: "", items: [{ label: "Home", link: "/" }, { label: "Shop all", link: "/collection" }] });
  return (
    <Field label={label}>
      <select value={value || ""} aria-label={label} onChange={(e) => onChange(e.target.value)} style={inputStyle}>
        <option value="">{t("themeEditor.v2.menuNone")}</option>
        {value && !current && <option value={value}>{value} ({t("themeEditor.v2.menuMissing")})</option>}
        {menus.map((m) => <option key={m.handle} value={m.handle}>{m.title} · {(m.items || []).length} {t("themeEditor.v2.menuLinks")}</option>)}
      </select>
      <div style={{ display: "flex", gap: 6, marginTop: 6, flexWrap: "wrap" }}>
        {current && <button type="button" style={small} onClick={() => setEdit(JSON.parse(JSON.stringify(current)))}><Icon name="edit" size={12} /> {t("themeEditor.v2.menuEdit")}</button>}
        <button type="button" style={small} onClick={openNew}><Icon name="plus" size={12} /> {t("themeEditor.v2.menuNew")}</button>
      </div>
      <p style={{ margin: "6px 0 0", fontSize: 11.5, color: "var(--ne-muted)", lineHeight: 1.4 }}>{value ? t("themeEditor.v2.menuUsesStore") : t("themeEditor.v2.menuUsesBlocks")}</p>
      {edit && <MenuDialog menu={edit} t={t} onClose={() => setEdit(null)} onSaved={(m) => { setEdit(null); onChange(m.handle); }} />}
    </Field>
  );
}

function MenuDialog({ menu, t, onClose, onSaved }) {
  const ctx = useContext(ThemeStoreContext) || {};
  const picks = useLinkPicks(t);
  const [m, setM] = useState(menu);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const items = m.items || [];
  const setItems = (next) => setM({ ...m, items: next });
  const setItem = (i, patch, parent = null) => {
    const next = items.map((x) => ({ ...x, children: [...(x.children || [])] }));
    if (parent === null) next[i] = { ...next[i], ...patch }; else next[parent].children[i] = { ...next[parent].children[i], ...patch };
    setItems(next);
  };
  const move = (i, d) => { const j = i + d; if (j < 0 || j >= items.length) return; const next = [...items]; [next[i], next[j]] = [next[j], next[i]]; setItems(next); };
  const save = async () => {
    if (!m.title.trim()) { setErr(t("themeEditor.v2.menuNeedsTitle")); return; }
    setBusy(true); setErr("");
    const clean = items.filter((x) => x.label?.trim()).map((x) => ({ label: x.label.trim(), link: x.link || "/", ...(x.children?.filter((c) => c.label?.trim()).length ? { children: x.children.filter((c) => c.label?.trim()).map((c) => ({ label: c.label.trim(), link: c.link || "/" })) } : {}) }));
    const d = await growthSave("menus", ctx.storeId, { id: m.id, title: m.title.trim(), handle: m.handle || m.title, items: clean });
    setBusy(false);
    if (d.error || !d.item) { setErr(d.error || t("themeEditor.v2.saveFailedShort")); return; }
    await ctx.reloadStore?.();
    ctx.refreshPreview?.();
    onSaved(d.item);
  };
  return (
    <Dialog title={m.id ? t("themeEditor.v2.menuEdit") : t("themeEditor.v2.menuNew")} onClose={onClose}
      footer={<><span style={{ flex: 1, color: "var(--ne-danger)", fontSize: 12, alignSelf: "center" }}>{err}</span><button type="button" style={small} onClick={onClose}>{t("themeEditor.cancel")}</button><button type="button" style={primary} disabled={busy} onClick={save}>{busy ? t("themeEditor.saving") : t("themeEditor.v2.menuSave")}</button></>}>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 12 }}>
        <Field label={t("themeEditor.v2.menuTitle")}><input value={m.title} onChange={(e) => setM({ ...m, title: e.target.value })} style={inputStyle} /></Field>
        <Field label={t("themeEditor.v2.menuHandle")}><input value={m.handle || ""} placeholder="main-menu / footer" disabled={!!m.id} onChange={(e) => setM({ ...m, handle: e.target.value })} style={inputStyle} /></Field>
      </div>
      <div style={{ display: "grid", gap: 10 }}>
        {items.map((it, i) => (
          <div key={i} style={{ border: "1px solid var(--ne-border)", borderRadius: 12, padding: 10, display: "grid", gap: 8 }}>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1.4fr auto", gap: 8, alignItems: "start" }}>
              <input value={it.label || ""} placeholder={t("themeEditor.v2.menuLabel")} aria-label={t("themeEditor.v2.menuLabel")} onChange={(e) => setItem(i, { label: e.target.value })} style={inputStyle} />
              <LinkInput value={it.link} onChange={(v) => setItem(i, { link: v })} picks={picks} t={t} label={t("themeEditor.v2.menuLink")} />
              <span style={{ display: "flex", gap: 4 }}>
                <button type="button" style={small} aria-label={t("themeEditor.moveUp")} onClick={() => move(i, -1)}>↑</button>
                <button type="button" style={small} aria-label={t("themeEditor.moveDown")} onClick={() => move(i, 1)}>↓</button>
                <button type="button" style={small} aria-label={t("themeEditor.delete")} onClick={() => setItems(items.filter((_, j) => j !== i))}><Icon name="trash" size={12} /></button>
              </span>
            </div>
            {(it.children || []).map((ch, k) => (
              <div key={k} style={{ display: "grid", gridTemplateColumns: "1fr 1.4fr auto", gap: 8, paddingLeft: 22, alignItems: "start" }}>
                <input value={ch.label || ""} placeholder={t("themeEditor.v2.menuSub")} aria-label={t("themeEditor.v2.menuSub")} onChange={(e) => setItem(k, { label: e.target.value }, i)} style={inputStyle} />
                <LinkInput value={ch.link} onChange={(v) => setItem(k, { link: v }, i)} picks={picks} t={t} label={t("themeEditor.v2.menuLink")} />
                <button type="button" style={small} aria-label={t("themeEditor.delete")} onClick={() => setItem(i, { children: it.children.filter((_, j) => j !== k) })}><Icon name="trash" size={12} /></button>
              </div>
            ))}
            <div style={{ paddingLeft: 22 }}><button type="button" style={small} onClick={() => setItem(i, { children: [...(it.children || []), { label: "", link: "/collection" }] })}>+ {t("themeEditor.v2.menuSub")}</button></div>
          </div>
        ))}
        <button type="button" style={{ ...small, justifySelf: "start" }} onClick={() => setItems([...items, { label: "", link: "/collection" }])}><Icon name="plus" size={12} /> {t("themeEditor.v2.menuAdd")}</button>
      </div>
    </Dialog>
  );
}

/** a new collection made inside the editor: a name and the products in it (manual collection) */
export function CollectionDialog({ t, onClose, onSaved }) {
  const ctx = useContext(ThemeStoreContext) || {};
  const products = ctx.products || [];
  const [title, setTitle] = useState("");
  const [picked, setPicked] = useState([]);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const needle = q.trim().toLowerCase();
  const shown = products.filter((p) => !needle || `${p.title} ${p.category || ""}`.toLowerCase().includes(needle)).slice(0, 120);
  const toggle = (h) => setPicked((x) => (x.includes(h) ? x.filter((y) => y !== h) : [...x, h]));
  const save = async () => {
    if (!title.trim()) { setErr(t("themeEditor.v2.colNeedsTitle")); return; }
    if (!picked.length) { setErr(t("themeEditor.v2.colNeedsProducts")); return; }
    setBusy(true); setErr("");
    const first = products.find((p) => p.handle === picked[0]);
    const d = await growthSave("collections", ctx.storeId, { title: title.trim(), kind: "manual", product_handles: picked, published: true, image_url: first?.images?.[0] || first?.image || undefined });
    setBusy(false);
    if (d.error || !d.item) { setErr(d.error || t("themeEditor.v2.saveFailedShort")); return; }
    await ctx.reloadStore?.();
    ctx.refreshPreview?.();
    onSaved(d.item);
  };
  return (
    <Dialog title={t("themeEditor.v2.colNew")} onClose={onClose}
      footer={<><span style={{ flex: 1, color: "var(--ne-danger)", fontSize: 12, alignSelf: "center" }}>{err}</span><button type="button" style={small} onClick={onClose}>{t("themeEditor.cancel")}</button><button type="button" style={primary} disabled={busy} onClick={save}>{busy ? t("themeEditor.saving") : `${t("themeEditor.v2.colSave")} (${picked.length})`}</button></>}>
      <Field label={t("themeEditor.v2.colTitle")}><input value={title} placeholder="Hair care" onChange={(e) => setTitle(e.target.value)} style={inputStyle} /></Field>
      <Field label={t("themeEditor.v2.colProducts")}>
        <input type="search" value={q} placeholder={t("themeEditor.v2.search")} onChange={(e) => setQ(e.target.value)} style={inputStyle} />
        <div style={{ display: "grid", gap: 4, marginTop: 8, maxHeight: 320, overflow: "auto" }}>
          {shown.map((p) => (
            <label key={p.handle} style={{ display: "flex", alignItems: "center", gap: 10, padding: "6px 8px", borderRadius: 10, border: `1px solid ${picked.includes(p.handle) ? "var(--ne-accent)" : "var(--ne-border)"}`, cursor: "pointer", fontSize: 12.5 }}>
              <input type="checkbox" checked={picked.includes(p.handle)} onChange={() => toggle(p.handle)} />
              {(p.images?.[0] || p.image) ? <img src={p.images?.[0] || p.image} alt="" style={{ width: 32, height: 32, objectFit: "cover", borderRadius: 6 }} /> : <span style={{ width: 32, height: 32 }} />}
              <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.title}</span>
            </label>
          ))}
        </div>
      </Field>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ store pages (About, policies, contact ...) */

const PAGE_STARTERS = {
  about: { title: "About us", html: "<p>Tell your customers who you are, what you sell and why they can trust you.</p><h2>Our promise</h2><ul><li>Original products</li><li>Cash on delivery all over Pakistan</li><li>Easy exchange</li></ul>" },
  contact: { title: "Contact us", html: "<p>We are happy to help with your order.</p><ul><li>WhatsApp / phone: 03xx xxxxxxx</li><li>Email: hello@yourstore.com</li><li>Hours: Monday to Saturday, 10 am to 7 pm</li></ul>" },
  blank: { title: "", html: "<p></p>" },
};

/** the Pages tab: the store's pages (Neezi's policy pages too) listed, written and removed inside the theme editor */
export function PagesPanel({ t, onPreview }) {
  const ctx = useContext(ThemeStoreContext) || {};
  const pages = ctx.pages || [];
  const [edit, setEdit] = useState(null); // { old_handle, handle, title, html }
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const open = (p) => { setMsg(null); setEdit(p ? { old_handle: p.handle, handle: p.handle, title: p.title, html: p.html || "" } : null); onPreview?.(p ? p.handle : null); };
  const start = (kind) => { setMsg(null); const s0 = PAGE_STARTERS[kind]; setEdit({ old_handle: "", handle: "", title: s0.title, html: s0.html }); onPreview?.(null); };

  const save = async () => {
    if (!edit.title.trim()) { setMsg({ err: true, text: t("themeEditor.v2.pageNeedsTitle") }); return; }
    setBusy(true); setMsg(null);
    const d = await growthSave("pages", ctx.storeId, { old_handle: edit.old_handle || undefined, handle: edit.handle || edit.title, title: edit.title, html: edit.html });
    setBusy(false);
    if (d.error || !d.items) { setMsg({ err: true, text: d.error || t("themeEditor.v2.saveFailedShort") }); return; }
    await ctx.reloadStore?.();
    // the worker makes the address the same way (from the address box, else the title)
    const want = String(edit.handle || edit.title).toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
    const handle = d.items.find((x) => x.handle === want)?.handle || d.items[d.items.length - 1]?.handle;
    setEdit((e) => ({ ...e, old_handle: handle, handle }));
    setMsg({ text: t("themeEditor.v2.pageSaved") });
    onPreview?.(handle);
    ctx.refreshPreview?.();
  };
  const remove = async () => {
    if (!edit?.old_handle || !window.confirm(t("themeEditor.v2.pageDeleteAsk", { title: edit.title }))) return;
    setBusy(true);
    const d = await growthCall("pages", "DELETE", { store_id: ctx.storeId, handle: edit.old_handle });
    setBusy(false);
    if (d.error) { setMsg({ err: true, text: d.error }); return; }
    await ctx.reloadStore?.();
    open(null);
  };

  if (edit) {
    return (
      <div style={{ display: "grid", gap: 10 }}>
        <button type="button" style={{ ...small, justifySelf: "start" }} onClick={() => open(null)}><Icon name="chevronLeft" size={12} /> {t("themeEditor.v2.pagesAll")}</button>
        <Field label={t("themeEditor.v2.pageTitle")}><input value={edit.title} onChange={(e) => setEdit({ ...edit, title: e.target.value })} style={inputStyle} /></Field>
        <Field label={t("themeEditor.v2.pageAddress")}>
          <div style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 12 }}>
            <span style={{ color: "var(--ne-muted)" }}>/pages/</span>
            <input value={edit.handle} placeholder={edit.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "about-us"} onChange={(e) => setEdit({ ...edit, handle: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "") })} style={inputStyle} />
          </div>
        </Field>
        <Field label={t("themeEditor.v2.pageBody")}><PageBodyEditor key={edit.old_handle || "new"} html={edit.html} onChange={(html) => setEdit((e) => ({ ...e, html }))} t={t} /></Field>
        {msg && <p role={msg.err ? "alert" : "status"} style={{ margin: 0, fontSize: 12, color: msg.err ? "var(--ne-danger)" : "var(--ne-success)" }}>{msg.text}</p>}
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          <button type="button" style={primary} disabled={busy} onClick={save}>{busy ? t("themeEditor.saving") : t("themeEditor.v2.pageSave")}</button>
          {edit.old_handle && <button type="button" style={{ ...small, color: "var(--ne-danger)" }} disabled={busy} onClick={remove}><Icon name="trash" size={12} /> {t("themeEditor.delete")}</button>}
        </div>
        <p style={{ margin: 0, fontSize: 11.5, color: "var(--ne-muted)", lineHeight: 1.45 }}>{t("themeEditor.v2.pageHint")}</p>
      </div>
    );
  }
  return (
    <div style={{ display: "grid", gap: 8 }}>
      <p style={{ margin: "0 2px 4px", fontSize: 11.5, color: "var(--ne-muted)", lineHeight: 1.45 }}>{t("themeEditor.v2.pagesIntro")}</p>
      {pages.map((p) => (
        <button key={p.handle} type="button" onClick={() => open(p)} style={{ ...small, display: "flex", alignItems: "center", gap: 8, textAlign: "left", padding: "9px 10px", fontSize: 13 }}>
          <Icon name="clipboard" size={14} /><span style={{ flex: 1, minWidth: 0 }}><b>{p.title}</b><span style={{ display: "block", fontSize: 11, color: "var(--ne-muted)" }}>/pages/{p.handle}</span></span><Icon name="chevronRight" size={12} />
        </button>
      ))}
      {!pages.length && <p style={{ margin: 0, fontSize: 12.5, color: "var(--ne-muted)" }}>{t("themeEditor.v2.pagesNone")}</p>}
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 4 }}>
        <button type="button" style={small} onClick={() => start("about")}><Icon name="plus" size={12} /> {t("themeEditor.v2.pageAbout")}</button>
        <button type="button" style={small} onClick={() => start("contact")}><Icon name="plus" size={12} /> {t("themeEditor.v2.pageContact")}</button>
        <button type="button" style={small} onClick={() => start("blank")}><Icon name="plus" size={12} /> {t("themeEditor.v2.pageBlank")}</button>
      </div>
      <p style={{ margin: "4px 2px 0", fontSize: 11.5, color: "var(--ne-muted)", lineHeight: 1.45 }}>{t("themeEditor.v2.pagesMenuHint")}</p>
    </div>
  );
}

/** a small text editor for a page body: headings, bold, italic, lists and links (the worker keeps only these) */
function PageBodyEditor({ html, onChange, t }) {
  const ref = useRef(null);
  useEffect(() => { if (ref.current) ref.current.innerHTML = html || "<p></p>"; }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const cmd = (name, value) => {
    ref.current?.focus();
    document.execCommand(name, false, value);
    onChange(ref.current?.innerHTML || "");
  };
  const link = () => {
    const url = window.prompt(t("themeEditor.v2.pageLinkAsk"), "/collection");
    if (url) cmd("createLink", url.trim());
  };
  const tools = [
    ["H", ["formatBlock", "<h2>"], "rteHeading"], ["¶", ["formatBlock", "<p>"], "rteText"], [<b key="b">B</b>, ["bold"], "rteBold"], [<i key="i">I</i>, ["italic"], "rteItalic"],
    ["•", ["insertUnorderedList"], "rteList"], ["1.", ["insertOrderedList"], "rteNumbered"], [<Icon key="l" name="link" size={12} />, null, "rteLink"],
  ];
  return (
    <div style={{ border: "1px solid var(--ne-border)", borderRadius: 10, overflow: "hidden" }}>
      <div style={{ display: "flex", gap: 4, flexWrap: "wrap", padding: 6, borderBottom: "1px solid var(--ne-border)", background: "var(--ne-surface-2, transparent)" }}>
        {tools.map(([label, c, key]) => (
          <button key={key} type="button" title={t(`themeEditor.v2.${key}`)} aria-label={t(`themeEditor.v2.${key}`)} onMouseDown={(e) => e.preventDefault()}
            onClick={() => (c ? cmd(...c) : link())} style={{ ...small, padding: "4px 8px", minWidth: 30 }}>{label}</button>
        ))}
      </div>
      <div ref={ref} contentEditable suppressContentEditableWarning role="textbox" aria-multiline="true" aria-label={t("themeEditor.v2.pageBody")}
        onInput={() => onChange(ref.current?.innerHTML || "")}
        style={{ minHeight: 220, maxHeight: 420, overflow: "auto", padding: "10px 12px", fontSize: 13, lineHeight: 1.55, outline: "none" }} />
    </div>
  );
}
