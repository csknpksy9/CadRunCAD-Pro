// The outline of a sheet part as a cutting die sees it: closed loops of lines and arcs, where they lie on the strip and how
// close two of them may come. A part is { name, t, loops: [outer, ...holes], bends }, a loop [{ t: line | arc | circle, ..., rev }]
// with its curves one after the other; rev marks an arc that is walked clockwise.
const PI = Math.PI;
const TAU = 2 * PI;
const rad = (a) => (a * PI) / 180;
const sweep = (c) => (c.t === "circle" ? TAU : (((c.a1 - c.a0) % TAU) + TAU) % TAU || TAU);
const on = (c, a) => [c.c[0] + c.r * Math.cos(a), c.c[1] + c.r * Math.sin(a)];

// ---------- one loop ----------
// Corners of a loop, arcs in steps of `step` degrees
export function points(loop, step = 5) {
  const out = [];
  for (const c of loop) {
    if (c.t === "line") out.push(c.p1);
    else if (c.t === "poly") out.push(...c.pts.slice(0, -1));
    else {
      const w = sweep(c);
      const n = Math.max(c.t === "circle" ? 12 : 2, Math.ceil(w / rad(step)));
      const a0 = c.t === "circle" ? 0 : c.a0;
      for (let i = 0; i < n; i++) out.push(on(c, c.rev ? a0 + w - (w * i) / n : a0 + (w * i) / n));
    }
  }
  return out;
}
export const boxOfPts = (P) =>
  P.reduce(
    (b, p) => [Math.min(b[0], p[0]), Math.min(b[1], p[1]), Math.max(b[2], p[0]), Math.max(b[3], p[1])],
    [Infinity, Infinity, -Infinity, -Infinity],
  );
