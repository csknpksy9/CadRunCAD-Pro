// The projects of "Projelerim": which parts a calculation needs, where they stand, and what the assembly drawing says.
//   projectOf(kind, v, r) → { name, parts: [part], places: [{ key, m }], asm: spec of the assembly drawing } or null
import { corners, line, outline } from "./machmodel";
import { keyFor } from "./machtables";
import { roundUp } from "./machfields";
import { bevelGaps, wheelGaps, wormThread } from "./machteeth";
import { asmSpec, set } from "./machset";
import { HOISTS } from "./machhoist";
import { vise } from "./visemodel";
import { HUBS } from "./machhubs";
import { bevelUnit, boxNotes, wormUnit } from "./machgear";
import { dieCut } from "./diemodel";
import { dieBend } from "./diebendmodel";
import { dieComp } from "./diecompmodel";
import { dieHem } from "./diehemmodel";
import { dieCurl } from "./diecurlmodel";
import { dieDraw } from "./diedrawmodel";
import { dieProg } from "./dieprogmodel";
import { diePull } from "./diepullmodel";
import { mould } from "./mouldmodel";
import { blow } from "./blowmodel";
import { forge } from "./forgemodel";
import { extrusion } from "./extrusionmodel";
import { powder } from "./powdermodel";
import { rimCut } from "./rimcutmodel";
import { fixture } from "./fixturemodel";
import { fineCut } from "./finecutmodel";
import { trim } from "./trimmodel";
import { pierce } from "./piercemodel";
import { gravity } from "./gravitymodel";
import { porthole } from "./portholemodel";
import { thermoform } from "./thermoformmodel";
import { FRONT, GENERAL, ISO, LEFT, SECTION, TOP, discPart, geoTol, place, shaftPart } from "./machparts";

const row = (c, v, ...d) => ({ c, v, d });
export { place };
export { asmSpec, set };
const seat = (d, L, o) => ({ L, d, r: 0, fit: "", key: 0, ...o });

