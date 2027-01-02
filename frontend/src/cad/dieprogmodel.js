// The parts of a progressive die that bends, and where they stand, from the answer of dieprog.js. Shown closed: the stripper presses
// the strip on the die, the legs at the bending station are down beside the island. The middle of the plates is at 0; Z is up.
import { asmSpec, place, set } from "./machasm";
import { arc, circle, line } from "./machmodel";
import { GENERAL, ISO, LEFT, SECTION, TOP, box4, cylPart, platePart } from "./machparts";
import { EDGE, PINS } from "./diecalc";
import { WHOLE, fitting, frame, holding } from "./dieframe";
import { blockPart } from "./diebendmodel";
import { PITCH, block, located } from "./diecompmodel";
import { addShapes, atStation, hollows, pressedIn, throughDie, throughPlate } from "./dieformmodel";
import { addCamPunches, addCams, underHead } from "./diecammodel";
import {
  SHARP,
  capScrew,
  headed,
  downwards,
  gripsOf,
  pin,
  placed,
  sink,
  sinkRound,
  sized,
  turned,
  upwards,
} from "./diemodel";
import { roundUp } from "./machfields";
import { boxOfPts, cornered, entities, moved, points } from "./dieshape";

const STEEL = "Çelik";
const HEAD = 5;
const XY = (d) => ({ std: "XY", d });
const YZ = { std: "YZ", d: 0 };
const f3 = (v) => String(+v.toFixed(3)).replace(".", ",");
const neat = (v) => +v.toFixed(4);
const xy = (L) => L.map((p) => [p.x, p.y]);
const spot = (p) => ({ x: neat(p[0]), y: neat(p[1]) });
export const wider = (L, by) => L.map((loop) => cornered(loop, by + 0.05)); // roundings smaller than that would vanish
const SMALL = { 5: [8.5, 5], 6: [10, 6], 8: [13, 8] };

// The blocks behind the bending punches, which take their side thrust
function addHeels({ o, q, ds, tapped, dowel, dx, dy, z }) {
  const own = o.wall.filter((w) => w.dn);
  const heels = own.map((w) => {
    const x0 = Math.max((w.st - 0.5) * o.step + dx + 1, w.x0 + dx - 1);
    const x1 = x0 + o.heelL + 1;
    const yb = neat(w.in + w.s * w.t + dy + w.s * 0.02);
    const xm = (x0 + x1) / 2;
    const y = yb + (w.s * o.th) / 2;
    const half = (x1 - x0) / 2;
    return {
      s: w.s,
      xm: neat(xm),
      yb,
      half: neat(half),
      scr: [-1, 1].map((i) => ({ x: neat(xm + i * (half - EDGE)), y: neat(y) })),
      dow: [-1, 1].map((i) => ({ x: neat(xm + i * (half - EDGE - 1.6 * ds)), y: neat(y) })),
    };
  });
  heels.forEach((g, i) =>
    q.add(
      blockPart({
        key: i ? `heel${i + 1}` : "heel",
        name: heels.length > 1 ? `Karşı dayama ${i + 1}` : "Karşı dayama",
        text: "C60, 52 HRC",
        hard: "52 HRC",
        y: [-g.half, g.half],
        prof: [
          [0, 0],
          [o.th, 0],
          [o.th, o.heelH],
          [0, o.heelH, 1.5],
        ],
        holes: [
          ...tapped(
            g.scr.map((p) => ({ x: o.th / 2, y: neat(-g.s * (p.x - g.xm)) })),
            0,
          ),
          ...dowel(
            g.dow.map((p) => ({ x: o.th / 2, y: neat(-g.s * (p.x - g.xm)) })),
            0,
          ),
        ],
        notes: ["Zımbaya bakan yüz taşlanacak, Ra 0,4"],
      }),
      g.s > 0 ? place([g.xm, g.yb, z.die], [0, 1, 0], [-1, 0, 0]) : place([g.xm, g.yb, z.die], [0, -1, 0], [1, 0, 0]),
    ),
  );
  return { heels };
}
// The blocks that stand proud of the die: the strip comes down past them and its legs stay up. Screws and pins from below
function addBlocks({ o, q, ds, tapped, dowel, dx, dy, z }) {
  const blocks = o.wall
    .filter((w) => !w.dn)
    .map((w) => {
      const half = neat((w.x1 - w.x0) / 2);
      const xm = neat((w.x0 + w.x1) / 2 + dx);
      const y = neat(w.in + dy);
      // along the strip where they find room there, else one behind the other
      const wide = 2 * half >= 9.5 * ds;
      const t = Math.max(w.t, wide ? 0 : 7.2 * ds);
      const line = [1.2 * ds, 2.9 * ds].map((c) => (wide ? half : t / 2) - c);
      const spots = (c) => [-1, 1].map((i) => (wide ? { x: t / 2, y: neat(i * c) } : { x: neat(t / 2 + i * c), y: 0 }));
      return { ...w, t, half, xm, y, scr: spots(line[0]), dow: spots(line[1]) };
    });
  const H = neat(o.h + o.Db);
  blocks.forEach((w, i) => {
    const out = (p) => ({ x: neat(w.xm - w.s * p.y), y: neat(w.y + w.s * p.x) });
    q.add(
      blockPart({
        key: `rise${i + 1}`,
        name: blocks.length > 1 ? `Yukarı bükme bloğu ${i + 1}` : "Yukarı bükme bloğu",
        text: `${o.tool[0].split(" ")[0]}, ${o.tool[1]}`,
        hard: o.tool[1],
        y: [-w.half, w.half],
        prof: [
          [0, 0],
          [w.t, 0],
          ...(w.nose
            ? [
                [w.t, neat(H - w.nose.h), 1],
                [w.nose.t, neat(H - w.nose.h)],
                [w.nose.t, H, 1],
              ]
            : [[w.t, H, 1]]),
          [0, H, o.rm],
        ],
        holes: [...tapped(w.scr, 0), ...dowel(w.dow, 0)],
        rough: [{ v: "front", p: [0, H - o.rm - 4], dir: [-1, 0], a: "Ra 0,2" }],
        notes: [
          `Dişi plakanın üstünden ${f3(o.Db)} mm yüksektir; sıyırıcı bandı bastırınca kol bu bloğa dayanıp yukarı bükülür`,
          `Uç yarıçapı R${f3(o.rm)}, sac değen yüzler parlatılacak`,
        ],
      }),
      w.s > 0 ? place([w.xm, w.y, z.die], [0, 1, 0], [-1, 0, 0]) : place([w.xm, w.y, z.die], [0, -1, 0], [1, 0, 0]),
    );
    w.scr = w.scr.map(out);
    w.dow = w.dow.map(out);
    w.yb = neat(w.y + w.s * (w.t - o.th));
  });
  return blocks;
}
// The pins that lift the strip over those blocks, with their springs and plugs in the lower shoe
function addLifters({ o, q, dx, dy, z }) {
  if (!o.rise) return [];
  const { d, D, head, plug, len, spring, rod, L0 } = o.spring;
  const spots = o.lifters.map((p) => spot([p[0] + dx, p[1] + dy]));
  const top = z.sheet;
  const foot = neat(z.die - o.rise - head);
  const L = neat(top - foot - head);
  const put = (z0) => spots.map((p) => upwards([p.x, p.y, neat(z0)]));
  q.add(
    headed("lifter", `Kaldırma pimi Ø${d}×${f3(L)}`, d, [D, head], L, { text: "1.2842, 58 HRC" }),
    ...put(foot + head),
  );
  q.add(
    cylPart("liftspring", `Kaldırma yayı Ø${f3(spring)}×${L0}`, neat(spring - 0.5), len, {
      di: rod,
      mat: STEEL,
      text: "Yay çeliği, hafif yük",
      std: "ISO 10243",
    }),
    ...put(foot - len),
  );
  const low = neat(foot - len);
  q.add(
    cylPart("liftplug", `Ayar tapası M16×${f3(Math.min(plug, low))}`, 14, neat(Math.min(plug, low)), {
      mat: STEEL,
      text: "Çelik 45H",
      std: "ISO 4026",
    }),
    ...put(low - Math.min(plug, low)),
  );
  return spots;
}

