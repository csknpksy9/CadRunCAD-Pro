// Model based definition: sizes, datums, geometric tolerances and surface texture placed on the 3D model itself.
import { register, run } from "./engine";
import { commit, getState, log, runtime, setState, subscribe } from "./store";
import { uid } from "./geom";
import { parseTol, tolText } from "./dims";
import { oneBody, pick } from "./commandsSketch";
import { DIMS, automatic, find, kindFor, measure, nextLetter, solve } from "./pmi";
import { plus, sub, unit } from "./bodyfaces";

const doc = () => getState().doc, list = () => doc().pmi || [];
const put = (...L) => commit((d) => ({ ...d, pmi: [...(d.pmi || []), ...L] }));
export const changePmi = (id, patch) => commit((d) => ({ ...d, pmi: d.pmi.map((e) => (e.id === id ? { ...e, ...patch } : e)) }));
export function dropPmi(...ids) {
  commit((d) => ({ ...d, pmi: d.pmi.filter((e) => !ids.includes(e.id)) }));
  setState({ selPmi: null });
}
const middle = () => { const B = getState().bodies, lo = [0, 1, 2].map((i) => Math.min(...B.map((b) => b.bbox[i]))), hi = [0, 1, 2].map((i) => Math.max(...B.map((b) => b.bbox[i + 3]))); return { c: lo.map((v, i) => (v + hi[i]) / 2), s: Math.hypot(...sub(hi, lo)) }; };
// Asks for the place of the text; Enter puts it a little outside the model
function* place(from, make, what = "Ölçünün") {
  const r = yield { kind: "place3d", from, preview: make, msg: `${what} yerine tıklayın <kendiliğinden>` }, { c, s } = middle();
  if (r.type === "point3d") return r.p;
  return r.type === "enter" ? plus(from, unit(plus(sub(from, c), [0.1, 0.1, 1], 0.05 * s)), 0.18 * s) : null;
}
function* askTol(old) {
  const r = yield { kind: "text", msg: `Tolerans: H7, ±0,1, +0,2/-0,1, lim +0,1/-0,1; teorik kesin için [], yoksa boş bırakın <${tolText(old) || "yok"}>` };
  if (r.type !== "text" || !r.s?.trim()) return old || null;
  if (/^(yok|x)$/i.test(r.s.trim())) return null;
  const t = parseTol(r.s);
  if (!t) log(`Tolerans anlaşılamadı: "${r.s}"`, "err");
  return t || old || null;
}

register("PMIDIM", function* () {
  const L = yield* pick("Ölçülecek yuvarlak yüzü, kenarı ya da iki yüzü seçin, sonra Enter", ["edge", "face"], { multi: true });
  if (!L) return;
  const B = getState().bodies, Q = L.map((q) => find(B, q.ref)), w = kindFor(Q);
  if (w.error) return log(w.error, "err");
  const refs = L.map((q) => q.ref), from = L[L.length - 1].p || Q[0].p, bad = measure(w.k, Q, plus(from, [1, 1, 1], 0.01)).error;
  if (bad) return log(bad, "err");
  if (w.k === "dia" && Q[0].f && Q[0].kind === "axis" && !["cylinder", "sphere"].includes(Q[0].f.t)) return log("Konik yüzün tek bir çapı yok; kenarını seçin", "err");
  const e = { id: uid("m"), k: w.k, refs }, at = yield* place(from, (p) => ({ ...e, at: p }));
  if (!at) return;
  const tol = yield* askTol(null);
  put({ ...e, at, v: +measure(w.k, Q, at).v.toFixed(6), ...(tol ? { tol } : {}) });
  setState({ pick3d: [], showPmi: true });
}, { alias: ["3BOLCU", "SMARTDIMENSION3D"], mode: "3d" });