// Length and the centre of the line itself, which is where a cutting force acts
export function along(loop) {
  let L = 0;
  let x = 0;
  let y = 0;
  const put = (l, p) => {
    L += l;
    x += l * p[0];
    y += l * p[1];
  };
  const piece = (a, b) => put(Math.hypot(b[0] - a[0], b[1] - a[1]), [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
  for (const c of loop) {
    if (c.t === "line") piece(c.p1, c.p2);
    else if (c.t === "poly") c.pts.slice(1).forEach((q, i) => piece(c.pts[i], q));
    else if (c.t === "circle") put(TAU * c.r, c.c);
    else {
      const w = sweep(c);
      const m = c.a0 + w / 2;
      const d = (2 * c.r * Math.sin(w / 2)) / w;
      put(c.r * w, [c.c[0] + d * Math.cos(m), c.c[1] + d * Math.sin(m)]);
    }
  }
  return { L, c: [x / L, y / L] };
}
// Area and the smaller second moment of the area inside
export function inside(loop) {
  const P = points(loop, 2);
  let A = 0;
  let x = 0;
  let y = 0;
  let xx = 0;
  let yy = 0;
  let xy = 0;
  P.forEach((p, i) => {
    const q = P[(i + 1) % P.length];
    const k = p[0] * q[1] - q[0] * p[1];
    A += k / 2;
    x += ((p[0] + q[0]) * k) / 6;
    y += ((p[1] + q[1]) * k) / 6;
    xx += ((p[1] ** 2 + p[1] * q[1] + q[1] ** 2) * k) / 12;
    yy += ((p[0] ** 2 + p[0] * q[0] + q[0] ** 2) * k) / 12;
    xy += ((p[0] * q[1] + 2 * p[0] * p[1] + 2 * q[0] * q[1] + q[0] * p[1]) * k) / 24;
  });
  const s = Math.sign(A) || 1;
  const cx = x / A;
  const cy = y / A;
  const Ix = s * (xx - A * cy * cy);
  const Iy = s * (yy - A * cx * cx);
  const Ixy = s * (xy - A * cx * cy);
  return { A: Math.abs(A), I: (Ix + Iy) / 2 - Math.hypot((Ix - Iy) / 2, Ixy) };
}
// The radius and centre of a loop that is one circle, however many arcs it has
export function roundOf(loop) {
  const [a] = loop;
  if (
    !a ||
    !loop.every(
      (c) =>
        (c.t === "arc" || c.t === "circle") &&
        Math.abs(c.r - a.r) < 1e-4 &&
        Math.hypot(c.c[0] - a.c[0], c.c[1] - a.c[1]) < 1e-4,
    )
  )
    return null;
  return a.t === "circle" || Math.abs(loop.reduce((s, c) => s + sweep(c), 0) - TAU) < 1e-3
    ? { c: a.c, d: 2 * a.r }
    : null;
}
// Turned by `deg` about the origin, then moved
export function moved(loop, deg, o = [0, 0]) {
  const a = rad(deg);
  const k = Math.cos(a);
  const s = Math.sin(a);
  const f = ([x, y]) => [x * k - y * s + o[0], x * s + y * k + o[1]];
  return loop.map((c) => ({
    ...c,
    ...(c.p1 ? { p1: f(c.p1), p2: f(c.p2) } : {}),
    ...(c.c ? { c: f(c.c) } : {}),
    ...(c.pts ? { pts: c.pts.map(f) } : {}),
    ...(c.t === "arc" ? { a0: c.a0 + a, a1: c.a1 + a } : {}),
  }));
}
// As curves of a sketch
export const entities = (loop, k = "e") => {
  const base = { layer: "0", color: "BYLAYER" };
  return loop.flatMap((c, i) => {
    if (c.t === "line") return [{ id: `${k}${i}`, type: "line", ...base, p1: c.p1, p2: c.p2 }];
    if (c.t === "poly")
      return c.pts.slice(1).map((q, j) => ({ id: `${k}${i}_${j}`, type: "line", ...base, p1: c.pts[j], p2: q }));
    return [
      c.t === "circle"
        ? { id: `${k}${i}`, type: "circle", ...base, c: c.c, r: c.r }
        : { id: `${k}${i}`, type: "arc", ...base, c: c.c, r: c.r, a0: c.a0, a1: c.a0 + sweep(c) },
    ];
  });
};

// Seen from the other side
const flips = new WeakMap();
export function turnedOver(part) {
  if (!flips.has(part)) {
    const f = ([x, y]) => [-x, y];
    flips.set(part, {
      ...part,
      ...(part.folds ? { folds: part.folds.map((q) => ({ ...q, p1: f(q.p1), p2: f(q.p2), up: !q.up })) } : {}),
      loops: part.loops.map((L) =>
        L.map((c) => ({
          ...c,
          ...(c.p1 ? { p1: f(c.p1), p2: f(c.p2) } : {}),
          ...(c.c ? { c: f(c.c) } : {}),
          ...(c.pts ? { pts: c.pts.map(f) } : {}),
          ...(c.t === "arc" ? { a0: PI - c.a1, a1: PI - c.a0, rev: c.rev ? 0 : 1 } : {}),
        })),
      ),
    });
  }
  return flips.get(part);
}
// Loose curves put one after the other: the loop around everything first, then the holes in it, all about the middle of the part
export const loopsOf = (curves) => sheetOf(curves).loops;
// The same with the lines along which the sheet is bent: { loops, folds: [{ p1, p2, angle, r, up }] }
// What is pressed into the sheet goes along: stamps and strange, how many places have a form that no tool is made for
export function sheetOf(curves, bends = [], pressed = [], digits = 7) {
  const near = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 5e-3;
  const ends = (c) =>
    c.t === "line" ? [c.p1, c.p2] : c.t === "poly" ? [c.pts[0], c.pts.at(-1)] : [on(c, c.a0), on(c, c.a1)];
  const back = (c) =>
    c.t === "line"
      ? { ...c, p1: c.p2, p2: c.p1 }
      : c.t === "poly"
        ? { ...c, pts: [...c.pts].reverse() }
        : { ...c, rev: 1 };
  const out = [];
  const left = [];
  for (const q of curves) {
    const c = q.t === "ellipse" ? oval(q) : q;
    if (c.t === "circle") out.push([{ t: "circle", c: c.c, r: c.r }]);
    else if (["line", "arc", "poly"].includes(c.t))
      left.push({
        t: c.t,
        ...(c.t === "line"
          ? { p1: c.p1, p2: c.p2 }
          : c.t === "poly"
            ? { pts: c.pts }
            : { c: c.c, r: c.r, a0: c.a0, a1: c.a1 }),
      });
  }
  while (left.length) {
    const L = [left.shift()];
    const [from, first] = ends(L[0]);
    let at = first;
    while (!near(at, from)) {
      const i = left.findIndex((c) => ends(c).some((p) => near(p, at)));
      if (i < 0) throw new Error("Parçanın çevresi kapalı değil");
      const [c] = left.splice(i, 1);
      const [a, b] = ends(c);
      L.push(near(a, at) ? c : back(c));
      at = near(a, at) ? b : a;
    }
    out.push(L);
  }
  if (!out.length) throw new Error("Parçada kapalı çevre yok");
  out.sort((a, b) => inside(b).A - inside(a).A);
  const P = points(out[0], 6);
  const b = boxOfPts(P);
  const o = [-(b[0] + b[2]) / 2, -(b[1] + b[3]) / 2];
  if (out.slice(1).some((L) => !within(points(L, 30)[0], P)))
    throw new Error("Birden çok ayrı parça var; tek parça seçin");
  const neatly = (n) => (c) => JSON.parse(JSON.stringify(c, (k, v) => (typeof v === "number" ? +v.toFixed(n) : v)));
  const neat = neatly(digits);
  const to = (p) => [p[0] + o[0], p[1] + o[1]];
  const known = pressed.filter(Boolean);
  const own = (C) => {
    const [L] = sheetOf(C, [], [], 12).loops; // it lies about its own middle now: back to its place in the part
    const c = boxOfPts(C.flatMap((c) => points([c], 6)));
    return moved(L, 0, to([(c[0] + c[2]) / 2, (c[1] + c[3]) / 2])).map(neatly(12)); // a tool with leaning sides needs smooth corners
  };
  return {
    loops: out.map((L) => moved(L, 0, o).map(neat)),
    folds: bends.map((q) => neat({ p1: to(q.p1), p2: to(q.p2), angle: q.angle, r: q.r, up: !!q.up })),
    ...(known.length ? { stamps: known.map((q) => ({ ...q, base: own(q.base), mouth: own(q.mouth) })) } : {}),
    ...(known.length < pressed.length ? { strange: pressed.length - known.length } : {}),
  };
}
const oval = (e) => {
  const n = 72;
  const whole = e.t0 == null;
  const a0 = e.t0 ?? 0;
  const w = whole ? TAU : (((e.t1 - a0) % TAU) + TAU) % TAU || TAU;
  const r = e.rot || 0;
  return {
    t: "poly",
    pts: Array.from({ length: n + 1 }, (_, i) => {
      const a = a0 + (w * (whole ? i % n : i)) / n;
      const x = e.rx * Math.cos(a);
      const y = e.ry * Math.sin(a);
      return [e.c[0] + x * Math.cos(r) - y * Math.sin(r), e.c[1] + x * Math.sin(r) + y * Math.cos(r)];
    }),
  };
};

// ---------- two loops ----------
const toSeg = (p, a, b) => {
  const x = b[0] - a[0];
  const y = b[1] - a[1];
  const l = x * x + y * y;
  const t = l ? Math.min(1, Math.max(0, ((p[0] - a[0]) * x + (p[1] - a[1]) * y) / l)) : 0;
  return Math.hypot(p[0] - a[0] - t * x, p[1] - a[1] - t * y);
};
export const within = (p, P) => {
  let q = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++)
    if (
      P[i][1] > p[1] !== P[j][1] > p[1] &&
      p[0] < ((P[j][0] - P[i][0]) * (p[1] - P[i][1])) / (P[j][1] - P[i][1]) + P[i][0]
    )
      q = !q;
  return q;
};
export const toEdge = (p, P) => P.reduce((m, a, i) => Math.min(m, toSeg(p, a, P[(i + 1) % P.length])), Infinity);
const crossing = (a, b, c, d) => {
  const s = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  return s(a, b, c) * s(a, b, d) < 0 && s(c, d, a) * s(c, d, b) < 0;
};
// The gap between two outlines that lie beside each other, 0 where they meet
export function gap(P, Q) {
  const a = boxOfPts(P);
  const b = boxOfPts(Q);
  const far = Math.hypot(Math.max(0, a[0] - b[2], b[0] - a[2]), Math.max(0, a[1] - b[3], b[1] - a[3]));
  if (far > 60) return far; // far enough for every rule here
  if (!far) {
    if (within(P[0], Q) || within(Q[0], P)) return 0;
    for (let i = 0; i < P.length; i++)
      for (let j = 0; j < Q.length; j++)
        if (crossing(P[i], P[(i + 1) % P.length], Q[j], Q[(j + 1) % Q.length])) return 0;
  }
  return Math.min(...P.map((p) => toEdge(p, Q)), ...Q.map((q) => toEdge(q, P)));
}

// ---------- pieces of a loop ----------
const sharp = (v) => Math.abs(v) < 1e-7;
const endOf = (c) => (c.t === "line" ? c.p2 : c.t === "poly" ? c.pts.at(-1) : on(c, c.rev ? c.a0 : c.a0 + sweep(c)));
// Mirrored in the X axis and walked the other way round, so that it keeps its sense
export const mirrored = (loop) =>
  [...loop]
    .reverse()
    .map((c) =>
      c.t === "line"
        ? { ...c, p1: [c.p2[0], -c.p2[1]], p2: [c.p1[0], -c.p1[1]] }
        : c.t === "poly"
          ? { ...c, pts: [...c.pts].reverse().map(([x, y]) => [x, -y]) }
          : { ...c, c: [c.c[0], -c.c[1]], a0: -c.a1, a1: -c.a0 },
    );
// The same loop walked counterclockwise
export function ccw(loop) {
  const P = points(loop, 6);
  const A = P.reduce((s, p, i) => {
    const q = P[(i + 1) % P.length];
    return s + p[0] * q[1] - q[0] * p[1];
  }, 0);
  return A > 0
    ? loop
    : [...loop]
        .reverse()
        .map((c) =>
          c.t === "line"
            ? { ...c, p1: c.p2, p2: c.p1 }
            : c.t === "poly"
              ? { ...c, pts: [...c.pts].reverse() }
              : { ...c, rev: c.rev ? 0 : 1 },
        );
}
// Where the loop crosses the height y: [{ i, p }]
function crossings(loop, y) {
  const out = [];
  loop.forEach((c, i) => {
    if (c.t === "line") {
      if (c.p1[1] > y !== c.p2[1] > y)
        out.push({ i, p: [c.p1[0] + ((y - c.p1[1]) / (c.p2[1] - c.p1[1])) * (c.p2[0] - c.p1[0]), y] });
    } else if (c.t === "poly")
      c.pts.slice(1).forEach((b, j) => {
        const a = c.pts[j];
        if (a[1] > y !== b[1] > y) out.push({ i, j, p: [a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]), y] });
      });
    else {
      const s = (y - c.c[1]) / c.r;
      if (Math.abs(s) < 1)
        for (const a of [Math.asin(s), PI - Math.asin(s)]) {
          const w = (((a - c.a0) % TAU) + TAU) % TAU;
          if (w < sweep(c)) out.push({ i, p: [c.c[0] + c.r * Math.cos(a), y] });
        }
    }
  });
  return out;
}
// The same loop with its small roundings (up to the radius r) as sharp corners, so that it can be widened by as much
export const cornered = (loop, r) =>
  loop.flatMap((c) => {
    const w = c.t === "arc" ? sweep(c) : PI;
    if (c.t !== "arc" || c.r > r || w > 0.9 * PI) return [c];
    const far = c.r / Math.cos(w / 2);
    const m = c.a0 + w / 2;
    const top = [c.c[0] + far * Math.cos(m), c.c[1] + far * Math.sin(m)];
    const [a, b] = [on(c, c.a0), on(c, c.a0 + w)];
    const [p, q] = c.rev ? [b, a] : [a, b];
    return [
      { t: "line", p1: p, p2: top },
      { t: "line", p1: top, p2: q },
    ];
  });
