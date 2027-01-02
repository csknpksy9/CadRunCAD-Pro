// Drawing dies for round cups ("Kalıp Araçları > Sac Metal"): the blank, the number of draws and the die of one of them;
// diedrawmodel.js builds the die from `out`. The die stands upside down: the punch is on the lower shoe, the blank holder rides on
// the pins of the press cushion, and the drawing ring comes down with the ram. The cup is made with its open side down.
import { need, num, roundUp, say, sel } from "./machfields";
import { CAPS, PINS, PRESSES, SHANKS, TOOLS, between, plateFor, postFor, row } from "./diecalc";

const PI = Math.PI;
const f2 = (v) => String(+v.toFixed(2)).replace(".", ",");
const up1 = (v, s = 0.1) => +roundUp(v, s).toFixed(4);
// ---------- tables of the source ----------
// Trimming allowance on the height of a cup by height, for height / diameter up to 0.8, 1.6, 2.5, 4
const TRIM = [
  [10, 1, 1.2, 1.5, 2],
  [20, 1.2, 1.6, 2, 2.5],
  [50, 2, 2.5, 3.3, 4],
  [100, 3, 3.8, 5, 6],
  [150, 4, 5, 6.5, 8],
  [200, 5, 6.3, 8, 10],
  [250, 6, 7.5, 9, 11],
  [300, 7, 8.5, 10, 12],
];
// The same on the diameter of a flange by that diameter, for flange / cup up to 1.5, 2, 2.5, 3
const TRIMF = [
  [25, 1.6, 1.4, 1.2, 1],
  [50, 2.5, 2, 1.8, 1.6],
  [100, 3.5, 3, 2.5, 2.2],
  [150, 4.3, 3.6, 3, 2.5],
  [200, 5, 4.2, 3.5, 2.7],
  [250, 5.5, 4.6, 3.8, 2.8],
  [300, 6, 5, 4, 3],
];
const column = (x, L) => {
  const i = L.findIndex((q) => x <= q);
  return i < 0 ? L.length - 1 : i;
};
export const trimOf = (h, d) => row(TRIM, h)[1 + column(h / d, [0.8, 1.6, 2.5, 4])];
export const trimFlange = (dfl, d) => row(TRIMF, dfl)[1 + column(dfl / d, [1.5, 2, 2.5, 3])];
// Least ratio of the diameters after and before a draw, by thickness / blank in %: from 1.5, 1, 0.6, 0.3 and 0.1 upwards
const FROM = [1.5, 1, 0.6, 0.3, 0];
export const bandOf = (q) => FROM.findIndex((x) => q >= x);
export const LEAST = [
  [0.48, 0.5, 0.53, 0.55, 0.58],
  [0.73, 0.75, 0.76, 0.78, 0.79],
  [0.76, 0.78, 0.79, 0.8, 0.81],
  [0.78, 0.8, 0.81, 0.82, 0.83],
  [0.8, 0.82, 0.84, 0.85, 0.86],
];
export const SAFE = [
  [0.5, 0.53, 0.55, 0.58, 0.6],
  [0.75, 0.76, 0.78, 0.79, 0.8],
  [0.78, 0.79, 0.8, 0.81, 0.82],
  [0.8, 0.81, 0.82, 0.83, 0.85],
  [0.82, 0.84, 0.85, 0.86, 0.87],
];
// Greatest height / diameter that a cup with a flange reaches in one draw, by flange / cup; the columns as above
const HIGH = [
  [1.1, 0.75, 0.65, 0.57, 0.5, 0.45],
  [1.3, 0.65, 0.56, 0.5, 0.45, 0.4],
  [1.5, 0.58, 0.5, 0.45, 0.4, 0.35],
  [1.8, 0.48, 0.42, 0.37, 0.34, 0.29],
  [2, 0.42, 0.36, 0.32, 0.29, 0.25],
  [2.2, 0.35, 0.31, 0.27, 0.25, 0.22],
  [2.5, 0.28, 0.25, 0.22, 0.2, 0.17],
  [2.8, 0.22, 0.19, 0.17, 0.15, 0.13],
  [3, 0.18, 0.16, 0.14, 0.12, 0.1],
];
export const highest = (dfl, pct) =>
  between(
    HIGH.map((q) => [q[0], q[1 + bandOf(pct)]]),
    dfl,
  );
