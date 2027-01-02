// The parts of the cam station (diecam.js) in the closed die: slides, their guides and springs, the blocks behind the wedges, the wedges
// and the blocks beside the legs. Each part is drawn with its own x away from the island and its z upwards.
import { place } from "./machasm";
import { arc, line } from "./machmodel";
import { box4, cylPart, platePart } from "./machparts";
import { blockPart } from "./diebendmodel";
import { across } from "./dieframe";
import { gripsOf, sinkRound } from "./diemodel";

const STEEL = "Çelik";
const f3 = (v) => String(+v.toFixed(3)).replace(".", ",");
const neat = (v) => +v.toFixed(4);
const XY = (d) => ({ std: "XY", d });
const ring = (P) => P.map((p, i) => line(`r${i}`, p, P[(i + 1) % P.length]));

// Where a thing stands whose middle along the strip is the one of the station, u away from the island
const stand = (q, dx, dy) => (u, z) =>
  place([neat(q.x + dx), neat(q.face + dy + q.s * u), neat(z)], [0, q.s, 0], [-q.s, 0, 0]);
const spotOf = (q, dx, dy, u, y) => ({ x: neat(q.x + dx - q.s * y), y: neat(q.face + dy + q.s * u) });

// The room for the slides and the bent ends below the head of the island, and the rounded edge that the ends are bent around
export const underHead =
  ({ o, dx, dy, X }) =>
  (m, b) =>
    o.slides.forEach((q, i) => {
      const x0 = neat(q.x + dx - q.half - q.rail.w - 1.5);
      const y = neat(q.face + dy - q.s * 0.02);
      const z = neat(o.h - q.deep);
      const inner = neat(q.face + dy - q.s * q.stem);
      const [key, edge, n] = ["cam", "camr", String(i)];
      m.add(key + n, "extrude", "Kızak ve içe dönen uç boşluğu", {
        sketch: m.sketch(
          key + n + "sk",
          "Kızak boşluğu taslağı",
          XY(0),
          ring(box4(x0, inner, X + 1, neat(y + q.s * 1))),
        ),
        op: "cut",
        h: z,
        flip: 1,
        target: b,
      });
      const c = [neat(y - q.s * q.r), neat(z + q.r)];
      const a0 = q.s > 0 ? 1.5 * Math.PI : Math.PI;
      m.add(edge + n, "extrude", "Alt bükme yarıçapı", {
        sketch: m.sketch(edge + n + "sk", "Yarıçap taslağı", { std: "YZ", d: x0 }, [
          line("a", [c[0], z], [y, z]),
          line("b", [y, z], [y, c[1]]),
          arc("c", c, q.r, a0, a0 + Math.PI / 2),
        ]),
        op: "cut",
        h: neat(X - x0),
        flip: 1,
        target: b,
      });
    });

