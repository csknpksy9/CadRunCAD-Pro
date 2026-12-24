// Reference planes of every kind, and sketches at an angle.
import { register } from "./engine";
import { getState, setState, log } from "./store";
import { addFeature } from "./commands3d";
import { newSketch, closeSketch, pick } from "./commandsSketch";
import { calc } from "./calc";
import { fromFrame, toFrame } from "./solid";
import { besideFrame, flatOf, kindFor, lineOf, planeParams, roleOf, tangentFrame, tiltedFrame } from "./planes";

const POINT = ["pt", "corner"], CURVE = ["edge", "path"], AXES = ["X", "Y", "Z"].map((k) => ({ key: k, label: `${k} ekseni` }));
const axisPick = (k) => ({ ref: { axis: k } });

// A value typed while the plane it gives is seen in the model
function* value(msg, def, at) {
  const show = (v) => setState({ plane3d: at(v) || null });
  show(def);
  const r = yield { kind: "number", msg: `${msg} <${def}>`, live: (t) => { const v = t.trim() ? calc(t.trim().replace(/^=/, "")) : def; if (v != null) show(v); } };
  setState({ plane3d: null });
  return r.type === "number" ? r.v : r.type === "enter" ? def : null;
}
// The middle of the model, dropped onto a plane: where its buttons stand
const spotOn = (F) => {
  const B = getState().bodies, c = B.length ? [0, 1, 2].map((i) => (Math.min(...B.map((b) => b.bbox[i])) + Math.max(...B.map((b) => b.bbox[i + 3]))) / 2) : [0, 0, 0], [u, v] = toFrame(F, c);
  return fromFrame(F, u, v);
};
// The new plane stays selected, so that a sketch can start on it at once
function made(params, F, picks) {
  const f = addFeature("plane", params);
  setState((s) => ({ ...(F ? { frames: { ...s.frames, [f.id]: F } } : {}), pick3d: [{ ref: { plane: f.id }, flat: true, p: F ? spotOn(F) : picks.map((q) => q.p || q.ref.p).find(Boolean) || [0, 0, 0] }] }));
  return f;
}
// Asks for the value that a kind needs and makes the plane
function* finish(kind, picks) {
  const s = getState(), of = (role) => picks.find((q) => roleOf(q) === role), base = of("flat") && flatOf(of("flat"), s), p = planeParams(kind, picks);
  if (kind === "offset") {
    const d = yield* value("Uzaklık", 20, (v) => base && besideFrame(base, v));
    return d == null ? null : made({ ...p, d }, base && besideFrame(base, d), picks);
  }
  if (kind === "angle") {
    const A = lineOf(of("line"), s), at = (v) => base && A && tiltedFrame(base, A, v), angle = yield* value("Açı° (eksi değer öbür yöne yatırır)", 45, at);
    return angle == null ? null : made({ ...p, angle }, at(angle), picks);
  }
  if (kind === "tangent") {
    const at = (v) => tangentFrame(of("round"), base, v), angle = base ? yield* value("Dayanağa göre açı° (0: paralel, 180: silindirin öbür yanı)", 0, at) : 0;
    return angle == null ? null : made({ ...p, angle }, at(angle), picks);
  }
  return made(p, null, picks);
}

// What was selected before the command, when all of it can carry a plane
const before = () => { const L = getState().pick3d.filter((q) => roleOf(q)); return L.length === getState().pick3d.length && L.length <= 3 ? L : []; };
// Takes the first fitting thing out of what was selected before, or asks for it
function* need(have, roles, msg, accept, o = {}) {
  const i = have.findIndex((q) => roles.includes(roleOf(q)));
  if (i >= 0) return have.splice(i, 1)[0];
  const q = yield* pick(msg, accept, { fresh: true, ...o });
  return typeof q === "string" ? axisPick(q) : q;
}
const KINDS = {
  *offset(have) { const a = yield* need(have, ["flat"], "Dayanak düzlemi veya düz yüzü seçin", ["plane"]); return a && [a]; },
  *angle(have) {
    const a = yield* need(have, ["flat"], "Dayanak düzlemi veya düz yüzü seçin", ["plane"]);
    const b = a && (yield* need(have, ["line"], "Düzlemin etrafında döneceği kenarı, çizgiyi veya ekseni seçin", ["line"], { options: AXES }));
    return b && [a, b];
  },
  *points(have) {
    const L = have.filter((q) => roleOf(q) === "point");
    while (L.length < 3) { const q = yield* pick(`${L.length + 1}. noktayı seçin (köşe veya referans noktası)`, POINT, { fresh: true }); if (!q) return null; L.push(q); }
    return L;
  },
  *parallel(have) {
    const a = yield* need(have, ["flat"], "Paralel olacağı düzlemi veya düz yüzü seçin", ["plane"]), b = a && (yield* need(have, ["point"], "Geçeceği köşeyi veya noktayı seçin", POINT));
    return b && [a, b];
  },
  *normal(have) { const a = yield* need(have, ["curve", "line"], "Dik olacağı kenarı veya eğriyi seçin", CURVE); return a && [a]; },
  *tangent(have) { const a = yield* need(have, ["round"], "Silindirik veya konik yüzü seçin", ["round"]); return a && [a]; },
  *mid(have) {
    const a = yield* need(have, ["flat"], "Birinci yüzü seçin", ["plane"]), b = a && (yield* need(have, ["flat"], "İkinci yüzü seçin", ["plane"]));
    return b && [a, b];
  },
};
// What else a first pick may be joined with. A plane square to a curve asks where on it, one on a cylinder which way it faces.
function* rest(kind, picks) {
  if (kind === "normal" && picks.length === 1) {
    const r = yield { kind: "pick", fresh: true, acceptNumber: true, accept: POINT, msg: "Geçeceği noktayı seçin veya eğri boyunca yerini yüzde olarak yazın (0: başı, 100: sonu) <0>" };
    if (r.type === "cancel") return null;
    return r.type === "pick" ? made(planeParams(kind, [...picks, r.picks[0]]), null, picks) : made({ ...planeParams(kind, picks), t: r.type === "number" ? r.v : 0 }, null, picks);
  }
  if (kind === "tangent" && picks.length === 1) {
    const r = yield { kind: "pick", fresh: true, accept: ["plane"], msg: "Yönünü verecek düzlemi veya yüzü seçin <tıklanan yerde teğet>" };
    if (r.type === "cancel") return null;
    if (r.type === "pick") picks = [...picks, r.picks[0]];
  }
  return yield* finish(kind, picks);
}
function* ofKind(kind) {
  const L = yield* KINDS[kind](before());
  return L ? yield* rest(kind, L) : null;
}

