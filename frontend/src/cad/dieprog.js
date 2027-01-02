// Progressive dies that also bend ("Kalıp Araçları > Sac Metal"): the calculation; dieprogmodel.js builds the die from `out`.
// The bends run along the strip. Holes are pierced first, then the legs are freed by two notches between neighbouring parts; the parts
// hang together by a web in their flat base. One stroke wipes the legs down beside an island of the die, the last one cuts the web.
// Legs with several bends (diefold.js) are bent from their end inwards, a station for each level. A bend that goes up is made by a block
// of the die that stands proud: the stripper pushes the strip down past it, and pins lift the strip over it before the next feed.
// The strip runs towards +X, its middle is y = 0; the part at station i has its middle at x = i·step.
import { word } from "@/i18n";
import { need, num, roundUp, say, sel, upTo } from "./machfields";
import {
  CAPS,
  EDGE,
  LAND,
  PINS,
  PRESSES,
  PULL,
  SHANKS,
  TOOLS,
  TRIM,
  clearance,
  factor,
  plateFor,
  postFor,
  row,
  webs,
} from "./diecalc";
import {
  along,
  boxOfPts,
  ccw,
  circleLoop,
  crest,
  gap,
  inside,
  layouts,
  mirrored,
  moved,
  plateLoop,
  points,
  roundOf,
  toEdge,
  turnedOver,
  within,
} from "./dieshape";
import { BULGE, RUBBER, RUBBER_MOST, SCREWS, pushOf } from "./diecomp";
import { SPRINGS, laid, leastRadius, mouthOf, openBy, reach, touch, wallGap, waysOf, zone } from "./diebend";
import { chainsOf, heightsOfLeg, noseOf } from "./diefold";
import { heightOf, shapesOf } from "./dieform";
import { camDie, camsOf, halfOf } from "./diecam";

const PI = Math.PI;
const f2 = (v) => String(+v.toFixed(2)).replace(".", ",");
const deg = (a) => (a * 180) / PI;
const seg = (p1, p2) => ({ t: "line", p1, p2 });
const chain = (...P) =>
  P.slice(1)
    .map((p, i) => seg(P[i], p))
    .filter((q) => Math.hypot(q.p2[0] - q.p1[0], q.p2[1] - q.p1[1]) > 1e-9);
const OVER = 2;
const HEEL = 8; // how far a side cutter reaches beyond the strip: there its heel stays in the die and takes the side thrust
const BLOCK = { w: 30, deep: 15 }; // the hard block that stops the strip behind the side cutter
const LAP = 0.5; // how far a notch reaches beyond the strip, how far the last cut reaches into the notches
export const PROGSAMPLE = {
  name: "Örnek köprü",
  bends: 2,
  loops: [
    plateLoop(44, 84, 3),
    circleLoop([-12, 0], 6),
    circleLoop([12, 0], 6),
    circleLoop([0, 34], 6),
    circleLoop([0, -34], 6),
  ],
  folds: [-22, 22].map((y) => ({ p1: [-22, y], p2: [22, y], angle: 90, r: 2, up: true })),
};
export const waysHere = (part, S) => {
  const W = waysOf(part, S).filter(
    (w) => w.kind === "U" || (w.kind === "L" && Math.abs(part.folds[w.on[0]].angle - 90) <= 0.5),
  );
  const c = chainsOf(part, S);
  // two bends that face each other are the U already
  return c?.on && !(c.levels === 1 && W.some((w) => w.kind === "U" && w.on.length === c.on.length))
    ? [{ id: "M", kind: "M", on: c.on, chain: c, l: `Bütünü: ${c.many} büküm, ${c.levels} istasyonda` }, ...W]
    : W;
};

// The part on the strip: bends along X and downwards; a single one lies at y > 0, on the side of the shorter arm
export function onStrip(bare, way) {
  const on = way.on || way;
  const K = bare.stamps || [];
  if (K.length) {
    // the outlines of what is pressed in go along with those of the part
    const n = bare.loops.length;
    const all = { ...bare, stamps: undefined, loops: [...bare.loops, ...K.flatMap((q) => [q.base, q.mouth])] };
    const out = onStrip(all, way);
    const stamps = K.map((q, i) => ({
      ...q,
      base: out.loops[n + 2 * i],
      mouth: out.loops[n + 2 * i + 1],
      dn: q.up === bare.folds[on[0]].up,
    }));
    return { ...out, loops: out.loops.slice(0, n), stamps };
  }
  const part = bare;
  if (way.chain) return chained(part, way.chain);
  const arm = (q) => [-1, 1].map((i) => reach(points(q.loops[0], 4), q.F[0], i)[1]);
  const one = laid(part, on);
  const A = arm(one);
  const q = on.length === 1 && A[0] < A[1] ? laid(part, on, 180) : one;
  return under(q, (F) => F.map((f) => ({ ...f, k: 0, dn: true, s: F.length === 1 || f.x > 0 ? 1 : -1 })));
}
function under(q, sides) {
  const over = turnedOver({ loops: q.loops, folds: [] }).loops.map((L) => ccw(moved(L, -90))); // seen from below, x of the bend becomes y
  const b = boxOfPts(points(over[0], 3));
  const o = [-(b[0] + b[2]) / 2, -(b[1] + b[3]) / 2];
  return {
    loops: over.map((L) => moved(L, 0, o)),
    F: sides(q.F).map((f) => ({ y: f.x + o[1], r: f.r, L: f.sum || f.L, s: f.s, k: f.k, dn: f.dn })),
    w: b[2] - b[0],
    h: b[3] - b[1],
  };
}
// The same with all bends of a chain; k counts them from the base outwards, dn: the metal beyond the bend goes down
function chained(part, chain) {
  const of = (i) => part.folds[i];
  const long = (f) => Math.hypot(f.p2[0] - f.p1[0], f.p2[1] - f.p1[1]);
  const G = [...chain.G].sort((a, b) => b.on.includes(chain.on[0]) - a.on.includes(chain.on[0]));
  const folds = G.map((g) => ({ ...of(g.i), sum: g.on.reduce((x, i) => x + long(of(i)), 0) }));
  const d = chain.mid - G[0].y;
  const { p1, p2 } = folds[0];
  const first = of(chain.first);
  const u = [(first.p2[0] - first.p1[0]) / long(first), (first.p2[1] - first.p1[1]) / long(first)];
  const go = (p) => [p[0] - u[1] * d, p[1] + u[0] * d];
  folds.push({ ...folds[0], p1: go(p1), p2: go(p2), base: true }); // the middle of the base goes along
  const all = { ...part, folds };
  return under(
    laid(
      all,
      folds.map((_, i) => i),
    ),
    (F) => {
      const mid = F.find((f) => f.base).x;
      return [-1, 1].flatMap((s) =>
        F.filter((f) => !f.base && (f.x - mid) * s > 0)
          .sort((a, b) => (a.x - b.x) * s)
          .map((f, k) => ({ ...f, s, k, dn: f.up })),
      );
    },
  );
}
// The piece that a notch takes out above the height y between the part at 0 and the next one, and what of it is really cut. With `more` the punch
// is a side cutter too: it takes the strip off, `trim` wide, over the end of the next leg, so that it is as long as a step (and `ex` more)
function notchOf(loop, y, step, edge, more) {
  const c = crest(loop, y);
  if (!c) return null;
  const next = (L) => L.map((q) => moved([q], 0, [step, 0])[0]);
  const far = edge + OVER;
  const b = [c.b[0] + step, c.b[1]];
  const end = more && c.a[0] + step + more.ex;
  const top = more
    ? chain(c.a, [c.a[0], edge + more.trim + HEEL], [end, edge + more.trim + HEEL], [end, b[1]], b)
    : chain(c.a, [c.a[0], far], [b[0], far], b);
  const extra = more ? [...chain(c.a, [c.a[0], edge + more.trim]), ...chain([end, b[1]], b)] : [];
  const shape = [...c.up, ...top, ...next(c.down), ...chain([c.left[0] + step, y], c.right)];
  return {
    loop: shape,
    L: along([...c.up, ...extra, ...next(c.down), ...chain([c.left[0] + step, y], c.right)]),
    a: c.a,
    top: c.top,
    flat: c.flat,
  };
}
// The piece that the last cut takes out of the web, between the heights y0 and y1
function webOf(loop, y0, y1, step) {
  const Y = Array.from({ length: 13 }, (_, i) => y0 + ((y1 - y0) * i) / 12);
  const C = Y.map((y) => crest(loop, y));
  if (!C.every(Boolean)) return null;
  const slim = (P) => (P.every((p) => Math.abs(p[0] - P[0][0]) < 1e-6) ? [P[0], P.at(-1)] : P);
  const R = slim(C.map((c, i) => [c.right[0], Y[i]]));
  const L = slim(C.map((c, i) => [c.left[0] + step, Y[i]]).reverse());
  const long = (P) => P.slice(1).reduce((q, p, i) => q + Math.hypot(p[0] - P[i][0], p[1] - P[i][1]), 0);
  return { loop: chain(...R, ...L, R[0]), L: long(R) + long(L) };
}
// Places for n round things of the radius r: inside the plate, clear of everything else, as far from one another as they go
export function places(n, r, inPlate, avoid, circles, box) {
  const C = [];
  for (let x = box[0]; x <= box[2]; x += 2)
    for (let y = box[1]; y <= box[3]; y += 2) {
      const p = [+x.toFixed(2), +y.toFixed(2)];
      if (
        inPlate(p, r) &&
        circles.every((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) >= r + q[2]) &&
        avoid.every((P) => !within(p, P) && toEdge(p, P) >= r + 2)
      )
        C.push(p);
    }
  if (C.length < n) return null;
  const out = [C.reduce((a, b) => (b[0] - Math.abs(b[1]) * 0.01 > a[0] - Math.abs(a[1]) * 0.01 ? b : a))]; // the one nearest to the bend first
  while (out.length < n) {
    let best = null;
    let far = 0;
    for (const p of C) {
      const m = Math.min(...out.map((q) => Math.hypot(q[0] - p[0], q[1] - p[1])));
      if (m > far) {
        far = m;
        best = p;
      }
    }
    if (far < 2 * r + 2) return null;
    out.push(best);
  }
  return out;
}

