// What the technical drawings of single machine elements must say (shaft, key, gears, springs), in the form of machparts.js.
// Bearings, bolts and rings are bought parts and get no drawing.
import { say } from "./machcalc";
import { materialsOf } from "./machmats";
import { FRONT, GENERAL, ISO, LEFT, SECTION, TOP, geoTol, shaftSpec } from "./machparts";
import { keyFor } from "./machtables";

const row = (c, v, ...d) => ({ c, v, d }), empty = () => ({ datums: [], tols: [], rough: [], cuts: [], thin: [] });
const stepAt = (S, x) => { let a = 0; for (let i = 0; i < S.length; i++) { a += S[i].L; if (x <= a + 1e-6) return i; } return S.length - 1; };

function gear(v, g, i) {
  const c = i ? g.a : 0, D = g.bores[i], k = D > 0 && keyFor(D), keyed = k && D + 2 * k.t2 < g.df[i] - g.m, open = D > 0 && D < g.df[i] - g.m, ra = g.da[i] / 2, left = (u, w) => [u - c, w];
  const spec = {
    ...empty(), views: [{ ...SECTION, cut: [0, c, 0] }, { ...LEFT, hidden: false }],
    dims: [{ v: "front", k: "v", a: [0, -ra], b: [0, ra], side: -1, pre: "Ø", tol: "h9" }, { v: "front", k: "h", a: [0, -ra], b: [g.b, -ra], side: -1 }],
    pitch: [{ v: "left", c: left(0, 0), r: g.d[i] / 2 }], notes: [...GENERAL, "Diş yanakları: Ra 1,6"],
    table: [["Modül", say(g.m)], ["Diş sayısı", String(g.z[i])], ["Eş diş sayısı", String(g.z[1 - i])], ["Kavrama açısı", "20°"], ...(g.be ? [["Helis açısı", `${say(g.be)}° ${i ? "sol" : "sağ"}`]] : []), ["Profil kaydırma x", say(g.x[i])], ["Bölüm çapı", `Ø${say(g.d[i])}`], ["Taban çapı", `Ø${say(g.df[i])}`], ["Eksen aralığı", say(g.a)], ["Kalite", "ISO 1328 - 7"]],
  };
  if (open) {
    spec.dims.push({ v: "front", k: "v", a: [g.b, -D / 2], b: [g.b, D / 2], side: 1, pre: "Ø", tol: "H7", name: "bore" });
    spec.datums.push({ v: "front", on: "bore", letter: "A" });
    spec.rough.push({ v: "front", p: [g.b * 0.6, -D / 2], a: "Ra 1,6", inside: 1 });
    spec.tols.push({ v: "front", p: [g.b * 0.6, ra], dir: [0, 1], rows: [row("↗", geoTol(g.da[i], 7), "A")] }, { v: "front", p: [0, ra * 0.8], dir: [-1, 0], rows: [row("↗", geoTol(g.da[i], 7), "A")] });
    if (keyed) {
      const h = k.b / 2, top = D / 2 + k.t2;
      spec.dims.push({ v: "left", k: "h", a: left(-h, top), b: left(h, top), side: 1, tol: "JS9" }, { v: "left", k: "v", a: left(0, -D / 2), b: left(h, top), side: 1, tol: { t: "dev", up: k.b > 6 ? 0.2 : 0.1, lo: 0 } });
      spec.tols.push({ v: "left", p: left(h, D / 2 + k.t2 / 2), rows: [row("⌯", geoTol(k.b, 8), "A")] });
    }
  }
  return { key: `g${i}`, name: i ? "Çark" : "Pinyon", roles: new RegExp(`^(g|gsk|b|bsk)${i}$`), spec };
}
function spring(name, D, z, L, table, notes, more = []) {
  const r = (D + table.d) / 2;
  return [{ key: "body", name, spec: { ...empty(), views: [{ ...FRONT, hidden: false }], dims: [{ v: "front", k: "h", a: [-r, z], b: [r, z], side: -1, pre: "Ø" }, ...(L ? [{ v: "front", k: "v", a: [r, z], b: [r, z + L], side: 1 }] : []), ...more], notes, table: table.rows } }];
}
const WIRE = "Tel: EN 10270-1", ENDS = "Üretim toleransları: DIN 2095";
const SOLO = {
  shaft(v) { const S = v.seg.map((s) => ({ ...s, L: +s.L, d: +s.d })); return [{ key: "body", name: "Mil", spec: shaftSpec(S, [stepAt(S, +v.xA), stepAt(S, +v.xB)]) }]; },
  key(v, k) {
    const z = v.d / 2 - k.t1, h = k.b / 2, end = v.form === "A" ? 0 : h;
    return [{ key: "body", name: `Kama ${k.b}×${k.h}×${k.L}`, spec: {
      ...empty(), views: [{ ...FRONT, hidden: false }, { ...TOP, hidden: false }, { ...LEFT, hidden: false }],
      dims: [{ v: "front", k: "h", a: [0, z], b: [k.L, z], side: -1, tol: { t: "dev", up: 0, lo: k.L > 80 ? -0.5 : k.L > 28 ? -0.3 : -0.2 } }, { v: "top", k: "v", a: [k.L - h + end, -h], b: [k.L - h + end, h], side: 1, tol: "h9" }, { v: "left", k: "v", a: [h, z], b: [h, z + k.h], side: 1, tol: k.b === k.h ? "h9" : "h11" }],
      rough: [{ v: "front", p: [k.L * 0.25, z + k.h], span: [0, k.L], a: "Ra 1,6" }], notes: ["DIN 6885-1", ...GENERAL],
    } }];
  },
  gear: (v, g) => [gear(v, g, 0), gear(v, g, 1)],
  spring: (v, s) => spring("Basma yayı", s.D, 0, s.L0, { d: s.d, rows: [["Tel çapı", say(s.d)], ["Ortalama çap", say(s.D)], ["Etkin sarım", say(s.n)], ["Toplam sarım", say(s.nt)], ["Serbest boy", say(s.L0)], ["Sarım yönü", "sağ"]] }, [WIRE, ENDS, ...(v.ends === "ground" ? ["Uçlar kapalı ve taşlanmış"] : [])]),
  tension: (v, s) => spring("Çekme yayı", s.D, v.LH + s.d, 0, { d: s.d, rows: [["Tel çapı", say(s.d)], ["Ortalama çap", say(s.D)], ["Sarım sayısı", say(s.n)], ["Kanca boyu", say(v.LH)], ["Sarım yönü", "sağ"]] }, [WIRE, "Üretim toleransları: DIN 2097"]),
  torsion: (v, s) => spring("Burulma yayı", s.D, 0, 0, { d: s.d, rows: [["Tel çapı", say(s.d)], ["Ortalama çap", say(s.D)], ["Sarım sayısı", say(s.n)], ["Sarım yönü", "sağ"]] }, [WIRE, "Üretim toleransları: DIN 2194"]),
};
export const isSolo = (kind) => kind in SOLO;
// The parts an element is drawn as: [{ key, name, text, spec, roles?: which features of the model }]
export function soloParts(kind, v, r) {
  const M = materialsOf({ kind, v });
  return SOLO[kind](v, r.out, v).map((p) => ({ ...p, text: M[p.key]?.text || "", spec: { ...p.spec, views: [...p.spec.views, ...(kind === "key" ? [] : [ISO])] } }));
}
