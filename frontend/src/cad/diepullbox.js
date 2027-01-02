// Progressive dies that draw square and rectangular cups out of the strip ("Kalıp Araçları > Sac Metal"); diepullboxmodel.js builds the die.
// Like the die for round cups (diepull.js): pilot holes, two rings of slots that leave the blank on narrow bridges, an idle station, the
// draw, if needed a station that sizes the radii, the holes, the last cut in the flange. One draw only, so the depth is limited by the radius
// of the corners. Every outline of a tool is the inner outline of the cup moved out by some distance; `off(o, x)` gives it.
// The strip runs towards +X; station i is at x = i·p, the cup in the middle of the strip; z = 0 of the cup is the top of the strip.
import { need, num, roundUp, say, sel, upTo } from "./machfields";
import { CAPS, LAND, PRESSES, PULL, SHANKS, TOOLS, clearance, factor, plateFor, postFor, row } from "./diecalc";
import { along, circleLoop, inside, moved, plateLoop, points, toEdge, within } from "./dieshape";
import { cupArea, gapOf, highest, holderPressure, trimFlange } from "./diedraw";
import { PIN, PLUG, platesOf, springFor } from "./diepull";

const PI = Math.PI;
const f2 = (v) => String(+v.toFixed(2)).replace(".", ",");
const f3 = (v) => String(+v.toFixed(3)).replace(".", ",");
const tidy = (v) => +v.toFixed(3);
const up = (v, s = 0.1) => +roundUp(v, s).toFixed(3);
export const BOXSAMPLE = {
  name: "Örnek kare kap",
  cup: true,
  box: true,
  holes: 1,
  bores: [{ d: 8, x: 0, y: 0, rim: false }],
};

// A rounded rectangle [x, y, r] moved out by a distance, as a closed outline
export const grow = ([x, y, r], d = 0) => [x + 2 * d, y + 2 * d, Math.max(0, r + d)].map(tidy);
export const loopOf = (q, d = 0) => plateLoop(...grow(q, d));

// ---------- the draw ----------
// Depth that one draw reaches. Source: MetalForming magazine, October 2017 and December 2019: so many times the radius of the corner, less in
// proportion when the centres of the corners stand nearer than six radii; at most 0.8 of the width. A corner that is nearly round follows
// the table of round cups instead. 0.9 of it in the strip is this program's own choice, as for round cups
const TIMES = [
  [4.75, 8],
  [9.5, 7],
  [12.7, 6],
  [19, 5],
  [Infinity, 4],
];
export function deepest({ b, rc, wide, pct, ratio }) {
  const k = TIMES.find((q) => rc <= q[0])[1];
  const corner = k * rc * Math.min(1, (b - 2 * rc) / (6 * rc));
  const round = highest(wide / rc, pct) * 2 * rc; // wide: how far the flange reaches from the centre of the corner
  return Math.min(0.8 * b, Math.max(corner, round)) * (ratio === "least" ? 1 : 0.9);
}
// The blank: straight sides as long as the sheet that is bent there, corners rounded so that the area is that of the cup, but never so
// far that the corner lacks sheet for its own quarter of a round cup. This is this program's own rule: equal area.
// The corners of a small cup would have to be rounder than its sides are long; it keeps some sheet too much, which the last cut takes off
export function boxPlan({ a, b, rc, h, S, r, fa, fb, frc, rf, trim: own, ratio }) {
  const rd = up(Math.max(rf, 3 * S), 0.5) > rf + 1e-9 && rf < 3 * S ? up(3 * S, 0.5) : rf;
  const soft = Math.max(r, Math.min(rc, up(2 * S, 0.5)));
  const rp = r < 2 * S ? soft : r;
  const least = S + rd + Math.max(1.5, 1.5 * S);
  const trim = tidy(Math.max(own > 0 ? own : trimFlange(fa, a), least - (fa - a) / 2, least - (fb - b) / 2));
  const F = grow([fa, fb, frc], trim);
  const c = [a / 2 - rc, b / 2 - rc];
  const mouth = rc + S + rd;
  const flat = (w, x) =>
    rc - rp + (PI / 2) * (rp + S / 2) + (h - rp - rd - S) + (PI / 2) * (rd + S / 2) + (w / 2 - x / 2 - S - rd);
  const e = [flat(F[0], a), flat(F[1], b)];
  const q = [F[0] / 2 - c[0], F[1] / 2 - c[1]]; // the flange, seen from the centre of the corner
  const rimmed = q[0] * q[1] - (1 - PI / 4) * F[2] ** 2 - (PI / 4) * mouth ** 2;
  const A = cupArea({ d: 2 * rc, h, S, r: rp, dfl: 2 * mouth, rf: rd }) / 4 + rimmed;
  const wide = (q[0] + q[1] - 2 * F[2]) / Math.SQRT2 + F[2];
  const reach = Math.sqrt(cupArea({ d: 2 * rc, h, S, r: rp, dfl: 2 * wide, rf: rd }) / PI);
  const even = Math.sqrt(Math.max(0, (e[0] * e[1] - A) / (1 - PI / 4)));
  const corner = ((e[0] + e[1]) / Math.SQRT2 - reach) / (Math.SQRT2 - 1);
  const X = up(2 * (c[0] + e[0]));
  const Y = up(2 * (c[1] + e[1]));
  const R = Math.max(0, Math.floor(2 * Math.min(even, corner, Math.min(X, Y) / 2 - 4)) / 2);
  const pct = (100 * S) / (2 * reach);
  const high = deepest({ b, rc, wide, pct, ratio });
  return { D: [X, Y, R], F, rd, rp, trim, high, reach, m: (rc + S / 2) / reach, size: rd !== rf || rp !== r };
}
// Force of the draw: corners as quarters of a cup, sides as bends under a blank holder. Common values: 0.5 to 2 by the depth, and 0.3
const pullForce = ({ a, b, rc, h, S, Rm }) =>
  (Math.min(2, Math.max(0.5, 0.5 + 0.375 * (h / rc - 2))) * 2 * PI * (rc + S / 2) + 0.3 * 2 * (a + b - 4 * rc)) *
  S *
  Rm;

