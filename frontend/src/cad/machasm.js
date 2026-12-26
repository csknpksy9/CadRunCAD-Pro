// The projects of "Projelerim": which parts a calculation needs, where they stand, and what the assembly drawing says.
//   projectOf(kind, v, r) → { name, parts: [part], places: [{ key, m }], asm: spec of the assembly drawing } or null
import { at2, circle, corners, line, MODELS, outline } from "./machmodel";
import { keyFor, KEY_LENGTHS } from "./machtables";
import { roundUp, upTo } from "./machfields";
import { FRONT, GENERAL, ISO, LEFT, SECTION, TOP, beamPart, bearingPart, bearingRow, boltPart, boreUnder, box4, cylPart, discPart, drumRim, geoTol, hookPart, platePart, ropePart, ropeRim, shaftPart, veeRim } from "./machparts";

const rad = (a) => (a * Math.PI) / 180, row = (c, v, ...d) => ({ c, v, d });
// The place of a part from its origin and the directions its own axes point in
export const place = (o, X = [1, 0, 0], Y = [0, 1, 0], Z = [0, 0, 1]) => [0, 1, 2].flatMap((i) => [X[i], Y[i], Z[i], o[i]]);
const onto = (o) => place(o, [0, 1, 0], [0, 0, 1], [1, 0, 0]); // a plate stood up: its thickness along X
const upright = (o, X = [0, 0, 1]) => (X[2] ? place(o, X, [0, 1, 0], [-1, 0, 0]) : place(o)), across = (o) => place(o, [0, 1, 0], [-1, 0, 0]); // a turned part along Z, along Y
const set = (name) => { const parts = [], places = [], q = { name, parts, places, add: (p, ...m) => { if (!parts.some((x) => x.key === p.key)) parts.push(p); m.forEach((x) => places.push({ key: p.key, m: x })); return p; } }; return q; };
const seat = (d, L, o) => ({ L, d, r: 0, fit: "", key: 0, ...o });

// ---------- hoisting ----------
// Drum, its shaft, bearings and the two plates that carry them; axis along X through (0, y, z)
function drumSet(q, D, [y, z], { base = true, foot } = {}) {
  const { d, Dt, p, zt, a, gap, L, wall } = D, ds = D.shaft, plain = D.plain || zt * a > 60, crest = D.plain ? Dt : Dt - 0.25 * d, inner = Dt - (D.plain ? 0 : d) - 2 * wall, Df = roundUp(D.Df || Dt + 5 * d, 5), tf = Math.max(12, roundUp(wall, 2)), dh = roundUp(1.7 * ds, 5), hub = Math.max(roundUp(0.45 * ds, 5), 15), W = L + 2 * tf + 2 * hub, x0 = -W / 2;
  const groups = plain ? [] : a === 2 ? [[0, zt], [zt * p + gap, zt]] : [[0, zt]], h0 = [[hub + tf, inner / 2], [hub + tf + L, inner / 2], [hub + tf + L, dh / 2], [hub + tf, dh / 2]];
  q.add(discPart({ key: "drum", name: "Tambur", keyed: true, bore: [{ L: W, d: ds, fit: "H7" }], hollow: [h0],
    S: [{ L: hub, d: dh }, { L: tf, d: Df }, { L, d: crest, exact: 1, tolL: "±0,5", ...(groups.length ? { prof: drumRim(d, Dt, p, groups, L) } : {}) }, { L: tf, d: Df }, { L: hub, d: dh }],
    dims: [{ v: "front", k: "v", a: [hub + tf + L / 2, -inner / 2], b: [hub + tf + L / 2, inner / 2], side: 0, pre: "Ø" }],
    table: D.plain ? undefined : [["Halat çapı", `Ø${d}`], ["Kanal hatvesi", String(p).replace(".", ",")], ["Kanal yarıçapı", `R${String(+(0.53 * d).toFixed(1)).replace(".", ",")}`], ["Sarım", a === 2 ? `2 × ${zt} (sağ ve sol helis)` : String(zt)], ["Halat ekseni çapı", `Ø${Dt}`]],
    notes: [`Kaynaklı yapı: ISO 13920-BF, gövde ile yan saclar çepeçevre köşe kaynak a${Math.max(4, Math.round(0.5 * wall))}`, ...(D.plain ? [] : [plain ? "Halat kanalları modelde gösterilmedi, tabloya göre açılacak" : "Halat kanalı helistir; modelde halka olarak gösterildi"])] }), place([x0, y, z]));
  const b = bearingRow(boreUnder(Math.min(60, ds - 5))), plate = Math.max(b.B + 6, 20), gapX = 12, drive = boreUnder(b.d - 4), lead = roundUp(1.6 * drive, 5), kd = keyFor(drive);
  const seg = [seat(b.d, plate + 2, { fit: "k6" }), seat(ds, W + 2 * gapX - 4, { fit: "h6", key: 0 }), seat(b.d, plate + 8, { fit: "k6" }), seat(drive, lead, { fit: "k6", key: kd ? 1 : 0 })], xs = x0 - gapX - plate, k = keyFor(ds), kl = k && upTo(W * 0.6, KEY_LENGTHS.filter((l) => l <= W - 10).length ? KEY_LENGTHS.filter((l) => l <= W - 10) : [KEY_LENGTHS.at(-1)]);
  const kc = plate + 2 + (W + 2 * gapX - 4) / 2, sh = shaftPart({ key: "shaft", name: "Tambur mili", seg, bearings: [0, 2] });
  // the keyway for the drum lies in the middle of its seat, as long as the key of the hub
  if (k && kl) { const build = sh.build; sh.build = (m, ref) => { build(m, ref); m.add("dkey", "extrude", "Tambur kama yuvası", { sketch: m.sketch("dkeysk", "Tambur kama yuvası taslağı", { std: "XY", d: ds / 2 - k.t1 }, [line("a", [kc - kl / 2, -k.b / 2], [kc + kl / 2, -k.b / 2]), line("b", [kc + kl / 2, -k.b / 2], [kc + kl / 2, k.b / 2]), line("c", [kc + kl / 2, k.b / 2], [kc - kl / 2, k.b / 2]), line("d", [kc - kl / 2, k.b / 2], [kc - kl / 2, -k.b / 2])]), op: "cut", h: k.t1 + 1, flip: 1, target: ref("body") }); }; addKey(sh.spec, "K", kc, ds, k, kl, "A-B", plate + 2);
    q.add({ key: "key", name: `Kama ${k.b}×${k.h}×${kl}`, mat: "C45 çelik", text: "C45", std: "DIN 6885-1 B", build: (m) => m.add("body", "extrude", "Kama", { sketch: m.sketch("sk", "Kama taslağı", { std: "XY", d: 0 }, outline(corners([[0, -k.b / 2], [kl, -k.b / 2], [kl, k.b / 2], [0, k.b / 2]]))), op: "new", h: k.h }) }, place([xs + kc - kl / 2, y, z + ds / 2 - k.t1])); }
  q.add(sh, place([xs, y, z]));
  q.add(bearingPart("bearing", b), place([xs + 2, y, z]), place([x0 + W + gapX - 2, y, z]));
  const hw = Math.max(Df / 2, b.D / 2 + 40), low = foot ?? Df / 2 + 40, w = roundUp(Math.max(b.D * 2.2, Df * 0.7), 10), M = low > 400 ? 20 : 16;
  q.add(platePart({ key: "stand", name: "Yatak plakası", t: plate, P: [[-w / 2, -low], [w / 2, -low], [w / 2, -low + 40], [b.D / 2 + 25, b.D / 2 + 25, 15], [-b.D / 2 - 25, b.D / 2 + 25, 15], [-w / 2, -low + 40]], holes: [{ x: 0, y: 0, d: b.D, fit: "H7", main: 1 }], notes: ["Alt kenar taban sacına çepeçevre köşe kaynak a6"] }), onto([xs, y, z]), onto([x0 + W + gapX, y, z]));
  const LB = roundUp(W + 2 * gapX + 2 * plate + 120, 10), wb = w + 60;
  if (base) q.add(platePart({ key: "base", name: "Taban sacı", t: 20, P: box4(-LB / 2, -wb / 2, LB / 2, wb / 2), holes: [-1, 1].flatMap((i) => [-1, 1].map((j) => ({ x: i * (LB / 2 - 30), y: j * (wb / 2 - 25), d: M + 2 }))) }), place([0, y, z - low - 20]));
  return { W, Df, hw, xs, LB, wb, plate, low, len: seg.reduce((s, x) => s + x.L, 0), rope: Dt / 2, x0, start: x0 + hub + tf, b, ds };
}
function addKey(spec, letter, c, d, k, L, ref, from) {
  const id = `k${letter}`;
  if (!spec.views.some((w) => w.id === "top")) spec.views.push({ ...TOP, hidden: false });
  spec.views.push({ id, n: [-1, 0, 0], x: [0, -1, 0], cut: [c, 0, 0], slice: 1, hidden: false, at: "free", label: `${letter}-${letter}` });
  spec.cuts.push({ v: "front", letter, p: [c, -d / 2 - 6], q: [c, d / 2 + 6], flip: 1 });
  spec.dims.push({ v: id, k: "h", a: [-k.b / 2, d / 2 - k.t1], b: [k.b / 2, d / 2 - k.t1], side: 1, tol: "P9" }, { v: id, k: "v", a: [0, -d / 2], b: [k.b / 2, d / 2 - k.t1], side: 1, tol: { t: "dev", up: 0, lo: k.b > 6 ? -0.2 : -0.1 } }, { v: "top", k: "h", a: [c - L / 2, k.b / 2], b: [c + L / 2, k.b / 2], side: 1, tol: "+0,5/0" }, { v: "top", k: "h", a: [from, -d / 2], b: [c - L / 2, -k.b / 2], side: -1 });
  spec.tols.push({ v: id, p: [k.b / 2, d / 2 - k.t1 / 2], rows: [row("⌯", geoTol(k.b, 8), ref)] });
}
// Sheaves on one pin between two plates; axis along X through o. hook: the lower block of a hoist
function block(q, B, o, { prefix = "", name = "Kanca bloğu", hook = true } = {}) {
  const { d, Dm, n, w } = B, need = Math.max(10, B.pin), b = bearingRow(upTo(need, [...Array(51)].map((_, i) => i + 10).filter((x) => bearingRow(x)))), pin = b.d, wide = Math.max(w, b.B + 8), gap = 6, inner = n * (wide + gap) + gap, t = B.t, Ro = Dm / 2 + d, hub = b.D + 24, tw = Math.max(10, roundUp(0.3 * w, 2)), K = (s) => `${prefix}${s}`, deepRim = (wide - tw) / 2;
  const [x, y, z] = o, rimIn = Dm / 2 - 1.6 * d;
  q.add(discPart({ key: K("sheave"), name: "Makara", mat: "Dökme demir", text: "EN-GJS-500-7", bore: [{ L: (wide - b.B) / 2, d: b.D - 6 }, { L: b.B + (wide - b.B) / 2, d: b.D, fit: "N7" }], S: [{ L: wide, d: 2 * Ro, prof: ropeRim(d, Dm, wide) }], turn: 1, faces: false,
    dims: [{ v: "front", k: "v", a: [wide / 2, -(Dm - d) / 2 - 0.03 * d], b: [wide / 2, (Dm - d) / 2 + 0.03 * d], side: 0, pre: "Ø", tol: "h11" }],
    table: [["Halat çapı", `Ø${d}`], ["Halat ekseni çapı", `Ø${Dm}`], ["Kanal yarıçapı", `R${String(+(0.53 * d).toFixed(1)).replace(".", ",")}`], ["Kanal açısı", "45°"]] }), ...Array.from({ length: n }, (_, i) => place([x - inner / 2 + gap + i * (wide + gap), y, z])));
  // light sheaves: the web between hub and rim is turned out on both sides
  const sheave = q.parts.find((p) => p.key === K("sheave"));
  if (!sheave.light && rimIn > hub / 2 + 15 && deepRim > 4) { sheave.light = 1; const build = sheave.build; sheave.build = (m, ref) => { build(m, ref); [[0, deepRim], [wide - deepRim, wide]].forEach(([a, e], i) => m.add(`web${i}`, "revolve", "Hafifletme", { sketch: m.sketch(`websk${i}`, "Hafifletme taslağı", { std: "XY", d: 0 }, [...outline(corners([[a, hub / 2], [e, hub / 2], [e, rimIn], [a, rimIn]])), { id: "ax", type: "line", layer: "Konstrüksiyon", color: "BYLAYER", p1: [-5, 0], p2: [wide + 5, 0] }]), angle: 360, op: "cut", target: ref("body") })); }; sheave.spec.dims.push({ v: "front", k: "h", a: [deepRim, -(hub / 2 + rimIn) / 2], b: [wide - deepRim, -(hub / 2 + rimIn) / 2], side: 1 }, { v: "front", k: "v", a: [deepRim / 2, -hub / 2], b: [deepRim / 2, hub / 2], side: -1, pre: "Ø" }, { v: "front", k: "v", a: [wide - deepRim / 2, -rimIn], b: [wide - deepRim / 2, rimIn], side: 1, pre: "Ø" }); }
  q.add(bearingPart(K("bearing"), b), ...Array.from({ length: n }, (_, i) => place([x - inner / 2 + gap + i * (wide + gap) + (wide - b.B) / 2, y, z])));
  const L = inner + 2 * t, head = 1.25 * pin;
  q.add(shaftPart({ key: K("pin"), name: "Makara pimi", seg: [seat(roundUp(head, 2), 8), seat(pin, L + 14, { fit: "h6" })], bearings: [1, 1], spec: {} }), place([x - L / 2 - 8, y, z]));
  const hk = hook ? roundUp(Math.max(30, Math.sqrt((4 * B.F) / (Math.PI * 80))), 5) : 0, drop = hook ? Math.max(hub / 2, pin) + 2.2 * hk + 20 : 0, tr = roundUp(1.9 * hk, 5), sidew = Math.max(roundUp(2.6 * pin, 10), hook ? tr + 20 : 0), up = hook ? Math.max(pin * 1.4, 40) : roundUp(Ro + 40, 10), end = hook ? roundUp(1.2 * hk, 2) : 0;
  q.add(platePart({ key: K("cheek"), name: "Yan sac", t, P: box4(-sidew / 2, hook ? -drop - tr * 0.7 : -pin * 1.4, sidew / 2, up, 15), holes: [{ x: 0, y: 0, d: pin, fit: "H7", main: 1 }, ...(hook ? [{ x: 0, y: -drop, d: end, fit: "H8" }] : [])], notes: hook ? [] : ["Üst kenar taşıyıcıya çepeçevre kaynak a6"] }), onto([x - inner / 2 - t, y, z]), onto([x + inner / 2, y, z]));
  if (hook) {
    q.add(discPart({ key: K("beam"), name: "Kanca traversi", mat: "C45 çelik", text: "C45", bore: [], S: [{ L: t + 6, d: end, fit: "f8" }, { L: inner - 2, d: tr }, { L: t + 6, d: end, fit: "f8" }] }), place([x - inner / 2 - t - 5, y, z - drop]));
    const beam = q.parts.find((p) => p.key === K("beam")), build = beam.build, mid = t + 6 + (inner - 2) / 2;
    if (!beam.bored) { beam.bored = 1; beam.build = (m, ref) => { build(m, ref); m.add("eye", "extrude", "Kanca deliği", { sketch: m.sketch("eyesk", "Kanca deliği taslağı", { std: "XY", d: tr }, [circle("c", [mid, 0], hk / 2 + 0.5)]), op: "cut", h: 2 * tr, target: ref("body") }); }; beam.spec.views.push({ ...TOP, hidden: false }); beam.spec.dims.push({ v: "top", k: "dia", c: [mid, 0], r: hk / 2 + 0.5, ang: 50, tol: "H11" }, { v: "top", k: "h", a: [0, 0], b: [mid, 0], side: -1, tol: "±0,2" }); }
    q.add(hookPart(K("hook"), hk), place([x, y, z - drop + tr * 0.5 - 1.5 * hk]));
  }
  return { inner, wide, gap, Ro, drop, t, up, tip: drop + 6 * hk, xs: Array.from({ length: n }, (_, i) => x - inner / 2 + gap + i * (wide + gap) + wide / 2), pin, sidew, b };
}
const RTEXT = (v) => `${v.K === "0.33" ? "6×36 lif özlü" : "çelik özlü"} ${v.R} N/mm²`;

