// Reference planes: what kind a set of picked things asks for, and where a plane would lie while its value is typed.
import { STD_FRAMES } from "./solid";

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const plus = (a, b, k = 1) => a.map((v, i) => v + b[i] * k);
const unit = (a) => a.map((v) => v / Math.hypot(...a));

// The same frame the server makes: x runs level, y as far up as the plane allows, the origin of the model dropped onto it
export function frameThrough(p, normal) {
  const n = unit(normal), x0 = Math.abs(n[2]) > 0.9999 ? [1, 0, 0] : cross([0, 0, 1], n), x = unit(plus(x0, n, -dot(x0, n)));
  return { o: n.map((v) => v * dot(p, n)), x, y: cross(n, x), n };
}
const turned = (v, d, deg) => { const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), k = dot(d, v) * (1 - c), w = cross(d, v); return v.map((q, i) => q * c + w[i] * s + d[i] * k); };
const upright = (v, d) => { const q = plus(v, d, -dot(v, d)); return Math.hypot(...q) > 1e-6 ? unit(q) : null; };

export const besideFrame = (F, d) => ({ ...F, o: plus(F.o, F.n, d) });
export function tiltedFrame(F, A, deg) {
  const d = unit(A.n);
  return frameThrough(A.o, turned(upright(F.n, d) || upright(F.x, d), d, deg));
}
export function tangentFrame(q, F, deg) {
  const d = q.ax && unit(q.ax.n), side = d && q.kind !== "cone" && q.r && (F ? upright(F.n, d) : q.p && upright(plus(q.p, q.ax.o, -1), d));
  if (!side) return null;
  const n = turned(side, d, deg);
  return frameThrough(plus(q.ax.o, n, q.r), n);
}

// What a picked thing is to a plane
export function roleOf(q) {
  const r = q.ref || {};
  return r.pt || r.x || q.corner ? "point" : r.std || r.plane || (r.f && q.flat) ? "flat" : r.f ? (q.round ? "round" : null) : r.axis || r.ax || r.line ? "line" : r.e ? (q.shape === "line" ? "line" : "curve") : r.sketch ? "curve" : null;
}
const RULES = { flat: "offset", "flat,line": "angle", "flat,point": "parallel", "flat,flat": "mid", "flat,round": "tangent", round: "tangent", "line,point": "linept", "line,line": "lines", line: "normal", curve: "normal", "curve,point": "normal", "point,point,point": "points" };
// The kind of plane that these make together, or null
export const kindFor = (picks) => RULES[picks.map(roleOf).sort().join()] || null;
// The parameters of that plane, without its values
export function planeParams(kind, picks) {
  const of = (role) => picks.filter((q) => roleOf(q) === role), ref = (role, i = 0) => of(role)[i]?.ref, path = () => ref("curve") || ref("line"), has = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
  return has({
    kind,
    ...(kind === "offset" ? { base: ref("flat") } : kind === "mid" ? { base: ref("flat"), other: ref("flat", 1) } : kind === "angle" ? { base: ref("flat"), axis: ref("line") } : kind === "parallel" ? { base: ref("flat"), pt: ref("point") }
      : kind === "tangent" ? { face: ref("round"), base: ref("flat"), near: of("round")[0]?.p } : kind === "linept" ? { axis: ref("line"), pt: ref("point") } : kind === "lines" ? { axis: ref("line"), axis2: ref("line", 1) }
        : kind === "normal" ? { curve: path(), pt: ref("point") } : { a: ref("point"), b: ref("point", 1), c: ref("point", 2) }),
  });
}

const AXES = { X: [1, 0, 0], Y: [0, 1, 0], Z: [0, 0, 1] };
// The straight line of a picked thing as far as it is known here: { o, n }
export function lineOf(q, s) {
  const r = q.ref;
  if (r.axis) return { o: [0, 0, 0], n: AXES[r.axis] };
  if (r.ax) return s.axes[r.ax] || null;
  if (r.line) {
    const F = s.frames[r.sketch], e = s.doc.features.find((f) => f.id === r.sketch)?.params.ents?.find((x) => x.id === r.line && x.type === "line");
    if (!F || !e) return null;
    const at = (p) => plus(plus(F.o, F.x, p[0]), F.y, p[1]), a = at(e.p1);
    return { o: a, n: unit(plus(at(e.p2), a, -1)) };
  }
  if (q.ax) return q.ax;
  const g = r.e && s.bodies.flatMap((b) => b.edgeGroups || []).find((x) => x.i === r.i && x.e.join() === r.e.join());
  return g?.ax || null;
}
export const flatOf = (q, s) => q.frame || (q.ref.std ? { ...STD_FRAMES[q.ref.std], o: STD_FRAMES[q.ref.std].n.map((v) => v * (+q.ref.d || 0)) } : q.ref.plane ? s.frames[q.ref.plane] : s.bodies.flatMap((b) => b.faces || []).find((f) => f.f === q.ref.f && f.i === q.ref.i)?.fr) || null;