// Whether a pilot may go into this round hole: it lies in the flat base, clear of the bends
const forPilot = (q, { S, tall, up, dn, face }) =>
  q &&
  q.d >= Math.max(3, S) &&
  q.c[1] < (up ? face(up) - up.r - q.d / 2 - 2 : tall / 2 - q.d / 2 - 2) &&
  q.c[1] > (dn ? face(dn) + dn.r + q.d / 2 + 2 : -tall / 2 + q.d / 2 + 2);

// The strip: its edges are the straight ends of the part where it has them; and what the notches and the last cut take out
function stripOf({ v, S, w, tall, outer, holes, up, dn }) {
  const a = v.web > 0 ? v.web : Math.max(6, roundUp(2.5 * S + 2, 0.5));
  need(a >= 2 * S + 1 && a >= 4, `Parçalar arası en az ${f2(Math.max(4, 2 * S + 1))} mm olmalı`);
  const step = +roundUp(w + a, 0.1).toFixed(2);
  const probe = [crest(outer, tall / 2 - 0.02), crest(mirrored(outer), tall / 2 - 0.02)];
  const side = webs(S, w, tall)[1];
  const edge = probe.map((c) => (c?.flat ? tall / 2 : tall / 2 + side));
  const mid = (edge[0] - edge[1]) / 2;
  const B = edge[0] + edge[1];
  // the faces of the legs, inside: there the island of the die ends; the web keeps clear of the bends
  const face = (f) => f.y - (f.s * zone(PI / 2, f.r, S)) / 2 + f.s * f.r;
  const r = Math.max(up?.r || 0, dn?.r || 0);
  const keep = Math.max(5.5, r + 1);
  const rimWeb = Math.max(4, 0.12 * tall);
  const y1 = up ? face(up) - keep : tall / 2 - rimWeb;
  const y0 = dn ? face(dn) + keep : -tall / 2 + rimWeb;
  need(y1 - y0 >= Math.max(6, 3 * S), "Düz taban köprü için çok dar; bu kalıp tipi uygun değil");
  const cutter = v.stopby === "side";
  need(
    !cutter || (probe[0]?.flat && Math.abs(probe[0].a[0] - probe[0].b[0]) >= 4),
    "Yan çakı için kolun ucu düz olmalı; adımı sağlayan olarak dayama pimini seçin",
  );
  const led = holes.some((q) => forPilot(roundOf(q), { S, tall, up, dn, face }));
  const trim = cutter ? row(TRIM, S)[1] : 0;
  const ex = led ? 0.05 : 0; // with pilots the strip may come a little too far: they draw it back
  const notch = [
    notchOf(outer, y1, step, edge[0], cutter && { trim, ex }),
    notchOf(mirrored(outer), -y0, step, edge[1]),
  ];
  const lower = notch[1] && { ...notch[1], loop: mirrored(notch[1].loop) };
  const last = webOf(outer, y0 - LAP, y1 + LAP, step);
  need(notch[0] && lower && last, "Parçanın çevresi bant üstünde çözülemedi");
  const N2 = [notch[0], lower];
  return { a, step, probe, side, edge, mid, B, face, y1, y0, last, N2, trim, ex };
}

// The stations: where the holes, the notches, the stop, the pilots, the bend and the last cut stand
function stationsOf({ v, S, warn, tall, holes, up, dn, step, face, N2, levels, apart, cams, camApart, shapes }) {
  const at = (loop, i) => moved(loop, 0, [i * step, 0]);
  const set = [];
  const H = holes
    .map((loop) => ({ loop, round: roundOf(loop), ...along(loop), ...inside(loop) }))
    .sort((p, q) => q.A - p.A);
  const free = (P) => set.every((Q) => gap(P, Q) >= v.mw);
  H.forEach((q) => {
    let i = 0;
    while (i < 6 && !free(points(at(q.loop, i), 12))) i++;
    need(i < 6, "Delikler dişi plakada birbirine çok yakın; en az et değerini küçültün");
    q.st = i;
    const b = boxOfPts(points(q.loop, 5));
    q.w = q.round?.d || Math.min(b[2] - b[0], b[3] - b[1]);
    set.push(points(at(q.loop, i), 12));
  });
  let gn = H.length ? Math.max(...H.map((q) => q.st)) : 0;
  const late = v.notch === "same" ? 0 : 1; // the second notch comes a step after the first, or in the same station
  const cutHere = (g) => N2.every((q, i) => free(points(at(q.loop, g + i * late), 12)));
  // what is pressed in comes after the holes, so that it finds the pilots, and before the notches
  const pressed = (i) => shapes.every((q) => free(points(at(q.mouth, i), 8)));
  let kf = null;
  if (shapes.length) {
    kf = H.length ? gn + 1 : 0;
    while (kf < 9 && !pressed(kf)) kf++;
    need(pressed(kf), "Delik istasyonu ile kabartma istasyonu arasında yeterli et kalmıyor");
    shapes.forEach((q) => set.push(points(at(q.mouth, kf), 8)));
    gn = kf + 1;
  }
  while (gn < 12 && !cutHere(gn)) gn++;
  need(cutHere(gn), "Delik istasyonu ile çentik istasyonu arasında yeterli et kalmıyor");
  const Nb = gn + 3;
  // the stop stands behind the notches, where the die is still wide; then the bends, the outermost ones first, and the last cut
  const bendAt = (k) => Nb + (levels - 1 - k) * apart;
  const Ncam = cams.length ? bendAt(0) + camApart : null;
  const Nc = (Ncam ?? bendAt(0)) + 1;
  const inner = [up && face(up), dn && face(dn)];
  const rounds = H.filter((q) => forPilot(q.round, { S, tall, up, dn, face }));
  const places = [
    ...(kf === null ? [] : [kf]),
    gn + 1,
    ...Array.from({ length: levels }, (_, i) => bendAt(levels - 1 - i)),
    ...(Ncam ? [Ncam] : []),
    Nc,
  ];
  const pilots = [];
  if (rounds.length) {
    let best = [rounds[0]];
    let far = 0;
    rounds.forEach((p, i) =>
      rounds.slice(i + 1).forEach((q) => {
        const d = Math.hypot(p.round.c[0] - q.round.c[0], p.round.c[1] - q.round.c[1]);
        if (d > far) {
          far = d;
          best = [p, q];
        }
      }),
    );
    // over the slides of the cam station only where a pilot ends above them or goes down into the stem between them
    const clear = (q, i) =>
      i < Ncam ||
      cams.every((c) => {
        const in2 = (face(c.s > 0 ? up : dn) - q.c[1]) * c.s;
        return in2 >= c.stem + q.d / 2 + 1 || c.deep > c.dive + 5 + q.d / 2;
      });
    best.forEach((q) =>
      places
        .filter((i) => clear(q.round, i))
        .forEach((i) =>
          pilots.push({
            c: [q.round.c[0] + i * step, q.round.c[1]],
            d: +(q.round.d - 0.05).toFixed(3),
            hole: q.round.d,
          }),
        ),
    );
  } else
    warn.push(
      "Tabanda arama pimi için uygun yuvarlak delik yok; adım yalnız dayamayla sağlanır. Tabana en az 3 mm çaplı bir delik ekleyin",
    );
  return { at, H, gn, late, Nb, Nc, Ncam, bendAt, inner, pilots, kf };
}

