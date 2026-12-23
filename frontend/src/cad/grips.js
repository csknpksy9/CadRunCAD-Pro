// Grip definitions: each grip has a position and a function producing the edited entity.
import { add, sub, mid, dist, ang, polar, span, mTranslate, transform, ellipseAt, ellipseOpen, curveOf, curveParam, imageCorners, insertMatrix, gctx } from "./geom";
import { dynGrips } from "./dyn";
import { regular, dragged } from "./regular";

const mv = (e, from) => (p) => transform(e, mTranslate(p[0] - from[0], p[1] - from[1]));

export function gripsOf(e) {
  switch (e.type) {
    case "line": return [
      { p: e.p1, to: (p) => ({ ...e, p1: p }) }, { p: e.p2, to: (p) => ({ ...e, p2: p }) }, { p: mid(e.p1, e.p2), to: mv(e, mid(e.p1, e.p2)) },
    ];
    case "circle": return [{ p: e.c, to: (p) => ({ ...e, c: p }) }, ...[0, 1, 2, 3].map((i) => ({ p: polar(e.c, e.r, (i * Math.PI) / 2), to: (p) => ({ ...e, r: dist(e.c, p) || e.r }) }))];
    case "arc": {
      const am = e.a0 + span(e.a0, e.a1) / 2;
      return [
        { p: e.c, to: (p) => ({ ...e, c: p }) },
        { p: polar(e.c, e.r, e.a0), to: (p) => ({ ...e, a0: ang(e.c, p) }) },
        { p: polar(e.c, e.r, e.a1), to: (p) => ({ ...e, a1: ang(e.c, p) }) },
        { p: polar(e.c, e.r, am), to: (p) => ({ ...e, r: dist(e.c, p) || e.r }) },
      ];
    }
    case "spline": if (e.cv) return e.cv.map((q, i) => ({ p: q, to: (p) => ({ ...e, cv: e.cv.map((x, j) => (j === i ? p : x)) }) }));
    // falls through
    case "polyline": case "leader": case "wipeout": {
      const R = regular(e);
      if (R) return [...e.pts.map((q) => ({ p: q, to: (p) => dragged(e, R, q, p) })), { p: R.c, to: mv(e, R.c) }];
      return e.pts.map((q, i) => ({ p: q, to: (p) => ({ ...e, pts: e.pts.map((x, j) => (j === i ? p : x)) }) }));
    }
    case "ellipse": return [
      { p: e.c, to: (p) => ({ ...e, c: p }) },
      { p: polar(e.c, e.rx, e.rot || 0), to: (p) => ({ ...e, rx: dist(e.c, p), rot: ang(e.c, p) }) },
      { p: polar(e.c, e.ry, (e.rot || 0) + Math.PI / 2), to: (p) => ({ ...e, ry: dist(e.c, p) }) },
      ...(ellipseOpen(e) ? ["t0", "t1"].map((k) => ({ p: ellipseAt(e, e[k]), to: (p) => ({ ...e, [k]: curveParam(curveOf({ ...e, t0: undefined }), p) }) })) : []),
    ];
    case "dim": return [e.p1 && { p: e.p1, to: (p) => ({ ...e, p1: p }) }, e.p2 && { p: e.p2, to: (p) => ({ ...e, p2: p }) }, { p: e.off, to: (p) => ({ ...e, off: p }) }].filter(Boolean);
    case "xline": case "ray": return [{ p: e.p, to: (p) => ({ ...e, p }) }, { p: add(e.p, e.dir), to: (p) => ({ ...e, dir: sub(p, e.p).map((v, _, a) => v / (Math.hypot(...a) || 1)) }) }];
    case "image": return [{ p: e.p, to: mv(e, e.p) }, ...(e.fl ? [] : [{ p: imageCorners(e)[2], to: (p) => { const k = Math.max(0.01, dist(p, e.p) / Math.hypot(e.w, e.h)); return { ...e, w: e.w * k, h: e.h * k }; } }])];
    case "insert": { const b = gctx.blocks?.[e.name]; return [{ p: e.p, to: (p) => ({ ...e, p }) }, ...(b ? dynGrips(e, insertMatrix(e, b)) : [])]; }
    case "point": case "text": case "table": return [{ p: e.p, to: (p) => ({ ...e, p }) }];
    case "viewport": {
      if (e.clip) return [{ p: e.p, to: mv(e, e.p) }, ...e.clip.map((q, i) => ({ p: q, to: (p) => ({ ...e, clip: e.clip.map((x, j) => (j === i ? p : x)) }) }))];
      // a dragged corner keeps the opposite one, and the picture stays where it is on the paper
      return [{ p: e.p, to: mv(e, e.p) }, ...[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => {
        const at = (k) => [e.p[0] + (k * x * e.w) / 2, e.p[1] + (k * y * e.h) / 2], o = at(-1);
        return { p: at(1), to: (p) => { const c = mid(o, p); return { ...e, p: c, w: Math.abs(p[0] - o[0]) || e.w, h: Math.abs(p[1] - o[1]) || e.h, vc: add(e.vc, [(c[0] - e.p[0]) / e.scale, (c[1] - e.p[1]) / e.scale]) }; } };
      })];
    }
    case "hatch": return [];
    default: return e.p ? [{ p: e.p, to: mv(e, e.p) }] : [];
  }
}