// The strip, flat up to the bend and bent from there on, and the finished part
function addStrip({ o, q, S, step, es, gn, Nb, Nc, dx, dy, X, at, z, last }) {
  const flat0 = -X - 15;
  const half = neat((Nb - 0.5) * step + dx);
  const end = neat((Nc + 0.5) * step + dx);
  const late = o.late; // the lower notch comes a station later
  const sheet = (key, name, x0, x1, A, G, more) => ({
    key,
    name,
    mat: STEEL,
    text: `Sac ${f3(S)} mm`,
    ...more,
    build: (m, ref) => {
      const b = m.add("body", "extrude", name, {
        sketch: m.sketch(
          "sk",
          `${name} taslağı`,
          XY(0),
          box4(x0, -o.edge[1] + dy, x1, o.edge[0] + (more?.trim || 0) + dy).map((p, i, L) =>
            line(`r${i}`, p, L[(i + 1) % 4]),
          ),
        ),
        op: "new",
        h: S,
      });
      sink(m, b, "gone", "Kesilenler", G, 0, S, 0);
      sink(m, b, "holes", "Delinenler", A, 0, S, es / 2);
      more?.after?.(m, ref);
    },
  });
  // the bends from level k on, the outermost ones first
  const bend = (m, ref, x, y, w, made) => {
    const G = new Map();
    [...o.F]
      .sort((a, b) => b.k - a.k)
      .filter(made)
      .forEach((f) => {
        const g = `${f.k}|${f.dn}|${f.r}`;
        G.set(g, [...(G.get(g) || []), f]);
      });
    [...G.values()].forEach((L, n) =>
      m.add(n ? `bend${n}` : "bend", "smbend", "Bükümler", {
        sketch: m.sketch(
          n ? `bsk${n}` : "bsk",
          "Büküm çizgileri",
          XY(S),
          L.map((f, i) => line(`b${i}`, [neat(x - w), neat(f.y + dy)], [neat(x + w), neat(f.y + dy)])),
        ),
        face: { f: `${ref("body")}/end`, p: [neat(x), neat(y), S] }, // once a leg is bent, its own faces have the same name
        fix: [neat(x), neat(y), S],
        angle: 90,
        ...(L[0].dn ? { flip: 1 } : {}),
        r: L[0].r,
        k: 0.44,
        pos: "mid",
      }),
    );
  };
  const pierced = (from, to) =>
    o.punches.flatMap((p) =>
      Array.from({ length: to - from + 1 }, (_, i) => from + i)
        .filter((i) => i >= p.st)
        .map((i) => at(p.loop, i)),
    );
  const notched = (from, to) =>
    o.notch.flatMap((L, i) =>
      Array.from({ length: Math.max(0, to - from + 1) }, (_, j) => from + j)
        .filter((g) => g >= gn + i * late)
        .map((g) => at(L, g)),
    );
  // what is pressed in, from station `from` to `to`
  const pressed = (m, ref, from, to, p) => {
    const i0 = Math.max(from, o.kf);
    const spots = Array.from({ length: Math.max(0, to - i0 + 1) }, (_, i) => (L) => atStation(o, L, i0 + i, dx, dy));
    if (o.shapes.length) pressedIn({ o, S }, m, ref, spots, p);
  };
  const web = neat((o.y0 + o.y1) / 2 + dy);
  const b0 = boxOfPts(points(at(o.loops[0], gn + 1 + late), 4));
  const bent = [...new Set([...o.wall, ...o.slides].map((w) => w.st))].sort((a, b) => a - b); // the stations that bend
  // what is bent from the i-th of them on: the ends first, but those that a slide turns in come last
  const madeBy = (i) => (o.slides.length ? (f) => i > 0 || !f.k : (f) => f.k >= o.levels - 1 - i);
  const stages = bent.map((i) => i + 1).join(", ");
  const pierced1 = o.kf ?? gn; // the stations before this one only pierce
  const first = [
    o.kf === null && !gn ? "delme ve " : "",
    pierced1 ? `delme 1-${pierced1}, ` : "",
    o.kf === null ? "" : `kabartma ${o.kf + 1}, `,
  ].join("");
  const planned = {
    views: [{ ...TOP, id: "front", at: undefined, hidden: false }],
    dims: [
      { v: "front", k: "v", a: [flat0, -o.edge[1] + dy], b: [flat0, o.edge[0] + o.trim + dy], side: -1, tol: "0/-0,1" },
      { v: "front", k: "h", a: [b0[0], b0[1]], b: [b0[2], b0[1]], side: -1 },
      { v: "front", k: "v", a: [half, o.y0 + dy], b: [half, o.y1 + dy], side: 1 },
    ],
    datums: [],
    tols: [],
    rough: [],
    cuts: [],
    thin: [],
    notes: [
      `Besleme yönü: soldan sağa, adım ${f3(step)} mm`,
      `Parçalar arası ${f3(step - o.w)} mm, malzemeden yararlanma %${f3(Math.round(o.use * 1000) / 10)}`,
      late
        ? `İstasyonlar: ${first}arka çentik ${gn + 1}, ön çentik ve dayama ${gn + 2}, boş ${gn + 3}, bükme ${stages}, ayırma ${Nc + 1}`
        : `İstasyonlar: ${first}çentik ${gn + 1}, dayama ${gn + 2}, boş ${gn + 3}, bükme ${stages}, ayırma ${Nc + 1}`,
      "Hadde yönü bant boyuncadır",
    ],
  };
  q.add(
    sheet("strip", "Bant, düz bölüm", flat0, half, pierced(0, Nb - 1), notched(gn, Nb - 1), {
      spec: planned,
      trim: o.trim,
      after: (m, ref) => pressed(m, ref, 0, Nb - 1, [flat0 + 1, web, S]),
    }),
    place([0, 0, z.sheet]),
  );
  bent.forEach((st, i) => {
    const to = bent[i + 1];
    const upTo = to ? to - 1 : Nc;
    const mid = (st + upTo) / 2;
    q.add(
      sheet(
        i ? `stripb${i + 1}` : "stripb",
        bent.length > 1 ? `Bant, ${i + 1}. bükümden sonra` : "Bant, bükülmüş bölüm",
        neat((st - 0.5) * step + dx),
        to ? neat((to - 0.5) * step + dx) : end,
        pierced(st, upTo),
        [...notched(st - 1, to || Nc), ...(to ? [] : [last])],
        {
          after: (m, ref) => {
            pressed(m, ref, st, upTo, [neat(mid * step + dx), web, S]);
            bend(m, ref, mid * step + dx, web, ((upTo - st + 1) / 2 + 0.4) * step, madeBy(i));
          },
        },
      ),
      place([0, 0, z.sheet]),
    );
  });
  const Np = Nc + 1.3;
  const own = moved(o.loops[0], 0, [0, dy]);
  const right = boxOfPts(points(own, 4))[2];
  q.add(
    {
      key: "part",
      name: "Bitmiş parça",
      mat: STEEL,
      text: `Sac ${f3(S)} mm`,
      std: "Ürün",
      build: (m, ref) => {
        m.add("body", "extrude", "Açınım", {
          sketch: m.sketch(
            "sk",
            "Açınım taslağı",
            XY(0),
            o.loops.flatMap((L, i) => entities(moved(L, 0, [0, dy]), `l${i}_`)),
          ),
          op: "new",
          h: S,
        });
        if (o.shapes.length) pressedIn({ o, S }, m, ref, [(L) => moved(L, 0, [0, dy])], [right - 1, web, S]);
        bend(m, ref, right - 1, web, 2 * right, () => true);
      },
    },
    place([Np * step + dx, 0, z.sheet]),
  );
}