// The forces of cutting, bending, stripping and holding, in N
function forcesOf({ S, Rm, F, tau, last, N2, H }) {
  const Sp = clearance(S, tau);
  H.forEach((q) => {
    q.F = q.L * S * tau * factor(q.w, S);
  });
  const Fn = N2.map((q) => q.L.L * S * tau);
  const Fc = last.L * S * tau;
  const Fcut = Fn[0] + Fn[1] + Fc + H.reduce((s, q) => s + q.F, 0);
  const sumL = F.reduce((s, f) => s + f.L, 0);
  const Pb = 0.22 * S * sumL * Rm;
  const hold = 0.3 * Pb;
  const [, k1, k2] = row(PULL, S);
  const Fs = Math.max(k1, k2) * Fcut;
  return { Sp, Fn, Fc, Fcut, sumL, Pb, hold, Fs };
}

// The bends: the legs that they turn, the radii and gaps, and the plates that follow from them
function bendOf({ v, S, Rm, warn, E, F, tall, P0, edge, B, face, inner, pilots, Fcut, bendAt, cams, shapes }) {
  const r = Math.max(...F.map((f) => f.r));
  const end = tall / 2;
  const sides = [1, -1].map((s) =>
    F.filter((f) => f.s === s)
      .sort((a, b) => a.k - b.k)
      .map((f) => ({ ...f, Y: f.s * f.y })),
  );
  const chain = (f) => sides[f.s > 0 ? 0 : 1];
  const legs = F.map((f) => {
    const X = P0.filter((p) => (p[1] - f.y) * f.s > 0).map((p) => p[0]);
    const [lo, hi] = heightsOfLeg(chain(f), S, f.k, end);
    return {
      ...f,
      st: bendAt(f.k),
      face: face(f),
      x0: Math.min(...X),
      x1: Math.max(...X),
      lo,
      hi,
      H: f.dn ? S - lo : hi,
    };
  });
  const tallest = Math.max(...legs.map((q) => q.H));
  const rm = mouthOf(S);
  const gapW = +wallGap(S, tallest, v.tol).toFixed(3);
  const Db = roundUp(rm + r + 2 * S + 2, 0.5);
  const da = openBy(S, r, rm, Rm, E);
  const least = leastRadius(S, Rm, E);
  need(tallest <= 70, "Kol boyu 70 mm'yi aşıyor; bu kalıp tipi uygun değil");
  legs.forEach((q) => {
    q.nose = noseOf(chain(q), S, q.k, { rm, gap: gapW, dive: Db, end });
    need(
      !q.nose?.bad,
      "İki büküm arası bükme zımbasına yetmeyecek kadar kısa; bükülmüş uç zımbaya çarpar. Ara ölçüyü büyütün ya da bükümü ayrı kalıpta yapın",
    );
  });
  // the flat piece of a leg between its bend and the next one, or its end; at the end the shortest place of the outline counts
  const shortest = Math.min(
    ...legs.map((q) => {
      const next = chain(q)[q.k + 1];
      if (next) return next.Y - zone(PI / 2, next.r, S) / 2 - q.s * q.y - zone(PI / 2, q.r, S) / 2 + q.r + S;
      const turned = P0.map(([x, y]) => [y, -x]);
      return reach(turned, { ...q, x: q.y, y0: -q.x1, y1: -q.x0 }, q.s)[0] - zone(PI / 2, q.r, S) / 2 + q.r + S;
    }),
  );
  const T = +(S + Math.max(Db, heightOf(shapes, true)) + 1).toFixed(2);
  const nose = Math.max(0, ...pilots.map((p) => 0.5 * p.d));
  const ds = screwOf(B, S);
  const [capD, capH] = CAPS[ds];
  const deep = Math.max(S, ...legs.map((q) => S - q.lo));
  const high = Math.max(S, ...legs.map((q) => q.hi));
  const slim = Math.max(0, ...legs.map((q) => q.nose?.h || 0));
  // a bend that goes up: how far the strip is lifted over the block that makes it
  const rise = Math.max(
    legs.some((q) => !q.dn) ? Math.ceil(Db + 2) : 0,
    shapes.length ? Math.ceil(Math.max(...shapes.map((q) => q.h)) + 1.5) : 0,
  );
  const h = plateFor(
    Math.max(
      22,
      Math.cbrt(Fcut / 9.80665),
      deep - S + 3,
      Db + 4 + nose + 1,
      2.2 * ds + 3,
      heightOf(shapes, true) + 9,
      ...cams.map((q) => Math.max(q.room, deep - S + 7)),
    ),
    "Dişi plaka",
    warn,
  );
  const ts = plateFor(
    Math.max(18, Db + 4, rise ? rise + 6 : 0, heightOf(shapes, false) + 9, slim && slim + rm, high - S - 3),
    "Sıyırıcı plaka",
    warn,
  );
  const island = (inner[0] ?? edge[0]) - (inner[1] ?? -edge[1]);
  return { legs, rm, gapW, Db, da, least, shortest, T, ds, capD, capH, h, ts, island, r, deep, high, slim, rise };
}
const screwOf = (B, S) => (B <= 110 && S <= 2 ? 8 : 10);
const heelOf = (w, ds) => Math.max(w, 2 * EDGE + 5 * ds);
// How wide the die and the stripper may be from each station on, in steps along the strip: [{ x, die: [lower, upper], pad: [lower, upper] }]
function lanesOf({ legs, step, gapW }) {
  const at = [...new Set(legs.map((q) => q.st))].sort((a, b) => a - b);
  const now = { die: [-Infinity, Infinity], pad: [-Infinity, Infinity] };
  return at.map((st) => {
    for (const q of legs.filter((f) => f.st === st)) {
      const i = q.s > 0 ? 1 : 0;
      now.die = now.die.map((c, k) => (k === i ? q.face + (q.dn ? 0 : q.s * gapW) : c));
      now.pad = now.pad.map((c, k) => (k === i ? q.face + (q.dn ? q.s * gapW : 0) : c));
    }
    return { x: (st - 0.5) * step, die: now.die, pad: now.pad };
  });
}
// A thing that the strip passes under or over at a side: the tool that turns the leg, and how strong it is
function toolsOf({ legs, mid, B, gapW, step, h, Db, Pb, sumL }) {
  return legs.map((q) => {
    const y = q.s * (q.face - mid) + gapW; // less than 0 where the base lies off the middle
    const t0 = roundUp(Math.max(20, B / 2 + 2 - y), 0.5);
    const L = q.x1 - q.x0 + 2;
    const F = (Pb * q.L) / sumL;
    let t = t0;
    const bend = (x) => (F * (h + Db)) / ((L * x * x) / 6);
    if (!q.dn) while (bend(t) > 150) t += 5;
    return {
      s: q.s,
      k: q.k,
      st: q.st,
      dn: q.dn,
      in: q.face + q.s * gapW,
      y,
      t,
      nose: q.nose,
      stress: Math.max(q.dn ? 0 : bend(t), q.nose ? (F * q.nose.h) / ((L * q.nose.t ** 2) / 6) : 0),
      x0: q.st * step + q.x0 - 1,
      x1: q.st * step + q.x1 + 1,
    };
  });
}

