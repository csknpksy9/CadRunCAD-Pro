// The parts of the progressive drawing die and where they stand, from the answer of diepull.js. Shown closed: the cups are down in
// their rings, the sprung plate holds the strip on the die. The middle of the plates is at 0; Z is up.
import { asmSpec, place, set } from "./machasm";
import { circle } from "./machmodel";
import { GENERAL, ISO, LEFT, SECTION, box4, cylPart, geoTol, platePart } from "./machparts";
import { WHOLE, frame, holding } from "./dieframe";
import { block } from "./diecompmodel";
import { PROFILES } from "./diedraw";
import { diam, long, turnedPart } from "./diedrawmodel";
import { shoulderScrew, wider } from "./dieprogmodel";
import { SHARP, downwards, headed, sink, sinkRound, sized, turned, upwards } from "./diemodel";
import { boxOfPts, circleLoop, entities, moved, points } from "./dieshape";
import { PIN, PLUG, slotLoop } from "./diepull";
import { boxPart, boxPunches, boxRings, boxStrip } from "./diepullboxmodel";

const STEEL = "Çelik";
const PI = Math.PI;
const HEAD = 5; // of the punches
const KEEPS = { 4: [6.8, "M8"], 5: [8.5, "M10"], 6: [8.5, "M10"] }; // the plug over a pilot
const XY = (d) => ({ std: "XY", d });
const row = (c, v, ...d) => ({ c, v, d });
const f3 = (v) => String(+v.toFixed(3)).replace(".", ",");
const neat = (v) => +v.toFixed(4);
const P0 = (...p) => ({ p });
const bend = (p, c, r, a0, a1) => ({ p, arc: [c, r, a0, a1] });
// Holes along the axis of a turned part; C: places in the world from its axis, s: 1 when the part stands upwards, -1 when it hangs
const bored = (C, s, at, h, name) => (m, b) =>
  C.length &&
  m.add("bores", "extrude", name, {
    sketch: m.sketch(
      "boresk",
      `${name} taslağı`,
      { std: "YZ", d: neat(at) },
      C.map((c, i) => circle(`c${i}`, [neat(c.y), neat(-s * c.x)], c.d / 2)),
    ),
    op: "cut",
    h: neat(h),
    flip: 1,
    target: b,
  });

// ---------- sections, x along the axis ----------
// A drawing ring from its foot upwards: bore b, lip rd, straight for hr, wider below for the collar of the ejector
const ringProfile = ({ Di, b, rd, hr, H, by = 2.5 }) => [
  P0(0, Di / 2 + 3),
  P0(5, Di / 2 + 3),
  P0(5, Di / 2),
  P0(H, Di / 2),
  ...(rd ? [bend([H, b / 2 + rd], [H - rd, b / 2 + rd], rd, 1.5 * PI, 2 * PI), P0(H - rd, b / 2)] : [P0(H, b / 2)]),
  P0(H - hr, b / 2),
  P0(H - hr, b / 2 + by),
  P0(0, b / 2 + by),
];
// A punch from its head downwards: body D for the length A, then a nose d with the radius r up to L; f: rounding where the nose begins
const punchProfile = ({ D, A, d, L, r, f = 0, vent = 0, top = 0 }) => [
  P0(0, D / 2 + 2),
  P0(HEAD, D / 2 + 2),
  P0(HEAD, D / 2),
  ...(d < D
    ? [
        P0(A, D / 2),
        ...(f ? [bend([A, d / 2 + f], [A + f, d / 2 + f], f, PI, 1.5 * PI), P0(A + f, d / 2)] : [P0(A, d / 2)]),
      ]
    : []),
  ...(r ? [bend([L - r, d / 2], [L - r, d / 2 - r], r, 0, PI / 2)] : [P0(L, d / 2)]),
  ...(r ? [P0(L, d / 2 - r)] : []),
  ...(vent ? [P0(L, vent / 2), P0(top, vent / 2), P0(top, 0)] : [P0(L, 0)]),
  P0(0, 0),
];