// Share of the strength of the wall that the drawing force reaches, by the ratio of the diameters
const SHARE = [
  [0.55, 1],
  [0.575, 0.93],
  [0.6, 0.86],
  [0.625, 0.79],
  [0.65, 0.72],
  [0.675, 0.66],
  [0.7, 0.6],
  [0.725, 0.55],
  [0.75, 0.5],
  [0.775, 0.45],
  [0.8, 0.4],
  [0.825, 0.35],
  [0.85, 0.3],
  [0.875, 0.25],
  [0.9, 0.2],
  [0.925, 0.15],
  [0.95, 0.1],
];
export const drawForce = (dm, S, Rm, m) => PI * dm * S * Rm * between(SHARE, m);
export const holderPressure = (D, d, S, Rm) => 0.0025 * ((D / d - 1) ** 2 + (0.5 * d) / (100 * S)) * Rm;
export const gapOf = (S, E) => S + (E < 100000 ? 0.02 : E < 150000 ? 0.04 : 0.07) * Math.sqrt(10 * S);
// Trimming at the end of the draw: a shoulder on the punch meets the bore of the ring and pinches the wall off there
export const pinchGap = (S) => +Math.max(0.01, 0.015 * S).toFixed(3); // between the two edges, a side
const PASS = 1; // mm by which the shoulder goes into the bore
// The cup with the flange that is still there when it is cut off: { rf, h, dfl, trim }
export function pinched({ d, h, S, trim }) {
  const rf = up1(Math.max(4 * S, 3), 0.5);
  return {
    rf,
    h: h + PASS + rf + S,
    dfl: +(d + 2 * S + 2 * rf + 2 * Math.max(3, 2 * S)).toFixed(3),
    trim: trim > 0 ? trim : 2 * trimOf(h, d),
  };
}
const RODS = { 20: 6, 25: 8, 32: 10, 40: 14, 50: 18, 64: 22 }; // knock-out rod through the shank

// ---------- the sheet ----------
// Area of the middle of a cup: bottom, its rounding, the wall and, with dfl, the rounding to the flange and the flange. h from the
// inside of the bottom to the rim or to the open side of the flange
export function cupArea({ d, h, S, r, dfl = 0, rf = 0 }) {
  const dm = d + S;
  const a = r + S / 2;
  const b = rf + S / 2;
  const turn = (R, c) => PI * PI * R * c; // a quarter of a ring, its centroid at the radius c
  const wall = PI * dm * (h - r - (dfl ? rf + S : 0));
  return (
    (PI / 4) * (dm - 2 * a) ** 2 +
    turn(a, dm / 2 - a + (2 * a) / PI) +
    wall +
    (dfl ? turn(b, dm / 2 + b - (2 * b) / PI) + (PI / 4) * (dfl ** 2 - (dm + 2 * b) ** 2) : 0)
  );
}
export const blankOf = (c) => Math.sqrt((4 * cupArea(c)) / PI);
// How high a cup without a flange becomes from a blank D
export const heightOf = (D, d, S, r) => r + ((PI * D * D) / 4 - cupArea({ d, h: r, S, r })) / (PI * (d + S));

// The draws from the blank to the cup: [{ d, h: inside, r: of the punch, rd: of the ring, m, from: middle diameter before }]
export function drawsOf({ d, h, S, r, dfl, rf, ratio, trim: own, few = 1 }) {
  const dm = d + S;
  const trim = own > 0 ? own : dfl ? trimFlange(dfl, d) : trimOf(h, d);
  const tall = dfl ? h : h + trim;
  const D = up1(blankOf(dfl ? { d, h, S, r, dfl: dfl + trim, rf } : { d, h: tall, S, r }));
  const pct = (100 * S) / D;
  const k = bandOf(pct);
  const T = ratio === "safe" ? SAFE : LEAST;
  const all = dm / D;
  const M = [];
  let n = 1;
  let p = T[0][k];
  while (!dfl && (p > all * 1.006 || n < few) && n < 6) {
    p *= T[Math.min(n, 4)][k];
    n += 1;
  } // half a percent is within the reading of the table
  need(p <= all * 1.006 || dfl, "Bu kap beşten çok çekme ister; bu kalıp tipi uygun değil");
  const even = dfl ? all / p : (all / p) ** (1 / n);
  let q = D;
  for (let i = 0; i < n; i++) {
    const from = q;
    const di = i === n - 1 ? d : +(from * T[Math.min(i, 4)][k] * even - S).toFixed(1);
    q = di + S;
    M.push({ d: di, from, m: q / from, least: T[Math.min(i, 4)][k] });
  }
  M.forEach((s, i) => {
    s.rd = dfl ? rf : up1(Math.max(4 * S, (i ? 0.8 : 0.6) * Math.sqrt((s.from - s.d - S) * S)), 0.5);
  });
  M.forEach((s, i) => {
    const last = i === n - 1;
    s.r = last
      ? r
      : Math.max(
          2 * S,
          Math.floor(
            2 * Math.min(i ? s.rd : s.rd * (pct > 0.6 ? 1 : pct > 0.3 ? 1.5 : 2), (s.d - M[i + 1].d) / 2 - 1),
          ) / 2,
        );
    s.h = dfl ? h : +heightOf(D, s.d, S, s.r).toFixed(2);
  });
  return { trim, tall, D, pct, L: M };
}

