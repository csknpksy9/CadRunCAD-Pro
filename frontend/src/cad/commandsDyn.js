// Commands of dynamic blocks: giving a block parameters, and changing the values of an insert.
import { getState, setState, log, commit, goSpace } from "./store";
import { register } from "./engine";
import { doc, byId, ent, num, pick, pt, sel, txt, replace } from "./ask";
import { DYN, setDyn, valueOf, startValue } from "./dyn";
import { fmt, dist } from "./geom";

const here = () => { const s = doc().space; return s?.kind === "block" ? doc().blocks[s.name] : null; };
const put = (f) => commit((d) => ({ ...d, blocks: { ...d.blocks, [d.space.name]: { ...d.blocks[d.space.name], dyn: f(d.blocks[d.space.name].dyn || []) } } }));
// The block editor, opened for a picked block when needed
function* inEditor() {
  if (here()) return true;
  const ids = getState().selection, r = ids.length === 1 && byId(ids[0])?.type === "insert" ? { e: byId(ids[0]) } : yield* ent("Dinamik yapılacak bloğu seçin");
  if (!r?.e) return false;
  if (r.e.type !== "insert" || doc().blocks[r.e.name]?.xref) { log("Bir blok seçin", "err"); return false; }
  goSpace({ kind: "block", name: r.e.name });
  setState({ zoomFit2d: Date.now() });
  log(`"${r.e.name}" düzenleniyor. Bitince BCLOSE.`);
  return true;
}
function* nameOf(k) {
  const used = new Set((here().dyn || []).map((q) => q.name));
  let i = 1; while (used.has(`${DYN[k]}${i > 1 ? i : ""}`)) i++;
  for (;;) { const n = (yield* txt("Parametrenin adı", `${DYN[k]}${i > 1 ? i : ""}`))?.trim(); if (!n) return null; if (!used.has(n)) return n; log(`"${n}" adı kullanılıyor`, "err"); }
}
const MAKE = {
  stretch: function* () {
    const p1 = yield* pt("Sabit kalacak uç"), p2 = p1 && (yield* pt("Çekilecek uç", { base: p1 }));
    if (!p2 || dist(p1, p2) < 1e-6) return null;
    const a = yield* pt("Birlikte uzayacak bölgenin ilk köşesi"), b = a && (yield* pt("Karşı köşe", { corner: true, base: a, preview: (c) => [{ type: "polyline", closed: true, pts: [a, [c[0], a[1]], c, [a[0], c[1]]] }] }));
    if (!b) return null;
    const l = yield* txt("İzin verilen uzunluklar, boşlukla ayrılmış (her uzunluk için boş bırakın)", ""), list = (l || "").trim().split(/\s+/).map((v) => +v.replace(",", ".")).filter((v) => v > 0);
    return { p1, p2, box: [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])], ...(list.length ? { list } : {}) };
  },
  array: function* () { const ids = yield* sel("Çoğaltılacak nesneleri seçin"), p1 = ids && (yield* pt("Bir adımın başlangıcı")), p2 = p1 && (yield* pt("Bir adımın bitişi", { base: p1 })); return p2 && dist(p1, p2) > 1e-6 ? { ids, p1, p2 } : null; },
  rotate: function* () { const ids = yield* sel("Dönecek nesneleri seçin"), c = ids && (yield* pt("Dönme merkezi")), p = c && (yield* pt("Tutamacın yeri", { base: c })); return p && dist(c, p) > 1e-6 ? { ids, c, p } : null; },
  flip: function* () { const ids = yield* sel("Aynalanacak nesneleri seçin"), p1 = ids && (yield* pt("Ayna ekseninin ilk noktası")), p2 = p1 && (yield* pt("Ayna ekseninin ikinci noktası", { base: p1 })); return p2 && dist(p1, p2) > 1e-6 ? { ids, p1, p2 } : null; },
  vis: function* () {
    const p = yield* pt("Tutamacın yeri");
    if (!p) return null;
    const states = [], all = doc().entities.map((e) => e.id);
    for (;;) {
      const n = (yield* txt(states.length ? "Sonraki durumun adı (bitirmek için boş bırakın)" : "İlk durumun adı", states.length ? "" : "Durum1"))?.trim();
      if (!n) break;
      if (states.some((s) => s.n === n)) { log("Bu ad kullanıldı", "err"); continue; }
      const ids = yield* sel(`"${n}" durumunda görünecek nesneleri seçin`, { fresh: true });
      if (!ids) break;
      states.push({ n, hide: all.filter((i) => !ids.includes(i)) });
    }
    return states.length > 1 ? { p, states } : (log("En az iki durum gerekir", "err"), null);
  },
};
register("BPARAMETER", function* () {
  if (!(yield* inEditor())) return;
  const k = { U: "stretch", D: "rotate", A: "flip", G: "vis", Z: "array" }[yield* pick("Parametre türü", "U:Uzat D:Döndür A:Aynala G:Görünürlük Z:Dizi", "U")];
  if (!k) return;
  if (k === "vis" && here().dyn?.some((q) => q.k === "vis")) return log("Blokta zaten bir görünürlük parametresi var. Önce BPARAMDEL ile silin.", "err");
  const q = yield* MAKE[k]();
  if (!q) return log("Parametre eklenmedi", "warn");
  setState({ selection: [] });
  const name = yield* nameOf(k);
  if (!name) return;
  put((l) => [...l, { k, name, ...q }]);
  log(`"${name}" eklendi. Blok kopyası seçilince tutamacı görünür.`, "result");
}, { alias: ["BPARAM", "BACTION", "DINAMIKBLOK"] });
register("BPARAMDEL", function* () {
  if (!(yield* inEditor())) return;
  const L = here().dyn || [];
  if (!L.length) return log("Blokta parametre yok");
  const n = (yield* txt(`Silinecek parametre (${L.map((q) => q.name).join(", ")})`, L[L.length - 1].name))?.trim();
  if (!L.some((q) => q.name === n)) return n && log("Bulunamadı", "err");
  put((l) => l.filter((q) => q.name !== n));
  log(`"${n}" silindi`, "result");
}, {});
register("BVALUE", function* () {
  const r = yield* ent("Dinamik bloğu seçin"), L = r?.e?.type === "insert" && doc().blocks[r.e.name]?.dyn;
  if (!L?.length) return r?.e && log("Bu blok dinamik değil", "err");
  const n = L.length === 1 ? L[0].name : (yield* txt(`Parametre (${L.map((q) => q.name).join(", ")})`, L[0].name))?.trim(), q = L.find((o) => o.name === n);
  if (!q) return n && log("Bulunamadı", "err");
  const v = valueOf(r.e, q);
  let x;
  if (q.k === "flip") x = !v;
  else if (q.k === "vis") { x = (yield* txt(`Durum (${q.states.map((s) => s.n).join(", ")})`, v))?.trim(); if (!q.states.some((s) => s.n === x)) return log("Böyle bir durum yok", "err"); }
  else x = yield* num(`${q.name}`, +fmt(v));
  if (x == null) return;
  replace({ [r.e.id]: setDyn(r.e, q, x) });
}, {});
register("RESETBLOCK", function* () {
  const ids = yield* sel("İlk hâline dönecek blokları seçin");
  if (ids) replace(Object.fromEntries(ids.map(byId).filter((e) => e?.dyn).map((e) => { const { dyn, ...r } = e; return [e.id, r]; })));
}, {});
export const shownDyn = (e, q) => { const v = valueOf(e, q); return typeof v === "number" ? +v.toFixed(4) : v ?? startValue(q); };