// Drum above, block below, the parts of the rope between them
function hoistOf(name, v, o, { H = 900, carry } = {}) {
  const q = set(name), g = drumSet(q, o.drum, [0, 0], { base: !carry, foot: carry?.foot });
  if (o.block) {
    const z = -(g.low + 20 + H * 0.35 + o.block.Dm), k = block(q, o.block, [0, 0, z]), R = [];
    k.xs.forEach((x, i) => { const a = o.drum.a === 2 ? (i % 2 ? 1 : -1) : 1; R.push([[x, a * (o.block.Dm / 2), z], [x, a * (g.rope), 0]], [[x, -a * (o.block.Dm / 2), z], [x, -a * (o.block.Dm / 2), -g.low - 20]]); });
    q.add(ropePart("rope", o.drum.d, R, RTEXT(v)), place([0, 0, 0]));
    q.z = z; q.k = k;
  }
  q.g = g;
  q.asm = asmSpec(q, { whole: ["shaft", "pin", "bearing", "hook", "rope", "key"], dims: [...(o.block ? [{ v: "front", k: "v", a: [-g.LB / 2, q.z], b: [-g.LB / 2, 0], side: -1, tol: "()" }] : []), { v: "front", k: "h", a: [g.x0, g.rope], b: [g.x0 + g.W, g.rope], side: 1 }, { v: "front", k: "h", a: [-g.LB / 2, -g.low - 20], b: [g.LB / 2, -g.low - 20], side: -1 }, { v: "front", k: "v", a: [g.LB / 2, -g.low - 20], b: [g.xs + g.len, 0], side: 1 }, { v: "left", k: "h", a: [-g.wb / 2, -g.low - 20], b: [g.wb / 2, -g.low - 20], side: -1 }, { v: "left", k: "v", a: [-g.Df / 2, -g.Df / 2], b: [-g.Df / 2, g.Df / 2], side: 1, pre: "Ø" }], fits: [{ v: "front", a: [g.x0 + g.W * 0.8, -g.ds / 2], b: [g.x0 + g.W * 0.8, g.ds / 2], text: `Ø${g.ds} H7/h6` }, { v: "front", a: [g.xs + g.len - 1, -g.b.d / 2], b: [g.x0 + g.W + 20, g.b.d / 2], text: `Ø${g.b.d} k6` }], table: o.m ? [["Kaldırma yükü", `${o.m} kg`], ["Halat kuvveti", `${Math.round(o.S)} N`]] : undefined });
  return q;
}
// What every assembly drawing has: section from the front, the view from the side, and the free picture
const asmSpec = (q, { whole = [], dims = [], notes = [], table, views, fits = [] } = {}) => ({ views: views || [{ ...SECTION, whole }, { ...LEFT, hidden: false }, ISO], dims, fits, datums: [], tols: [], rough: [], cuts: [], thin: [], notes, table, balloons: 1 });

