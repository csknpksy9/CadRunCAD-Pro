// The parts of a drawing die and where they stand, from the answer of diedraw.js. All blocks are turned parts on the axis of the die.
// Shown closed, with the drawn cup in it; z = 0 is the underside of the lower shoe.
import { asmSpec, place, set } from "./machasm";
import { axis, circle, outline } from "./machmodel";
import { GENERAL, ISO, LEFT, SECTION, cylPart, geoTol } from "./machparts";
import { PINS } from "./diecalc";
import { PROFILES } from "./diedraw";
import { WHOLE, fitting, frame, holding } from "./dieframe";
import { capScrew, downwards, pin, upwards } from "./diemodel";
import { roundUp } from "./machfields";

const STEEL = "Çelik";
const PI = Math.PI;
const row = (c, v, ...d) => ({ c, v, d });
const f3 = (v) => String(+v.toFixed(3)).replace(".", ",");
const neat = (v) => +v.toFixed(4);
// n places on a circle around the axis of the die, the first one at the angle a in degrees
const ringOf = (n, pcd, a) =>
  Array.from({ length: n }, (_, i) => {
    const t = ((a + (360 * i) / n) * PI) / 180;
    return { x: neat((pcd / 2) * Math.cos(t)), y: neat((pcd / 2) * Math.sin(t)) };
  });
export const diam = (x, d, side, more) => ({
  v: "front",
  k: "v",
  a: [x, -d / 2],
  b: [x, d / 2],
  side,
  pre: "Ø",
  ...more,
});
export const long = (x0, x1, r, side, more) => ({ v: "front", k: "h", a: [x0, r], b: [x1, r], side, ...more });

// A turned part that stands on the axis of the die, its x upwards. groups: holes along the axis [{ L: places, d, at, h, text, fit, name }]
export function turnedPart({
  key,
  name,
  text,
  extra,
  prof,
  groups = [],
  dims,
  datum,
  tols = [],
  rough = [],
  notes = [],
}) {
  const top = Math.max(...prof.map((q) => q.p[0]));
  const here = (p) => [p.y, -p.x];
  const seen = ([y, z]) => [-y, z]; // in the sketch of a hole, in the view from below
  return {
    key,
    name,
    mat: STEEL,
    text,
    build: (m) => {
      const b = m.add("body", "revolve", name, {
        sketch: m.sketch("sk", `${name} kesiti`, { std: "XY", d: 0 }, [
          ...outline(prof.map((q, i) => ({ ...q, id: i }))),
          axis(0, -5, top + 5),
        ]),
        angle: 360,
        op: "new",
      });
      groups.forEach((g, j) =>
        m.add(`g${j}`, "extrude", g.name, {
          sketch: m.sketch(
            `g${j}sk`,
            `${g.name} taslağı`,
            { std: "YZ", d: neat(g.at) },
            g.L.map((p, i) => circle(`c${i}`, here(p), g.d / 2)),
          ),
          op: "cut",
          h: neat(g.h),
          flip: 1,
          target: b,
        }),
      );
      extra?.(m, b);
    },
    spec: {
      views: [SECTION, ...(groups.length ? [{ ...LEFT }] : [])],
      dims: [
        ...dims,
        ...groups
          .filter((g) => !g.quiet)
          .flatMap((g, j) => [
            {
              v: "left",
              k: "dia",
              c: seen(here(g.L[0])),
              r: g.d / 2,
              ang: [140, 40, 220, 320][j % 4],
              pre: g.L.length > 1 ? `${g.L.length}×` : "",
              text: g.text,
              tol: g.fit,
            },
          ]),
        ...[...new Map(groups.map((g) => [g.pcd, g])).values()].map((g, j) => ({
          v: "left",
          k: "dia",
          c: [0, 0],
          r: g.pcd / 2,
          ang: [205, 335][j % 2],
          tol: "[]",
        })),
      ],
      datums: [datum],
      tols,
      rough,
      cuts: [],
      thin: [],
      pitch: [...new Set(groups.map((g) => g.pcd))].map((d) => ({ v: "left", c: [0, 0], r: d / 2 })),
      notes: [...GENERAL, ...notes],
    },
  };
}

