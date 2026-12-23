// What a STEP file gets beside the shapes: sizes, tolerances and datums of the model and the colours of bodies and faces.
import { DIMS, said, solve } from "./pmi";
import { label } from "./dims";
import { fit } from "./iso286";
import { lookOfBody, paintsOf, within } from "./looks";
import { isComponent, partColor } from "./parts";

const moved = (m, p) => [0, 4, 8].map((i) => m[i] * p[0] + m[i + 1] * p[1] + m[i + 2] * p[2] + m[i + 3]);
const limits = (e, v) => {
  const t = e.tol;
  if (t?.t === "sym") return { up: t.up, lo: -t.up };
  if (t?.t === "dev" || t?.t === "lim") return { up: t.up, lo: t.lo };
  const d = t?.t === "fit" && !t.code.includes("/") && fit(v, t.code);
  return d ? { up: d[0], lo: d[1] } : {};
};
// One entry as gdt.py on the server wants it; r is what solve() says of it
function sent(e, r) {
  if (!DIMS.has(e.k)) {
    const text = e.k === "gtol" ? [...(e.note ? [e.note] : []), ...e.rows.map((q) => [q.c, q.v, ...(q.d || [])].join("  "))].join("\n") : said(e, r);
    return { k: e.k, refs: e.refs, at: e.at, lines: [[r.on, e.at]], text, letter: e.letter, rows: e.rows, around: !!e.around };
  }
  const L = label({ tol: e.tol, pre: e.pre, suf: e.suf, prec: e.prec }, r.mark || "", r.v, e.k === "angle" ? "°" : ""), t = e.tol?.t, text = L.runs.map((q) => q.s).join(t === "lim" ? "\n" : " ");
  const name = t === "ted" ? `[${text}]` : t === "fit" ? `${r.mark || ""}${+r.v.toFixed(4)} ${e.tol.code}` : text.replace("\n", " / ");
  return { k: e.k, refs: e.refs, v: r.v, ...limits(e, r.v), at: r.text || e.at, lines: r.lines, text, name, boxed: t === "ted" };
}
export function stepExtras(doc, bodies) {
  const pmi = [], looks = {};
  let lost = 0;
  const letters = new Set();
  for (const { d, pre, m } of within(doc)) for (const e0 of d.pmi || []) {
    const e = { ...e0, refs: e0.refs.map((q) => ({ ...q, p: moved(m, q.p || [0, 0, 0]), ...(q.f ? { f: pre + q.f } : { e: q.e.map((n) => pre + n).sort() }) })), at: moved(m, e0.at), ...(e0.on ? { on: moved(m, e0.on) } : {}) };
    // a letter names one datum in a file; parts beside the first keep theirs in the picture only
    if (e.k === "datum" && letters.has(e.letter)) { lost++; continue; }
    const r = solve(e, bodies);
    if (r.error) { lost++; continue; }
    if (e.k === "datum") letters.add(e.letter);
    pmi.push(sent(e, r));
  }
  const parts = new Map(doc.features.filter(isComponent).map((f) => [f.id, f.params.part]));
  for (const b of bodies) { const p = parts.get(b.id.split("/")[0]), c = lookOfBody(doc, b.id)?.color || (p && partColor(doc, p)); if (c) looks[b.id] = c; }
  return { pmi, looks, paint: paintsOf(doc).map((q) => ({ ref: q.ref, color: q.look.color })), lost };
}
