// Progressive dies that draw round cups out of the strip ("Kalıp Araçları > Sac Metal"); diepullmodel.js builds the die from `out`.
// Pilot holes, then two rings of slots that leave the blank on narrow bridges: the inner slots stop at two bridges along the strip, the
// outer ones at two across it, so that the ring between them gives way while the blank is drawn in and while the cup stands higher than
// its carrier. Then the draws, downwards, all metal in the first one; if needed a station that sizes the radii, the holes, the last cut.
// One sprung plate holds the strip down. Where a cup is drawn on, it is hollow and a sleeve in it goes into the cup that comes in.
// The strip runs towards +X; station i is at x = i·p, a row of cups at y = rows[j]; z = 0 of a cup is the top of the strip.
import { need, num, roundUp, say, sel, upTo } from "./machfields";
import { CAPS, EDGE, LAND, PRESSES, PULL, SHANKS, TOOLS, clearance, factor, plateFor, postFor, row } from "./diecalc";
import { along, circleLoop, inside, moved, points } from "./dieshape";
import { SCREWS } from "./diecomp";
import { SPRINGS } from "./diebend";
import {
  LEAST,
  SAFE,
  bandOf,
  blankOf,
  cupArea,
  drawForce,
  gapOf,
  highest,
  holderPressure,
  pinchGap,
  pinched,
  trimFlange,
} from "./diedraw";
import { places } from "./dieprog";

const PI = Math.PI;
const f2 = (v) => String(+v.toFixed(2)).replace(".", ",");
const f3 = (v) => String(+v.toFixed(3)).replace(".", ",");
const tidy = (v) => +v.toFixed(3);
const up = (v, s = 0.1) => +roundUp(v, s).toFixed(3);
export const PULLSAMPLE = { name: "Örnek kap", cup: true, holes: 1, bores: [{ d: 8, x: 0, y: 0, rim: false }] };

// ---------- the draws ----------
// Inside depth of a cup with the flange dfl that comes out of the blank D
const depthOf = (D, { d, S, r, dfl, rf }) => {
  const h0 = r + rf + S;
  return h0 + ((PI * D * D) / 4 - cupArea({ d, h: h0, S, r, dfl, rf })) / (PI * (d + S));
};
const WALL = 1.6; // least wall of the sleeve that holds a cup while it is drawn on
// From the blank to the cup with a flange that stays as wide as the first draw leaves it: { D, Df, pct, L: [{ d, h, r, rd, m, least }], size }
export function pullPlan({ d, h, S, r, dfl, rf, trim: own, ratio }) {
  const T = ratio === "least" ? LEAST : SAFE;
  const part = ratio === "least" ? 1 : 0.9; // of the depth that one draw reaches
  const rdEnd = up(Math.max(rf, 3 * S), 0.5) > rf + 1e-9 && rf < 3 * S ? up(3 * S, 0.5) : rf;
  const rEnd = r < 2 * S ? up(2 * S, 0.5) : r;
  const trim = own > 0 ? own : trimFlange(dfl, d);
  const flatOf = (x, rd) => x + 2 * (S + rd) + 2 * Math.max(1.5, 1.5 * S); // the least flange round a cup
  const radius = (from, x, k) => up(Math.max(4 * S, (k ? 0.8 : 0.6) * Math.sqrt(Math.max(0, from - x - S) * S)), 0.5);
  let best = null;
  const gaps = d + 2 * (WALL + 0.3);
  for (let d1 = d; d1 < 4 * d + 60 && !best; d1 = d1 === d ? up(gaps, 0.5) : d1 + 0.5) {
    const one = d1 === d;
    let Df = dfl + trim;
    let rd1 = rdEnd;
    let D;
    for (let i = 0; i < 4; i++) {
      Df = Math.max(Df, flatOf(one ? d : d1, rd1));
      D = up(blankOf({ d, h, S, r: rEnd, dfl: Df, rf: rdEnd }));
      if (!one) rd1 = Math.max(rdEnd, radius(D, d1, 0));
    }
    const pct = (100 * S) / D;
    const k = bandOf(pct);
    if ((d1 + S) / D < T[0][k]) continue;
    // the draws that follow, each by the same share of what the table allows
    let n = 1;
    let p = 1;
    while (!one && (d1 + S) * p > (d + S) * 1.004 && n < 7) p *= T[Math.min(n++, 4)][k];
    if (n > 6) break;
    const even = n > 1 ? ((d + S) / (d1 + S) / p) ** (1 / (n - 1)) : 1;
    const L = [];
    let from = D;
    for (let i = 0; i < n; i++) {
      const x = i === n - 1 ? d : i ? tidy(up(from * T[Math.min(i, 4)][k] * even - S)) : d1;
      const rd = i === n - 1 ? rdEnd : i ? Math.max(rdEnd, Math.min(L[i - 1].rd, radius(from, x, i))) : rd1;
      L.push({ d: x, rd, from, m: (x + S) / from, least: T[Math.min(i, 4)][k] });
      from = x + S;
    }
    const thin = L.some((q, i) => i && (L[i - 1].d - q.d) / 2 - 0.3 < WALL);
    if (thin) continue;
    L.forEach((q, i) => {
      q.r = i === n - 1 ? rEnd : Math.max(2 * S, Math.floor(2 * Math.min(q.rd, (q.d - L[i + 1].d) / 2 - 0.6)) / 2);
      q.h = i === n - 1 ? h : tidy(depthOf(D, { ...q, S, dfl: Df, rf: q.rd }));
    });
    const high = highest(Df / d1, pct) * part;
    if (L[0].h / d1 > high || L.some((q) => q.h < q.r + q.rd + S)) continue;
    best = { D, Df: tidy(Df), pct, trim, L, high, size: rdEnd !== rf || rEnd !== r };
  }
  need(best, "Bu kap şeritte çekilemiyor: altı çekme yetmiyor ya da flanş çok geniş");
  return best;
}

