// What a progressive drawing die needs for a square cup in place of its round parts: rings, ejectors, punches, the cups on the strip.
// The plates around them are those of diepullmodel.js. Every outline is the inside of the cup, moved out; a part stands on z = 0.
import { place } from "./machasm";
import { block } from "./diecompmodel";
import { sink, sinkRound, sized, upwards } from "./diemodel";
import { entities, moved, points } from "./dieshape";
import { PLUG } from "./diepull";
import { grow, loopOf } from "./diepullbox";

const XY = (d) => ({ std: "XY", d });
const f3 = (v) => String(+v.toFixed(3)).replace(".", ",");
const neat = (v) => +v.toFixed(4);
const HEAD = 5;
const at = (loop, x) => moved(loop, 0, [x, 0]);
const sides = (loop, feat, sk, face) =>
  entities(loop, "o").map((e) => ({ e: [face, `${feat}/s/${sk}${e.id}`], i: 0, n: 1 }));
// A prism over an outline, from z on
const prism = (m, key, name, loop, z, h, target) =>
  m.add(key, "extrude", name, {
    sketch: m.sketch(`${key}sk`, `${name} taslağı`, XY(neat(z)), entities(loop, "o")),
    op: target ? "add" : "new",
    h: neat(h),
    ...(target ? { target } : {}),
  });
const bevel = (m, key, name, refs, r) => r > 0.05 && m.add(key, "fillet", name, { refs, r });
const size = ([x, y, r]) => `${f3(x)}×${f3(y)}, köşe R${f3(r)}`;

// The parts of the die. Returns { seats, plugs, through }: outlines in the die, screw plugs in the shoe, where the part falls through it
export function boxRings({ q, o, sx, steel, hard, springPart }) {
  const { C, O, S, Sp, h, h0, z, rd, rf, wall, rim, land, clear, N, st, sizing, piercing, punches, pushers } = o;
  const { hr, spring } = o.L[0];
  const rel = Math.min(1, 0.4 + 0.2 * S);
  const seats = [];
  const plugs = [];
  const ring = ({ key, name, outer, mouth, lip, straight, wide, i, notes, extra }) => {
    const loop = loopOf(outer);
    seats.push(at(loop, sx(i)));
    q.add(
      block({
        key,
        name,
        text: steel,
        T: h0,
        P: points(loop, 6),
        face: h0,
        dims: [
          ...sized(points(loop, 6))(0, "m6"),
          ...sized(points(loopOf(mouth), 6))(0, { t: "dev", up: 0.02, lo: 0 }),
        ],
        notes: [
          `Ağız ${size(mouth)}${lip ? `, üst kenarı R${f3(lip)}, parlatılacak` : ""}`,
          ...notes,
          `Altta çepeçevre 3 mm geniş, 5 mm yüksek bilezik`,
          `Sertleştirme: ${hard}, sonra taşlama; üst yüz dişi plakayla birlikte taşlanacak`,
        ],
        build: (m, ref) => {
          const b = prism(m, "body", name, loop, 0, h0);
          prism(m, "foot", "Bilezik", loopOf(grow(outer, 3)), 0, 5, b);
          m.add("open", "extrude", "Ağız", {
            sketch: m.sketch("opensk", "Ağız taslağı", XY(neat(h0 - straight)), entities(loopOf(mouth), "o")),
            op: "cut",
            h: neat(straight),
            flip: 1,
            target: b,
          });
          if (wide) sink(m, b, "under", "Alt boşluk", [loopOf(mouth)], 0, neat(h0 - straight), wide);
          bevel(m, "lip", "Ağız yarıçapı", sides(loopOf(mouth), ref("open"), ref("opensk"), `${ref("body")}/end`), lip);
          extra?.(m, b);
        },
      }),
      place([sx(i), 0, z.die]),
    );
  };
  const ejector = ({ key, name, mouth, i, tc, solid }) => {
    const Le = neat(tc + hr);
    const foot = neat(z.sheet - h - Le);
    const head = grow(mouth, -0.2);
    q.add(
      block({
        key,
        name,
        text: "1.2842, 56 HRC",
        T: Le,
        P: points(loopOf(head), 6),
        face: Le,
        dims: sized(points(loopOf(head), 6))(0, { t: "dev", up: 0, lo: -0.02 }),
        notes: [
          "Bileziği halkanın içindeki omza dayanır; kalıp açılınca kabı halkadan çıkarır",
          `Bilezik çepeçevre 2,2 mm geniş, ${f3(tc)} mm yüksek`,
          ...(solid ? ["Kalıp kapalıyken alt tabana oturur; boyu alıştırılacak"] : []),
        ],
        build: (m) => {
          const b = prism(m, "body", name, loopOf(head), 0, Le);
          prism(m, "collar", "Bilezik", loopOf(grow(mouth, 2)), 0, tc, b);
        },
      }),
      place([sx(i), 0, foot]),
    );
    const C0 = pushers.map(([x, y]) => [neat(sx(i) + x), y]);
    q.add(springPart(`${key}s`, "İtici yayı", spring), ...C0.map((c) => upwards([...c, neat(foot - spring.len)])));
    plugs.push(...C0.map(([x, y]) => ({ x, y, z: neat(foot - spring.len - PLUG.h) })));
  };
  const mouth = grow(C, Sp);
  ring({
    ...{ key: "ring1", name: "Çekme halkası", outer: grow(C, wall), mouth, lip: rd, straight: hr, wide: 2.5, i: st },
    notes: ["Köşelerde boşluk denemede 0,1·S kadar büyütülebilir; sac orada kalınlaşır"],
  });
  ejector({ key: "eject1", name: "Çekme iticisi", mouth, i: st, tc: 4 });
  if (sizing) {
    const own = grow(C, S + 0.02);
    ring({
      ...{ key: "ringk", name: "Kalibre halkası", outer: grow(C, wall), mouth: own, lip: rf, straight: hr, wide: 2.5 },
      i: sizing,
      notes: [`Üst kenarı parçanın son ölçüsü: R${f3(rf)}`],
    });
    ejector({ key: "ejectk", name: "Kalibre iticisi", mouth: own, i: sizing, tc: neat(h0 - h - hr), solid: true });
  }
  if (piercing) {
    const floor = neat(h0 - h);
    const [inn, out] = [punches.filter((c) => !c.rim), punches.filter((c) => c.rim)];
    const by = (L, d) => L.map((c) => ({ ...c, d: neat(c.d + d) }));
    ring({
      ...{ key: "ringp", name: "Delme halkası", outer: grow(C, wall), mouth: grow(C, S + 0.15), lip: rf, straight: h },
      i: piercing,
      notes: [
        `Kesme ağızları: ${punches.map((c) => `Ø${f3(c.d + 2 * clear)} (${f3(c.x)} ; ${f3(c.y)})`).join(", ")}; kabın ortasından ölçülür`,
        `Kesme ağzı ${land} mm derin, altı Ø${f3(2 * rel)} mm geniş`,
      ],
      extra: (m, b) => {
        sinkRound(m, b, "hole", "Kesme ağzı", by(inn, 2 * clear), 0, floor);
        sinkRound(m, b, "holeu", "Düşürme boşluğu", by(inn, 2 * (clear + rel)), 0, neat(floor - land));
        sinkRound(m, b, "holef", "Flanş deliği ağzı", by(out, 2 * clear), 0, h0);
        sinkRound(m, b, "holefu", "Flanş deliği boşluğu", by(out, 2 * (clear + rel)), 0, neat(h0 - land));
      },
    });
  }
  ring({
    ...{
      key: "ringe",
      name: "Ayırma halkası",
      outer: grow(O, rim),
      mouth: O,
      lip: 0,
      straight: land,
      wide: 0.75,
      i: N,
    },
    notes: [`Kesme ağzı ${land} mm, parçanın flanş ölçüsünde; kap aşağı düşer`],
  });
  return { seats, plugs, through: [at(loopOf(O), sx(N))] };
}

