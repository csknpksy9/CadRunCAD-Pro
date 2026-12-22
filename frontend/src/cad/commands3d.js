// 3D solid modeling commands: produce parametric features rebuilt by the OpenCASCADE backend.
import { register } from "./engine";
import { getState, setState, setFeatures, commit, log, tab3d } from "./store";
import { uid, dist, fmt } from "./geom";
import { profilesFrom } from "./modify";
import { SOLID, isSolid } from "./featuredefs";
import { isComp, moveComp } from "./placing";
import { motion } from "./mates";

const POS = [["x", "X", 0], ["y", "Y", 0], ["z", "Z", 0], ["rx", "Döndür X°", 0], ["ry", "Döndür Y°", 0], ["rz", "Döndür Z°", 0]];
export const FEATURES = {
  box: { label: "Kutu", params: [["l", "Uzunluk (X)", 50], ["w", "Genişlik (Y)", 40], ["h", "Yükseklik (Z)", 30]], pos: true },
  cylinder: { label: "Silindir", params: [["r", "Yarıçap", 20], ["h", "Yükseklik", 50]], pos: true },
  sphere: { label: "Küre", params: [["r", "Yarıçap", 25]], pos: true },
  cone: { label: "Koni", params: [["r1", "Taban yarıçapı", 25], ["r2", "Üst yarıçap", 0], ["h", "Yükseklik", 50]], pos: true },
  torus: { label: "Torus", params: [["R", "Ana yarıçap", 40], ["r", "Boru yarıçapı", 10]], pos: true },
  wedge: { label: "Kama", params: [["l", "Uzunluk (X)", 60], ["w", "Genişlik (Y)", 40], ["h", "Yükseklik (Z)", 30]], pos: true },
  extrude: { label: "Extrude", params: [["h", "Yükseklik", 20], ["z", "Taslak Z ofseti", 0], ["taper", "Eğim açısı°", 0], ["symmetric", "Simetrik (0/1)", 0], ["op", "İşlem (new/add/cut)", "new"]] },
  revolve: { label: "Revolve", params: [["angle", "Açı°", 360]] },
  fillet: { label: "Fillet", params: [["r", "Yarıçap", 2], ["edges", "Kenarlar (all, |Z, >Z, <Z)", "all"]], modifier: true },
  chamfer: { label: "Chamfer", params: [["d", "Mesafe", 2], ["edges", "Kenarlar (all, |Z, >Z, <Z)", "all"]], modifier: true },
  hole: { label: "Delik", params: [["d", "Çap", 10], ["depth", "Derinlik (0=boydan boya)", 0], ["x", "X", 0], ["y", "Y", 0], ["z", "Z", 0], ["nx", "Normal X", 0], ["ny", "Normal Y", 0], ["nz", "Normal Z", 1]], modifier: true },
  shell: { label: "Kabuk", params: [["t", "Et kalınlığı", 2], ["faces", "Açık yüz (>Z, <Z, >X...)", ">Z"]], modifier: true },
  boolean: { label: "Boolean", params: [["op", "İşlem (union/subtract/intersect)", "union"]], modifier: true },
  move: { label: "Taşı/Döndür", params: POS, modifier: true },
  mirror: { label: "Ayna", params: [["plane", "Düzlem (XY/YZ/XZ)", "YZ"], ["x", "Orijin X", 0], ["y", "Orijin Y", 0], ["z", "Orijin Z", 0]], modifier: true },
  pattern: { label: "Desen", params: [["kind", "Tür (linear/polar)", "linear"], ["count", "Adet", 3], ["dx", "ΔX", 60], ["dy", "ΔY", 0], ["dz", "ΔZ", 0], ["cx", "Merkez X", 0], ["cy", "Merkez Y", 0], ["angle", "Toplam açı°", 360]], modifier: true },
  imported: { label: "İçe aktarılan", params: [] },
  mesh: { label: "Mesh", params: [] },
};
export const labelOf = (f) => (isSolid(f) ? SOLID[f.type] : FEATURES[f.type])?.label || f.type;
export const paramsOf = (type) => [...(FEATURES[type]?.params || []), ...(FEATURES[type]?.pos ? POS : [])];

