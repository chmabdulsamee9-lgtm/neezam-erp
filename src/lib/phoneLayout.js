// Phone layout helpers (tested in phoneLayout.test.mjs). A phone page never slides sideways: tabs that do not fit go into "More",
// and a table that is wider than the screen is shown as cards with the column names as labels.

/** the tabs in view and those behind "More"; a single one left over is simply shown */
export function splitTabs(tabs, first = 3) {
  if (tabs.length <= first + 1) return { shown: tabs, rest: [] };
  return { shown: tabs.slice(0, first), rest: tabs.slice(first) };
}

/** the label of every column from the header rows: [[{ text, col, row }]] (col / row = how many it spans); the lowest one wins */
export function columnLabels(rows) {
  const grid = [], labels = [];
  rows.forEach((cells, r) => {
    grid[r] = grid[r] || [];
    let c = 0;
    cells.forEach(({ text, col = 1, row = 1 }) => {
      while (grid[r][c]) c++;
      for (let i = 0; i < col; i++) {
        for (let j = 0; j < row; j++) (grid[r + j] = grid[r + j] || [])[c + i] = true;
        if (text || !labels[c + i]) labels[c + i] = text;
      }
      c += col;
    });
  });
  return labels;
}

const clean = (s) => (s || "").replace(/\s+/g, " ").trim();
const heading = (s) => clean(s).replace(/^[+−–-]\s*|\s*[+−–-]$/g, ""); // "+" is the button that opens a money column

/** does "name  value" need more than half of a card? */
export const tooLong = (name, value) => value.length > 16 || (value.length > 10 && value.length + Math.min(name.length, 14) > 22);

function label(table) {
  const head = table.tHead;
  const names = head ? columnLabels([...head.rows].map((tr) => [...tr.cells].map((c) => ({ text: heading(c.innerText || c.textContent), col: c.colSpan, row: c.rowSpan })))) : [];
  for (const body of [...table.tBodies, ...(table.tFoot ? [table.tFoot] : [])]) for (const tr of body.rows) {
    const title = [...tr.cells].find((x) => x.hasAttribute("data-title")) || tr.cells[0]; // the card's heading: the first column, or the one marked data-title
    let c = 0;
    for (const td of tr.cells) {
      const whole = td.colSpan > 2 || tr.cells.length === 1;
      const name = whole || td === title ? "" : names[c] || "";
      if ((td === title) !== td.hasAttribute("data-head")) td.toggleAttribute("data-head", td === title);
      if (td.dataset.l !== name) td.dataset.l = name;
      if (whole !== td.hasAttribute("data-whole")) td.toggleAttribute("data-whole", whole);
      const wide = !whole && td !== title && !td.querySelector("input,select,button") && tooLong(name, clean(td.textContent)); // a long value gets its own row
      if (wide !== td.hasAttribute("data-wide")) td.toggleAttribute("data-wide", wide);
      const empty = !td.childElementCount && !clean(td.textContent);
      if (empty !== td.hasAttribute("data-none")) td.toggleAttribute("data-none", empty);
      c += td.colSpan;
    }
  }
}

/** Runs only on phones (App.jsx): every table that does not fit its place becomes cards (look.css, [data-cards]). */
export function watchTables(root) {
  let frame = 0;
  const run = () => {
    frame = 0;
    root.querySelectorAll(".ne-content table, .ne-sheet table").forEach((t) => {
      if (!t.dataset.cards) {
        if (!t.clientWidth || !t.rows.length) return;
        const box = t.parentElement;
        if (t.scrollWidth <= t.clientWidth + 2 && box.scrollWidth <= box.clientWidth + 2) return;
        t.dataset.cards = "1";
      }
      label(t);
    });
  };
  const soon = () => { if (!frame) frame = requestAnimationFrame(run); };
  const mo = new MutationObserver(soon);
  mo.observe(root, { childList: true, subtree: true, characterData: true });
  window.addEventListener("resize", soon);
  soon();
  return () => { root.querySelectorAll("table[data-cards]").forEach((t) => delete t.dataset.cards); mo.disconnect(); window.removeEventListener("resize", soon); cancelAnimationFrame(frame); };
}