// The size of the plates and the rubber springs of the stripper: the cheapest pair that finds its place
function springsOf({
  v,
  step,
  mid,
  B,
  y1,
  y0,
  last,
  N2,
  at,
  H,
  gn,
  late,
  edge,
  trim,
  block,
  Nb,
  Nc,
  pilots,
  Fn,
  Fc,
  Fcut,
  sumL,
  Pb,
  need2,
  legs,
  gapW,
  lanes,
  wall,
  T,
  ds,
  capD,
  slides,
  shapes,
  kf,
}) {
  const xl0 = Math.min(-step / 2, ...H.map((q) => boxOfPts(points(at(q.loop, q.st)))[0])) - 14;
  const stopGap = gn + 1;
  const xn0 = (Nb - 0.5) * step;
  const xr0 = Math.max(
    Nc * step + boxOfPts(points(last.loop))[2] + Math.max(10, v.mw),
    ...slides.map((q) => q.x + q.half + q.rail.w + q.body + 2),
  );
  const Yw = Math.max(
    ...wall.map((q) => q.y + q.t),
    ...slides.map((q) => q.s * (q.face - mid) + q.back + q.thick + EDGE),
  );
  const Pk = slides.reduce((s, q) => s + q.down, 0);
  const press0 = v.eks * (Fcut + Pb + Pk + need2 + shapes.reduce((s, q) => s + q.F, 0));
  const press1 = PRESSES.find((p) => p * 1000 >= press0);
  need(press1, "Gereken kuvvet listedeki en büyük presi aşıyor");
  const shank = SHANKS[press1 <= 100 ? 1 : press1 <= 250 ? 2 : press1 <= 800 ? 3 : 4];
  const C = [
    ...H.map((q) => [q.F, [q.c[0] + q.st * step, q.c[1]]]),
    ...N2.map((q, i) => [Fn[i], [q.L.c[0] + (gn + i * late) * step, i ? -q.L.c[1] : q.L.c[1]]]),
    [Fc, [(Nc + 0.5) * step, (y0 + y1) / 2]],
    ...legs.map((q) => [Pb * (q.L / sumL), [q.st * step, q.face + q.s * gapW]]),
    ...shapes.map((q) => [q.F, [along(q.base).c[0] + kf * step, along(q.base).c[1]]]),
    ...slides.map((q) => [q.down, [q.x, q.face + q.s * q.back]]),
  ];
  const sumF = C.reduce((s, q) => s + q[0], 0);
  const cop = [0, 1].map((i) => C.reduce((s, [f, p]) => s + f * p[i], 0) / sumF);
  const openings = [
    ...H.map((q) => points(at(q.loop, q.st), 12)),
    ...N2.map((q, i) => points(at(q.loop, gn + i * late), 8)),
    ...(block ? [block.P] : []),
    points(at(last.loop, Nc)),
    ...shapes.flatMap((q) => Array.from({ length: q.dn ? 1 : Nc - kf + 1 }, (_, i) => points(at(q.mouth, kf + i), 8))),
  ];
  // pins beside the strip; behind the side cutter its block guides the strip
  const guidesAt = (x0) => [
    [x0 + 8, edge[0] + trim + 3.1],
    [x0 + 8, -edge[1] - 3.1],
    ...(block ? [] : [[(gn + 1) * step, edge[0] + 3.1]]),
    [(gn + 1) * step, -edge[1] - 3.1],
  ];
  let pad = null;
  const mx = (xl0 + xr0) / 2;
  for (const [D, rodD, L] of RUBBER) {
    const screw = SCREWS.filter((q) => q[0] < rodD).at(-1);
    if (!screw) continue;
    for (const L0 of L) {
      const pre = Math.max(1, 0.04 * L0);
      const sum = T + pre;
      if (sum > RUBBER_MOST * L0) continue;
      const one = pushOf(D, rodD, sum / L0);
      const n = Math.max(4, Math.ceil(need2 / one));
      if (n > 14) continue;
      const Y = roundUp(
        Math.max(
          B / 2 + 9 + Math.max(D * BULGE + 4, 2 * EDGE),
          Yw + 8,
          shank[0] / 2 + capD + 12,
          block ? block.y1 - mid + 2 * EDGE : 0,
        ),
        5,
      );
      const X = roundUp((xr0 - xl0) / 2, 2.5);
      const box = [mx - X, mid - Y, mx + X, mid + Y];
      const cost = 4 * X * Y * 0.02 + n * D * 2 + 6 * L0;
      if (pad && pad.cost <= cost) continue;
      const xs = X - EDGE;
      const ys = Y - EDGE;
      const bolts = [-1, 1].flatMap((i) => (X > 90 ? [-1, 0, 1] : [-1, 1]).map((j) => [mx + j * xs, mid + i * ys]));
      const pinsU = [
        [mx - xs + 2.4 * ds, mid + ys],
        [mx + xs - 2.4 * ds, mid - ys],
      ];
      const inPlate = ([x, y], q) =>
        x - q >= box[0] + 4 &&
        x + q <= box[2] - 4 &&
        y - q >= box[1] + 4 &&
        y + q <= box[3] - 4 &&
        lanes.every((l) => x + q < l.x - 2 || (y - q >= l.pad[0] + 2.5 && y + q <= l.pad[1] - 2.5));
      const rr = (D * BULGE) / 2 + 0.5;
      const spots = places(
        n,
        rr,
        inPlate,
        openings,
        [
          ...bolts.map((p) => [...p, capD / 2 + 2]),
          ...pinsU.map((p) => [...p, ds / 2 + 2]),
          ...pilots.map((p) => [...p.c, p.d / 2 + 3.5]),
          [...cop, shank[0] / 2 + 1],
          ...guidesAt(mx - X).map((p) => [...p, 5.5]),
        ],
        box,
      );
      if (!spots) continue;
      pad = {
        cost,
        D,
        rod: rodD,
        L0,
        n,
        len: +(L0 - sum).toFixed(2),
        F: n * one,
        F0: n * pushOf(D, rodD, pre / L0),
        screw,
        spots,
        X,
        Y,
        bolts,
        pinsU,
        guides: guidesAt(mx - X),
      };
    }
  }
  need(
    pad,
    "Sıyırıcı için gereken lastik yaylar kalıba sığmıyor; parçalar arasını büyütün ya da bükmeyi ayrı kalıpta yapın",
  );
  return { xl0, stopGap, xn0, shank, cop, pad, mx };
}

