// Parts with several bends on a progressive die (dieprog.js): which bends make a chain from the flat base outwards, in which order they
// are made, and the room that the end of a leg, bent already, takes while the leg swings.
// Everything here is a section across the strip: y runs from the base outwards, z upwards. All bends are square and lie along the strip;
// the outermost one is made first, while everything nearer to the base is still flat.
import { lineOf, zone } from "./diebend";
import { points } from "./dieshape";

const PI = Math.PI;
const NEUTRAL = 0.44;
const square = (f) => Math.abs(f.angle - 90) <= 0.5;

// The bends of a part as chains on both sides of a base that stays flat: { on, base: [y0, y1], down: the sides whose first bend goes down }
// or { why }: what this kind of die can not make
export function chainsOf(part, S) {
  const F = part?.folds || [];
  const first = F.find(square);
  if (!first) return null;
  const u = lineOf(first).u;
  const first0 = F.indexOf(first);
  const on = F.flatMap((f, i) =>
    square(f) && Math.abs(lineOf(f).u[0] * u[1] - lineOf(f).u[1] * u[0]) < 1e-3 ? [i] : [],
  );
  if (on.length < 2) return null;
  const at = (p) => p[0] * -u[1] + p[1] * u[0];
  const to = (p) => p[0] * u[0] + p[1] * u[1];
  // bends on one line are one bend with a gap in it
  const G = [];
  on.map((i) => ({ i, y: at(F[i].p1), up: F[i].up, r: F[i].r, x: [to(F[i].p1), to(F[i].p2)].sort((a, b) => a - b) }))
    .sort((a, b) => a.y - b.y)
    .forEach((q) => {
      const p = G.at(-1);
      if (p && Math.abs(p.y - q.y) < 0.05 && p.up === q.up && Math.abs(p.r - q.r) < 1e-3) {
        p.on.push(q.i);
        p.X.push(q.x);
      } else G.push({ ...q, on: [q.i], X: [q.x] });
    });
  const P = points(part.loops[0], 4).map(at);
  const end = [Math.min(...P), Math.max(...P)];
  const meets = (a, b) => a.X.some((p) => b.X.some((q) => Math.min(p[1], q[1]) - Math.max(p[0], q[0]) > 1));
  const chained = (L) => L.slice(1).every((q, i) => meets(L[i], q));
  const turning = (L) => L.slice(1).every((q, i) => q.up !== L[i].up);
  const all = Array.from({ length: G.length + 1 }, (_, i) => {
    const out = G.slice(i);
    const back = G.slice(0, i).reverse();
    const y0 = i ? G[i - 1].y + zone(PI / 2, G[i - 1].r, S) / 2 : end[0];
    const y1 = i < G.length ? G[i].y - zone(PI / 2, G[i].r, S) / 2 : end[1];
    return { out, back, wide: y1 - y0, mid: (y0 + y1) / 2 };
  });
  const whole = all.filter((q) => chained(q.out) && chained(q.back));
  if (!whole.length) return { why: "Bükümler tabandan dışa doğru birbirini izlemiyor" };
  const plain = whole.filter((q) => turning(q.out) && turning(q.back));
  // the ends of legs that turn in under the base, all bends the same way: a slide makes them after the legs
  const inward = whole.filter((q) => {
    const L = [...q.out, ...q.back];
    return Math.max(q.out.length, q.back.length) === 2 && L.every((g) => g.up === L[0].up);
  });
  const good = plain.length ? plain : inward;
  if (!good.length)
    return {
      why: "Bir kolun ucu içe dönüyor ve aynı parçada başka yöne büküm ya da üçüncü bir büküm var; bu kalıp içe dönen uçları yalnız tabandan sonraki ikinci bükümde yapar",
    };
  const best = good.reduce((a, b) => (b.wide > a.wide + 1e-6 ? b : a));
  const heads = [best.out[0], best.back[0]].filter(Boolean);
  const ups = heads.filter((q) => q.up).length;
  const lead = heads.find((q) => q.up === ups * 2 >= heads.length); // the side to which most legs go: they will hang down
  return {
    first: first0,
    on: [lead.i, ...on.filter((i) => i !== lead.i)],
    G,
    mid: best.mid,
    levels: Math.max(best.out.length, best.back.length),
    many: G.length,
    cam: !plain.length,
  };
}

