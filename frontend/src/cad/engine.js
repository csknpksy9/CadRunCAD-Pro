// Command runner: drives generator-based commands with prompts from the command line, canvas and 3D view.
import { getState, setState, log, undo, redo, runtime } from "./store";
import { add, polar, rad, dist, norm, sub, mul } from "./geom";

const registry = {};
const aliases = {};
export function register(name, fn, opts = {}) {
  registry[name] = { fn, ...opts };
  (opts.alias || []).forEach((a) => (aliases[a] = name));
}
export const commandNames = () => Object.keys(registry);

let gen = null, current = null, lastCmd = null;
export const lastPoint = { p: [0, 0] };
let firstSelect = false;

export function resolveName(raw) {
  const n = String(raw).trim().toUpperCase().replace(/^[_.'-]+/, "");
  return registry[n] ? n : aliases[n] || null;
}

export function run(raw) {
  const name = resolveName(raw);
  if (!name) { log(`Bilinmeyen komut: "${raw}". YARDIM yazın.`, "err"); return; }
  if (gen) cancel(true);
  const cmd = registry[name];
  lastCmd = name;
  log(`Komut: ${name}`, "cmd");
  if (cmd.mode && getState().mode !== cmd.mode) setState({ mode: cmd.mode, ribbon: cmd.mode === "3d" ? "3b" : getState().ribbon });
  const g = cmd.fn(api);
  if (!g || typeof g.next !== "function") return;
  gen = g;
  current = name;
  firstSelect = true;
  setState({ activeCmd: name });
  step(undefined);
}

function step(value) {
  try {
    const r = gen.next(value);
    if (r.done) return finish();
    const pr = r.value;
    if (pr.kind === "select" && firstSelect && getState().selection.length && !pr.fresh) {
      firstSelect = false;
      const ids = getState().selection;
      log(`${ids.length} nesne seçili`, "info");
      return step({ type: "select", ids });
    }
    if (pr.kind === "select") firstSelect = false;
    if (["body", "bodies", "point3d"].includes(pr.kind) && getState().mode !== "3d") setState({ mode: "3d", ribbon: "3b" });
    if (pr.kind === "select" && pr.need2d && getState().mode !== "2d" && !pr.allow3d) setState({ mode: "2d" });
    setState({ prompt: pr, ...(pr.kind === "select" ? { selection: [] } : {}) });
  } catch (e) {
    log(`Hata: ${e.message}`, "err");
    console.error(e);
    finish();
  }
}

function finish() {
  gen = null;
  current = null;
  setState({ prompt: null, activeCmd: null, preview: null });
}

export function cancel(silent) {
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
  step(value);
}

const NUM = "[-+]?(?:\\d+\\.?\\d*|\\.\\d+)(?:e[-+]?\\d+)?";
const reXY = new RegExp(`^(@)?(${NUM}),(${NUM})(?:,(${NUM}))?$`, "i");
const rePolar = new RegExp(`^(@)?(${NUM})<(${NUM})$`, "i");
const reNum = new RegExp(`^${NUM}$`, "i");

export function parsePointText(t, base) {
  const m = t.match(reXY);
  if (m) {
    const v = [+m[2], +m[3]], z = m[4] != null ? +m[4] : null;
    return { p: m[1] ? add(base || lastPoint.p, v) : v, z };
  }
  const q = t.match(rePolar);
  if (q) {
    const p = polar([0, 0], +q[2], rad(+q[3]));
    return { p: q[1] ? add(base || lastPoint.p, p) : p, z: null };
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
  if (!t) return respond({ type: "enter" });
  if (pr.kind === "number" || (pr.kind === "dist" && !pr.base)) t = t.replace(/^([-+]?\d*),(\d+)$/, "$1.$2");
  const opt = (pr.options || []).find((o) => o.key.toUpperCase() === t.toUpperCase() || o.label.toUpperCase() === t.toUpperCase());
  if (opt) return respond({ type: "keyword", key: opt.key });
  // where an angle or radius may be typed, a plain number is that value and not a distance towards the cursor
  if (pr.acceptNumber && reNum.test(t)) return respond({ type: "number", v: +t });
  if (pr.kind === "point" || pr.kind === "point3d") {
    const pt = parsePointText(t, pr.base);
    if (pt) return respond(pr.kind === "point3d" ? { type: "point3d", p: [...pt.p, pt.z ?? 0] } : { type: "point", p: pt.p });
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
export const api = {
  log,
  get state() { return getState(); },
  setPreview: (fn) => setState({ preview: fn }),
};

register("U", () => { if (!undo()) log("Geri alınacak işlem yok", "warn"); }, { alias: ["UNDO", "GERIAL"] });
register("REDO", () => { if (!redo()) log("Yinelenecek işlem yok", "warn"); }, { alias: ["YINELE"] });