// The press, the stop and the heights of the closed die
function heightsOf({
  v,
  S,
  warn,
  w,
  tall,
  P0,
  up,
  a,
  step,
  y1,
  pilots,
  Fcut,
  Pb,
  T,
  ds,
  capH,
  h,
  ts,
  stopGap,
  wall,
  shank,
  pad,
  block,
  rise,
  slides,
  shapes,
}) {
  const total =
    Fcut + Pb + pad.F + [...slides.map((q) => q.down), ...shapes.map((q) => q.F)].reduce((s, q) => s + q, 0);
  const need1 = v.eks * total;
  const press = PRESSES.find((p) => p * 1000 >= need1);
  need(press, "Gereken kuvvet listedeki en büyük presi aşıyor");
  // stop: in the notch behind the first one, against the leading edge of the part there
  const rs = +Math.min(3, (a - 0.8) / 2).toFixed(2);
  const ystop = up ? (Math.max(y1, up.y) + tall / 2) / 2 : (y1 + tall / 2) / 2;
  const hit = !block && touch(P0, [w / 2 + a / 2, ystop], [-0.02, 0], rs);
  const stop = hit && { x: +(hit[0] + stopGap * step + (pilots.length ? 0.05 : 0)).toFixed(3), y: hit[1], r: rs };
  need(stop || block, "Dayama pimi çentiğe sığmıyor");
  const hd = Math.max(...wall.map((q) => q.t));
  const a1 = upTo(Math.max(2.2 * ds + 1, 18), [18, 22, 28, 38]);
  const ps = Math.min(a1 - 4, Math.max(0, pad.len - 6));
  const Op = +(pad.len - ps).toFixed(2);
  const l = a1 + Op + ts + S + 1;
  const tb = Fcut > 250e3 ? 10 : 8;
  const lift = 6;
  const spring = rise && lifterOf(rise);
  const t1 = plateFor(Math.max(28, 1.25 * h * 0.8, capH + 14, spring ? spring.room : 0), "Alt taban", warn);
  const t2 = plateFor(Math.max(22, shank[5] - shank[3] + 1, capH + 9, lift + T + pad.screw[3] + 2), "Üst taban", warn);
  const shut = +(t1 + h + S + ts + Op + a1 + tb + t2).toFixed(2);
  const post = postFor(4 * pad.X * pad.Y);
  const land = row(LAND, S)[1];
  return { total, need1, press, stop, hd, a1, ps, Op, l, tb, lift, t1, t2, shut, post, land, spring };
}
// The pins that lift the strip: a head under the die, a spring below it in the shoe, a plug under the spring
const LIFTER = { d: 8, D: 12, head: 4, plug: 8 };
function lifterOf(rise) {
  const [D, rod, L] = SPRINGS[1];
  const [L0, rate] = L.find((q) => (rise + 2) / q[0] <= 0.4) || L.at(-1);
  need((rise + 2) / L0 <= 0.4, "Bandı kaldıran yayların yolu yetmiyor; sac bu kalıp tipi için çok kalın");
  const len = L0 - rise - 2;
  return {
    ...LIFTER,
    spring: D,
    rod,
    L0,
    rate,
    len,
    room: Math.ceil(rise + LIFTER.head + len + LIFTER.plug),
    F0: 2 * rate,
    F: (rise + 2) * rate,
  };
}
// Where they stand: under metal that is there at every station from theirs on, clear of every opening and of what the strip loses later
function liftersOf({
  rise,
  step,
  edge,
  lanes,
  legs,
  H,
  N2,
  last,
  at,
  gn,
  late,
  Nc,
  pilots,
  stop,
  block,
  pad,
  xl0,
  xr,
  shapes,
  kf,
}) {
  if (!rise) return [];
  const r = 7;
  const gone = [
    ...H.flatMap((q) => Array.from({ length: Nc - q.st + 1 }, (_, i) => points(at(q.loop, q.st + i), 12))),
    ...N2.flatMap((q, i) =>
      Array.from({ length: Nc - gn - i * late + 1 }, (_, g) => points(at(q.loop, gn + i * late + g), 8)),
    ),
    points(at(last.loop, Nc)),
    ...(block ? [block.P] : []),
    ...shapes.flatMap((q) => Array.from({ length: Nc - kf + 1 }, (_, i) => points(at(q.mouth, kf + i), 8))),
  ];
  const flat = legs.map((q) => ({ x: (q.st - 0.5) * step, s: q.s, y: q.face - q.s * (q.r + 1) }));
  const inPlate = ([x, y], q) =>
    x + q <= xr &&
    y + q <= edge[0] - 1 &&
    y - q >= -edge[1] + 1 &&
    lanes.every((l) => x + q < l.x - 2 || (y - q >= l.die[0] + 2.5 && y + q <= l.die[1] - 2.5)) &&
    flat.every((l) => x + q < l.x - 1 || (l.s > 0 ? y + 4 <= l.y : y - 4 >= l.y));
  const circles = [
    ...pilots.map((p) => [...p.c, p.d / 2 + 4]),
    ...(stop ? [[stop.x, stop.y, stop.r + 3]] : []),
    ...pad.guides.map((p) => [...p, 6]),
  ];
  for (const n of [6, 5, 4, 3, 2]) {
    const P = places(n, r, inPlate, gone, circles, [xl0, -edge[1], xr, edge[0]]);
    if (P) return P;
  }
  return need(false, "Bandı kaldıran pimlere yer kalmıyor; tabanı ya da parçalar arasını büyütün");
}