// Where the flanges stand in the strip
export const boxStrip = ({ F, O, st, N }, sx) => [
  ...Array.from({ length: N - st }, (_, i) => at(loopOf(F), sx(st + i))),
  at(loopOf(O), sx(N)),
];
// The cups: drawn, sized, pierced, and the finished part under the last station
export function boxPart({ q, o, sx }) {
  const { C, F, O, S, h, r, rf, rd, rp, st, N, sizing, piercing, punches, z } = o;
  const cup = (key, name, rimmed, [low, high], bores, L, zs) => {
    const P = points(loopOf(rimmed), 6);
    const p = block({
      key,
      name,
      text: `Sac ${f3(S)} mm`,
      T: S,
      P,
      dims: [...sized(P)(0), ...sized(points(loopOf(C), 6))(0)],
      notes: [
        `İçi ${size(C)}; taban iç yarıçapı R${f3(low)}, flanş dibi R${f3(high)}`,
        `İç derinlik ${f3(h)} mm, sac kalınlığı ${f3(S)} mm`,
      ],
      build: (m, ref) => {
        const b = prism(m, "body", "Flanş", loopOf(rimmed), 0, S);
        m.add("cup", "smform", "Çekilen kap", {
          kind: "own",
          shape: m.sketch("cupsk", "Kap taslağı", XY(S), entities(loopOf(C), "o")),
          face: { f: `${ref("body")}/end`, p: [(C[0] + rimmed[0]) / 4 + S, 0, S] },
          ...{ h, r: high, rt: low, taper: 0, flip: 1 },
        });
        sinkRound(m, b, "bores", "Delikler", bores, neat(-h - 1), neat(h + S + 2));
      },
    });
    p.spec.dims = p.spec.dims.map((d) =>
      d.v === "side" ? { ...d, a: [-h, d.a[1]], b: [S, d.b[1]], tol: undefined } : d,
    );
    p.spec.rough = [];
    p.spec.tols = [];
    if (key === "part") p.std = "Ürün";
    q.add(p, ...L.map((i) => place([sx(i), 0, zs])));
  };
  const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
  cup("cup1", "Çekmeden sonra", F, [rp, rd], [], range(st, (sizing || piercing || N) - 1), z.sheet);
  if (sizing) cup("cupk", "Kalibre edilmiş kap", F, [r, rf], [], range(sizing, (piercing || N) - 1), z.sheet);
  if (piercing) cup("cupp", "Delinmiş kap", F, [r, rf], punches, [piercing], z.sheet);
  cup("part", "Bitmiş parça", O, [r, rf], punches, [N], neat(z.sheet - 1 - S));
}

