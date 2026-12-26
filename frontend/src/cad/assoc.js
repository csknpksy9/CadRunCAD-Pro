// Associative dimensions and hatches. Each dimension remembers which entity points it measures and follows them on every edit.
import { boundaryAt } from "./modify";
import { polySegs, bbox, samplePts, snapPoints, dist, add, sub, mul, dot, cross, norm, polar, ang } from "./geom";
import { linearDir } from "./dims";
import { aroundPoint, idMap } from "./lookup";

const SOURCES = new Set(["line", "polyline", "circle", "arc", "ellipse", "spline", "point", "insert", "table"]);
const KEYS = { linear: ["p1", "p2"], aligned: ["p1", "p2"], angular: ["c", "p1", "p2"] };
// The circle or arc a radial dimension measures; pc is the piece number on a polyline.
const round = (e, pc) => (pc == null ? e : e && polySegs(e)[pc]);
const same = (a, b) => dist(a, b) < 1e-6;
const at = (e, i) => snapPoints(e)[i]?.p;

const straight = (e, s) => { const q = e?.type === "line" ? e : e?.type === "polyline" ? polySegs(e)[s] : null; return q && q.t !== "arc" && !same(q.p1, q.p2) ? q : null; };
// The straight sides that end at p, as [object, number of the side]
const endingAt = (ents, p) => aroundPoint(ents, p, 1e-5).flatMap((e) => (e.type === "line" ? [0] : e.type === "polyline" ? polySegs(e).map((_, i) => i) : []).filter((i) => { const s = straight(e, i); return s && (same(s.p1, p) || same(s.p2, p)); }).map((i) => [e, i]));
const snapAt = (e, p) => snapPoints(e).findIndex((s) => same(s.p, p));
// Where the lines of an angle meet that share no corner. r = [id, { x: [side, other id, side of it] }]
export function crossing([id, { x: [i, id2, j] }], map) {
  const a = straight(map.get(id), i), b = straight(map.get(id2), j);
  if (!a || !b) return null;
  const u = sub(a.p2, a.p1), v = sub(b.p2, b.p1), k = cross(u, v);
  return Math.abs(k) < 1e-9 * Math.hypot(...u) * Math.hypot(...v) ? null : add(a.p1, mul(u, cross(sub(b.p1, a.p1), v) / k));
}
// The direction square to a side, as a dimension stores it
export function squareTo(e, i) {
  const s = straight(e, i);
  if (!s) return null;
  const t = Math.atan2(s.p2[0] - s.p1[0], s.p1[1] - s.p2[1]);
  return Math.abs(Math.sin(t)) < 1e-9 ? "h" : Math.abs(Math.cos(t)) < 1e-9 ? "v" : t;
}

export function findRefs(d, ents) {
  if (d.r != null && d.c) {
    const L = aroundPoint(ents, d.c, 1e-5), s = L.find((e) => (e.type === "circle" || e.type === "arc") && same(e.c, d.c) && Math.abs(e.r - d.r) < 1e-6 && (d.kind !== "arclen" || (e.type === "arc" && same(polar(e.c, e.r, e.a0), polar(d.c, d.r, d.a0)))));
    if (s) return { src: s.id };
    for (const e of L) if (e.type === "polyline" && e.bulges) {
      const pc = polySegs(e).findIndex((q) => q.t === "arc" && same(q.c, d.c) && Math.abs(q.r - d.r) < 1e-6);
      if (pc >= 0) return { src: e.id, pc };
    }
    return {};
  }
  const ref = {}, keys = KEYS[d.kind] || [];
  for (const k of keys) for (const e of aroundPoint(ents, d[k], 1e-5)) {
    if (!SOURCES.has(e.type)) continue;
    const i = snapPoints(e).findIndex((s) => same(s.p, d[k]));
    if (i >= 0) { ref[k] = [e.id, i]; break; }
  }
  if (d.kind === "angular" && !ref.c) {
    const leg = (p) => endingAt(ents, p).find(([e, i]) => { const s = straight(e, i); return !same(p, d.c) && Math.abs(cross(norm(sub(s.p2, s.p1)), norm(sub(p, d.c)))) < 1e-6; }), a = leg(d.p1), b = leg(d.p2);
    if (a && b) { ref.p1 = [a[0].id, snapAt(a[0], d.p1)]; ref.p2 = [b[0].id, snapAt(b[0], d.p2)]; ref.c = [a[0].id, { x: [a[1], b[0].id, b[1]] }]; }
  }
  // a distance measured square to a side turns with that side
  if (d.sq && d.kind === "linear") {
    const u = linearDir(d), q = endingAt(ents, d.p1).find(([e, i]) => { const s = straight(e, i); return Math.abs(dot(u, norm(sub(s.p2, s.p1)))) < 1e-6; });
    if (q) { ref.p1 = [q[0].id, snapAt(q[0], d.p1)]; ref.n = [q[0].id, { s: q[1] }]; }
  }
  // an angle follows its lines only when its vertex and both legs are tied to them
  return d.kind === "angular" && !keys.every((k) => ref[k]) ? {} : ref;
}

