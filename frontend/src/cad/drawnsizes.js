// The sizes of an opened part as a list, to be filled with what its drawing says: a tolerance, a fit or a thread. A file without such data
// has only the shape, so nothing is guessed here. Pure functions.
import { refOf, sub } from "./bodyfaces";
import { parseTol, tolText } from "./dims";
import { uid } from "./geom";
import { besides } from "./geotol";
import { automatic } from "./pmi";
import { withThreads, threadsFor } from "./threadfind";
import { suits, threadOf } from "./threads";
import { runGrooves, wallsOf } from "./undercuts";

const same = (r, f) => r.f === f.f && (r.i ?? 0) === (f.i ?? 0), sizeOf = (b) => Math.hypot(...sub(b.bbox.slice(3), b.bbox.slice(0, 3)));
const on = (e, row) => e.k === row.k && e.refs?.length && (row.k === "dia" ? row.refs.some((f) => e.refs.some((r) => same(r, f))) : e.refs.length === 2 && row.refs.every((f) => e.refs.some((r) => same(r, f))));
const threadAt = (doc, row) => (row.k === "dia" ? doc.features.filter((f) => f.type === "thread" && !f.suppressed && f.params.face && row.refs.some((r) => same(f.params.face, r))) : []);
// [{ id, k: dia | dist, v, long, inner, n, floor, refs, said: what the model has }]: shafts along their axis, then holes, then the whole lengths
export function drawnSizes(b, doc) {
  const floors = new Set(runGrooves(b).map((g) => g.c.f)), out = [], sets = new Map();
  for (const w of wallsOf(b)) {
    const k = w.inner ? `in:${w.r.toFixed(4)}:${(w.z[1] - w.z[0]).toFixed(3)}` : `${w.f.f}:${w.f.i || 0}`, row = { id: `${b.id}:${k}`, b, k: "dia", v: 2 * w.r, long: w.z[1] - w.z[0], inner: w.inner, n: 1, floor: floors.has(w.f), faces: [w.f], refs: [refOf(w.f)] };
    const g = w.inner && sets.get(k); if (g) { g.n++; g.faces.push(w.f); g.refs.push(refOf(w.f)); } else { sets.set(k, row); out.push(row); }
  }
  out.sort((p, q) => p.inner - q.inner || p.floor - q.floor);
  for (const e of automatic(b).filter((q) => q.k === "dist" && !q.tol)) out.push({ id: `${b.id}:len:${out.length}`, b, k: "dist", v: e.v, n: 1, whole: [0, 1, 2].some((i) => Math.abs(b.bbox[i + 3] - b.bbox[i] - e.v) < 0.01), refs: e.refs, at: e.at });
  return out.map((row) => ({ ...row, said: threadAt(doc, row)[0]?.params.size || tolText((doc.pmi || []).find((e) => on(e, row) && e.tol)?.tol) }));
}
// What somebody typed for a size → { tol } | { thread } | { none } | { error }
export function readSaid(row, text) {
  const s = String(text || "").trim().replace(/^[⌀Øø]\s*[\d.,]+\s*/, ""); if (!s || /^(yok|-)$/i.test(s)) return { none: true };
  const th = row.k === "dia" ? threadOf(s) : null; if (th && suits(th, row.v, row.inner)) return { thread: th.n }; // M6 is also a tolerance of a hole: a thread only where its size fits
  const tol = parseTol(s.replace(/\(.*\)$/, "").trim() || s), code = tol?.t === "fit" && /^([a-z]+)(\d+)$/i.exec(tol.code);
  const wrong = th && code && (!row.inner || +code[2] > 8); // M12 on a shaft is a thread that does not fit, not a tolerance
  if (code && row.k === "dia" && !th && (code[1] === code[1].toUpperCase()) !== row.inner) return { error: row.inner ? `Delikte tolerans harfi büyük yazılır: ${s.toUpperCase()}` : `Dış çapta tolerans harfi küçük yazılır: ${s.toLowerCase()}` };
  if (tol && !wrong) return { tol };
  return { error: th ? `${th.n} dişi bu çapa uymuyor: olması gereken Ø${String(row.inner ? th.drill : th.d).replace(".", ",")}` : `"${s}" anlaşılamadı` };
}
// The document with that size as the drawing has it
export function withSaid(doc, row, got) {
  const old = threadAt(doc, row), keep = (doc.pmi || []).find((e) => on(e, row) && e.tol);
  let d = { ...doc, features: old.length ? doc.features.filter((f) => !old.includes(f)) : doc.features };
  if (got.thread) { const s = row.n === 1 ? threadsFor(row.b, row.faces[0]) : {}; d = withThreads(d, row.refs, got.thread, s.from); }
  if (!got.tol) return keep ? { ...d, pmi: d.pmi.map((e) => { if (e !== keep) return e; const { tol, ...rest } = e; return rest; }) } : d;
  const was = (d.pmi || []).find((e) => on(e, row)); if (was) return { ...d, pmi: d.pmi.map((e) => (e === was ? { ...e, tol: got.tol } : e)) };
  return { ...d, pmi: [...(d.pmi || []), { id: uid("m"), k: row.k, refs: row.refs, v: +row.v.toFixed(6), at: row.at || besides(row.b, row.faces[0], sizeOf(row.b)).at, tol: got.tol, ...(row.n > 1 ? { pre: `${row.n}× ` } : {}) }] };
}
