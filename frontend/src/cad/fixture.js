// Clamping: how hard a tool pushes, how hard the part must be held for it, and the jaws or the plate that are made for a part ("Bağlama
// Kalıbı"). backend/cam/hold.py says how a part can be held and reads its outline; fixturemodel.js builds the fixture from `out`.
// The values are a rough check: forces from the specific cutting force (Kienzle), friction, and the tipping of the part.
import { autoValues, cutClass, opName, OPS } from "./cam";
import { need, num, roundUp, say, sel } from "./machfields";
import { boxOfPts, circleLoop, points } from "./dieshape";

const PI = Math.PI;
export const f2 = (v) => String(+v.toFixed(2)).replace(".", ",");
// Specific cutting force of 1 mm² of chip 1 mm thick, and how it grows for thinner ones: [kc1, mc]
export const KC = {
  "Çelik": [1500, 0.22], "42CrMo4 (ıslah)": [1725, 0.24], "Paslanmaz çelik": [2150, 0.2], "Dökme demir": [1150, 0.2], "Alüminyum": [800, 0.25],
  "Pirinç": [700, 0.27], "Bakır": [700, 0.27], "Titanyum": [2110, 0.22], "Plastik": [200, 0.2],
};
const chip = (mat, h) => { const [k, m] = KC[cutClass(mat)] || KC["Çelik"]; return k * Math.max(h, 0.005) ** -m; };
export const MU = 0.19, SAFE = 2.5;

// The largest force with which an operation pushes the part, N. Milling: the teeth in the cut at their thickest chip.
export function push(op, tool, cam) {
  if (!tool || op.off || op.k === "probe") return 0;
  const auto = autoValues(op, tool, cam), v = (k, d) => { const x = +((k === "ap" && op.aps?.length ? Math.max(...op.aps) : op[k]) ?? auto[k]); return x > 0 ? x : d; }, mat = cam.mat, d = +tool.d || 10;
  if (op.k === "drill" || op.k === "tdrill") {
    const f = op.k === "tdrill" ? v("f", 0.1) : v("f", 100) / v("s", 1000);
    return (chip(mat, f / 2) * f * (op.cycle === "spot" && op.wide > 0 ? Math.min(d, op.wide) : d)) / 4; // a spot is cut by the point only
  }
  if (OPS[op.k]?.turn) {
    const f = v("f", 0.1), wide = ["groove", "fgroove", "partoff"].includes(op.k) ? +tool.w || 3 : v("ap", op.allow > 0 ? 2 : 0.4);
    return chip(mat, f) * f * wide;
  }
  const z = +tool.z || 2, fz = v("f", 100) / (v("s", 1000) * z), ap = Math.min(v("ap", 0.3), +tool.l || 1e9), side = { contour: Math.min(0.15 * d, op.skin || d), helix: 0.5 * d, engrave: d, waterline: 0.05 * d, chamfer: 0.1 * d }[op.k];
  const ae = Math.min(d, op.k === "slot" ? d : v("ae", side ?? 0.1 * d)), turn = Math.acos(1 - (2 * ae) / d), h = fz * (ae >= d / 2 ? 1 : Math.sin(turn)), teeth = Math.max(1, (z * turn) / (2 * PI));
  return chip(mat, h) * h * ap * teeth;
}
// The hardest push of a clamping: { F, op }
export const hardest = (setups, cam) => setups.flatMap((s) => s.ops).reduce((m, o) => { const F = push(o, cam.tools.find((t) => t.id === o.tool), cam); return F > m.F ? { F, op: o } : m; }, { F: 0, op: null });