// What stands on the lower shoe. Returns where its screws and pins come from below
export function addCams({ o, q: set, ds, into, tapped, dowel, dx, dy, z }) {
  const fixed = [];
  const S = o.S;
  const many = o.slides.length > 1;
  const nth = (name, i) => (many ? `${name} ${i + 1}` : name);
  o.slides.forEach((q, i) => {
    const at = stand(q, dx, dy);
    const spot = (u, y) => spotOf(q, dx, dy, u, y);
    const n = i + 1;
    const L = neat(q.back + q.dive);
    const H = neat(q.high);
    const wide = neat(q.half + q.rail.w);
    const { D, rod, L0, len } = q.spring;
    const room = q.stem - q.dive; // between the slide and the stem of the die
    const zs = neat(Math.min(H / 2, D / 2 + 5));
    const ys = q.springs > 1 ? [-1, 1].map((k) => neat(k * q.half * 0.5)) : [0];
    const foot = neat(q.dive + S + 3);
    set.add(
      blockPart({
        key: `slide${n}`,
        name: nth("Kam kızağı", i),
        text: `${o.tool[0].split(" ")[0]}, ${o.tool[1]}`,
        hard: o.tool[1],
        y: [-neat(q.half), neat(q.half)],
        prof: [
          [0, 0],
          [L, 0],
          [L, neat(H - q.wedge)],
          [neat(L - q.wedge), H],
          [0, H, q.rm],
        ],
        dims: [
          { v: "front", k: "h", a: [neat(L - q.wedge), H], b: [L, H], side: 1, tol: "±0,02" },
          { v: "front", k: "v", a: [L, 0], b: [L, neat(H - q.wedge)], side: 1 },
          { v: "top", k: "v", a: [L, -wide], b: [L, wide], side: 1, tol: "0/-0,05" },
          { v: "top", k: "h", a: [0, -wide], b: [foot, -wide], side: -1 },
        ],
        rough: [{ v: "front", p: [L * 0.35, H], dir: [0, 1], a: "Ra 0,2" }],
        notes: [
          `Uç yarıçapı R${f3(q.rm)}; sac değen üst yüz ve 45° kama yüzü parlatılacak`,
          `İki yanda ${q.rail.w}×${q.rail.h} mm ayak, yataklarında 0,05 mm boşlukla yürür; yolu ${f3(q.way)} mm`,
          `Uçta ${ys.length}×Ø${f3(D + 1)}, derinlik ${f3(len - room)}: geri itme yayı yuvası`,
        ],
        extra: (m, b) => {
          [-1, 1].forEach((k, j) =>
            m.add(["foota", "footb"][j], "extrude", "Kızak ayağı", {
              sketch: m.sketch(
                ["footask", "footbsk"][j],
                "Ayak taslağı",
                XY(0),
                ring(box4(foot, k < 0 ? -wide : neat(q.half - 1), L, k < 0 ? neat(1 - q.half) : wide)),
              ),
              op: "add",
              h: q.rail.h,
              target: b,
            }),
          );
          across(
            m,
            b,
            "bore",
            "Yay yuvası",
            0,
            ys.map((y) => ({ y, z: zs, d: D + 1 })),
            neat(len - room),
          );
        },
      }),
      at(-q.dive, z.die + q.bottom),
    );
    const spring = set.parts.find((p) => p.key === "camspring");
    set.add(
      spring ||
        cylPart("camspring", `Kızak geri itme yayı Ø${f3(D)}×${L0}`, neat(D - 0.5), len, {
          di: rod,
          mat: STEEL,
          text: "Yay çeliği, hafif yük",
          std: "ISO 10243",
        }),
      ...ys.map((y) => {
        const p = spot(-q.stem, y);
        return place([p.x, p.y, neat(z.die + q.bottom + zs)], [0, q.s, 0], [-q.s, 0, 0]);
      }),
    );
    const end = neat(q.back + q.thick);
    set.add(
      platePart({
        key: `wear${n}`,
        name: nth("Kızak aşınma plakası", i),
        mat: STEEL,
        text: "1.2842, 58 HRC",
        t: q.wear,
        tolT: "±0,01",
        P: box4(neat(0.05 - q.stem), neat(0.1 - wide), neat(end - 0.05), neat(wide - 0.1)),
        notes: ["Kızak yatakları ile karşı dayama arasında durur, ayrıca bağlanmaz", "İki yüzü paralel taşlanacak"],
      }),
      at(0, z.die),
    );
    // guides: their screws and pins come from below
    const Hg = Math.ceil(Math.max(q.wear + q.rail.h + q.rail.over, into + 3));
    const u0 = S + 3;
    const mid = neat(wide + q.body / 2);
    [-1, 1].forEach((k) => {
      const [a, b2] = [neat(q.half + 0.05), neat(wide + q.body)];
      const scr = [neat(u0 + 1.3 * ds), neat(end - 1.3 * ds)].map((x) => ({ x, y: k * mid }));
      const dow = [{ x: neat((u0 + end) / 2), y: k * mid }];
      set.add(
        platePart({
          key: `gib${n}${k < 0 ? "a" : "b"}`,
          name: `Kızak yatağı ${2 * i + (k < 0 ? 1 : 2)}`,
          mat: STEEL,
          text: "1.2842, 58 HRC",
          t: Hg,
          P: box4(u0, k < 0 ? -b2 : a, neat(end - 0.02), k < 0 ? -a : b2),
          holes: dow.map((p) => ({ ...p, d: ds, fit: "H7" })),
          notes: [
            `Alttan 2×M${ds}, derinlik ${f3(into - 2)}`,
            `Ayak kanalı ${f3(q.rail.w + 0.05)} × ${f3(q.wear + q.rail.h + 0.05)} mm; yürüme yüzleri taşlanacak, Ra 0,4`,
          ],
          extra: (m, b) => {
            const [c, d] = [neat(q.half - 1), neat(wide + 0.05)];
            m.add("slot", "extrude", "Ayak kanalı", {
              sketch: m.sketch(
                "slotsk",
                "Ayak kanalı taslağı",
                XY(0),
                ring(box4(u0 - 1, k < 0 ? -d : c, end + 1, k < 0 ? -c : d)),
              ),
              op: "cut",
              h: neat(q.wear + q.rail.h + 0.05),
              flip: 1,
              target: b,
            });
            sinkRound(
              m,
              b,
              "taps",
              "Bağlama dişleri",
              scr.map((p) => ({ ...p, d: neat(0.85 * ds) })),
              0,
              into,
            );
          },
        }),
        at(0, z.die),
      );
      const out = (p) => spot(p.x, p.y);
      fixed.push({ scr: scr.map(out), dow: dow.map(out), yb: spot(u0, 0).y });
    });
    // the block behind the wedge, which is the stop of the slide too
    const half = neat(Math.max(o.heelL / 2, wide + q.body));
    const hs = [-1, 1].map((k) => ({ x: o.th / 2, y: neat(k * (half - 1.5 * ds)) }));
    const hp = [-1, 1].map((k) => ({ x: o.th / 2, y: neat(k * (half - 3.2 * ds)) }));
    set.add(
      blockPart({
        key: `camheel${n}`,
        name: nth("Kama arka dayaması", i),
        text: "C60, 52 HRC",
        hard: "52 HRC",
        y: [-half, half],
        prof: [
          [0, 0],
          [o.th, 0],
          [o.th, q.heelH],
          [0, q.heelH, 1.5],
        ],
        holes: [...tapped(hs, 0), ...dowel(hp, 0)],
        notes: ["Kamaya bakan yüz taşlanacak, Ra 0,4", "Kalıp açılınca kızak bu yüzde durur"],
      }),
      at(neat(end + 0.02), z.die),
    );
    const out = (p) => spot(end + 0.02 + p.x, p.y);
    fixed.push({ scr: hs.map(out), dow: hp.map(out), yb: spot(end + 0.02, 0).y });
  });
  return fixed;
}