// A curve cut in two at a point on it
function split(c, { p, j }) {
  if (c.t === "line")
    return [
      { ...c, p2: p },
      { ...c, p1: p },
    ];
  if (c.t === "poly")
    return [
      { ...c, pts: [...c.pts.slice(0, j + 1), p] },
      { ...c, pts: [p, ...c.pts.slice(j + 1)] },
    ];
  const a = Math.atan2(p[1] - c.c[1], p[0] - c.c[0]);
  const low = { ...c, a1: a };
  const high = { ...c, a0: a };
  return c.rev ? [high, low] : [low, high];
}
// The upper end of a counterclockwise outline above the height y: { up: from its right side at y to the top, down: from the top to its
// left side at y, top, flat: the top is a straight edge along X }
export function crest(loop, y) {
  const X = crossings(loop, y);
  if (X.length < 2) return null;
  const right = X.reduce((a, b) => (b.p[0] > a.p[0] ? b : a));
  const left = X.reduce((a, b) => (b.p[0] < a.p[0] ? b : a));
  const n = loop.length;
  const path = [split(loop[right.i], right)[1]];
  for (let k = (right.i + 1) % n; k !== left.i; k = (k + 1) % n) path.push(loop[k]);
  path.push(split(loop[left.i], left)[0]);
  const top = Math.max(...points(path, 3).map((p) => p[1]), ...path.map((c) => endOf(c)[1]));
  const e = path.findIndex((c) => c.t === "line" && sharp(c.p1[1] - top) && sharp(c.p2[1] - top));
  if (e >= 0)
    return {
      up: path.slice(0, e),
      down: path.slice(e + 1),
      top,
      flat: true,
      right: right.p,
      left: left.p,
      a: path[e].p1,
      b: path[e].p2,
    };
  for (let k = 0; k < path.length; k++) {
    // the highest point lies between two curves or on an arc
    const c = path[k];
    if (sharp(endOf(c)[1] - top))
      return {
        up: path.slice(0, k + 1),
        down: path.slice(k + 1),
        top,
        right: right.p,
        left: left.p,
        a: endOf(c),
        b: endOf(c),
      };
    if (
      c.t === "arc" &&
      Math.abs(c.c[1] + c.r - top) < 2e-3 * c.r + 1e-6 &&
      (((PI / 2 - c.a0) % TAU) + TAU) % TAU < sweep(c)
    ) {
      const p = [c.c[0], c.c[1] + c.r];
      const [q, r] = split(c, { p });
      return {
        up: [...path.slice(0, k), q],
        down: [r, ...path.slice(k + 1)],
        top: p[1],
        right: right.p,
        left: left.p,
        a: p,
        b: p,
      };
    }
    if (c.t === "poly") {
      const j = c.pts.findIndex((p) => sharp(p[1] - top));
      if (j > 0)
        return {
          up: [...path.slice(0, k), { ...c, pts: c.pts.slice(0, j + 1) }],
          down: [{ ...c, pts: c.pts.slice(j) }, ...path.slice(k + 1)],
          top,
          right: right.p,
          left: left.p,
          a: c.pts[j],
          b: c.pts[j],
        };
    }
  }
  return null;
}

