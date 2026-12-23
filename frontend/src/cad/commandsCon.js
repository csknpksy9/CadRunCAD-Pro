// Commands of the Parametrik tab: constraints between objects, dimensions that hold their value, named values.
import { renameInConfs } from "./configs";
import { mapFeatures } from "./parts";
import { setState, log, commit, layerOf } from "./store";
import { register, commandFn, ucs } from "./engine";
import { doc, ent, pick, sel, setSettings, yes } from "./ask";
import { KINDS, addCons, makeCon, detect, canTie, nearestPoint, nearestSide, isPar, freshName, usedNames, valuesOf, swapName } from "./constrain";
import { openValue, setPar, shownValue } from "./commandsValue";
import { rewrite } from "./solid";
import { formOf, regularized } from "./regular";

const locked = (e) => layerOf(doc(), e.layer).locked;

function add(list, stay) {
  const r = addCons(doc(), list, locked, stay);
  if (r.error) { log(r.error, "err"); return false; }
  const err = commit(() => r.doc);
  if (err) return false;
  log(`${list.length > 1 ? `${list.length} kısıt` : KINDS[list[0].conc ? "conc" : list[0].k].l} eklendi`, "result");
  return true;
}
// One picked object as a point or curve of it
function* part(msg, want, o = {}) {
  for (;;) {
    const r = yield* ent(msg, o);
    if (!r || typeof r === "string") return r;
    if (!r.e || !canTie(r.e)) { log("Bu nesneye kısıt verilemez", "err"); continue; }
    const k = want === "point" ? nearestPoint(r.e, r.p) : nearestSide(r.e, r.p);
    if (k == null) { log(want === "point" ? "Bu nesnenin bağlanacak bir noktası yok" : "Çizgi, daire, yay veya eğri seçin", "err"); continue; }
    return [r.e.id, k];
  }
}
function* pair(k, first, second) {
  const a = yield* part(first, "curve");
  if (!a) return;
  for (let more = false; ; more = true) {
    const b = yield* part(more ? `${second} (bitirmek için Enter)` : second, "curve");
    if (!b) return;
    const c = makeCon(k, [a, b], doc().entities);
    if (typeof c === "string") { log(c, "err"); continue; }
    add([c], new Set([k === "smooth" ? b[0] : a[0]])); // the spline is what bends
    if (k !== "eq" && k !== "par" && k !== "conc" && k !== "coll") return;
  }
}
const ONE = {
  coin: function* () {
    const a = yield* part("İlk noktayı seçin (nesnenin noktaya yakın yerine tıklayın)", "point");
    if (!a) return;
    let b = yield* part("İkinci noktayı seçin", "point", { options: [{ key: "N", label: "Nesnenin üzerine" }] }), on = false;
    if (b === "N") { on = true; b = yield* part("Noktanın üzerinde kalacağı çizgi, daire veya eğriyi seçin", "curve"); }
    if (!b) return;
    const c = makeCon("coin", [a, b], doc().entities);
    if (typeof c === "string") return log(c, "err");
    add([c], new Set([on ? b[0] : a[0]]));
  },
  coll: () => pair("coll", "Yerinde kalacak çizgiyi seçin", "Onunla aynı doğruya gelecek çizgiyi seçin"),
  conc: () => pair("conc", "Yerinde kalacak daire veya yayı seçin", "Merkezi ona gelecek daire veya yayı seçin"),
  par: () => pair("par", "Yerinde kalacak çizgiyi seçin", "Ona paralel olacak çizgiyi seçin"),
  perp: () => pair("perp", "Yerinde kalacak çizgiyi seçin", "Ona dik olacak çizgiyi seçin"),
  tan: () => pair("tan", "Yerinde kalacak nesneyi seçin", "Ona teğet olacak nesneyi seçin"),
  smooth: () => pair("smooth", "Spline'ı seçin", "Yumuşak bağlanacağı çizgi, yay veya eğriyi seçin"),
  eq: () => pair("eq", "Ölçüsü örnek alınacak çizgi, daire veya yayı seçin", "Ona eşit olacak nesneyi seçin"),
  hor: () => level("hor"),
  ver: () => level("ver"),
  fix: function* () {
    let a = yield* part("Yeri sabitlenecek noktayı seçin", "point", { options: [{ key: "N", label: "Bütün nesne" }] });
    if (a === "N") a = yield* part("Sabitlenecek nesneyi seçin", "curve");
    if (!a) return;
    const whole = doc().entities.find((e) => e.id === a[0]), c = makeCon("fix", [/^s\d+$/.test(a[1]) ? [a[0], "s0"] : a], doc().entities);
    if (typeof c === "string" || !whole) return log(c, "err");
    add([c]);
  },
  sym: function* () {
    const o = { options: [{ key: "2", label: "2 nokta" }] };
    let a = yield* part("Birinci nesneyi seçin", "curve", o), want = "curve";
    if (a === "2") { want = "point"; a = yield* part("Birinci noktayı seçin", want); }
    if (!a) return;
    const b = yield* part(want === "point" ? "İkinci noktayı seçin" : "İkinci nesneyi seçin", want);
    if (!b) return;
    const x = yield* part("Simetri ekseni olacak çizgiyi seçin", "curve");
    if (!x) return;
    const c = makeCon("sym", [a, b, x], doc().entities);
    if (typeof c === "string") return log(c, "err");
    add([c], new Set([a[0], x[0]]));
  },
};
function* level(k) {
  const o = { options: [{ key: "2", label: "2 nokta" }] }, way = k === "hor" ? "yatay" : "düşey";
  let refs, a = yield* part(`${way[0].toLocaleUpperCase("tr")}${way.slice(1)} olacak çizgiyi seçin`, "curve", o);
  if (a === "2") {
    a = yield* part("Birinci noktayı seçin", "point");
    const b = a && (yield* part(`Onunla ${way} hizaya gelecek noktayı seçin`, "point"));
    if (!b) return;
    refs = [a, b];
  } else if (!a) return; else refs = [a];
  const c = makeCon(k, refs, doc().entities, ucs().a ? { v: ucs().a } : {});
  if (typeof c === "string") return log(c, "err");
  add([c], refs.length > 1 ? new Set([a[0]]) : null);
}
const CMD = { coin: "GCCOINCIDENT", coll: "GCCOLLINEAR", conc: "GCCONCENTRIC", fix: "GCFIX", par: "GCPARALLEL", perp: "GCPERPENDICULAR", hor: "GCHORIZONTAL", ver: "GCVERTICAL", tan: "GCTANGENT", smooth: "GCSMOOTH", sym: "GCSYMMETRIC", eq: "GCEQUAL" };
for (const [k, c] of Object.entries(CMD)) register(c, () => ONE[k](), {});
register("GEOMCONSTRAINT", function* () {
  const k = yield* pick("Kısıt türü", "coin:Çakışık coll:Hizalı conc:Eş_merkezli fix:Sabit par:Paralel perp:Dik hor:Yatay ver:Düşey tan:Teğet smooth:Yumuşak sym:Simetrik eq:Eşit", "coin");
  if (k && ONE[k]) yield* ONE[k]();
}, { alias: ["GCON", "KISIT"] });