// ---------- the strip ----------
// Half a ring between the radii r0 and r1 that leaves half a bridge of the width w at both its ends; deg: where its middle points
export function slotLoop(r0, r1, w, deg, o = [0, 0]) {
  const [a0, a1] = [r0, r1].map((r) => Math.asin(w / 2 / r));
  const at = (r, a) => [r * Math.cos(a), r * Math.sin(a)];
  return moved(
    [
      { t: "arc", c: [0, 0], r: r1, a0: a1, a1: PI - a1 },
      { t: "line", p1: at(r1, PI - a1), p2: at(r0, PI - a0) },
      { t: "arc", c: [0, 0], r: r0, a0, a1: PI - a0, rev: true },
      { t: "line", p1: at(r0, a0), p2: at(r1, a1) },
    ],
    deg - 90,
    o,
  );
}
function stripOf({ S, D, n, edge }) {
  const ws = up(Math.max(2, 1.5 * S), 0.5); // the slots
  const wr = up(Math.max(2.5, 2 * S + 1), 0.5); // the ring between them
  const wb = up(Math.max(4, 3 * S), 0.5); // the bridges
  const wc = up(Math.max(2.5, 1.5 * S + 1), 0.5); // between two outer rings
  const Ro = D / 2 + 2 * ws + wr;
  const p = up(2 * Ro + wc);
  const we = edge > 0 ? edge : Math.max(6, 3 * S + 2); // the carrier at the edge
  need(we >= 5, "Taşıyıcı şerit en az 5 mm olmalı; kılavuzlu pimler bandı 3 mm kavrar");
  const wm = Math.max(4, up(2 * S + 2, 0.5)); // the carrier between two rows
  const rows = n > 1 ? [-Ro - wm / 2, Ro + wm / 2].map(tidy) : [0];
  const half = tidy(rows.at(-1) + Ro + we);
  const dp = p < 45 ? 4 : p < 75 ? 5 : 6;
  const free = Math.max(2, 1.5 * S);
  const yp = tidy(rows.at(-1) + Math.sqrt(Math.max(0, (Ro + dp / 2 + free) ** 2 - (p / 2) ** 2)));
  need(yp + dp / 2 + free <= half, "Arama deliğine yer kalmıyor; taşıyıcı şeridi genişletin");
  return { ws, wr, wb, wc, we, wm, Ro, p, rows, half, B: 2 * half, dp, yp };
}
// Lightest spring that gives the way `t` and goes into a hole for the diameter `most`
export const springFor = (t, most, why) => {
  const all = SPRINGS.filter((q) => q[0] <= most).flatMap(([D, rod, L]) => L.map(([L0, R]) => ({ D, rod, L0, R })));
  const fit = all.filter((q) => t + 2 <= 0.4 * q.L0);
  need(fit.length, why);
  const q = fit.reduce((a, b) => (b.L0 < a.L0 - 1 || (b.L0 <= a.L0 + 1 && b.R < a.R) ? b : a));
  return { ...q, len: tidy(q.L0 - t - 2), F0: 2 * q.R, F: (t + 2) * q.R };
};
export const PIN = { d: 16, grip: 3, head: 19, hh: 4, cap: 4, stop: 8 }; // the pins that lift and guide the strip
export const PLUG = { d: 20.4, h: 8, text: "M22×1,5" };

