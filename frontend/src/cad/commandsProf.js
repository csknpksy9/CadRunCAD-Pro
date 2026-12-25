// Structural members: ready and own sections along lines, caps, gussets and the cut list.
import { register, run } from "./engine";
import { getState, setState, commit, setEntities, log } from "./store";
import { fmt, uid } from "./geom";
import { addFeature } from "./commands3d";
import { densityOf } from "./materials";
import { isGuide, sketchData } from "./solid";
import { sketchOf } from "./spaces";
import { areaOf, asShapes, centred, curvesOfProf, keepProfile, library, linesOf, mirrored, profName } from "./profiles";
import { closeSketch, curvesIn, freeName, number, pick } from "./commandsSketch";

const doc = () => getState().doc;

// ---------- placing ----------
register("PROFILE", () => setState({ dialog: "profiles", profFor: null }), { alias: ["PROFIL", "HAZIRPROFIL", "STRUCTURALMEMBER", "WELDMENT"] });
// A section of the user's own comes along into the drawing that uses it.
const withProf = (d, prof) => { const p = prof.k === "own" && !d.profs?.[prof.id] && library().find((q) => q.id === prof.id); return p ? { ...d, profs: { ...d.profs, [p.id]: { name: p.name, curves: p.curves } } } : d; };
export function applyProfile(set, featureId) {
  if (!featureId) { setState({ profSet: set, dialog: null, profFor: null }); return run({ section: "PROFILESECTION", subs: "SECONDARYMEMBER" }[set.way] || "PLACEPROFILE"); }
  const { prof, angle, at, corner, mirror } = set;
  commit((d) => { const q = withProf(d, prof); return { ...q, features: q.features.map((f) => (f.id === featureId ? { ...f, params: { ...f.params, prof, angle, at, corner, mirror } } : f)) }; });
  setState({ dialog: null, profFor: null, profSet: { ...getState().profSet, ...set } });
}
function put(params) {
  const { prof, angle, at, corner, mirror } = getState().profSet, name = freeName(profName(prof, withProf(doc(), prof)).replace(/\s+/g, "") + "_");
  if (withProf(doc(), prof) !== doc()) commit((d) => withProf(d, prof));
  return addFeature("member", { prof, angle, at, corner, mirror, ...params }, name);
}
register("PLACEPROFILE", function* () {
  closeSketch();
  const { prof } = getState().profSet, sum = profName(prof, withProf(doc(), prof));
  const L = yield* pick(`${sum}: iskeletin taslaklarını veya model kenarlarını seçin, sonra Enter`, ["edge", "path"], { multi: true, options: [{ key: "T", label: "Tek parça (düzlem ve boy)" }] });
  if (!L) return;
  if (L === "T") {
    const q = yield* pick("Profilin başladığı düzlemi veya düz yüzü seçin", ["plane"], { fresh: true });
    if (!q) return;
    const h = yield* number("Boy", 1000);
    if (h) put({ base: q.ref, h: Math.abs(h), flip: h < 0 ? 1 : 0 });
    return;
  }
  const paths = L.filter((q) => q.ref.sketch).map((q) => q.ref.sketch), refs = L.filter((q) => q.ref.e).map((q) => q.ref);
  if (prof.k === "sketch" && paths.includes(prof.id)) return log("Kesitin taslağı aynı anda yol olamaz", "err");
  if (paths.some((s) => !curvesIn(s).length)) return log("Seçilen taslaklardan birinde çizgi yok", "err");
  put({ paths, ...(refs.length ? { refs } : {}) });
}, { mode: "3d" });

// ---------- members between members ----------
register("SECONDARYMEMBER", function* () {
  const { prof, mirror } = getState().profSet, d = withProf(doc(), prof), name = profName(prof, d);
  if (!curvesOfProf(prof, d).length) return log("Önce PROFIL ile bir profil seçin", "err");
  const L = yield* pick(`${name}: aralarına konacak profillerin yüzlerini sırayla seçin, sonra Enter`, ["face"], { multi: true, fresh: true });
  if (!L) return;
  if (new Set(L.map((q) => q.body)).size < 2) return log("En az iki ayrı profil seçin", "err");
  const r = yield { kind: "number", msg: "Adet <3>", options: [{ key: "D", label: "Bir düzlemin kestiği yere" }] }, flat = L.every((q) => ["SHS", "RHS", "SQ", "FLAT", "SIGMA"].includes(doc().features.find((f) => f.id === q.body.split(".")[0])?.params.prof?.k)), own = { refs: L.map((q) => q.ref), trim: flat ? "flat" : "cope", level: "mid", angle: 0, mirror };
  if (r.type === "keyword") {
    const p = yield* pick("Düzlemi veya düz yüzü seçin", ["plane"], { fresh: true });
    if (!p) return;
    own.plane = p.ref;
  } else {
    own.n = r.type === "number" ? Math.round(r.v) : r.type === "enter" ? 3 : 0;
    if (!(own.n > 0)) return;
    const s = yield* number("İki uçtan bırakılacak boşluk", 0);
    if (s == null || s < 0) return;
    own.s0 = own.s1 = s;
  }
  if (d !== doc()) commit((q) => withProf(q, prof));
  addFeature("subs", { prof, ...own }, freeName(`Ara${name.replace(/\s+/g, "")}_`));
}, { alias: ["ARAELEMAN", "ARAPROFIL"], mode: "3d" });