export function addFeature(type, params, name) {
  const feats = getState().doc.features;
  const label = labelOf({ type, params });
  let n = feats.filter((f) => f.type === type).length + 1;
  while (feats.some((f) => f.name === `${label}${n}`)) n++;
  let nm = name || `${label}${n}`;
  for (let k = 2; feats.some((f) => f.name === nm); k++) nm = `${name}_${k}`;
  const f = { id: uid("f"), type, name: nm, params, suppressed: false };
  // a new feature goes where the list is rolled back to
  const at = getState().doc.rollback, i = at ? feats.findIndex((q) => q.id === at) : -1;
  if (i < 0) setFeatures((l) => [...l, f]);
  else commit((d) => ({ ...d, rollback: f.id, features: [...d.features.slice(0, i + 1), f, ...d.features.slice(i + 1)] }));
  setState({ selectedFeature: f.id, selectedBody: null, pick3d: [], mode: "3d", ribbon: tab3d() });
  log(`${f.name} oluşturuldu`, "result");
  return f;
}

function* num(msg, def) {
  const r = yield { kind: "number", msg: `${msg} <${def}>` };
  if (r.type === "number") return r.v;
  if (r.type === "enter") return def;
  return null;
}
function* body(msg) {
  const r = yield { kind: "body", msg };
  if (r.type !== "body") return null;
  setState((s) => ({ hlBodies: [...(s.hlBodies || []), r.id] }));
  return r.id;
}
const clearHl = () => setState({ hlBodies: [] });

function* primitive(type) {
  const def = FEATURES[type];
  const r = yield { kind: "point3d", msg: `${def.label} taban noktası <0,0,0>` };
  if (r.type === "cancel") return;
  const p = r.type === "point3d" ? r.p : [0, 0, 0];
  const params = { x: p[0], y: p[1], z: p[2] };
  for (const [k, label, d] of def.params) {
    const v = yield* num(label, d);
    if (v == null) return;
    params[k] = v;
  }
  addFeature(type, params);
}
Object.entries({ box: ["BOX", "KUTU"], cylinder: ["CYLINDER", "CYL", "SILINDIR"], sphere: ["SPHERE", "KURE"], cone: ["CONE", "KONI"], torus: ["TORUS", "TOR"], wedge: ["WEDGE", "WE", "KAMA"] })
  .forEach(([t, [name, ...alias]]) => register(name, () => primitive(t), { alias, mode: "3d" }));

function* pickProfiles() {
  const r = yield { kind: "select", msg: "Kapalı profilleri seçin (2B nesneler)", allow3d: true, sketchOnly: true };
  if (r.type !== "select" || !r.ids.length) return null;
  const ents = r.ids.map((id) => getState().doc.entities.find((e) => e.id === id)).filter(Boolean);
  const { profiles, open } = profilesFrom(ents);
  if (open) log(`${open} açık zincir yok sayıldı (profil kapalı olmalı)`, "warn");
  if (!profiles.length) { log("Kapalı profil bulunamadı. Çizgileri JOIN ile birleştirin veya kapalı çoklu çizgi kullanın.", "err"); return null; }
  return { profiles, src: r.ids };
}

export function* extrudeDrawing() {
  const pr = yield* pickProfiles();
  if (!pr) return;
  const r = yield { kind: "dist", msg: "Extrude yüksekliği <20>", options: [{ key: "T", label: "Eğim" }] };
  let taper = 0, h = 20;
  if (r.type === "keyword") { taper = (yield* num("Eğim açısı°", 5)) ?? 0; h = (yield* num("Extrude yüksekliği", 20)) ?? 20; }
  else if (r.type === "number") h = r.v;
  else if (r.type !== "enter") return;
  addFeature("extrude", { h, z: 0, taper, symmetric: 0, op: "add", profiles: pr.profiles, src: pr.src, link: 1 });
  setState({ selection: [] });
}

