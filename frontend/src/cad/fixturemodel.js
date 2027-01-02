// The parts of a fixture and where they stand, from the answer of fixture.js: carved vise jaws, a nest plate with its clamps, two halves on the table for large parts, or jaws for a
// chuck. The underside of the fixture is at 0, the part lies in it as it is machined; x is the way the jaws close.
import { asmSpec, place, set } from "./machasm";
import { circle } from "./machmodel";
import { GENERAL, ISO, LEFT, SECTION, box4, cylPart, platePart } from "./machparts";
import { capScrew, downwards, sink, sinkRound, upwards } from "./diemodel";
import { across } from "./dieframe";
import { boxOfPts, moved, points } from "./dieshape";
import { drawn } from "./forgemodel";
import { CAPS } from "./diecalc";

const PI = Math.PI, neat = (v) => +v.toFixed(4), f3 = (v) => String(+v.toFixed(3)).replace(".", ",");
const DEEP = 6; // room under the openings of the part
const NUT = { 8: [13, 6.8], 10: [16, 8.4], 12: [18, 10.8], 16: [24, 14.8], 20: [30, 18] };
const BASE = 26; // height of the jaws of the chuck itself
const ring = (P, id) => P.map((p, i) => ({ id: `${id}${i}`, t: "line", type: "line", p1: p, p2: P[(i + 1) % P.length] })), spun = (P, a) => P.map(([x, y]) => { const t = (a * PI) / 180; return [neat(x * Math.cos(t) - y * Math.sin(t)), neat(x * Math.sin(t) + y * Math.cos(t))]; });
const meets = (L, P) => { const a = boxOfPts(points(L, 5)), b = boxOfPts(P); return a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1]; };