const ALL = [...POINT, "line", ...CURVE, "plane", "round"];
const CHOICES = [["A", "Açılı", "angle"], ["3", "Üç noktadan", "points"], ["P", "Noktadan paralel", "parallel"], ["N", "Eğriye dik", "normal"], ["T", "Silindire teğet", "tangent"], ["O", "İki yüzün ortası", "mid"]];
// One command for all: the kind follows from what is picked
register("PLANE", function* () {
  const picks = before();
  for (let asked = false; ; asked = true) {
    const roles = picks.map(roleOf), only = picks.length === 1 && roles[0], kind = kindFor(picks), F = only === "flat" && flatOf(picks[0], getState());
    if (picks.length >= 3 && !kind) return log("Bu seçimlerden düzlem oluşmuyor. Üç nokta, ya da bir yüz ile bir kenar seçin.", "warn");
    if (picks.length > 1 && kind) return void (yield* rest(kind, picks));
    if (picks.length === 2 && roles.some((r) => r !== "point")) return log("Bu iki seçimden düzlem oluşmuyor. Bir yüzle kenar, nokta, silindir veya ikinci bir yüz seçin.", "warn");
    const show = (v) => setState({ plane3d: F ? besideFrame(F, v) : null });
    if (F) show(20);
    const r = yield { kind: "pick", fresh: true, acceptNumber: only === "flat" || only === "curve",
      msg: !picks.length ? "Yüz, düzlem, kenar, nokta veya silindir seçin" : only === "flat" ? "Uzaklığı yazın <20>; açılı için kenar, paralel için nokta, orta için ikinci yüz seçin" : only === "line" ? "Açılı için yüz veya düzlem, ya da nokta veya ikinci çizgi seçin <kenara dik>" : only === "curve" ? "Geçeceği noktayı seçin veya eğri boyunca yerini yüzde olarak yazın <0>" : only === "round" ? "Yönünü verecek düzlemi veya yüzü seçin <tıklanan yerde teğet>" : picks.length === 2 ? "Üçüncü noktayı seçin" : "İkinci noktayı, ya da kenar, eğri veya düzlem seçin",
      accept: !picks.length ? ALL : only === "flat" ? [...POINT, "line", "round", "plane"] : only === "line" ? [...POINT, "line", "plane"] : only === "curve" || picks.length === 2 ? POINT : only === "round" ? ["plane"] : [...POINT, "line", ...CURVE, "plane"],
      ...(!picks.length && !asked ? { options: CHOICES.map(([key, label]) => ({ key, label })) } : only === "flat" ? { options: [{ key: "A", label: "Açılı" }] } : {}),
      ...(F ? { live: (t) => { const v = t.trim() ? calc(t.trim()) : 20; if (v != null) show(v); } } : {}) };
    setState({ plane3d: null });
    if (r.type === "keyword") {
      const k = CHOICES.find((c) => c[0] === r.key)[2], L = yield* KINDS[k](picks);
      return void (L && (yield* rest(k, L)));
    }
    if (r.type === "pick" && r.picks.length) { picks.push(r.picks[0]); continue; }
    if (r.type !== "number" && r.type !== "enter") return;
    if (only === "flat") { const d = r.type === "number" ? r.v : 20; return void made({ ...planeParams("offset", picks), d }, F && besideFrame(F, d), picks); }
    if (only === "line" || only === "curve") return void made({ ...planeParams("normal", picks), t: r.type === "number" ? r.v : 0 }, null, picks);
    if (only === "round") return void (yield* finish("tangent", picks));
    return log("Düzlem için seçim yapılmadı", "warn");
  }
}, { alias: ["DUZLEM", "REFPLANE"], mode: "3d" });

for (const [name, kind, alias] of [["PLANEANGLE", "angle", "ACILIDUZLEM"], ["PLANEOFFSET", "offset", "UZAKTADUZLEM"], ["PLANE3P", "points", "UCNOKTADUZLEM"], ["PLANEPARALLEL", "parallel", "PARALELDUZLEM"], ["PLANENORMAL", "normal", "DIKDUZLEM"], ["PLANETANGENT", "tangent", "TEGETDUZLEM"], ["PLANEMID", "mid", "ORTADUZLEM"]])
  register(name, function* () { yield* ofKind(kind); }, { alias: [alias], mode: "3d" });

// A plane at an angle and a sketch on it, in one go
register("SKETCHANGLE", function* () {
  closeSketch();
  const f = yield* ofKind("angle");
  if (f) newSketch({ plane: f.id });
}, { alias: ["ACILITASLAK"], mode: "3d" });
