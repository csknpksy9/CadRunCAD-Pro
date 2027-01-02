// The parts of the embossing station (dieform.js): punches, inserts, the hollows in the plates, and the shapes in the strip
import { place } from "./machasm";
import { block } from "./diecompmodel";
import { gripsOf, sized, sink } from "./diemodel";
import { boxOfPts, entities, moved, points } from "./dieshape";
import { AROUND } from "./dieform";

const f3 = (v) => String(+v.toFixed(3)).replace(".", ",");
const neat = (v) => +v.toFixed(4);
const XY = (d) => ({ std: "XY", d });
const LOOSE = 0.02;
const FOOT = { out: 3, h: 6 };

// The end that presses, h high above `z0`, pointing up or down: rounded at its edge as the sheet will be
function nose(m, ref, q, loop, z0, down) {
  const E = entities(loop, "o");
  const body = m.add("nose", "extrude", "Basan uç", {
    sketch: m.sketch("nosesk", "Basan uç taslağı", XY(z0), E),
    op: "new",
    h: q.h,
    off: -LOOSE,
    taper: Math.max(0.1, q.lean), // the leaning sides are named x1, x2, ... one after the other
    ...(down ? { flip: 1 } : {}),
  });
  if (q.r > 0.05)
    m.add("round", "fillet", "Uç yarıçapı", {
      refs: E.map((_, i) => ({ e: [`${ref("nose")}/end`, `${ref("nose")}/x${i + 1}`], i: 0, n: 1 })),
      r: q.r,
    });
  return body;
}

export const atStation = (o, q, i, dx, dy) => moved(q, 0, [i * o.step + dx, dy]);
// Hollows for shapes of one side: the one that is worked in, and room for those that come along later. z: of the face, into: 1 upwards
export const hollows =
  ({ o, dx, dy }, dn, z, into) =>
  (m, b) =>
    o.shapes
      .filter((q) => q.dn === dn)
      .forEach((q, i) => {
        const deep = neat(q.h + 1);
        const from = into > 0 ? z : neat(z - deep);
        const later = Array.from({ length: o.Nc - o.kf }, (_, k) => atStation(o, q.mouth, o.kf + 1 + k, dx, dy));
        const [key, more] = [`hollow${i}`, `passage${i}`];
        sink(m, b, key, "Kabartma yuvası", [atStation(o, q.mouth, o.kf, dx, dy)], from, deep, 0.05);
        sink(m, b, more, "Kabartma geçişi", later, from, deep, AROUND);
      });
// Holes for the inserts in the die, and for the punches in the stripper and their holder
export const throughDie =
  ({ o, dx, dy }) =>
  (m, b) =>
    o.shapes
      .filter((q) => !q.dn)
      .forEach((q, i) => {
        const at = atStation(o, q.base, o.kf, dx, dy);
        const [key, foot] = [`insert${i}`, `insertfoot${i}`];
        sink(m, b, key, "Kabartma lokması yuvası", [at], 0, o.h, 0);
        sink(m, b, foot, "Lokma ayağı yuvası", [at], 0, FOOT.h + 0.05, FOOT.out + 0.1);
      });
export const throughPlate =
  ({ o, dx, dy }, t, off) =>
  (m, b) =>
    o.shapes
      .filter((q) => q.dn)
      .forEach((q, i) => {
        const key = `press${i}`;
        sink(m, b, key, "Kabartma zımbası geçişi", [atStation(o, q.base, o.kf, dx, dy)], 0, t, off);
      });

// The shapes in the strip and in the part: from station `from` to `to`, or in the part alone
export const pressedIn = ({ o, S }, m, ref, spots, p) =>
  spots.forEach((at, k) =>
    o.shapes.forEach((q, i) => {
      const n = `${k}_${i}`;
      const [key, sk] = ["emb" + n, "embsk" + n];
      m.add(key, "smform", "Kabartma", {
        kind: "own",
        shape: m.sketch(sk, "Kabartma taslağı", XY(S), entities(at(q.base), "q")),
        face: { f: `${ref("body")}/end`, p },
        h: q.h,
        r: q.r,
        taper: q.lean,
        ...(q.dn ? { flip: 1 } : {}),
      });
    }),
  );