// The sprung plate: its springs stand in two rows beside the strip
export function platesOf({ warn, need0, need1, T, x0, x1, half, ds, capD, shank, cop }) {
  let pad = null;
  const mx = (x0 + x1) / 2;
  const X = roundUp((x1 - x0) / 2, 2.5);
  for (const [D, rod, L, deep] of SPRINGS.flatMap((q) => [1, 2, 3].map((i) => [...q, i]))) {
    const screw = SCREWS.filter((q) => q[0] < rod).at(-1);
    if (!screw) continue;
    const Y = roundUp(Math.max(half + PIN.d - PIN.grip + 3 + deep * (D + 4) + 2 * EDGE, shank[0] / 2 + capD + 12), 5);
    const xs = X - EDGE;
    const ys = Y - EDGE;
    const m = Math.max(2, Math.ceil((2 * xs) / 130) + 1);
    const line = Array.from({ length: m }, (_, i) => mx - xs + (2 * xs * i) / (m - 1));
    const bolts = [-1, 1].flatMap((i) => line.map((x) => [tidy(x), i * ys]));
    const pins = [
      [mx - xs + 2.4 * ds, ys],
      [mx + xs - 2.4 * ds, -ys],
    ];
    for (const [L0, R] of L)
      for (const part of [0.06, 0.1, 0.14, 0.18]) {
        const pre = Math.max(2, part * L0);
        if (T + pre > 0.4 * L0) continue;
        const n = 2 * Math.max(2, Math.ceil(Math.max(need0 / (R * pre), need1 / (R * (T + pre))) / 2));
        if (n > 44) continue;
        const cost = n * (D + 12) + 3 * L0 + 6 * Y;
        if (pad && pad.cost <= cost) continue;
        const r = D / 2 + 1;
        const ok = ([x, y], q) =>
          Math.abs(x - mx) + q <= X - 4 && Math.abs(y) + q <= Y - 4 && Math.abs(y) - q >= half + PIN.d - PIN.grip + 2;
        const taken = [
          ...bolts.map((p) => [...p, capD / 2 + 3]),
          ...pins.map((p) => [...p, ds / 2 + 3]),
          [cop, 0, shank[0] / 2 + 2],
        ];
        const side = places(n / 2, r, ok, [], taken, [mx - X, half, mx + X, Y]);
        if (!side) continue;
        const spots = side.flatMap(([x, y]) => [
          [x, y],
          [tidy(2 * mx - x), -y],
        ]);
        pad = {
          cost,
          D,
          rod,
          L0,
          R,
          n,
          pre,
          len: tidy(L0 - T - pre),
          F0: n * R * pre,
          F: n * R * (T + pre),
          screw,
          spots,
          X,
          Y,
          bolts,
          pins,
        };
      }
  }
  need(
    pad,
    `Baskı plakasının yaylarına yer kalmıyor (${say(need1 / 1000)} kN, ${f2(T)} mm yol); sac bu kap için çok kalın ya da kap çok derin`,
  );
  if (X > 500) warn.push(`Kalıp ${f2(2 * X)} mm uzun; pres tablasının boyunu denetleyin`);
  return { pad, mx };
}