register("AUTOCONSTRAIN", function* () {
  const ids = yield* sel("Kısıtları kendiliğinden bulunacak nesneleri seçin");
  if (!ids) return;
  const own = new Set(ids), L = doc().entities.filter((e) => own.has(e.id) && canTie(e) && !["text", "insert", "image", "table", "attdef"].includes(e.type)), eq = yield* yes("Eşit uzunluk ve yarıçaplar da eşit kalsın mı?", false);
  const list = detect(L, L, doc().cons || [], { only: true, equal: eq, a: ucs().a || 0 });
  if (!list.length) return log("Yeni bir kısıt bulunamadı");
  add(list);
});
register("DELCONSTRAINT", function* () {
  const ids = yield* sel("Kısıtları silinecek nesneleri seçin");
  if (!ids) return;
  const own = new Set(ids), keep = (doc().cons || []).filter((o) => !o.a.some((r) => own.has(r[0]))), forms = doc().entities.filter((e) => own.has(e.id) && formOf(e)).length, n = (doc().cons || []).length - keep.length + forms, dims = doc().entities.filter((e) => own.has(e.id) && isPar(e)).length;
  if (!n && !dims) return log("Bu nesnelerde kısıt yok");
  commit((d) => ({ ...d, cons: keep, entities: dims || forms ? d.entities.map((e) => (own.has(e.id) ? (isPar(e) ? free(e) : formOf(e) ? { ...e, reg: false } : e) : e)) : d.entities }));
  log(`${n + dims} kısıt silindi`, "result");
}, { alias: ["DELCON"] });
const free = (d) => { const { par, ...r } = d; return r; };
// A ready shape lets go of its form: afterwards every side takes its own length
export function dropForm(id) { commit((d) => ({ ...d, entities: d.entities.map((e) => (e.id === id ? { ...e, reg: false } : e)) })); setState({ conSel: null }); log("Şekil serbest: kenarları artık ayrı ayrı değiştirilebilir. Yeniden düzgün yapmak için GCREGULAR", "result"); }
export function makeRegular(id) {
  const e = doc().entities.find((x) => x.id === id);
  if (e?.type !== "polyline" || !e.closed || e.pts.length < 3 || e.bulges?.some((b) => b)) { log("Köşeleri düz kenarlarla birleşen kapalı bir çokgen seçin", "err"); return; }
  // constraints between its own sides follow from the form or contradict it, only level sides stay
  const err = commit((d) => ({ ...d, cons: d.cons?.filter((o) => !(o.a.length > 1 && o.a.every((r) => r[0] === id))), entities: d.entities.map((x) => (x.id === id ? regularized(x) : x)) }));
  if (!err) log(`Düzgün ${e.pts.length} kenarlı çokgen oldu`, "result");
}
register("GCREGULAR", function* () {
  const r = yield* ent("Düzgün çokgen olacak kapalı çoklu çizgiyi seçin");
  if (r?.e) makeRegular(r.e.id);
}, { alias: ["DUZGUNCOKGEN"] });
export function dropCon(id) { if (id.startsWith("reg:")) return dropForm(id.slice(4)); commit((d) => ({ ...d, cons: d.cons.filter((o) => o.id !== id) })); setState({ conSel: null }); log("Kısıt silindi", "result"); }