// ---------- sections of the user's own ----------
// The curves of the open sketch, of the shapes picked in the drawing, or of a sketch picked in the model
register("PROFILENEW", function* () {
  let ents, from = null;
  if (doc().space?.kind === "sketch") { from = doc().space.id; ents = doc().entities; } else if (getState().mode === "3d") {
    const q = yield* pick("Kesit olacak kapalı taslağı seçin", ["sketch"], { options: [{ key: "Y", label: "Yeni kesit çiz" }] });
    if (!q) return;
    if (q === "Y") { log("Bir düzlem seçip kesiti çizin, sonra yeniden PROFILOLUSTUR verin. Hazır bir kesitten başlamak için taslakta PROFILKESIT kullanın"); setTimeout(() => run("SKETCH3D"), 0); return; }
    from = q.ref.sketch; ents = sketchOf(doc(), from).params.ents || [];
  } else {
    const r = yield { kind: "select", msg: "Kesiti yapan kapalı şekilleri seçin (dış kontur ve delikler)" };
    if (r.type !== "select" || !r.ids.length) return;
    const S = new Set(r.ids); ents = doc().entities.filter((e) => S.has(e.id));
  }
  const curves = sketchData(ents.filter((e) => !isGuide(e))).curves, bad = openEnds(curves);
  if (!curves.length) return log("Burada kesit olacak bir şekil yok; kapalı bir kontur çizin", "err");
  if (bad) return log(`Kesit kapalı değil: ${fmt(bad[0], 3)}, ${fmt(bad[1], 3)} noktasında açık uç var`, "err");
  const r = yield { kind: "text", msg: "Profilin adı <Profilim>" };
  if (r.type === "cancel") return;
  let name = r.s?.trim() || "Profilim";
  const taken = new Set([...library().map((p) => p.name), ...Object.values(doc().profs || {}).map((p) => p.name)]);
  if (taken.has(name)) { let i = 2; while (taken.has(`${name} ${i}`)) i++; name = `${name} ${i}`; }
  const p = { id: uid("pr"), name, curves: centred(curves) }, kept = keepProfile(p);
  if (from) closeSketch();
  commit((d) => ({ ...d, profs: { ...d.profs, [p.id]: { name, curves: p.curves } } }));
  setState((s) => ({ profSet: { ...s.profSet, prof: { k: "own", id: p.id } }, dialog: "profiles", profFor: null }));
  log(`${name} profil olarak kaydedildi (alan ${fmt(areaOf(p.curves), 2)} mm²)${kept ? "" : "; tarayıcı belleği dolu olduğu için yalnızca bu dosyada"}`, "result");
}, { alias: ["PROFILOLUSTUR", "KENDIPROFILIM"] });
// A point where an outline does not go on, or null
export function openEnds(curves) {
  const E = curves.flatMap((c, i) => { if (c.t === "circle") return []; const L = linesOf([c])[0]; return [L[0], L[L.length - 1]].map((p) => ({ p, i })); });
  return E.find((a) => E.filter((b) => Math.hypot(a.p[0] - b.p[0], a.p[1] - b.p[1]) < 1e-3).length !== 2)?.p || null;
}
register("PROFILESECTION", function* () {
  const { prof, mirror } = getState().profSet, d = withProf(doc(), prof), curves = curvesOfProf(prof, d);
  if (!curves.length) return log("Önce PROFIL ile bir profil seçin", "err");
  if (getState().mode === "3d" && !doc().space) setState({ mode: "2d", ribbon: "giris", area: "2d" });
  const shape = mirror ? mirrored(curves) : curves, layer = doc().space?.kind === "sketch" ? "0" : doc().currentLayer, make = (at) => asShapes(shape, at, () => ({ id: uid(), layer, color: "BYLAYER" }));
  const r = yield { kind: "point", msg: `${profName(prof, d)} kesitinin orta noktası <0,0>`, preview: make };
  if (r.type === "cancel") return;
  setEntities((l) => [...l, ...make(r.type === "point" ? r.p : [0, 0])]);
  setState({ zoomFit2d: Date.now() });
}, { alias: ["PROFILKESIT"] });