export function dieDraw(o) {
  const q = set(`Çekme kalıbı${o.n > 1 ? `, ${o.stage}. çekme` : ""}`);
  const {
    S,
    dp,
    bore,
    Dr,
    df,
    ds,
    CAP,
    hr,
    Hh,
    Hu,
    t1,
    t2,
    rec,
    low,
    zr,
    zp,
    rd,
    r,
    prev,
    cp,
    pinD,
    pinL,
    stroke,
    rod,
    lift,
  } = o;
  const [toolName, hard] = [o.tool[0].split(" ")[0], o.tool[1]];
  const steel = `${toolName}, ${hard}`;
  const { into, drive, tap } = holding(ds);
  const [capD, capH] = CAP;
  const Lp = neat(zp - t1 + rec);
  const Le = o.nose + o.brow;
  const z = { ring: zr, body: zr + hr, top: zr + hr + Hu };
  z.back = z.top;
  z.end = z.top + t2;
  const thread = (L, pcd, at, name = "Bağlama dişi") => ({
    L,
    pcd,
    d: tap,
    at,
    h: into,
    text: `M${ds}, derinlik ${f3(into - 2)}`,
    name,
  });
  const dowel = (L, pcd, at) => ({
    L,
    pcd,
    d: ds,
    fit: "H7",
    at,
    h: drive,
    text: `Ø${ds} H7, derinlik ${drive}`,
    name: "Pim deliği",
  });
  // ---------- lower half: punch on the shoe, blank holder on the cushion pins ----------
  const under = ringOf(3, o.pcdP, 90);
  const cushion = ringOf(4, o.pcdC, 45);
  q.add(
    turnedPart({
      key: "punch",
      name: "Çekme zımbası",
      text: steel,
      prof: PROFILES.punch(o),
      groups: [thread(under, o.pcdP, 0)],
      datum: { v: "front", p: [0, df * 0.4], dir: [-1, 0], letter: "A" },
      dims: [
        diam(Lp, dp, 1, { tol: { t: "dev", up: 0, lo: -0.02 }, text: f3(dp) }),
        ...(o.pinch && !o.fh ? [] : [diam(0, df, -1, { tol: "g6" })]),
        ...(o.pinch
          ? [
              diam(Lp - o.pinch.h, o.pinch.d, 1, { tol: { t: "dev", up: 0, lo: -0.005 }, text: f3(o.pinch.d) }),
              long(Lp - o.pinch.h, Lp, df / 2, 1, { tol: "±0,05" }),
            ]
          : []),
        diam(Lp * 0.5, o.vent, 0),
        long(0, Lp, -df / 2, -1, { tol: "±0,05" }),
        ...(o.fh ? [long(0, o.fh, df / 2, 1)] : []),
      ],
      tols: [{ v: "front", p: [Lp * 0.7, dp / 2], dir: [0, 1], rows: [row("⊥", `Ø${geoTol(Lp, 6)}`, "A")] }],
      rough: [{ v: "front", p: [Lp * 0.85, dp / 2], a: "Ra 0,4" }],
      notes: [
        `Uç yarıçapı R${f3(r)}, parlatılacak`,
        `Sertleştirme: ${hard}, sonra taşlama`,
        `Hava deliği Ø${o.vent} boydan boya`,
        ...(o.pinch ? [`Omzun Ø${f3(o.pinch.d)} köşesi keser: pahsız ve keskin, Ra 0,2`] : []),
      ],
    }),
    upwards([0, 0, t1 - rec]),
  );
  const pins = pinL ? ringOf(3, 2 * o.rl, 90) : [];
  const stand = S + 3; // the pins that the blank lies between stand this high above the holder
  q.add(
    turnedPart({
      key: "holder",
      name: prev ? "Pot çemberi, kovanlı" : "Pot çemberi",
      text: steel,
      prof: PROFILES.holder(o),
      groups: pins.length
        ? [
            {
              L: pins,
              pcd: 2 * o.rl,
              d: pinD,
              fit: "H7",
              at: Hh - (pinL - stand),
              h: pinL - stand,
              text: `Ø${pinD} H7, derinlik ${f3(pinL - stand)}`,
              name: "Dayama pimi deliği",
            },
          ]
        : [],
      datum: { v: "front", p: [0, Dr * 0.35], dir: [-1, 0], letter: "A" },
      dims: [
        diam(0, Dr, -1),
        diam(Hh, o.hole, 1, { tol: "H8" }),
        long(0, Hh, -Dr / 2, -1),
        ...(prev
          ? [diam(Hh * 0.6, o.sleeve, 0, { tol: { t: "dev", up: 0, lo: -0.05 } }), long(0, o.lip, Dr / 2, 1)]
          : []),
      ],
      tols: [{ v: "front", p: [Hh, (prev ? o.sleeve : Dr) * 0.45], dir: [1, 0], rows: [row("∥", geoTol(Dr, 6), "A")] }],
      rough: [{ v: "front", p: [Hh, -(prev ? o.sleeve : Dr) * 0.42], dir: [1, 0], a: "Ra 0,4" }],
      notes: [
        prev
          ? "Önceki çekmeden çıkan kap ağzı aşağıda bu kovana geçirilir"
          : `Açınım Ø${f3(o.D)} üç pimin arasına konur`,
        `Sertleştirme: ${hard}, sonra taşlama`,
        "Sac değen yüz parlatılacak",
      ],
    }),
    upwards([0, 0, low]),
  );
  if (pinL) q.add(pin("locate", pinD, pinL), ...pins.map((p) => upwards([p.x, p.y, low + Hh + stand - pinL])));
  const Lc = roundUp(low + stroke + 10, 5);
  q.add(
    cylPart("cushion", `Yastık pimi Ø${cp}×${Lc}`, cp, Lc, { mat: STEEL, text: "C45, 45 HRC" }),
    ...cushion.map((p) => upwards([p.x, p.y, low - Lc])),
  );
  // ---------- upper half: drawing ring under the body, ejector in it ----------
  const hang = ringOf(4, o.pcdB, 0);
  const tie = ringOf(4, o.pcdB, 45);
  const pinsR = ringOf(2, o.pcdB, 22.5);
  const pinsT = ringOf(2, o.pcdB, 67.5);
  const grip = roundUp(1.5 * ds, 1);
  const flat = { v: "front", p: [hr, Dr * 0.42], dir: [1, 0], letter: "A" };
  q.add(
    turnedPart({
      key: "ring",
      name: "Çekme halkası",
      text: steel,
      prof: PROFILES.ring(o),
      groups: [
        thread(tie, o.pcdB, hr - into),
        dowel(pinsR, o.pcdB, hr - drive),
        ...(pinL
          ? [
              {
                L: pins,
                pcd: 2 * o.rl,
                d: pinD + 1,
                at: 0,
                h: stand + 2,
                text: `Ø${pinD + 1}, alttan derinlik ${f3(stand + 2)}`,
                name: "Dayama pimi boşluğu",
              },
            ]
          : []),
      ],
      datum: flat,
      dims: [
        diam(hr, bore, 1, { tol: { t: "dev", up: 0.02, lo: 0 }, text: f3(bore) }),
        diam(0, Dr, -1),
        long(0, hr, -Dr / 2, -1, { tol: "±0,05" }),
      ],
      tols: [{ v: "front", p: [hr * 0.8, -bore / 2], dir: [0, 1], rows: [row("⊥", `Ø${geoTol(hr, 6)}`, "A")] }],
      rough: [{ v: "front", p: [0, Dr * 0.4], dir: [-1, 0], a: "Ra 0,4" }],
      notes: [
        `Ağız yarıçapı R${f3(rd)}, çekme yönünde parlatılacak (Ra 0,2)`,
        `Çekme boşluğu bir yanda ${f3(o.Sp)} mm`,
        ...(o.pinch
          ? [`Deliği zımbanın omzuna alıştırılır, boşluk bir yanda ${f3(o.pinch.c)} mm; zımbayla birlikte taşlanır`]
          : []),
        "Dişler eksenlere 45°, pim delikleri dikey eksene 22,5°",
        `Sertleştirme: ${hard}, sonra taşlama`,
      ],
    }),
    upwards([0, 0, z.ring]),
  );
  q.add(
    turnedPart({
      key: "ubody",
      name: "Üst gövde",
      text: "C45",
      prof: PROFILES.body(o),
      groups: [
        {
          L: tie,
          pcd: o.pcdB,
          d: ds + 1,
          at: 0,
          h: Hu,
          text: `Ø${ds + 1}, üstten havşa Ø${capD + 2} derinlik ${f3(Hu - grip)}`,
          name: "Halka cıvatası delikleri",
        },
        { L: tie, pcd: o.pcdB, d: capD + 2, at: grip, h: Hu - grip, name: "Halka cıvatası havşaları", quiet: 1 },
        dowel(pinsR, o.pcdB, 0),
        thread(hang, o.pcdB, Hu - into, "Üstlük cıvatası dişi"),
        dowel(pinsT, o.pcdB, Hu - drive),
      ],
      datum: { ...flat, p: [Hu, Dr * 0.42] },
      dims: [diam(Hu, o.cave, 1), diam(0, Dr, -1), long(0, Hu, -Dr / 2, -1, { tol: "±0,05" })],
      tols: [{ v: "front", p: [0, Dr * 0.42], dir: [-1, 0], rows: [row("∥", geoTol(Dr, 6), "A")] }],
      notes: [
        "Üstlük dişleri eksenlerde, halka cıvataları 45°'de; halka pimleri dikey, üstlük pimleri yatay eksene 22,5°",
        "Pim delikleri halka ve üstlük ile birlikte delinip raybalanacak",
      ],
    }),
    upwards([0, 0, z.body]),
  );
  const tieL = fitting(grip, into - 2);
  q.add(capScrew("boltr1", ds, tieL, CAP), ...tie.map((p) => downwards([p.x, p.y, z.body + grip])));
  const dl = PINS.filter((x) => x <= 2 * drive - 2).at(-1);
  q.add(pin("pinr", ds, dl), ...pinsR.map((p) => upwards([p.x, p.y, z.body - dl / 2])));
  const ze = zp + S;
  q.add(
    turnedPart({
      key: "ejector",
      name: "İtici",
      text: "C45, 45 HRC",
      prof: PROFILES.ejector(o),
      datum: { v: "front", p: [0, bore * 0.3], dir: [-1, 0], letter: "A" },
      dims: [
        diam(0, bore - 0.4, -1, { tol: "h8" }),
        diam(o.nose + o.brow / 2, o.collar, 1),
        long(0, Le, -o.collar / 2, -1),
        long(o.nose, Le, o.collar / 2, 1),
      ],
      notes: [
        `Üst yüzde M${rod}, derinlik ${f3(1.5 * rod - 2)}`,
        "Yakası çekme halkasına dayanır; kabı ağızdan dışarı iter",
      ],
    }),
    upwards([0, 0, ze]),
  );
  const from = neat(ze + Le - 1.5 * rod + 0.5);
  const sl1 = o.shank[3];
  const Lr = roundUp(z.end + sl1 + lift + 10 - from, 5);
  q.add(
    cylPart("rod", `İtici çubuk Ø${rod}×${Lr}`, neat(rod * 0.85), Lr, { mat: STEEL, text: `42CrMo4, ucu M${rod}` }),
    upwards([0, 0, from]),
  );

  const { Xs, Ys, dims } = frame(q, {
    ...o,
    z,
    tb: 0,
    X: Dr / 2 + 2,
    Y: Dr / 2 + 2,
    lower: under,
    lowPins: [],
    upper: hang,
    upPins: pinsT,
    bx: [0, 0],
    by: 0,
    xm: 0,
    rec,
    rod,
    guide: stroke + 1.2 * o.post[1],
    base: {
      holes: [...cushion.map((p) => ({ ...p, d: cp + 1 })), { x: 0, y: 0, d: o.vent }],
      wells: [{ x: 0, y: 0, d: df }],
      notes: [`Zımba yuvası Ø${f3(df)} H7, üstten derinlik ${rec}`],
    },
    shankNote: "Bağlama sapı kalıp ekseninde; ortasından itici çubuk geçer",
  });
  q.add(
    turnedPart({
      key: "part",
      name: o.stage < o.n ? `${o.stage}. çekmeden çıkan kap` : "Çekilmiş kap",
      text: `Sac ${f3(S)} mm`,
      prof: PROFILES.cup(o),
      datum: { v: "front", p: [o.hs + S, dp * 0.3], dir: [1, 0], letter: "A" },
      dims: [
        diam(o.dfl ? S + rd + 1 : 0, dp, o.dfl ? 0 : -1),
        long(0, o.hs + S, -dp / 2 - S, -1),
        ...(o.dfl ? [diam(0, o.dfl, -1)] : []),
      ],
      notes: [
        `Açınım Ø${f3(o.D)} × ${f3(S)} mm`,
        `Taban iç yarıçapı R${f3(r)}`,
        ...(o.pinch
          ? ["Ağzı kalıpta kesildi; çapağı alınacak"]
          : o.stage === o.n
            ? ["Kenar çekmeden sonra ölçüsüne kesilecek"]
            : []),
      ],
    }),
    upwards([0, 0, zp - o.hs]),
  );
  if (o.pinch)
    q.add(
      turnedPart({
        key: "scrap",
        name: "Kesilen halka",
        text: `Sac ${f3(S)} mm`,
        prof: PROFILES.scrap(o),
        datum: { v: "front", p: [0, o.pinch.dfl * 0.48], dir: [-1, 0], letter: "A" },
        dims: [diam(0, o.pinch.dfl, -1)],
        notes: ["Hurda; yastık çıkarken pot çemberi zımbadan sıyırır, her vuruştan sonra alınır"],
      }),
      upwards([0, 0, o.zh - o.pinch.tail]),
    );

  const whole = [...WHOLE, "locate", "cushion", "boltr1", "pinr", "rod"];
  q.asm = asmSpec(q, {
    whole,
    views: [{ ...SECTION, whole }, { ...LEFT, hidden: false }, { ...ISO }],
    dims,
    notes: [
      "Kalıp kapalı konumda gösterildi; açıkken pot çemberi zımbanın üst yüzüyle aynı hizadadır",
      prev
        ? `Önceki çekmeden çıkan kap (iç Ø${f3(prev.d)}) ağzı aşağıda kovana geçirilir`
        : `Açınım Ø${f3(o.D)} × ${f3(S)} mm, üç pimin arasına konur`,
      `Pres yastığı ${f3(Math.round(o.Pn / 100) / 10)} kN'a ayarlanır; yastık pimlerinin boyu pres tablasına göre uzatılır`,
      `Presin düşürücüsü çubuğu ${f3(Math.ceil(lift))} mm aşağı itecek biçimde ayarlanır`,
      ...(o.pinch
        ? [
            `Ağız vuruşun son 1 mm'sinde kesilir; presin alt ölü noktası ±0,1 mm ayarlanır, kesilen halka her vuruşta alınır`,
          ]
        : []),
      "Sacın iki yüzü çekme yağıyla yağlanacak",
      "Sütun çapları farklıdır; üstlük ters takılamaz",
    ],
    table: [
      ["Çekme kuvveti", `${f3(Math.round(o.P / 100) / 10)} kN`],
      ...(o.pinch ? [["Kesme kuvveti", `${f3(Math.round(o.Pc / 100) / 10)} kN`]] : []),
      ["Pres", `${o.press} kN`],
      ["Kapalı yükseklik", `${f3(z.end)} mm`],
      ["Tabla", `${f3(2 * Xs)} × ${f3(2 * Ys)} mm`],
    ],
  });
  return q;
}