export function* revolveDrawing() {
  const pr = yield* pickProfiles();
  if (!pr) return;
  const r = yield { kind: "point", msg: "Eksen başlangıç noktası veya [X ekseni / Y ekseni]", options: [{ key: "X", label: "X ekseni" }, { key: "Y", label: "Y ekseni" }] };
  let axis;
  if (r.type === "keyword") axis = r.key === "X" ? [[0, 0], [1, 0]] : [[0, 0], [0, 1]];
  else if (r.type === "point") {
    const q = yield { kind: "point", msg: "Eksen bitiş noktası", base: r.p, preview: (c) => [{ type: "line", p1: r.p, p2: c, ltype: "Center" }] };
    if (q.type !== "point" || dist(q.p, r.p) < 1e-9) return;
    axis = [r.p, q.p];
  } else return;
  const angle = yield* num("Döndürme açısı°", 360);
  if (angle == null) return;
  addFeature("revolve", { angle, axis, op: "add", profiles: pr.profiles, src: pr.src, link: 1 });
  setState({ selection: [] });
}

function* booleanCmd(op) {
  const target = yield* body(op === "subtract" ? "Çıkarılacağı (ana) gövdeyi seçin" : "Ana gövdeyi seçin");
  if (!target) return clearHl();
  const tools = [];
  for (;;) {
    const t = yield* body(`${op === "subtract" ? "Çıkarılacak" : "Eklenecek"} gövdeyi seçin (Enter ile bitir)`);
    if (!t) break;
    if (t !== target && !tools.includes(t)) tools.push(t);
  }
  clearHl();
  if (!tools.length) return log("Araç gövde seçilmedi", "warn");
  addFeature("boolean", { op, target, tools }, { union: "Birleşim", subtract: "Fark", intersect: "Kesişim" }[op] + (getState().doc.features.filter((f) => f.type === "boolean").length + 1));
}
register("UNION", () => booleanCmd("union"), { alias: ["UNI", "BIRLESIM"], mode: "3d" });
register("SUBTRACT", () => booleanCmd("subtract"), { alias: ["SU", "FARK"], mode: "3d" });
register("INTERSECT", () => booleanCmd("intersect"), { alias: ["IN", "KESISIM"], mode: "3d" });

register("PATTERN3D", function* () {
  const target = yield* body("Desenlenecek gövdeyi seçin");
  clearHl();
  if (!target) return;
  const k = yield { kind: "number", msg: "Tür [Doğrusal (D) / Dairesel (C)] <D>", options: [{ key: "D", label: "Doğrusal" }, { key: "C", label: "Dairesel" }] };
  const polar = k.type === "keyword" && k.key === "C";
  const count = yield* num("Adet", polar ? 6 : 3);
  if (count == null) return;
  if (polar) {
    const angle = yield* num("Toplam açı°", 360);
    addFeature("pattern", { target, kind: "polar", count, angle, cx: 0, cy: 0 });
  } else {
    const dx = yield* num("ΔX aralık", 60), dy = yield* num("ΔY aralık", 0);
    addFeature("pattern", { target, kind: "linear", count, dx, dy, dz: 0 });
  }
}, { alias: ["3DARRAY", "DESEN"], mode: "3d" });

register("MOVE3D", function* () {
  const target = yield* body("Taşınacak gövdeyi seçin");
  if (!target) return clearHl();
  const a = yield { kind: "point3d", msg: "Taban noktası <0,0,0>" };
  const pa = a.type === "point3d" ? a.p : [0, 0, 0];
  const b = yield { kind: "point3d", msg: "İkinci nokta (x,y,z yazabilirsiniz)" };
  clearHl();
  if (b.type !== "point3d") return;
  if (isComp(target)) return moveComp(target, motion([0, 0, 0], [0, 0, 0], [0, 1, 2].map((i) => b.p[i] - pa[i])));
  addFeature("move", { target, x: b.p[0] - pa[0], y: b.p[1] - pa[1], z: b.p[2] - pa[2], rx: 0, ry: 0, rz: 0 });
}, { alias: ["3DMOVE", "TASI3B"], mode: "3d" });