// What hangs in the upper half: a wedge for each slide and the block that holds the leg. Returns their places in the holder
export function addCamPunches({ o, q: set, dx, dy, z, steel, hard, clear, ties }) {
  const many = o.slides.length > 1;
  return o.slides.flatMap((q, i) => {
    const at = stand(q, dx, dy);
    const put = ({ key, name, u, t, z0, prof, text, notes, rough, dims }) => {
      const a = spotOf(q, dx, dy, u, -q.s * -q.half);
      const b = spotOf(q, dx, dy, u + t, -q.s * q.half);
      const P = box4(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.max(a.x, b.x), Math.max(a.y, b.y));
      const L = neat(z.back - z0);
      const tie = [8, 6, 5].find((d) => gripsOf(P, d, [], clear).length) || 0;
      const G = tie ? gripsOf(P, tie, [], clear) : [];
      ties.push(...G.map((c) => ({ x: c[0], y: c[1], tie, deep: 2 * tie })));
      const face = q.face + dy + q.s * u;
      set.add(
        blockPart({
          key: `${key}${i + 1}`,
          name: many ? `${name} ${i + 1}` : name,
          text,
          hard,
          y: [-neat(q.half), neat(q.half)],
          prof: prof(L),
          holes: G.map((c) => ({
            x: neat(q.s * (c[1] - face)),
            y: neat(-q.s * (c[0] - q.x - dx)),
            d: tie * 0.85,
            z: neat(L - 2 * tie),
            h: 2 * tie,
            text: `M${tie}, derinlik ${2 * tie - 2}`,
            label: "Bağlama dişi",
          })),
          rough,
          notes,
          dims,
        }),
        at(u, z0),
      );
      return { P };
    };
    const k = q.wedge;
    return [
      put({
        key: "wedge",
        name: "Kama",
        u: neat(q.back - k),
        t: neat(k + q.thick),
        z0: z.die + q.top - k + 0.01,
        prof: (L) => [
          [0, k],
          [k, 0],
          [neat(k + q.thick), 0],
          [neat(k + q.thick), L],
          [0, L],
        ],
        text: steel,
        rough: [{ v: "front", p: [k / 2, k / 2], dir: [-1, -1], a: "Ra 0,2" }],
        dims: [
          { v: "front", k: "h", a: [0, 0], b: [k, 0], side: -1, tol: "±0,02" },
          { v: "front", k: "v", a: [0, 0], b: [0, k], side: -1, tol: "±0,02" },
        ],
        notes: [
          `45° yüzü kızağı ${f3(q.way)} mm içeri iter, sırtı karşı dayamada kayar; iki yüz parlatılacak`,
          "Kızakla birlikte alıştırılacak",
        ],
      }),
      put({
        key: "beside",
        name: "Kol desteği",
        u: neat(q.in),
        t: q.beside,
        z0: z.sheet - q.hold,
        prof: (L) => [
          [0, 0, Math.min(2, q.rm)],
          [q.beside, 0, 1],
          [q.beside, L],
          [0, L],
        ],
        text: steel,
        notes: [`Kızak ucu bükerken kolu dıştan tutar; kalıp başı ile arasında ${f3(q.in)} mm kalır`],
      }),
    ];
  });
}