function bridge(v, o, mono) {
  const q = set(mono ? "Monoray vinç" : "Köprülü vinç"), s = o.girder.s, gauge = mono ? 0 : roundUp(Math.max(o.drum.L + 320, 900), 50);
  const Lg = o.girder.L, beam = beamPart({ key: "girder", name: mono ? `Monoray ${s.k} ${s.s}` : `Ana kiriş ${s.k} ${s.s}`, s, L: Lg }), W = o.wheel, wr = W.D / 2;
  if (!mono) {
    // girders along Y, the drum across them; the trolley rolls on the upper flanges
    [-1, 1].forEach((i) => q.add(beam, place([(i * gauge) / 2, -Lg / 2, -s.h / 2], [0, 1, 0], [-1, 0, 0])));
    const top = W.D, chassis = 20, span = roundUp(Math.max(o.drum.Dt * 1.8, 700), 50), zc = top + 10;
    const g = drumSet(q, o.drum, [0, zc + chassis + o.drum.Dt / 2 + 3 * o.drum.d + 40], { base: false, foot: o.drum.Dt / 2 + 3 * o.drum.d + 40 }), hw = gauge / 2 + 130;
    q.add(platePart({ key: "chassis", name: "Araba şasisi", t: chassis, P: box4(-hw, -span / 2 - 120, hw, span / 2 + 120, 20), holes: [], extra: (m, body) => { m.add("slot", "extrude", "Halat açıklığı", { sketch: m.sketch("slotsk", "Halat açıklığı", { std: "XY", d: 0 }, outline(corners(box4(-gauge / 2 + 120, -o.drum.Dt / 2 - 60, gauge / 2 - 120, o.drum.Dt / 2 + 60)))), op: "cut", h: chassis, flip: 1, target: body }); }, dims: [{ v: "front", k: "h", a: [-gauge / 2 + 120, -o.drum.Dt / 2 - 60], b: [gauge / 2 - 120, -o.drum.Dt / 2 - 60], side: 1 }, { v: "front", k: "v", a: [gauge / 2 - 120, -o.drum.Dt / 2 - 60], b: [gauge / 2 - 120, o.drum.Dt / 2 + 60], side: 1 }], notes: ["Yatak plakaları ve tekerlek yatakları kaynakla birleşir, sonra birlikte işlenir"] }), place([0, 0, zc]));
    wheels(q, W, [-1, 1].flatMap((i) => [-1, 1].map((j) => [(i * gauge) / 2, (j * span) / 2, wr])), zc);
    const k = block(q, o.block, [0, 0, -s.h - 500]), z = zc + chassis + g.low, R = k.xs.flatMap((x, i) => { const a = i % 2 ? 1 : -1; return [[[x, (a * o.block.Dm) / 2, -s.h - 500], [x, a * g.rope, z]], [[x, (-a * o.block.Dm) / 2, -s.h - 500], [x, (-a * o.block.Dm) / 2, zc]]]; });
    q.add(ropePart("rope", o.drum.d, R, RTEXT(v)), place([0, 0, 0]));
    q.asm = asmSpec(q, { views: [{ ...FRONT, hidden: false }, { ...LEFT, hidden: false }, ISO], dims: [{ v: "front", k: "h", a: [-gauge / 2, 0], b: [gauge / 2, 0], side: 1 }, { v: "left", k: "h", a: [-Lg / 2, -s.h], b: [Lg / 2, -s.h], side: -1 }, { v: "left", k: "h", a: [-span / 2, wr], b: [span / 2, wr], side: 1 }], table: [["Kaldırma yükü", `${o.m} kg`], ["Açıklık", `${Lg} mm`], ["Ray açıklığı", `${gauge} mm`]], notes: ["Baş kirişler ve yürütme tahriki ayrıca tasarlanacak"] });
    return q;
  }
  // monorail: the beam along Y, wheels on its lower flange, the drum below
  q.add(beam, place([0, -Lg / 2, 0], [0, 1, 0], [-1, 0, 0]));
  const side = s.b / 2 + 25, t = 14, zf = -s.h / 2 + s.tf, reach = zf + wr, low = -s.h / 2 - 60, base = Math.max(320, roundUp(3 * W.D, 10)), foot = o.drum.Dt / 2 + 3 * o.drum.d + 40, zd = low - 20 - foot;
  const wheel = discPart({ key: "wheel", name: "Araba tekerleği", mat: "C45 çelik", text: "C45", bore: [{ L: 26, d: bearingRow(boreUnder(Math.max(12, W.axle))).D, fit: "N7" }], S: [{ L: 26, d: W.D, fit: "h9" }], faces: false }), b = bearingRow(boreUnder(Math.max(12, W.axle))), tilt = [-1, 1].flatMap((i) => [-1, 1].map((j) => [i, (j * base) / 2]));
  const wx = (i) => (i < 0 ? -s.b / 2 + 4 : s.b / 2 - 30);
  if (side - 0 < s.tw / 2 + 40) return null;
  q.add(wheel, ...tilt.map(([i, y]) => place([wx(i), y, reach])));
  q.add(bearingPart("wbearing", b), ...tilt.map(([i, y]) => place([wx(i) + (26 - b.B) / 2, y, reach])));
  q.add(shaftPart({ key: "axle", name: "Tekerlek mili", seg: [seat(b.d, 32, { fit: "k6" }), seat(b.d + 6, 25 - 4), seat(b.d, t + 10, { fit: "h6" })], bearings: [0, 0] }), ...tilt.map(([i, y]) => (i > 0 ? place([wx(1) - 2, y, reach]) : place([wx(-1) + 28, y, reach], [-1, 0, 0], [0, -1, 0]))));
  const pw = base + 160, xp = side + 26;
  q.add(platePart({ key: "cheekm", name: "Araba yan sacı", t, P: box4(-pw / 2, low - reach, pw / 2, 60, 15), holes: [{ x: -base / 2, y: 0, d: b.d, fit: "H7", main: 1 }, { x: base / 2, y: 0, d: b.d, fit: "H7" }] }), onto([wx(1) + 51 - 2, 0, reach]), onto([-(wx(1) + 51 - 2) - t, 0, reach]));
  const g = drumSet(q, o.drum, [0, zd], { base: false, foot }), LP = Math.max(g.LB, 2 * (xp + 60));
  q.add(platePart({ key: "deck", name: "Taşıyıcı sac", t: 20, P: box4(-LP / 2, -pw / 2, LP / 2, pw / 2, 15), holes: [] }), place([0, 0, low - 20]));
  flip(q, "stand", 0, zd);
  const zb = zd - o.drum.Dt / 2 - 500, k = block(q, o.block, [0, 0, zb]), R = k.xs.flatMap((x, i) => [[[x, o.block.Dm / 2, zb], [x, g.rope, zd]], [[x, -o.block.Dm / 2, zb], [x, -o.block.Dm / 2 - (i ? 0 : 0), low - 20]]]);
  q.add(ropePart("rope", o.drum.d, R, RTEXT(v)), place([0, 0, 0]));
  q.asm = asmSpec(q, { views: [{ ...FRONT, hidden: false }, { ...LEFT, hidden: false }, ISO], dims: [{ v: "left", k: "h", a: [-Lg / 2, s.h / 2], b: [Lg / 2, s.h / 2], side: 1 }, { v: "left", k: "h", a: [-base / 2, reach], b: [base / 2, reach], side: 1 }], table: [["Kaldırma yükü", `${o.m} kg`], ["Açıklık", `${Lg} mm`]] });
  return q;
}
// The bearing plates hang from above instead of standing: turned half round about the axis of the drum
const flip = (q, key, y, z) => q.places.forEach((p) => { if (p.key === key) p.m = place([p.m[3], y, z], [0, -1, 0], [0, 0, -1], [1, 0, 0]); });
function wheels(q, W, at, under) {
  const b = bearingRow(boreUnder(Math.min(60, Math.max(20, W.axle)))), w = W.k + 40, wr = W.D / 2, rim = 10, cheek = 16, L = w + 24 + 2 * cheek;
  q.add(discPart({ key: "wheel", name: "Tekerlek", mat: "C45 çelik", text: "C45", bore: [{ L: w, d: b.D, fit: "N7" }], S: [{ L: 14, d: W.D + 2 * rim }, { L: W.k + 12, d: W.D, fit: "h9" }, { L: 14, d: W.D + 2 * rim }] }), ...at.map(([x, y, z]) => place([x - w / 2, y, z])));
  q.add(bearingPart("wbearing", b), ...at.map(([x, y, z]) => place([x - b.B - 2, y, z])), ...at.map(([x, y, z]) => place([x + 2, y, z])));
  q.add(shaftPart({ key: "axle", name: "Tekerlek mili", seg: [seat(b.d, L, { fit: "h6" })], bearings: [0, 0] }), ...at.map(([x, y, z]) => place([x - L / 2, y, z])));
  const up = under - wr;
  q.add(platePart({ key: "wplate", name: "Tekerlek yatak sacı", t: cheek, P: [[-wr * 0.8, up], [-b.d, -b.d * 1.2, 10], [b.d, -b.d * 1.2, 10], [wr * 0.8, up]], holes: [{ x: 0, y: 0, d: b.d, fit: "H7", main: 1 }], notes: ["Üst kenar şasiye çepeçevre köşe kaynak a6"] }), ...at.flatMap(([x, y, z]) => [onto([x - w / 2 - 12 - cheek, y, z]), onto([x + w / 2 + 12, y, z])]));
}

