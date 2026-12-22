// Associative dimensions: each dimension remembers which entity points it measures and follows them on every edit.
import { snapPoints, dist, add, sub, polar, ang } from "./geom";
import { linearDir } from "./dims";

const SOURCES = new Set(["line", "polyline", "circle", "arc", "ellipse", "spline", "point", "insert", "table"]);
const KEYS = { linear: ["p1", "p2"], aligned: ["p1", "p2"], angular: ["c", "p1", "p2"] };
const same = (a, b) => dist(a, b) < 1e-6;
const at = (e, i) => (i === "c" ? e.c : snapPoints(e)[i]?.p);

function findRefs(d, ents) {
  if (d.r != null && d.c) {
    const s = ents.find((e) => (e.type === "circle" || e.type === "arc") && same(e.c, d.c) && Math.abs(e.r - d.r) < 1e-6 && (d.kind !== "arclen" || (e.type === "arc" && same(polar(e.c, e.r, e.a0), polar(d.c, d.r, d.a0)))));
    return s ? { src: s.id } : {};
  }
  const ref = {}, keys = KEYS[d.kind] || [];
  for (const e of ents) {
    if (!SOURCES.has(e.type)) continue;
    const pts = snapPoints(e);
    for (const k of keys) {
      if (ref[k]) continue;
      const i = pts.findIndex((s) => same(s.p, d[k]));
      if (i >= 0) ref[k] = [e.id, i];
    }
    if (keys.every((k) => ref[k])) break;
  }
  // an angle follows its lines only when its vertex and both legs are tied to them
  return d.kind === "angular" && !keys.every((k) => ref[k]) ? {} : ref;
}

function follow(d, prevDim, prev, next) {
  const n = { ...d }, ref = d.ref;
  if (ref.src) {
    const s = next.get(ref.src), o = prev.get(ref.src);
    if (!s) return { ...d, ref: {} };
    if (s === o || !o || !same(o.c, prevDim.c) || Math.abs(o.r - prevDim.r) > 1e-6) return d;
    const dr = s.r - d.r;
    n.off = polar(s.c, Math.max(dist(d.off, d.c) + dr, 1e-6), ang(d.c, d.off));
    if (d.jog) n.jog = add(d.jog, sub(s.c, d.c));
    n.c = s.c; n.r = s.r;
    if (d.kind === "arclen") { n.a0 = s.a0; n.a1 = s.a1; }
    return n;
  }
  let moved = [0, 0], cnt = 0, lost = null;
  for (const [k, [id, i]] of Object.entries(ref)) {
    const s = next.get(id), o = prev.get(id);
    if (!s) { lost = { ...(lost || ref) }; delete lost[k]; continue; }
    cnt++;
    if (s === o || !o) continue;
    const a = at(o, i), b = at(s, i);
    if (!a || !b || !same(a, prevDim[k])) continue;
    moved = add(moved, sub(b, d[k]));
    n[k] = b;
  }
  if (lost) n.ref = lost;
  if (cnt) n.off = add(d.off, [moved[0] / cnt, moved[1] / cnt]);
  return n;
}

export function syncDims(prevEnts, ents) {
  if (prevEnts === ents || !ents.some((e) => e.type === "dim")) return ents;
  const prev = new Map(prevEnts.map((e) => [e.id, e])), next = new Map(ents.map((e) => [e.id, e]));
  return ents.map((e) => {
    if (e.type !== "dim") return e;
    const p = prev.get(e.id);
    let d = e;
    if (d.kind === "linear" && d.rotated == null) d = { ...d, rotated: linearDir(d)[0] ? "h" : "v" };
    if (!p) return { ...d, ref: findRefs(d, ents) };
    if (!d.ref) d = { ...d, ref: findRefs(p, prevEnts) };
    return Object.keys(d.ref).length ? follow(d, p, prev, next) : d;
  });
}