export const PROGDIES = {
  dieprog: {
    label: "Bükmeli Adımlı Kalıp",
    group: "kalip",
    icon: "Workflow",
    // Source: S. Ataşimşek, Sac Kalıpları (1977), 1., 2. ve 7. bölüm; istasyon düzeni bu programın kuralıdır
    note: "Delme, çentik açma, bükme ve ayırma tek kalıpta, her vuruşta bir parça. Bükümler bant boyunca yatar; birden çok büküm uçtan tabana doğru, her kademe ayrı istasyonda, aşağı ya da yukarı yapılır. Ucu tabanın altına dönen kolu (C biçimi) önce zımba indirir, sonra kam kızağı ucunu içeri büker. Parçalar ayırma istasyonuna kadar tabanlarındaki köprüyle birbirine bağlı kalır.",
    inputs: [
      { k: "part", l: "Bükümlü parça", t: "part", d: PROGSAMPLE },
      sel("way", "Bu kalıpta yapılacak büküm", "auto", (v) => [
        ["auto", "Kendiliğinden"],
        ...waysHere(v.part, v.S).map((w) => [w.id, w.l]),
      ]),
      num("S", "Sac kalınlığı", "mm", 1),
      { k: "mat", l: "Sac malzemesi", t: "mat", d: "Çelik" },
      num("Rm", "Çekme dayanımı", "MPa", 360, { when: (v) => !v.mat }),
      num("tol", "Sac kalınlık toleransı (artı)", "mm", 0.05),
      sel("notch", "Çentik zımbaları", "stag", [
        ["stag", "Şaşırtmalı (biri bir adım sonra)"],
        ["same", "Karşılıklı, aynı istasyonda"],
      ]),
      sel("stopby", "Adımı sağlayan", "pin", [
        ["pin", "Dayama pimi"],
        ["side", "Yan çakı (çentik zımbasıyla birlikte)"],
      ]),
      num("web", "Parçalar arası (0: kendiliğinden)", "mm", 0),
      num("es", "Deliğin esneme payı", "mm", 0.015),
      num("mw", "Dişide en az et", "mm", 5),
      sel(
        "tool",
        "Zımba ve dişi çeliği",
        "2379",
        Object.entries(TOOLS).map(([k, [n]]) => [k, n]),
      ),
      num("eks", "Pres emniyet katsayısı", "", 1.5),
      num("rate", "Vuruş sayısı", "1/dk", 40),
    ],
    run(v) {
      const { S, part, Rm } = v;
      const warn = [];
      const pass = (x) => x === true;
      const E = v.E > 0 ? v.E : 210000;
      need(part?.loops?.length, "Önce parçayı modelden okuyun");
      need(part.folds?.length, "Bu parçada büküm yok; düz parça için KESMEKALIBI yeterli");
      need(S >= 0.3 && S <= 3, "Bu kalıp için sac kalınlığı 0,3 ile 3 mm arasında olmalı");
      need(Rm > 0, "Malzemenin çekme dayanımı bilinmiyor; Elle yazacağım seçeneğiyle girin");
      need(v.eks >= 1, "Pres emniyet katsayısı 1 ya da daha büyük olmalı");
      need(v.mw >= 2, "Dişide en az et 2 mm'den küçük olamaz");
      need(v.tol <= S / 2, "Kalınlık toleransı sac kalınlığının yarısından küçük olmalı");
      const ways = waysHere(part, S);
      need(ways.length, "Bu kalıp bant boyunca yatan 90° bükümler içindir; parçada 90° büküm yok");
      const size = (w) =>
        (w.chain ? 1e9 : 0) +
        w.on.length * 1e6 +
        w.on.reduce(
          (s, i) =>
            s + Math.hypot(part.folds[i].p2[0] - part.folds[i].p1[0], part.folds[i].p2[1] - part.folds[i].p1[1]),
          0,
        );
      const way = ways.find((w) => w.id === v.way) || ways.reduce((m, w) => (size(w) > size(m) ? w : m));
      const { loops, F, w, h: tall, stamps = [] } = onStrip(part, way);
      const [outer, ...holes] = loops;
      const tau = 0.8 * Rm;
      const P0 = points(outer, 4);
      const up = F.find((f) => f.s > 0 && !f.k); // the bends next to the base
      const dn = F.find((f) => f.s < 0 && !f.k);
      const lips = way.chain?.cam ? F.filter((f) => f.k) : []; // made by the slides, after the legs
      const bends = F.filter((f) => !lips.includes(f));
      const levels = Math.max(...bends.map((f) => f.k)) + 1;
      const cams = camsOf({ lips, bends, S, tol: v.tol, tall });
      const { a, step, probe, side, edge, mid, B, face, y1, y0, last, N2, trim, ex } = stripOf({
        v,
        S,
        w,
        tall,
        outer,
        holes,
        up,
        dn,
      });
      const shapes = shapesOf({
        ...{ part, stamps, S, Rm, E, up, dn, tall, outer, holes, warn },
        cam: cams.length > 0,
      });
      const Pf = shapes.reduce((s, q) => s + q.F, 0);
      // behind a bend that goes down stands a heel block, which needs its own length before the next bend
      const heeled = bends.some((f) => f.dn && f.k > 0);
      const apart = heeled ? Math.ceil((heelOf(w + 2, screwOf(B, S)) + 3) / step) : 1;
      const camApart = Math.ceil(
        (heelOf(w + 2, screwOf(B, S)) + halfOf(w, screwOf(B, S)) + 4) / step - 0.5, // behind the block of the punch that bends the legs
      );
      const { at, H, gn, late, Nb, Nc, Ncam, bendAt, inner, pilots, kf } = stationsOf({
        v,
        S,
        warn,
        tall,
        holes,
        up,
        dn,
        step,
        face,
        N2,
        levels,
        apart,
        cams,
        camApart,
        shapes,
      });
      // the block that the shoulder of the strip meets, a step behind the shoulder that the side cutter leaves
      const block = trim
        ? { x: +(N2[0].a[0] + (gn + 1) * step + ex).toFixed(3), y0: edge[0] + 0.1, y1: edge[0] + trim + BLOCK.deep }
        : null;
      if (block) {
        block.x1 = block.x + BLOCK.w;
        block.P = [
          [block.x, block.y0],
          [block.x1, block.y0],
          [block.x1, block.y1],
          [block.x, block.y1],
        ];
        need(
          block.x1 < (Nb - 0.5) * step - 1,
          "Adım yan çakının dayamasına yetmeyecek kadar kısa; adımı sağlayan olarak dayama pimini seçin",
        );
      }
      const { Sp, Fn, Fc, Fcut, sumL, Pb, hold, Fs } = forcesOf({ S, Rm, F: bends, tau, last, N2, H });
      const { legs, rm, gapW, Db, da, least, shortest, T, ds, capD, capH, h, ts, island, r, deep, high, rise } = bendOf(
        {
          v,
          S,
          Rm,
          warn,
          E,
          F: bends,
          tall,
          P0,
          edge,
          B,
          face,
          inner,
          pilots,
          Fcut,
          bendAt,
          cams,
          shapes,
        },
      );
      const slides = camDie({ cams, legs, st: Ncam, step, h, ds, gapW, Rm, S, island, tb: 0.02 });
      const lanes = lanesOf({ legs, step, gapW });
      const wall = toolsOf({ legs, mid, B, gapW, step, h, Db, Pb, sumL });
      // the stripper itself makes the bends that go up
      const Pu = legs.reduce((q, f) => q + (f.dn ? 0 : (Pb * f.L) / sumL), 0);
      const Pg = shapes.reduce((q, f) => q + (f.dn ? 0 : f.F), 0); // and presses the shapes that go up
      const need2 = Math.max(Fs, hold + 1.2 * (Pu + Pg) + (rise ? 6 * lifterOf(rise).F : 0));
      const { xl0, stopGap, xn0, shank, cop, pad, mx } = springsOf({
        v,
        step,
        mid,
        B,
        y1,
        y0,
        last,
        N2,
        at,
        H,
        gn,
        late,
        edge,
        trim,
        block,
        Nb,
        Nc,
        pilots,
        Fn,
        Fc,
        Fcut,
        sumL,
        Pb,
        need2,
        legs,
        gapW,
        lanes,
        wall,
        T,
        ds,
        capD,
        slides,
        shapes,
        kf,
      });
      const { total, need1, press, stop, hd, a1, ps, Op, l, tb, lift, t1, t2, shut, post, land, spring } = heightsOf({
        v,
        S,
        warn,
        w,
        tall,
        P0,
        up,
        a,
        step,
        y1,
        pilots,
        Fcut,
        Pb,
        T,
        ds,
        capH,
        h,
        ts,
        stopGap,
        wall,
        shank,
        pad,
        block,
        rise,
        slides,
        shapes,
      });
      const lifters = liftersOf({
        ...{ rise, step, edge, lanes, legs, H, N2, last, at, gn, late, Nc, pilots, stop, block, pad, xl0, shapes, kf },
        xr: Nc * step + boxOfPts(points(last.loop))[0], // behind the last cut lies no strip
      });
      need(shut - t1 - 6 > T + rise + high, "Kollar bu kalıp tipi için çok uzun");
      // the block behind each bending punch takes its side thrust; it meets the punch above the slim nose
      const slim = Math.max(0, ...wall.map((q) => (q.dn && q.nose?.h) || 0));
      const heelH = h + S + rm + 5 + slim;
      const thrust = (Pb / bends.length) * (heelH - 5);
      const heelL = heelOf(Math.max(...wall.map((q) => q.x1 - q.x0)), ds);
      const heelAt = (t) => thrust / ((heelL * t * t) / 6);
      let th = Math.max(25, 2 * ds + 10);
      while (heelAt(th) > 150) th += 5;
      const lf = l - a1;
      const buckle = H.map((q) => {
        const d = q.round ? q.round.d + v.es : null;
        const I = d ? (PI * d ** 4) / 64 : q.I;
        return (2 * PI * PI * E * I) / (lf * lf) / q.F;
      });
      const worst = buckle.length ? Math.min(...buckle) : 0;
      const area = inside(outer).A - H.reduce((s, q) => s + q.A, 0);
      // the same strip for every bend that this die could make: each turns the part on it
      const options = ways.map((q) => {
        const o = { key: q.id, l: q.l, on: q === way, set: { way: q.id } };
        try {
          const n = onStrip(part, q);
          const [out0, ...in0] = n.loops;
          const st = stripOf({
            ...{ v, S, w: n.w, tall: n.h, outer: out0, holes: in0 },
            up: n.F.find((f) => f.s > 0 && !f.k),
            dn: n.F.find((f) => f.s < 0 && !f.k),
          });
          const net = inside(out0).A - in0.reduce((x, L) => x + inside(L).A, 0);
          const whole0 = st.B + st.trim;
          return { ...o, use: (net / (st.step * whole0)) * 100, t: `adım ${f2(st.step)}, bant ${f2(whole0)} mm` };
        } catch (x) {
          return { ...o, t: x.message, bad: true };
        }
      });
      // what a plain cutting die would make of the sheet with the part at any angle
      const margins = (x, y) => {
        const e = webs(S, x, y)[1];
        return [webs(S, y, y + 2 * e)[0], e];
      };
      const flat = layouts({ loops }, S, margins);
      const cross = layouts({ loops }, S, margins, [90])[0];
      options.push(
        {
          key: "cross",
          l: "Bükümler banda dik",
          use: cross.use * 100,
          t: "yalnız düz kesimde; bu kalıpta bükülen kol sonraki istasyona geçişi kapatır",
          bad: true,
        },
        {
          key: "best",
          l: `En az fire, ${f2(flat[0].th)}°`,
          use: flat[0].use * 100,
          t:
            flat[0].th % 180
              ? "yalnız düz kesimde; büküm ayrı kalıpta yapılır (KESMEKALIBI, sonra BUKMEKALIBI)"
              : "düz kesimde, bükümler yine bant boyunca",
          bad: true,
        },
      );
      const wide = B + trim; // the strip before the side cutter
      const use = area / (step * wide);
      const small = H.filter((q) => q.w < S).length;
      if (r < 1.5 * least)
        warn.push(
          `Büküm çizgisi bandın hadde yönüne paralel; iç yarıçap ${f2(r)} mm çatlamaya yakın olabilir (hadde yönüne dik bükümde en az ${f2(least)}). Bandı enine hadde yönlü kestirin ya da yarıçapı büyütün`,
        );
      if (small) warn.push(`Sac kalınlığından küçük ${small} delik var; zımba kırılabilir`);
      const bendList = [...new Set(legs.map((q) => q.st + 1))].sort((p, q) => p - q).join("., ");
      const near = H.filter((q) => {
        const b = boxOfPts(points(q.loop, 10));
        return F.some((f) => f.y > b[1] - r - 2 * S && f.y < b[3] + r + 2 * S);
      }).length;
      if (near) warn.push(`${near} delik büküme çok yakın (${f2(r + 2 * S)} mm içinde); bükülünce şekli bozulur`);
      const others = part.folds.length - way.on.length;
      if (!way.chain && chainsOf(part, S)?.why)
        warn.push(`Parçanın bütünü bu kalıpta bükülemez: ${chainsOf(part, S).why}`);
      if (others) warn.push(`Parçada başka ${others} büküm var; onlar bu kalıptan sonra ayrı kalıpta yapılmalı`);
      if (Math.abs(cop[0] - mx) > pad.X / 3)
        warn.push("Basınç merkezi kalıp ortasından uzak; bağlama sapı basınç merkezine kondu");
      if (island < 30)
        warn.push("Bükme adası dar olduğu için adada cıvataya yer kalmayabilir; dişi plaka geniş bölümünden bağlanır");
      const work =
        (shapes.reduce((s, q) => s + 0.5 * q.F * q.h, 0) +
          Fcut * 0.5 * S +
          Pb * 0.63 * Db +
          ((pad.F + pad.F0) / 2) * T) /
        1000;
      const shown = (q) => points(q, 6);
      const ghosts = [];
      const now = [];
      const first = xl0 - 6;
      const stations = Array.from({ length: Nc + 1 }, (_, i) => i);
      H.forEach((q) =>
        stations.forEach((i) => {
          if (i === q.st) now.push([shown(at(q.loop, i)), "p"]);
          else if (i > q.st) ghosts.push([shown(at(q.loop, i)), "n"]);
        }),
      );
      N2.forEach((q, i) => {
        const g0 = gn + i * late;
        now.push([shown(at(q.loop, g0)), "p"]);
        for (let g = g0 + 1; g <= Nc; g++) ghosts.push([shown(at(q.loop, g)), "n"]);
      });
      now.push([shown(at(last.loop, Nc)), "p"]);
      shapes.forEach((q) => now.push([shown(at(q.mouth, kf)), "m"]));
      const xe = (Nc + 0.5) * step + a / 2;
      const blocks = wall.map((q) => {
        const f = legs.find((x) => x.s === q.s && x.k === q.k);
        const y = [f.y, f.s > 0 ? edge[0] : -edge[1]];
        return [
          [
            [q.x0, y[0]],
            [q.x1, y[0]],
            [q.x1, y[1]],
            [q.x0, y[1]],
          ],
          q.dn ? "s" : "u",
        ];
      });
      const turned = slides.map((q) => {
        const y = [q.face - q.s * q.lip, q.face + q.s * S];
        return [
          [
            [q.x - q.half + 1, y[0]],
            [q.x + q.half - 1, y[0]],
            [q.x + q.half - 1, y[1]],
            [q.x - q.half + 1, y[1]],
          ],
          "u",
        ];
      });
      const gone = legs.map((f) => {
        const y = [f.face + f.s * S, f.s > 0 ? edge[0] + OVER : -edge[1] - OVER];
        const x = [(f.st + 0.5) * step - a / 2, xe];
        return [
          [
            [x[0], y[0]],
            [x[1], y[0]],
            [x[1], y[1]],
            [x[0], y[1]],
          ],
          "n",
        ];
      });
      const dots = [
        ...(stop ? [[stop.x, stop.y, stop.r, "w"]] : []),
        ...pilots.map((p) => [...p.c, p.d / 2, "e"]),
        ...lifters.map((p) => [...p, spring.d / 2, "d"]),
      ].map(([x, y, q, k]) => [points(circleLoop([x, y], 2 * q), 15), k]);
      return {
        warn,
        options,
        figure: {
          title: "Bant ve istasyonlar, üstten (besleme soldan sağa)",
          label: "Bükmeli adımlı kalıbın bant planı",
          polys: [
            [
              [
                [first, -edge[1]],
                [xe, -edge[1]],
                [xe, edge[0]],
                ...(trim
                  ? [
                      [N2[0].a[0] + gn * step, edge[0]],
                      [N2[0].a[0] + gn * step, edge[0] + trim],
                    ]
                  : []),
                [first, edge[0] + trim],
              ],
              "a",
            ],
            ...ghosts,
            ...gone,
            ...now,
            ...blocks,
            ...turned,
            ...(block ? [[block.P, "w"]] : []),
            ...dots,
          ],
          key: [
            ["p", "Bu vuruşta kesilen"],
            ...(legs.some((q) => q.dn) ? [["s", "Bu vuruşta aşağı bükülen kol"]] : []),
            ...(slides.length ? [["u", "Kam kızağının içeri büktüğü uç"]] : []),
            ...(shapes.length ? [["m", "Bu vuruşta basılan kabartma"]] : []),
            ...(legs.some((q) => !q.dn) ? [["u", "Bu vuruşta yukarı bükülen kol"]] : []),
            ...(rise ? [["d", "Bandı kaldıran pim"]] : []),
            ["w", block ? "Yan çakı dayaması" : "Dayama pimi"],
            ...(pilots.length ? [["e", "Arama pimi"]] : []),
            ["a", "Bant"],
          ],
        },
        out: {
          S,
          r,
          loops,
          F,
          legs,
          w,
          tall,
          step,
          a,
          edge,
          mid,
          B,
          y0,
          y1,
          notch: N2.map((q) => q.loop),
          last: last.loop,
          punches: H.map((q) => {
            const d = q.round ? q.round.d + v.es : null;
            return {
              loop: q.loop,
              st: q.st,
              c: q.round ? [q.round.c[0] + q.st * step, q.round.c[1]] : [q.c[0] + q.st * step, q.c[1]],
              d,
              sh: d ? (d >= 6 ? d : upTo(d + 2, [5, 6, 8, 10])) : null,
            };
          }),
          pilots,
          gn,
          late,
          trim,
          ex,
          block,
          Nb,
          Nc,
          inner,
          lanes,
          wall,
          levels,
          slides,
          shapes,
          kf,
          rise,
          high,
          slim,
          lifters,
          spring,
          gapW,
          rm,
          Db,
          da,
          T,
          ds,
          CAP: CAPS[ds],
          h,
          ts,
          a1,
          ps,
          Op,
          l,
          tb,
          lift,
          t1,
          t2,
          xn: xn0,
          mx,
          pad,
          stop,
          heelH,
          heelL,
          th,
          cop,
          shank,
          post,
          land,
          Sp,
          es: v.es,
          tool: TOOLS[v.tool],
          shut,
          press,
          F0: total,
          use,
          name: part.name,
          LAP,
          hd,
        },
        rows: [
          ["Kalıp", way.chain ? "Çok bükümlü" : way.on.length > 1 ? "U parça" : "L parça", word(way.l).split(": ")[1]],
          [
            "Bant genişliği",
            wide,
            trim
              ? `mm (yan çakı ${f2(trim)} mm keser)`
              : probe.every((c) => c?.flat)
                ? "mm (kolların ucu bandın kenarıdır)"
                : `mm (kenar payı ${f2(side)})`,
          ],
          ["Adım", step, "mm"],
          ...(trim
            ? [
                [
                  "Yan çakı boyu",
                  step + ex,
                  ex ? `mm (adım ${f2(step)} + 0,05; arama pimi bandı geri çeker)` : `mm (adım ${f2(step)})`,
                ],
              ]
            : []),
          ["Malzemeden yararlanma", use * 100, "%"],
          [
            "İstasyon sayısı",
            Nc + 1,
            late
              ? `çentik ${gn + 1}. ve ${gn + 2}., bükme ${bendList}., ayırma ${Nc + 1}. istasyonda`
              : `çentik ${gn + 1}., bükme ${bendList}., ayırma ${Nc + 1}. istasyonda`,
          ],
          ...(slides.length
            ? [
                ["Kam kızağı", Ncam + 1, `. istasyonda; kolun ucunu ${f2(slides[0].way)} mm yolla içeri büker`],
                [
                  "Kızak başına kuvvet",
                  Math.max(...slides.map((q) => q.P)) / 1000,
                  `kN (kama üstten ${say(Math.max(...slides.map((q) => q.down)) / 1000)} kN ile iner)`,
                ],
                [
                  "İçe dönen en kısa uç, dıştan",
                  Math.min(...slides.map((q) => q.outer)),
                  `mm (en az ${f2(Math.max(...slides.map((q) => q.r)) + 2 * S)})`,
                  pass(slides.every((q) => q.outer >= q.r + 2 * S - 1e-6)),
                ],
                ["Uçların arasındaki kalıp gövdesi", slides[0].width, "mm (en az 6)", pass(slides[0].width >= 6)],
                [
                  "Kızağın üstündeki kalıp başında eğilme",
                  Math.max(...slides.map((q) => q.bend)),
                  "MPa (en çok 600, sertleştirilmiş çelik)",
                  pass(slides.every((q) => q.bend <= 600)),
                ],
              ]
            : []),
          ["Köprü genişliği", y1 - y0, `mm (en az ${f2(Math.max(6, 3 * S))})`, pass(y1 - y0 >= Math.max(6, 3 * S))],
          ...(shapes.length
            ? [
                ["Kabartma", shapes.length, `yer, ${kf + 1}. istasyonda`],
                ["Kabartma kuvveti", Pf / 1000, "kN"],
                [
                  "Kabartmada uzama",
                  Math.max(...shapes.map((q) => q.strain)) * 100,
                  `% (en çok ${f2(shapes[0].most * 100)}; fazlası sacı yırtar)`,
                  pass(shapes.every((q) => q.strain <= q.most)),
                ],
              ]
            : []),
          ["Kesme kuvveti", Fcut / 1000, "kN"],
          ["Bükme kuvveti", Pb / 1000, "kN"],
          [
            "Sıyırıcı yayları",
            `${pad.n} × Ø${pad.D}/${f2(pad.rod)}×${pad.L0}`,
            `poliüretan, 90 Shore A; sonda ${say(pad.F / 1000)} kN (en az ${say(need2 / 1000)})`,
            pass(pad.F >= need2 - 1e-6),
          ],
          ["Seçilen pres", press, `kN (gereken ${say(need1 / 1000)} kN)`],
          ["Bir vuruşun işi", work, "J"],
          ["Volan gücü", (work * v.rate) / 60000 / 0.7, "kW"],
          ["Kesme boşluğu, bir yan", Sp, "mm"],
          ["Bükmede sac boşluğu", gapW, `mm (sac ${f2(S)})`],
          ["Bükme adasının yan açısı", deg(da), "° (içeri, geri yaylanma için)"],
          ["Parçadaki iç yarıçap", r, `mm (en az ${f2(least)})`, pass(r >= least - 1e-6)],
          ...(rise
            ? [
                ["Bandın kalkışı", rise, "mm (bant beslemeden önce dişinin üstüne çıkan blok ve kabartmaları aşar)"],
                [
                  "Bandı kaldıran pimler",
                  `${lifters.length} × Ø${spring.d}`,
                  `yay Ø${f2(spring.spring)}×${spring.L0}, kapalıyken ${say(lifters.length * spring.F)} N`,
                ],
              ]
            : []),
          ...(wall.some((q) => q.nose || !q.dn)
            ? [
                [
                  "Bükme zımbası ve bloğunda eğilme",
                  Math.max(...wall.map((q) => q.stress)),
                  "MPa (en çok 600, sertleştirilmiş çelik)",
                  pass(Math.max(...wall.map((q) => q.stress)) <= 600),
                ],
              ]
            : []),
          ["En kısa kol, dıştan", shortest, `mm (en az ${f2(r + 2 * S)})`, pass(shortest >= r + 2 * S - 1e-6)],
          ...(H.length ? [["Burkulma emniyeti (en ince zımba)", worst, "en az 1,78", pass(worst >= 1.78)]] : []),
          ...(wall.some((q) => q.dn)
            ? [["Arka dayamada eğilme", heelAt(th), "MPa (en çok 150)", pass(heelAt(th) <= 150)]]
            : []),
          ["Kalıp plakaları", `${f2(2 * pad.X)}×${f2(2 * pad.Y)}`, "mm"],
          ["Kapalı kalıp yüksekliği", shut, "mm (sap hariç)"],
          [
            "Pres stroku",
            Math.max(T + S, ...slides.map((q) => Math.max(q.way, q.hold + S))) + 15 + (rise ? rise + high : 0),
            "mm (en az)",
          ],
          ["1 m banttan", Math.floor(1000 / step), "parça"],
        ],
        steps: [
          ["Kesme dayanımı", "τ = 0,8·Rm", `${say(tau)} MPa`],
          [
            "Kesme kuvveti",
            "ΣU·S·τ: delikler, iki çentik, köprü",
            `${say(H.reduce((s, q) => s + q.F, 0) / 1000)} + ${say((Fn[0] + Fn[1]) / 1000)} + ${say(Fc / 1000)} kN`,
          ],
          ["Kesme boşluğu", "Sp = c·S·√τ, c = 0,005", `${f2(Sp)} mm`],
          ...(shapes.length ? [["Kabartma kuvveti", "ΣL·S·Rm·cos α, α: yan eğim", `${say(Pf / 1000)} kN`]] : []),
          ["Bükme kuvveti", "Pb = 0,22·S·L·σb", `L = ${say(sumL)} mm ; ${say(Pb / 1000)} kN`],
          ["Baskı", "Sıyırma ile 0,3·Pb değerinin büyüğü", `${say(Fs / 1000)} ; ${say(hold / 1000)} kN`],
          ...(rise
            ? [
                [
                  "Yukarı iş",
                  "0,3·Pb + 1,2·(yukarı büküm ve kabartma) + bandı kaldıran yaylar",
                  `${say(need2 / 1000)} kN`,
                ],
              ]
            : []),
          ["Sıyırıcı yolu", "S + bükme zımbasının dalması + 1", `${f2(T)} mm`],
          ["Bükme zımbasının dalması", "rm + r + 2·S + 2", `${f2(Db)} mm`],
          ["Geri yaylanma", "tan Δα = 0,75·l·σb/((1 − k)·S·E)", `${f2(deg(da))}°`],
          ["Pres", `${f2(v.eks)}·(kesme + bükme + yaylar)`, `${say(need1 / 1000)} kN`],
          [
            "Basınç merkezi",
            "Kuvvetlerin ağırlık merkezi, kalıp ortasından",
            `${f2(cop[0] - mx)} ; ${f2(cop[1] - mid)} mm`,
          ],
        ],
      };
    },
  },
};