// The draws to a cup whose mouth is pinched off in the last one: as drawsOf, and `cut`, the state in which that happens:
// { h: depth to the holder, rf, dfl: flat rim, or 0 when the rest still stands round the sleeve of the holder, `tail` deep }
export function pinchPlan(v, Sp) {
  const { d, h, S, r } = v;
  const q = pinched(v);
  const one = drawsOf({ ...v, ...q });
  if (q.h / d <= highest(q.dfl / d, one.pct)) return { ...one, cut: { h: q.h, rf: q.rf, dfl: q.dfl, tail: 0 } };
  const own = v.trim > 0 ? v.trim : trimOf(h, d);
  const tail = Math.max(3, 2 * S) + own;
  const rp = 2 * S; // rounding of the cup before, small so that a flat ring is left between it and the drawing ring
  const wide = up1(d + 2 * (Sp + q.rf + rp + 0.2));
  let trim = 2 * own;
  let p;
  for (let k = 0; k < 40; k++) {
    p = drawsOf({ ...v, dfl: 0, trim, few: 2 });
    const { L, D } = p;
    const [b, s] = L.slice(-2);
    if (b.d < wide) {
      // the last draw needs more room: the ones before it share what is left evenly
      b.d = wide;
      const M = L.slice(0, -1);
      const even = ((wide + S) / D / M.reduce((x, c) => x * c.least, 1)) ** (1 / M.length);
      let from = D;
      for (const c of M) {
        c.from = from;
        if (c !== b) c.d = +(from * c.least * even - S).toFixed(1);
        from = c.d + S;
        c.m = from / c.from;
        if (c !== b) {
          c.r = Math.max(2 * S, Math.min(c.r, Math.floor(c.d - wide - 2) / 2));
          c.h = +heightOf(D, c.d, S, c.r).toFixed(2);
        }
      }
    }
    b.r = Math.max(rp, Math.min(b.r, Math.floor(b.d - d - 2 * (Sp + q.rf) - 0.4 + 1e-6) / 2));
    s.from = b.d + S;
    s.m = (d + S) / s.from;
    s.rd = q.rf;
    b.h = +heightOf(D, b.d, S, b.r).toFixed(2);
    const a = b.r + S / 2;
    const whole =
      cupArea({ d, h: q.h, S, r, dfl: b.d - 2 * b.r, rf: q.rf }) +
      PI * PI * a * (b.d / 2 + S / 2 - a + (2 * a) / PI) +
      PI * (b.d + S) * tail;
    const next = heightOf(Math.sqrt((4 * whole) / PI), d, S, r) - h;
    if (Math.abs(next - trim) < 0.01) break;
    trim = next;
  }
  const L = p.L;
  const s = L.at(-1);
  need(
    s.m >= s.least * 0.994 && L.every((c, i) => !i || c.d < L[i - 1].d),
    "Bu kapta sac, çapa göre kalın; son çekmede ağzı kesecek halkaya yer kalmıyor. Ağız kenarı için Sonra ayrı kesilir seçin",
  );
  return { ...p, cut: { h: q.h, rf: q.rf, dfl: 0, tail: +(tail + L.at(-2).r).toFixed(3) } };
}
const gapFor = (v) => (v.gap > 0 ? +v.gap : +gapOf(+v.S, v.E > 0 ? v.E : 210000).toFixed(2));
const plan = (v) => {
  try {
    return (!(v.dfl > 0) && v.rim === "pinch" ? pinchPlan(v, gapFor(v)) : drawsOf(v)).L.length;
  } catch {
    return 1;
  }
};
export const DRAWDIES = {
  diedraw: {
    label: "Çekme Kalıbı",
    group: "kalip",
    icon: "Cylinder",
    // Source: S. Ataşimşek, Sac Kalıpları (1977), 6. bölüm: çekme kalıpları; ağzı kıstırarak kesme: thefabricator.com, Die Basics 101; kesen köşelerin boşluğu ve 1 mm dalma yaygın tasarım değerleri
    note: "Silindirik kabın açınımını, kaç çekmede yapılacağını ve seçilen çekmenin kalıbını hesaplar. Ters kalıptır: zımba altta, pot çemberi pres yastığının pimleri üstünde, çekme halkası üst kalıptadır.",
    inputs: [
      { k: "part", l: "Kap", t: "part", d: { name: "Örnek kap", cup: true } },
      num("d", "Kabın iç çapı", "mm", 80),
      num("h", "İç derinlik", "mm", 40),
      num("S", "Sac kalınlığı", "mm", 1),
      num("r", "Taban iç yarıçapı", "mm", 6),
      num("dfl", "Flanş çapı (0: flanşsız)", "mm", 0),
      num("rf", "Flanş dibi yarıçapı", "mm", 5, { when: (v) => v.dfl > 0 }),
      { k: "mat", l: "Sac malzemesi", t: "mat", d: "Çelik" },
      num("Rm", "Çekme dayanımı", "MPa", 360, { when: (v) => !v.mat }),
      sel("stage", "Kalıbı yapılacak çekme", "1", (v) =>
        Array.from(
          { length: plan({ ...v, d: +v.d, h: +v.h, S: +v.S, r: +v.r, dfl: +v.dfl, rf: +v.rf, trim: +v.trim }) },
          (_, i) => [String(i + 1), `${i + 1}. çekme`],
        ),
      ),
      sel(
        "rim",
        "Ağız kenarı",
        "later",
        [
          ["later", "Sonra ayrı kesilir"],
          ["pinch", "Aynı vuruşta kesilir"],
        ],
        { when: (v) => !(v.dfl > 0) },
      ),
      sel("ratio", "Çekme oranı", "least", [
        ["least", "Tablonun alt sınırı"],
        ["safe", "Tablonun üst sınırı (daha güvenli)"],
      ]),
      num("trim", "Kesme payı (0: tablodan)", "mm", 0),
      num("gap", "Çekme boşluğu (0: hesaptan)", "mm", 0),
      sel(
        "tool",
        "Zımba ve halka çeliği",
        "2379",
        Object.entries(TOOLS).map(([k, [n]]) => [k, n]),
      ),
      num("eks", "Pres emniyet katsayısı", "", 1.5),
    ],
    run(v) {
      const { d, S, r, Rm } = v;
      const wants = !(v.dfl > 0) && v.rim === "pinch";
      const warn = [];
      const pass = (x) => x === true;
      const E = v.E > 0 ? v.E : 210000;
      need(S >= 0.3 && S <= 5, "Bu kalıp için sac kalınlığı 0,3 ile 5 mm arasında olmalı");
      need(Rm > 0, "Malzemenin çekme dayanımı bilinmiyor; Elle yazacağım seçeneğiyle girin");
      need(v.eks >= 1, "Pres emniyet katsayısı 1 ya da daha büyük olmalı");
      need(d >= 20, "İç çap en az 20 mm olmalı");
      need(d >= 10 * S, `İç çap sac kalınlığının en az 10 katı (${f2(10 * S)} mm) olmalı`);
      need(r >= 0 && r <= d / 2 - 5, "Taban yarıçapı kaba sığmıyor; tabanda en az 10 mm düz yüzey kalmalı");
      need(
        !(v.dfl > 0) || v.dfl >= d + 2 * S + 2 * v.rf + 2,
        "Flanş çapı, flanş dibi yarıçapından sonra düz yüzey bırakmalı",
      );
      need(v.h >= r + (v.dfl > 0 ? v.rf + S : 0) + 1, "Derinlik yarıçaplara göre çok az");
      need(!(v.trim < 0) && !(v.gap < 0), "Paylar eksi olamaz");
      const Sp = gapFor(v);
      need(Sp >= S, "Çekme boşluğu sac kalınlığından küçük olamaz");
      const { trim, D, pct, L, tall, cut } = wants ? pinchPlan(v, Sp) : drawsOf(v);
      const n = L.length;
      const i = Math.min(n, Math.max(1, +v.stage || 1)) - 1;
      const s = L[i];
      const prev = L[i - 1];
      const first = !prev;
      const pinch = wants && i === n - 1; // this is the die that cuts
      const { h, dfl, rf } = pinch ? cut : v;
      const limit = dfl ? highest(dfl / d, pct) : 0;
      need(
        !dfl || h / d <= limit,
        `Bu flanşlı kap tek çekmede çıkmaz (h/d = ${f2(h / d)}, en çok ${f2(limit)}); birden çok çekmeli flanşlı kap bu kalıp tipinde yok`,
      );
      need(!dfl || rf >= 2 * S, `Flanş dibi yarıçapı en az 2·S = ${f2(2 * S)} mm olmalı`);
      need(D <= 500, "Açınım çapı 500 mm'yi aşıyor; bu kalıp tipi uygun değil");
      const c = pinchGap(S);
      if (pinch) s.h = v.h;
      const Pc = pinch ? PI * (d + 2 * S) * S * 0.8 * Rm : 0;
      const force = L.map((q) => drawForce(q.d + S, S, Rm, q.m));
      const P = force[i];
      const before = first ? D : prev.d + 2 * S;
      const p = holderPressure(first ? D : prev.d + S, s.d + S, S, Rm);
      const Pn = (PI / 4) * (before ** 2 - (s.d + S) ** 2) * p;
      const need1 = v.eks * (P + Pn + Pc);
      const press = PRESSES.find((x) => x * 1000 >= need1);
      need(press, "Gereken kuvvet listedeki en büyük presi aşıyor");
      // ---------- the die, heights from the underside of the lower shoe ----------
      const ds = D <= 150 ? 8 : D <= 300 ? 10 : 12;
      const [capD, capH] = CAPS[ds];
      const into = 2.2 * ds;
      const dp = s.d;
      const bore = +(dp + 2 * Sp).toFixed(3);
      const vent = dp <= 100 ? 6 : dp <= 200 ? 8 : 10;
      const shank = SHANKS[press <= 100 ? 1 : press <= 250 ? 2 : press <= 800 ? 3 : 4];
      const rod = RODS[shank[0]];
      const cp = D <= 150 ? 12 : D <= 300 ? 16 : 20;
      // the punch hangs on three screws from below; a slim one gets a foot
      const pcdP0 = Math.max((capD + 5) / Math.sin(PI / 3), vent + ds + 8);
      const rest = +(dfl ? dfl + trim : prev ? prev.d + 2 * S : 0).toFixed(3); // diameter of the ring that is cut off
      const pole = pinch ? +(bore - 2 * c).toFixed(3) : dp; // the punch below the shoulder
      const df = pole >= pcdP0 + 2.6 * ds ? pole : roundUp(pcdP0 + 2.6 * ds, 1);
      const pcdP = +(df - 2.6 * ds).toFixed(2);
      const rec = 4;
      const fh = df > pole ? roundUp(into + 5, 1) : 0;
      const collar = +(bore + 12).toFixed(2);
      const cave = +(collar + 1).toFixed(2);
      const pinD = 6;
      const rl = first ? D / 2 + pinD / 2 + 0.1 : 0;
      const Dr = roundUp(
        Math.max(
          cave + 2 * (capD + 10),
          first ? 2 * rl + pinD + 10 : prev.d + 2 * S + 12,
          df + 2 * (cp + 12),
          shank[0] + 2 * capD + 26,
        ),
        5,
      );
      const pcdB = +((Math.max(cave, shank[0]) + Dr) / 2).toFixed(1);
      const pcdC = +((df + Dr) / 2).toFixed(1);
      const hr = roundUp(Math.max(into + 11, s.rd + Math.max(10, 4 * S)), 1);
      const t1 = plateFor(
        Math.max(28, 1.2 * Math.cbrt((P + Pn + Pc) / 9.80665), capH + 1 + rec + 10),
        "Alt taban",
        warn,
      );
      const t2 = plateFor(Math.max(22, shank[5] - shank[3] + 1, capH + 9), "Üst taban", warn);
      const lip = 14;
      const hole = +(pole + 1).toFixed(2);
      const sleeve = first ? 0 : +(prev.d - 0.3).toFixed(2);
      const wall = first ? 0 : (sleeve - hole) / 2;
      need(first || wall >= 2, "Bu çekmede pot çemberi çok ince kalıyor (2 mm'den az); çekme oranını değiştirin");
      const Hh = first ? plateFor(Math.max(18, D / 12), "Pot çemberi", warn) : roundUp(prev.h + 8 + lip, 1);
      const low = t1 + (fh ? fh - rec : 0) + 5;
      const zh = low + Hh;
      const zr = zh + (dfl || pinch ? S : 0);
      const free = 3;
      const zp = +(dfl || pinch ? zh + h : zh + s.rd + free + s.h).toFixed(3);
      const stroke = zp - zh;
      const nose = hr - 1;
      const brow = 8;
      const Hu0 = zp + S + nose + brow + 2 - zr - hr;
      const Hu = roundUp(Math.max(Hu0, into + 6, 2 * ds + 6), 1);
      const shut = +(zr + hr + Hu + t2).toFixed(3);
      const post = postFor(Dr * Dr);
      const lift = zp + S + nose - (zr + hr); // lift: how far the ejector rises in the upper body
      need(shut - t1 - 6 > stroke + 1.2 * post[1], "Kap bu kalıp tipi için çok derin");
      need(zp - t1 + rec <= 420, "Zımba 420 mm'yi aşıyor; bu kalıp tipi uygun değil");
      const work = ((P * (E < 100000 ? 0.65 : E < 150000 ? 0.7 : 0.8) + Pn) * stroke) / 1000;
      const open = stroke + s.h + (first ? 0 : prev.h) + 30;
      const pinL = first ? PINS.find((x) => x >= S + 13) : 0;
      if (n > 1)
        warn.push(
          `Kap ${n} çekmede yapılır. Bu hesap ${i + 1}. çekmenin kalıbıdır; ötekiler için "Kalıbı yapılacak çekme" değerini değiştirip yeni bir hesap olarak kaydedin`,
        );
      if (s.rd < 4 * S)
        warn.push(
          `Flanş dibi yarıçapı 4·S = ${f2(4 * S)} mm'den küçük; sac yırtılabilir. Daha büyük yarıçapla çekip ayrı vuruşta düzeltin`,
        );
      if (r < 2 * S)
        warn.push(
          `Taban yarıçapı 2·S = ${f2(2 * S)} mm'den küçük; taban yırtılabilir. Daha büyük yarıçapla çekip ayrı vuruşta düzeltin`,
        );
      if (n > 2) warn.push("İkinci çekmeden sonra ara tavlama gerekebilir");
      if (v.part?.holes)
        warn.push(`Kaptaki ${v.part.holes} delik çekmeden sonra delinmeli; kalıp deliksiz kap içindir`);
      if (pinch)
        warn.push(
          "Kıstırarak kesilen ağız incelir ve keskin çapaklı çıkar; kaplar aşındırıcıyla tamburlanmalı. Kesen köşeler çabuk aşınır, zımba ile halkayı yedekli yapın",
        );
      else
        warn.push(
          `${dfl ? "Flanş" : "Ağız"} çekmeden sonra ${f2(trim)} mm paydan düzgün kesilecek; açınım çapını seri kesimden önce deneyin`,
        );
      const o = {
        S,
        D,
        n,
        stage: i + 1,
        stageOf: s,
        prev: prev && { d: prev.d, r: prev.r, h: prev.h },
        dp,
        r: s.r,
        rd: s.rd,
        hs: s.h,
        dfl: dfl && !pinch ? +(dfl + trim).toFixed(3) : 0,
        pinch: pinch && { d: pole, c, h: v.h, dfl: rest, tail: cut.tail },
        Sp,
        bore,
        vent,
        df,
        pcdP,
        rec,
        fh,
        collar,
        cave,
        pinD,
        pinL,
        rl,
        Dr,
        pcdB,
        pcdC,
        cp,
        hr,
        lip,
        hole,
        sleeve,
        Hh,
        low,
        zh,
        zr,
        zp,
        stroke,
        nose,
        brow,
        Hu,
        lift,
        t1,
        t2,
        shut,
        ds,
        CAP: CAPS[ds],
        shank,
        rod,
        post,
        press,
        P,
        Pn,
        Pc,
        tool: TOOLS[v.tool],
        name: v.part?.name || "Kap",
      };
      return {
        warn,
        figure: {
          title: `Kalıp kesiti, kapalı (${i + 1}. çekme)`,
          label: "Çekme kalıbının kesiti",
          polys: section(o),
          key: [
            ["p", "Zımba"],
            ["s", "Pot çemberi"],
            ["a", "Çekme halkası ve üst gövde"],
            ["e", "İtici"],
            ["w", pinch ? "Kap ve kesilen halka" : "Kap"],
            ["g", first ? "Vuruştan önce açınım" : "Vuruştan önce kap"],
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
            say(force[j] / 1000),
          ]),
        },
        rows: [
          ["Açınım çapı", D, `mm (kesme payı ${f2(trim)} mm içinde)`],
          ["Çekme sayısı", n, `S/D = %${f2(pct)}`],
          [`${i + 1}. çekmenin iç çapı`, s.d, `mm, iç derinlik ${f2(s.h)} mm`],
          [
            "Çekme oranı m = d/D",
            s.m,
            dfl ? `h/d = ${f2(h / d)} (en çok ${f2(limit)})` : `(en az ${f2(s.least)})`,
            dfl ? pass(h / d <= limit) : pass(s.m >= s.least * 0.994),
          ],
          ["Halka ağız yarıçapı", s.rd, `mm (en az 4·S = ${f2(4 * S)})`, pass(s.rd >= 4 * S - 1e-9)],
          ["Zımba uç yarıçapı", s.r, "mm"],
          ["Çekme boşluğu", Sp, "mm, bir yanda"],
          ["Çekme kuvveti", P / 1000, "kN"],
          ...(pinch
            ? [
                ["Kesme kuvveti", Pc / 1000, "kN, çekmenin sonunda"],
                ["Kesen köşeler arasında boşluk", c, "mm, bir yanda"],
                ["Kesilen halka", `Ø${f2(rest)}/Ø${f2(bore)}`, "mm, pot çemberinin üstünde kalır"],
              ]
            : []),
          ["Pot çemberi basıncı", p, "MPa"],
          ["Pres yastığının kuvveti", Pn / 1000, "kN"],
          ["Seçilen pres", press, `kN (gereken ${say(need1 / 1000)} kN)`],
          ["Çekme işi", work, "J"],
          ["Kapalı kalıp yüksekliği", shut, "mm (sap hariç)"],
          ["Yastık yolu", stroke, "mm"],
          ["Pres stroku", open, "mm (en az, parça konup alınabilsin diye)"],
        ],
        steps: [
          ["Açınım", "D = √(4·A/π), A = sacın orta yüzeyi", `${f2(D)} mm`],
          ["Kesme payı", dfl ? "Tablodan, flanş çapına eklenir" : "Tablodan, yüksekliğe eklenir", `${f2(trim)} mm`],
          ["Sac oranı", "S/D·100", `%${f2(pct)}`],
          ["Çekme sayısı", "m1·m2·… ≤ d/D", `${f2((d + S) / D)} ; ${n} çekme`],
          ["İç derinlik, bu çekme", dfl ? "Kabın derinliği" : "Açınım alanından", `${f2(s.h)} mm`],
          [
            "Halka ağız yarıçapı",
            dfl
              ? "Parçadaki flanş dibi yarıçapı"
              : first
                ? "0,6·√((D − d)·S), en az 4·S"
                : "0,8·√((dö − d)·S), en az 4·S",
            `${f2(s.rd)} mm`,
          ],
          [
            "Çekme boşluğu",
            v.gap > 0 ? "Elle yazıldı" : `S + ${E < 100000 ? "0,02" : E < 150000 ? "0,04" : "0,07"}·√(10·S)`,
            `${f2(Sp)} mm`,
          ],
          ["Çekme kuvveti", "P = π·d·S·σb·k, k tablodan (m)", `k = ${f2(between(SHARE, s.m))} ; ${say(P / 1000)} kN`],
          ...(pinch
            ? [
                ["Kesme anında kap", "h + 1 + R + S derinlik, kalan halkayla", `${f2(h)} mm ; Ø${f2(rest)}`],
                ["Kesme kuvveti", "Pk = π·(d + 2·S)·S·0,8·σb", `${say(Pc / 1000)} kN`],
              ]
            : []),
          ["Pot basıncı", "0,0025·((β − 1)² + 0,5·d/(100·S))·σb", `β = ${f2(1 / s.m)} ; ${say(p)} MPa`],
          ["Pres", `${f2(v.eks)}·(P + Pn${pinch ? " + Pk" : ""})`, `${say(need1 / 1000)} kN`],
          ["Çekme işi", "(P·x + Pn)·yol", `${say(work)} J`],
          ...(tall > 0 && !dfl && !wants ? [["Kesmeden önce kap", "h + pay", `${f2(tall)} mm`]] : []),
        ],
      };
    },
  },
};

