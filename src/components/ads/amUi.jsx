// Small building blocks of the Ads Manager editor.
import { S } from "./amStyles";

export function Section({ title, done, hint, right, children, id }) {
  return (
    <section id={id} style={S.card}>
      <div style={S.cardHead}>
        <h3 style={S.cardTitle}><span style={S.tick(done)}>{done ? "✓" : ""}</span>{title}</h3>
        {right}
      </div>
      {hint && <p style={{ ...S.muted, margin: "-4px 0 0" }}>{hint}</p>}
      {children}
    </section>
  );
}

export function Field({ label, hint, children }) {
  return (
    <div style={S.field}>
      {label && <span style={S.label}>{label}</span>}
      {children}
      {hint && <span style={S.muted}>{hint}</span>}
    </div>
  );
}

export function Chip({ children, onRemove }) {
  return <span style={S.chip}>{children}{onRemove && <button type="button" style={S.chipX} aria-label="Hatayein" onClick={onRemove}>×</button>}</span>;
}

export function Toggle({ on, onChange, label }) {
  return (
    <label style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 12.5, fontWeight: 600, cursor: "pointer" }}>
      {label}
      <button type="button" className={`ne-adt-switch${on ? " on" : ""}`} aria-pressed={on} onClick={() => onChange(!on)}><span /></button>
    </label>
  );
}

export function Pills({ value, onChange, options }) {
  return <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>{options.map(([v, l]) => <button key={v} type="button" style={S.pill(value === v)} onClick={() => onChange(v)}>{l}</button>)}</div>;
}

/** a card-like choice (budget strategy, conversion location...) */
export function Choice({ on, title, text, onClick }) {
  return <button type="button" style={S.option(on)} onClick={onClick}><b style={{ fontSize: 13 }}>{title}</b>{text && <span style={S.muted}>{text}</span>}</button>;
}