// What vises, chucks, tables and studs commonly give, N; studs of class 8.8 at a third of their yield strength
export const STUDS = [[8, 36.6], [10, 58], [12, 84.3], [16, 157], [20, 245]].map(([d, A]) => [d, Math.round((A * 640) / 3)]);
export const GRIPS = { vise: 30000, soft: 30000, vise2: 60000, angle: 40000, chuck: 40000, pie: 40000, arbor: 15000, collet: 25000 }, HEEL = 17, SIDE = 12000; // SIDE: one clamp that presses from the side on the table
export const isJaw = (k) => ["vise", "soft", "vise2"].includes(k), pressed = (k) => ["side", "frame"].includes(k), isRound = (k) => ["chuck", "pie", "arbor", "collet"].includes(k), isStrap = (k) => ["clamp", "nest", "vblock"].includes(k);
// A clamp presses with this share of the pull of its stud: r is how far it reaches beyond the edge
export const lever = (r = 8) => HEEL / (r + 14 + HEEL);
// q: { k, h, w, H, area, n, C }, F: push, → { N: needed, have, p: pressure, tip }
export function holding(q, F, { S = SAFE, mu = MU, have, stud } = {}) {
  const H = Math.max(q.H || q.h, q.h || 0), over = Math.max(0, H - q.h), grip = Math.max(1, q.grip || q.h || 1);
  if (q.k === "vac") return { N: (S * F) / mu, have: 0.08 * q.area, slip: (S * F) / mu, tip: 0 };
  if (q.k === "mag") return { N: (S * F) / mu, have: 0.5 * q.area, slip: (S * F) / mu, tip: 0 };
  if (isStrap(q.k)) {
    const n = q.C?.length || 2, N = (S * F) / (2 * mu), one = Math.min(...(q.C?.length ? q.C : [{}]).map((c) => lever(c.r))), D = stud || STUDS.find(([, T]) => T * one * n >= N)?.[0] || 20, T = STUDS.find(([d]) => d === D)[1];
    return { N, have: T * one * n, slip: N, tip: 0, stud: D, pull: N / n / one, n };
  }
  const slip = isRound(q.k) ? (S * F * Math.hypot(Math.max(1, (q.R || q.w / 2) / (q.w / 2)), 0.5)) / mu : (S * F) / (2 * mu), tip = q.k === "arbor" ? 0 : (S * F * over) / (grip / 2 + mu * q.w), N = Math.max(slip, tip);
  return { N, slip, tip, have: have || (pressed(q.k) ? SIDE * (q.at?.length || 2) : GRIPS[q.k]), p: q.area ? N / q.area : 0 };
}