function jib(v, o) {
  const q = set("Kollu döner vinç"), { boom, mast, hm, dx, Lb, al, hd } = o, a = rad(al), u = [Math.cos(a), Math.sin(a)], zp = hd + hm, tb = 30, off = boom.h / 2 + o.top.Dm / 2 + 40, nrm = [-u[1], u[0]];
  // X along the boom, the mast at x = 0, the drum behind it at x = -dx; the ropes run in the plane y = 0
  const Hm = roundUp(zp - off * nrm[1] - tb, 10), mastP = beamPart({ key: "mast", name: `Direk HEB ${mast.s}`, s: mast, L: Hm, notes: ["Alt ucu taban sacına çepeçevre kaynak"] }), boomP = beamPart({ key: "boom", name: `Kol HEB ${boom.s}`, s: boom, L: Lb, notes: ["Dip ucu direğe tam nüfuziyetli kaynak"] });
  q.add(mastP, place([0, 0, tb], [0, 0, 1], [0, 1, 0], [-1, 0, 0]));
  const root = [0 - nrm[0] * off, zp - nrm[1] * off]; // the pulleys stand above the upper flange of the boom
  q.add(boomP, place([root[0], 0, root[1]], [u[0], 0, u[1]], [0, 1, 0], [nrm[0], 0, nrm[1]]));
  const e = o.plate / 2 - 60;
  q.add(platePart({ key: "foot", name: "Direk taban sacı", t: tb, P: box4(-o.plate / 2, -o.plate / 2, o.plate / 2, o.plate / 2), holes: [-1, 1].flatMap((i) => [-1, 1].map((j) => ({ x: i * e, y: j * e, d: o.bolt + 4 }))) }), place([0, 0, 0]));
  q.add(boltPart("anchor", o.bolt, 12 * o.bolt, { nut: 10.5 * o.bolt, head: false, cls: "8.8" }), ...[-1, 1].flatMap((i) => [-1, 1].map((j) => place([i * e, j * e, tb - 10.5 * o.bolt], [0, 0, 1], [0, 1, 0], [-1, 0, 0]))));
  // sheaves turn about Y: built along X, then turned round
  const turnY = (fn, at) => { const n = q.places.length; fn(); q.places.slice(n).forEach((p) => { p.m = turned(p.m, at); }); };
  const tip = [root[0] + u[0] * Lb + nrm[0] * off, root[1] + u[1] * Lb + nrm[1] * off];
  let k1; turnY(() => { k1 = block(q, { ...o.top }, [0, 0, 0], { prefix: "t", hook: false }); }, [0, zp]);
  turnY(() => { block(q, { ...o.top }, [0, 0, 0], { prefix: "t", hook: false }); }, tip);
  const tilt = (p, c) => { const deg = al + 180, s = Math.sin(rad(deg)), co = Math.cos(rad(deg)); const r = (x, z) => [co * x - s * z, s * x + co * z]; const m = p.m, X = [m[0], m[4], m[8]], Y = [m[1], m[5], m[9]], Z = [m[2], m[6], m[10]], O = [m[3] - c[0], m[7], m[11] - c[1]], t3 = (w) => { const [x, z] = r(w[0], w[2]); return [x, w[1], z]; }; const o2 = t3(O); p.m = place([o2[0] + c[0], o2[1], o2[2] + c[1]], t3(X), t3(Y), t3(Z)); };
  q.places.filter((p) => p.key === "tcheek").forEach((p, i) => tilt(p, i < 2 ? [0, zp] : tip)); // their long side towards the boom
  let g; turnY(() => { g = drumSet(q, o.drum, [0, 0], { foot: Math.max(hd - 20, o.drum.Dt / 2 + 3 * o.drum.d + 30) }); }, [-dx, hd]);
  const zh = Math.max(700, tip[1] - 3000), R1 = o.top.Dm / 2, D2 = g.rope, L1 = [[-dx - D2 * 0.97, 0, hd + D2 * 0.24], [-R1 * 0.97, 0, zp + R1 * 0.24]], R = [L1, [[nrm[0] * R1, 0, zp + nrm[1] * R1], [tip[0] + nrm[0] * R1, 0, tip[1] + nrm[1] * R1]]];
  if (o.block) { let k; turnY(() => { k = block(q, o.block, [0, 0, 0], { prefix: "" }); }, [tip[0] + R1 - o.block.Dm / 2, zh]); R.push([[tip[0] + R1, 0, tip[1]], [tip[0] + R1, 0, zh]], [[tip[0] + R1 - o.block.Dm, 0, zh], [tip[0] + R1 - o.block.Dm, 0, tip[1] - R1 - 40]]); q.k = k; } else R.push([[tip[0] + R1, 0, tip[1]], [tip[0] + R1, 0, zh]]);
  q.add(ropePart("rope", o.drum.d, R, RTEXT(v)), place([0, 0, 0])); q.k1 = k1; q.g = g;
  q.asm = asmSpec(q, { views: [{ ...FRONT, hidden: false }, { ...LEFT, hidden: false }, ISO], dims: [{ v: "front", k: "h", a: [-dx, hd], b: [0, 0], side: -1 }, { v: "front", k: "h", a: [0, 0], b: [tip[0], tip[1]], side: -1 }, { v: "front", k: "v", a: [-dx, 0], b: [0, zp], side: -1 }], table: [["Kaldırma yükü", `${o.m} kg`], ["Kol boyu / açısı", `${Lb} mm / ${al}°`]], notes: ["Döndürme yatağı ve tahriki ayrıca seçilecek"] });
  return q;
}
// Turned a quarter about Z, X → Y, then moved in the plane XZ
const turned = (m, [x, z]) => { const r = (i) => [-m[4 + i], m[i], m[8 + i]], o = r(3); return place([o[0] + x, o[1], o[2] + z], r(0), r(1), r(2)); };

function tackle(v, o) {
  const q = set("Palanga"), H = 700 + o.block.Dm, top = block(q, o.top, [0, 0, 0], { prefix: "t", hook: false }), k = block(q, o.block, [0, 0, -H]), R = [];
  k.xs.forEach((x, i) => { const y = o.block.Dm / 2, tx = (j) => top.xs[Math.min(top.xs.length - 1, j)]; R.push([[x, y, -H], [tx(i), y, 0]], [[x, -y, -H], [tx(i), -y, 0]]); });
  if (top.xs.length > k.xs.length) R.push([[top.xs.at(-1), -o.top.Dm / 2, 0], [top.xs.at(-1), -o.top.Dm / 2, -H]]);
  q.add(ropePart("rope", o.block.d, R, RTEXT(v)), place([0, 0, 0]));
  const w = top.sidew + 60, l = top.inner + 2 * top.t + 100;
  q.add(platePart({ key: "hang", name: "Askı sacı", t: 20, P: box4(-l / 2, -w / 2, l / 2, w / 2, 10), holes: [-1, 1].flatMap((i) => [-1, 1].map((j) => ({ x: i * (l / 2 - 25), y: j * (w / 2 - 22), d: 18 }))) }), place([0, 0, top.up]));
  q.asm = asmSpec(q, { whole: ["pin", "tpin", "bearing", "tbearing", "hook", "rope"], dims: [{ v: "front", k: "h", a: [-l / 2, top.up], b: [l / 2, top.up], side: 1 }], table: [["Kaldırma yükü", `${o.m} kg`], ["Halat kuvveti", `${Math.round(o.S)} N`]] });
  return q;
}
function elevator(v, o) {
  const q = set("Asansör tahrik kasnağı"), { d, n, Dt, p, B } = o, W = (n - 1) * p + 2 * (d + 8), be = rad(o.be), r = d / 2, c0 = (W - (n - 1) * p) / 2, rc = Dt / 2 + 0; // the rope centre lies on the pitch diameter
  const rim = (x) => { const Ro = rc + 0.15 * d, h = r * Math.sin(be / 2), dy = r * Math.cos(be / 2), P = [[x, Ro]]; for (let i = 0; i < n; i++) { const c = x + c0 + i * p; P.push([c - r, Ro], { p: [c - r, rc], arc: [[c, rc], r, Math.PI, 1.5 * Math.PI - be / 2] }, [c - h, rc - dy], [c - h, rc - r - 0.15 * d], [c + h, rc - r - 0.15 * d], { p: [c + h, rc - dy], arc: [[c, rc], r, 1.5 * Math.PI + be / 2, 2 * Math.PI] }, [c + r, rc], [c + r, Ro]); } P.push([x + W, Ro]); return P; };
  const hub = roundUp(1.7 * B, 5), Lh = Math.max(W, roundUp(1.2 * B, 5)), b = bearingRow(boreUnder(Math.min(60, B - 5))), k = keyFor(B), kl = [...KEY_LENGTHS].reverse().find((l) => l <= Lh - 6);
  q.add(discPart({ key: "sheave", name: "Tahrik kasnağı", mat: "Dökme demir", text: "EN-GJL-300", keyed: true, bore: [{ L: Lh, d: B, fit: "H7" }], S: [...(Lh > W ? [{ L: (Lh - W) / 2, d: hub }] : []), { L: W, d: Dt + 0.3 * d, prof: rim }, ...(Lh > W ? [{ L: (Lh - W) / 2, d: hub }] : [])], table: [["Halat", `${n} × Ø${d}`], ["Kanal aralığı", `${p} mm`], ["Alt kesik açısı", `${o.be}°`], ["Halat ekseni çapı", `Ø${Dt}`]], notes: ["Kanal sertliği 200 HB ile 240 HB arasında, kanallar arası fark en çok 20 HB"] }), place([-Lh / 2, 0, 0]));
  const seg = [seat(b.d, b.B + 4, { fit: "k6" }), seat(B, Lh + 30, { fit: "k6", key: 1 }), seat(b.d, b.B + 12, { fit: "k6" }), seat(boreUnder(b.d - 4), 70, { fit: "k6", key: 1 })], x0 = -Lh / 2 - 15 - b.B - 4, foot = Dt / 2 + 60, w = Math.max(b.D * 2.2, 220);
  q.add(shaftPart({ key: "shaft", name: "Kasnak mili", seg, bearings: [0, 2] }), place([x0, 0, 0])); q.add(bearingPart("bearing", b), place([x0 + 4, 0, 0]), place([Lh / 2 + 15, 0, 0]));
  if (k && kl) q.add({ key: "key", name: `Kama ${k.b}×${k.h}×${kl}`, mat: "C45 çelik", text: "C45", std: "DIN 6885-1", build: (m, ref) => m.L.push(...MODELS.key({ d: 0, form: "A" }, { out: { ...k, t1: 0, L: kl } }, [0, 0, 0], ref).L) }, place([-kl / 2, 0, B / 2 - k.t1]));
  q.add(platePart({ key: "stand", name: "Yatak plakası", t: b.B + 4, P: [[-w / 2, -foot], [w / 2, -foot], [w / 2, -foot + 40], [b.D / 2 + 25, b.D / 2 + 25, 15], [-b.D / 2 - 25, b.D / 2 + 25, 15], [-w / 2, -foot + 40]], holes: [{ x: 0, y: 0, d: b.D, fit: "H7", main: 1 }] }), onto([x0, 0, 0]), onto([Lh / 2 + 15, 0, 0]));
  const LB = roundUp(Lh + 2 * b.B + 160, 10);
  q.add(platePart({ key: "base", name: "Taban sacı", t: 20, P: box4(-LB / 2, -w / 2 - 30, LB / 2, w / 2 + 30), holes: [-1, 1].flatMap((i) => [-1, 1].map((j) => ({ x: i * (LB / 2 - 25), y: j * (w / 2 + 8), d: 18 }))) }), place([0, 0, -foot - 20]));
  q.asm = asmSpec(q, { whole: ["shaft", "bearing", "key"], dims: [{ v: "front", k: "v", a: [-LB / 2, -foot - 20], b: [x0, 0], side: -1 }], fits: [{ v: "front", a: [0, -B / 2], b: [0, B / 2], text: `Ø${B} H7/k6` }] });
  return q;
}