// The middle line of the metal beyond the base in short pieces: [{ p, n: the normal to its upper side, j: how many bends lie behind }]
// L: the chain [{ Y, r, dn }] from the base outwards, those from `from` on are made, the first of them as far as `phi`; end: where the flat leg ends
export function sectionOf(L, S, from, phi, end) {
  const out = [];
  let h = 0;
  let p = [L[from].Y - zone(PI / 2, L[from].r, S) / 2, 0];
  let j = from;
  const put = () => out.push({ p: [...p], n: [-Math.sin(h), Math.cos(h)], j });
  const go = (l) => {
    const n = Math.max(1, Math.ceil(l));
    for (let i = 0; i < n; i++) {
      p = [p[0] + (Math.cos(h) * l) / n, p[1] + (Math.sin(h) * l) / n];
      put();
    }
  };
  put();
  for (let i = from; i < L.length; i++) {
    const { r, dn, Y } = L[i];
    const Z = zone(PI / 2, r, S);
    const a = i === from ? phi : PI / 2;
    const s = dn ? -1 : 1;
    const n = Math.max(1, Math.ceil((a * 180) / PI / 10));
    for (let k = 0; k < n; k++) {
      const c = 2 * (r + S / 2) * Math.sin(a / n / 2);
      h += (s * a) / n / 2;
      p = [p[0] + c * Math.cos(h), p[1] + c * Math.sin(h)];
      h += (s * a) / n / 2;
      put();
    }
    j = i + 1;
    put();
    const rest = Z - a * (r + NEUTRAL * S);
    const next = i + 1 < L.length ? L[i + 1].Y - zone(PI / 2, L[i + 1].r, S) / 2 : end;
    go(Math.max(0.01, rest + next - (Y + Z / 2)));
  }
  return out;
}
// How far the metal reaches above and below the base when the bends from `from` on are made: [lowest, highest], the underside of the base at 0
export function heightsOfLeg(L, S, from, end) {
  const Q = sectionOf(L, S, from, PI / 2, end);
  const Z = Q.flatMap(({ p, n }) => [p[1] + (n[1] * S) / 2, p[1] - (n[1] * S) / 2, p[1]]).map((z) => z + S / 2);
  return [Math.min(0, ...Z), Math.max(S, ...Z)];
}

// The tool that wipes the leg round: where the end of the leg is bent towards it already, its nose must be slim. The nose starts at the
// face of the tool and is `t` thick, `h` high before the tool gets wider; null when nothing is in its way, `bad` when it can not be done.
// Seen so that the leg is bent downwards; a bend that goes up is the same thing in a mirror.
const AIR = 0.6;
export function noseOf(L, S, k, { rm, gap, dive, end }) {
  if (k + 1 >= L.length) return null;
  const M = L[k].dn ? L : L.map((q) => ({ ...q, dn: !q.dn }));
  const { Y, r } = M[k];
  const x0 = Y - zone(PI / 2, r, S) / 2 + r + gap;
  const low = S / 2 - dive;
  const T = []; // points of the bent end beside the nose: [away from its face, above its lower end]
  for (let g = 0; g <= 90; g += 3) {
    const phi = (g * PI) / 180;
    const Q = sectionOf(M, S, k, phi, end);
    const a = Q.find((q) => q.j > k);
    const A = [a.p[0] + (a.n[0] * S) / 2, a.p[1] + (a.n[1] * S) / 2];
    const n = [Math.sin(phi), Math.cos(phi)];
    const c = g < 90 ? (rm + A[0] * n[0] + A[1] * n[1] - (x0 + rm) * n[0]) / n[1] : low + rm;
    const zb = Math.max(low, g < 90 ? c - rm : low);
    // the leg is flat under the nose as far as the next bend
    const B = M[k + 1];
    const tip = Q.filter(
      (q) =>
        q.j > k + 1 ||
        (q.j === k + 1 &&
          q.p !== a.p &&
          Math.hypot(q.p[0] - a.p[0], q.p[1] - a.p[1]) >
            B.Y - zone(PI / 2, B.r, S) / 2 - (Y + zone(PI / 2, r, S) / 2) + (PI / 2 - phi) * (r + NEUTRAL * S) - 1e-3),
    );
    for (const q of tip)
      for (const w of [-S / 2, 0, S / 2]) T.push([q.p[0] + q.n[0] * w - x0, q.p[1] + q.n[1] * w - zb]);
  }
  const near = T.filter(([x, z]) => z > -AIR && x > -5);
  for (let t = 40; t >= rm + 1.5; t -= 0.5) {
    const hit = near.filter(([x, z]) => x < t + AIR);
    if (hit.length) continue;
    const h = Math.max(0, ...near.map((q) => q[1])) + AIR + 1;
    return { t, h: Math.ceil(h * 2) / 2 };
  }
  return { bad: true };
}