// The punches and the inserts themselves. Returns nothing; the screws of the punches go to `ties`
export function addShapes({ o, q: set, S, dx, dy, z, steel, hard, clear, ties }) {
  const downs = o.shapes.filter((q) => q.dn).length;
  let [n, k] = [0, 0];
  o.shapes.forEach((q) => {
    const loop = atStation(o, q.base, o.kf, dx, dy);
    const P = points(loop, 4);
    const b = boxOfPts(P);
    const notes = [
      `Ucu ${f3(q.h)} mm, yan eğimi ${f3(q.lean)}°, kenarı R${f3(q.r)}; sac değen yüzler parlatılacak`,
      "Profil 2B çizimden aktarılıp işlenecek",
      `Sertleştirme: ${hard}, sonra taşlama`,
    ];
    const common = { text: steel, P, cut: (b[0] + b[2]) / 2, dims: sized(P)(0, { t: "dev", up: 0, lo: -0.02 }) };
    if (q.dn) {
      n += 1;
      const L = neat(z.back - (z.strip - q.h));
      const tie = [8, 6, 5].find((d) => gripsOf(P, d, [], clear).length) || 0;
      const G = tie ? gripsOf(P, tie, [], clear) : [];
      ties.push(...G.map((c) => ({ x: c[0], y: c[1], tie, deep: 2 * tie })));
      const name = "Kabartma zımbası";
      set.add(
        block({
          ...common,
          key: `emboss${n}`,
          name: downs > 1 ? `${name} ${n}` : name,
          T: L,
          build: (m, ref) => {
            const w = nose(m, ref, q, loop, q.h, true);
            m.add("shank", "extrude", "Zımba gövdesi", {
              sketch: m.sketch("shanksk", "Zımba gövdesi taslağı", XY(q.h), entities(loop, "s")),
              op: "add",
              h: neat(L - q.h),
              off: -LOOSE,
              target: w,
            });
            G.forEach((c, j) => {
              const hole = `tap${j}`;
              sink(m, w, hole, "Bağlama dişi", [[{ t: "circle", c, r: (tie * 0.85) / 2 }]], L - 2 * tie, 2 * tie, 0);
            });
          },
          notes: [
            ...notes,
            tie
              ? `Üstten M${tie}, derinlik ${2 * tie}`
              : "Üst uç yumuşatılıp tutucu plakaya perçinlenir, birlikte taşlanır",
          ],
        }),
        place([0, 0, neat(z.strip - q.h)]),
      );
    } else {
      k += 1;
      const name = "Kabartma lokması";
      set.add(
        block({
          ...common,
          key: `embossup${k}`,
          name: o.shapes.length - downs > 1 ? `${name} ${k}` : name,
          T: neat(o.h + q.h),
          build: (m, ref) => {
            const w = nose(m, ref, q, loop, o.h, false);
            m.add("shank", "extrude", "Lokma gövdesi", {
              sketch: m.sketch("shanksk", "Lokma gövdesi taslağı", XY(0), entities(loop, "s")),
              op: "add",
              h: o.h,
              off: -LOOSE,
              target: w,
            });
            m.add("foot", "extrude", "Lokma ayağı", {
              sketch: m.sketch("footsk", "Lokma ayağı taslağı", XY(0), entities(loop, "f")),
              op: "add",
              h: FOOT.h,
              off: FOOT.out,
              target: w,
            });
          },
          notes: [
            ...notes,
            `Alttaki ayak çepeçevre ${FOOT.out} mm geniş, ${FOOT.h} mm yüksek; lokma dişi plakaya alttan takılır`,
          ],
        }),
        place([0, 0, z.die]),
      );
    }
  });
}