register("CONSTRAINTBAR", () => { const on = doc().settings.conShow === false; setState((s) => ({ doc: { ...s.doc, settings: { ...s.doc.settings, conShow: on } }, conSel: null })); log(`Kısıt işaretleri ${on ? "gösteriliyor" : "gizlendi"}`, "result"); }, { alias: ["CBAR"] });
register("CONSTRAINTINFER", () => { const sk = doc().space?.kind === "sketch", on = sk ? doc().settings.skInfer === false : !doc().settings.conInfer; setSettings(sk ? { skInfer: on } : { conInfer: on }); log(on ? "Çizerken kısıtlar kendiliğinden eklenecek" : "Çizerken kısıt eklenmeyecek", "result"); });

// ---------- dimensions that hold their value ----------
const HOLD = ["linear", "aligned", "radius", "diameter", "jogged", "arclen", "angular"];
export function hold(d) {
  if (!HOLD.includes(d.kind)) { log("Bu ölçü türü değer tutamaz", "err"); return "x"; }
  return setPar(d, String(+shownValue(d).toFixed(4)));
}
export const release = (d) => commit((c) => { const go = (l) => l.map((e) => (e.id === d.id ? free(e) : e)); return c.entities.some((e) => e.id === d.id) ? { ...c, entities: go(c.entities) } : mapFeatures(c, (F) => F.map((f) => (f.params.ents?.some((e) => e.id === d.id) ? { ...f, params: { ...f.params, ents: go(f.params.ents) } } : f))); });
register("DCCONVERT", function* () {
  const ids = yield* sel("Değerini tutacak ölçüleri seçin");
  if (!ids) return;
  let n = 0;
  for (const id of ids) { const e = doc().entities.find((x) => x.id === id); if (e?.type === "dim" && !e.par && !hold(e)) n++; }
  log(n ? `${n} ölçü artık değerini tutuyor` : "Seçimde uygun ölçü yok", n ? "result" : "err");
}, { alias: ["DIMCONSTRAINT"] });
for (const [name, base] of Object.entries({ DCLINEAR: "DIMLINEAR", DCALIGNED: "DIMALIGNED", DCRADIUS: "DIMRADIUS", DCDIAMETER: "DIMDIAMETER", DCANGULAR: "DIMANGULAR" })) register(name, function* (api) {
  const n = doc().entities.length;
  yield* commandFn(base)(api);
  const E = doc().entities, d = E[E.length - 1];
  if (E.length !== n + 1 || d.type !== "dim") return;
  if (!hold(d)) openValue(doc().entities.find((e) => e.id === d.id));
});

// ---------- named values ----------
register("PARAMETERS", () => setState({ dialog: "params" }), { alias: ["PAR"] });
const say = (t) => { log(t, "err"); return t; };
export function setParam(i, name, expr) {
  const d = doc(), L = d.params || [], old = L[i], used = usedNames(d);
  if (old?.name.toLowerCase() !== name.toLowerCase() && used.has(name.toLowerCase())) return say(`"${name}" adı kullanılıyor`);
  const re = (x) => (old ? swapName(x, old.name, name) : x), p = { name, expr }, params = (i == null ? [...L, p] : L.map((q, j) => (j === i ? p : { ...q, expr: re(q.expr) })));
  const next = { ...(old && old.name !== name ? mapFeatures(d, (F) => rewrite(F, re)) : d), params, entities: d.entities.map((e) => (isPar(e) ? { ...e, par: { ...e.par, expr: re(e.par.expr) } } : e)) };
  if (valuesOf(next)[name.toLowerCase()] == null) return say(`"${expr}" hesaplanamıyor`);
  return commit(() => (old ? renameInConfs(next, old.name, name) : next));
}
export function dropParam(i) {
  const d = doc(), p = d.params[i], v = valuesOf(d)[p.name.toLowerCase()], re = (x) => swapName(x, p.name, String(+(v ?? 0).toFixed(6)));
  commit(() => ({ ...mapFeatures(d, (F) => rewrite(F, re)), params: d.params.filter((_, j) => j !== i).map((q) => ({ ...q, expr: re(q.expr) })), entities: d.entities.map((e) => (isPar(e) ? { ...e, par: { ...e.par, expr: re(e.par.expr) } } : e)) }));
}
export const newParamName = () => freshName(doc(), "p");