register("ROTATE3D", function* () {
  const target = yield* body("Döndürülecek gövdeyi seçin");
  clearHl();
  if (!target) return;
  const ax = yield { kind: "number", msg: "Eksen [X / Y / Z] <Z>", options: [{ key: "X", label: "X" }, { key: "Y", label: "Y" }, { key: "Z", label: "Z" }] };
  const k = ax.type === "keyword" ? ax.key.toLowerCase() : "z";
  const a = yield* num("Açı°", 90);
  if (a == null) return;
  if (isComp(target)) { const q = getState().bodies.find((x) => x.id === target).bbox, w = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] }[k].map((v) => (v * a * Math.PI) / 180); return moveComp(target, motion(w, [0, 1, 2].map((i) => (q[i] + q[i + 3]) / 2))); }
  addFeature("move", { target, x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, ["r" + k]: a });
}, { alias: ["3DROTATE", "DONDUR3B"], mode: "3d" });

register("MIRROR3D", function* () {
  const target = yield* body("Aynalanacak gövdeyi seçin");
  clearHl();
  if (!target) return;
  const p = yield { kind: "number", msg: "Düzlem [XY / YZ / XZ] <YZ>", options: [{ key: "XY", label: "XY" }, { key: "YZ", label: "YZ" }, { key: "XZ", label: "XZ" }] };
  addFeature("mirror", { target, plane: p.type === "keyword" ? p.key : "YZ", x: 0, y: 0, z: 0 });
}, { alias: ["3DMIRROR", "AYNA3B"], mode: "3d" });

register("MASSPROP", function* () {
  const id = yield* body("Gövdeyi seçin");
  clearHl();
  const b = getState().bodies.find((x) => x.id === id);
  if (!b) return;
  const [x0, y0, z0, x1, y1, z1] = b.bbox;
  log(`${b.name}: Hacim = ${fmt(b.volume, 2)} mm³, Yüzey alanı = ${fmt(b.area, 2)} mm², Sınır kutusu = ${fmt(x1 - x0, 2)} × ${fmt(y1 - y0, 2)} × ${fmt(z1 - z0, 2)}`, "result");
}, { alias: ["MP", "OZELLIK3B"], mode: "3d" });

// A closed triangle mesh becomes a real solid, so that it can be cut, drilled and joined
register("MESHTOSOLID", function* () {
  const all = getState().doc.features.filter((f) => f.type === "mesh" && !f.suppressed), sel = all.find((f) => f.id === getState().selectedFeature);
  if (!all.length) return log("Modelde mesh yok", "warn");
  let f = sel || (all.length === 1 ? all[0] : null);
  if (!f) { const id = yield* body("Katıya çevrilecek mesh'i seçin"); clearHl(); f = all.find((x) => x.id === id); }
  if (!f) return log("Seçilen gövde mesh değil", "warn");
  toSolid(f);
}, { alias: ["MESHSOLID", "KATIYACEVIR"], mode: "3d" });
async function toSolid(f) {
  const { default: axios } = await import("axios"), { API } = await import("./io");
  log(`${f.name} katıya çevriliyor...`); setState({ building: true });
  try {
    const { brep } = (await axios.post(`${API}/cad/solidify`, { positions: f.params.positions })).data;
    setFeatures((l) => l.map((x) => (x.id === f.id ? { ...x, type: "imported", params: { brep, format: f.params.format } } : x)));
    log(`${f.name} artık katı: kesilebilir, delinebilir, birleştirilebilir`, "result");
  } catch (e) { log(`${f.name}: ${e.response?.data?.detail || e.message}`, "err"); } finally { setState({ building: false }); }
}