// ---------- gears ----------
const ang = (a) => `${String(+((a * 180) / Math.PI).toFixed(2)).replace(".", ",")}°`;
const DRIVE = {
  bevel: (v, o) => { const gears = [];
    [0, 1].forEach((i) => { const g = o.g[i], n = i ? "Konik çark" : "Konik pinyon", x0 = g.x0, P = [[x0, g.B / 2], [x0, Math.min(g.inn[0], g.root[0])], [g.inn[1], g.inn[0]], [g.out[1], g.out[0]], [g.bot[1], g.bot[0]], [g.back, g.bot[0]], [g.back, g.hub / 2], [g.end, g.hub / 2], [g.end, g.B / 2]]; if (g.root[0] < g.B / 2 + 2) throw new Error(`${n} göbeği bu mil çapına sığmıyor`);
      const k = keyFor(g.B), da = 2 * g.out[0];
      gears.push({ key: `g${i}`, name: n, mat: "C45 çelik", text: "C45, dişler sertleştirilmiş", build: (m) => { const b = m.add("body", "revolve", n, { sketch: m.sketch("sk", `${n} kesiti`, { std: "XY", d: 0 }, [...outline(corners(P)), { id: "ax", type: "line", layer: "Konstrüksiyon", color: "BYLAYER", p1: [x0 - 5, 0], p2: [g.end + 5, 0] }]), angle: 360, op: "new" }); if (k) { const h = k.b / 2; m.add("key", "extrude", "Kama kanalı", { sketch: m.sketch("ksk", "Kama kanalı", { std: "YZ", d: x0 }, outline(corners([[-h, 0], [h, 0], [h, g.B / 2 + k.t2], [-h, g.B / 2 + k.t2]]))), op: "cut", h: g.end - x0, flip: 1, target: b }); } bevelGaps(m, { mod: o.m, z: o.z[i], dl: o.dl[i], R: o.R, b: o.b, turn: i ? Math.PI + Math.PI / o.z[1] : 0, body: b, name: n }); },
        spec: { views: [SECTION, { ...LEFT, n: [1, 0, 0], x: [0, 1, 0], hidden: false }], dims: [{ v: "front", k: "h", a: [x0, 0], b: [g.end, 0], side: -1 }, { v: "front", k: "h", a: [g.out[1], -g.out[0]], b: [g.end, -g.hub / 2], side: -1, tol: "±0,05" }, { v: "front", k: "v", a: [g.out[1], -g.out[0]], b: [g.out[1], g.out[0]], side: -1, pre: "Ø", tol: "h8" }, { v: "front", k: "v", a: [g.end, -g.B / 2], b: [g.end, g.B / 2], side: 1, pre: "Ø", tol: "H7", name: "bore" }, { v: "front", k: "v", a: [g.end, -g.hub / 2], b: [g.end, g.hub / 2], side: 1, pre: "Ø" }, { v: "front", k: "v", a: [g.back, -g.bot[0]], b: [g.back, g.bot[0]], side: 1, pre: "Ø" }, { v: "front", k: "h", a: [g.back, g.bot[0]], b: [g.end, g.hub / 2], side: 1 }, { v: "front", k: "v", a: [x0, -Math.min(g.inn[0], g.root[0])], b: [x0, Math.min(g.inn[0], g.root[0])], side: -1, pre: "Ø" }, ...(k ? [{ v: "left", k: "h", a: [-k.b / 2, g.B / 2 + k.t2], b: [k.b / 2, g.B / 2 + k.t2], side: 1, tol: "JS9" }, { v: "left", k: "v", a: [0, -g.B / 2], b: [k.b / 2, g.B / 2 + k.t2], side: 1, tol: "+0,2/0" }] : [])], datums: [{ v: "front", on: "bore", letter: "A" }], tols: [{ v: "front", p: [(g.out[1] + g.inn[1]) / 2, (g.out[0] + g.inn[0]) / 2], rows: [row("↗", geoTol(da, 7), "A")] }, { v: "front", p: [g.end, g.hub / 2 - 1], rows: [row("↗", geoTol(da, 6), "A")] }], rough: [{ v: "front", p: [(x0 + g.end) / 2, -g.B / 2], a: "Ra 1,6", inside: 1 }], cuts: [], thin: [], notes: [...GENERAL, "Dişler ISO 2203'e göre gösterilmedi; diş verileri tablodadır"], table: [["Modül (dış)", String(o.m).replace(".", ",")], ["Diş sayısı", String(o.z[i])], ["Eş diş sayısı", String(o.z[1 - i])], ["Bölüm konisi açısı", ang(o.dl[i])], ["Baş konisi açısı", ang(Math.atan2(g.out[0] - g.inn[0], g.out[1] - g.inn[1]))], ["Taban konisi açısı", ang(Math.atan2(g.bot[0] - g.root[0], g.bot[1] - g.root[1]))], ["Dış koni uzunluğu", String(+o.R.toFixed(2)).replace(".", ",")], ["Diş yüksekliği (dışta)", String(+(2.25 * o.m).toFixed(2)).replace(".", ",")], ["Kavrama açısı", "20°"], ["Diş genişliği", String(o.b)], ["Kalite", "ISO 17485 - 7"]] } }); });
    const { q, box, yl, yr, out } = bevelUnit(o, gears), B = o.box; q.asm = asmSpec(q, { views: [{ ...TOP, id: "front", at: undefined, cut: [0, 0, 0], hidden: false, whole: ["pshaft", "wshaft"] }, { ...FRONT, id: "side", at: "below", hidden: false }, ISO], dims: [{ v: "side", k: "v", a: [B.X0, box.bottom], b: [0, 0], side: -1, tol: "±0,2" }, { v: "side", k: "h", a: [0, box.bottom], b: [out, 0], side: -1 }, { v: "front", k: "v", a: [0, yl], b: [0, yr], side: -1 }], table: [["Çevrim oranı", `${o.z[1]}/${o.z[0]}`], ["Modül", String(o.m).replace(".", ",")]], notes: [...boxNotes(220), "Diş boşluğu 0,1 ile 0,15 mm, temas izi diş boyunun ortasında"] }); return q; },
  worm: (v, o) => { const df1 = o.d1 - 2.4 * o.m, px = Math.PI * o.m, tw = o.b2, da2 = o.d2 + 2 * o.m, de = da2 + o.m, hub = roundUp(1.7 * o.bore, 5);
    const worm = (seg, x0, L, tap) => { const w = shaftPart({ key: "worm", name: "Sonsuz vida mili", text: "16MnCr5, sementasyon 58 HRC", seg, bearings: [0, 4], taps: { right: tap } });
      w.spec.notes.push("Vida dişleri ISO 2203'e göre gösterilmedi; diş verileri tablodadır (ZA profili)", "Dişler sertleştirildikten sonra taşlanır, Ra 0,8");
      const threadless = w.build; w.build = (m, ref) => { threadless(m, ref); wormThread(m, { mod: o.m, z1: o.z1, r1: o.d1 / 2, x0, len: L, mid: x0 + L / 2, body: ref("body") }); }; w.spec.thin.push(...[1, -1].map((s) => ({ v: "front", p: [x0, (s * df1) / 2], q: [x0 + L, (s * df1) / 2] }))); w.spec.table = [["Eksenel modül", String(o.m).replace(".", ",")], ["Ağız sayısı", String(o.z1)], ["Bölüm çapı", `Ø${o.d1}`], ["Eksenel hatve", String(+px.toFixed(3)).replace(".", ",")], ["Helis açısı", `${String(+((o.g * 180) / Math.PI).toFixed(3)).replace(".", ",")}° sağ`], ["Kavrama açısı", "20°"], ["Eksen aralığı", String(o.a)], ["Kalite", "DIN 3974 - 7"]]; return w; };
    const rt = o.a - da2 / 2, h = Math.sqrt(Math.max(0, rt * rt - (o.a - de / 2) ** 2)), hw = Math.min(h, tw / 2 - 1), throat = (x) => { const c = x + tw / 2, yb = o.a - Math.sqrt(rt * rt - hw * hw), A = Math.atan2(yb - o.a, -hw), Z = Math.atan2(yb - o.a, hw); return [[x, yb], { p: [c - hw, yb], arc: [[c, o.a], rt, A, Z] }, [c + hw, yb], [x + tw, yb]]; };
    const wheel = discPart({ key: "wheel", name: "Sonsuz vida çarkı", mat: "Pirinç", text: "CuSn12Ni2-C", keyed: true, bore: [{ L: tw + 20, d: o.bore, fit: "H7" }], S: [{ L: 10, d: hub }, { L: tw, d: +(2 * throat(0)[0][1]).toFixed(2), fit: "h9", prof: throat }, { L: 10, d: hub }], table: [["Modül", String(o.m).replace(".", ",")], ["Diş sayısı", String(o.z2)], ["Bölüm çapı", `Ø${o.d2}`], ["Boğaz çapı", `Ø${da2}`], ["Boğaz yarıçapı", `R${String(+rt.toFixed(2)).replace(".", ",")}`], ["Eksen aralığı", `${o.a} ±0,03`], ["Kalite", "DIN 3974 - 7"]], notes: ["Dişler ISO 2203'e göre gösterilmedi; diş verileri tablodadır"] });
    const toothless = wheel.build; wheel.build = (m, ref) => { toothless(m, ref); wheelGaps(m, { mod: o.m, z1: o.z1, r1: o.d1 / 2, a: o.a, z2: o.z2, b: tw, c: 10 + tw / 2, out: de / 2, body: ref("body") }); };
    const { q, box, yo, out } = wormUnit(o, { worm, wheel }), B = o.box; q.asm = asmSpec(q, { views: [{ ...SECTION, whole: ["worm", "vokey"] }, { ...LEFT, cut: [0, 0, 0], hidden: false, whole: ["wshaft"] }, ISO], dims: [{ v: "front", k: "v", a: [-B.X, 0], b: [0, o.a], side: -1, tol: "±0,03" }, { v: "front", k: "v", a: [-B.X, box.bottom], b: [-B.X, 0], side: -1, tol: "±0,2" }, { v: "front", k: "h", a: [0, box.bottom], b: [out, 0], side: -1 }, { v: "left", k: "h", a: [-yo, o.a], b: [yo, o.a], side: 1 }], table: [["Çevrim oranı", `${o.z2}/${o.z1}`], ["Eksenel modül", String(o.m).replace(".", ",")], ["Eksen aralığı", `${o.a} ±0,03`]], notes: [...boxNotes(460), "Çark, temas izi ortada olacak şekilde ayar pullarıyla yerleştirilir"] }); return q; },
};
const MAKE = { ...DRIVE, ...HUBS, fixture: (v, o) => fixture({ ...o, mat: v.mat || "Çelik" }), trim: (v, o) => trim(o), finecut: (v, o) => fineCut(o), rimcut: (v, o) => rimCut(o), pierce: (v, o) => pierce(o), porthole: (v, o) => porthole(o), gravity: (v, o) => gravity(o), lowpress: (v, o) => gravity(o), tilt: (v, o) => gravity(o), diecut: (v, o) => dieCut(o), diebend: (v, o) => dieBend(o), diecomp: (v, o) => dieComp(o), diehem: (v, o) => dieHem(o), diecurl: (v, o) => dieCurl(o), diedraw: (v, o) => dieDraw(o), dieprog: (v, o) => dieProg(o), diepull: (v, o) => diePull(o), diebox: (v, o) => diePull(o), mould: (v, o) => mould(o), thermoset: (v, o) => mould(o), diecast: (v, o) => mould(o), blow: (v, o) => blow(o), forge: (v, o) => forge(o), thermoform: (v, o) => thermoform(o), extrusion: (v, o) => extrusion(o), powder: (v, o) => powder(o), vise, ...HOISTS };
export const isProject = (kind) => kind in MAKE;
export function projectOf(kind, v, r) { const q = MAKE[kind]?.(v, r.out); return q || null; }