// The side of a polyline that lies on the piece g, also when it became shorter or longer. Returns its number or null.
export function sideOn(e, g) {
  const i = polySegs(e).findIndex((s) => {
    if (s.t !== g.t) return false;
    if (s.t === "arc") return same(s.c, g.c) && Math.abs(s.r - g.r) < 1e-6;
    const u = norm(sub(g.p2, g.p1)), a = dot(sub(s.p1, g.p1), u), b = dot(sub(s.p2, g.p1), u);
    return Math.abs(cross(u, sub(s.p1, g.p1))) < 1e-6 && Math.abs(cross(u, sub(s.p2, g.p1))) < 1e-6 && Math.max(a, b) > 1e-6 && Math.min(a, b) < dist(g.p1, g.p2) - 1e-6;
  });
  return i < 0 ? null : i;
}
// The two straight sides that met in a corner of o, as numbers on n, which lost that corner to a fillet or chamfer. null: there are none.
export function sidesAt(o, n, i) {
  const S = polySegs(o), k = o.pts.length, A = S[o.closed ? (i - 1 + k) % k : i - 1], B = S[i];
  if (A?.t !== "line" || B?.t !== "line") return null;
  const a = sideOn(n, A), b = sideOn(n, B);
  return a == null || b == null || a === b ? null : [a, b];
}
export const recut = (o, n) => o !== n && o?.type === "polyline" && n?.type === "polyline" && o.pts.length !== n.pts.length;

// Corners and sides of a polyline are known by number, and rounding a corner shifts the numbers. The dimension is tied to the same
// places again; a corner that was rounded stays the place where its two sides would meet. Refs already renewed for this edit are remembered.
const renewed = new WeakMap();
export function retie(d, prevDim, prevEnts, prev, next) {
  const ref = d.ref, cut = (id) => recut(prev.get(id), next.get(id));
  if (!ref || renewed.get(ref) === prevEnts) return d;
  const out = {}, side = (id, i) => { const g = cut(id) ? polySegs(prev.get(id))[i] : null; return cut(id) ? g && sideOn(next.get(id), g) : i; };
  let hit = false;
  if (ref.src) {
    if (ref.pc == null || !cut(ref.src)) return d;
    const pc = side(ref.src, ref.pc);
    hit = true;
    if (pc != null) Object.assign(out, { src: ref.src, pc });
  } else for (const [k, [id, i]] of Object.entries(ref)) {
    const o = prev.get(id), n = next.get(id);
    if (!cut(id) && !(i?.x && cut(i.x[1]))) { out[k] = ref[k]; continue; }
    hit = true;
    if (k === "n") { const s = side(id, i.s); if (s != null) out[k] = [id, { s }]; continue; }
    const p = i?.x ? crossing(ref[k], prev) : at(o, i);
    if (!p || !(d.par || same(p, prevDim[k]))) continue;
    if (i?.x) { const a = side(id, i.x[0]), b = side(i.x[1], i.x[2]); if (a != null && b != null) out[k] = [id, { x: [a, i.x[1], b] }]; continue; }
    const j = snapAt(n, p), s = j < 0 && i < o.pts.length ? sidesAt(o, n, i) : null;
    if (j >= 0) out[k] = [id, j]; else if (s) out[k] = [id, { x: [s[0], id, s[1]] }];
  }
  if (!hit) return d;
  renewed.set(out, prevEnts);
  return { ...d, ref: out };
}

function follow(d, prevDim, prev, next) {
  const n = { ...d }, ref = d.ref, cut = (id) => recut(prev.get(id), next.get(id));
  if (ref.src) {
    const s = round(next.get(ref.src), ref.pc), o = next.get(ref.src) === prev.get(ref.src) ? s : cut(ref.src) ? prevDim : round(prev.get(ref.src), ref.pc);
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
    if (k === "n") {
      const like = s?.type === o?.type, t = like ? squareTo(s, i.s) : null;
      if (t == null) { lost = { ...(lost || ref) }; delete lost[k]; } else n.rotated = t;
      continue;
    }
    if (cut(id) || (i?.x && cut(i.x[1]))) { // tied again by retie
      const b = i?.x ? crossing(ref[k], next) : at(s, i);
      cnt++;
      if (b) { moved = add(moved, sub(b, d[k])); n[k] = b; }
      continue;
    }
    if (i?.x) {
      const alike = [id, i.x[1]].every((q) => next.get(q)?.type === prev.get(q)?.type && next.get(q)?.pts?.length === prev.get(q)?.pts?.length), a = alike && crossing(ref[k], prev), b = alike && crossing(ref[k], next);
      if (!b) { lost = { ...(lost || ref) }; delete lost[k]; } else { cnt++; if (a && same(a, prevDim[k])) { moved = add(moved, sub(b, d[k])); n[k] = b; } }
      continue;
    }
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
export const previewDim = (d, ents) => scaleOf({ ...d, ref: findRefs(d, ents) }, idMap(ents));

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
  const prev = idMap(prevEnts), next = idMap(ents);
  let added;
  return ents.map((e) => {
    if (e.type === "hatch" && e.bnd) return followHatch(e, prev, next, () => (added = added || ents.filter((x) => !prev.has(x.id))));
    if (e.type !== "dim") return e;
    const p = prev.get(e.id);
    let d = e;
    if (d.kind === "linear" && d.rotated == null) d = { ...d, rotated: linearDir(d)[0] ? "h" : "v" };
    if (!p) return scaleOf({ ...d, ref: findRefs(d, ents) }, next);
    if (!d.ref) d = { ...d, ref: findRefs(p, prevEnts) };
    d = retie(d, p, prevEnts, prev, next);
    return Object.keys(d.ref).length ? follow(d, p, prev, next) : d;
  });
}