// The screw that carries a sprung plate: [shoulder, thread, head, height of the head], sL: how long its shoulder is
export const shoulderScrew = ([sd, st, sh, sk], sL) => ({
  key: "shoulder",
  name: `Dayamalı cıvata Ø${sd}×${f3(sL)}, M${st}`,
  mat: STEEL,
  text: "Çelik 12.9",
  std: "ISO 7379",
  build: (m) => {
    const b = m.add("body", "extrude", "Dayama boyu", {
      sketch: m.sketch("sk", "Gövde taslağı", YZ, [circle("c", [0, 0], sd / 2)]),
      op: "new",
      h: sL,
    });
    m.add("head", "extrude", "Cıvata başı", {
      sketch: m.sketch("hsk", "Baş taslağı", YZ, [circle("c", [0, 0], sh / 2)]),
      op: "add",
      h: sk,
      flip: 1,
      target: b,
    });
    m.add("thread", "extrude", "Diş", {
      sketch: m.sketch("tsk", "Diş taslağı", { std: "YZ", d: sL }, [circle("c", [0, 0], st / 2)]),
      op: "add",
      h: PITCH[st],
      target: b,
    });
  },
});
// The stripper, which is also the pad of the bend, with its springs and shoulder screws
function addStripper({
  q,
  ts,
  T,
  es,
  pad,
  lift,
  slack,
  cutTol,
  z,
  last,
  round,
  shaped,
  pilots,
  stop,
  block,
  cuts,
  all,
  spots,
  steps,
  shape,
  neck,
  guides,
  curves,
  press,
}) {
  const [sd, st, sh, sk] = pad.screw;
  const Dw = +(pad.D * Math.sqrt(1 + ((1 - pad.rod ** 2 / pad.D ** 2) * (pad.L0 - pad.len)) / pad.len)).toFixed(2);
  const pocket = roundUp(Dw + 1, 0.5);
  const passes = [
    ...round.map((p) => ({ x: p.c[0], y: p.c[1], d: +(p.d + 2 * slack).toFixed(3) })),
    ...pilots.map((p) => ({ x: p.c[0], y: p.c[1], d: +(p.d + 2 * slack).toFixed(3) })),
  ];
  q.add(
    platePart({
      key: "stripper",
      name: "Sıyırıcı ve baskı plakası, yaylı",
      text: "1.2842, 54 HRC",
      mat: STEEL,
      t: ts,
      tolT: "±0,02",
      P: shape(steps),
      loc: "±0,02",
      pos: "0,03",
      cutX: points(last)[0][0],
      dims: [...neck(steps, "±0,1"), ...all(slack, es / 2 + slack, cutTol, "±0,02")],
      holes: [
        ...spots.map((p) => ({ ...p, d: neat(st * 0.85), text: `M${st}` })),
        ...passes,
        ...(stop ? [{ x: stop.x, y: stop.y, d: neat(2 * stop.r + 1) }] : []),
        ...guides.map((p) => ({ ...p, d: 7 })),
      ],
      notes: [
        `Zımbaların çevresinde ${f3(slack)} mm boşluk`,
        "Bükme sırasında bandı ada üstünde tutar; alt yüz taşlanacak",
      ],
      extra: (m, b) => {
        curves(m, b);
        press(m, b);
        sink(m, b, "win", "Zımba geçişleri", cuts, 0, ts, slack);
        if (block) sink(m, b, "stopwin", "Yan çakı dayaması geçişi", [block.loop], 0, ts, 1);
        sink(
          m,
          b,
          "wins",
          "Özel zımba geçişi",
          shaped.map((p) => p.at),
          0,
          ts,
          es / 2 + slack,
        );
      },
    }),
    place([0, 0, z.strip]),
  );
  q.add(
    cylPart("rubber", `Lastik yay Ø${pad.D}/${f3(pad.rod)}×${pad.L0}`, Dw, pad.len, {
      di: pad.rod,
      mat: "Kauçuk",
      text: "Poliüretan, 90 Shore A",
      std: "ISO 10069-1",
    }),
    ...xy(spots).map(([x, y]) => upwards([x, y, z.strip + ts])),
  );
  const sL = neat(z.top + lift + T - z.strip - ts);
  q.add(shoulderScrew(pad.screw, sL), ...xy(spots).map(([x, y]) => downwards([x, y, z.strip + ts + sL])));
  return { sd, sh, pocket };
}

