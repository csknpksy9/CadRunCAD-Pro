// Command runner: drives generator-based commands with prompts from the command line, canvas and 3D view.
import { getState, setState, log, undo, redo, runtime } from "./store";
import { add, polar, rad, dist, norm, sub, mul, mid } from "./geom";
import { calc } from "./calc";

const registry = {};
const aliases = {};
export function register(name, fn, opts = {}) {
  registry[name] = { fn, ...opts };
  (opts.alias || []).forEach((a) => (aliases[a] = name));
}
export const commandFn = (name) => registry[name].fn;
export const commandNames = () => Object.keys(registry);

let gen = null, current = null, lastCmd = null;
const stack = []; // commands waiting under a transparent one, a selection method or a point helper
export const lastPoint = { p: [0, 0] };
let firstSelect = false, firstPick = false;

export function resolveName(raw) {
  const n = String(raw).trim().toUpperCase().replace(/^[_.'-]+/, "");
  return registry[n] ? n : aliases[n] || null;
}

// Whether a thing picked in the 3D view is of a kind that a prompt asks for
export function fits(q, accept) {
  const r = q.ref || {};
  return accept.some((k) => (k === "corner" ? !!q.corner : k === "pt" ? !!r.pt || !!q.corner : k === "edge" ? !!r.e : k === "face" ? !!r.f : k === "round" ? !!r.f && !!q.round : k === "plane" ? !!(r.std || r.plane) || (!!r.f && !!q.flat) : k === "sketch" ? !!r.sketch && !r.line && !r.path : k === "path" ? !!r.sketch && !r.line : k === "area" ? !!r.area : k === "axis" ? !!(r.axis || r.ax || r.line || r.std || r.plane) || (!!r.e && q.shape !== "curve") || (!!r.f && (!!q.flat || !!q.round)) : k === "line" ? !!(r.axis || r.ax || r.line) || (!!r.e && q.shape === "line") || (!!r.f && !!q.round) : k === "feature" ? !!r.feature : false));
}
export function run(raw) {
  const name = resolveName(raw);
  if (!name) { log(`Bilinmeyen komut: "${raw}". YARDIM yazın.`, "err"); return; }
  const cmd = registry[name];
  if (gen && cmd.transparent) { log(`'${name}`, "cmd"); return nest(cmd.fn, name); }
  if (gen) cancel(true);
  lastCmd = name;
  if (getState().edit3d) setState({ edit3d: null });
  runtime.drawOn?.(name); // a shape drawn with a flat face selected goes onto that face
  runtime.ran?.(name);
  log(`Komut: ${name}`, "cmd");
  if (cmd.mode && getState().mode !== cmd.mode) setState({ mode: cmd.mode, ribbon: cmd.mode === "3d" ? "3b" : getState().ribbon });
  runtime.before = getState().doc.entities;
  const g = cmd.fn(api);
  if (!g || typeof g.next !== "function") return;
  gen = g;
  current = name;
  firstSelect = firstPick = true;
  setState({ activeCmd: name });
  step(undefined);
}

function step(value) {
  try {
    const r = gen.next(value);
    if (r.done) return finish(r.value);
    const pr = r.value;
    if (pr.kind === "select" && firstSelect && getState().selection.length && !pr.fresh) {
      firstSelect = false;
      const ids = getState().selection;
      log(`${ids.length} nesne seçili`, "info");
      return step({ type: "select", ids });
    }
    if (pr.kind === "select") firstSelect = false;
    if (pr.kind === "select") setState({ removing: false });
    if (pr.kind === "pick") { // what was picked in the model before the command counts, as it does for objects of the drawing
      const have = getState().pick3d.filter((q) => fits(q, pr.accept)), use = firstPick && !pr.fresh && have.length && have.length === getState().pick3d.length && (pr.multi || have.length === 1);
      firstPick = false;
      if (use) { log(`${have.length} seçim kullanıldı`, "info"); return step({ type: "pick", picks: have }); }
      setState({ pick3d: pr.start || [], hover3d: null });
    }
    if (["body", "bodies", "point3d", "place3d", "pmi", "pick"].includes(pr.kind) && getState().mode !== "3d") setState({ mode: "3d", ribbon: "3b" });
    if (pr.kind === "select" && pr.need2d && getState().mode !== "2d" && !pr.allow3d) setState({ mode: "2d" });
    setState({ prompt: pr, ...(pr.kind === "select" ? { selection: [] } : {}) });
  } catch (e) {
    log(`Hata: ${e.message}`, "err");
    console.error(e);
    finish();
  }
}

// Runs a helper inside the active command; `done` turns its return value into the answer for the waiting prompt.
export function nest(fn, name = current, done = null) {
  const pr = getState().prompt;
  stack.push({ gen, current, prompt: pr, done });
  const g = fn(api);
  gen = g && typeof g.next === "function" ? g : (function* () {})();
  current = name;
  step(undefined);
}

function finish(value) {
  const top = stack.pop();
  if (top) {
    gen = top.gen; current = top.current;
    setState({ prompt: top.prompt, activeCmd: current, snapOnce: null });
    if (top.done && value !== undefined) top.done(value);
    return;
  }
  const name = current;
  gen = null;
  current = null;
  setState({ prompt: null, activeCmd: null, preview: null, removing: false, hover3d: null, cells: null, drag3d: null, draft3d: null, plane3d: null });
  runtime.finished?.(name);
}

export function cancel(silent) {
  if (!silent) runtime.view2d?.dropWindow?.();
  if (stack.length && !silent) { try { gen.return(); } catch (e) { /* closing generator */ } return finish(); }
  while (stack.length) { try { gen.return(); } catch (e) { /* closing generator */ } gen = stack.pop().gen; }
  setState({ snapOnce: null, angleLock: null });
  if (gen) {
    try { gen.return(); } catch (e) { /* closing generator */ }
    if (!silent) log("*İptal*", "warn");
  }
  finish();
  if (!silent) setState({ selection: [] });
}

export const isActive = () => !!gen;
export const activeName = () => current;

export function respond(value) {
  if (!gen) return;
  if (value?.type === "point") lastPoint.p = value.p;
  if (value?.type === "select" && value.ids.length) runtime.lastSelection = value.ids;
  if (getState().snapOnce || getState().angleLock != null) setState({ snapOnce: null, angleLock: null });
  step(value);
}

const NUM = "[-+]?(?:\\d+\\.?\\d*|\\.\\d+)(?:e[-+]?\\d+)?";
const reXY = new RegExp(`^(@)?(${NUM}),(${NUM})(?:,(${NUM}))?$`, "i");
const rePolar = new RegExp(`^(@)?(${NUM})<(${NUM})$`, "i");
const reNum = new RegExp(`^${NUM}$`, "i");
// The user coordinate system: typed coordinates are read in it, everything is stored in world coordinates.
export const ucs = () => getState().doc.ucs || { o: [0, 0], a: 0 };
export const ucsDir = (v) => { const { a } = ucs(); return a ? [v[0] * Math.cos(a) - v[1] * Math.sin(a), v[0] * Math.sin(a) + v[1] * Math.cos(a)] : v; };
export const fromUcs = (p) => add(ucs().o, ucsDir(p));
export const toUcs = (p) => { const { o, a } = ucs(), d = sub(p, o); return a ? [d[0] * Math.cos(a) + d[1] * Math.sin(a), -d[0] * Math.sin(a) + d[1] * Math.cos(a)] : d; };

export function parsePointText(t, base) {
  if (t[0] === "#") t = t.slice(1);
  const m = t.match(reXY);
  if (m) {
    const v = [+m[2], +m[3]], z = m[4] != null ? +m[4] : null;
    return { p: m[1] ? add(base || lastPoint.p, ucsDir(v)) : fromUcs(v), z };
  }
  const q = t.match(rePolar);
  if (q) {
    const p = polar([0, 0], +q[2], rad(+q[3]));
    return { p: q[1] ? add(base || lastPoint.p, ucsDir(p)) : fromUcs(p), z: null };
  }
  return null;
}

// Text typed into the command line while a prompt is active (or a new command when idle).
export function submitText(raw) {
  let t = raw.trim();
  const pr = getState().prompt;
  if (!gen || !pr) {
    if (!t) { if (lastCmd) run(lastCmd); return; }
    return run(t);
  }
  log(`${pr.msg}: ${t}`, "echo");
  if (pr.kind === "text") return respond({ type: "text", s: raw });
  if (!t && pr.kind === "select") return respond({ type: "select", ids: getState().selection, win: getState().selWin });
  if (!t && pr.kind === "pick" && getState().pick3d.length) return respond({ type: "pick", picks: getState().pick3d });
  if (!t) return respond({ type: "enter" });
  if (pr.kind === "number" || (pr.kind === "dist" && !pr.base) || (pr.kind === "pick" && pr.acceptNumber)) t = t.replace(/^([-+]?\d*),(\d+)$/, "$1.$2");
  const opt = (pr.options || []).find((o) => o.key.toUpperCase() === t.toUpperCase() || o.label.toUpperCase() === t.toUpperCase());
  if (opt) return respond({ type: "keyword", key: opt.key });
  if (/^['_]/.test(t) && resolveName(t) && registry[resolveName(t)].transparent) return run(t);
  if (pr.kind === "select" && selectBy(t.toUpperCase())) return;
  if (["point", "dist"].includes(pr.kind) && pointHelper(t.toUpperCase(), pr)) return;
  if (["number", "dist", "point"].includes(pr.kind) && /^=/.test(t)) { const v = calc(t.slice(1)); if (v == null) return log("Hesap anlaşılamadı", "err"); t = String(+v.toFixed(10)); }
  // where an angle or radius may be typed, a plain number is that value and not a distance towards the cursor
  if (pr.acceptNumber && reNum.test(t)) return respond({ type: "number", v: +t });
  if (pr.kind === "point3d" && pr.base3) { // along an axis, or from the last point
    const m = t.match(/^([XYZ])\s*([-+]?\d*\.?\d+)$/i), d = t.match(/^@\s*([-+]?\d*\.?\d+)\s*,\s*([-+]?\d*\.?\d+)\s*,\s*([-+]?\d*\.?\d+)$/), v = m ? ["X", "Y", "Z"].map((k) => (k === m[1].toUpperCase() ? +m[2] : 0)) : d && [+d[1], +d[2], +d[3]];
    if (v) return respond({ type: "point3d", p: pr.base3.map((q, i) => q + v[i]) });
  }
  if (["point", "point3d", "place3d"].includes(pr.kind)) {
    const pt = parsePointText(t, pr.base);
    if (pt) return respond(pr.kind !== "point" ? { type: "point3d", p: [...pt.p, pt.z ?? 0] } : { type: "point", p: pt.p });
    if (reNum.test(t) && pr.base && pr.kind === "point") {
      const c = runtime.cursor;
      let d = norm(sub(c, pr.base));
      if (!d[0] && !d[1]) d = [1, 0];
      return respond({ type: "point", p: add(pr.base, mul(d, +t)) });
    }
  }
  if ((pr.kind === "number" || pr.kind === "dist") && reNum.test(t)) return respond({ type: "number", v: +t });
  if (pr.kind === "dist") { const pt = parsePointText(t, pr.base); if (pt && pr.base) return respond({ type: "number", v: dist(pt.p, pr.base) }); }
  if (pr.kind === "body" || pr.kind === "bodies") {
    const b = getState().doc.features.find((f) => (f.name || "").toUpperCase() === t.toUpperCase());
    if (b) return respond({ type: "body", id: b.id });
  }
  if (resolveName(t) && !reNum.test(t)) return run(t);
  log("Geçersiz giriş. Seçenekleri kullanın veya Esc ile iptal edin.", "err");
}

// helper API available to every command
// ---------- selecting by typed method ----------
const METHODS = { W: "W", WINDOW: "W", C: "C", CROSSING: "C", WP: "WP", WPOLYGON: "WP", CP: "CP", CPOLYGON: "CP", F: "F", FENCE: "F", ALL: "ALL", TUMU: "ALL", L: "L", LAST: "L", SON: "L", P: "P", PREVIOUS: "P", ONCEKI: "P", R: "R", REMOVE: "R", A: "A", ADD: "A" };
export const SELECT_HINT = "W pencere, C çapraz, WP/CP çokgen, F çit, ALL tümü, L son, P önceki, R çıkar, A ekle";
function selectBy(t) {
  const m = METHODS[t];
  if (!m) return false;
  const pick = runtime.pickBy, put = (ids) => {
    const s = getState(), n = s.removing ? s.selection.filter((i) => !ids.includes(i)) : [...new Set([...s.selection, ...ids])];
    setState({ selection: n });
    log(`${ids.length} nesne bulundu, toplam ${n.length}`);
  };
  if (m === "R" || m === "A") { setState({ removing: m === "R" }); log(m === "R" ? "Tıklanan nesneler seçimden çıkarılır (A: ekle)" : "Tıklanan nesneler seçime eklenir"); return true; }
  if (m === "ALL" || m === "L" || m === "P") {
    const all = pick("ALL"), prev = new Set(runtime.lastSelection || []);
    put(m === "ALL" ? all : m === "L" ? all.slice(-1) : all.filter((i) => prev.has(i)));
    return true;
  }
  nest(function* () {
    const a = yield { kind: "point", msg: m === "F" ? "Çitin ilk noktası" : "İlk köşe" };
    if (a.type !== "point") return undefined;
    const pts = [a.p], two = m === "W" || m === "C", rect = (c) => [a.p, [c[0], a.p[1]], c, [a.p[0], c[1]]];
    for (;;) {
      const r = yield { kind: "point", msg: two ? "Karşı köşe" : "Sonraki nokta (Enter ile bitir)", base: two ? undefined : pts[pts.length - 1], preview: (c) => [{ type: "polyline", ltype: "Dashed", closed: m !== "F", pts: two ? rect(c) : [...pts, c] }] };
      if (r.type === "point" && two) return { ids: pick(m, rect(r.p)), win: rect(r.p) };
      if (r.type === "point") pts.push(r.p); else break;
    }
    return pts.length > (m === "F" ? 1 : 2) ? { ids: pick(m, pts) } : undefined;
  }, current, ({ ids, win }) => { put(ids); if (win) setState({ selWin: [Math.min(win[0][0], win[2][0]), Math.min(win[0][1], win[2][1]), Math.max(win[0][0], win[2][0]), Math.max(win[0][1], win[2][1])] }); });
  return true;
}

// ---------- one-time snaps and point helpers ----------
const ONCE = { END: "end", ENDP: "end", MID: "mid", CEN: "cen", QUA: "quad", QUAD: "quad", INT: "int", PER: "perp", PERP: "perp", TAN: "tan", NEA: "near", NEAR: "near", NOD: "node", NODE: "node", INS: "ins", GCE: "gcen", GCEN: "gcen", EXT: "ext", PAR: "par", NON: "none", NONE: "none" };
function pointHelper(t, pr) {
  if (ONCE[t]) { setState({ snapOnce: ONCE[t] }); log(`Bir kez ${t} kenetlemesi`); return true; }
  const ang_ = t.match(new RegExp(`^<(${NUM})$`, "i"));
  if (ang_ && pr.base) { setState({ angleLock: rad(+ang_[1]) + ucs().a }); log(`Açı kilitlendi: ${ang_[1]}°`); return true; }
  const send = (p) => respond({ type: "point", p });
  if (t === "FROM" || t === "FRO") nest(function* () {
    const b = yield { kind: "point", msg: "Taban noktası" };
    if (b.type !== "point") return undefined;
    const o = yield { kind: "point", msg: "Uzaklık (@dx,dy veya nokta)", base: b.p };
    return o.type === "point" ? o.p : undefined;
  }, current, send);
  else if (["M2P", "MTP"].includes(t)) nest(function* () {
    const a = yield { kind: "point", msg: "Orta noktası alınacak ilk nokta" };
    if (a.type !== "point") return undefined;
    const b = yield { kind: "point", msg: "İkinci nokta", base: a.p };
    return b.type === "point" ? mid(a.p, b.p) : undefined;
  }, current, send);
  else return false;
  return true;
}

export const api = {
  log,
  get state() { return getState(); },
  setPreview: (fn) => setState({ preview: fn }),
};

register("U", () => { if (!undo()) log("Geri alınacak işlem yok", "warn"); }, { alias: ["UNDO", "GERIAL"] });
register("REDO", () => { if (!redo()) log("Yinelenecek işlem yok", "warn"); }, { alias: ["YINELE"] });
