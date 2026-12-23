// Text of a spreadsheet to cells and back, and the check of a table before it is used.

// Rows of cells. Semicolons, tabs or commas divide them; with decimal commas only the first two or spaces do. Lines before the numbers are left out.
export function cellsOf(text, cols) {
  const lines = text.replace(/^\ufeff/, "").split(/\r?\n/).filter((l) => l.trim());
  const by = lines.some((l) => l.includes("\t")) ? /\t/ : lines.some((l) => l.includes(";")) ? /;/ : lines.some((l) => l.includes(",")) ? /,/ : /\s+/;
  const rows = lines.map((l) => (by.source === "\\s+" ? l.trim() : l).split(by).map((c) => c.trim().replace(/^"(.*)"$/, "$1").replace(/""/g, '"').replace(/^([-+]?\d*[.,]?\d+(?:e[-+]?\d+)?)\s*mm$/i, "$1")));
  const value = (c) => c === "" || c[0] === "=" || /^[-+]?\d*[.,]?\d+(e[-+]?\d+)?$/i.test(c), named = cols && cols.some((c) => c.o);
  return cols && rows.length > 1 && !named && !rows[0].every(value) ? rows.slice(1) : cols && named && rows.length && rows[0].slice(1).some((c) => !value(c)) ? rows.slice(1) : rows;
}
export const csvOf = (head, rows) => [head, ...rows].map((r) => r.map((c) => (/[;"\n]/.test(c) ? `"${String(c).replace(/"/g, '""')}"` : c)).join(";")).join("\r\n");

// { rows } with numbers and formulas in place of text, or { error, row, col } of the first cell that is no good
export function checkRows(rows, cols, def, read, worth) {
  const out = [];
  for (let row = 0; row < rows.length; row++) {
    const r = rows[row], list = Array.isArray(r), next = list ? [] : {};
    for (let col = 0; col < cols.length; col++) {
      const c = cols[col], raw = list ? r[col] : r[c.k] ?? c.d, put = (v) => { if (list) next[col] = v; else next[c.k] = v; }, no = (t) => ({ error: `${row + 1}. satır, ${c.l}: ${t}`, row, col });
      if (c.o) { put(raw); continue; }
      if (c.when && !c.when(r)) continue;
      if (raw == null || String(raw).trim() === "") { if (c.blank) { put(""); continue; } if (c.d === 0 && list) { put(0); continue; } return no("bir sayı yazın"); }
      const v = typeof raw === "number" ? raw : read(raw), n = v == null ? null : worth(v);
      if (v == null || n == null || !isFinite(n)) return no(`"${raw}" anlaşılamadı`);
      if (c.pos && !(n > 0)) return no("sıfırdan büyük olmalı");
      put(def.plain ? n : v);
    }
    out.push(next);
  }
  return out.length < (def.min || 0) ? { error: `En az ${def.min} satır gerekli`, row: -1, col: -1 } : { rows: out };
}