// The punches; returns { st, loop: in the plates, room: around it in the sprung plate }
export function boxPunches({ q, o, sx, steel, hard, reach }) {
  const { C, F, O, S, h, r, rf, rp, st, N, sizing, clear, z, a1, Op } = o;
  const out = [];
  const punch = ({ key, name, i, body, nose, L, A, tip, root = 0, vent, room, notes, lo }) => {
    // the tip is at z = 0, the shoulder L - A above it
    const step = nose ? neat(L - A) : 0;
    const loop = loopOf(body);
    const P = points(loop, 6);
    q.add(
      block({
        key,
        name,
        text: steel,
        T: L,
        P,
        dims: [...sized(P)(0, { t: "dev", up: 0, lo }), ...(nose ? sized(points(loopOf(nose), 6))(0) : [])],
        notes: [
          `Gövde ${size(body)}${nose ? `, burun ${size(nose)}, ${f3(step)} mm uzun` : ""}; uç yarıçapı R${f3(tip)}, parlatılacak`,
          `Baş çepeçevre 2 mm geniş, ${HEAD} mm yüksek`,
          ...notes,
          `Sertleştirme: ${hard}, sonra taşlama`,
        ],
        build: (m, ref) => {
          const first = nose ? loopOf(nose) : loop;
          const b = prism(m, "body", name, first, 0, nose ? step : L);
          if (nose) prism(m, "shank", "Gövde", loop, step, A, b);
          prism(m, "head", "Zımba başı", loopOf(grow(body, 2)), L - HEAD, HEAD, b);
          bevel(m, "tip", "Uç yarıçapı", sides(first, ref("body"), ref("bodysk"), `${ref("body")}/start`), tip);
          if (root)
            bevel(m, "root", "Omuz dibi", sides(first, ref("body"), ref("bodysk"), `${ref("shank")}/start`), root);
          if (vent) {
            const top = neat(L - a1 - Math.min(8, Op / 2));
            sinkRound(m, b, "vent", "Hava deliği", [{ x: 0, y: 0, d: vent }], 0, top);
            m.add("side", "extrude", "Yan hava deliği", {
              sketch: m.sketch("sidesk", "Yan hava deliği taslağı", { std: "XZ", d: 0 }, [
                { id: "c", type: "circle", layer: "0", color: "BYLAYER", c: [0, top], r: vent / 2 },
              ]),
              ...{ op: "cut", h: neat(body[1] + 2), mid: 1, target: b },
            });
          }
        },
      }),
      place([sx(i), 0, neat(z.back - L)]),
    );
    out.push({ st: i, loop: at(loop, sx(i)), room });
  };
  const over = neat(z.back - z.strip); // from the back of the punches to the top of the strip
  const vent = C[1] < 30 ? 4 : 6;
  punch({
    ...{ key: "draw1", name: "Çekme zımbası", i: st, body: C, L: neat(over + h), tip: rp, vent, room: 0.1, lo: -0.02 },
    notes: [`Hava deliği Ø${vent}, tutucu plakanın altından yana açılır`],
  });
  if (sizing)
    punch({
      ...{
        key: "drawk",
        name: "Kalibre zımbası",
        i: sizing,
        nose: C,
        A: over,
        L: neat(over + h),
        tip: r,
        root: rf + S,
      },
      body: grow(C, neat(Math.min(S + rf + 2 * Math.max(1, S), (F[0] - C[0]) / 2 - 0.25, (F[1] - C[1]) / 2 - 0.25))),
      ...{ room: 0.1, lo: -0.02 },
      notes: [`Omuz dibi R${f3(rf + S)}: kabın yarıçaplarını son ölçüsüne basar`],
    });
  const A = reach(1);
  const nose = neat(Math.min(h - 0.5, Math.max(6, 0.6 * h)));
  punch({
    ...{ key: "blank", name: "Ayırma zımbası", i: N, body: grow(O, -clear), nose: grow(C, -0.1), A, L: neat(A + nose) },
    ...{ tip: neat(Math.min(Math.max(3, r), C[2] - 0.2)), room: 0.05, lo: -0.01 },
    notes: ["Burnu kabı ortalar, omuz köşesi keser", "Omuz dibi sacın yuvarlağına değmeyecek kadar boşaltılacak"],
  });
  return out;
}