// ---------- the strip ----------
// Half of the band between an outline and a larger one, over its side +Y, without half a bridge at both ends
function halfBand(q0, q1, w) {
  const side = ([X, Y, r]) => {
    const [x, y] = [X / 2, Y / 2];
    const A = (sx, a0) => ({ t: "arc", c: [sx * (x - r), y - r], r, a0, a1: a0 + PI / 2 });
    return { x, y, r, right: A(1, 0), left: A(-1, PI / 2) };
  };
  const [i, o] = [side(q0), side(q1)];
  const L = (p1, p2) => ({ t: "line", p1, p2 });
  return [
    L([o.x, w / 2], [o.x, o.y - o.r]),
    o.right,
    L([o.x - o.r, o.y], [o.r - o.x, o.y]),
    o.left,
    L([-o.x, o.y - o.r], [-o.x, w / 2]),
    L([-o.x, w / 2], [-i.x, w / 2]),
    L([-i.x, w / 2], [-i.x, i.y - i.r]),
    { ...i.left, rev: true },
    L([i.r - i.x, i.y], [i.x - i.r, i.y]),
    { ...i.right, rev: true },
    L([i.x, i.y - i.r], [i.x, w / 2]),
    L([i.x, w / 2], [o.x, w / 2]),
  ].filter((q) => (q.t === "line" ? Math.hypot(q.p1[0] - q.p2[0], q.p1[1] - q.p2[1]) > 1e-6 : q.r > 1e-6));
}
// Both halves; across: the bridges stand on the sides ±Y instead of ±X
export const bandsOf = (q0, q1, w, across) => {
  const q = halfBand(...[q0, q1].map(([x, y, r]) => (across ? [y, x, r] : [x, y, r])), w);
  return (across ? [-90, 90] : [0, 180]).map((a) => moved(q, a));
};
function stripOf({ S, D, edge }) {
  const ws = up(Math.max(2, 1.5 * S), 0.5);
  const wr = up(Math.max(2.5, 2 * S + 1), 0.5);
  const wb = up(Math.max(4, 3 * S), 0.5);
  const wc = up(Math.max(2.5, 1.5 * S + 1), 0.5);
  const go = 2 * ws + wr;
  const p = up(D[0] + 2 * go + wc);
  const we = edge > 0 ? edge : Math.max(6, 3 * S + 2);
  need(we >= 5, "Taşıyıcı şerit en az 5 mm olmalı; kılavuzlu pimler bandı 3 mm kavrar");
  const dp = p < 45 ? 4 : p < 75 ? 5 : 6;
  const free = Math.max(2, 1.5 * S);
  const P = points(loopOf(D, go), 5);
  let yp = D[1] / 2 - D[2];
  while (within([p / 2, yp], P) || toEdge([p / 2, yp], P) < dp / 2 + free) yp += 0.1;
  yp = up(yp);
  const half = up(Math.max(D[1] / 2 + go + we, yp + dp / 2 + free));
  return { ws, wr, wb, wc, we: tidy(half - D[1] / 2 - go), go, p, rows: [0], half, B: 2 * half, dp, yp };
}