// ---------- plates ----------
register("ENDCAP", function* () {
  const L = yield* pick("Kapatılacak profil uçlarının yüzlerini seçin, sonra Enter", ["face"], { multi: true });
  if (!L) return;
  if (L.some((q) => !q.flat)) return log("Kapak için düz uç yüzleri seçin", "err");
  const t = yield* number("Kapak kalınlığı", 3);
  if (t > 0) addFeature("endcap", { refs: L.map((q) => q.ref), t }, freeName("Kapak"));
}, { alias: ["UCKAPAGI", "KAPAK"], mode: "3d" });
register("BASEPLATE", function* () {
  const L = yield* pick("Levha konacak profil uçlarının yüzlerini seçin, sonra Enter", ["face"], { multi: true });
  if (!L) return;
  if (L.some((q) => !q.flat)) return log("Düz uç yüzleri seçin", "err");
  const w = yield* number("Levhanın eni", 200), h = w > 0 ? yield* number("Boyu", w) : 0, t = h > 0 ? yield* number("Kalınlığı", 10) : 0, d = t > 0 ? yield* number("Cıvata deliği çapı (0: deliksiz)", 18) : null;
  if (d == null || d < 0) return;
  const e = +Math.min(Math.max(1.5 * d, 0.15 * Math.min(w, h)), Math.min(w, h) / 2).toFixed(1);
  addFeature("baseplate", { refs: L.map((q) => q.ref), w, h, t, d, nx: 2, ny: 2, ex: e || 35, ey: e || 35, inside: 0 }, freeName("Levha"));
}, { alias: ["BAGLANTILEVHASI", "TABANLEVHASI", "ENDPLATE"], mode: "3d" });
register("GUSSET", function* () {
  const L = yield* pick("Köşeyi yapan iki düz yüzü seçin, sonra Enter", ["face"], { multi: true });
  if (!L) return;
  if (L.length !== 2 || L.some((q) => !q.flat)) return log("Berkitme için iki düz yüz seçin", "err");
  const a = yield* number("Kenar boyu", 50);
  if (!(a > 0)) return;
  const t = yield* number("Levha kalınlığı", 6);
  if (t > 0) addFeature("gusset", { refs: L.map((q) => q.ref), a, b: a, t }, freeName("Berkitme"));
}, { alias: ["BERKITME"], mode: "3d" });

// ---------- cut list ----------
// Members alike in section, length and ends counted together: [{ name, l, a0, a1, n, mass }]; mass in g of all, when known
export function cutRows(bodies, mats = {}, d = null) {
  const rows = new Map();
  for (const b of bodies) if (b.cut) {
    const [a0, a1] = [b.cut.a0, b.cut.a1].map((a) => Math.round(a * 10) / 10).sort((x, y) => y - x), l = Math.round(b.cut.l * 10) / 10, k = [b.cut.name, l, a0, a1].join("|"), q = rows.get(k) || { name: b.cut.name, l, a0, a1, n: 0, mass: 0 }, m = densityOf(d, mats[b.src] || mats[String(b.src || b.id).split(".")[0]]);
    q.n++; q.mass = m == null || q.mass == null ? null : q.mass + (b.volume * m) / 1000;
    rows.set(k, q);
  }
  return [...rows.values()].sort((p, q) => p.name.localeCompare(q.name, "tr", { numeric: true }) || q.l - p.l);
}
register("CUTLIST", function* () {
  const L = cutRows(getState().bodies, doc().mats, doc());
  if (!L.length) return log("Modelde profil yok. PROFIL ile ekleyin", "warn");
  const ends = (r) => (r.a0 || r.a1 ? `${fmt(r.a0, 1)}° / ${fmt(r.a1, 1)}°` : "düz");
  L.forEach((r, i) => log(`${i + 1}. ${r.name}: ${r.n} adet, boy ${fmt(r.l, 1)} mm, uçlar ${ends(r)}`, "result"));
  for (const n of new Set(L.map((r) => r.name))) log(`${n}: toplam ${fmt(L.filter((r) => r.name === n).reduce((s, r) => s + r.l * r.n, 0) / 1000, 3)} m`, "result");
  const r = yield { kind: "text", msg: "Çizime tablo olarak konsun mu? [Evet/Hayır] <Hayır>" };
  if (r.type === "cancel" || !/^e/i.test(r.s || "")) return;
  setState({ mode: "2d", ribbon: "giris", area: "2d" });
  const cells = [["Poz", "Adet", "Profil", "Boy (mm)", "Uç açıları", "Kütle (kg)"], ...L.map((q, i) => [String(i + 1), String(q.n), q.name, fmt(q.l, 1), ends(q), q.mass == null ? "" : fmt(q.mass / 1000, 2)])], h = doc().settings.textH;
  const make = (p) => ({ id: uid(), type: "table", anno: true, p, rows: cells.length, cols: 6, cw: 30, cws: [12, 14, 48, 28, 32, 26], rh: h * 2.8, h, cells, layer: doc().currentLayer, color: "BYLAYER" });
  const at = yield { kind: "point", msg: "Tablonun sol üst köşesi", preview: (c) => [make(c)] };
  if (at.type === "point") setEntities((l) => [...l, make(at.p)]);
}, { alias: ["KESIMLISTESI", "WELDMENTCUTLIST"] });