// ---------- drives ----------
const pulley = (key, name, S, bore, o = {}) => { const top = Math.max(...S.map((s) => s.d)); return discPart({ key, name, mat: "Dökme demir", text: "EN-GJL-250", keyed: true, bore: [{ L: S.reduce((q, s) => q + s.L, 0), d: bore, fit: "H7" }], S, ...o, notes: [...(o.notes || []), top > 250 ? "Dinamik balans: G 6,3" : "Statik balans: G 16"] }); };
const pair = (name, a, A, B) => { const q = set(name); q.add(A, place([0, 0, 0])); q.add(B, place([0, a, 0])); q.asm = asmSpec(q, { views: [SECTION, { ...LEFT, hidden: false }, ISO], dims: [{ v: "left", k: "h", a: [-a, 0], b: [0, 0], side: -1, tol: "±1" }] }); return q; };
const DRIVE = {
  flat: (v, o) => pair("Düz kayış tahriki", o.a, ...o.d.map((d, i) => pulley(`p${i}`, i ? "Döndürülen kasnak" : "Döndüren kasnak", [{ L: o.B, d, fit: "h9" }], o.bore[i], { notes: ["Taç yüksekliği: ISO 22"] }))),
  vbelt: (v, o) => pair("V kayış tahriki", o.a, ...o.d.map((dd, i) => pulley(`p${i}`, `${i ? "Büyük" : "Küçük"} V kasnak ${o.pr}`, [{ L: o.B, d: dd + 2 * o.ha, fit: "h11", prof: veeRim({ dd, z: o.z, e: o.e, f: o.f, w: o.w, ha: o.ha, hd: o.hd, al: dd < 120 && o.pr === "SPA" ? 34 : 38 }) }], o.bore[i], { table: [["Profil", o.pr], ["Datum çapı", `Ø${dd}`], ["Kanal sayısı", String(o.z)], ["Kanal aralığı", `${o.e} ±0,3`], ["Kanal genişliği (datum)", String(o.w).replace(".", ",")], ["Datum altı derinlik", `${o.hd} (en az)`], ["Kanal açısı", `${dd < 120 && o.pr === "SPA" ? 34 : 38}° ±0,5°`]] }))),
  steppulley: (v, o) => pair("Kademeli kasnak", o.a, ...[0, 1].map((i) => pulley(`p${i}`, i ? "Döndürülen kademeli kasnak" : "Döndüren kademeli kasnak", o.pairs.map((p) => ({ L: o.b, d: +p[i].toFixed(2) })), o.bore[i]))),
  flywheel: (v, o) => { const q = set("Volan"), D = o.D + o.h, hub = roundUp(1.8 * o.d, 5), Lh = Math.max(o.b, roundUp(1.4 * o.d, 5)), tw = Math.max(15, roundUp(0.25 * o.b, 1)), f = pulley("wheel", "Volan", [...(Lh > o.b ? [{ L: (Lh - o.b) / 2, d: hub }] : []), { L: o.b, d: D }, ...(Lh > o.b ? [{ L: (Lh - o.b) / 2, d: hub }] : [])], o.d), x = (Lh - o.b) / 2, dp = (o.b - tw) / 2, ri = o.D / 2 - o.h / 2, build = f.build;
    f.build = (m, ref) => { build(m, ref); if (dp > 3 && ri > hub / 2 + 10) [[x, x + dp], [x + o.b - dp, x + o.b]].forEach(([a, e], i) => m.add(`web${i}`, "revolve", "Hafifletme", { sketch: m.sketch(`websk${i}`, "Hafifletme taslağı", { std: "XY", d: 0 }, [...outline(corners([[a, hub / 2], [e, hub / 2], [e, ri], [a, ri]])), { id: "ax", type: "line", layer: "Konstrüksiyon", color: "BYLAYER", p1: [-5, 0], p2: [Lh + 5, 0] }]), angle: 360, op: "cut", target: ref("body") })); };
    f.spec.dims.push({ v: "front", k: "v", a: [x + dp / 2, -ri], b: [x + dp / 2, ri], side: -1, pre: "Ø" }, { v: "front", k: "h", a: [x + dp, (hub / 2 + ri) / 2], b: [x + dp + tw, (hub / 2 + ri) / 2], side: 1 }); q.add(f, place([0, 0, 0])); return q; },
  flange: (v, o) => coupling("Flanşlı kaplin", o, (q, h) => q.add(boltPart("bolt", o.bolt.d, 2 * o.t + roundUp(o.bolt.d * 1.3, 5), { nut: 2 * o.t, cls: o.cls }), ...h(-o.t))),
  pinbush: (v, o) => { const t = roundUp(Math.max(o.lb * 0.8, 1.2 * o.dp), 2); return coupling("Pimli elastik kaplin", { ...o, t, bolt: { d: o.dp }, gap: o.c }, (q, h) => { q.add({ ...shaftPart({ key: "pin", name: "Kaplin pimi", seg: [seat(o.dp + 6, 6), seat(o.dp, t + o.c + o.lb, { fit: "h7" })], bearings: [1, 1] }) }, ...h(-t - 6 - 0)); q.add(cylPart("bush", "Lastik burç", o.Do, o.lb, { di: o.dp, mat: "POM", text: "NBR 80 Shore A", std: "Lastik burç" }), ...h(o.c)); }, { bush: o.Do, lb: o.lb }); },
  sleeve: (v, o) => { const q = set("Kovan kaplin"), l = roundUp(o.L / 2 + 40, 5); q.add(discPart({ key: "sleeve", name: "Kovan", mat: "C45 çelik", text: "C45", keyed: true, bore: [{ L: o.L, d: o.d, fit: "H7" }], S: [{ L: o.L, d: o.D }] }), place([-o.L / 2, 0, 0])); q.add(cylPart("shaft", `Mil ucu Ø${o.d}`, o.d, l, { mat: "C45 çelik", text: "C45", std: "Bağlanan mil" }), place([-l - 1, 0, 0]), place([1, 0, 0])); q.asm = asmSpec(q, { whole: ["shaft"], dims: [], fits: [{ v: "front", a: [0, -o.d / 2], b: [0, o.d / 2], text: `Ø${o.d} H7/k6` }] }); return q; },
  disc: (v, o) => { const q = set("Disk yay paketi"), H = o.t + o.h0, p = (key, dir) => ({ key, name: `Disk yay ${o.De}×${o.Di}×${o.t}`, mat: "Çelik", text: "51CrV4", std: "DIN EN 16983", build: (m) => m.add("body", "revolve", "Disk yay", { sketch: m.sketch("sk", "Disk kesiti", { std: "XY", d: 0 }, [...outline(corners(dir > 0 ? [[0, o.De / 2], [o.h0, o.Di / 2], [H, o.Di / 2], [o.t, o.De / 2]] : [[H, o.De / 2], [H - o.h0, o.Di / 2], [0, o.Di / 2], [H - o.t, o.De / 2]])), { id: "ax", type: "line", layer: "Konstrüksiyon", color: "BYLAYER", p1: [-2, 0], p2: [H + 2, 0] }]), angle: 360, op: "new" }) }), A = [], B = []; let x = 0;
    for (let s = 0; s < o.ns; s++) { for (let i = 0; i < o.np; i++) (s % 2 ? B : A).push(place([x + i * o.t, 0, 0])); x += H + (o.np - 1) * o.t; }
    q.add(p("a", 1), ...A); if (B.length) q.add(p("b", -1), ...B); q.asm = asmSpec(q, { dims: [{ v: "front", k: "h", a: [0, -o.De / 2], b: [x, -o.De / 2], side: -1 }, { v: "front", k: "v", a: [0, -o.De / 2], b: [0, o.De / 2], side: -1, pre: "Ø" }, { v: "front", k: "v", a: [x, -o.Di / 2], b: [x, o.Di / 2], side: 1, pre: "Ø" }] }); return q; },
  plain: (v, o) => { const q = set("Kaymalı yatak burcu"); q.add(discPart({ key: "bush", name: "Yatak burcu", mat: "Pirinç", text: "CuSn8P", bore: [{ L: o.B, d: o.d, fit: "F7" }], S: [{ L: o.B, d: o.Do, fit: "s6" }], faces: false, rough: [{ v: "front", p: [o.B * 0.3, o.Do / 2], a: "Ra 1,6" }], notes: ["Kayma yüzeyi Ra 0,8", "Yağ deliği ve kanalı yağlama şekline göre açılacak"] }), place([0, 0, 0])); return q; },
  bevel: (v, o) => { const q = set("Konik dişli çifti"), blank = (i) => { const D = o.d[i], g = o.dl[i], R = o.R, b = o.b, s = Math.sin(g), c = Math.cos(g), ha = o.m, hf = 1.25 * o.m, B = o.bore[i], hub = roundUp(1.7 * B, 5), out = [D / 2 + ha * c, R * c - ha * s], inn = [(R - b) * s + (ha * (R - b) * c) / R, (R - b) * c - (ha * (R - b) * s) / R], bot = [D / 2 - hf * c, R * c + hf * s], root = [(R - b) * s - (hf * (R - b) * c) / R, (R - b) * c + (hf * (R - b) * s) / R], back = bot[1] + roundUp(0.8 * o.m * 2.25, 1), end = back + Math.max(10, 0.5 * B); return { D, B, hub: Math.min(hub, 2 * bot[0]), out, inn, bot, root, back, end, s, c }; };
    [0, 1].forEach((i) => { const g = blank(i), n = i ? "Konik çark" : "Konik pinyon", x0 = Math.min(g.inn[1], g.root[1]), P = [[x0, g.B / 2], [x0, Math.min(g.inn[0], g.root[0])], [g.inn[1], g.inn[0]], [g.out[1], g.out[0]], [g.bot[1], g.bot[0]], [g.back, g.bot[0]], [g.back, g.hub / 2], [g.end, g.hub / 2], [g.end, g.B / 2]]; if (g.root[0] < g.B / 2 + 2) throw new Error(`${n} göbeği bu mil çapına sığmıyor`);
      const k = keyFor(g.B), da = 2 * g.out[0];
      q.add({ key: `g${i}`, name: n, mat: "C45 çelik", text: "C45, dişler sertleştirilmiş", build: (m) => { const b = m.add("body", "revolve", n, { sketch: m.sketch("sk", `${n} kesiti`, { std: "XY", d: 0 }, [...outline(corners(P)), { id: "ax", type: "line", layer: "Konstrüksiyon", color: "BYLAYER", p1: [x0 - 5, 0], p2: [g.end + 5, 0] }]), angle: 360, op: "new" }); if (k) { const h = k.b / 2; m.add("key", "extrude", "Kama kanalı", { sketch: m.sketch("ksk", "Kama kanalı", { std: "YZ", d: x0 }, outline(corners([[-h, 0], [h, 0], [h, g.B / 2 + k.t2], [-h, g.B / 2 + k.t2]]))), op: "cut", h: g.end - x0, flip: 1, target: b }); } },
        spec: { views: [SECTION, { ...LEFT, n: [1, 0, 0], x: [0, 1, 0], hidden: false }], dims: [{ v: "front", k: "h", a: [x0, 0], b: [g.end, 0], side: -1 }, { v: "front", k: "h", a: [g.out[1], -g.out[0]], b: [g.end, -g.hub / 2], side: -1, tol: "±0,05" }, { v: "front", k: "v", a: [g.out[1], -g.out[0]], b: [g.out[1], g.out[0]], side: -1, pre: "Ø", tol: "h8" }, { v: "front", k: "v", a: [g.end, -g.B / 2], b: [g.end, g.B / 2], side: 1, pre: "Ø", tol: "H7", name: "bore" }, { v: "front", k: "v", a: [g.end, -g.hub / 2], b: [g.end, g.hub / 2], side: 1, pre: "Ø" }, ...(k ? [{ v: "left", k: "h", a: [-k.b / 2, g.B / 2 + k.t2], b: [k.b / 2, g.B / 2 + k.t2], side: 1, tol: "JS9" }, { v: "left", k: "v", a: [0, -g.B / 2], b: [k.b / 2, g.B / 2 + k.t2], side: 1, tol: "+0,2/0" }] : [])], datums: [{ v: "front", on: "bore", letter: "A" }], tols: [{ v: "front", p: [(g.out[1] + g.inn[1]) / 2, (g.out[0] + g.inn[0]) / 2], rows: [row("↗", geoTol(da, 7), "A")] }, { v: "front", p: [g.end, g.hub / 2 - 1], rows: [row("↗", geoTol(da, 6), "A")] }], rough: [{ v: "front", p: [(x0 + g.end) / 2, -g.B / 2], a: "Ra 1,6", inside: 1 }], cuts: [], thin: [], notes: [...GENERAL, "Dişler modelde açılmadı; diş verileri tablodadır"], table: [["Modül (dış)", String(o.m).replace(".", ",")], ["Diş sayısı", String(o.z[i])], ["Eş diş sayısı", String(o.z[1 - i])], ["Bölüm konisi açısı", `${String(+((o.dl[i] * 180) / Math.PI).toFixed(3)).replace(".", ",")}°`], ["Kavrama açısı", "20°"], ["Diş genişliği", String(o.b)], ["Kalite", "ISO 17485 - 7"]] } }, place([0, 0, 0], ...(i ? [[0, 1, 0], [-1, 0, 0]] : []))); });
    q.asm = asmSpec(q, { views: [{ ...TOP, id: "front", at: undefined, cut: [0, 0, 0], hidden: false }, ISO], dims: [] }); return q; },
  worm: (v, o) => { const q = set("Sonsuz vida mekanizması"), da1 = o.d1 + 2 * o.m, df1 = o.d1 - 2.4 * o.m, dn = roundUp(df1 * 0.8, 1), ds = boreUnder(dn), px = Math.PI * o.m, tw = o.b2, L = roundUp(o.L, 5), da2 = o.d2 + 2 * o.m, de = da2 + o.m, hub = roundUp(1.7 * o.bore, 5), dc = { front: "front" };
    const seg = [seat(ds, 25, { fit: "k6" }), seat(dn, 40), seat(da1, L), seat(dn, 40), seat(ds, 25, { fit: "k6" }), seat(boreUnder(ds - 4), 45, { fit: "k6", key: 1 })], w = shaftPart({ key: "worm", name: "Sonsuz vida", text: "16MnCr5, sementasyon 58 HRC", seg, bearings: [0, 4] });
    w.spec.notes.push("Vida dişleri modelde açılmadı; diş verileri tablodadır"); w.spec.thin.push(...[1, -1].map((s) => ({ v: dc.front, p: [65, (s * df1) / 2], q: [65 + L, (s * df1) / 2] }))); w.spec.table = [["Eksenel modül", String(o.m).replace(".", ",")], ["Ağız sayısı", String(o.z1)], ["Bölüm çapı", `Ø${o.d1}`], ["Eksenel hatve", String(+px.toFixed(3)).replace(".", ",")], ["Helis açısı", `${String(+((o.g * 180) / Math.PI).toFixed(3)).replace(".", ",")}° sağ`], ["Kavrama açısı", "20°"], ["Eksen aralığı", String(o.a)], ["Kalite", "DIN 3974 - 7"]];
    const rt = o.a - da2 / 2, h = Math.sqrt(Math.max(0, rt * rt - (o.a - de / 2) ** 2)), hw = Math.min(h, tw / 2 - 1), throat = (x) => { const c = x + tw / 2, yb = o.a - Math.sqrt(rt * rt - hw * hw), A = Math.atan2(yb - o.a, -hw), Z = Math.atan2(yb - o.a, hw); return [[x, yb], { p: [c - hw, yb], arc: [[c, o.a], rt, A, Z] }, [c + hw, yb], [x + tw, yb]]; };
    const wheel = discPart({ key: "wheel", name: "Sonsuz vida çarkı", mat: "Pirinç", text: "CuSn12Ni2-C", keyed: true, bore: [{ L: tw + 20, d: o.bore, fit: "H7" }], S: [{ L: 10, d: hub }, { L: tw, d: +(2 * throat(0)[0][1]).toFixed(2), fit: "h9", prof: throat }, { L: 10, d: hub }], table: [["Modül", String(o.m).replace(".", ",")], ["Diş sayısı", String(o.z2)], ["Bölüm çapı", `Ø${o.d2}`], ["Boğaz çapı", `Ø${da2}`], ["Boğaz yarıçapı", `R${String(+rt.toFixed(2)).replace(".", ",")}`], ["Eksen aralığı", `${o.a} ±0,03`], ["Kalite", "DIN 3974 - 7"]], notes: ["Dişler modelde açılmadı; diş verileri tablodadır"] });
    q.add(w, place([-65 - L / 2, 0, 0])); q.add(wheel, place([0, -tw / 2 - 10, o.a], [0, 1, 0], [-1, 0, 0])); q.asm = asmSpec(q, { views: [{ ...FRONT, hidden: false }, { ...LEFT, hidden: false }, ISO], dims: [{ v: "front", k: "v", a: [-65 - L / 2, 0], b: [0, o.a], side: -1, tol: "±0,03" }] }); return q; },
};
function coupling(name, o, fasten, pins) {
  const q = set(name), { d, z, t, D } = o, dh = o.dh || roundUp(1.7 * d, 5), L = Math.max(o.L, t + 10), gap = o.gap || 0;
  const half = (key, i) => { const hole = pins && i ? pins.bush + 0.5 : o.fitted ? o.bolt.d : pins ? o.dp : { 8: 9, 10: 11, 12: 13.5, 16: 17.5, 20: 22, 24: 26, 30: 33 }[o.bolt.d] || o.bolt.d + 2;
    return discPart({ key, name: `${name.split(" ")[0]} yarısı ${i + 1}`, mat: "Çelik", text: "C45", keyed: true, bore: [{ L, d, fit: "H7" }], S: i ? [{ L: t, d: D, fit: "h8" }, { L: L - t, d: dh }] : [{ L: L - t, d: dh }, { L: t, d: D, fit: "h8" }], holes: { n: z, pcd: o.Db, d: hole, fit: pins ? (i ? undefined : "H7") : o.fitted ? "H7" : undefined } }); };
  q.add(half("h1", 0), place([-L, 0, 0])); q.add(half("h2", 1), place([gap, 0, 0]));
  fasten(q, (x) => Array.from({ length: z }, (_, i) => { const [y, w] = at2(o.Db / 2, Math.PI / 2 + (i * 2 * Math.PI) / z); return place([x, y, w]); }));
  q.asm = asmSpec(q, { whole: ["bolt", "pin"], dims: [{ v: "front", k: "h", a: [-L, -dh / 2], b: [gap + L, -dh / 2], side: -1 }, { v: "front", k: "v", a: [0, -D / 2], b: [0, D / 2], side: -1, pre: "Ø" }], fits: [{ v: "front", a: [gap + L, -d / 2], b: [gap + L, d / 2], text: `Ø${d} H7` }] });
  return q;
}