// The punches that pierce, notch and cut off, the pilots, and the bending punches
function addPunches({
  o,
  q,
  S,
  ts,
  a1,
  l,
  Db,
  es,
  gapW,
  rm,
  dx,
  dy,
  hard,
  steel,
  z,
  notches,
  last,
  round,
  shaped,
  pilots,
  cop,
  halt,
}) {
  const headOf = (p) => +(p.sh + 3).toFixed(3);
  const kinds = new Map();
  round.forEach((p) => {
    const k = p.d.toFixed(3);
    kinds.set(k, [...(kinds.get(k) || []), p]);
  });
  let n = 0;
  const clear = { c: cop, r: o.shank[0] / 2 + 9 };
  const ties = [];
  for (const L of kinds.values()) {
    const p = L[0];
    const thin = p.sh > p.d;
    const tip = Math.min(l - a1, ts + S + 4);
    n += 1;
    q.add(
      SHARP(
        turned({
          key: `pierce${n}`,
          name: `Delme zımbası Ø${f3(p.d)}`,
          text: steel,
          notes: [`Sertleştirme: ${hard}, baş 45 HRC`, "Kesme kenarı keskin, uç yüzü taşlanmış"],
          tip: thin ? 2 : 1,
          S: [
            { L: HEAD, d: headOf(p) },
            ...(thin
              ? [
                  { L: l - HEAD - tip, d: p.sh, fit: "m6" },
                  { L: tip, d: p.d, dia: `Ø${f3(p.d)}`, fit: "h6" },
                ]
              : [{ L: l - HEAD, d: p.d, dia: `Ø${f3(p.d)}`, fit: "h6" }]),
          ],
        }),
      ),
      ...L.map((w) => downwards([w.c[0], w.c[1], z.back])),
    );
  }
  const profiled = (key, name, loop, off, notes, heel) => {
    // held by screws from above where they fit in, else riveted
    const P = points(loop, 4);
    const tie = [8, 6, 5].find((d) => gripsOf(P, d, [], clear).length) || 0;
    const G = tie ? gripsOf(P, tie, [], clear) : [];
    const b = boxOfPts(P);
    const corner2 = [b[0] - off, b[1] - off];
    if (tie) ties.push(...G.map((c) => ({ x: c[0], y: c[1], tie, deep: 2 * tie })));
    q.add(
      block({
        key,
        name,
        text: steel,
        T: l,
        P,
        cut: (b[0] + b[2]) / 2,
        build: (m) => {
          const w = m.add("body", "extrude", name, {
            sketch: m.sketch("sk", `${name} taslağı`, XY(0), entities(loop, "o")),
            op: "new",
            h: l,
            ...(off ? { off } : {}),
          });
          if (heel)
            m.add("heel", "extrude", "Ökçe", {
              sketch: m.sketch(
                "heelsk",
                "Ökçe taslağı",
                XY(0),
                heel.map((p, i, L) => line(`h${i}`, p, L[(i + 1) % 4])),
              ),
              op: "add",
              h: S + 3,
              flip: 1,
              target: w,
            });
          sinkRound(
            m,
            w,
            "taps",
            "Bağlama dişleri",
            G.map((c) => ({ x: c[0], y: c[1], d: tie * 0.85 })),
            l - 2 * tie,
            2 * tie,
          );
        },
        dims: [
          ...sized(P)(off, { t: "dev", up: 0, lo: -0.01 }),
          ...located(
            G.slice(0, 1).map((c) => ({ c })),
            corner2,
            () => tie * 0.85,
            "",
            { text: `M${tie}`, pre: G.length > 1 ? "2×" : "" },
          ).map((d) => (d.k === "dia" ? d : { ...d, tol: "±0,1" })),
        ],
        notes: [
          ...notes,
          "Profil 2B çizimden aktarılıp tel erozyonla kesilecek",
          `Sertleştirme: ${hard}, sonra taşlama`,
          tie
            ? `Üstten M${tie}, derinlik ${2 * tie}`
            : "Üst uç yumuşatılıp tutucu plakaya perçinlenir, birlikte taşlanır",
        ],
      }),
      place([0, 0, z.back - l]),
    );
  };
  if (halt) {
    const b = boxOfPts(points(notches[0], 4));
    const y = o.edge[0] + o.trim + dy;
    profiled(
      "notch1",
      "Yan çakı, çentik zımbasıyla bir",
      notches[0],
      0,
      [
        "Parçanın kenarını verir ve bandı bir adım boyunca keser; kalan omuz sert dayamaya gelir",
        `Boyu ${f3(o.step + o.ex)} mm; dayamaya sürtünen yüzü Ra 0,2`,
        `Bandın dışında kalan ökçe ${f3(S + 3)} mm uzundur; kesmeden önce dişiye girer ve yan itmeyi alır`,
      ],
      box4(b[0], neat(y + 0.5), b[2], b[3]),
    );
  } else profiled("notch1", "Çentik zımbası, arka", notches[0], 0, ["Parçanın kenarını bu zımba verir"]);
  profiled("notch2", "Çentik zımbası, ön", notches[1], 0, ["Parçanın kenarını bu zımba verir"]);
  profiled("cutoff", "Ayırma zımbası", last, 0, ["Parçayı banttan son istasyonda ayırır"]);
  shaped.forEach((p, i) =>
    profiled(`form${i + 1}`, `Delme zımbası, özel ${i + 1}`, p.at, es / 2, [
      `Profil parçadaki delikten çepeçevre ${f3(es / 2)} mm büyük`,
    ]),
  );
  const sizes = new Map();
  pilots.forEach((p) => sizes.set(p.d, [...(sizes.get(p.d) || []), p]));
  n = 0;
  for (const [d, L] of sizes) {
    const reach = neat(z.back - 4 - (z.sheet - Db - 4));
    const tip = neat(d * 0.5);
    n += 1;
    q.add(
      turned({
        key: `pilot${n}`,
        name: `Arama pimi Ø${f3(d)}`,
        text: "1.2842, 58 HRC",
        tip: 1,
        notes: ["Uç yuvarlatılıp parlatılacak", "Sıyırıcı banda basmadan deliğe girer"],
        S: [
          { L: 4, d: +(d + 2.6).toFixed(2) },
          { L: reach, d, dia: `Ø${f3(d)}`, fit: "m6" },
          {
            L: tip,
            d: d * 0.98,
            noDia: 1,
            prof: (x) => [
              [x, d / 2],
              [x + tip * 0.6, d * 0.36],
              [x + tip, d * 0.15],
            ],
          },
        ],
      }),
      ...L.map((p) => downwards([p.c[0], p.c[1], z.back])),
    );
  }
  // bending punches: seen along the strip, the rounded corner towards the island
  const bends = o.wall
    .filter((w) => w.dn)
    .map((w) => {
      const x0 = w.x0 + dx;
      const x1 = w.x1 + dx;
      const y = w.in + dy;
      const Lb = neat(z.back - z.sheet + Db);
      const xm = (x0 + x1) / 2;
      const half = (x1 - x0) / 2;
      const P = box4(x0, Math.min(y, y + w.s * w.t), x1, Math.max(y, y + w.s * w.t));
      const tie = [8, 6].find((d) => gripsOf(P, d, [], clear).length) || 0;
      const G = tie ? gripsOf(P, tie, [], clear) : [];
      ties.push(...G.map((c) => ({ x: c[0], y: c[1], tie, deep: 2 * tie })));
      return { ...w, y, Lb, xm, half, P, tie, G };
    });
  bends.forEach((w, i) =>
    q.add(
      blockPart({
        key: `bend${i + 1}`,
        name: bends.length > 1 ? `Bükme zımbası ${i + 1}` : "Bükme zımbası",
        text: steel,
        hard,
        y: [-neat(w.half), neat(w.half)],
        prof: [
          [0, 0, rm],
          ...(w.nose && w.nose.t < w.t
            ? [
                [w.nose.t, 0, 1],
                [w.nose.t, w.nose.h],
                [w.t, w.nose.h, 1],
              ]
            : [[w.t, 0, 1]]),
          [w.t, w.Lb],
          [0, w.Lb],
        ],
        holes: w.G.map((c) => ({
          x: neat(w.s * (c[1] - w.y)),
          y: neat(-w.s * (c[0] - w.xm)),
          d: w.tie * 0.85,
          z: neat(w.Lb - 2 * w.tie),
          h: 2 * w.tie,
          text: `M${w.tie}, derinlik ${2 * w.tie - 2}`,
          label: "Bağlama dişi",
        })),
        rough: [{ v: "front", p: [0, rm + 4], dir: [-1, 0], a: "Ra 0,2" }],
        notes: [
          `Ada ile arasında ${f3(gapW)} mm sac boşluğu kalır`,
          `Uç yarıçapı R${f3(rm)}, sac değen yüzler parlatılacak`,
        ],
      }),
      w.s > 0
        ? place([w.xm, w.y, z.sheet - Db], [0, 1, 0], [-1, 0, 0])
        : place([w.xm, w.y, z.sheet - Db], [0, -1, 0], [1, 0, 0]),
    ),
  );
  addShapes({ o, q, dx, dy, z, steel, hard, clear, ties });
  const more = addCamPunches({ o, q, dx, dy, z, steel, hard, clear, ties });
  return { headOf, ties, bends: [...bends, ...more] };
}