// ---------- the strip ----------
// The shortest step along x after which the same outline keeps the gap `web` to the one before
export function stepOf(P, web) {
  const Y = [...new Set(P.map((p) => p[1]))];
  let s0 = 0;
  for (const y0 of Y)
    for (const y of [y0 - 1e-6, y0 + 1e-6]) {
      let lo = Infinity;
      let hi = -Infinity;
      P.forEach((a, i) => {
        const b = P[(i + 1) % P.length];
        if (a[1] > y !== b[1] > y) {
          const x = a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]);
          lo = Math.min(lo, x);
          hi = Math.max(hi, x);
        }
      });
      if (hi - lo > s0) s0 = hi - lo;
    }
  const b = boxOfPts(P);
  let lo = s0;
  let hi = b[2] - b[0] + web;
  const clear = (s) =>
    gap(
      P,
      P.map((p) => [p[0] + s, p[1]]),
    ) >=
    web - 1e-6;
  if (clear(lo)) return lo;
  for (let i = 0; i < 12; i++) {
    const m = (lo + hi) / 2;
    if (clear(m)) hi = m;
    else lo = m;
  }
  return hi;
}
const known = new WeakMap();
// Every way the part can lie on the strip, the one with the least waste first: [{ th, step, B, w, h, web, edge, use }]
// margins(length along the strip, width across it) → [web, edge]
export function layouts(part, S, margins, angles) {
  const key = `${S}|${angles || ""}`;
  const memo = known.get(part.loops) || {};
  if (memo[key]) return memo[key];
  const outer = part.loops[0];
  const area = inside(outer).A;
  const net = area - part.loops.slice(1).reduce((s, l) => s + inside(l).A, 0);
  const lay = (th) => {
    const P = points(moved(outer, th), 15);
    const F = boxOfPts(points(moved(outer, th), 3));
    const w = F[2] - F[0];
    const h = F[3] - F[1];
    const [web, edge] = margins(w, h);
    const step = Math.ceil(stepOf(P, web) * 10 - 1e-6) / 10;
    const B = Math.ceil((h + 2 * edge) * 2 - 1e-6) / 2;
    return {
      th,
      step,
      B,
      w,
      h,
      web,
      edge: (B - h) / 2,
      use: net / (B * step),
      o: [-(F[0] + F[2]) / 2, -(F[1] + F[3]) / 2],
    };
  };
  const all = (angles || Array.from({ length: 36 }, (_, i) => i * 5)).map(lay);
  const best = (L) =>
    L.reduce((a, b) => (b.use > a.use + 0.004 || (b.use > a.use - 1e-9 && b.th % 90 === 0 && a.th % 90 !== 0) ? b : a));
  let top = best(all);
  if (!angles)
    for (const d of [-3, -2, -1, 1, 2, 3]) {
      const q = lay((top.th + d + 180) % 180);
      if (q.use > top.use + 0.004) {
        all.push(q);
        top = q;
      }
    }
  memo[key] = [top, ...all.filter((q) => q !== top).sort((a, b) => b.use - a.use)];
  known.set(part.loops, memo);
  return memo[key];
}

// ---------- a part to begin with ----------
export const circleLoop = (c, d) => [{ t: "circle", c, r: d / 2 }];
export function plateLoop(w, h, r) {
  const x = w / 2;
  const y = h / 2;
  const L = (a, b) => ({ t: "line", p1: a, p2: b });
  const A = (cx, cy, a) => ({ t: "arc", c: [cx, cy], r, a0: a, a1: a + PI / 2 });
  return [
    L([-x + r, -y], [x - r, -y]),
    A(x - r, -y + r, -PI / 2),
    L([x, -y + r], [x, y - r]),
    A(x - r, y - r, 0),
    L([x - r, y], [-x + r, y]),
    A(-x + r, y - r, PI / 2),
    L([-x, y - r], [-x, -y + r]),
    A(-x + r, -y + r, PI),
  ].filter((q) => r > 0 || q.t === "line");
}
export const SAMPLE = {
  name: "Örnek parça",
  t: 2,
  bends: 0,
  loops: [plateLoop(60, 34, 5), circleLoop([-18, 0], 8), circleLoop([18, 0], 8)],
};