// ---------- the vice ----------
function vise(v, o) {
  const q = set("Mengene"), { t, m, Ds, Dg, dh, arm, hk, aw, ah, wj, op, code } = o, hb = 35, hc = Dg / 2 + 5, jw = 45, tp = 12, ph = 40, Hj = Math.max(hc + Ds / 2 + 10, ph + 60), jm = 55, sl = 40, kw = 90, kt = 12, tip = Math.max(8, Math.floor(t.d3) - 1), tl = 30;
  const xm = jw + 2 * tp + op, back = xm + jm + 15, xn = back + 20, Lb = xn + m, mats = { body: [o.matG, o.nameG], nut: [o.matN, o.nameN], screw: [o.matV, o.nameV] }, XZ = (d) => ({ std: "XZ", d }), YZ = (d) => ({ std: "YZ", d }), XY = (d) => ({ std: "XY", d }), rect = (a) => outline(corners(box4(...a)));
  const thread = op + m + 20, W = wj, foot = W / 2 + 30, spec = (s) => ({ datums: [], tols: [], rough: [], cuts: [], thin: [], ...s, notes: [...GENERAL, ...(s.notes || [])] });
  // 1 body: bed with the fixed jaw, the boss for the nut and the slot that guides the moving jaw
  q.add({ key: "body", name: "Gövde", mat: mats.body[0], text: mats.body[1],
    build: (p) => {
      const b = p.add("body", "extrude", "Gövde", { sketch: p.sketch("sk", "Gövde taslağı", XZ(0), outline(corners([[0, -hb], [Lb, -hb], [Lb, 0], [jw, 0], [jw, Hj - ph], [jw, Hj], [0, Hj]]))), op: "new", end: "sym", h: W });
      p.add("feet", "extrude", "Bağlama kulakları", { sketch: p.sketch("fsk", "Kulak taslağı", XZ(0), rect([Lb * 0.3, -hb, Lb * 0.7, -hb + 18])), op: "add", end: "sym", h: 2 * foot, target: b });
      p.add("boss", "extrude", "Somun göbeği", { sketch: p.sketch("bsk", "Göbek taslağı", YZ(xn), [circle("c", [0, hc], Dg / 2)]), op: "add", h: m, target: b });
      p.add("rib", "extrude", "Göbek ayağı", { sketch: p.sketch("rsk", "Göbek ayağı taslağı", YZ(xn), rect([-Dg * 0.4, -1, Dg * 0.4, hc - Ds / 2 - 4])), op: "add", h: m, target: b });
      p.add("bore", "extrude", "Somun deliği", { sketch: p.sketch("osk", "Somun deliği taslağı", YZ(xn), [circle("c", [0, hc], Ds / 2)]), op: "cut", h: m, flip: 1, target: b });
      p.add("slot", "extrude", "Kızak kanalı", { sketch: p.sketch("ssk", "Kızak kanalı taslağı", YZ(jw), rect([-sl / 2, -hb, sl / 2, 0])), op: "cut", h: back - jw, flip: 1, target: b });
      p.add("under", "extrude", "Lama boşluğu", { sketch: p.sketch("usk", "Lama boşluğu taslağı", YZ(jw), rect([-kw / 2 - 1, -hb, kw / 2 + 1, -hb + kt + 1])), op: "cut", h: back - jw, flip: 1, target: b });
      p.add("feeth", "extrude", "Bağlama delikleri", { sketch: p.sketch("hsk", "Bağlama delikleri taslağı", XY(-hb), [-1, 1].map((i) => circle(`c${i + 1}`, [Lb / 2, i * (foot - 14)], 7))), op: "cut", h: hb, flip: 1, target: b });
      p.add("taps", "extrude", "Çene plakası delikleri", { sketch: p.sketch("tsk", "Plaka delikleri taslağı", YZ(jw), [-1, 1].map((i) => circle(`c${i + 1}`, [i * W * 0.3, Hj - ph / 2], 3.4))), op: "cut", h: 20, target: b });
    },
    spec: spec({ views: [SECTION, LEFT, { ...TOP, hidden: false }], dims: [
      { v: "front", k: "h", a: [0, -hb], b: [Lb, -hb], side: -1 }, { v: "front", k: "h", a: [0, Hj], b: [jw, Hj], side: 1 }, { v: "front", k: "h", a: [xn, -hb], b: [xn + m, -hb], side: -1, tol: "±0,1" }, { v: "front", k: "v", a: [0, -hb], b: [0, Hj], side: -1 }, { v: "front", k: "v", a: [0, -hb], b: [jw, 0], side: -1 }, { v: "front", k: "v", a: [Lb, 0], b: [Lb, hc], side: 1, tol: "±0,05" }, { v: "front", k: "v", a: [Lb, hc - Ds / 2], b: [Lb, hc + Ds / 2], side: 1, pre: "Ø", tol: "H6", name: "bore" }, { v: "front", k: "v", a: [Lb, hc - Dg / 2], b: [Lb, hc + Dg / 2], side: 1, pre: "Ø" },
      { v: "left", k: "h", a: [-W / 2, Hj], b: [W / 2, Hj], side: 1 }, { v: "left", k: "h", a: [-foot, -hb], b: [foot, -hb], side: -1 }, { v: "left", k: "h", a: [-foot + 14, -hb], b: [foot - 14, -hb], side: -1 }, { v: "left", k: "h", a: [-W * 0.3, Hj - ph / 2], b: [W * 0.3, Hj - ph / 2], side: 1 }, { v: "left", k: "v", a: [foot, -hb], b: [foot, -hb + 18], side: 1 }, { v: "left", k: "v", a: [-W * 0.3, Hj - ph / 2], b: [-W / 2, Hj], side: -1 },
      { v: "top", k: "v", a: [back, -sl / 2], b: [back, sl / 2], side: 1, tol: "H7", name: "slot" }, { v: "top", k: "h", a: [jw, -sl / 2], b: [back, -sl / 2], side: -1 }, { v: "top", k: "dia", c: [Lb / 2, foot - 14], r: 7, ang: 50, pre: "2×" }],
    datums: [{ v: "front", p: [jw + op / 2, 0], dir: [0, 1], letter: "A" }, { v: "top", on: "slot", letter: "B" }],
    tols: [{ v: "front", p: [Lb, hc - Ds / 2 + 1], on: "bore", rows: [row("∥", `Ø0,04`, "A"), row("⌖", "Ø0,06", "A", "B")] }, { v: "front", p: [jw, Hj * 0.6], dir: [1, 0], rows: [row("⊥", "0,03", "A")] }, { v: "front", p: [jw + op * 0.85, 0], dir: [0, 1], rows: [row("⏥", "0,03")] }],
    rough: [{ v: "front", p: [jw + op * 0.2, 0], dir: [0, 1], a: "Ra 1,6" }, { v: "front", p: [xn + m * 0.4, hc - Ds / 2], a: "Ra 1,6", inside: 1 }], notes: [`Çene plakası için 2× M8, derinlik 20`, `Lama boşluğu ${kw + 2}×${kt + 1}`] }) }, place([0, 0, 0]));
  // 2 nut, pressed in
  q.add(discPart({ key: "nut", name: `Somun ${t.name}`, mat: mats.nut[0], text: mats.nut[1], bore: [{ L: m, d: t.d - t.P }], S: [{ L: m, d: Ds, fit: code }], faces: false, notes: [`İç diş: ${t.name}-7H`, "Dış çap kenarı 2×15° giriş pahlı"], dims: [] }), place([xn, 0, hc]));
  const nut = q.parts.at(-1); nut.spec.datums.push({ v: "front", on: "d0", letter: "A" }); nut.spec.tols = [{ v: "front", p: [m * 0.3, -t.d / 2 + t.P / 2], inside: 1, rows: [row("◎", "Ø0,05", "A")] }, { v: "front", p: [m * 0.6, Ds / 2], rows: [row("⌭", "0,008")] }]; nut.spec.rough.push({ v: "front", p: [m * 0.2, Ds / 2], a: "Ra 0,8" }); nut.spec.thin.push(...[1, -1].map((i) => ({ v: "front", p: [0, (i * t.d) / 2], q: [m, (i * t.d) / 2] }))); nut.spec.dims = nut.spec.dims.map((x) => (x.name === "bore" ? { ...x, text: t.name + "-7H", pre: "" } : x));
  // 3 screw
  const free = xn + m + hk + 15 - (xm + jm), Ls = Math.max(thread, free - 12), seg = [seat(tip, tl, { fit: "f8" }), seat(t.d, Ls, { thread: 1, d3: t.d3 })];
  const screw = shaftPart({ key: "screw", name: `Vida ${t.name}`, mat: mats.screw[0], text: mats.screw[1], seg, bearings: [0, 0] });
  screw.spec.dims = screw.spec.dims.map((x) => (x.name === "d1" ? { ...x, pre: "", text: `${t.name}-7e` } : x)); screw.spec.tols = [{ v: "front", p: [tl + Ls * 0.4, t.d / 2], dir: [0, 1], rows: [row("↗", "0,05", "A")] }, { v: "front", p: [tl, (tip + t.d) / 4], dir: [-1, 0], rows: [row("⊥", "0,02", "A")] }]; screw.spec.notes.push("Dayanma yüzü Ra 1,6", `Diş dibi çapı Ø${String(t.d3).replace(".", ",")}`);
  q.add(screw, place([xm + jm - tl, 0, hc]));
  // 4 head and 5 handle, both welded
  const xh = xm + jm + Ls - hk;
  q.add({ key: "head", name: "Vida başı", mat: "Çelik", text: "S235", build: (p) => { const b = p.add("body", "extrude", "Vida başı", { sketch: p.sketch("sk", "Baş taslağı", YZ(0), [...rect([-hk / 2, -hk / 2, hk / 2, hk / 2]), circle("c", [0, 0], t.d / 2 + 0.1)]), op: "new", h: hk }); p.add("eye", "extrude", "Kol yuvası", { sketch: p.sketch("esk", "Kol yuvası taslağı", XZ(hk / 2), [circle("c", [hk / 2, 0], dh / 2 + 0.1)]), op: "cut", h: 8, target: b }); },
    spec: spec({ views: [{ ...LEFT, id: "front", at: undefined, hidden: false }, { ...FRONT, id: "side", at: "right", cut: [0, 0, 0], hidden: false }], dims: [{ v: "front", k: "h", a: [-hk / 2, -hk / 2], b: [hk / 2, -hk / 2], side: -1 }, { v: "front", k: "v", a: [-hk / 2, -hk / 2], b: [-hk / 2, hk / 2], side: -1 }, { v: "side", k: "h", a: [0, -hk / 2], b: [hk, -hk / 2], side: -1 }, { v: "side", k: "v", a: [hk, -t.d / 2 - 0.1], b: [hk, t.d / 2 + 0.1], side: 1, pre: "Ø", tol: "H8", name: "bore" }], datums: [{ v: "side", on: "bore", letter: "A" }], tols: [{ v: "side", p: [hk * 0.7, hk / 2], rows: [row("∥", "0,1", "A")] }], notes: [`Kol yuvası Ø${dh} H8, derinlik 8, yan yüzün ortasında`] }) }, place([xh, 0, hc]));
  q.add({ ...cylPart("handle", "Kol", dh, arm + 8, { mat: "Çelik", text: "S235" }), spec: spec({ views: [{ ...FRONT, hidden: false }], dims: [{ v: "front", k: "h", a: [0, -dh / 2], b: [arm + 8, -dh / 2], side: -1 }, { v: "front", k: "v", a: [arm + 8, -dh / 2], b: [arm + 8, dh / 2], side: 1, pre: "Ø", tol: "h9" }], tols: [{ v: "front", p: [arm * 0.4, dh / 2], rows: [row("⏤", "0,2")] }], rough: [{ v: "front", p: [arm * 0.7, dh / 2], a: "Ra 3,2" }] }) }, place([xh + hk / 2, -hk / 2 + 8, hc], [0, -1, 0], [1, 0, 0]));
  // 6 moving jaw with its tongue
  q.add({ key: "jaw", name: "Hareketli çene", mat: mats.body[0], text: mats.body[1],
    build: (p) => {
      const b = p.add("body", "extrude", "Hareketli çene", { sketch: p.sketch("sk", "Çene taslağı", XZ(0), rect([0, 0, jm, Hj])), op: "new", end: "sym", h: W });
      p.add("tongue", "extrude", "Kızak dili", { sketch: p.sketch("tsk", "Kızak dili taslağı", XZ(0), rect([0, -hb + kt + 1.2, jm, 1])), op: "add", end: "sym", h: sl, target: b });
      p.add("bore", "extrude", "Vida ucu deliği", { sketch: p.sketch("bsk", "Vida ucu deliği taslağı", YZ(jm), [circle("c", [0, hc], tip / 2)]), op: "cut", h: tl + 1, target: b });
      p.add("lock", "extrude", "Tespit vidası deliği", { sketch: p.sketch("lsk", "Tespit vidası deliği taslağı", XY(Hj), [circle("c", [jm - tl / 2, 0], 3.4)]), op: "cut", h: Hj - hc, target: b });
      p.add("keep", "extrude", "Lama delikleri", { sketch: p.sketch("ksk", "Lama delikleri taslağı", XY(-hb + kt + 1.2), [circle("c0", [jm * 0.25, 0], 3.4), circle("c1", [jm * 0.75, 0], 3.4)]), op: "cut", h: 20, flip: 1, target: b });
      p.add("taps", "extrude", "Çene plakası delikleri", { sketch: p.sketch("psk", "Plaka delikleri taslağı", YZ(0), [-1, 1].map((i) => circle(`c${i + 1}`, [i * W * 0.3, Hj - ph / 2], 3.4))), op: "cut", h: 20, flip: 1, target: b });
    },
    spec: spec({ views: [SECTION, LEFT], dims: [{ v: "front", k: "h", a: [0, -hb + kt + 1.2], b: [jm, -hb + kt + 1.2], side: -1 }, { v: "front", k: "v", a: [0, 0], b: [0, Hj], side: -1 }, { v: "front", k: "v", a: [jm, 0], b: [jm, hc], side: 1, tol: "±0,05" }, { v: "front", k: "v", a: [jm, hc - tip / 2], b: [jm, hc + tip / 2], side: 1, pre: "Ø", tol: "H8", name: "bore" }, { v: "front", k: "h", a: [jm - tl / 2, Hj], b: [jm, Hj], side: 1 }, { v: "front", k: "h", a: [jm - tl - 1, hc - tip / 2], b: [jm, hc - tip / 2], side: 1 }, { v: "left", k: "h", a: [-W / 2, Hj], b: [W / 2, Hj], side: 1 }, { v: "left", k: "h", a: [-W * 0.3, Hj - ph / 2], b: [W * 0.3, Hj - ph / 2], side: 1 }, { v: "left", k: "v", a: [-W * 0.3, Hj - ph / 2], b: [-W / 2, Hj], side: -1 }, { v: "left", k: "h", a: [-sl / 2, -hb + kt + 1.2], b: [sl / 2, -hb + kt + 1.2], side: -1, tol: "g6", name: "tongue" }, { v: "left", k: "v", a: [sl / 2, -hb + kt + 1.2], b: [W / 2, 0], side: 1, tol: "-0,1/-0,2" }],
      datums: [{ v: "left", p: [-W * 0.42, 0], dir: [0, -1], letter: "A" }, { v: "left", on: "tongue", letter: "B" }], tols: [{ v: "front", p: [0, Hj * 0.6], dir: [-1, 0], rows: [row("⊥", "0,03", "A")] }, { v: "front", p: [jm, hc], on: "bore", rows: [row("∥", "Ø0,04", "A")] }], rough: [{ v: "left", p: [W * 0.32, 0], dir: [0, -1], a: "Ra 1,6" }], notes: ["2× M8 derinlik 20 (çene plakası), 1× M8 (tespit vidası), 2× M8 derinlik 18 (lama)"] }) }, place([xm, 0, 0]));
  // 7 jaw plates, 8 keeper, 9 screws
  q.add(platePart({ key: "plate", name: "Çene plakası", mat: "C45 çelik", text: "C45, 50 HRC", t: tp, tolT: "±0,05", P: box4(-W / 2, -ph / 2, W / 2, ph / 2), holes: [-1, 1].map((i) => ({ x: i * W * 0.3, y: 0, d: 9 })), notes: ["Sıkma yüzü tırtıllı, havşa DIN 74 - F8"] }), onto([jw, 0, Hj - ph / 2]), onto([xm - tp, 0, Hj - ph / 2]));
  q.add(platePart({ key: "keeper", name: "Kızak laması", t: kt, P: box4(-jm / 2, -kw / 2, jm / 2, kw / 2), holes: [-1, 1].map((i) => ({ x: (i * jm) / 4, y: 0, d: 9 })) }), place([xm + jm / 2, 0, -hb + 1]));
  q.add({ ...boltPart("m8", 8, 25, { head: false }), name: "Cıvata M8×25", std: "ISO 10642" }, ...[-1, 1].flatMap((i) => [place([jw + tp, i * W * 0.3, Hj - ph / 2], [-1, 0, 0], [0, -1, 0]), place([xm - tp, i * W * 0.3, Hj - ph / 2])]), ...[0.25, 0.75].map((i) => place([xm + jm * i, 0, -hb + 1], [0, 0, 1], [0, 1, 0], [-1, 0, 0])));
  q.add({ ...boltPart("lock", 8, 16, { head: false }), name: "Tespit vidası M8×16", std: "ISO 4026" }, place([xm + jm - tl / 2, 0, hc + tip / 2 - 1], [0, 0, 1], [0, 1, 0], [-1, 0, 0]));
  q.asm = asmSpec(q, { whole: ["screw", "handle", "m8", "lock"], dims: [{ v: "front", k: "h", a: [jw + tp, Hj], b: [xm - tp, Hj], side: 1 }, { v: "front", k: "h", a: [0, -hb], b: [xh + hk, -hb], side: -1 }, { v: "front", k: "v", a: [0, -hb], b: [0, Hj], side: -1 }, { v: "left", k: "h", a: [-W / 2, Hj], b: [W / 2, Hj], side: 1 }], fits: [{ v: "front", a: [xn + m * 0.75, hc - Ds / 2], b: [xn + m * 0.75, hc + Ds / 2], text: `Ø${Ds} H6/${code}` }],
    notes: [`Vida ile baş çepeçevre köşe kaynak a${aw}`, `Kol ile baş çepeçevre köşe kaynak a${ah}`, `Somun gövdeye ${code} sıkı geçme ile basılır`], table: [["Sıkıştırma kuvveti", `${o.F} N`], ["Çene genişliği", `${W} mm`], ["Çene açıklığı", `${op} mm`]] });
  q.asm.welds = [{ v: "front", p: [xh, hc + t.d / 2], size: `a${aw}`, around: 1 }, { v: "front", p: [xh + hk / 2, hc + dh / 2], size: `a${ah}`, around: 1 }];
  return q;
}

const MAKE = { ...DRIVE, vise, jib, bridge: (v, o) => bridge(v, o, false), mono: (v, o) => bridge(v, o, true), tackle, elevator, tower: (v, o) => hoistOf("Kule vinç kaldırma takımı", v, o), winch: (v, o) => hoistOf("Çekme vinci", v, o) };
export const isProject = (kind) => kind in MAKE;
export function projectOf(kind, v, r) { const q = MAKE[kind]?.(v, r.out); return q || null; }