// The holder of the punches, the backing plate, and the shoes with pillars and screws
function addUpper({
  o,
  q,
  ds,
  a1,
  ps,
  tb,
  t1,
  t2,
  Sp,
  es,
  lift,
  tap,
  X,
  Y,
  box,
  corner,
  fine,
  z,
  last,
  round,
  shaped,
  pilots,
  rel,
  cuts,
  all,
  upper,
  upPins,
  spots,
  cop,
  under,
  lowPins,
  slugs,
  heels,
  sd,
  sh,
  pocket,
  headOf,
  ties,
  bends,
  lifters,
}) {
  const shoulder = spots.map((p) => ({ ...p, d: sd + 0.5 }));
  const tieHoles = ties.map((p) => ({ x: neat(p.x), y: neat(p.y), d: p.tie + 1, tie: p.tie, deep: p.deep }));
  const heads = [
    ...round.map((p) => ({ c: p.c, d: headOf(p) + 0.5, deep: HEAD })),
    ...pilots.map((p) => ({ c: p.c, d: +(p.d + 3.1).toFixed(2), deep: 4 })),
  ];
  const pinHoles = upPins.map((p) => ({ ...p, d: ds, fit: "H7" }));
  q.add(
    platePart({
      key: "holder",
      name: "Zımba tutucu plaka",
      text: "C45",
      mat: "C45 çelik",
      t: a1,
      P: box,
      ...fine,
      cutX: points(last)[0][0],
      dims: [...all(0, es / 2, "H7", "±0,01"), ...bends.flatMap((w) => placed(w.P, corner, 0, "H7", "±0,01"))],
      holes: [
        ...upper.map((p) => ({ ...p, d: tap, text: `M${ds}` })),
        ...pinHoles,
        ...shoulder,
        ...round.map((p) => ({ x: p.c[0], y: p.c[1], d: p.sh, fit: "H7", text: `Ø${f3(p.sh)}` })),
        ...pilots.map((p) => ({ x: p.c[0], y: p.c[1], d: p.d, fit: "H7", text: `Ø${f3(p.d)}` })),
      ],
      notes: [
        `Zımba başı yuvaları derinlik ${HEAD}, arama pimlerininki 4; üst yüz zımbalarla birlikte taşlanacak`,
        ...(ps > 0 ? [`Lastik yay yuvaları alttan Ø${f3(pocket)}, derinlik ${f3(ps)}`] : []),
      ],
      extra: (m, b) => {
        sink(m, b, "seat", "Zımba yuvaları", cuts, 0, a1, 0);
        throughPlate({ o, dx: -o.mx, dy: -o.mid }, a1, 0)(m, b);
        sink(
          m,
          b,
          "seats",
          "Özel zımba yuvası",
          shaped.map((p) => p.at),
          0,
          a1,
          es / 2,
        );
        m.add("seatb", "extrude", "Bükme zımbası yuvaları", {
          sketch: m.sketch(
            "seatbsk",
            "Bükme zımbası yuvası taslağı",
            XY(0),
            bends.flatMap((w, j) => w.P.map((p, i, L) => line(`s${j}_${i}`, p, L[(i + 1) % 4]))),
          ),
          op: "cut",
          h: a1,
          flip: 1,
          target: b,
        });
        heads.forEach((p, i) =>
          sinkRound(m, b, `hd${i}`, "Baş yuvası", [{ x: p.c[0], y: p.c[1], d: p.d }], a1 - p.deep, p.deep),
        );
        if (ps > 0)
          sinkRound(
            m,
            b,
            "pockets",
            "Lastik yay yuvaları",
            spots.map((p) => ({ ...p, d: pocket })),
            0,
            neat(ps),
          );
      },
    }),
    place([0, 0, z.hold]),
  );
  q.add(
    platePart({
      key: "backing",
      name: "Baskı plakası",
      mat: STEEL,
      text: "1.2842, 56 HRC",
      t: tb,
      tolT: "±0,02",
      P: box,
      holes: [...upper.map((p) => ({ ...p, d: ds + 1 })), ...pinHoles, ...shoulder, ...tieHoles],
      notes: ["İki yüzü paralel taşlanacak"],
    }),
    place([0, 0, z.back]),
  );
  const lower = [...under, ...heels.flatMap((g) => g.scr)];
  const rest = [...lowPins, ...heels.flatMap((g) => g.dow)];
  const drops = (m, b) => {
    sink(m, b, "drop", "Düşürme boşluğu", wider(cuts, Sp + rel + 0.5), 0, t1, Sp + rel + 0.5);
    sink(
      m,
      b,
      "drops",
      "Delik düşürme boşluğu",
      shaped.map((p) => p.at),
      0,
      t1,
      es / 2 + Sp + rel + 0.5,
    );
  };
  const { dims } = frame(q, {
    ...o,
    z,
    tb,
    X,
    Y: Math.max(Y, ...heels.map((g) => Math.abs(g.yb) + o.th)),
    lower,
    lowPins: rest,
    upper,
    upPins,
    bx: [-X, X],
    by: Y,
    xm: cop[0],
    ym: cop[1],
    base: {
      holes: [
        ...slugs,
        ...pilots.map((p) => ({ x: p.c[0], y: p.c[1], d: Math.ceil(p.hole + 1) })),
        ...lifters.map((p) => ({ ...p, d: 14, text: "M16" })),
      ],
      extra: drops,
      notes: ["Düşürme boşlukları dişi plakadakinden büyük"],
    },
    lid: {
      holes: [
        ...spots.map((p) => ({
          ...p,
          d: sd + 0.5,
          text: `Ø${f3(sd + 0.5)}, havşa Ø${sh + 1} derinlik ${f3(t2 - lift)}`,
        })),
        ...tieHoles.map((p) => ({
          ...p,
          text: `Ø${p.tie + 1}, havşa Ø${SMALL[p.tie][0] + 2} derinlik ${SMALL[p.tie][1] + 1}`,
        })),
      ],
      extra: (m, b) => {
        sinkRound(
          m,
          b,
          "sheads",
          "Dayamalı cıvata yuvaları",
          spots.map((p) => ({ ...p, d: sh + 1 })),
          lift,
          t2 - lift,
        );
        [...new Set(ties.map((p) => p.tie))].forEach((d) =>
          sinkRound(
            m,
            b,
            `ties${d}`,
            "Zımba cıvatası havşaları",
            ties.filter((p) => p.tie === d).map((p) => ({ x: p.x, y: p.y, d: SMALL[d][0] + 2 })),
            t2 - SMALL[d][1] - 1,
            SMALL[d][1] + 1,
          ),
        );
      },
    },
    shankNote: "Bağlama sapı basınç merkezinde",
  });
  [...new Set(ties.map((p) => p.tie))].forEach((d) => {
    const len = fitting(t2 - SMALL[d][1] - 1 + tb, 2 * d - 1);
    const same = q.parts.find((p) => p.name === `Cıvata M${d}×${len}`);
    q.add(
      same || capScrew(`tie${d}`, d, len, SMALL[d]),
      ...ties.filter((p) => p.tie === d).map((p) => downwards([p.x, p.y, z.end - SMALL[d][1] - 1])),
    );
  });

  const whole = [
    ...WHOLE,
    "stop",
    "stopblock",
    "stopscr",
    "stoppin",
    "guide",
    "shoulder",
    "notch1",
    "notch2",
    "cutoff",
    ...q.parts.map((p) => p.key).filter((k) => /^(pierce|pilot|form|bend\d|lift|tie\d|camspring|emboss)/.test(k)),
  ];
  return { dims, whole };
}