export function fixture(o) {
  const q = set("Bağlama kalıbı"), { part: p, foot, high, h, jaw, ds } = o, whole = [], [mat, text] = jaw, cap = CAPS[ds];
  const own = { loc: "±0,02", pos: "0,02" }, notes = ["Yuvanın profili 3B modelden işlenir; parçayla çepeçevre 0,05 mm boşluk bırakılır", "Yuva köşelerinde freze yarıçapı için boşaltma vardır; en çok Ø6 mm parmak freze", "Yuva, aparat tezgahta sıkılı durumdayken son ölçüye işlenir"];
  // the opening for the part, and room for tools that come out below it
  const carve = (m, b, P, turn = (L) => L) => {
    sink(m, b, "nest", "Parça yuvası", p.own.map(turn), foot, h);
    const F = p.free.map(turn).filter((L) => meets(L, P));
    if (F.length) sink(m, b, "free", "Takım boşluğu", F, foot - DEEP, DEEP);
  };
  const level = [{ v: "side", k: "h", a: [foot, 0], b: [high, 0], side: 1, tol: "+0,1/0" }];
  let wide, tall;
  if (o.k === "soft") {
    const { L, depth, gap, at, screws } = o, half = L / 2;
    for (const [key, name, s] of [["fixed", "Sabit yumuşak çene", -1], ["moving", "Hareketli yumuşak çene", 1]]) {
      const P = s < 0 ? box4(neat(-gap / 2 - depth), -half, -gap / 2, half) : box4(gap / 2, -half, neat(gap / 2 + depth), half), b0 = s < 0 ? -gap / 2 : gap / 2, back = 16;
      const B = boxOfPts(p.own.flatMap((l) => points(l, 5)));
      q.add(platePart({
        key, name, mat, text, t: high, P, ...own, tolT: "±0,05", top: 0.05, cutX: neat(s * (gap / 2 + depth / 2)),
        dims: [...level.map((d) => ({ ...d, a: [foot, half], b: [high, half] })), { v: "front", k: "v", a: [b0, B[1]], b: [b0, B[3]], side: -s },
          ...screws.map((y, i) => ({ v: "side", k: "v", a: [at, i ? 0 : -half], b: [at, i ? y : y], side: -1 })).slice(0, 1), { v: "side", k: "v", a: [at, screws[0]], b: [at, screws[1]], side: -1, tol: "±0,1" }, { v: "side", k: "h", a: [0, screws[0]], b: [at, screws[0]], side: -1 }],
        notes: [...notes, `Arkaya 2×Ø${ds + 1} delik, içten havşa Ø${f3(cap[0] + 2)}; delik aralığı ve yüksekliği mengenenizin ağzına göre düzeltilmeli`],
        extra: (m, b) => {
          carve(m, b, P);
          const from = s < 0 ? neat(-gap / 2 - depth) : neat(gap / 2), head = s < 0 ? neat(from + back) : from, C = (d) => screws.map((y) => ({ y, z: at, d }));
          across(m, b, "bolts", "Cıvata delikleri", from, C(ds + 1), depth);
          across(m, b, "heads", "Cıvata başı yuvaları", head, C(cap[0] + 2), neat(depth - back));
        },
      }), place([0, 0, 0]));
      whole.push("bolt");
    }
    const x = neat(gap / 2 + depth - 16);
    q.add(capScrew("bolt", ds, 35, cap), ...screws.flatMap((y) => [place([x, y, at]), place([-x, y, at], [-1, 0, 0], [0, -1, 0])]));
    wide = [-(gap / 2 + depth), gap / 2 + depth]; tall = half;
  } else if (o.k === "frame") {
    const { L, depth, gap, x, ys, side } = o, half = L / 2, pins = [ys[0] + 28, ys[ys.length - 1] - 28].filter((y, i, A) => !i || Math.abs(y - A[0]) > 12);
    for (const [key, name, s] of [["fixed", "Sabit yarım", -1], ["moving", "Hareketli yarım", 1]]) {
      const P = s < 0 ? box4(neat(-gap / 2 - depth), -half, -gap / 2, half) : box4(gap / 2, -half, neat(gap / 2 + depth), half), d = s < 0 ? ds + 1 : ds + 4, head = cap[0] + (s < 0 ? 2 : 6);
      q.add(platePart({
        key, name, mat, text, t: high, P, ...own, tolT: "±0,05", cutX: neat(s * x),
        holes: [...ys.map((y) => ({ x: neat(s * x), y, d, text: `Ø${d}, üstten havşa Ø${f3(head)} derinlik ${f3(cap[1] + 2)}` })), ...(s < 0 ? pins.map((y) => ({ x: neat(-x), y, d: 10, fit: "H7" })) : [])],
        dims: level.map((l) => ({ ...l, a: [foot, half], b: [high, half] })),
        notes: [...notes, s < 0 ? "İki pim tabladaki yerini belirler; cıvatalar T somununa sıkılır" : "Cıvata delikleri boşlukludur: önce yandan sıkma elemanlarıyla parçaya bastırılır, sonra cıvatalar sıkılır"],
        extra: (m, b) => { carve(m, b, P); sinkRound(m, b, "heads", "Cıvata başı yuvaları", ys.map((y) => ({ x: neat(s * x), y, d: head })), neat(high - cap[1] - 2), cap[1] + 2); },
      }), place([0, 0, 0]));
    }
    q.add(capScrew("bolt", ds, Math.ceil((high - cap[1] + 15) / 5) * 5, cap), ...[-1, 1].flatMap((s) => ys.map((y) => downwards([neat(s * x), y, neat(high - cap[1] - 2)]))));
    q.add(cylPart("pin", `Pim Ø10×${Math.ceil((high + 10) / 5) * 5}`, 10, Math.ceil((high + 10) / 5) * 5, { mat: "Çelik", text: "Sert çelik", std: "ISO 8734" }), ...pins.map((y) => downwards([neat(-x), y, high])));
    const out = neat(gap / 2 + depth), t = neat(Math.min(high, 30));
    q.add(platePart({ key: "push", name: "Yandan sıkma elemanı 60×40", mat: "Çelik", text: "Hazır eleman", t, P: box4(0, -20, 60, 20), notes: ["Hazır alınır; biçimi üreticiye göre değişir"] }), ...side.map((y) => place([out, y, 0])));
    whole.push("bolt", "pin", "push"); wide = [-out, neat(out + 60)]; tall = half;
  } else if (o.k === "nest") {
    const { X, Y, bolts, pins, C, stud } = o, P = box4(-X, -Y, X, Y), tap = 0.85 * stud, into = Math.min(high - 2, 1.5 * stud + 3);
    q.add(platePart({
      key: "plate", name: "Yuvalı plaka", mat, text, t: high, P, ...own, tolT: "±0,05", cutX: 0,
      holes: [...bolts.map(([x, y]) => ({ x, y, d: ds + 1, text: `Ø${ds + 1}, havşa Ø${f3(cap[0] + 2)} derinlik ${f3(cap[1] + 1)}` })), ...pins.map(([x, y]) => ({ x, y, d: 10, fit: "H7" })), ],
      dims: level.map((d) => ({ ...d, a: [foot, Y], b: [high, Y] })),
      notes: [...notes, `Pabuç saplamaları için ${C.length}×M${stud}, derinlik ${f3(into)}; yerleri 3B modelden`, "İki pim deliği plakanın tezgah tablasındaki yerini belirler"],
      extra: (m, b) => {
        carve(m, b, P);
        sinkRound(m, b, "heads", "Cıvata başı yuvaları", bolts.map(([x, y]) => ({ x, y, d: cap[0] + 2 })), neat(high - cap[1] - 1), cap[1] + 1);
        sinkRound(m, b, "taps", "Saplama dişleri", C.map((c) => ({ x: neat(c.at[0]), y: neat(c.at[1]), d: tap })), neat(high - into), into);
      },
    }), place([0, 0, 0]));
    const [s, m0] = NUT[stud], by = new Map();
    for (const c of C) { const k = `${f3(c.r)}|${f3(c.up)}`; by.set(k, [...(by.get(k) || []), c]); }
    let n = 0;
    for (const L of by.values()) {
      const { r, up } = L[0], i = by.size > 1 ? `${++n}` : "", turn = (c, z, d = 0) => { const a = (c.a * PI) / 180, u = [Math.cos(a), Math.sin(a), 0]; return place([neat(c.x + u[0] * d), neat(c.y + u[1] * d), neat(z)], u, [-u[1], u[0], 0]); }, long = neat(2 * r + 36), room = Math.max(24, stud + 10);
      q.add(platePart({ key: `strap${i}`, name: `Pabuç ${f3(long)}×${room}×14`, mat: "C45 çelik", text: "C45", t: 14, P: box4(-r, -room / 2, neat(r + 36), room / 2), holes: [{ x: neat(r + 14), y: 0, d: stud + 1 }], notes: ["Basan uç R3 yuvarlatılır; bitmiş yüze basarsa altına bakır ya da POM konur"] }), ...L.map((c) => turn(c, high + up)));
      q.add(platePart({ key: `heel${i}`, name: `Topuk desteği ${f3(up)} mm`, mat: "C45 çelik", text: "C45", t: up, P: box4(-5, -10, 5, 10), notes: [] }), ...L.map((c) => turn(c, high, r + 31)));
      const len = Math.ceil((into - 1 + up + 14 + m0 + 4) / 5) * 5;
      q.add(cylPart(`stud${i}`, `Saplama M${stud}×${len}`, stud, len, { mat: "Çelik", text: "Çelik 8.8", std: "DIN 939" }), ...L.map((c) => upwards([neat(c.at[0]), neat(c.at[1]), neat(high - into + 1)])));
      q.add({ key: "nut", name: `Somun M${stud}`, mat: "Çelik", text: "Çelik 8", std: "ISO 4032", build: (m) => m.add("body", "extrude", `Somun M${stud}`, { sketch: m.sketch("sk", "Somun taslağı", { std: "XY", d: 0 }, [...Array.from({ length: 6 }, (_, j) => { const at = (t) => [neat((s / Math.sqrt(3)) * Math.cos((t * PI) / 3)), neat((s / Math.sqrt(3)) * Math.sin((t * PI) / 3))]; return { id: `h${j}`, t: "line", type: "line", p1: at(j), p2: at((j + 1) % 6) }; }), circle("c", [0, 0], stud / 2 + 0.02)]), op: "new", h: m0 }) }, ...L.map((c) => place([neat(c.at[0]), neat(c.at[1]), neat(high + up + 14)])));
      whole.push(`stud${i}`, "nut");
    }
    q.add(capScrew("bolt", ds, Math.ceil((high - cap[1] + 15) / 5) * 5, cap), ...bolts.map(([x, y]) => downwards([x, y, neat(high - cap[1] - 1)])));
    q.add(cylPart("pin", `Pim Ø10×${Math.ceil((high + 10) / 5) * 5}`, 10, Math.ceil((high + 10) / 5) * 5, { mat: "Çelik", text: "Sert çelik", std: "ISO 8734" }), ...pins.map(([x, y]) => downwards([x, y, high])));
    whole.push("bolt", "pin"); wide = [-X, X]; tall = Y;
  } else {
    const { P, screws, R1 } = o, pie = o.k === "pie", under = 14, one = (key, name, i, ...to) => {
      const back = (L) => (pie ? moved(L, -(120 * i + 90)) : L);
      q.add(platePart({
        key, name, mat, text, t: high, P, ...own, tolT: "±0,05", cutX: screws[0],
        holes: screws.map((x) => ({ x, y: 0, d: ds + 1, text: `Ø${ds + 1}, üstten havşa Ø${f3(cap[0] + 2)}, altta ${under} mm et` })),
        notes: [...notes.slice(0, 2), "Yuva, ayaklar aynada halkaya karşı sıkılıyken son ölçüye tornalanır ya da frezelenir", "Delik aralığı ve alttaki tırtıl aynanızın ayağına göre düzeltilmeli"],
        extra: (m, b) => { carve(m, b, P, back); sinkRound(m, b, "heads", "Cıvata başı yuvaları", screws.map((x) => ({ x, y: 0, d: cap[0] + 2 })), under, neat(high - under)); },
      }), ...to);
    };
    const spin = (i) => { const a = ((120 * i + 90) * PI) / 180, u = [Math.cos(a), Math.sin(a), 0]; return [u, [-u[1], u[0], 0]]; };
    if (pie) [0, 1, 2].forEach((i) => one(`jaw${i + 1}`, `Geniş ayak ${i + 1}`, i, place([0, 0, 0], ...spin(i)))); else one("jaw", "Yumuşak ayak", 0, ...[0, 1, 2].map((i) => place([0, 0, 0], ...spin(i))));
    q.add(capScrew("bolt", ds, 30, cap), ...[0, 1, 2].flatMap((i) => screws.map((x) => { const [u] = spin(i); return downwards([neat(u[0] * x), neat(u[1] * x), under]); })));
    // what the jaws are screwed to: the chuck that is there already, with its own jaws in their slots
    const r0 = +Math.max(screws[0] - 16, 11.5).toFixed(3), R0 = +Math.max((p.dc || 200) / 2, screws[1] + 16).toFixed(3), bore = +Math.min(0.26 * R0, r0 + 4).toFixed(3), slot = (x0, x1, w, i, id) => ring(spun([[x0, -w], [x1, -w], [x1, w], [x0, w]], 120 * i + 90), id);
    q.add({ key: "base", name: "Ayna ayağı (tezgahın)", mat: "Çelik", text: "Tezgahın aynası", std: "Eldeki", build: (m) => {
      const b = m.add("body", "extrude", "Ayna ayağı", { sketch: m.sketch("sk", "Ayak taslağı", { std: "XY", d: -BASE }, ring([[r0, -17], [R0 - 1, -17], [R0 - 1, 17], [r0, 17]], "b")), op: "new", h: BASE });
      sinkRound(m, b, "taps", "Cıvata dişleri", screws.map((x) => ({ x, y: 0, d: ds })), -20, 20);
    } }, ...[0, 1, 2].map((i) => place([0, 0, 0], ...spin(i))));
    q.add({ key: "chuck", name: `Torna aynası Ø${f3(2 * R0)} (tezgahın)`, mat: "Çelik", text: "Tezgahın aynası", std: "Eldeki", build: (m) => {
      const b = m.add("body", "extrude", "Ayna gövdesi", { sketch: m.sketch("sk", "Gövde taslağı", { std: "XY", d: -70 }, [circle("o", [0, 0], R0), circle("i", [0, 0], bore)]), op: "new", h: 68 });
      [0, 1, 2].forEach((i) => m.add(`slot${i}`, "extrude", "Ayak kanalı", { sketch: m.sketch(`slotsk${i}`, "Kanal taslağı", { std: "XY", d: -BASE }, slot(bore / 2, R0 + 5, 17.1, i, `s${i}`)), op: "cut", h: BASE, flip: 1, target: b }));
    } }, place([0, 0, 0]));
    whole.push("bolt", "base", "chuck"); wide = [-R1, R1]; tall = R1;
  }
  q.add({ key: "part", name: p.name || "Parça", mat: o.mat || "Çelik", text: "İşlenecek parça", std: "Ürün", build: (m) => drawn(m, p) }, place([0, 0, foot]));
  const top = foot + o.H;
  q.asm = asmSpec(q, {
    whole, views: [{ ...SECTION, whole }, { ...LEFT, hidden: false }, ISO],
    dims: [{ v: "front", k: "h", a: [wide[0], 0], b: [wide[1], 0], side: -1 }, { v: "front", k: "v", a: [wide[1], 0], b: [wide[1], high], side: 1 }, { v: "front", k: "v", a: [wide[0], 0], b: [0, top], side: -1 }, { v: "left", k: "h", a: [-tall, 0], b: [tall, 0], side: -1 }],
    notes: [...GENERAL.slice(0, 1), `Parça sıfırı yuvanın ortasından X ${f3(p.zero[0])}, Y ${f3(p.zero[1])}; aparatın altından Z ${f3(p.zero[2] + foot)} mm`, "Yuvayı ve oturma yüzünü her parçadan önce talaştan temizleyin"],
    table: [["Gereken sıkma kuvveti", `${f3(+(o.N / 1000).toFixed(1))} kN`], ["Yuva derinliği", `${f3(h)} mm`], ["Aparat yüksekliği", `${f3(high)} mm`]],
  });
  return q;
}
