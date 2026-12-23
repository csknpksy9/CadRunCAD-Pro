// A calculation as one HTML page that opens anywhere and prints well: inputs, results, steps, sources.
import { GROUPS, MACH, choices, say, shown } from "./machcalc";

const esc = (t) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const table = (head, rows) => `<table><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
export const inputText = (f, v) => (f.t === "bool" ? (+v[f.k] ? "evet" : "hayır") : f.t === "sel" ? choices(f, v).find(([k]) => k === v[f.k])?.[1] || choices(f, v)[0][1] : f.t === "mat" ? v[f.k] || "elle yazılan değerler" : say(+v[f.k], 7));
export function reportHtml({ kind, name, v, r, drawing, when = new Date() }) {
  const D = MACH[kind], F = D.inputs.filter((f) => shown(f, v)), plain = F.filter((f) => f.t !== "rows");
  return `<!doctype html><html lang="tr"><head><meta charset="utf-8"><title>${esc(name)}</title><style>body{font:14px/1.45 system-ui,sans-serif;color:#1b1f24;max-width:820px;margin:32px auto;padding:0 20px}h1{font-size:22px;margin:0}h2{font-size:15px;margin:22px 0 6px}table{border-collapse:collapse;width:100%;font-size:13px}td,th{border-bottom:1px solid #d6dbe1;padding:4px 8px 4px 0;text-align:left;vertical-align:top}th{font-weight:600}p{margin:4px 0}.s{color:#5b6572;font-size:12px}</style></head><body>
<h1>${esc(name)}</h1><p class="s">${esc(D.label)} · ${esc(GROUPS[D.group])} · ${esc(drawing || "")} · ${esc(when.toLocaleDateString("tr-TR"))}</p>
<h2>Girilen değerler</h2>${table(["Değer", "", "Birim"], plain.map((f) => [f.l, inputText(f, v), f.u || ""]))}
${F.filter((f) => f.t === "rows").map((f) => `<h2>${esc(f.l)}</h2>${table(f.cols.map((c) => c[1]), v[f.k].map((q) => f.cols.map(([k, , , t]) => (t === "bool" ? (+q[k] ? "var" : "") : t ? q[k] : say(+q[k], 7)))))}`).join("")}
<h2>Sonuçlar</h2>${table(["", "Sonuç", "", "Denetim"], r.rows.map(([l, x, u, ok]) => [l, say(x), u, ok === true ? "uygun" : ok === false ? "UYGUN DEĞİL" : ""]))}
${r.warn.length ? `<h2>Uyarılar</h2>${r.warn.map((w) => `<p>${esc(w)}</p>`).join("")}` : ""}
<h2>Hesap adımları</h2>${table(["Adım", "Bağıntı", "Sonuç"], r.steps)}
<p class="s">Kaynak: ${esc(D.src)}.${D.note ? ` ${esc(D.note)}` : ""} Tasarım hesabıdır; standardın tam denetiminin ve onaylı hesabın yerine geçmez.</p></body></html>`;
}