// Symbols are filled in the dialog of the 2D symbols, then placed here
const open = (kind, init) => () => setState({ mode: "3d", dialog: "symbol", symKind: kind, symId: null, sym3d: init?.() || {} });
register("PMIGTOL", open("fcf"), { alias: ["3BGEOTOL"] });
register("PMIDATUM", open("datum", () => ({ letter: nextLetter(list()) })), { alias: ["3BREFERANS"] });
register("PMIROUGH", open("surface"), { alias: ["3BPURUZLULUK"] });
const KIND = { fcf: "gtol", datum: "datum", surface: "rough" };
export function placePmi(draft, id) {
  const { kind, ...f } = draft, m = kind === "surface" && /R[az]\s*([\d.,]+)/i.exec(f.a || ""), e = { k: KIND[kind], ...f, ...(m ? { ra: +m[1].replace(",", ".") } : {}) };
  setState({ dialog: null, sym3d: null });
  if (id) return changePmi(id, e);
  runtime.pmiDraft = e;
  return run("PMIPLACE");
}
register("PMIPLACE", function* () {
  const e = runtime.pmiDraft, q = e && (yield* pick("Sembolün bağlanacağı yüze veya kenara tıklayın", ["face", "edge"], { fresh: true }));
  if (!q) return;
  const made = { ...e, id: uid("m"), refs: [q.ref], on: q.p }, at = yield* place(q.p, (p) => ({ ...made, at: p }), "Sembolün");
  if (!at) return;
  put({ ...made, at });
  setState({ pick3d: [], showPmi: true });
});

register("PMIAUTO", function* () {
  const id = yield* oneBody("Ölçülendirilecek gövdeyi seçin"), b = id && getState().bodies.find((x) => x.id === id);
  if (!b) return;
  if (list().length) {
    const r = yield { kind: "text", msg: "Şimdiki 3B ölçüler silinsin mi? [Evet/Hayır] <Hayır>" };
    if (r.type === "text" && /^e/i.test(r.s?.trim() || "")) dropPmi(...list().map((e) => e.id));
  }
  const L = automatic(b).map((e) => ({ id: uid("m"), ...e, ...(e.v ? { v: +e.v.toFixed(6) } : {}) }));
  if (!L.length) return log("Bu gövdede ölçülecek düz yüz veya delik bulunamadı", "warn");
  put(...L);
  setState({ showPmi: true });
  const n = (k) => L.filter((e) => e.k === k).length;
  log(`${n("dist")} uzunluk, ${n("dia")} çap, ${n("datum")} referans, ${n("gtol")} konum toleransı eklendi. Toleransları işinize göre değiştirin: yazıya çift tıklayın`, "result");
}, { alias: ["OTOOLCU3B", "AUTODIMENSIONSCHEME"], mode: "3d" });

function* chosen(msg) {
  const id = getState().selPmi;
  if (list().some((e) => e.id === id)) return id;
  if (!list().length) { log("Modelde 3B ölçü yok", "warn"); return null; }
  const r = yield { kind: "pmi", msg };
  return r.type === "pmi" ? r.id : null;
}
register("PMIEDIT", function* () {
  const id = yield* chosen("Değişecek ölçüye veya sembole tıklayın"), e = list().find((x) => x.id === id);
  if (!e) return;
  if (!DIMS.has(e.k)) return setState({ dialog: "symbol", symKind: Object.keys(KIND).find((k) => KIND[k] === e.k), symId: id, sym3d: {} });
  const tol = yield* askTol(e.tol);
  changePmi(id, { tol: tol || undefined });
}, { alias: ["3BOLCUDUZENLE"], mode: "3d" });
register("PMIDELETE", function* () {
  const id = yield* chosen("Silinecek ölçüye veya sembole tıklayın");
  if (id) dropPmi(id);
}, { alias: ["3BOLCUSIL"], mode: "3d" });
register("PMISHOW", () => { setState((s) => ({ showPmi: s.showPmi === false })); log(`3B ölçüler ${getState().showPmi ? "görünüyor" : "gizlendi"}`); }, { alias: ["3BOLCUGOSTER"], mode: "3d" });

// Values follow the model; that is no step of the history
let seen = null;
subscribe(() => {
  const s = getState();
  if (s.bodies === seen || s.building) return;
  seen = s.bodies;
  if (!s.doc.pmi?.length || !s.bodies.length) return;
  let moved = false;
  const pmi = s.doc.pmi.map((e) => { const r = DIMS.has(e.k) && solve(e, s.bodies); if (!r || r.error || Math.abs(r.v - e.v) < 1e-6) return e; moved = true; return { ...e, v: +r.v.toFixed(6) }; });
  if (moved) setState({ doc: { ...s.doc, pmi } });
});
