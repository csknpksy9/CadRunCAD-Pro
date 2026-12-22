// Associative dimensions and hatches. Each dimension remembers which entity points it measures and follows them on every edit.
import { boundaryAt } from "./modify";
import { polySegs, bbox, samplePts, snapPoints, dist, add, sub, polar, ang } from "./geom";
import { linearDir } from "./dims";

const SOURCES = new Set(["line", "polyline", "circle", "arc", "ellipse", "spline", "point", "insert", "table"]);
const KEYS = { linear: ["p1", "p2"], aligned: ["p1", "p2"], angular: ["c", "p1", "p2"] };
// The circle or arc a radial dimension measures; pc is the piece number on a polyline.
const round = (e, pc) => (pc == null ? e : e && polySegs(e)[pc]);
const same = (a, b) => dist(a, b) < 1e-6;
const at = (e, i) => snapPoints(e)[i]?.p;

export function findRefs(d, ents) {
  if (d.r != null && d.c) {
    const s = ents.find((e) => (e.type === "circle" || e.type === "arc") && same(e.c, d.c) && Math.abs(e.r - d.r) < 1e-6 && (d.kind !== "arclen" || (e.type === "arc" && same(polar(e.c, e.r, e.a0), polar(d.c, d.r, d.a0)))));
    if (s) return { src: s.id };
    for (const e of ents) if (e.type === "polyline" && e.bulges) {
      const pc = polySegs(e).findIndex((q) => q.t === "arc" && same(q.c, d.c) && Math.abs(q.r - d.r) < 1e-6);
      if (pc >= 0) return { src: e.id, pc };
    }
    return {};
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
    const s = round(next.get(ref.src), ref.pc), o = next.get(ref.src) === prev.get(ref.src) ? s : round(prev.get(ref.src), ref.pc);
    if (!s || s.r == null) return { ...d, ref: {} };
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
    const a = at(o, i), pts = snapPoints(s);
    let b = pts[i]?.p;
    if (!a || !same(a, prevDim[k])) continue;
    if (pts.length !== snapPoints(o).length) {
      // the entity gained or lost corners: stay on the same point if it still exists, otherwise let go
      const j = pts.findIndex((q) => same(q.p, a));
      lost = { ...(lost || ref) };
      if (j < 0) { delete lost[k]; continue; }
      lost[k] = [id, j]; b = pts[j].p;
    }
    if (!b) continue;
    moved = add(moved, sub(b, d[k]));
    n[k] = b;
  }
  if (lost) n.ref = lost;
  if (cnt) n.off = add(d.off, [moved[0] / cnt, moved[1] / cnt]);
  return n;
}

// Dimensions on an enlarged detail view show the real size.
const scaleOf = (d, map) => {
  const id = d.ref.src || Object.values(d.ref)[0]?.[0], vs = map.get(id)?.vs;
  return vs ? { ...d, vs } : d;
};
export const previewDim = (d, ents) => scaleOf({ ...d, ref: findRefs(d, ents) }, new Map(ents.map((e) => [e.id, e])));

// A hatch is recomputed from the entities that bounded it when any of them changes.
function followHatch(h, prev, next, fresh) {
  const p = prev.get(h.id);
  if (!p) {
    // a new or copied hatch: keep the link only to a boundary that really encloses it
    const pool = h.bnd.map((id) => next.get(id)).filter(Boolean), fits = (r) => r && same(r.loops[0][0], h.loops[0][0]);
    if (fits(boundaryAt(h.seed, pool))) return h;
    const r = boundaryAt(h.seed, fresh());
    return { ...h, bnd: fits(r) ? r.ids : undefined };
  }
  if (h.bnd.every((id) => next.get(id) === prev.get(id))) return h;
  const src = h.bnd.map((id) => next.get(id)).filter(Boolean);
  if (!src.length) return { ...h, bnd: undefined };
  const box = (l) => bbox(l.flatMap(samplePts)), mid = (b) => [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
  const d = sub(mid(box(src)), mid(box(h.bnd.map((id) => prev.get(id)).filter(Boolean))));
  // try the seed where it is (it may have moved along), then shifted with the boundary
  const old = boundaryAt(h.seed, src), seed = p !== h ? h.seed : add(h.seed, d), r = boundaryAt(seed, src) || old;
  return r ? { ...h, seed: boundaryAt(seed, src) ? seed : h.seed, loops: r.loops, bnd: r.ids } : { ...h, bnd: undefined };
}

export function syncDims(prevEnts, ents) {
  if (prevEnts === ents || !ents.some((e) => e.type === "dim" || e.bnd)) return ents;
  const prev = new Map(prevEnts.map((e) => [e.id, e])), next = new Map(ents.map((e) => [e.id, e]));
  return ents.map((e) => {
    if (e.type === "hatch" && e.bnd) return followHatch(e, prev, next, () => ents.filter((x) => !prev.has(x.id)));
    if (e.type !== "dim") return e;
    const p = prev.get(e.id);
    let d = e;
    if (d.kind === "linear" && d.rotated == null) d = { ...d, rotated: linearDir(d)[0] ? "h" : "v" };
    if (!p) return scaleOf({ ...d, ref: findRefs(d, ents) }, next);
    if (!d.ref) d = { ...d, ref: findRefs(p, prevEnts) };
    return Object.keys(d.ref).length ? follow(d, p, prev, next) : d;
  });
}