// ---------- the calculation ----------
// A flange Ø60 with a hub Ø36, held by its rim
export const FLANGESAMPLE = { name: "Örnek flanş", k: "soft", h: 8, foot: 32, t: 20, gap: 4, b: 125, box: [-30, -30, 30, 30], size: [60, 60, 30], r: 0, own: [circleLoop([0, 0], 60.1)], free: [], C: [], zero: [0, 0, 30], volume: 52000, prof: [[0, 0], [30, 0], [30, 12], [18, 12], [18, 30], [0, 30]] };
const HOLDERS = { soft: "Biçimli yumuşak çene", frame: "İki parçalı bağlama kalıbı", nest: "Yuvalı bağlama plakası", chuck: "Ayna için yumuşak ayak", pie: "Ayna için biçimli geniş ayak" };
export const JAWS = { al: ["Alüminyum 7075-T6", "EN AW-7075 T6"], st: ["C45 çelik", "C45"], pom: ["POM", "POM"] };
const box = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
// Places near the edge of a plate for its screws, away from the clamps and from each other
function seats([X, Y], arms, n, from) {
  const P = [], e = 14, step = 3;
  for (let x = -X + e; x <= X - e + 1e-6; x += step) P.push([x, -Y + e], [x, Y - e]);
  for (let y = -Y + e; y <= Y - e + 1e-6; y += step) P.push([-X + e, y], [X - e, y]);
  const off = (p, [a, b]) => { const d = [b[0] - a[0], b[1] - a[1]], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]) / (d[0] ** 2 + d[1] ** 2))); return Math.hypot(p[0] - a[0] - t * d[0], p[1] - a[1] - t * d[1]); };
  const ok = P.filter((p) => arms.every((q) => off(p, q) > 23)), L = [...from];
  while (L.length < from.length + n) {
    const free = ok.filter((p) => L.every((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) >= 18));
    if (!free.length) break;
    const far = (p) => (L.length ? Math.min(...L.map((q) => Math.hypot(p[0] - q[0], p[1] - q[1]))) : Math.hypot(...p));
    L.push(free.reduce((a, p) => (far(p) > far(a) + 1e-6 ? p : a)));
  }
  return L.slice(from.length).map((p) => p.map((v) => +v.toFixed(2)));
}
export const FIXTURES = {
  fixture: {
    label: "Bağlama Kalıbı", group: "kalip", icon: "Grip", title: "Bağlama Kalıbı",
    // Source: Kesme kuvveti Kienzle bağıntısı, kc1 ve mc değerleri Iscar malzeme grupları tablosu (plastik için yaygın değer); sürtünme katsayısı 0,19 ve saplamanın akmanın üçte birine kadar sıkılması Carr Lane bağlama kuvveti sayfası; yüzey basıncı sınırı, mengene ve ayna kuvveti yaygın değerlerdir
    note: "Parçanın dış biçimi çeneye ya da plakaya işlenir; parça ikinci bağlamada bitmiş yüzünden oturur. Köşelerde freze yarıçapı için boşaltma, parçanın altındaki deliklerin karşısında takım boşluğu bırakılır.",
    inputs: [
      { k: "part", l: "Bağlanacak parça", t: "part", d: FLANGESAMPLE },
      { k: "mat", l: "Parça malzemesi", t: "mat", d: "Çelik" },
      num("Re", "Akma dayanımı", "MPa", 300, { when: (v) => !v.mat }),
      num("Rm", "Çekme dayanımı", "MPa", 500, { when: (v) => !v.mat }),
      num("F", "En büyük kesme kuvveti", "N", 1000),
      num("S", "İstenen emniyet", "", SAFE),
      num("mu", "Sürtünme katsayısı", "", MU),
      num("have", "Mengene ya da aynanın kuvveti", "kN", 30, { when: (v) => !["nest", "frame"].includes(v.part.k) }),
      sel("jaw", "Aparat malzemesi", "al", [["al", "Alüminyum 7075-T6"], ["st", "C45 çelik"], ["pom", "POM"]]),
      sel("stud", "Saplama", "0", [["0", "Kuvvete göre seç"], ...STUDS.map(([d]) => [String(d), `M${d}`])], { when: (v) => v.part.k === "nest" }),
    ],
    run(v) {
      const p = v.part, warn = [];
      need(p?.own?.length && HOLDERS[p.k], "Önce CAM sekmesinde Bağlama Şekli komutuyla parçaya özel bir bağlama seçin");
      need(v.mu > 0, "Sürtünme katsayısı sıfırdan büyük olmalı");
      const [w, l, H] = p.size, per = p.own.reduce((s, L) => { const P = points(L, 4); return s + P.reduce((a, q, i) => { const n = P[(i + 1) % P.length]; return a + Math.hypot(n[0] - q[0], n[1] - q[1]); }, 0); }, 0);
      const nest = p.k === "nest", round = isRound(p.k), area = nest ? 160 * p.C.length : per * p.h * (p.k === "chuck" ? 0.3 : 0.5);
      const q = holding({ k: p.k, h: p.h, H, w: round ? 2 * p.r : w, R: Math.hypot(Math.max(-p.box[0], p.box[2]), Math.max(-p.box[1], p.box[3])), area, C: p.C }, v.F, { S: v.S, mu: v.mu, have: p.k === "frame" ? undefined : 1000 * v.have, at: p.at, stud: +v.stud || undefined });
      const press = q.N / area, most = v.Re > 0 ? v.Re / 3 : null, dig = JAWS[v.jaw], high = p.foot + p.h, out = { part: p, k: p.k, name: p.name, H, w, l, h: p.h, foot: p.foot, high, jaw: dig, N: q.N, have: q.have, stud: q.stud };
      const pocket = p.own, B = boxOfPts(pocket.flatMap((L) => points(L, 5)));
      const see = (L) => points(L, 5), rows = [];
      let polys = [], key = [["n", "Parçanın yuvası"], ["a", "Aparat"]];
      if (p.k === "soft") {
        const L = roundUp(Math.max(p.b, l + 16), 5), depth = +(w / 2 - p.gap / 2 + p.t).toFixed(3), ds = 12, ys = +(L / 2 - Math.max(20, L * 0.2)).toFixed(1);
        Object.assign(out, { L, depth, t: p.t, gap: p.gap, ds, screws: [-ys, ys], at: 11 });
        need(depth > 26, "Çene çok ince; parçanın dışında kalan eti büyütün");
        polys = [[box(-w / 2 - p.t, -L / 2, -p.gap / 2, L / 2), "a"], [box(p.gap / 2, -L / 2, w / 2 + p.t, L / 2), "a"]];
        rows.push(["Çene", `${f2(depth)}×${f2(L)}×${f2(high)}`, "mm, iki adet"], ["Mengene açıklığı", w + 2 * p.t, "mm"]);
        if (p.h < 0.15 * H) warn.push("Tutulan yükseklik parça boyuna göre az; kaba pasoları küçük tutun");
      } else if (p.k === "frame") {
        const L = roundUp(Math.max(p.b, l + 50), 5), depth = +(w / 2 - p.gap / 2 + p.t).toFixed(3), side = (p.at?.length ? p.at : [-L / 4, L / 4]).filter((y) => Math.abs(y) <= L / 2 - 15), ys = side.map((y) => +(y * (1 - 20 / L)).toFixed(1));
        Object.assign(out, { L, depth, t: p.t, gap: p.gap, ds: 12, x: +(w / 2 + p.t / 2).toFixed(3), ys, side });
        need(p.t >= 35, "Kalıbın parça dışında kalan eti cıvata için en az 35 mm olmalı");
        need(ys.length > 1, "Kalıpta cıvatalara yer kalmadı");
        polys = [[box(-w / 2 - p.t, -L / 2, -p.gap / 2, L / 2), "a"], [box(p.gap / 2, -L / 2, w / 2 + p.t, L / 2), "a"], ...side.map((y) => [box(w / 2 + p.t, y - 20, w / 2 + p.t + 60, y + 20), "e"])]; key = [...key, ["e", "Yandan sıkma elemanı"]];
        rows.push(["Kalıp yarımı", `${f2(depth)}×${f2(L)}×${f2(high)}`, "mm, iki adet"], ["Yandan sıkma elemanı", side.length, `adet, her biri en az ${f2(SIDE / 1000)} kN`]);
        if (p.h < 0.15 * H) warn.push("Tutulan yükseklik parça boyuna göre az; kaba pasoları küçük tutun");
        warn.push("Cıvata yerlerini tablanızın T kanallarının aralığına göre düzeltin");
      } else if (nest) {
        need(p.C.length > 1, "Parçayı bastıracak yer bulunamadı");
        const [X, Y] = [w / 2 + p.edge, l / 2 + p.edge].map((c) => roundUp(c, 5)), arm = (c, d) => [c.x + d * Math.cos((c.a * PI) / 180), c.y + d * Math.sin((c.a * PI) / 180)], arms = p.C.map((c) => [arm(c, 0), arm(c, c.r + 36)]);
        const bolts = seats([X, Y], arms, 4, []), pins = seats([X, Y], arms, 2, bolts);
        need(bolts.length > 1 && pins.length > 1, "Plakada bağlama cıvatalarına yer kalmadı; aparatın kenar payını büyütün");
        Object.assign(out, { X, Y, bolts, pins, ds: 12, C: p.C.map((c) => ({ ...c, at: arm(c, c.r + 14), heel: arm(c, c.r + 31), up: +(c.z - p.h).toFixed(3) })) });
        polys = [[box(-X, -Y, X, Y), "a"]]; key = [...key, ["e", "Pabuç"]];
        rows.push(["Plaka", `${f2(2 * X)}×${f2(2 * Y)}×${f2(high)}`, "mm"], ["Pabuç", p.C.length, `adet, M${q.stud} saplama`], ["Bir saplamadaki kuvvet", q.pull / 1000, `kN (en çok ${say(STUDS.find(([d]) => d === q.stud)[1] / 1000)})`, q.pull <= STUDS.find(([d]) => d === q.stud)[1]]);
      } else {
        const R1 = +(p.r + p.t).toFixed(3), wide = p.k === "pie" ? 0 : Math.max(20, Math.min(50, 1.1 * p.r)), r0 = p.k === "pie" ? 0.8 : Math.max(p.r - 6, 0.3 * p.r), fan = [-59, -30, 0, 30, 59].map((a) => [R1 * Math.cos((a * PI) / 180), R1 * Math.sin((a * PI) / 180)]), tip = (wide / 2) * Math.tan(PI / 6.2), P = (wide ? (tip <= r0 ? box(r0, -wide / 2, R1, wide / 2) : [[r0, -r0 / Math.tan(PI / 6.2)], [tip, -wide / 2], [R1, -wide / 2], [R1, wide / 2], [tip, wide / 2], [r0, r0 / Math.tan(PI / 6.2)]]) : // pointed on thin parts: three jaws share the middle
          [[r0, 0], ...fan]).map((c) => c.map((x) => +x.toFixed(3)));
        Object.assign(out, { P, R1, wide, ds: 12, screws: [+(p.r + 14).toFixed(2), +(p.r + 39).toFixed(2)] });
        const spin = (a) => P.map(([x, y]) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)]);
        polys = [0, 1, 2].map((i) => [spin(((120 * i + 90) * PI) / 180), "a"]);
        rows.push(["Ayak", `R${f2(R1)}, yükseklik ${f2(high)}`, "mm, üç adet"]);
        warn.push("Cıvata aralığı 25 mm alındı; aynanızın ayağındaki delik ve tırtıl ölçüsüne göre düzeltin");
      }
      const jaws = !nest;
      return {
        warn, out,
        figure: { title: "Üstten görünüş", label: "Bağlama aparatının üstten görünüşü", polys: [...polys, ...pocket.map((L) => [see(L), "n"]), ...(out.C || []).map((c) => { const a = (c.a * PI) / 180, u = [Math.cos(a), Math.sin(a)], s = [-u[1], u[0]], at = (d, e) => [c.x + u[0] * d + s[0] * e, c.y + u[1] * d + s[1] * e]; return [[at(-c.r, -10), at(c.r + 36, -10), at(c.r + 36, 10), at(-c.r, 10)], "e"]; })], key },
        rows: [
          ["Bağlama", HOLDERS[p.k], ""], ["Parça yuvası", `${f2(B[2] - B[0])}×${f2(B[3] - B[1])}`, `mm, derinlik ${f2(p.h)}`], ...rows,
          ["Gereken sıkma kuvveti", q.N / 1000, "kN"], [nest ? "Pabuçların verdiği" : p.k === "frame" ? "Sıkma elemanlarının verdiği" : "Eldeki kuvvet", q.have / 1000, "kN", q.have >= q.N],
          ["Yüzey basıncı", press, `MPa${most ? ` (en çok ${say(most)})` : ""}`, most ? press <= most : undefined],
        ],
        steps: [
          ["Kaymaya karşı", jaws ? (round ? "N = S·F·√((R/r)² + 0,25)/μ" : "N = S·F/(2·μ)") : "N = S·F/(2·μ)", `${say(q.slip / 1000)} kN`],
          ...(q.tip ? [["Devrilmeye karşı", "N = S·F·(H − h)/(h/2 + μ·w)", `${say(q.tip / 1000)} kN`]] : []),
          ...(nest ? [["Pabuç", "Tp = N/(n·i), i = 17/(r + 31)", `${say(q.pull / 1000)} kN`]] : []),
          ["Yüzey basıncı", "p = N/A", `${say(q.N / 1000)} kN / ${say(area)} mm² = ${say(press)} MPa`],
        ],
      };
    },
  },
};
// The first way in the list that can be used: strong enough comes first, then what leaves the most faces free. → its place, -1: none
// The ways of holding that will do, the best first, and the best of them
export const orderOf = (L, F) => { const q = L.map((h, i) => { const c = holding({ ...h, H: h.H }, F || 1, {}); return [i, h.ok, c.have >= c.N, h.cover?.length || 0]; }).filter((x) => x[1]).sort((a, b) => b[2] - a[2] || a[3] - b[3] || a[0] - b[0]); return q.map((x) => x[0]); };
export const pickOf = (L, F) => orderOf(L, F)[0] ?? -1;
export const holdText = (o) => (o.op ? `${opName(o.op)}, ${say(o.F, 3)} N` : "");
export const clashText = (c) => `takım bağlamaya çarpıyor (${c.name}, ${f2(c.deep)} mm). Bağlama yüksekliğini azaltın veya başka bağlama şekli seçin`;
export const HOLD_NAMES = { vise: "Mengene", soft: "Biçimli yumuşak çene", nest: "Yuvalı bağlama plakası", clamp: "Tabla ve pabuç", vblock: "V yatağı ve pabuç", vac: "Vakum tablası", mag: "Mıknatıslı tabla", vise2: "Çift mengene", side: "Tablaya yandan sıkma", angle: "Köşebent ve sıkma köprüsü", frame: "İki parçalı bağlama kalıbı", chuck: "Ayna, yumuşak ayak", pie: "Ayna, biçimli geniş ayak", arbor: "Genişleyen malafa", collet: "Pens" };
export const holdName = (h) => (h.raw && h.k === "chuck" ? "Torna aynası" : HOLD_NAMES[h.k]);