export function dieProg(o) {
  const q = set("Bükmeli adımlı kalıp");
  const {
    S,
    r,
    step,
    ds,
    CAP,
    h,
    ts,
    a1,
    ps,
    Op,
    l,
    tb,
    t1,
    t2,
    T,
    Db,
    Sp,
    es,
    land,
    pad,
    gn,
    Nb,
    Nc,
    lift,
    gapW,
    rm,
  } = o;
  const [capD, capH] = CAP;
  const { into, drive, tap, tapped, dowel } = holding(ds);
  const dx = -o.mx;
  const dy = -o.mid;
  const X = pad.X;
  const Y = pad.Y;
  const at = (L, i) => moved(L, 0, [i * step + dx, dy]);
  const here = (p) => [p[0] + dx, p[1] + dy];
  const [toolName, hard] = [o.tool[0].split(" ")[0], o.tool[1]];
  const steel = `${toolName}, ${hard}`;
  const box = box4(-X, -Y, X, Y);
  const corner = [-X, -Y];
  const slack = 0.05;
  const cutTol = { t: "dev", up: 0.01, lo: 0 };
  const fine = { loc: "±0,01", pos: "0,02" };
  const z = { die: t1, sheet: t1 + h };
  z.strip = z.sheet + S;
  z.hold = z.strip + ts + Op;
  z.back = z.hold + a1;
  z.top = z.back + tb;
  z.end = z.top + t2;
  // ---------- what cuts ----------
  const notches = o.notch.map((L, i) => at(L, gn + i * o.late));
  const last = at(o.last, Nc);
  const holes = o.punches.map((p) => ({ ...p, at: at(p.loop, p.st), c: here(p.c) }));
  const round = holes.filter((p) => p.d);
  const shaped = holes.filter((p) => !p.d);
  const pilots = o.pilots.map((p) => ({ ...p, c: here(p.c) }));
  const rel = Math.min(1, 0.4 + 0.2 * S);
  const low = h - land;
  const stop = o.stop && { ...o.stop, x: o.stop.x + dx, y: o.stop.y + dy };
  // the hard block behind the side cutter: a screw and two pins hold it on the die
  const block = o.block && blockOf(o.block, dx, dy, S, o.rise);
  const cuts = [...notches, last];
  const all = (off, holeOff, tol, loc) => [
    ...cuts.flatMap((L) => placed(points(L, 6), corner, off, tol, loc)),
    ...shaped.flatMap((p) => placed(points(p.at, 6), corner, holeOff, tol, loc)),
  ];
  const upper = pad.bolts.map((p) => spot(here(p)));
  const upPins = pad.pinsU.map((p) => spot(here(p)));
  const spots = pad.spots.map((p) => spot(here(p)));
  const cop = here(o.cop).map(neat);
  // ---------- die: wide up to the bend, then an island between the legs ----------
  const xn = neat(o.xn + dx);
  // the edges of the die and of the stripper from the first bend on: [{ x, lo, hi }]
  const steps = (key, off) =>
    o.lanes.map((l) => ({
      x: neat(l.x + dx),
      lo: l[key][0] > -1e9 ? neat(l[key][0] + dy + off) : -Y,
      hi: l[key][1] < 1e9 ? neat(l[key][1] + dy - off) : Y,
    }));
  const dieSteps = steps("die", 0.02);
  const padSteps = steps("pad", 0.05).map((l, i) => {
    // beside a punch a little more air than beside a leg that stands up
    const air = (s) => (o.wall.some((w) => w.s === s && w.dn && (w.st - 0.5) * step <= o.lanes[i].x + 1e-6) ? 0.25 : 0);
    return { ...l, lo: l.lo > -Y ? neat(l.lo + air(-1)) : l.lo, hi: l.hi < Y ? neat(l.hi - air(1)) : l.hi };
  });
  const { lo: endLo, hi: endHi } = dieSteps.at(-1);
  const shape = (L) => {
    const side = (k) =>
      L.flatMap((l, i) => {
        const was = i ? L[i - 1][k] : k === "lo" ? -Y : Y;
        return was === l[k]
          ? []
          : [
              [l.x, was],
              [l.x, l[k]],
            ];
      });
    return [[-X, -Y], ...side("lo"), [X, L.at(-1).lo], [X, L.at(-1).hi], ...side("hi").reverse(), [-X, Y]];
  };
  const xs = X - EDGE;
  const ys = Y - EDGE;
  const xw = xn - EDGE;
  const liftSpots = o.lifters.map((p) => spot(here(p)));
  // over the slides the island is a head on a stem, and the screws find metal only in the stem
  const stem = (s, y) => {
    const c = o.slides.find((w) => w.s === s);
    return c ? neat(c.face + dy - s * c.stem) : y;
  };
  const isle = box4(neat(dieSteps.at(-1).x + 4), stem(-1, endLo), X, stem(1, endHi));
  const island = gripsOf(
    isle,
    ds,
    [
      ...pilots.map((p) => ({ c: p.c, r: p.d / 2 + ds + 3 })),
      ...liftSpots.map((p) => ({ c: p, r: 7 + ds })),
      ...ringed(last, ds),
    ],
    {
      c: [0, 0],
      r: 0,
    },
  );
  // where the plate gets narrow, measured from the corner like everything else
  const neck = (L, tol) =>
    L.flatMap((l, i) => {
      const was = L[i - 1] || { lo: -Y, hi: Y };
      const end = L[i + 1]?.x ?? X;
      const dim = (y) => ({ v: "front", k: "v", a: corner, b: [end, y], side: 1, tol });
      return [
        { v: "front", k: "h", a: corner, b: [l.x, -Y], side: -1 },
        ...(l.lo !== was.lo ? [dim(l.lo)] : []),
        ...(l.hi !== was.hi ? [dim(l.hi)] : []),
      ];
    });
  const base = [-xs, xw].flatMap((x) => [-1, 1].map((i) => ({ x: neat(x), y: i * ys })));
  const more = [
    ...(endHi < Y ? [] : [{ x: xs, y: ys }]),
    ...(endLo > -Y ? [] : [{ x: xs, y: -ys }]),
    ...island.map(spot),
  ];
  const under = [...base, ...more];
  const lowPins = [
    { x: neat(-xs + 2.4 * ds), y: ys },
    { x: neat(xw - 2.4 * ds), y: -ys },
  ];
  const guides = pad.guides.map((p) => spot(here(p)));
  const guideL = PINS.find((x) => x >= S + 4 + o.rise + 11);
  const slugs = round.map((p) => ({ x: p.c[0], y: p.c[1], d: Math.ceil(p.d + 2 * Sp + 2 * rel + 1) }));
  // the rounded edges that the legs are bent over: those of the die for legs that go down, those of the stripper for legs that go up
  const rounding = (dn, L, z0) => (m, b) =>
    o.wall
      .filter((w) => w.dn === dn)
      .forEach((w, i) => {
        const r = o.F.find((f) => f.s === w.s && f.k === w.k).r;
        const n = o.lanes.findIndex((l) => Math.abs(l.x - (w.st - 0.5) * step) < 1e-6);
        const y = L[n][w.s > 0 ? "hi" : "lo"];
        // as far as the edge goes on at this place
        let e = n;
        while (e + 1 < L.length && L[e + 1][w.s > 0 ? "hi" : "lo"] === y) e += 1;
        const x1 = L[e + 1]?.x ?? X;
        const d = dn ? 1 : -1;
        const c = [neat(y - w.s * r), neat(z0 - d * r)];
        const a0 = { "1,1": 0, "-1,1": Math.PI / 2, "-1,-1": Math.PI, "1,-1": 1.5 * Math.PI }[`${w.s},${d}`];
        m.add(`edge${i}`, "extrude", "Bükme yarıçapı", {
          sketch: m.sketch(`edge${i}sk`, "Yarıçap taslağı", { std: "YZ", d: L[n].x }, [
            line("a", [c[0], z0], [y, z0]),
            line("b", [y, z0], [y, c[1]]),
            arc("c", c, r, a0, a0 + Math.PI / 2),
          ]),
          op: "cut",
          h: neat(x1 - L[n].x),
          flip: 1,
          target: b,
        });
      });
  const profile = rounding(true, dieSteps, h);
  q.add(
    SHARP(
      platePart({
        key: "die",
        name: "Dişi plaka",
        text: steel,
        t: h,
        tolT: "±0,05",
        P: shape(dieSteps),
        ...fine,
        cutX: points(last)[0][0],
        dims: [
          ...neck(dieSteps, "±0,01"),
          ...located(
            under.map((p) => ({ c: [p.x, p.y] })),
            corner,
            () => tap,
            "",
            { text: `M${ds} alttan` },
          ).map((d) => (d.k === "dia" ? d : { ...d, tol: "±0,1" })),
          ...all(Sp, es / 2 + Sp, cutTol, "±0,01"),
          { v: "side", k: "h", a: [low, Y], b: [h, Y], side: 1 },
        ],
        holes: [
          ...lowPins.map((p) => ({ ...p, d: ds, fit: "H7" })),
          ...round.map((p) => ({
            x: p.c[0],
            y: p.c[1],
            d: +(p.d + 2 * Sp).toFixed(3),
            fit: "H6",
            text: `Ø${f3(p.d + 2 * Sp)}`,
          })),
          ...pilots.map((p) => ({ x: p.c[0], y: p.c[1], d: +(p.hole + 0.4).toFixed(2) })),
          ...(stop ? [{ x: stop.x, y: stop.y, d: 2 * stop.r, fit: "H7" }] : []),
          ...(block ? block.pins.map((p) => ({ ...p, d: 4, fit: "H7" })) : []),
          ...guides.map((p) => ({ ...p, d: 6, fit: "H7" })),
          ...liftSpots.map((p) => ({ ...p, d: o.spring.d, fit: "H7" })),
        ],
        notes: [
          `Kesme ağızları zımbadan her yanda ${f3(Sp)} mm büyük; ağız yüksekliği ${land} mm, altı çepeçevre ${f3(rel)} mm geniş`,
          `Bükme adasının üst kenarları R${f3(r)}, yan yüzleri ${f3(Math.round((o.da * 1800) / Math.PI) / 10)}° içeri taşlanacak (geri yaylanma)`,
          `Altta ${under.length}×M${ds}, derinlik ${f3(into - 2)}`,
          "Kesme profilleri 2B çizimden aktarılıp tel erozyonla kesilecek, Ra 0,8",
          ...(o.slides.length
            ? [
                `Kam istasyonundan sona kadar altı boşaltılacak: üstte ${f3(o.slides[0].deep)} mm kalan baş, alt kenarları R${f3(o.slides[0].r)}`,
              ]
            : []),
          ...(block
            ? ["Yan çakı dayaması için üstte M5, derinlik 12 ve 2×Ø4 H7; dayama yerine alıştırılıp delinecek"]
            : []),
          `Sertleştirme: ${hard}, sonra taşlama`,
        ],
        extra: (m, b) => {
          profile(m, b);
          underHead({ o, dx, dy, X })(m, b);
          hollows({ o, dx, dy }, true, h, -1)(m, b);
          throughDie({ o, dx, dy })(m, b);
          sinkRound(
            m,
            b,
            "taps",
            "Bağlama dişleri",
            under.map((p) => ({ ...p, d: tap })),
            0,
            into,
          );
          if (block) sinkRound(m, b, "stoptap", "Yan çakı dayamasının dişi", [{ ...block.scr, d: 4.2 }], h - 14, 14);
          sink(m, b, "cut", "Çentik ve ayırma ağızları", cuts, low, land, Sp);
          sink(m, b, "relief", "Boşaltma", wider(cuts, Sp + rel), 0, low, Sp + rel);
          sink(
            m,
            b,
            "cuts",
            "Özel delik ağzı",
            shaped.map((p) => p.at),
            low,
            land,
            es / 2 + Sp,
          );
          sink(
            m,
            b,
            "reliefs",
            "Özel delik boşaltması",
            shaped.map((p) => p.at),
            0,
            low,
            es / 2 + Sp + rel,
          );
          sinkRound(
            m,
            b,
            "steps",
            "Delik boşaltması",
            round.map((p) => ({ x: p.c[0], y: p.c[1], d: +(p.d + 2 * Sp + 2 * rel).toFixed(3) })),
            0,
            low,
          );
        },
      }),
    ),
    place([0, 0, z.die]),
  );
  if (stop) {
    const stopL = +(S + 3 + o.rise + Math.min(h - 3, 14)).toFixed(1);
    q.add(
      cylPart("stop", `Dayama pimi Ø${f3(2 * stop.r)}×${f3(stopL)}`, neat(2 * stop.r), stopL, {
        mat: STEEL,
        text: "1.2842, 58 HRC",
      }),
      downwards([stop.x, stop.y, z.strip + 3 + o.rise]),
    );
  }
  if (block) {
    const [L, W] = [neat(o.block.x1 - o.block.x), neat(o.block.y1 - o.block.y0)];
    const own = (p) => [neat(p.x - block.x), neat(p.y - block.y)];
    q.add(
      platePart({
        key: "stopblock",
        name: "Yan çakı dayaması",
        mat: STEEL,
        text: "1.2842, 58 HRC",
        t: block.t,
        P: box4(0, 0, L, W),
        holes: [
          { x: own(block.scr)[0], y: own(block.scr)[1], d: 5.5, text: "Ø5,5, havşa Ø10 derinlik 6" },
          ...block.pins.map((p) => ({ x: own(p)[0], y: own(p)[1], d: 4, fit: "H7" })),
        ],
        notes: ["Bandın omzunun geldiği yüz ve yan çakıya bakan yüz taşlanacak, Ra 0,4"],
        extra: (m, b) =>
          sinkRound(
            m,
            b,
            "head",
            "Cıvata başı havşası",
            [{ x: own(block.scr)[0], y: own(block.scr)[1], d: 10 }],
            block.t - 6,
            6,
          ),
      }),
      place([block.x, block.y, z.sheet]),
    );
    q.add(
      capScrew("stopscr", 5, fitting(block.t + 6, 0), SMALL[5]),
      downwards([block.scr.x, block.scr.y, neat(z.sheet + block.t - 6)]),
    );
    q.add(
      pin(
        "stoppin",
        4,
        PINS.find((x) => x >= block.t + 9),
      ),
      ...block.pins.map((p) => downwards([p.x, p.y, neat(z.sheet + block.t - 1)])),
    );
  }
  q.add(pin("guide", 6, guideL), ...xy(guides).map(([x, y]) => downwards([x, y, z.strip + 4 + o.rise])));
  const { heels } = addHeels({ o, q, ds, tapped, dowel, dx, dy, z });
  const blocks = addBlocks({ o, q, ds, tapped, dowel, dx, dy, z });
  addLifters({ o, q, dx, dy, z });
  const camSet = addCams({ o, q, ds, into, tapped, dowel, dx, dy, z });

  addStrip({ o, q, S, step, es, gn, Nb, Nc, dx, dy, X, at, z, last });

  const { sd, sh, pocket } = addStripper({
    q,
    ts,
    T,
    es,
    pad,
    lift,
    slack,
    cutTol,
    z,
    last,
    round,
    shaped,
    pilots,
    stop,
    block,
    cuts,
    all,
    spots,
    steps: padSteps,
    shape,
    neck,
    guides,
    curves: rounding(false, padSteps, 0),
    press: (m, b) => {
      hollows({ o, dx, dy }, false, 0, 1)(m, b);
      throughPlate({ o, dx, dy }, ts, slack)(m, b);
    },
  });

  const { headOf, ties, bends } = addPunches({
    o,
    q,
    S,
    ts,
    a1,
    l,
    Db,
    es,
    gapW,
    rm,
    dx,
    dy,
    hard,
    steel,
    z,
    notches,
    last,
    round,
    shaped,
    pilots,
    cop,
    halt: block,
  });

  const { dims, whole } = addUpper({
    o,
    q,
    ds,
    a1,
    ps,
    tb,
    t1,
    t2,
    Sp,
    es,
    lift,
    tap,
    X,
    Y,
    box,
    corner,
    fine,
    z,
    last,
    round,
    shaped,
    pilots,
    rel,
    cuts,
    all,
    upper,
    upPins,
    spots,
    cop,
    under,
    lowPins,
    slugs,
    heels: [...heels, ...blocks, ...camSet],
    sd,
    sh,
    pocket,
    headOf,
    ties,
    bends,
    lifters: liftSpots,
  });
  q.asm = asmSpec(q, {
    whole,
    views: [
      { ...SECTION, whole },
      // through the slides where there are some
      { ...LEFT, hidden: false, ...(o.slides.length ? { cut: [neat(o.slides[0].x + dx), 0, 0], whole } : {}) },
      { ...ISO },
    ],
    dims,
    notes: [
      "Kalıp kapalı konumda gösterildi",
      "Besleme yönü soldan sağa",
      ...(o.rise ? [`Kalıp açılınca pimler bandı ${o.rise} mm kaldırır; bant bu yükseklikte sürülür`] : []),
      ...(o.slides.length
        ? [
            "Kamalar kızakları kalıp kapanırken içeri iter; açılınca yaylar geri iter, bant ancak kızaklar geri durunca sürülür",
          ]
        : []),
      `Kesme boşluğu bir yanda ${f3(Sp)} mm, bükmede sac boşluğu ${f3(gapW)} mm`,
      `Açıkken sıyırıcı ${f3(T)} mm aşağıdadır; önce arama pimi, sonra sıyırıcı, sonra bükme zımbası, en son kesen zımbalar banda ulaşır`,
      "Biten parça adanın sağ ucundan düşer",
      "Sütun çapları farklıdır; üstlük ters takılamaz",
      ...GENERAL.slice(0, 1),
    ],
    table: [
      ["Toplam kuvvet", `${Math.round(o.F0 / 1000)} kN`],
      ["Pres", `${o.press} kN`],
      ["Kapalı yükseklik", `${f3(z.end)} mm`],
      ["Bant / adım", `${f3(o.B)} × ${f3(S)} / ${f3(step)} mm`],
    ],
  });
  return q;
}
// Where the block of the side cutter stands on the die, and what holds it
function blockOf(b, dx, dy, S, rise) {
  const [x, y] = [neat(b.x + dx + 0.01), neat(b.y0 + dy)];
  const mid = neat(b.y1 - 6 + dy);
  const X = neat((b.x + b.x1) / 2 + dx);
  return {
    x,
    y,
    t: Math.ceil(S) + 10 + rise,
    scr: { x: X, y: neat(mid - 1) },
    pins: [-1, 1].map((i) => ({ x: neat(X + i * 10), y: mid })),
    loop: box4(neat(x + 0.5), y, neat(b.x1 + dx), neat(b.y1 + dy)).map((p, k, L) => ({
      t: "line",
      p1: p,
      p2: L[(k + 1) % 4],
    })),
  };
}
// Circles that together cover an opening, for gripsOf
function ringed(loop, ds) {
  const P = points(loop, 20);
  const b = boxOfPts(P);
  const x = (b[0] + b[2]) / 2;
  const n = Math.max(1, Math.ceil((b[3] - b[1]) / 8));
  return Array.from({ length: n + 1 }, (_, i) => ({
    c: [x, b[1] + ((b[3] - b[1]) * i) / n],
    r: (b[2] - b[0]) / 2 + ds + 2,
  }));
}