export function diePull(o) {
  const q = set(o.box ? "Kare kap adımlı kalıbı" : "Çekmeli adımlı kalıp");
  const { S, D, Df, L, N, p, rows, ws, wr, wb, Ro, half, dp, d, r, rf, ds, h0, t1, t2, ts, a1, ps, Op, tb, z, pad } = o;
  const { Sp, clear, land, T, lift, rise, hollow, hollowBy, inner, outer, punches, pinch, bore, press } = o;
  const { into, tap } = holding(ds);
  const dx = -o.mx;
  const { X, Y } = pad;
  const box = box4(-X, -Y, X, Y);
  const [toolName, hard] = [o.tool[0].split(" ")[0], o.tool[1]];
  const steel = `${toolName}, ${hard}`;
  const sx = (i) => neat(i * p + dx);
  const spot = ([x, y]) => ({ x: neat(x + dx), y: neat(y) });
  const all = (i) => rows.map((y) => ({ x: sx(i), y })); // the places of one station
  const loops = (L0, from, to) =>
    Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => from + i).flatMap((i) =>
      rows.flatMap((y) => L0.map((l) => moved(l, 0, [sx(i), y]))),
    );
  const cuts = [...loops(inner, 1, 1), ...loops(outer, 2, 2)];
  const KEEP = { d: KEEPS[dp][0], text: KEEPS[dp][1], h: 8 };
  const rel = Math.min(1, 0.4 + 0.2 * S);
  const holes0 = [-o.yp, o.yp].map((y) => ({ x: sx(-0.5), y })); // where the pilot holes are pierced
  const pilots = o.pilots.map(spot);
  const grips = o.grips.map((g) => ({ ...g, x: neat(g.x + dx) }));
  const at = (L0, f) => L0.map((c) => f([c.x, c.y]));
  const bolts = pad.bolts.map(spot);
  const dowels = pad.pins.map(spot);
  const isles = (o.box ? Math.min(D[0], D[1]) : D) >= 3.5 * ds + 6 ? [1, 2].flatMap(all) : []; // the island inside the slots gets a screw of its own
  const lower = [...bolts, ...isles];
  const spots = pad.spots.map(spot);
  const turnedOf = (w) =>
    turnedPart({
      datum: { v: "front", p: [HEAD * 0.5, w.R], dir: [0, 1], letter: "A" },
      ...w,
      tols: w.round
        ? [
            {
              v: "front",
              p: [w.round[0], w.round[1] / 2],
              dir: [0, 1],
              rows: [row("◎", `Ø${geoTol(w.round[1], 6)}`, "A")],
            },
          ]
        : [],
      rough: w.round ? [{ v: "front", p: [w.round[0], w.round[1] / 2], a: "Ra 0,2" }] : [],
    });

  // ---------- die: rings, ejectors, pins that lift and guide the strip ----------
  const rings = (o.box ? [] : L).map((c, i) => ({
    key: `ring${i + 1}`,
    name: `Çekme halkası ${i + 1}`,
    ejects: `Çekme iticisi ${i + 1}`,
    st: c.st,
    Di: c.Di,
    b: neat(c.d + 2 * Sp),
    rd: c.rd,
    hr: c.hr,
    eject: { h: c.h, spring: c.spring, tc: 4 },
    notes: [`Ağız yarıçapı R${f3(c.rd)}, sac değen yüzler çekme yönünde parlatılacak`],
  }));
  const E = L.at(-1);
  if (o.sizing && !o.box)
    rings.push({
      ...rings.at(-1),
      key: "ringk",
      name: "Kalibre halkası",
      ejects: "Kalibre iticisi",
      st: o.sizing,
      b: neat(d + 2 * S + 0.04),
      rd: rf,
      // closed, its ejector stands on the shoe and carries the blow
      eject: { h: o.h, spring: E.spring, tc: neat(h0 - o.h - E.hr), solid: true },
      notes: [`Ağız yarıçapı R${f3(rf)}: parçanın son ölçüsü`],
    });
  const ringDims = (w, H) => [
    diam(5, w.Di, -1, { tol: "m6" }),
    diam(0, w.Di + 6, -1),
    diam(H - w.hr * 0.8, w.b, 1, { tol: { t: "dev", up: 0.02, lo: 0 }, text: f3(w.b) }),
    long(0, H, w.Di / 2 + 3, 1, { tol: "±0,01" }),
    long(H - w.hr, H, -w.b / 2, -1),
  ];
  const seats = []; // where a ring sits in the die: { x, y, d }
  const ringPart = (w, prof, more = {}) => {
    seats.push(...all(w.st).map((c) => ({ ...c, d: w.Di })));
    q.add(
      turnedPart({
        key: w.key,
        name: w.name,
        text: steel,
        prof,
        datum: { v: "front", p: [0, w.Di * 0.45], dir: [-1, 0], letter: "A" },
        dims: ringDims(w, h0),
        tols: [{ v: "front", p: [h0 * 0.6, w.Di / 2], dir: [0, 1], rows: [row("⊥", `Ø${geoTol(h0, 6)}`, "A")] }],
        rough: [{ v: "front", p: [h0 - w.hr * 0.6, w.b / 2], a: "Ra 0,2", inside: 1 }],
        notes: [...w.notes, `Sertleştirme: ${hard}, sonra taşlama; üst yüz dişi plakayla birlikte taşlanacak`],
        ...more,
      }),
      ...at(all(w.st), (c) => upwards([...c, z.die])),
    );
  };
  const springPart = (key, name, { D: Ds, rod, L0, len }) =>
    cylPart(key, `${name} Ø${f3(Ds)}×${L0}`, neat(Ds - 0.5), len, {
      di: rod,
      mat: STEEL,
      text: "Yay çeliği",
      std: "ISO 10243",
    });
  const plugs = [];
  const own = o.box ? boxRings({ q, o, sx, steel, hard, springPart }) : { seats: [], plugs: [], through: [] }; // of a square cup
  plugs.push(...own.plugs);
  rings.forEach((w) => {
    ringPart(w, ringProfile({ ...w, H: h0 }));
    const { h, spring, tc } = w.eject;
    const foot = neat(z.sheet - h - w.hr - tc);
    const n = (w.b - 0.4) / 2;
    const Le = neat(tc + w.hr);
    q.add(
      turnedOf({
        key: w.key.replace("ring", "eject"),
        name: w.ejects,
        text: "1.2842, 56 HRC",
        R: w.b / 2 + 2,
        prof: [P0(0, w.b / 2 + 2), P0(tc, w.b / 2 + 2), P0(tc, n), P0(Le, n), P0(Le, 0), P0(0, 0)],
        round: [tc + w.hr * 0.5, 2 * n],
        dims: [
          diam(Le, 2 * n, 1, { tol: "g6" }),
          diam(0, w.b + 4, -1),
          long(0, Le, w.b / 2 + 2, 1, { tol: "±0,02" }),
          long(0, tc, -w.b / 2 - 2, -1),
        ],
        notes: [
          "Bileziği halkanın içindeki omza dayanır; kalıp açılınca kabı halkadan çıkarır",
          ...(w.eject.solid ? ["Kalıp kapalıyken alt tabana oturur; boyu alıştırılacak"] : []),
        ],
      }),
      ...at(all(w.st), (c) => upwards([...c, foot])),
    );
    q.add(
      springPart(`${w.key}s`, "İtici yayı", spring),
      ...at(all(w.st), (c) => upwards([...c, neat(foot - spring.len)])),
    );
    plugs.push(...all(w.st).map((c) => ({ ...c, z: neat(foot - spring.len - PLUG.h) })));
  });
  if (o.piercing && !o.box) {
    // the cup stands in a pocket, its bottom on a floor with the openings
    const w = {
      key: "ringp",
      name: "Delme halkası",
      st: o.piercing,
      Di: E.Di,
      b: neat(d + 2 * S + 0.3),
      rd: rf,
      hr: o.h,
      notes: [
        `Kesme ağızları: ${punches.map((c) => `Ø${f3(c.d + 2 * clear)}${c.x || c.y ? ` (${f3(c.x)} ; ${f3(c.y)})` : ""}`).join(", ")}; kabın ekseninden ölçülür`,
        `Kesme ağzı ${land} mm derin, altı Ø${f3(2 * rel)} mm geniş`,
      ],
    };
    const [inside, outside] = [punches.filter((c) => !c.rim), punches.filter((c) => c.rim)];
    const H = h0;
    const floor = H - o.h;
    const through = (m, b) => {
      const put = (k, C, by, x, h, name) => {
        const own = { ...m, add: (_, ...a) => m.add(k, ...a), sketch: (_, ...a) => m.sketch(`${k}sk`, ...a) };
        bored(
          C.map((c) => ({ ...c, d: neat(c.d + by) })),
          1,
          x,
          h,
          name,
        )(own, b);
      };
      put("open", inside, 2 * clear, 0, floor, "Kesme ağzı");
      put("under", inside, 2 * (clear + rel), 0, floor - land, "Düşürme boşluğu");
      put("openf", outside, 2 * clear, 0, H, "Flanş deliği ağzı");
      put("underf", outside, 2 * (clear + rel), 0, H - land, "Flanş deliği boşluğu");
    };
    ringPart(
      w,
      [
        P0(0, w.Di / 2 + 3),
        P0(5, w.Di / 2 + 3),
        P0(5, w.Di / 2),
        P0(H, w.Di / 2),
        bend([H, w.b / 2 + rf], [H - rf, w.b / 2 + rf], rf, 1.5 * PI, 2 * PI),
        P0(H - rf, w.b / 2),
        P0(floor, w.b / 2),
        P0(floor, 0),
        P0(0, 0),
      ],
      { extra: through },
    );
  }
  const endBore = pinch ? bore : o.dfl;
  const endHr = pinch ? neat(rf + land) : land;
  if (!o.box)
    ringPart(
      {
        key: "ringe",
        name: pinch ? "Ayırma halkası, kıstırmalı" : "Ayırma halkası",
        st: N,
        Di: o.DiEnd,
        b: endBore,
        hr: endHr,
        notes: [
          pinch
            ? `Yuvarlağın bittiği Ø${f3(bore)} köşesi keser; kap bu ağzın altındaki kademeye takılıp zımbadan sıyrılır`
            : `Kesme ağzı ${land} mm, parçanın flanş ölçüsünde; kap aşağı düşer`,
        ],
      },
      ringProfile({ Di: o.DiEnd, b: endBore, rd: pinch ? rf : 0, hr: endHr, H: h0, by: 0.75 }),
    );
  const pinL = neat(z.strip + 0.6 + PIN.cap - (z.sheet - PIN.stop - rise - PIN.hh) - PIN.hh);
  const pinFoot = neat(z.sheet - PIN.stop - rise - PIN.hh);
  const notch = neat(z.sheet - pinFoot - PIN.hh);
  const pinPart = headed("grip", `Kılavuzlu kaldırma pimi Ø${PIN.d}×${f3(pinL)}`, PIN.d, [PIN.head, PIN.hh], pinL, {
    text: "1.2842, 58 HRC",
  });
  q.add(
    {
      ...pinPart,
      build: (m, ref) => {
        pinPart.build(m, ref);
        m.add("notch", "extrude", "Bant kanalı", {
          sketch: m.sketch(
            "nsk",
            "Kanal taslağı",
            { std: "YZ", d: notch },
            entities(
              moved(
                [
                  { t: "line", p1: [-PIN.d / 2 - 1, -PIN.d], p2: [-PIN.d / 2 + PIN.grip, -PIN.d] },
                  { t: "line", p1: [-PIN.d / 2 + PIN.grip, -PIN.d], p2: [-PIN.d / 2 + PIN.grip, PIN.d] },
                  { t: "line", p1: [-PIN.d / 2 + PIN.grip, PIN.d], p2: [-PIN.d / 2 - 1, PIN.d] },
                  { t: "line", p1: [-PIN.d / 2 - 1, PIN.d], p2: [-PIN.d / 2 - 1, -PIN.d] },
                ],
                0,
              ),
            ),
          ),
          op: "cut",
          h: neat(S + 0.6),
          flip: 1,
          target: ref("body"),
        });
      },
    },
    ...grips.map((g) =>
      g.s > 0
        ? upwards([g.x, g.y, pinFoot + PIN.hh])
        : place([g.x, g.y, neat(pinFoot + PIN.hh)], [0, 0, 1], [0, -1, 0], [1, 0, 0]),
    ),
  );
  q.add(
    springPart("liftspring", "Kaldırma yayı", lift),
    ...at(grips, (c) => upwards([...c, neat(pinFoot - lift.len)])),
  );
  plugs.push(...grips.map((g) => ({ x: g.x, y: g.y, z: neat(pinFoot - lift.len - PLUG.h) })));
  q.add(
    cylPart("plug", `Ayar tapası ${PLUG.text}×${PLUG.h}`, PLUG.d, PLUG.h, {
      mat: STEEL,
      text: "Çelik 45H",
      std: "ISO 4026",
    }),
    ...plugs.map((g) => upwards([g.x, g.y, g.z])),
  );
  const low = h0 - land;
  // at an idle station after the first draw the cup hangs in a plain hole
  const rest =
    L[1]?.st > L[0].st + 1 ? all(L[0].st + 1).map((c) => ({ ...c, d: Math.ceil(L[0].d + 2 * (S + L[0].rd) + 1) })) : [];
  const round0 = holes0.map((c) => ({ ...c, d: dp }));
  q.add(
    SHARP(
      platePart({
        key: "die",
        name: "Dişi plaka",
        text: steel,
        mat: STEEL,
        t: h0,
        tolT: "±0,02",
        P: box,
        loc: "±0,01",
        pos: "0,02",
        cutX: sx(L[0].st),
        holes: [
          ...dowels.map((c) => ({ ...c, d: ds, fit: "H7" })),
          ...seats.map((c) => ({ ...c, fit: "H7" })),
          ...round0.map((c) => ({ ...c, d: neat(dp + 2 * clear), fit: "H6", text: `Ø${f3(dp + 2 * clear)}` })),
          ...pilots.map((c) => ({ ...c, d: dp + 1 })),
          ...grips.map((c) => ({ x: c.x, y: c.y, d: PIN.d, fit: "H7" })),
          ...rest,
        ],
        notes: [
          `Halka yuvalarının altında 6 mm büyük, 5 mm derin havşa; kaldırma pimlerinin deliği alttan Ø${f3(PLUG.d)}, derinlik ${f3(h0 - PIN.stop)}`,
          `Kesik ağızları zımbadan her yanda ${f3(clear)} mm büyük; ağız ${land} mm, altı çepeçevre ${f3(rel)} mm geniş`,
          o.box
            ? `Kesiklerin içi açınımın çevresinde: iç kesik 0 ile ${f3(ws)} mm, dış kesik ${f3(ws + wr)} ile ${f3(2 * ws + wr)} mm dışta; köprüler ${f3(wb)} mm`
            : `Kesiklerin ağzı: iç halka Ø${f3(D)}/Ø${f3(D + 2 * ws)}, dış halka Ø${f3(D + 2 * ws + 2 * wr)}/Ø${f3(2 * Ro)}, köprüler ${f3(wb)} mm`,
          `Altta ${lower.length}×M${ds}, derinlik ${f3(into - 2)}`,
          "Kesme profilleri 2B çizimden aktarılıp tel erozyonla kesilecek, Ra 0,8",
          `Sertleştirme: ${hard}, sonra taşlama`,
        ],
        extra: (m, b) => {
          sinkRound(
            m,
            b,
            "feet",
            "Halka tabanı yuvaları",
            seats.map((c) => ({ ...c, d: c.d + 6 })),
            0,
            5,
          );
          sink(m, b, "seats", "Halka yuvaları", own.seats, 0, h0, 0);
          sink(m, b, "seatfeet", "Halka tabanı yuvaları", own.seats, 0, 5, 3);
          sinkRound(
            m,
            b,
            "wells",
            "Kaldırma pimi başı",
            grips.map((c) => ({ ...c, d: PLUG.d })),
            0,
            h0 - PIN.stop,
          );
          sinkRound(
            m,
            b,
            "taps",
            "Bağlama dişleri",
            lower.map((c) => ({ ...c, d: tap })),
            0,
            into,
          );
          sink(m, b, "cut", "Kesik ağızları", cuts, low, land, clear);
          sink(m, b, "relief", "Boşaltma", wider(cuts, clear + rel), 0, low, clear + rel);
          sinkRound(
            m,
            b,
            "steps",
            "Delik boşaltması",
            round0.map((c) => ({ ...c, d: neat(dp + 2 * clear + 2 * rel) })),
            0,
            low,
          );
        },
      }),
    ),
    place([0, 0, z.die]),
  );

  // ---------- the strip, the cups on it, the finished cup ----------
  const X0 = -X - 15;
  const x1 = neat((L[0].st - 0.5) * p + dx);
  const X1 = neat((N + 0.5) * p + dx);
  const between = (a, b) =>
    [
      ...holes0,
      ...Array.from({ length: N + 1 }, (_, i) => i).flatMap((i) => [-o.yp, o.yp].map((y) => ({ x: sx(i + 0.5), y }))),
    ].filter((c) => c.x > a - dp && c.x < b + dp);
  const sheet = (key, name, a, b, more, spec) => ({
    key,
    name,
    mat: STEEL,
    text: `Sac ${f3(S)} mm`,
    ...(spec ? { spec } : {}),
    build: (m) => {
      const w = m.add("body", "extrude", name, {
        sketch: m.sketch(
          "sk",
          `${name} taslağı`,
          XY(0),
          entities(
            box4(a, -half, b, half).map((c, i, Q) => ({ t: "line", p1: c, p2: Q[(i + 1) % 4] })),
            "r",
          ),
        ),
        op: "new",
        h: S,
      });
      sinkRound(
        m,
        w,
        "pil",
        "Arama delikleri",
        between(a, b).map((c) => ({ ...c, d: dp })),
        0,
        S,
      );
      more(m, w);
    },
  });
  const planned = {
    views: [{ id: "front", n: [0, 0, 1], x: [1, 0, 0], hidden: false }],
    dims: [
      { v: "front", k: "v", a: [X0, -half], b: [X0, half], side: -1, tol: "0/-0,1" },
      { v: "front", k: "h", a: [sx(1), 0], b: [sx(2), 0], side: -1, tol: "±0,02" },
      ...(o.box
        ? [
            { v: "front", k: "h", a: [sx(1) - D[0] / 2, D[1] / 2], b: [sx(1) + D[0] / 2, D[1] / 2], side: 1 },
            { v: "front", k: "v", a: [sx(1) - D[0] / 2, -D[1] / 2], b: [sx(1) - D[0] / 2, D[1] / 2], side: -1 },
          ]
        : [
            { v: "front", k: "dia", c: [sx(1), rows[0]], r: D / 2, ang: 40 },
            { v: "front", k: "dia", c: [sx(2), rows[0]], r: Ro, ang: 60 },
          ]),
      { v: "front", k: "v", a: [sx(0.5), -o.yp], b: [sx(0.5), o.yp], side: 1 },
    ],
    datums: [],
    tols: [],
    rough: [],
    cuts: [],
    thin: [],
    notes: [
      `Besleme yönü: soldan sağa, adım ${f3(p)} mm`,
      `İstasyonlar: arama delikleri 1, iç kesik 2, dış kesik 3, boş 4, çekme ${L.map((c) => c.st + 1).join(", ")}${o.sizing ? `, kalibre ${o.sizing + 1}` : ""}${o.piercing ? `, delme ${o.piercing + 1}` : ""}, ayırma ${N + 1}`,
      `Kesikler ${f3(ws)} mm, aradaki halka ${f3(wr)} mm, köprüler ${f3(wb)} mm; malzemeden yararlanma %${f3(Math.round(o.use * 1000) / 10)}`,
      o.box
        ? `Açınımın köşesi R${f3(D[2])}; ilk deneme çekmesinden sonra düzeltilecek`
        : "Açınım çapı ilk deneme çekmesinden sonra düzeltilecek",
    ],
  };
  q.add(
    sheet(
      "strip",
      "Bant, düz bölüm",
      X0,
      x1,
      (m, w) => {
        sink(m, w, "in", "İç kesikler", loops(inner, 1, L[0].st - 1), 0, S, 0);
        sink(m, w, "out", "Dış kesikler", loops(outer, 2, L[0].st - 1), 0, S, 0);
      },
      planned,
    ),
    place([0, 0, z.sheet]),
  );
  const moons = o.box ? o.moons : [90, 270].map((a) => slotLoop(Df / 2, D / 2 + ws, wb, a));
  const discs = (from, to, dd) => loops([circleLoop([0, 0], dd)], from, to);
  q.add(
    sheet("strip2", "Bant, kapların taşıyıcısı", x1, X1, (m, w) => {
      sink(m, w, "out", "Dış kesikler", loops(outer, L[0].st, N), 0, S, 0);
      sink(m, w, "in", "Çekilen sacın boşluğu", loops(moons, L[0].st, N), 0, S, 0);
      sink(
        m,
        w,
        "cups",
        "Kapların yeri",
        o.box ? boxStrip(o, sx) : [...discs(L[0].st, N - 1, Df), ...discs(N, N, pinch ? Df : o.dfl)],
        0,
        S,
        0,
      );
    }),
    place([0, 0, z.sheet]),
  );
  const cupOf = (key, name, c, bores = [], more = {}) =>
    turnedPart({
      key,
      name,
      text: `Sac ${f3(S)} mm`,
      prof: PROFILES.cup({ dp: c.d, hs: c.h, S, r: c.r, dfl: c.dfl, rd: c.rd }),
      datum: { v: "front", p: [c.h + S, c.d * 0.2], dir: [1, 0], letter: "A" },
      dims: [diam(c.h * 0.6, c.d, 1), long(0, c.h, c.d / 2, -1), ...(c.dfl ? [diam(0, c.dfl, -1)] : [])],
      notes: [`Taban iç yarıçapı R${f3(c.r)}${c.dfl ? `, flanş dibi R${f3(c.rd)}` : ""}`, `Sac kalınlığı ${f3(S)} mm`],
      extra: bored(bores, -1, -1, c.h + S + 2, "Delikler"),
      ...more,
    });
  const states = L.map((c, i) => ({
    c: { ...c, dfl: Df },
    from: c.st,
    to: (L[i + 1]?.st ?? (o.sizing || o.piercing || N)) - 1,
  }));
  const done = { d, h: o.h, r, rd: rf, dfl: Df };
  if (o.sizing) states.push({ c: done, from: o.sizing, to: (o.piercing || N) - 1, name: "Kalibre edilmiş kap" });
  if (o.box) boxPart({ q, o, sx });
  else
    states.forEach(({ c, from, to, name }, i) =>
      q.add(
        cupOf(`cup${i + 1}`, name || `${i + 1}. çekmeden sonra`, c),
        ...Array.from({ length: to - from + 1 }, (_, j) => from + j).flatMap((i0) =>
          at(all(i0), (w) => downwards([...w, z.strip])),
        ),
      ),
    );
  if (o.piercing && !o.box)
    q.add(cupOf("cupp", "Delinmiş kap", done, punches), ...at(all(o.piercing), (w) => downwards([...w, z.strip])));
  if (!o.box)
    q.add(
      cupOf("part", "Bitmiş parça", pinch ? { ...done, h: pinch.h, dfl: 0 } : { ...done, dfl: o.dfl }, punches, {
        std: "Ürün",
      }),
      ...at(all(N), (w) => downwards([...w, pinch ? neat(z.strip - (o.h - pinch.h)) : neat(z.sheet - 1)])),
    );
  if (pinch)
    q.add(
      cupOf("scrap", "Bantta kalan halka", { ...done, h: 1 }, [], {
        prof: PROFILES.scrap({ S, rd: rf, bore, pinch: { d: neat(bore - 2 * pinch.c), tail: 0, dfl: Df } }),
        dims: [diam(0, Df, -1)],
      }),
      ...at(all(N), (w) => downwards([...w, z.strip])),
    );

  // ---------- what cuts and draws ----------
  const heads = []; // { x, y, d: of the body, head }
  const hang = (part, L0, dd, head) => {
    heads.push(...L0.map((c) => ({ ...c, d: dd, head })));
    q.add(part, ...at(L0, (c) => downwards([...c, z.back])));
  };
  const slim = (key, name, dd, sh, reach, tip, L0) =>
    hang(
      SHARP(
        turned({
          key,
          name,
          text: steel,
          notes: [`Sertleştirme: ${hard}, baş 45 HRC`, "Kesme kenarı keskin, uç yüzü taşlanmış"],
          tip: sh > dd ? 2 : 1,
          S: [
            { L: HEAD, d: neat(sh + 3) },
            ...(sh > dd
              ? [
                  { L: neat(reach - HEAD - tip), d: sh, fit: "m6" },
                  { L: tip, d: dd, dia: `Ø${f3(dd)}`, fit: "h6" },
                ]
              : [{ L: neat(reach - HEAD), d: dd, dia: `Ø${f3(dd)}`, fit: "h6" }]),
          ],
        }),
      ),
      L0,
      sh,
      neat(sh + 3),
    );
  const reach = (deep) => neat(z.back - z.sheet + deep); // from the back of the punches to `deep` under the top of the die
  slim("piercep", `Delme zımbası Ø${dp}, arama deliği`, dp, dp + 2, reach(1), neat(S + 5), holes0);
  punches.forEach((c, i) => {
    const sh = c.sh;
    slim(
      `pierce${i + 1}`,
      c.rim ? `Delme zımbası Ø${f3(c.d)}, flanş` : `Delme zımbası Ø${f3(c.d)}, taban`,
      c.d,
      sh,
      reach((c.rim ? 0 : o.h) + 1),
      neat(S + 4),
      all(o.piercing).map((w) => ({ x: neat(w.x + c.x), y: neat(w.y + c.y) })),
    );
  });
  const vent = (dd) => (dd < 20 ? 3 : dd < 40 ? 4 : 6);
  const crossed = (x, dd) => (m, b) =>
    m.add("side", "extrude", "Yan hava deliği", {
      sketch: m.sketch("sidesk", "Yan hava deliği taslağı", XY(-dd), [circle("c", [x, 0], vent(dd) / 2)]),
      op: "cut",
      h: 2 * dd,
      flip: 1,
      target: b,
    });
  const solid = o.box ? boxPunches({ q, o, sx, steel, hard, reach }) : []; // { st, loop, room: around it in the sprung plate }
  (o.box ? [] : L).forEach((c, i) => {
    const Lp = neat(z.back - z.strip + c.h);
    const top = neat(a1 + Math.min(8, Op / 2));
    hang(
      turnedOf({
        key: `draw${i + 1}`,
        name: `Çekme zımbası ${i + 1}`,
        text: steel,
        R: c.d / 2 + 2,
        prof: punchProfile({ D: c.d, d: c.d, L: Lp, r: c.r, vent: vent(c.d), top }),
        round: [Lp * 0.8, c.d],
        dims: [
          diam(Lp - c.r, c.d, 1, { tol: { t: "dev", up: 0, lo: -0.02 }, text: f3(c.d) }),
          diam(0, c.d + 4, -1),
          long(0, Lp, c.d / 2 + 2, 1, { tol: "±0,02" }),
          long(0, HEAD, -c.d / 2 - 2, -1),
        ],
        notes: [
          `Uç yarıçapı R${f3(c.r)}, parlatılacak`,
          `Hava deliği Ø${vent(c.d)}, tutucu plakanın altından yana açılır`,
          `Sertleştirme: ${hard}, sonra taşlama`,
        ],
        extra: crossed(top, c.d),
      }),
      all(c.st),
      c.d,
      c.d + 4,
    );
  });
  const stepped = ({ key, name, D: Db, A, d: dn, L: Lp, r: rn, f, st, notes, cut }) =>
    hang(
      turnedOf({
        key,
        name,
        text: steel,
        R: Db / 2 + 2,
        prof: punchProfile({ D: Db, A, d: dn, L: Lp, r: rn, f }),
        round: [A * 0.8, Db],
        dims: [
          diam(A * 0.6, Db, 1, { tol: { t: "dev", up: 0, lo: cut ? -0.01 : -0.02 }, text: f3(Db) }),
          diam(Lp - rn, dn, 1),
          long(0, A, Db / 2 + 2, 1, { tol: "±0,01" }),
          long(0, Lp, -Db / 2 - 2, -1, { tol: "±0,02" }),
        ],
        notes: [...notes, `Sertleştirme: ${hard}, sonra taşlama`],
      }),
      all(st),
      Db,
      neat(Db + 4),
    );
  const sizeD = neat(Math.min(d + 2 * (S + rf) + 4 * Math.max(1, S), Df - 0.5));
  if (o.sizing && !o.box)
    stepped({
      key: "drawk",
      name: "Kalibre zımbası",
      D: sizeD,
      A: neat(z.back - z.strip),
      d,
      L: neat(z.back - z.strip + o.h),
      r,
      f: rf + S,
      st: o.sizing,
      notes: [`Uç R${f3(r)}, omuz dibi R${f3(rf + S)}: kabın yarıçaplarını son ölçüsüne basar`],
    });
  const endD = neat(pinch ? bore - 2 * pinch.c : o.dfl - 2 * clear);
  const endA = pinch ? neat(z.back - z.strip + o.h - pinch.h) : reach(1);
  const noseL = pinch ? pinch.h : Math.min(o.h, Math.max(6, 0.6 * o.h));
  if (!o.box)
    stepped({
      key: "blank",
      name: pinch ? "Ayırma zımbası, kıstırmalı" : "Ayırma zımbası",
      D: endD,
      A: endA,
      d: neat(pinch ? d : d - 0.2),
      L: neat(endA + noseL),
      r: pinch ? r : Math.min(3, d / 8),
      f: 0,
      st: N,
      cut: true,
      notes: [
        pinch ? "Omuz köşesi keser: pahsız ve keskin, Ra 0,2" : "Burnu kabı ortalar, omuz köşesi keser",
        ...(pinch ? [] : ["Omuz dibi sacın yuvarlağına değmeyecek kadar boşaltılacak"]),
      ],
    });
  const slotPunch = (key, name, L0, st) => {
    const loop = L0;
    const P = points(loop, 4);
    const b = boxOfPts(P);
    const l = reach(1);
    q.add(
      block({
        key,
        name,
        text: steel,
        T: l,
        P,
        cut: (b[0] + b[2]) / 2,
        build: (m) =>
          m.add("body", "extrude", name, {
            sketch: m.sketch("sk", `${name} taslağı`, XY(0), entities(loop, "o")),
            op: "new",
            h: l,
          }),
        dims: sized(P)(0, { t: "dev", up: 0, lo: -0.01 }),
        notes: [
          `Halka dilimi, ${f3(ws)} mm geniş; profil 2B çizimden aktarılıp tel erozyonla kesilecek`,
          `Sertleştirme: ${hard}, sonra taşlama`,
          "Üst uç yumuşatılıp tutucu plakaya perçinlenir, birlikte taşlanır",
        ],
      }),
      ...rows.flatMap((y) => [
        place([sx(st), y, neat(z.back - l)]),
        place([sx(st), y, neat(z.back - l)], [-1, 0, 0], [0, -1, 0]),
      ]),
    );
  };
  slotPunch("slotin", "İç kesik zımbası", inner[0], 1);
  slotPunch("slotout", "Dış kesik zımbası", outer[0], 2);

  // ---------- the sprung plate ----------
  const sleeves = hollow
    ? L.slice(1).map((c, i) => {
        const u = neat(L[i].d - 0.3);
        return {
          key: `sleeve${i + 2}`,
          st: c.st,
          u,
          b: neat(c.d + 0.2),
          r: Math.min(L[i].r, neat((u - c.d - 0.2) / 2 - 0.5)),
          n: i + 2,
        };
      })
    : [];
  sleeves.forEach((w) =>
    q.add(
      turnedOf({
        key: w.key,
        name: `Pot bileziği ${w.n}`,
        text: "1.2842, 58 HRC",
        R: w.u / 2 + 3,
        prof: [
          P0(0, w.b / 2),
          bend([0, w.u / 2 - w.r], [w.r, w.u / 2 - w.r], w.r, PI / 2, PI),
          P0(w.r, w.u / 2),
          P0(hollowBy - 4, w.u / 2),
          P0(hollowBy - 4, w.u / 2 + 3),
          P0(hollowBy, w.u / 2 + 3),
          P0(hollowBy, w.u / 2),
          P0(ts, w.u / 2),
          P0(ts, w.b / 2),
        ],
        round: [hollowBy * 0.4, w.u],
        datum: { v: "front", p: [ts, w.u * 0.45], dir: [1, 0], letter: "A" },
        dims: [
          diam(ts, w.u, 1, { tol: "r6" }),
          diam(ts * 0.5, w.b, -1),
          long(0, hollowBy, w.u / 2 + 3, 1, { tol: "±0,01" }),
          long(0, ts, -w.u / 2, -1),
        ],
        notes: [
          `Gelen kabın içine girer, tabanını halkaya bastırır; burun yarıçapı R${f3(w.r)}, parlatılacak`,
          "Baskı plakasına sıkı geçer, omzu cebin tavanına dayanır",
          "Sertleştirme: 58 HRC, sonra taşlama",
        ],
      }),
      ...at(all(w.st), (c) => upwards([...c, z.strip])),
    ),
  );
  const openings = [
    ...(o.box ? [] : all(L[0].st).map((c) => ({ ...c, d: neat(L[0].d + 0.2) }))),
    ...sleeves.flatMap((w) => all(w.st).map((c) => ({ ...c, d: w.u, fit: "H7" }))),
    ...(o.sizing && !o.box ? all(o.sizing).map((c) => ({ ...c, d: neat(sizeD + 0.2) })) : []),
    ...(o.box ? [] : all(N).map((c) => ({ ...c, d: neat(endD + 0.1) }))),
    ...heads.filter((c) => c.head === neat(c.d + 3)).map((c) => ({ x: c.x, y: c.y, d: neat(c.d + 0.1) })),
  ];
  const [sd, st, sh] = pad.screw;
  const cave =
    hollow &&
    box4(
      neat((hollow[0] - 0.5) * p + dx),
      -rows.at(-1) - Ro - 0.5,
      neat((hollow[1] + 0.5) * p + dx),
      rows.at(-1) + Ro + 0.5,
    );
  const gripDeep = neat(0.6 + PIN.cap + 1);
  q.add(
    platePart({
      key: "stripper",
      name: "Baskı plakası, yaylı",
      text: "1.2842, 54 HRC",
      mat: STEEL,
      t: ts,
      tolT: "±0,02",
      P: box,
      loc: "±0,02",
      pos: "0,03",
      cutX: sx(L[0].st),
      holes: [
        ...spots.map((c) => ({ ...c, d: neat(st * 0.85), text: `M${st}` })),
        ...openings,
        ...pilots.map((c) => ({ ...c, d: dp, fit: "H7" })),
      ],
      notes: [
        `Kesik zımbalarının çevresinde 0,05 mm boşluk; arama pimleri üstten ${KEEP.text} tapayla tutulur (Ø${f3(KEEP.d)}, derinlik 11)`,
        ...(hollow
          ? [
              `${hollow[0] + 1}. istasyondan ${hollow[1] + 1}. istasyona kadar alttan ${hollowBy} mm derin cep: gelen kaplar burada yüksekte durur`,
            ]
          : []),
        `Kaldırma pimlerinin başı için alttan Ø${PIN.d + 1}, derinlik ${f3(gripDeep)}`,
        `İlk çekmede plaka taşıyıcıya oturur; açınımın üstünde 0,1·S = ${f3(0.1 * S)} mm boşluk taşlanacak, denemede ayarlanacak`,
      ],
      extra: (m, b) => {
        if (cave)
          sink(
            m,
            b,
            "cave",
            "Gelen kapların cebi",
            [cave.map((c, i, Q) => ({ t: "line", p1: c, p2: Q[(i + 1) % 4] }))],
            0,
            hollowBy,
            0,
          );
        sink(m, b, "win", "Zımba geçişleri", cuts, 0, ts, 0.05);
        solid.forEach((w, i) => sink(m, b, "pass" + i, "Zımba geçişi", [w.loop], 0, ts, w.room));
        sinkRound(
          m,
          b,
          "heads",
          "Kaldırma pimi başları",
          grips.map((c) => ({ ...c, d: PIN.d + 1 })),
          0,
          gripDeep,
        );
        sinkRound(
          m,
          b,
          "keeps",
          "Arama pimi tapaları",
          pilots.map((c) => ({ ...c, d: KEEP.d })),
          ts - 11,
          11,
        );
      },
    }),
    place([0, 0, z.strip]),
  );
  const pilotL = neat(ts - 11 + S + 4);
  q.add(
    turned({
      key: "pilot",
      name: `Arama pimi Ø${f3(dp - 0.03)}`,
      text: "1.2842, 58 HRC",
      tip: 1,
      notes: ["Uç yuvarlatılıp parlatılacak", "Baskı plakasına oturur; plaka banda basmadan deliğe girer"],
      S: [
        { L: 3, d: neat(KEEP.d - 0.1) },
        { L: neat(pilotL - 2), d: neat(dp - 0.03), dia: `Ø${f3(dp - 0.03)}`, fit: "g6" },
        {
          L: 2,
          d: dp * 0.98,
          noDia: 1,
          prof: (x) => [
            [x, (dp - 0.03) / 2],
            [x + 1.2, dp * 0.36],
            [x + 2, dp * 0.15],
          ],
        },
      ],
    }),
    ...at(pilots, (c) => downwards([...c, neat(z.strip + ts - KEEP.h)])),
  );
  q.add(
    cylPart("pilotplug", `Arama pimi tapası ${KEEP.text}×${KEEP.h}`, KEEP.d, KEEP.h, {
      mat: STEEL,
      text: "Çelik 45H",
      std: "ISO 4026",
    }),
    ...at(pilots, (c) => upwards([...c, neat(z.strip + ts - KEEP.h)])),
  );
  q.add(springPart("spring", "Baskı yayı", pad), ...at(spots, (c) => upwards([...c, z.strip + ts])));
  const sL = neat(z.top + o.up0 + T - z.strip - ts);
  q.add(shoulderScrew(pad.screw, sL), ...at(spots, (c) => downwards([...c, z.strip + ts + sL])));

  // ---------- holder, backing plate, shoes ----------
  const pinHoles = dowels.map((c) => ({ ...c, d: ds, fit: "H7" }));
  const shoulder = spots.map((c) => ({ ...c, d: sd + 0.5 }));
  q.add(
    platePart({
      key: "holder",
      name: "Zımba tutucu plaka",
      text: "C45",
      mat: "C45 çelik",
      t: a1,
      P: box,
      loc: "±0,01",
      pos: "0,02",
      cutX: sx(L[0].st),
      holes: [
        ...bolts.map((c) => ({ ...c, d: tap, text: `M${ds}` })),
        ...pinHoles,
        ...shoulder,
        ...heads.map((c) => ({ x: c.x, y: c.y, d: c.d, fit: "H7", text: `Ø${f3(c.d)}` })),
      ],
      notes: [
        `Zımba başı yuvaları derinlik ${HEAD}; üst yüz zımbalarla birlikte taşlanacak`,
        ...(ps > 0 ? [`Yay yuvaları alttan Ø${f3(pad.D + 1)}, derinlik ${f3(ps)}`] : []),
      ],
      extra: (m, b) => {
        sink(m, b, "seat", "Kesik zımbası yuvaları", cuts, 0, a1, 0);
        sink(
          m,
          b,
          "seats",
          "Zımba yuvaları",
          solid.map((w) => w.loop),
          0,
          a1,
          0,
        );
        sink(
          m,
          b,
          "seatheads",
          "Baş yuvaları",
          solid.map((w) => w.loop),
          a1 - HEAD,
          HEAD,
          2.2,
        );
        sinkRound(
          m,
          b,
          "hd",
          "Baş yuvaları",
          heads.map((c) => ({ x: c.x, y: c.y, d: neat(c.head + 0.4) })),
          a1 - HEAD,
          HEAD,
        );
        if (ps > 0)
          sinkRound(
            m,
            b,
            "pockets",
            "Yay yuvaları",
            spots.map((c) => ({ ...c, d: pad.D + 1 })),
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
      name: "Sertleştirilmiş ara plaka",
      mat: STEEL,
      text: "1.2842, 56 HRC",
      t: tb,
      tolT: "±0,02",
      P: box,
      holes: [...bolts.map((c) => ({ ...c, d: ds + 1 })), ...pinHoles, ...shoulder],
      notes: ["İki yüzü paralel taşlanacak"],
    }),
    place([0, 0, z.back]),
  );
  const slugs = [
    ...round0.map((c) => ({ ...c, d: Math.ceil(dp + 2 * clear + 2 * rel + 1) })),
    ...punches.flatMap((c) =>
      all(o.piercing).map((w) => ({
        x: neat(w.x + c.x),
        y: neat(w.y + c.y),
        d: Math.ceil(c.d + 2 * clear + 2 * rel + 1),
      })),
    ),
    ...(o.box ? [] : all(N).map((c) => ({ ...c, d: Math.ceil(endBore + 2.5) }))),
  ];
  const { dims } = frame(q, {
    ...o,
    z,
    tb,
    X,
    Y,
    lower,
    lowPins: dowels,
    upper: bolts,
    upPins: dowels,
    bx: [-X, X],
    by: Y,
    xm: neat(o.cop + dx),
    base: {
      holes: [...slugs, ...plugs.map((c) => ({ x: c.x, y: c.y, d: PLUG.d, text: PLUG.text }))],
      extra: (m, b) => {
        sink(m, b, "drop", "Düşürme boşluğu", wider(cuts, clear + rel + 0.3), 0, t1, clear + rel + 0.3);
        sink(m, b, "fall", "Parçanın düştüğü yer", own.through, 0, t1, 1.25);
      },
      notes: ["Düşürme boşlukları dişi plakadakinden büyük"],
    },
    lid: {
      holes: spots.map((c) => ({
        ...c,
        d: sd + 0.5,
        text: `Ø${f3(sd + 0.5)}, havşa Ø${sh + 1} derinlik ${f3(t2 - o.up0)}`,
      })),
      extra: (m, b) =>
        sinkRound(
          m,
          b,
          "sheads",
          "Dayamalı cıvata yuvaları",
          spots.map((c) => ({ ...c, d: sh + 1 })),
          o.up0,
          t2 - o.up0,
        ),
    },
    shankNote: "Bağlama sapı basınç merkezinde",
  });
  const whole = [
    ...WHOLE,
    "shoulder",
    ...q.parts
      .map((c) => c.key)
      .filter((k) => /^(pierce|pilot|draw|blank|slot|eject|grip|plug|ring.s$|liftspring|spring)/.test(k)),
  ];
  const cutAll = [...SECTION.cut.slice(0, 1), rows[0], ...SECTION.cut.slice(2)];
  q.asm = asmSpec(q, {
    whole,
    views: [{ ...SECTION, cut: cutAll, whole }, { ...LEFT, hidden: false }, { ...ISO }],
    dims,
    notes: [
      "Kalıp kapalı konumda gösterildi",
      "Besleme yönü soldan sağa",
      `Kalıp açılınca kılavuzlu pimler bandı ${rise} mm kaldırır; iticiler kapları halkalardan çıkarır, sonra bant bir adım sürülür`,
      `Açıkken baskı plakası ${f3(T)} mm aşağıdadır; önce arama pimleri, sonra baskı plakası, sonra çekme zımbaları, en son kesen zımbalar banda ulaşır`,
      `Çekme boşluğu bir yanda ${f3(Sp)} mm, kesme boşluğu ${f3(clear)} mm`,
      "Biten kap son istasyonda aşağı düşer; taşıyıcı şerit kalıptan çıkınca kesilir",
      "Sütun çapları farklıdır; üstlük ters takılamaz",
      ...GENERAL.slice(0, 1),
    ],
    table: [
      ["Toplam kuvvet", `${Math.round(o.F0 / 1000)} kN`],
      ["Pres", `${press} kN`],
      ["Kapalı yükseklik", `${f3(z.end)} mm`],
      ["Bant / adım", `${f3(o.B)} × ${f3(S)} / ${f3(p)} mm`],
    ],
  });
  return q;
}