export const PULLDIES = {
  diepull: {
    label: "Çekmeli Adımlı Kalıp",
    group: "kalip",
    icon: "Cylinder",
    // Source: the draws as in diedraw.js; strip drawing: TAGMA India, Design of eyelet drawing tools (pitch, strip width, lance stations before
    // the first draw, 0.3 of the drawing force on the holder); thefabricator.com, A. Hedrick, carriers that must give way sideways and in height.
    // Widths of slots, ring, bridges and carriers, and the limit on the bending of the ring, are common values or this program's own choice
    note: "Silindirik kabı banttan koparmadan çeker: arama delikleri, açınımı köprülere bırakan iç ve dış kesikler, çekmeler, gerekirse yarıçap kalibresi, delikler ve ayırma tek kalıptadır. Bant her vuruşta pimlerle kabın boyu kadar kalkar. Köprü ve taşıyıcı ölçüleri yaygın değerlerdir; seri kalıptan önce deneme çekmesi yapın.",
    inputs: [
      { k: "part", l: "Kap", t: "part", d: PULLSAMPLE },
      num("d", "Kabın iç çapı", "mm", 24),
      num("h", "İç derinlik", "mm", 16),
      num("S", "Sac kalınlığı", "mm", 0.8),
      num("r", "Taban iç yarıçapı", "mm", 3),
      num("dfl", "Flanş çapı (0: flanşsız)", "mm", 40),
      num("rf", "Flanş dibi yarıçapı", "mm", 2.5, { when: (v) => v.dfl > 0 }),
      { k: "mat", l: "Sac malzemesi", t: "mat", d: "Çelik" },
      num("Rm", "Çekme dayanımı", "MPa", 360, { when: (v) => !v.mat }),
      sel("rows", "Vuruşta parça", "1", [
        ["1", "1 (tek sıra)"],
        ["2", "2 (yan yana iki sıra)"],
      ]),
      sel("ratio", "Çekme oranı", "safe", [
        ["safe", "Tablonun üst sınırı (şerit için önerilen)"],
        ["least", "Tablonun alt sınırı"],
      ]),
      sel("idle", "İlk çekmeden sonra", "0", [
        ["0", "Hemen ikinci çekme"],
        ["1", "Bir boş istasyon"],
      ]),
      num("edge", "Kenar taşıyıcısı (0: kendiliğinden)", "mm", 0),
      num("trim", "Flanşta kesme payı (0: tablodan)", "mm", 0),
      num("gap", "Çekme boşluğu (0: hesaptan)", "mm", 0),
      sel(
        "tool",
        "Zımba ve halka çeliği",
        "2379",
        Object.entries(TOOLS).map(([k, [n]]) => [k, n]),
      ),
      num("eks", "Pres emniyet katsayısı", "", 1.5),
      num("rate", "Vuruş sayısı", "1/dk", 30),
    ],
    run(v) {
      const { d, S, r, Rm } = v;
      const warn = [];
      const pass = (x) => x === true;
      const E = v.E > 0 ? v.E : 210000;
      need(S >= 0.3 && S <= 2, "Bu kalıp için sac kalınlığı 0,3 ile 2 mm arasında olmalı");
      need(Rm > 0, "Malzemenin çekme dayanımı bilinmiyor; Elle yazacağım seçeneğiyle girin");
      need(v.eks >= 1, "Pres emniyet katsayısı 1 ya da daha büyük olmalı");
      need(d >= 10 && d >= 8 * S, `İç çap en az ${f2(Math.max(10, 8 * S))} mm olmalı`);
      need(r >= 0 && r <= d / 2 - 2, "Taban yarıçapı kaba sığmıyor; tabanda en az 4 mm düz yüzey kalmalı");
      need(!(v.trim < 0) && !(v.gap < 0) && !(v.edge < 0), "Paylar eksi olamaz");
      const pinch = !(v.dfl > 0);
      const rim = pinch ? { ...pinched({ ...v, trim: 0 }), trim: v.trim } : v;
      const { h, rf } = rim;
      need(pinch || v.dfl >= d + 2 * S + 2 * v.rf + 2, "Flanş çapı, flanş dibi yarıçapından sonra düz yüzey bırakmalı");
      need(h >= r + rf + S + 0.5, "Derinlik yarıçaplara göre çok az");
      const Sp = v.gap > 0 ? +v.gap : +gapOf(S, E).toFixed(2);
      need(Sp >= S, "Çekme boşluğu sac kalınlığından küçük olamaz");
      const { D, Df, pct, trim, L, high, size } = pullPlan({ ...rim, d, S, r, ratio: v.ratio });
      const n = L.length;
      const s = stripOf({ S, D, n: +v.rows || 1, edge: v.edge });
      const { p, rows, half, Ro, ws, wr, wb, dp, yp } = s;
      const many = rows.length;
      const tau = 0.8 * Rm;
      const bores = (v.part?.bores || []).filter((q) => q.d > 0);
      // ---------- stations ----------
      const pull = L.map((_, i) => 4 + i + (i && v.idle === "1" ? 1 : 0));
      let N = pull.at(-1);
      const sizing = size ? (N += 1) : 0;
      const piercing = bores.length ? (N += 1) : 0;
      N += 1; // the last cut
      const first = pull[0];
      const hollow = n > 1 ? [pull[1], pull.at(-1)] : null; // from, to: where a cup is drawn on
      // ---------- forces ----------
      const inner = [90, 270].map((a) => slotLoop(D / 2, D / 2 + ws, wb, a));
      const outer = [0, 180].map((a) => slotLoop(D / 2 + ws + wr, Ro, wb, a));
      const force = (q, w = ws) => along(q).L * S * tau * factor(w, S);
      const load = (x, P, cuts) => ({ x, P: P * many, cuts });
      const bore = tidy(d + 2 * Sp);
      const c = pinchGap(S);
      const clear = clearance(S, tau);
      const Pd = L.map((q) => drawForce(q.d + S, S, Rm, q.m));
      const Psize = size ? 0.5 * PI * (d + S) * S * Rm : 0;
      const loads = [
        { x: 0, P: 2 * PI * dp * S * tau * factor(dp, S), cuts: true },
        load(1, 2 * force(inner[0]), true),
        load(2, 2 * force(outer[0]), true),
        ...L.map((q, i) => load(pull[i], Pd[i])),
        ...(size ? [load(sizing, Psize)] : []),
        ...(piercing
          ? [
              load(
                piercing,
                bores.reduce((a, q) => a + PI * q.d * S * tau * factor(q.d, S), 0),
                true,
              ),
            ]
          : []),
        load(N, PI * (pinch ? d + 2 * S : v.dfl) * S * tau, true),
      ];
      const Fcut = loads.filter((q) => q.cuts).reduce((a, q) => a + q.P, 0);
      const Fall = loads.reduce((a, q) => a + q.P, 0);
      const hold = L.map(
        (q, i) =>
          many *
          holderPressure(i ? L[i - 1].d + S : D, q.d + S, S, Rm) *
          (PI / 4) *
          ((i ? L[i - 1].d : D) ** 2 - (q.d + S) ** 2),
      );
      // ---------- heights ----------
      const Hm = Math.max(...L.map((q) => q.h));
      const rise = Math.ceil(Hm + 2); // the bottom of a cup lies as deep under the top of the die as the cup is inside
      const T = Math.ceil(Hm + 3 + (piercing ? S : 0));
      const ds = D > 70 ? 10 : 8;
      const [capD, capH] = CAPS[ds];
      const tooDeep = "Kap bu kalıp tipi için çok derin; bandı kaldıran yayların yolu yetmiyor";
      const lift = springFor(rise, 16, tooDeep);
      const hr = (q) => Math.ceil(Math.max(10, q.rd + 6));
      const push = L.map((q) => springFor(q.h, Math.min(16, q.d + 2 * Sp + 3), tooDeep));
      const h0 = plateFor(Math.max(24, Hm + Math.max(...L.map(hr)) + 5, Hm + 12), "Dişi plaka", warn);
      const pinFoot = h0 - PIN.stop - rise - PIN.hh; // underside of the closed lifting pin, over the underside of the die
      const t1 = plateFor(
        Math.max(
          28,
          capH + 14,
          lift.len + PLUG.h - pinFoot,
          ...L.map((q, i) => push[i].len + PLUG.h - (h0 - (q.h + hr(q) + 4))),
        ),
        "Alt taban",
        warn,
      );
      const hollowBy = hollow ? Math.ceil(Math.max(...L.slice(0, -1).map((q) => q.h)) + 5) : 0;
      const ts = plateFor(Math.max(22, hollowBy + 14), "Baskı plakası", warn);
      // ---------- the sprung plate ----------
      const pins = [];
      const each = Math.max(1, Math.floor(75 / p));
      for (let i = 0; i < N; i += each) pins.push(i);
      if (pins.at(-1) !== N) pins.push(N);
      const Flift = 2 * pins.length * lift.F;
      const Fpush = many * push.reduce((a, q) => a + q.F0, 0);
      const Fhold = hold.reduce((a, q) => a + q, 0);
      const [, k1, k2] = row(PULL, S);
      const need0 = Fhold + Flift + Fpush;
      const need1 = Math.max(k1, k2) * Fcut + Flift + Fpush;
      const cop = loads.reduce((a, q) => a + q.P * q.x * p, 0) / Fall;
      const ring = (q) => tidy(Math.max(q.d + 2 * Sp + 5 + 12, q.d + 2 * Sp + 2 * q.rd + 8)); // outside of a drawing ring
      const DiEnd = pinch ? ring({ d, rd: rf }) : tidy(v.dfl + Math.max(12, 2 * LAND[0][1] + 8));
      const widest = Math.max(...L.map(ring), DiEnd) + 6;
      need(widest <= p - 1, "Halkalar yan yana sığmıyor; kenar payını ya da sac kalınlığını denetleyin");
      const x0 = -p / 2 - 16;
      const x1 = N * p + Math.max(widest / 2 + 10, PIN.head / 2 + 10);
      const guess = PRESSES.find((q) => q * 1000 >= v.eks * (Fall + 1.5 * need1)) || PRESSES.at(-1);
      const shank = SHANKS[guess <= 100 ? 1 : guess <= 250 ? 2 : guess <= 800 ? 3 : 4];
      const { pad, mx } = platesOf({ warn, need0, need1, T, x0, x1, half, ds, capD, shank, cop });
      const total = Fall + pad.F;
      const press = PRESSES.find((q) => q * 1000 >= v.eks * total);
      need(press, "Gereken kuvvet listedeki en büyük presi aşıyor");
      const a1 = upTo(Math.max(2.2 * ds + 1, 22), [22, 28]);
      const ps = Math.min(a1 - 4, Math.max(0, pad.len - T - 4));
      const Op = tidy(pad.len - ps);
      const tb = Fcut > 250e3 ? 10 : 8;
      const up0 = 6;
      const t2 = plateFor(
        Math.max(22, shank[5] - shank[3] + 1, capH + 9, up0 + T + pad.screw[3] + 2),
        "Üst taban",
        warn,
      );
      const z = { die: t1, sheet: t1 + h0 };
      z.strip = z.sheet + S;
      z.hold = tidy(z.strip + ts + Op);
      z.back = z.hold + a1;
      z.top = z.back + tb;
      z.end = z.top + t2;
      // ---------- what the strip has to bear ----------
      const DR = (D - Df) / 2;
      const Rm0 = D / 2 + ws + wr / 2;
      const Lq = (PI / 2) * Rm0 - wb;
      const before = n > 1 ? Math.max(...L.slice(0, -1).map((q) => q.h)) : 0;
      const flex = [(3 * wr * DR) / Lq ** 2, (3 * S * before) / Lq ** 2];
      const loose = (Math.max(...flex) * 100).toFixed(1);
      // ---------- slender punches ----------
      const free = Math.max(Op, Hm + S);
      const wall = d / 2 - 0.3;
      const punches = bores.map((q) => {
        const sh =
          [q.d >= 6 ? q.d : 0, 6, 5, 4].find(
            (x) => x >= q.d + (q.d >= 6 ? 0 : 1) && (q.rim || Math.hypot(q.x, q.y) + x / 2 <= wall),
          ) || q.d;
        return { ...q, sh, F: PI * q.d * S * tau * factor(q.d, S) };
      });
      punches.forEach((q) => {
        const far = Math.hypot(q.x, q.y);
        if (q.rim)
          need(
            far - q.d / 2 >= d / 2 + S + 2 && (pinch || far + q.d / 2 <= v.dfl / 2 - 1),
            "Flanştaki delik kabın gövdesine ya da kenara çok yakın",
          );
        else need(far + q.d / 2 <= d / 2 - 0.5, "Taban deliği kabın duvarına çok yakın; bu kalıpta delinemez");
        if (!q.rim && far + q.d / 2 > d / 2 - r - S)
          warn.push("Taban deliği taban yarıçapına çok yakın; kenarı eğri çıkar");
      });
      const slotI = inside(inner[0]).I;
      const buckle = [
        ...punches.map((q) => (2 * PI * PI * E * ((PI * q.sh ** 4) / 64)) / free ** 2 / q.F),
        (2 * PI * PI * E * slotI) / Op ** 2 / force(inner[0]),
      ];
      const worst = Math.min(...buckle);
      // ---------- cautions ----------
      if (v.part?.holes > bores.length)
        warn.push(`Kaptaki ${v.part.holes - bores.length} delik okunamadı; kalıba konmadı`);
      if (flex[0] > 0.15 || flex[1] > 0.15)
        warn.push(
          "Kesikler arasındaki halka çok zorlanıyor; taşıyıcı kopabilir ya da bant kayabilir. Çekme oranını ya da derinliği azaltın",
        );
      if (n > 2)
        warn.push(
          "İkinci çekmeden sonra sac sertleşir; şeritte ara tavlama yapılamaz. Derin çekme kalitesi sac kullanın (DC04 ve üstü)",
        );
      if (pinch)
        warn.push(
          "Kıstırarak kesilen ağız incelir ve keskin çapaklı çıkar; kesen köşeler çabuk aşınır, son istasyonun zımba ve halkasını yedekli yapın",
        );
      if (Math.abs(cop - mx) > pad.X / 3)
        warn.push("Basınç merkezi kalıp ortasından uzak; bağlama sapı basınç merkezine kondu");
      warn.push(
        "Açınım çapı hesaptır; köprüler çekmeyi biraz değiştirir. İlk bandı kesik ve arama delikleriyle deneyip çapı ona göre düzeltin",
      );
      const net = pinch ? blankOf({ d, h: v.h, S, r }) : blankOf({ d, h, S, r, dfl: v.dfl, rf });
      const use = (many * (PI / 4) * net ** 2) / (p * s.B);
      const work =
        (Fcut * 0.5 * S + many * L.reduce((a, q, i) => a + Pd[i] * 0.65 * q.h, 0) + ((pad.F + pad.F0) / 2) * T) / 1000;
      // ---------- the picture ----------
      const ghosts = [];
      const now = [];
      const X0 = x0 - 4;
      const X1 = (N + 0.5) * p;
      const disc = (x, y, q) => points(circleLoop([x, y], q), 10);
      const at = (loop, i, y) => points(moved(loop, 0, [i * p, y]), 8);
      for (let i = 0; i <= N; i++) {
        [-yp, yp].forEach((y) => (i ? ghosts : now).push([disc((i - 0.5) * p, y, dp), i ? "n" : "p"]));
        rows.forEach((y) => {
          if (i >= 1) inner.forEach((q) => (i > 1 ? ghosts : now).push([at(q, i, y), i > 1 ? "n" : "p"]));
          if (i >= 2) outer.forEach((q) => (i > 2 ? ghosts : now).push([at(q, i, y), i > 2 ? "n" : "p"]));
          if (i >= first) {
            const k = pull.findLastIndex((q) => q <= i);
            inner.forEach((_, j) => ghosts.push([at(slotLoop(Df / 2, D / 2 + ws / 2, wb, 90 + 180 * j), i, y), "n"]));
            now.push(
              [disc(i * p, y, L[k].d + 2 * (S + L[k].rd)), "a"],
              [disc(i * p, y, L[k].d), pull.includes(i) || i === sizing ? "s" : "a"],
            );
          }
          if (piercing && i >= piercing && i < N)
            punches.forEach((q) => now.push([disc(i * p + q.x, y + q.y, q.d), i === piercing ? "p" : "n"]));
          if (i === N) now.push([disc(i * p, y, pinch ? d + 2 * S : v.dfl), "p"]);
        });
      }
      const pilots = [];
      for (let i = 1; i <= N; i++) {
        const x = (i - 0.5) * p;
        if (!hollow || x < (hollow[0] - 0.5) * p - 1 || x > (hollow[1] + 0.5) * p + 1)
          pilots.push(...[-yp, yp].map((y) => [tidy(x), y]));
      }
      const grips = pins.flatMap((i) =>
        [-1, 1].map((q) => ({ x: tidy(i * p), y: tidy(q * (half + PIN.d / 2 - PIN.grip)), s: q })),
      );
      const dots = [
        ...pilots.map(([x, y]) => [disc(x, y, dp), "e"]),
        ...grips.map((q) => [disc(q.x, q.y, PIN.d), "d"]),
      ];
      const list = (L1) => L1.map((q) => `${q + 1}.`).join(", ");
      const o = {
        ...s,
        S,
        D,
        Df,
        pinch: pinch ? { c, h: v.h } : null,
        d,
        h,
        r,
        rf,
        dfl: pinch ? 0 : v.dfl,
        L: L.map((q, i) => ({ ...q, st: pull[i], hr: hr(q), Di: ring(q), spring: push[i] })),
        N,
        sizing,
        piercing,
        hollow,
        hollowBy,
        inner,
        outer,
        Sp,
        bore,
        clear,
        DiEnd,
        punches,
        pilots,
        grips,
        lift,
        rise,
        T,
        ds,
        CAP: CAPS[ds],
        h0,
        t1,
        t2,
        ts,
        a1,
        ps,
        Op,
        tb,
        up0,
        z,
        pad,
        mx,
        cop,
        shank,
        post: postFor(4 * pad.X * pad.Y),
        land: row(LAND, S)[1],
        press,
        F0: total,
        use,
        tool: TOOLS[v.tool],
        shut: tidy(z.end),
        name: v.part?.name || "Kap",
      };
      return {
        warn,
        figure: {
          title: "Bant ve istasyonlar, üstten (besleme soldan sağa)",
          label: "Çekmeli adımlı kalıbın bant planı",
          polys: [
            [
              [
                [X0, -half],
                [X1, -half],
                [X1, half],
                [X0, half],
              ],
              "a",
            ],
            ...ghosts,
            ...now,
            ...dots,
          ],
          key: [
            ["p", "Bu vuruşta kesilen"],
            ["s", "Bu vuruşta çekilen"],
            ["e", "Arama pimi"],
            ["d", "Bandı kaldıran ve kılavuzlayan pim"],
            ["a", "Bant"],
          ],
        },
        out: o,
        table: {
          head: ["Çekme", "İç çap", "İç derinlik", "Oran (en az)", "Halka R", "Zımba R", "Kuvvet kN"],
          rows: L.map((q, j) => [
            `${j + 1}.`,
            f2(q.d),
            f2(q.h),
            `${f2(q.m)} (${f2(q.least)})`,
            f2(q.rd),
            f2(q.r),
            say(Pd[j] / 1000),
          ]),
        },
        rows: [
          ["Açınım çapı", D, `mm (çekmeden sonra flanş Ø${f2(Df)})`],
          ["Çekme sayısı", n, `S/D = %${f2(pct)}`],
          ["1. çekmede h/d", L[0].h / L[0].d, `(en çok ${f3(high)})`, pass(L[0].h / L[0].d <= high + 1e-9)],
          ["Bant genişliği", s.B, many > 1 ? "mm (iki sıra)" : "mm"],
          ["Adım", p, `mm (açınımın ${f2(p / D)} katı)`],
          ["Kesik / halka / köprü", `${f2(ws)} / ${f2(wr)} / ${f2(wb)}`, "mm"],
          ["Kenar taşıyıcısı", s.we, "mm, iki yanda"],
          ["Halkadaki en büyük uzama", +loose, "% (en çok 15)", pass(+loose <= 15)],
          ["Malzemeden yararlanma", use * 100, "%"],
          [
            "İstasyon sayısı",
            N + 1,
            `kesikler 2. ve 3., çekme ${list(pull)}${sizing ? `, kalibre ${sizing + 1}.` : ""}${piercing ? `, delme ${piercing + 1}.` : ""}, ayırma ${N + 1}. istasyonda`,
          ],
          ["Kesme kuvveti", Fcut / 1000, "kN"],
          ["Çekme kuvveti", (many * Pd.reduce((a, q) => a + q, 0)) / 1000, "kN, bütün kademeler"],
          ["Pot baskısı", Fhold / 1000, "kN"],
          [
            "Baskı plakasının yayları",
            `${pad.n} × Ø${f2(pad.D)}×${pad.L0}`,
            `banda değince ${say(pad.F0 / 1000)} kN (en az ${say(need0 / 1000)}), sonda ${say(pad.F / 1000)} kN`,
            pass(pad.F0 >= need0 - 1e-6 && pad.F >= need1 - 1e-6),
          ],
          ["Seçilen pres", press, `kN (gereken ${say((v.eks * total) / 1000)} kN)`],
          ["Bir vuruşun işi", work, "J"],
          ["Volan gücü", (work * v.rate) / 60000 / 0.7, "kW"],
          ["Çekme boşluğu", Sp, "mm, bir yanda"],
          ["Kesme boşluğu, bir yan", clear, "mm"],
          ["Bandın kalkışı", rise, "mm (beslemeden önce kaplar halkalardan çıkar)"],
          ["Burkulma emniyeti (en ince zımba)", worst, "en az 1,78", pass(worst >= 1.78)],
          ["Kalıp plakaları", `${f2(2 * pad.X)}×${f2(2 * pad.Y)}`, "mm"],
          ["Kapalı kalıp yüksekliği", o.shut, "mm (sap hariç)"],
          ["Pres stroku", Math.ceil(rise + T + 15), "mm (en az)"],
          ["1 m banttan", Math.floor(1000 / p) * many, "parça"],
        ],
        steps: [
          ["Açınım", "D = √(4·A/π), A = flanşlı kabın orta yüzeyi", `${f2(D)} mm`],
          ["Flanş, ilk çekmeden sonra", "Parçanın flanşı + pay, en az çekme ağzının dışında düz yüzey", `Ø${f2(Df)}`],
          ["Kesme payı", v.trim > 0 ? "Elle yazıldı" : "Tablodan, flanş çapına eklenir", `${f2(trim)} mm`],
          ["Çekme derinlikleri", "Flanş değişmez; derinlik sabit alandan", L.map((q) => f2(q.h)).join(" ; ") + " mm"],
          ["Adım", "D + 4·kesik + 2·halka + ara", `${f2(p)} mm`],
          ["Halkanın uzaması", "ε = 3·b·δ/l², l = halkanın çeyreği", `${f2(flex[0] * 100)} ; ${f2(flex[1] * 100)} %`],
          ["Kesme dayanımı", "τ = 0,8·Rm", `${say(tau)} MPa`],
          ["Çekme kuvveti", "P = π·d·S·σb·k, k tablodan (m)", Pd.map((q) => say(q / 1000)).join(" ; ") + " kN"],
          ["Baskı plakası, banda değince", "Pot baskısı + kaldırma yayları + iticiler", `${say(need0 / 1000)} kN`],
          ["Baskı plakası, sonda", "Sıyırma + kaldırma yayları + iticiler", `${say(need1 / 1000)} kN`],
          ["Pres", `${f2(v.eks)}·(kesme + çekme + yaylar)`, `${say((v.eks * total) / 1000)} kN`],
          ["Basınç merkezi", "Kuvvetlerin ağırlık merkezi, kalıp ortasından", `${f2(cop - mx)} mm`],
        ],
      };
    },
  },
};