export const BOXDIES = {
  diebox: {
    label: "Kare Kap Adımlı Kalıbı",
    group: "kalip",
    icon: "Square",
    note: "Flanşlı kare ya da dikdörtgen kabı banttan koparmadan, tek çekmede yapar: arama delikleri, açınımı köprülere bırakan iç ve dış kesikler, çekme, gerekirse yarıçap kalibresi, delikler ve ayırma. Derinliği köşe yarıçapı sınırlar. Açınım kabın alanından bulunur; köşeleri ancak deneme çekmesiyle kesinleşir.",
    inputs: [
      { k: "part", l: "Kap", t: "part", d: BOXSAMPLE },
      num("a", "İç boy", "mm", 40),
      num("b", "İç en", "mm", 30),
      num("rc", "Köşe iç yarıçapı", "mm", 6),
      num("h", "İç derinlik", "mm", 12),
      num("S", "Sac kalınlığı", "mm", 0.8),
      num("r", "Taban iç yarıçapı", "mm", 3),
      num("fa", "Flanş boyu", "mm", 56),
      num("fb", "Flanş eni", "mm", 46),
      num("frc", "Flanşın köşe yarıçapı", "mm", 10),
      num("rf", "Flanş dibi yarıçapı", "mm", 2.5),
      { k: "mat", l: "Sac malzemesi", t: "mat", d: "Çelik" },
      num("Rm", "Çekme dayanımı", "MPa", 360, { when: (v) => !v.mat }),
      sel("lie", "Kabın banttaki duruşu", "auto", [
        ["auto", "En az malzeme"],
        ["x", "Uzun kenar besleme yönünde"],
        ["y", "Uzun kenar besleme yönüne dik"],
      ]),
      sel("ratio", "Çekme derinliği", "safe", [
        ["safe", "Sınırın 0,9 katına kadar (şerit için önerilen)"],
        ["least", "Sınıra kadar"],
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
      const { S, r, rc, h, rf, Rm } = v;
      const warn = [];
      const pass = (x) => x === true;
      const E = v.E > 0 ? v.E : 210000;
      need(S >= 0.3 && S <= 2, "Bu kalıp için sac kalınlığı 0,3 ile 2 mm arasında olmalı");
      need(Rm > 0, "Malzemenin çekme dayanımı bilinmiyor; Elle yazacağım seçeneğiyle girin");
      need(v.eks >= 1, "Pres emniyet katsayısı 1 ya da daha büyük olmalı");
      need(!(v.trim < 0) && !(v.gap < 0) && !(v.edge < 0), "Paylar eksi olamaz");
      const turned = v.a < v.b; // a is the long side from here on
      const [a, b, fa, fb] = turned ? [v.b, v.a, v.fb, v.fa] : [v.a, v.b, v.fa, v.fb];
      const holes0 = (v.part?.bores || []).filter((q) => q.d > 0).map((q) => (turned ? { ...q, x: -q.y, y: q.x } : q));
      need(b >= 15, "Kabın iç eni en az 15 mm olmalı");
      need(
        rc >= 2 * S && rc >= 1.5,
        `Köşe yarıçapı en az ${f2(Math.max(1.5, 2 * S))} mm olmalı; daha keskin köşe çekilirken yırtılır`,
      );
      need(2 * rc <= b - 2, "Köşe yarıçapı kabın enine göre çok büyük; kap yuvarlaksa Çekmeli Adımlı Kalıp kullanın");
      need(r >= 0 && r <= rc, "Taban yarıçapı köşe yarıçapından büyük olamaz");
      need(b - 2 * r >= 4, "Taban yarıçapı kaba sığmıyor; tabanda en az 4 mm düz yüzey kalmalı");
      need(
        fa >= a + 2 * S + 2 * rf + 2 && fb >= b + 2 * S + 2 * rf + 2,
        "Bu kalıp flanşlı kare kap içindir; flanş her yanda yarıçaptan sonra en az 1 mm düz olmalı",
      );
      need(v.frc >= 0 && 2 * v.frc <= Math.min(fa, fb), "Flanşın köşe yarıçapı flanşa sığmıyor");
      need(h >= r + rf + S + 0.5, "Derinlik yarıçaplara göre çok az");
      const Sp = v.gap > 0 ? +v.gap : +gapOf(S, E).toFixed(2);
      need(Sp >= S, "Çekme boşluğu sac kalınlığından küçük olamaz");
      const plan = boxPlan({ a, b, rc, h, S, r, fa, fb, frc: v.frc, rf, trim: v.trim, ratio: v.ratio });
      const { rd, rp, high, size, trim } = plan;
      need(h >= rp + rd + S + 0.2, "Derinlik çekme yarıçaplarına göre çok az; yarıçapları büyütün");
      const flip = ([x, y, q]) => [y, x, q];
      const laid = ["x", "y"].map((way) => {
        const D = way === "x" ? plan.D : flip(plan.D);
        const s = stripOf({ S, D, edge: v.edge });
        return { way, D, s, A: s.p * s.B };
      });
      const { way, D, s } = laid.find((q) => q.way === v.lie) || laid.reduce((m, q) => (q.A < m.A - 1e-6 ? q : m));
      const as = way === "x" ? (q) => q : flip;
      const C = as([a, b, rc]); // inside of the cup, along and across the strip
      const F = as(plan.F);
      const O = as([fa, fb, v.frc]);
      const { p, half, go, ws, wr, wb, dp, yp } = s;
      const bores = holes0.map((q) => (way === "x" ? q : { ...q, x: -q.y, y: q.x }));
      const tau = 0.8 * Rm;
      // ---------- stations ----------
      const st = 4;
      let N = st;
      const sizing = size ? (N += 1) : 0;
      const piercing = bores.length ? (N += 1) : 0;
      N += 1;
      // ---------- forces ----------
      const inner = bandsOf(D, grow(D, ws), wb, false);
      const outer = bandsOf(grow(D, ws + wr), grow(D, go), wb, true);
      const force = (q) => along(q).L * S * tau * factor(ws, S);
      const clear = clearance(S, tau);
      const Pd = pullForce({ a, b, rc, h, S, Rm });
      const round = along(loopOf(C, S / 2)).L;
      const Psize = size ? 0.5 * round * S * Rm : 0;
      const cut = (x, P) => ({ x, P, cuts: true });
      const loads = [
        cut(0, 2 * PI * dp * S * tau * factor(dp, S)),
        cut(1, 2 * force(inner[0])),
        cut(2, 2 * force(outer[0])),
        { x: st, P: Pd },
        ...(size ? [{ x: sizing, P: Psize }] : []),
        ...(piercing
          ? [
              cut(
                piercing,
                bores.reduce((x, q) => x + PI * q.d * S * tau * factor(q.d, S), 0),
              ),
            ]
          : []),
        cut(N, along(loopOf(O)).L * S * tau),
      ];
      const Fcut = loads.filter((q) => q.cuts).reduce((x, q) => x + q.P, 0);
      const Fall = loads.reduce((x, q) => x + q.P, 0);
      const area = (q) => inside(q).A;
      const AD = area(loopOf(D));
      const AC = area(loopOf(C, S));
      const Fhold = holderPressure(Math.sqrt((4 * AD) / PI), Math.sqrt((4 * AC) / PI), S, Rm) * (AD - AC);
      // ---------- heights ----------
      const rise = Math.ceil(h + 2);
      const T = Math.ceil(h + 3 + (piercing ? S : 0));
      const ds = Math.max(D[0], D[1]) > 70 ? 10 : 8;
      const [capD, capH] = CAPS[ds];
      const tooDeep = "Kap bu kalıp tipi için çok derin; bandı kaldıran yayların yolu yetmiyor";
      const lift = springFor(rise, 16, tooDeep);
      const hr = Math.ceil(Math.max(10, rd + 6));
      const push = springFor(h, 16, tooDeep);
      const spread = (x) => (x >= 60 ? [-x / 4, x / 4] : [0]).map(tidy);
      const pushers = spread(C[0]).flatMap((x) => spread(C[1]).map((y) => [x, y]));
      const h0 = plateFor(Math.max(24, h + hr + 5, h + 12), "Dişi plaka", warn);
      const pinFoot = h0 - PIN.stop - rise - PIN.hh;
      const t1 = plateFor(
        Math.max(28, capH + 14, lift.len + PLUG.h - pinFoot, push.len + PLUG.h - (h0 - (h + hr + 4))),
        "Alt taban",
        warn,
      );
      const ts = plateFor(22, "Baskı plakası", warn);
      // ---------- the sprung plate ----------
      const pins = [];
      const each = Math.max(1, Math.floor(75 / p));
      for (let i = 0; i < N; i += each) pins.push(i);
      if (pins.at(-1) !== N) pins.push(N);
      const Flift = 2 * pins.length * lift.F;
      const Fpush = pushers.length * (1 + (size ? 1 : 0)) * push.F0;
      const [, k1, k2] = row(PULL, S);
      const need0 = Fhold + Flift + Fpush;
      const need1 = Math.max(k1, k2) * Fcut + Flift + Fpush;
      const cop = loads.reduce((x, q) => x + q.P * q.x * p, 0) / Fall;
      const wall = tidy(Sp + Math.max(8.5, rd + 4)); // the drawing ring, from the inside of the cup to its outside
      const land = row(LAND, S)[1];
      const rim = tidy(land + 4); // the same round the last cut
      const widest = Math.max(C[0] + 2 * wall, O[0] + 2 * rim) + 6;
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
      const DR = Math.max(D[0] - F[0], D[1] - F[1]) / 2;
      const Lq = along(loopOf(D, ws + wr / 2)).L / 4 - wb;
      const flex = (3 * wr * DR) / Lq ** 2;
      // ---------- slender punches ----------
      const free = Math.max(Op, h + S);
      const [room, tight, edge] = [points(loopOf(C), 4), points(loopOf(C, S + 2), 4), points(loopOf(O), 4)];
      const clearOf = (q, P) => (within([q.x, q.y], P) ? 1 : -1) * toEdge([q.x, q.y], P);
      const punches = bores.map((q) => {
        const inn = clearOf(q, room);
        if (q.rim)
          need(
            -clearOf(q, tight) >= q.d / 2 && clearOf(q, edge) - q.d / 2 >= 1,
            "Flanştaki delik kabın gövdesine ya da kenara çok yakın",
          );
        else need(inn - q.d / 2 >= 0.5, "Taban deliği kabın duvarına çok yakın; bu kalıpta delinemez");
        if (!q.rim && inn - q.d / 2 < r + S) warn.push("Taban deliği taban yarıçapına çok yakın; kenarı eğri çıkar");
        const sh =
          [q.d >= 6 ? q.d : 0, 6, 5, 4].find((x) => x >= q.d + (q.d >= 6 ? 0 : 1) && (q.rim || inn - x / 2 >= 0.3)) ||
          q.d;
        return { ...q, sh, F: PI * q.d * S * tau * factor(q.d, S) };
      });
      const worst = Math.min(
        ...punches.map((q) => (2 * PI * PI * E * ((PI * q.sh ** 4) / 64)) / free ** 2 / q.F),
        (2 * PI * PI * E * inside(inner[0]).I) / Op ** 2 / force(inner[0]),
      );
      // ---------- cautions ----------
      if (v.part?.holes > bores.length)
        warn.push(`Kaptaki ${v.part.holes - bores.length} delik okunamadı; kalıba konmadı`);
      if (h > high)
        warn.push(
          `Bu köşe yarıçapıyla tek çekmede en çok ${f2(high)} mm derinliğe inilir; köşe yarıçapını büyütün ya da derinliği azaltın. Kare kap bu kalıpta ikinci kez çekilmez`,
        );
      if (flex > 0.15)
        warn.push(
          "Kesikler arasındaki halka çok zorlanıyor; taşıyıcı kopabilir ya da bant kayabilir. Çekme oranını ya da derinliği azaltın",
        );
      if (Math.abs(cop - mx) > pad.X / 3)
        warn.push("Basınç merkezi kalıp ortasından uzak; bağlama sapı basınç merkezine kondu");
      warn.push(
        "Açınım hesaptır; köşelerde sac kalınlaşır, düz kenarlarda serbest akar. İlk bandı kesik ve arama delikleriyle deneyip açınımın köşelerini ona göre düzeltin",
      );
      const use = boxPlan({ a, b, rc, h, S, r, fa, fb, frc: v.frc, rf, trim: 1e-6, ratio: v.ratio });
      const net = area(loopOf(use.D)) / (p * s.B);
      const work = (Fcut * 0.5 * S + Pd * 0.65 * h + ((pad.F + pad.F0) / 2) * T) / 1000;
      // ---------- the picture ----------
      const ghosts = [];
      const now = [];
      const X0 = x0 - 4;
      const X1 = (N + 0.5) * p;
      const disc = (x, y, q) => points(circleLoop([x, y], q), 10);
      const at = (loop, i) => points(moved(loop, 0, [i * p, 0]), 8);
      const moons = bandsOf(F, grow(D, ws), wb, false);
      for (let i = 0; i <= N; i++) {
        [-yp, yp].forEach((y) => (i ? ghosts : now).push([disc((i - 0.5) * p, y, dp), i ? "n" : "p"]));
        if (i >= 1) inner.forEach((q) => (i > 1 ? ghosts : now).push([at(q, i), i > 1 ? "n" : "p"]));
        if (i >= 2) outer.forEach((q) => (i > 2 ? ghosts : now).push([at(q, i), i > 2 ? "n" : "p"]));
        if (i >= st) {
          moons.forEach((q) => ghosts.push([at(q, i), "n"]));
          now.push([at(loopOf(C, S + rd), i), "a"], [at(loopOf(C), i), i === st || i === sizing ? "s" : "a"]);
        }
        if (piercing && i >= piercing && i < N)
          punches.forEach((q) => now.push([disc(i * p + q.x, q.y, q.d), i === piercing ? "p" : "n"]));
        if (i === N) now.push([at(loopOf(O), i), "p"]);
      }
      const pilots = Array.from({ length: N }, (_, i) => i + 1).flatMap((i) =>
        [-yp, yp].map((y) => [tidy((i - 0.5) * p), y]),
      );
      const grips = pins.flatMap((i) =>
        [-1, 1].map((q) => ({ x: tidy(i * p), y: tidy(q * (half + PIN.d / 2 - PIN.grip)), s: q })),
      );
      const dots = [
        ...pilots.map(([x, y]) => [disc(x, y, dp), "e"]),
        ...grips.map((q) => [disc(q.x, q.y, PIN.d), "d"]),
      ];
      const o = {
        ...s,
        box: true, // the parts that differ from those of a round cup come from diepullboxmodel.js
        ...{ pinch: null, hollow: null, hollowBy: 0, L: [{ st, h, r: rp, rd, hr, spring: push }] },
        ...{ S, C, D, F, O, h, r, rf, rd, rp, st, N, sizing, piercing, inner, outer, moons, Sp, wall, rim, clear },
        ...{ punches, pilots, grips, lift, pushers, rise, T, ds, CAP: CAPS[ds], h0, t1, t2, ts, a1, ps, Op, tb },
        ...{ up0, z, pad, mx, cop, shank, land, press, use: net, high },
        post: postFor(4 * pad.X * pad.Y),
        F0: total,
        tool: TOOLS[v.tool],
        shut: tidy(z.end),
        name: v.part?.name || "Kap",
      };
      const size2 = (q) => `${f2(q[0])}×${f2(q[1])}`;
      return {
        warn,
        figure: {
          title: "Bant ve istasyonlar, üstten (besleme soldan sağa)",
          label: "Kare kap adımlı kalıbının bant planı",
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
        rows: [
          ["Açınım", size2(D), `mm, köşesi R${f2(D[2])} (çekmeden sonra flanş ${size2(F)})`],
          ["Çekme derinliği", h, `mm (tek çekmede en çok ${f2(high)})`, pass(h <= high + 1e-9)],
          ["Köşede çekme oranı", plan.m, "köşe yarıçapı / açınımda ona düşen yarıçap"],
          ["Bant genişliği", s.B, "mm"],
          ["Adım", p, `mm (açınımın ${f2(p / D[0])} katı)`],
          ["Kesik / halka / köprü", `${f2(ws)} / ${f2(wr)} / ${f2(wb)}`, "mm"],
          ["Kenar taşıyıcısı", s.we, "mm, iki yanda"],
          ["Halkadaki en büyük uzama", flex * 100, "% (en çok 15)", pass(flex <= 0.15)],
          ["Malzemeden yararlanma", net * 100, "%"],
          [
            "İstasyon sayısı",
            N + 1,
            `kesikler 2. ve 3., çekme ${st + 1}.${sizing ? `, kalibre ${sizing + 1}.` : ""}${piercing ? `, delme ${piercing + 1}.` : ""}, ayırma ${N + 1}. istasyonda`,
          ],
          ["Kesme kuvveti", Fcut / 1000, "kN"],
          ["Çekme kuvveti", Pd / 1000, "kN"],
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
          ["1 m banttan", Math.floor(1000 / p), "parça"],
        ],
        steps: [
          ["Açınımın kenarları", "Taban + dipteki yay + duvar + flanş dibindeki yay + flanş", `${size2(D)} mm`],
          ["Açınımın köşesi", "Alan kabın orta yüzeyinden az olmaz, köşede çeyrek kaba yetecek sac kalır", `R${f2(D[2])}`],
          [
            "Kesme payı",
            v.trim > 0 ? "Elle yazıldı" : "Tablodan; çekme ağzının dışında düz yüzey kalır",
            `${f2(trim)} mm`,
          ],
          [
            "Derinlik sınırı",
            "Köşe yarıçapının 4 ile 8 katı; köşeler 6 yarıçaptan yakınsa orantılı az, en çok 0,8·en",
            `${f2(high)} mm`,
          ],
          ["Çekme yarıçapları", "Halka en az 3·S, zımba en az 2·S", `R${f3(rd)} ; R${f3(rp)}`],
          ["Adım", "Açınım + 4·kesik + 2·halka + ara", `${f2(p)} mm`],
          ["Halkanın uzaması", "ε = 3·b·δ/l², l = halkanın çeyreği", `${f2(flex * 100)} %`],
          ["Kesme dayanımı", "τ = 0,8·Rm", `${say(tau)} MPa`],
          [
            "Çekme kuvveti",
            "P = (k·2π·köşe + 0,3·düz kenarlar)·S·Rm, k = 0,5 ile 2 arası, derinlikten",
            `${say(Pd / 1000)} kN`,
          ],
          ["Baskı plakası, banda değince", "Pot baskısı + kaldırma yayları + iticiler", `${say(need0 / 1000)} kN`],
          ["Baskı plakası, sonda", "Sıyırma + kaldırma yayları + iticiler", `${say(need1 / 1000)} kN`],
          ["Pres", `${f2(v.eks)}·(kesme + çekme + yaylar)`, `${say((v.eks * total) / 1000)} kN`],
          ["Basınç merkezi", "Kuvvetlerin ağırlık merkezi, kalıp ortasından", `${f2(cop - mx)} mm`],
        ],
      };
    },
  },
};