// ---------- sections: [axial, radius] corners of the turned parts, x upwards ----------
// A corner is { p } or { p, arc: [middle, r, a0, a1] }, where the arc runs from this corner to the next one
const P0 = (...p) => ({ p });
const bow = (r, x, y, c, a0, a1) => (r > 1e-6 ? [{ p: [x, y], arc: [c, r, a0, a1] }] : []);
export const PROFILES = {
  punch: (o) => {
    const L = o.zp - o.t1 + o.rec;
    const R = o.dp / 2;
    const F = o.df / 2;
    const C = o.pinch ? o.pinch.d / 2 : R;
    return [
      P0(0, F),
      ...(o.fh ? [P0(o.fh, F), P0(o.fh, C)] : []),
      ...(o.pinch ? [P0(L - o.pinch.h, C), P0(L - o.pinch.h, R)] : []),
      ...bow(o.r, L - o.r, R, [L - o.r, R - o.r], 0, PI / 2),
      P0(L, R - o.r),
      P0(L, o.vent / 2),
      P0(0, o.vent / 2),
    ];
  },
  holder: (o) => {
    const R = o.Dr / 2;
    const i = o.hole / 2;
    const u = o.sleeve / 2;
    if (!o.prev) return [P0(0, R), P0(o.Hh, R), P0(o.Hh, i), P0(0, i)];
    const r = Math.min(o.prev.r, u - i - 0.5);
    return [
      P0(0, R),
      P0(o.lip, R),
      P0(o.lip, u),
      ...bow(r, o.Hh - r, u, [o.Hh - r, u - r], 0, PI / 2),
      P0(o.Hh, u - r),
      P0(o.Hh, i),
      P0(0, i),
    ];
  },
  ring: (o) => {
    const b = o.bore / 2;
    const R = o.Dr / 2;
    return [P0(0, R), P0(o.hr, R), P0(o.hr, b), ...bow(o.rd, o.rd, b, [o.rd, b + o.rd], PI, 1.5 * PI), P0(0, b + o.rd)];
  },
  body: (o) => [P0(0, o.Dr / 2), P0(o.Hu, o.Dr / 2), P0(o.Hu, o.cave / 2), P0(0, o.cave / 2)],
  ejector: (o) => {
    const L = o.nose + o.brow;
    const n = o.bore / 2 - 0.2;
    const t = (o.rod * 0.85) / 2;
    return [
      P0(0, n),
      P0(o.nose, n),
      P0(o.nose, o.collar / 2),
      P0(L, o.collar / 2),
      P0(L, t),
      P0(L - 1.5 * o.rod, t),
      P0(L - 1.5 * o.rod, 0),
      P0(0, 0),
    ];
  },
  // the ring of sheet that is pinched off, x = 0 at its lower end; after a second draw its rim still stands round the sleeve
  scrap: ({ S, rd, bore, pinch, prev }) => {
    if (pinch.tail) {
      const x = pinch.tail;
      const m = [x + S + rd, bore / 2 + rd];
      const i = pinch.d / 2 + 0.02;
      const a = PI + Math.asin((m[1] - i) / (rd + S));
      const u = prev.d / 2;
      const k = [x - prev.r, u - prev.r];
      return [
        P0(0, u + S),
        { p: [k[0], u + S], arc: [k, prev.r + S, 0, PI / 2] },
        P0(x + S, k[1]),
        { p: [x + S, m[1]], arc: [m, rd, PI, 1.5 * PI] },
        P0(m[0], bore / 2),
        P0(m[0], i),
        { p: [m[0] + (rd + S) * Math.cos(a), i], arc: [m, rd + S, PI, a] },
        P0(x, m[1]),
        { p: [x, k[1]], arc: [k, prev.r, 0, PI / 2] },
        P0(k[0], u),
        P0(0, u),
      ];
    }
    const m = [S + rd, bore / 2 + rd];
    const i = pinch.d / 2 + 0.02;
    const a = PI + Math.asin((m[1] - i) / (rd + S));
    return [
      P0(0, pinch.dfl / 2),
      P0(S, pinch.dfl / 2),
      { p: [S, m[1]], arc: [m, rd, PI, 1.5 * PI] },
      P0(m[0], bore / 2),
      P0(m[0], i),
      { p: [m[0] + (rd + S) * Math.cos(a), i], arc: [m, rd + S, PI, a] },
      P0(0, m[1]),
    ];
  },
  cup: (o) => cup({ d: o.dp, h: o.hs, S: o.S, r: o.r, dfl: o.dfl, rf: o.rd }),
};
// The cup with its open side at x = 0
function cup({ d, h, S, r, dfl, rf }) {
  const i = d / 2;
  const u = i + S;
  const H = h + S;
  const R = r + S;
  return [
    ...(dfl
      ? [P0(0, dfl / 2), P0(S, dfl / 2), { p: [S, u + rf], arc: [[S + rf, u + rf], rf, PI, 1.5 * PI] }, P0(S + rf, u)]
      : [P0(0, u)]),
    ...bow(R, H - R, u, [H - R, u - R], 0, PI / 2),
    P0(H, u - R),
    P0(H, 0),
    P0(h, 0),
    P0(h, i - r),
    ...(r > 1e-6 ? [{ p: [h, i - r], arc: [[h - r, i - r], r, 0, PI / 2] }, P0(h - r, i)] : []),
    ...(dfl ? [{ p: [S + rf, i], arc: [[S + rf, i + S + rf], S + rf, PI, 1.5 * PI] }, P0(0, i + S + rf)] : [P0(0, i)]),
  ];
}
// Corners with the arcs in short steps
const traced = (Q) =>
  Q.flatMap(({ p, arc }) => {
    if (!arc) return [p];
    const [c, r, a0, a1] = arc;
    const at = (a) => [c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)];
    const A = Array.from({ length: 9 }, (_, i) => at(a0 + ((a1 - a0) * i) / 8));
    return Math.hypot(A[0][0] - p[0], A[0][1] - p[1]) < 1e-6 ? A : A.reverse();
  });
function section(o) {
  const both = (Q, z, what) => {
    const L = traced(Q).map(([x, y]) => [y, x + z]);
    return [
      [L, what],
      [L.map(([x, y]) => [-x, y]), what],
    ];
  };
  const open = o.stroke;
  const blank = o.prev
    ? both(cup({ ...o.prev, S: o.S }), o.zp - o.prev.h, "g")
    : [
        [
          [
            [-o.D / 2, o.zp],
            [o.D / 2, o.zp],
            [o.D / 2, o.zp + o.S],
            [-o.D / 2, o.zp + o.S],
          ],
          "g",
        ],
      ];
  return open > 0
    ? [
        ...both(PROFILES.body(o), o.zr + o.hr, "a"),
        ...both(PROFILES.ring(o), o.zr, "a"),
        ...both(PROFILES.ejector(o), o.zp + o.S, "e"),
        ...both(PROFILES.punch(o), o.t1 - o.rec, "p"),
        ...both(PROFILES.holder(o), o.low, "s"),
        ...both(PROFILES.cup(o), o.zp - o.hs, "w"),
        ...(o.pinch ? both(PROFILES.scrap(o), o.zh - o.pinch.tail, "w") : []),
        ...blank,
      ]
    : [];
}
