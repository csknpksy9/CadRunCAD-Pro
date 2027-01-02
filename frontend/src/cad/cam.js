// CAM: tools, cutting values and the operations made from what was recognised on a part. Pure functions; the commands are in
// commandsCam.js, the paths come from the server (backend/cam). doc.cam = { mat, post, prog, mach, tools, setups: [{ …, ops }], tbm }.
import { NOBODY } from "./featuredefs";
import { threadOf as namedThread } from "./threads";
import { uid } from "./geom";
import { word } from "@/i18n";
import { COARSE, LIBRARY, TOOL_FIELDS, TOOL_KINDS, kindOf, mm, newTool, toolName, widest } from "./camtools";
import { lensOn, sizesOn } from "./tbm";
import { overhang } from "./turntool";
import { DEEP, SPECIAL, allOf, covers, made, plain, reachOf, slender, softer, unreached } from "./toolfit";

export const R2 = (v, n = 2) => +v.toFixed(n);

// ---------- cutting values ----------
// Common starting values, m/min and per mm of tool diameter: mill (carbide), hss (drilling), tap, turn; fz: feed per tooth, fd: drilling
// feed per turn; ap: roughing depth. The tool maker's table comes first.
export const CUT = {
  "Çelik": { mill: 140, hss: 28, tap: 12, turn: 200, fz: 0.006, fd: 0.018, ap: 0.5 },
  "42CrMo4 (ıslah)": { mill: 100, hss: 16, tap: 7, turn: 150, fz: 0.005, fd: 0.015, ap: 0.4 },
  "Paslanmaz çelik": { mill: 80, hss: 14, tap: 6, turn: 140, fz: 0.0045, fd: 0.014, ap: 0.35 },
  "Dökme demir": { mill: 130, hss: 25, tap: 10, turn: 170, fz: 0.007, fd: 0.02, ap: 0.5 },
  "Alüminyum": { mill: 300, hss: 80, tap: 20, turn: 400, fz: 0.009, fd: 0.025, ap: 0.75 },
  "Alüminyum 7075-T6": { mill: 300, hss: 80, tap: 20, turn: 400, fz: 0.009, fd: 0.025, ap: 0.75 },
  "Pirinç": { mill: 200, hss: 60, tap: 20, turn: 250, fz: 0.008, fd: 0.022, ap: 0.6 },
  "Bakır": { mill: 180, hss: 40, tap: 12, turn: 220, fz: 0.007, fd: 0.02, ap: 0.5 },
  "Titanyum": { mill: 50, hss: 10, tap: 4, turn: 50, fz: 0.004, fd: 0.012, ap: 0.3 },
  "Ti-6Al-4V": { mill: 50, hss: 10, tap: 4, turn: 50, fz: 0.004, fd: 0.012, ap: 0.3 },
  "Plastik": { mill: 250, hss: 60, tap: 15, turn: 300, fz: 0.011, fd: 0.025, ap: 0.8 },
};
// Other names, also of the user's own materials, by what they say. The first that fits counts: a titanium alloy also names its aluminium.
const FAMILY = [[/zamak/i, "Pirinç"], [/magnezyum|\baz\d\d|\bam[56]0/i, "Alüminyum"], [/titan|\bti[- ]?\d|\bgrade ?5\b|inconel|nikel|hastelloy/i, "Titanyum"], [/paslanmaz|stainless|inox|\b1\.4\d{3}\b|\b(aisi ?)?(304|316|303|420|430)l?\b/i, "Paslanmaz çelik"], [/42crmo|34crnimo|50crmo|\b41[34]0\b|ıslah/i, "42CrMo4 (ıslah)"], [/dökme|döküm|cast|\bggg?[- ]?\d*\b|\ben-gj/i, "Dökme demir"], [/al[uü]m|\bal\b|\balmg|\balsi|\balcu|\balzn|\b(2024|5083|5754|6061|6063|6082|7075)\b/i, "Alüminyum"], [/pirinç|brass|\bms ?58\b|\bcuzn/i, "Pirinç"], [/bakır|copper|bronz|\bcu\b|\bcusn/i, "Bakır"], [/\bpom\b|naylon|\bpa\b|\babs\b|\bpla\b|plastik|\bpvc\b|\bpe\b|\bpp\b|\bpc\b|\bpeek\b|\bptfe\b|teflon|delrin|polyamid/i, "Plastik"], [/çelik|steel|\bs\d{3}|\bst ?\d{2}|\bc\d{2}\b|\b\d{2}mn|\b16mncr|\b1\.[0-3]\d{3}\b/i, "Çelik"]];
// The row of the table a material belongs to, or null where nothing is known of it
export const cutName = (mat) => (CUT[mat] ? mat : (mat && FAMILY.find(([re]) => re.test(mat))?.[1]) || null);
// Materials with the same cutting values count as one
export const cutClass = (mat) => { const k = cutName(mat) || "Çelik"; return { "Ti-6Al-4V": "Titanyum", "Alüminyum 7075-T6": "Alüminyum" }[k] || k; };
export const cutOf = (mat) => CUT[cutName(mat) || "Çelik"];
// The features of a fixture in this drawing (doc.mech) that are no workpiece. In the drawing of the fixture itself the part lying in
// it is the workpiece, never its jaws; beside another part all of it is left out. Nothing is, once a body of it was chosen to be machined
export function holders(doc, setups = doc.cam?.setups || []) {
  const M = (doc.mech || []).filter((e) => e.kind === "fixture" && e.comps), all = new Set(M.flatMap((e) => Object.values(e.comps).flat())), own = (id) => String(id).split(/[./]/)[0];
  if (!all.size) return all;
  if (!doc.features.some((f) => !all.has(f.id) && !f.suppressed && !NOBODY.has(f.type))) M.forEach((e) => (e.comps.part || []).forEach((id) => all.delete(id)));
  return setups.some((s) => (s.bodies || []).some((b) => all.has(own(b)))) ? new Set() : all;
}
// The bodies that are machined
export function workpieces(doc, bodies = [], setup) {
  const no = holders(doc), want = setup?.bodies;
  return bodies.filter((b) => b.solid !== false && (want?.length ? want.includes(b.id) : !no.has(String(b.id).split(/[./]/)[0])));
}
// The material of the part where it asks for other cutting values than the chosen one: { name, use }; use is null when nothing is known of it
export function otherMaterial(doc, bodies = [], setup) {
  const cam = doc.cam, L = workpieces(doc, bodies, setup).map((b) => doc.mats?.[b.src || b.id]).filter(Boolean);
  if (!cam) return null;
  for (const name of new Set(L)) { const use = cutName(name); if (use ? cutClass(use) !== cutClass(cam.mat) : cam.mat === "Çelik") return { name, use }; }
  return null;
}

export const POSTS = [["fanuc", "Fanuc"], ["siemens", "Siemens Sinumerik"], ["mazak", "Mazak (EIA/ISO)"], ["heidenhain", "Heidenhain"], ["iso", "Genel ISO"], ["linuxcnc", "LinuxCNC"], ["grbl", "GRBL"], ["pbq", "Mazatrol dosyası (.PBQ, Smooth Ez torna)"], ["mazatrol", "Mazatrol listesi (torna, elle giriş)"]];
export const postName = (k) => (POSTS.find((p) => p[0] === k) || POSTS[0])[1];

// ---------- tools ----------
export { COARSE, LIBRARY, TOOL_FIELDS, TOOL_KINDS, toolName };
const drillOf = (d) => ({ k: "drill", d: R2(d, 3), ang: 118, l: R2(Math.max(20, d * 6), 1), mat: "hss" });

// Of the sizes in the library a plan takes only the ones that most workshops have
const usual = (t) => (t.k === "cutoff" ? true : t.k === "flat" ? [1, 1.5, 2, 3, 4, 5, 6, 8, 10, 12, 16, 20].includes(t.d) : t.k === "face" ? !t.kr && [50, 80].includes(t.d) : t.k === "bull" ? t.d === 10 ? t.rc === 1 : t.d === 16 && t.rc === 2 : t.k === "drill" ? false : true);
// A tool that a plan made for a deep place is no tool for a shallow one: it would only bend there
const reaches = (q, f) => covers(q, f) && (!q.auto || (+q.out || 0) <= Math.max(1.5 * (f.out || 0), 5 * q.d, 50));
// The tools of the document while a plan is made. A tool that is taken from the library gets the next free number.
export class Crib {
  constructor(tools, own = []) { this.tools = [...tools]; this.all = [...tools, ...own, ...LIBRARY.filter(usual)]; }
  put(t) {
    if (this.tools.includes(t)) return t;
    const same = this.tools.find((q) => ["k", "d", "rc", "ang", "pitch", "w", "name", "d1", "taper", "kr", "tip", "ins", "left", "th"].every((f) => (q[f] ?? null) === (t[f] ?? null)) && (!(+t.out > 0) || covers(q, t))); // a tool set to a length out of its holder is not the short one of the same size
    if (same) return same;
    const q = newTool(this.tools, t);
    this.tools.push(q);
    return q;
  }
  // The largest of a kind that ok accepts, or undefined
  most(k, ok = () => true) { const t = this.all.filter((q) => q.k === k && ok(q)).sort((a, b) => (b.d || 0) - (a.d || 0))[0]; return t && this.put(t); }
  // A cutter ground for a gap that none in the library goes into, or undefined where it would be too long for its diameter
  ground(room, deep) { const d = Math.floor(room * 10 + 1e-6) / 10, l = Math.ceil(Math.max(2 * d, (deep || 0) + 1)); return d >= 0.5 && l <= SPECIAL * d ? this.put({ k: "flat", d, z: 2, l, mat: "carb", made: 1 }) : undefined; }
  first(k, ok = () => true) { const t = this.all.find((q) => q.k === k && ok(q)); return t && this.put(t); }
  drill(d) { return this.put(this.tools.find((q) => q.k === "drill" && Math.abs(q.d - d) < 1e-3) || drillOf(d)); }
  // A tool that gets where the part asks for it (toolfit.js): one that is there, a common one, or one worked out for the place
  fit(k, L) {
    const f = allOf(L), same = (q) => q.k === k && Math.abs(q.d - f.d) < 1e-3, own = this.all.find((q) => same(q) && reaches(q, f));
    if (own) return this.put(own);
    const long = (q) => reachOf(k, q), i = this.tools.findIndex((q) => same(q) && q.auto && long(q) === long(f) && slender({ ...allOf([q, f]), k }) <= Math.max(slender(q), slender({ k, ...f }), 5) * 1.25);
    const std = this.all.find((q) => same(q) && !(+q.out > 0) && (q.l || 0) >= f.l), base = i >= 0 ? allOf([this.tools[i], f]) : f, hold = { out: base.out, hd: base.hd, hl: base.hl };
    const t = plain(k, base) && (std || k === "drill") ? { ...(std || { ...drillOf(f.d), l: Math.max(drillOf(f.d).l, base.l) }), ...(i >= 0 ? this.tools[i] : {}), l: Math.max(std?.l || drillOf(f.d).l, base.l), ...hold, out: Math.max(base.out, Math.ceil(Math.max(std?.l || drillOf(f.d).l, base.l) + 3)) } : { ...(i >= 0 ? this.tools[i] : {}), ...made(k, base) };
    if (i >= 0) return (this.tools[i] = { ...t, id: this.tools[i].id, n: this.tools[i].n, auto: 1 });
    const { id, n, ...q } = t;
    return this.add({ ...q, auto: 1 });
  }
  add(t) { const q = newTool(this.tools, t); this.tools.push(q); return q; }
  // The tap of a thread, and the insert that cuts one on a lathe
  tap(m) { const own = (q) => q.k === "tap" && Math.abs(q.d - m.d) < 0.01 && Math.abs((q.pitch || 1) - m.pitch) < 2e-3 && !q.left === !m.left && (q.a || 60) === m.a && !q.t === !m.t; return this.put(this.all.find(own) || { k: "tap", d: R2(m.d, 3), pitch: m.pitch, ...(/^M/.test(m.n) ? {} : { th: m.n, a: m.a }), ...(m.t ? { t: m.t } : {}), ...(m.left ? { left: 1 } : {}), l: R2(Math.max(20, m.d * 2.5), 1), mat: "hss" }); }
  insert(m) { return this.put(this.all.find((q) => q.k === "thread" && (q.ang || 60) === m.a && Math.abs(q.pitch - m.pitch) < 2e-3) || { k: "thread", pitch: m.pitch, ang: m.a, mat: "carb" }); }
  sized(k, d, o) { return this.put(this.tools.find((q) => q.k === k && Math.abs(q.d - d) < 5e-4) || { k, d: R2(d, 3), l: R2(Math.max(20, d * 4), 1), mat: k === "ream" ? "hss" : "carb", ...o }); }
}

// ---------- operations ----------
const T = {
  refs: { k: "refs", l: "Yüzler", t: "refs", acc: ["face"] }, ap: { k: "ap", l: "Paso derinliği", t: "auto" }, ae: { k: "ae", l: "Yana paso", t: "auto" }, allow: { k: "allow", l: "Yan talaş payı", d: 0 }, allowz: { k: "allowz", l: "Taban talaş payı", d: 0 },
  top: { k: "top", l: "Başlangıç Z", none: "kendiliğinden" }, bot: { k: "bot", l: "Bitiş Z", none: "kendiliğinden" }, way: { k: "way", l: "Yön", t: "sel", d: "climb", o: [["climb", "Eş yönlü (climb)"], ["conv", "Zıt yönlü"]] }, ramp: { k: "ramp", l: "Dalma açısı°", d: 3 },
  pattern: { k: "pattern", l: "Desen", t: "sel", d: "offset", o: [["offset", "Kontura paralel"], ["zigzag", "Zikzak"], ["troch", "Trokoidal (tam boy, ince yana paso)"]] }, dir: { k: "dir", l: "Zikzak açısı°", d: 0 }, last: { k: "last", l: "Son paso", d: 0 }, sketches: { k: "sketches", l: "Taslaklar", t: "refs", acc: ["sketch"], id: 1 },
  rest: { k: "rest", l: "Yalnızca kalanı işle", t: "bool" }, comp: { k: "comp", l: "Kumandada telafi (G41)", t: "bool" }, spring: { k: "spring", l: "Boş paso", d: 0 }, below: { k: "below", l: "Altına in", d: 0 }, depth: { k: "depth", l: "Derinlik", none: "modelden" },
  holes: { k: "refs", l: "Delikler", t: "refs", acc: ["face"] }, pilot: { k: "pilot", l: "Ön delik çapı", none: "önceki delmeden" },
};
const HOLE = [T.holes, T.sketches, T.depth, T.top, { ...T.below, d: 1 }, { k: "rp", l: "Yaklaşma", d: 2 }, { k: "dwell", l: "Bekleme (s)", d: 0 }];
// Whether a tool can do an operation
export const fitsOp = (k, t) => { const D = TOOL_KINDS[t.k]; return !!D && (D.on ? D.on.includes(k) || (OPS[k].tools.includes(D.as) && D.as !== "form") : OPS[k].tools.includes(t.k) || OPS[k].tools.includes(D.as)); };
export const OPS = {
  face: { l: "Alın frezeleme", icon: "PanelTop", tools: ["face", "flat", "bull"], p: [T.refs, T.ap, T.ae, T.allowz, T.last, T.dir, T.bot] },
  rough: { l: "Kaba boşaltma", icon: "Layers", tools: ["flat", "bull", "ball", "face"], p: [T.refs, T.ap, T.ae, { ...T.allow, d: 0 }, T.allowz, T.pattern, T.dir, T.rest, T.top, T.bot, T.ramp] },
  pocket: { l: "Cep", icon: "SquareDashedBottom", tools: ["flat", "bull", "ball"], need: "Cep tabanını seçin", p: [{ ...T.refs, l: "Cep tabanları" }, T.ap, T.ae, T.allow, T.allowz, T.last, T.pattern, T.dir, T.rest, T.top, T.ramp] },
  slot: { l: "Kama kanalı (takım genişliğinde)", icon: "RectangleHorizontal", tools: ["flat", "bull", "ball"], need: "Kanalın tabanını seçin", p: [{ ...T.refs, l: "Kanal tabanları" }, T.ap, T.allowz, T.last, T.spring, T.top, T.ramp] },
  contour: { l: "Kontur", icon: "Spline", tools: ["flat", "bull", "ball"], p: [{ ...T.refs, l: "Tabanlar / duvarlar", none: "Parçanın dışı" }, T.ap, T.allow, T.allowz, T.way, { k: "entry", l: "Dalış", t: "sel", d: "ramp", o: [["ramp", "Rampa"], ["plunge", "Düz"]] }, T.below, T.comp, T.spring, T.top, T.bot, { k: "lead", l: "Giriş yayı", none: "kendiliğinden" }] },
  drill: { l: "Delme", icon: "CircleDot", both: 1, tools: ["drill", "spot", "tap", "ream", "bore", "flat", "chamfer"], need: "Deliklerin yüzlerini seçin", p: [{ k: "cycle", l: "Çevrim", t: "sel", d: "drill", o: [["spot", "Punta"], ["drill", "Delme"], ["peck", "Gagalama"], ["chip", "Talaş kırma"], ["ream", "Raybalama"], ["bore", "Baralama"], ["tap", "Kılavuz"]] }, ...HOLE, { k: "q", l: "Gaga boyu", none: "yarıçap", when: (o) => ["peck", "chip"].includes(o.cycle) }, { k: "w", l: "Punta çapı", none: "delik + 0,5", when: (o) => o.cycle === "spot" }] },
  helix: { l: "Helisel delik", icon: "Tornado", tools: ["flat", "bull"], need: "Deliklerin yüzlerini seçin", p: [T.holes, { k: "d", l: "Bitiş çapı", none: "modelden" }, { ...T.ap, l: "Tur başına iniş" }, T.allow, { k: "solid", l: "Dolu malzemeden", t: "bool" }, T.depth, T.top, { ...T.below, d: 0.5 }] },
  threadmill: { l: "Diş frezeleme", icon: "Tornado", tools: ["tmill"], need: "Deliklerin yüzlerini seçin", p: [T.holes, { k: "std", l: "Diş", t: "thread" }, { k: "d", l: "Diş çapı", none: "delikten" }, { k: "pitch", l: "Hatve", none: "takımdan" }, { k: "passes", l: "Paso sayısı", d: 1 }, { k: "left", l: "Sol diş", t: "bool" }, T.depth, T.top] },
  under: { l: "Alttan kesme (T-kanal, kırlangıç)", icon: "AlignVerticalJustifyEnd", tools: ["tslot", "dove", "lolli", "saw"], need: "Alttan kesilecek kanalın tabanını veya duvarlarını seçin", p: [{ ...T.refs, l: "Taban / duvarlar" }, T.ap, T.ae, { k: "wide", l: "Duvardan içeri genişlik", none: "tek geçiş" }, T.allow, T.allowz, T.way] },
  engrave: { l: "Çizgi izleme / kazıma", icon: "PenTool", tools: ["flat", "ball", "chamfer", "bull"], need: "Kenarları veya taslağı seçin", p: [{ ...T.refs, l: "Kenarlar", acc: ["edge"] }, T.sketches, { k: "side", l: "Taraf", t: "sel", d: "on", o: [["on", "Çizginin üstü"], ["out", "Dışı"], ["in", "İçi"]] }, { k: "depth", l: "Derinlik", d: 0.5 }, T.ap, T.allow, T.top] },
  chamfer: { icon: "TriangleRight", l: "Pah kırma / kenar yuvarlatma", tools: ["chamfer", "spot"], need: "Kenarları seçin", p: [{ ...T.refs, l: "Kenarlar", acc: ["edge"] }, { k: "w", l: "Pah (yuvarlatmada takımdan)", d: 0.5 }, { k: "extra", l: "Ucun altta kalması", d: 0.5 }] },
  parallel: { l: "Paralel yüzey", icon: "AlignJustify", tools: ["ball", "bull", "flat"], p: [{ ...T.refs, none: "Bütün parça" }, T.ae, T.allow, T.dir, { k: "oneway", l: "Tek yönlü", t: "bool" }, { k: "a0", l: "En az eğim°", d: 0 }, { k: "a1", l: "En çok eğim°", d: 90 }, { k: "over", l: "Kenardan taşma", d: 0 }, { k: "tol", l: "Hassasiyet", d: 0.01 }, T.bot] },
  waterline: { l: "Sabit Z yüzey", icon: "Waves", tools: ["ball", "bull", "flat"], p: [{ ...T.refs, none: "Bütün parça" }, T.ap, T.allow, T.way, { k: "a0", l: "En az eğim°", d: 0 }, { k: "a1", l: "En çok eğim°", d: 90 }, T.top, T.bot] },
  five: { l: "5 eksen yüzey finişi", icon: "Rotate3d", tools: ["ball"], p: [{ ...T.refs, none: "Bütün parça" }, T.ae, { k: "tilt", l: "En çok eğilme°", d: 30 }, T.allow, T.dir, { k: "a0", l: "En az eğim°", d: 0 }, { k: "a1", l: "En çok eğim°", d: 90 }, { k: "tol", l: "Hassasiyet", d: 0.01 }, T.bot] },
  rotary: { l: "Döner yüzey (sürekli C/A ekseni)", icon: "RefreshCw", both: 1, round: 1, tools: ["ball", "bull", "flat"], p: [{ ...T.refs, none: "Bütün boy" }, { k: "pattern", l: "Desen", t: "sel", d: "around", o: [["around", "Çevresinde halkalar"], ["along", "Eksen boyunca"]] }, T.ae, { k: "ap", l: "Kat kat paso", none: "tek geçiş" }, T.allow, { k: "z0", l: "Eksende başlangıç", none: "modelden" }, { k: "z1", l: "Eksende bitiş", none: "modelden" }, { k: "a0", l: "Başlangıç açısı°", d: 0 }, { k: "a1", l: "Bitiş açısı°", d: 360 }] },
  rline: { l: "Silindirde çizgi izleme", icon: "PenTool", both: 1, round: 1, tools: ["flat", "ball", "chamfer", "bull"], need: "Yuvarlak yüzdeki kenarları veya taslağı seçin", p: [{ ...T.refs, l: "Kenarlar", acc: ["edge"] }, T.sketches, { k: "depth", l: "Derinlik", d: 0.5 }, { k: "ap", l: "Paso derinliği", none: "tek geçiş" }] },
  probe: { l: "Tezgahta ölçme (prob)", icon: "Crosshair", tools: ["probe"], need: "Ölçülecek yüzleri seçin", p: [T.refs, { k: "act", l: "Amaç", t: "sel", d: "set", o: [["set", "Sıfır noktasını düzelt"], ["check", "Ölçüyü denetle, dışındaysa dur"]] }, { k: "tol", l: "Tolerans ±", d: 0.1, when: (o) => o.act === "check" }, { k: "dz", l: "Yan yüzde kenardan aşağı", d: 5 }, { k: "near", l: "Yaklaşma", d: 5 }, { ...T.allow, l: "Yüzeyde duran pay" }] },
  tface: { l: "Alın tornalama", icon: "PanelRight", turn: 1, tools: ["tod"], p: [T.ap, { ...T.allow, l: "Talaş payı" }, T.bot] },
  trough: { l: "Kaba tornalama", icon: "Layers", turn: 1, tools: ["tod"], p: [{ k: "dirn", l: "Paso yönü", t: "sel", d: "z", o: [["z", "Eksen boyunca"], ["x", "Eksene doğru (alın yönü)"]] }, T.ap, { ...T.allow, l: "Talaş payı" }, { k: "into", l: "Kanalların içine gir", t: "bool" }, T.bot] },
  tfinish: { l: "Finiş tornalama", icon: "Spline", turn: 1, tools: ["tod"], p: [{ ...T.allow, l: "Talaş payı" }, { k: "ra", l: "İstenen Ra (µm)", d: 1.6 }, { k: "into", l: "Kanalların içine gir", t: "bool" }, { k: "face", l: "Alnı da işle", t: "bool" }, T.spring, T.bot] },
  tback: { l: "Omuz arkası tornalama", icon: "PanelLeft", turn: 1, tools: ["groove"], p: [{ ...T.allow, l: "Tabanda talaş payı" }, { k: "q", l: "Gaga boyu", d: 0 }, T.bot] },
  tdrill: { l: "Puntadan delme", icon: "CircleDot", turn: 1, tools: ["drill", "spot", "ream"], p: [{ k: "cycle", l: "Çevrim", t: "sel", d: "peck", o: [["peck", "Gagalama"], ["drill", "Delme"], ["ream", "Raybalama"]] }, { k: "q", l: "Gaga boyu", none: "yarıçap" }, { k: "through", l: "Boydan boya", t: "bool" }, T.bot] },
  bore: { l: "Kaba delik tornalama", icon: "Layers2", turn: 1, tools: ["tid"], p: [T.pilot, T.ap, { ...T.allow, l: "Talaş payı" }, T.bot] },
  borefin: { l: "Finiş delik tornalama", icon: "Circle", turn: 1, tools: ["tid"], p: [T.pilot, { ...T.allow, l: "Talaş payı" }, T.spring, T.bot] },
  groove: { l: "Kanal açma", icon: "AlignVerticalSpaceAround", turn: 1, tools: ["groove"], p: [{ k: "z0", l: "Sol Z", d: 0 }, { k: "z1", l: "Sağ Z", d: 0 }, { k: "inside", l: "Delik içinde", t: "bool" }, { ...T.allow, l: "Talaş payı" }, { k: "q", l: "Gaga boyu", d: 0 }] },
  fgroove: { l: "Alın kanalı", icon: "AlignHorizontalSpaceAround", turn: 1, tools: ["gface"], p: [{ k: "d0", l: "İç çap", d: 20 }, { k: "d1", l: "Dış çap", d: 30 }, { k: "depth", l: "Derinlik", d: 3 }, { k: "top", l: "Başlangıç Z", none: "alın" }, { k: "q", l: "Gaga boyu", d: 0 }] },
  thread: { l: "Diş çekme", icon: "Tornado", turn: 1, tools: ["thread"], p: [{ ...T.refs, l: "Diş açılan yüz", none: "uçtan kanala kadar" }, { k: "std", l: "Diş", t: "thread" }, { k: "d", l: "Diş çapı", none: "dış çap" }, { k: "pitch", l: "Hatve", d: 1.5 }, { k: "h", l: "Diş derinliği", none: "hatveden" }, { k: "z1", l: "Başlangıç Z", none: "yüzün ucu / alın" }, { k: "len", l: "Diş boyu", none: "kanala kadar", when: (o) => o.z0 === undefined || o.z0 === "" }, { k: "z0", l: "Bitiş Z", none: "boydan" }, { k: "inside", l: "İç diş", t: "bool" }, { ...T.pilot, when: (o) => o.inside }, { k: "ap", l: "İlk paso", d: 0.25 }, { k: "last", l: "Son paso", d: 0.05 }, { k: "starts", l: "Ağız sayısı", d: 1 }, { ...T.spring, l: "Boş paso" }] },
  partoff: { l: "Kesme (kopartma)", icon: "Scissors", turn: 1, tools: ["groove"], p: [T.bot, { k: "q", l: "Gaga boyu", d: 0 }, { k: "pilot", l: "Ön delik çapı", d: 0 }] },
};

// Values of an operation that were left empty, from the tool and the material: { s, vc, f, fz, ap, ae }. What is written on the tool
// itself (vc, fz per tooth, fn per turn, ap, ae) comes before the table.
export const MAKE_SPEED = { hss: 0.25, coated: 1.25, cer: 2.5, cbn: 1.2, pcd: 2 };
export function autoValues(op, tool, cam) {
  if (!tool) return {};
  const C = cutOf(cam.mat), M = { smax: 8000, fmax: 5000, tmax: 3000, live: undefined, ...cam.mach }, k = kindOf(tool), hss = tool.mat === "hss", make = MAKE_SPEED[tool.mat] || 1, out = {}, turned = OPS[op.k]?.turn;
  const d = Math.max(0.1, tool.k === "form" ? 2 * widest(tool) : tool.k === "round" ? +tool.d1 + 2 * tool.rc : +tool.d || 10), own = (v) => (+v > 0 ? +v : null);
  const turnsAt = (vc, D = d, top = M.smax) => Math.max(1, Math.round(Math.min(top, (1000 * vc) / (Math.PI * D))));
  const S = () => +op.s || out.s, feed = (v) => R2(Math.min(M.fmax, Math.max(v, 1)), v < 10 ? 2 : 0);
  if (turned && op.k !== "tdrill") {
    const slow = { groove: 0.6, tback: 0.6, fgroove: 0.5, partoff: 0.55, thread: 0.5, bore: 0.8, borefin: 0.9, tfinish: 1.15 }[op.k] || 1, rn = own(tool.rc) || 0.4, slim = tool.ins && ["V", "D"].includes(tool.ins) ? 0.75 : 1;
    out.vc = Math.round(own(tool.vc) || C.turn * slow * make); out.smax = M.tmax;
    // roughing takes about half the nose radius per turn; finishing leaves Ra 1,6: f = sqrt(0.032 rn Ra), a round insert more
    const ra = +op.ra || 1.6, fine = Math.min(0.35, Math.sqrt(0.0312 * Math.min(rn, 2) * ra) * 0.9);
    const table = { trough: Math.min(0.45, 0.45 * rn) * slim, bore: Math.min(0.3, 0.35 * rn), tfinish: fine, borefin: fine * 0.9, groove: Math.min(0.15, 0.03 * (+tool.w || 3)), tback: Math.min(0.12, 0.03 * (+tool.w || 3)), fgroove: Math.min(0.1, 0.02 * (+tool.w || 3)), partoff: Math.min(0.12, 0.025 * (+tool.w || 3)), tface: Math.min(0.3, 0.35 * rn) }[op.k] || 0.1;
    out.f = R2(own(tool.fn) || table, 3);
    if (op.k === "thread") out.s = turnsAt(out.vc, +op.d || 20, Math.min(M.tmax, 1500));
    const edge = +tool.le > 0 && tool.ins !== "R" ? 0.33 * tool.le * slim : tool.ins === "R" ? 0.5 * rn : 3;
    if (["tface", "trough", "bore"].includes(op.k)) out.ap = R2(own(tool.ap) || Math.min(edge, C.ap * { tface: 2.4, trough: 6, bore: Math.max(2.8, Math.min(6, 0.2 * (+tool.d || 0))) }[op.k]) * (op.k === "bore" ? Math.min(1, (4 * (+tool.d || 1)) / Math.max(1, +tool.out || 1)) : 1), 1); // a bar that stands out further than four times its diameter takes less
    return out;
  }
  const smax = cam.setups?.some((s) => s.ops?.includes(op) && s.kind === "turn") && op.k !== "tdrill" && +M.lmax ? Math.min(M.smax, +M.lmax) : M.smax;
  if (op.k === "drill" || op.k === "tdrill") {
    const c = op.k === "tdrill" ? (op.cycle === "ream" ? "ream" : "drill") : op.cycle || "drill", v = own(tool.vc) || (c === "tap" ? C.tap * (tool.mat === "hss" ? 1 : 1.8) : c === "ream" ? C.hss * 0.4 : c === "bore" ? C.mill * (hss ? 0.3 : 0.8) : C.hss * (hss ? 1 : tool.k === "idrill" ? 6 : 3)), top = op.k === "tdrill" ? M.tmax : smax;
    out.s = turnsAt(v, d, c === "tap" ? Math.min(top, 1500) : top);
    const turn = c === "tap" ? +tool.pitch || 1 : own(tool.fn) || (c === "ream" ? Math.min(0.5, 0.03 * d) : c === "bore" ? 0.08 : tool.k === "idrill" ? Math.min(0.14, 0.05 + 0.002 * d) : Math.min(0.4, C.fd * d) * (c === "spot" ? 0.5 : 1));
    out.f = op.k === "tdrill" ? R2(turn, 3) : feed(S() * turn * (softer(tool)?.f || 1));
    return out;
  }
  if (op.k === "probe") return { s: 0, f: 100, fz: 1000 };
  const small = op.k === "chamfer" || op.k === "engrave" ? 0.5 : op.k === "under" ? 0.4 : 1, z = +tool.z || 2, slim = tool.k === "saw" ? 0.02 : null, tipD = ["taper", "tball"].includes(tool.k) ? +tool.d : d;
  out.s = turnsAt(own(tool.vc) || C.mill * (tool.k === "saw" ? 0.5 : 1) * make, k === "chamfer" ? d * 0.6 : d, smax);
  out.f = feed(S() * z * (own(tool.fz) || slim || (tool.k === "hfeed" ? Math.min(1, 0.05 * d) : Math.min(tool.k === "face" ? 0.12 : 0.15, C.fz * tipD) * small)));
  out.fz = feed((+op.f || out.f) * (op.k === "helix" ? 0.6 : tool.k === "hfeed" ? 0.15 : 0.3));
  const round = k === "ball" || k === "bull", ap = own(tool.ap), ae = own(tool.ae);
  if (["rough", "pocket"].includes(op.k)) { out.ap = R2(ap || (tool.k === "face" ? 1.5 : tool.k === "hfeed" ? 0.5 * tool.rc : tipD * C.ap * (round ? 0.4 : k === "form" ? 0.5 : 1))); out.ae = R2(ae || tipD * (k === "ball" || tool.k === "tball" ? 0.25 : tool.k === "face" || tool.k === "hfeed" ? 0.6 : 0.45)); }
  // trochoidal: the whole cutting length at once, a thin step sideways, and a higher feed because the chip gets thinner
  if (["rough", "pocket"].includes(op.k) && op.pattern === "troch" && k !== "ball" && tool.k !== "face" && tool.k !== "hfeed") { out.ap = R2(Math.min(2 * tipD, +tool.l || 1e9)); out.ae = R2(Math.min(ae || 1e9, tipD * 0.12)); out.f = feed(out.f * 1.3); }
  if (op.k === "face") { out.ap = R2(ap || Math.min(2, d * C.ap)); out.ae = R2(ae || d * 0.7); }
  if (op.k === "contour") out.ap = R2(ap || tipD * (round || k === "form" ? 0.3 : 1));
  // a cutter that only skims the wall cuts chips far thinner than its feed per tooth: it may run faster, up to 1.8 times
  if (op.k === "contour" && op.skin > 0 && op.skin < d / 4 && !own(tool.fz)) out.f = feed(out.f * Math.min(1.8, 1 / (2 * Math.sqrt((op.skin / d) * (1 - op.skin / d)))));
  if (op.k === "under") { out.ap = R2(ap || (tool.k === "lolli" ? d * 0.1 : (+tool.w || 3) * 0.8)); out.ae = R2(ae || d * 0.15); }
  if (op.k === "helix") out.ap = R2(ap || Math.max(0.1, d * 0.15));
  if (op.k === "engrave") out.ap = R2(ap || Math.max(0.1, tipD * 0.25));
  if (["parallel", "rotary", "five"].includes(op.k)) out.ae = R2(ae || Math.max(0.05, tipD * 0.06));
  if (op.k === "waterline") out.ap = R2(ap || Math.max(0.05, tipD * 0.06));
  const soft = softer(tool); // a long and slender one takes less
  if (soft) { out.f = feed(out.f * soft.f); out.fz = feed(out.fz * soft.f); if (out.ap && !ap) out.ap = Math.max(0.02, R2(out.ap * soft.ap)); }
  return out;
}
export const blank = (v) => v === undefined || v === null || v === "";
// The operation as it is sent: automatic values filled in, whether they are used or not
export function ready(op, cam) {
  const auto = autoValues(op, (cam.tools || []).find((t) => t.id === op.tool), cam), out = { ...op };
  for (const k of Object.keys(auto)) if (blank(out[k]) && !(k === "vc" && !blank(op.s) && op.k !== "thread")) out[k] = auto[k]; // a turning speed typed in turns stays one
  delete out.refsFrom; delete out.mine;
  if (out.aps?.length) out.ap = op.k === "thread" ? out.aps[0] : Math.max(...out.aps); // what stands for all of them: forces, conversational programs
  return out;
}
export const opName = (op) => op.name || OPS[op.k]?.l || op.k;

// ---------- document ----------
export const newCam = (mat) => ({ mat: cutName(mat) || "Çelik", post: "fanuc", prog: { no: 1000 }, mach: { smax: 8000, fmax: 5000, tmax: 3000 }, tools: [], setups: [] });
// What a machine can do, as in backend/cam/machine.py
export const MACHINES = {
  m3: { l: "3 eksen freze", t: "X, Y, Z. Parça bir yönden işlenir; başka yön için yeniden bağlanır.", mill: 1 },
  m4: { l: "4 eksen freze (döner tabla)", t: "Tabla veya divizör parçayı A ya da B ekseninde çevirir: indeksli yüzler ve çevresinde sürekli dönen yol.", mill: 1, tilt: 1 },
  m5: { l: "5 eksen freze", t: "İki döner eksen: her eğik yüz (3+2) ve aynı anda 5 eksen yüzey.", mill: 1, tilt: 2, five: 1 },
  t2: { l: "2 eksen torna", t: "X ve Z. Yalnızca tornalama ve eksende delme.", turn: 1 },
  tc: { l: "C eksenli torna, canlı takımlı", t: "Alından delme ve frezeleme (kutupsal), çevreden eksene bakan delik ve kanal.", turn: 1, live: 1 },
  ty: { l: "C ve Y eksenli torna, canlı takımlı", t: "Alından ve çevreden düz yüzey, cep, kama kanalı ve eksen dışı delik.", turn: 1, live: 1, y: 1 },
  mt: { l: "Çok görevli tezgah (Integrex tipi)", t: "Ayna ve taret yerine B ekseninde dönen freze mili: tornalama ve her yönden frezeleme aynı bağlamada.", turn: 1, live: 1, y: 1, b: 1, tilt: 2, five: 1 },
};
const ANY = { mill: 1, turn: 1, live: 1, y: 1, tilt: 2, five: 1 };
export const machineOf = (cam) => MACHINES[cam?.mach?.kind] || ANY;
// Whether the machine can take a setup: a lathe has no clamping of its own for milling, other directions need axes for them
export function fitsMachine(cam, s) {
  const M = machineOf(cam), b = s.on ? cam.setups.find((q) => q.id === s.on) : s;
  return !!b && !!(b.kind === "turn" ? M.turn && (b === s || M.live) : M.mill && (b === s || M.tilt));
}
// The axis that a body is turned around, or null when it is no turned part. Keyways, flats and cross holes do not matter: the largest
// round faces share one axis, nothing reaches beyond them and they are, with the ends and shoulders, most of the surface.
export function spindleOf(b) {
  const F = b?.faces || [], P = b?.positions, I = b?.indices, dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2], at = (i) => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]], sub = (p, q) => p.map((v, k) => v - q[k]);
  if (!P?.length || !I?.length) return null;
  const off = (p, ax) => { const d = sub(p, ax.o), t = dot(d, ax.n); return Math.hypot(...d.map((v, k) => v - ax.n[k] * t)); };
  const area = (f) => { let a = 0; for (let i = f.s; i < f.s + f.c; i += 3) { const p = at(I[i]), u = sub(at(I[i + 1]), p), v = sub(at(I[i + 2]), p); a += Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2; } return a; };
  const G = []; let all = 0;
  for (const f of F) {
    f.ax && f.t !== "plane" ? (() => { const a = area(f); all += a; const g = G.find((q) => Math.abs(dot(q.ax.n, f.ax.n)) > 1 - 1e-6 && off(f.ax.o, q.ax) < 1e-3); if (g) { g.a += a; if (f.r && a > g.top) { g.f = f; g.top = a; } } else G.push({ ax: f.ax, a, f, top: f.r ? a : 0 }); })() : (all += area(f));
  }
  const g = G.filter((q) => q.top).sort((p, q) => q.a - p.a)[0];
  if (!g) return null;
  const flat = F.filter((f) => f.t === "plane" && f.fr && Math.abs(dot(f.fr.n, g.ax.n)) > 1 - 1e-6).reduce((s, f) => s + area(f), 0);
  let far = 0; for (let i = 0; i < P.length / 3; i++) far = Math.max(far, off(at(i), g.ax));
  const r = Math.max(...F.filter((f) => f.r && f.ax && Math.abs(dot(f.ax.n, g.ax.n)) > 1 - 1e-6 && off(f.ax.o, g.ax) < 1e-3).map((f) => f.r));
  if (r < far * 0.97 || g.a + flat < all * 0.6) return null;
  const n = g.f.ax.n, k = [0, 1, 2].reduce((m, i) => (Math.abs(n[i]) > Math.abs(n[m]) + 1e-9 ? i : m), 0), z = Math.abs(n[2]) > 1 - 1e-9 && Math.hypot(g.ax.o[0], g.ax.o[1]) < 1e-6;
  return { dir: z ? { std: "XY" } : { f: g.f.f, i: g.f.i, n: g.f.n, p: g.f.p }, flip: !z && n[k] < 0 ? 1 : 0, say: z ? "Z" : Math.abs(n[k]) > 1 - 1e-9 ? "XYZ"[k] : "" };
}
export const camOf = (doc) => doc.cam || newCam();
export function newSetup(cam, kind, o = {}) {
  const own = word("Bağlama"); let i = cam.setups.filter((s) => !s.on).length + 1; while (cam.setups.some((s) => s.name === `${own} ${i}`)) i++;
  const table = kind === "mill" && cam.mach?.kind === "m4"; // the zero lies on the axis of the table
  return { id: uid("su"), name: `${own} ${i}`, kind, dir: { std: "XY" }, stock: kind === "turn" ? { k: "cyl", side: 2, top: 1, low: 10 } : { k: "box", side: 2, top: 1, low: 0 }, org: kind === "turn" ? { z: "part" } : table ? (cam.mach.ax === "B" ? { x: 0, y: -1, z: "mid" } : { x: -1, y: 0, z: "mid" }) : { x: -1, y: -1, z: "part" }, clear: 10, wcs: 53 + Math.min(6, i), ops: [], ...o };
}
// Another direction in the same clamping (3+2 axes): shares the stock, the zero and the program of the setup it hangs on
export function newTilt(cam, base, dir) {
  const own = word(base.kind === "turn" ? "Frezeleme yönü" : "Eğik düzlem"); let i = 1; while (cam.setups.some((s) => s.name === `${own} ${i}`)) i++;
  return { id: uid("su"), name: `${own} ${i}`, kind: "mill", on: base.id, dir, clear: 10, ops: [] };
}
// The second spindle takes the part of a turning setup: seen from the other end, in the same program. top: what parting off leaves there
export function newSub(cam, main, top = 0.5) {
  const st = main.stock || {};
  return newSetup(cam, "turn", { name: word("İkinci iş mili"), dir: main.dir, flip: main.flip ? 0 : 1, sub: main.id, ...(main.bodies ? { bodies: main.bodies } : {}), stock: { k: "cyl", side: st.side ?? 2, ...(st.d ? { d: st.d } : {}), ...(st.hole ? { hole: st.hole } : {}), top, low: 0 }, wcs: Math.min(59, (main.wcs || 54) + 1) });
}
// How far the first spindle, or the clamping before (from), has made the part that it hands over: 0 nothing sure, 1 its outside, 2 its hole all through as well
export function handedOver(cam, s) {
  const L = (cam.setups.find((q) => q.id === (s.sub || s.from))?.ops || []).filter((o) => !o.off), has = (...k) => L.some((o) => k.includes(o.k));
  return !has("trough", "tfinish") ? 0 : has("borefin") || L.some((o) => o.k === "tdrill" && o.through && !L.some((q) => q.k === "bore")) ? (L.some((o) => o.k === "tdrill" && o.through) ? 2 : 1) : 1;
}
// What is left for the second spindle of what was found from its side
export function leftFor(cam, s, rows) {
  const done = handedOver(cam, s), refs = new Set(cam.setups.filter((q) => q.id === s.sub || q.on === s.sub).flatMap((q) => q.ops).filter((o) => !o.off).flatMap((o) => o.refs || []).map((r) => r.f));
  return rows.filter((r) => !(done && ["outside", "groove", "behind"].includes(r.k)) && !(done && r.k === "thread" && r.rear) && !(done === 2 && r.k === "inside") && !(r.k === "hole" && r.refs?.length && r.refs.every((q) => refs.has(q.f))));
}
// Tilted planes stay behind the setup that they belong to
export function putTilt(cam, tilt) { const L = [...cam.setups], k = L.reduce((m, s, i) => (s.id === tilt.on || s.on === tilt.on ? i : m), -1); L.splice(k + 1, 0, tilt); return { ...cam, setups: L }; }
// The order in which a clamping is machined, as the program is written: [{ s, ops: [[operation, its place in the setup]], last }]. The main
// setup first, then what is milled from other directions in the same clamping, and the part is cut off at the very end.
const LATE = ["tfinish", "borefin", "groove", "fgroove", "thread", "tback", "contour", "parallel", "waterline", "five", "chamfer", "engrave"]; // as in backend/cam/post.py
export const FINE = (o) => LATE.includes(o.k) || (["drill", "tdrill"].includes(o.k) && ["ream", "bore"].includes(o.cycle));
export function machining(cam, id) {
  const me = cam.setups.find((q) => q.id === id), s = cam.setups.find((q) => q.id === me?.on) || me;
  if (!s) return [];
  const on = cam.setups.filter((q) => q.on === s.id), all = (q) => q.ops.map((o, i) => [o, i]), off = all(s).filter(([o]) => o.k === "partoff"), rest = all(s).filter(([o]) => o.k !== "partoff");
  // on a lathe with milling all the roughing comes first, from every direction, and the finishing at the end of the clamping
  const late = (L) => L.filter(([o]) => FINE(o)), early = (L) => L.filter(([o]) => !FINE(o)), first = (q) => (q.whole ? all(q) : early(all(q))), rest_ = (q) => (q.whole ? [] : late(all(q))), // whole: finished at once, while the other directions have not opened the part yet
    some = (L) => L.some(([o]) => !o.off);
  if (s.kind === "turn" && some(late(rest)) && on.some((q) => some(early(all(q))))) return [{ s, ops: early(rest) }, ...on.map((q) => ({ s: q, ops: first(q) })), { s, ops: late(rest), fine: 1 }, ...on.map((q) => ({ s: q, ops: rest_(q), fine: 1 })).filter((q) => q.ops.length), ...(off.length ? [{ s, ops: off, last: 1 }] : [])];
  return on.length && off.length ? [{ s, ops: rest }, ...on.map((q) => ({ s: q, ops: all(q) })), { s, ops: off, last: 1 }] : [{ s, ops: [...rest, ...off] }, ...on.map((q) => ({ s: q, ops: all(q) }))];
}
// Directions with milling that the chosen control leaves out: the Mazatrol outputs hold turning only
export const leftOut = (cam) => (["pbq", "mazatrol"].includes(cam.post) ? cam.setups.filter((s) => s.on && s.ops.some((o) => !o.off)).map((s) => s.name) : []);
export const dropSetup = (cam, id) => ({ ...cam, setups: cam.setups.filter((s, _, L) => ![s.id, s.on, s.sub, L.find((q) => q.id === s.on)?.sub].includes(id)) });
export const mapSetup = (cam, id, f) => ({ ...cam, setups: cam.setups.map((s) => (s.id === id ? f(s) : s)) });
export const mapOp = (cam, sid, oid, f) => mapSetup(cam, sid, (s) => ({ ...s, ops: s.ops.map((o) => (o.id === oid ? f(o) : o)) }));
export const newOp = (k, tool, o = {}) => ({ id: uid("op"), k, tool: tool?.id, ...o });

// The first tool that suits an operation when the user adds it by hand
export function suits(k, crib, op = {}) {
  const kinds = k === "drill" ? { spot: ["spot"], tap: ["tap"], ream: ["ream"], bore: ["bore"] }[op.cycle] || ["drill"] : OPS[k].tools;
  for (const q of kinds) { const t = crib.tools.find((x) => x.k === q && (q !== "face" || k === "face") && !(op.dia && x.d > op.dia * 0.55)); if (t) return t; }
  const small = op.dia && ["helix", "threadmill"].includes(k) && crib.most(kinds[0], (t) => t.d <= op.dia * 0.55); // the hole decides
  if (small) return small;
  const want = { flat: 10, ball: 6, drill: 8 }[kinds[0]];
  if (kinds[0] === "drill") return crib.drill(want);
  return crib.first(kinds[0], (t) => !want || t.d === want) || crib.first(kinds[0]) || crib.sized(kinds[0], 10);
}

// ---------- from features to operations ----------
const groupBy = (L, f) => [...L.reduce((m, x) => m.set(f(x), [...(m.get(f(x)) || []), x]), new Map()).entries()];
const refsOf = (L) => L.flatMap((x) => x.refs || []);
// Which thread a hole is to get: what the server says of its faces, or the screw of the hole feature that they are named after
export function threadOf(hole, feats) {
  if (hole.th) return hole.th;
  for (const r of hole.refs) { const f = feats.find((x) => x.id === r.f.split("/")[0]); if (f?.type === "hole" && f.params.kind === "tap" && namedThread(f.params.size)) { const t = namedThread(f.params.size); return { n: t.n, d: t.d, pitch: t.P, a: t.a, t: t.t, h: t.hi, left: !!f.params.left }; } }
  return null;
}
// A hole that wants more than drilling and reaming: a counterbore, a countersink, a thread, or a bore that is milled or bored to size
export const wantsMore = (h, feats, ways) => !!(h.bore || h.sink || threadOf(h, feats || []) || ["bore", "helix"].includes(ways?.get(h)?.way));
// ways: Map(hole row → { way, d, note }) from the tolerances (tbm.js); fine: { walls, surface } the same for the rest
// A pocket with two round ends: a keyway
const slotted = (r) => r.corner > 0 && Math.abs(r.room - 2 * r.corner) < 0.02 * r.room + 0.01;
export function plan(rows, setup, cam, o = {}) {
  const crib = new Crib(cam.tools, o.own), feats = o.features || [], ways = o.ways || new Map(), ops = [], add = (k, tool, p) => { const q = newOp(k, tool, p); ops.push(q); return q; }, notes = [], left = rows.filter((r) => r.fit?.why).map((r) => ({ refs: r.refs, why: r.fit.why, t: unreached(r) }));
  rows = rows.filter((r) => !r.fit?.why && !r.fit?.done).map((r) => (r.fit?.near ? { ...r, refs: r.fit.near, depth: r.fit.depth, wall: r.fit.depth } : r)); // of two walls in line only the near one
  if (setup.kind === "turn") { turning(rows, crib, add, notes, { ...o, left, plain: ["pbq", "mazatrol"].includes(cam.post), rimmed: cam.setups.find((s) => s.id === (setup.from || setup.sub))?.ops.some((q) => q.k === "partoff" && q.rim && !q.off) }, setup); return { ops, tools: crib.tools, notes, left }; }
  // a tilted plane is only there for what is square to it: the rest belongs to the clamping
  const tilt = !!setup.on, of = (k) => rows.filter((r) => r.k === k && !(tilt && ["top", "outline", "surface"].includes(k))), slots = o.noY ? of("pocket").filter(slotted) : [], pockets = o.noY ? [] : of("pocket"), steps = o.noY ? [] : of("step"), holes = of("hole"), C = cutOf(cam.mat);
  const curved = of("surface")[0], rest = curved?.refs.filter((r) => !(o.square || []).some((q) => (q.f === r.f && (q.i ?? 0) === (r.i ?? 0)) || (q.all && r.f.split("/")[0] === q.all))), free = rest?.length ? { ...curved, refs: rest } : undefined;
  // without a Y axis only what lies along the axis can be milled from the side: keyways, with a cutter of their own width
  for (const [w, L] of groupBy(slots, (r) => R2(r.room, 2))) add("slot", crib.all.find((t) => t.k === "flat" && Math.abs(t.d - w) < 5e-3 && (!t.l || L.every((r) => t.l >= r.h))) ? crib.most("flat", (t) => Math.abs(t.d - w) < 5e-3 && (!t.l || L.every((r) => t.l >= r.h))) : crib.put({ k: "flat", d: w, z: 2, l: Math.ceil(Math.max(2 * w, ...L.map((r) => r.h + 2))), mat: "carb" }), { refs: refsOf(L), name: `Kama kanalı ${mm(w)} mm` });
  if (o.noY && (of("window").length || of("pocket").length > slots.length || of("step").length || rows.some((r) => r.k === "top" && r.refs?.length))) notes.push("Bu yöndeki bazı yüzler Y ekseni ister; seçili tezgahta Y olmadığı için plana eklenmedi");
  const top = of("top")[0], level = (r) => o.floor?.(r) || {}, fine = [...pockets, ...steps].some((r) => level(r).shift || level(r).fine), LEFT = 0.2; // left on the floors, for a cut of their own
  if (top) add("face", crib.most("face") || crib.most("flat"), { ...(o.top?.shift ? { allowz: o.top.shift } : {}), ...(o.top?.fine ? { last: 0.2 } : {}), ...(o.top?.note ? { note: o.top.note } : {}) });
  // roughing from the main side leaves steps on a slope, no higher than one of its layers
  const slope = tilt && !o.noY ? [...rows.filter((r) => r.k === "top" && r.refs?.length), ...steps] : [], base = tilt ? cam.setups.find((s) => s.id === setup.on) : undefined, cleared = base?.ops.some((q) => q.k === "rough" && !q.refs && !q.off);
  if (base?.ops.some((q) => q.k === "rough" && q.off)) notes.push("Ana bağlamadaki kaba işlem kapalı; eğik yüzde fazla malzeme kalabilir");
  const layer = cleared ? Math.max(...base.ops.filter((q) => q.k === "rough" && !q.refs).map((q) => ready(q, cam).ap || 0)) + 1 : 0;
  // what stiffer cutters do before the one that gets to the floor (stages() in backend/cam/reach.py); what they have cleared is left out after
  const did = (r, n = 9) => (r.fit?.before || []).slice(0, n).map((b) => ({ d: b.d, ...(b.bot != null ? { bot: b.bot } : {}) })), went = (L) => (did(L[0]).length ? { did: did(L[0]) } : {});
  const first = (k, L, p = () => ({})) => { for (const n of [0, 1]) for (const [, G] of groupBy(L.filter((r) => r.fit?.before?.[n]), (r) => { const b = r.fit.before[n]; return [b.d, b.left, b.bot ?? "", reachOf("flat", b), k === "rough" ? r.z : "", JSON.stringify(did(r, n))].join("|"); })) { const b = G[0].fit.before[n]; add(k, crib.fit("flat", G.map((r) => r.fit.before[n])), { refs: refsOf(G), allow: b.left, ...p(G), ...(b.bot != null ? { bot: b.bot } : {}), ...(n ? { did: did(G[0], n) } : {}), name: "Ön boşaltma" }); } };
  first("rough", slope, (G) => ({ bot: R2(G[0].z, 3), ...(layer ? { top: R2(G[0].z + layer, 3) } : {}), ...(level(G[0]).shift ? { allowz: level(G[0]).shift } : {}) }));
  for (const [, L] of groupBy(slope, (r) => `${R2(r.z, 3)}|${r.fit?.clear?.d || 0}|${JSON.stringify(did(r))}`)) { const z = R2(L[0].z, 3), t = L[0].fit?.clear ? crib.fit("flat", L.map((r) => r.fit.clear)) : crib.most("flat", (q) => q.d <= 16); add("rough", t, { refs: refsOf(L), bot: z, ...went(L), ...(L[0].fit?.clear ? { allow: Math.min(...L.map((r) => r.fit.clear.left ?? 0.3)) } : {}), ...(layer ? { top: R2(z + layer, 3) } : {}), ...(level(L[0]).shift ? { allowz: level(L[0]).shift, note: level(L[0]).note } : {}), name: "Eğik yüzü boşaltma" }); }
  // roughing: a part with open steps or curved faces is cleared as a whole, pockets alone one by one
  const fits = (r) => { const w = r.corner ? Math.min(r.corner * 2, r.room * 0.7) : r.room * 0.7; return (t) => t.d <= w + 1e-6; };
  if (!tilt && (steps.length || curved)) {
    const floors = [...pockets, ...steps].map((r) => r.z), big = crib.most("flat", (t) => t.d <= 16 && (!pockets.length || t.d <= Math.max(...pockets.map((r) => r.room)) * 0.7)) || crib.most("flat");
    const bot = floors.length && !curved ? Math.min(...floors) : undefined;
    add("rough", big, { allow: 0.3, ...(fine ? { allowz: LEFT } : {}), ...(curved ? { ap: R2(Math.max(0.5, big.d * 0.15)) } : {}), ...(bot != null ? { bot: R2(bot, 3) } : {}) });
    const need = pockets.filter((r) => r.room * 0.95 < big.d);
    if (need.length) { const t = need.every((r) => r.fit?.clear) ? crib.fit("flat", need.map((r) => ({ ...r.fit.clear, d: Math.min(...need.map((q) => q.fit.clear.d)) }))) : crib.most("flat", (q) => need.every((r) => fits(r)(q)) && q.d < big.d) || crib.ground(Math.min(...need.map((r) => r.corner ? Math.min(r.corner * 2, r.room * 0.7) : r.room * 0.7)), Math.max(...need.map((r) => r.h))); if (t) add("rough", t, { allow: 0.3, ...(fine ? { allowz: LEFT } : {}), rest: 1, name: "Kalanı boşaltma", ...(bot != null ? { bot: R2(bot, 3) } : {}) }); else notes.push("En dar cep için takım, çapının 10 katından uzun olmak zorunda; böyle bir freze yapılamaz. Erozyonla işleyin ya da köşe yarıçapını büyütün"); }
    const wide = (r) => crib.all.filter((t) => t.k === "flat" && t.d <= Math.min(16, r.k === "step" ? 16 : r.room * 0.7)).reduce((m, t) => Math.max(m, t.d), 0);
    if (fine) for (const [, L] of groupBy([...pockets, ...steps].sort((a, b) => b.z - a.z), (r) => [wide(r), R2(r.z, 3), level(r).shift || 0].join())) {
      const d = wide(L[0]), q = level(L[0]);
      if (d) add("pocket", crib.most("flat", (t) => t.d <= d + 1e-9), { refs: refsOf(L), allow: 0.3, top: R2(L[0].z + LEFT + 0.05, 3), ...(q.shift ? { allowz: q.shift } : {}), ...(q.note ? { note: q.note } : {}), name: "Taban finişi" });
    }
  } else { first("pocket", pockets, (G) => (level(G[0]).shift ? { allowz: level(G[0]).shift } : {})); for (const [, L] of groupBy(pockets, (r) => [JSON.stringify(did(r)), r.fit?.clear ? `f${r.fit.clear.d}|${r.fit.clear.left ?? ""}|${reachOf("flat", r.fit.clear)}` : crib.all.filter((t) => t.k === "flat" && t.d <= r.room * 0.7 && t.d <= 16).reduce((m, t) => Math.max(m, t.d), 0), level(r).shift || 0].join())) {
    const f = L[0].fit?.clear, d = f ? f.d : crib.all.filter((t) => t.k === "flat" && t.d <= L[0].room * 0.7 && t.d <= 16).reduce((m, t) => Math.max(m, t.d), 0), q = level(L[0]);
    const t = f ? crib.fit("flat", L.map((r) => r.fit.clear)) : d ? crib.most("flat", (w) => w.d <= d + 1e-9) : crib.ground(Math.min(...L.map((r) => r.room)) * 0.7, Math.max(...L.map((r) => r.h)));
    if (!t) { notes.push("En dar cep için takım, çapının 10 katından uzun olmak zorunda; böyle bir freze yapılamaz. Erozyonla işleyin ya da köşe yarıçapını büyütün"); continue; }
    add("pocket", t, { refs: refsOf(L), allow: f?.left ?? 0.3, last: 0.2, ...went(L), ...(q.shift ? { allowz: q.shift } : {}), ...(q.note ? { note: q.note } : {}) });
  } }
  // openings that go right through: cleared and finished along their walls, a little deeper than the wall is thick
  const open = o.noY ? [] : of("window"), least = (r) => (r.corner ? Math.min(r.corner * 2, 12) : 12);
  const part = (r) => (r.bot != null ? { bot: r.bot, half: 1 } : {}); // half of a long opening: the other half comes from the other side
  for (const [, L] of groupBy(open, (r) => `${r.thru}|${r.bot ?? ""}`)) first("pocket", L, (G) => ({ thru: G[0].thru, ...part(G[0]) }));
  for (const [, L] of groupBy(open, (r) => [JSON.stringify(did(r)), r.fit?.clear ? `f${r.fit.clear.d}|${r.fit.clear.left ?? ""}|${reachOf("flat", r.fit.clear)}` : Math.min(16, r.room * 0.7), r.thru, r.bot ?? ""].join())) {
    const f = L[0].fit?.clear, t = f ? crib.fit("flat", L.map((r) => r.fit.clear)) : crib.most("flat", (q) => q.d <= Math.min(16, L[0].room * 0.7) + 1e-9) || crib.ground(L[0].room * 0.7, L[0].h);
    if (t) add("pocket", t, { refs: refsOf(L), allow: f?.left ?? 0.3, ...went(L), thru: L[0].thru, ...part(L[0]), name: "Açıklık boşaltma" }); else notes.push("En dar cep için takım, çapının 10 katından uzun olmak zorunda; böyle bir freze yapılamaz. Erozyonla işleyin ya da köşe yarıçapını büyütün");
  }
  // holes: spotted, drilled in the order of their diameters, then finished as their tolerance or thread wants
  const jobs = holes.map((h) => ({ h, m: threadOf(h, feats), ...(ways.get(h) || {}) })), drilled = jobs.filter((j) => j.h.d <= 20);
  spots(crib, add, drilled.map((j) => j.h), "Punta");
  const exact = (j) => j.way === "ream" && j.pos && j.h.d >= 8; // a reamer follows the drill, a boring bar goes where it is told
  const pre = (j) => (exact(j) ? j.h.d - 1 : j.way === "ream" ? j.h.d - (j.h.d < 5 ? 0.1 : j.h.d < 14 ? 0.2 : 0.3) : j.way === "bore" ? j.h.d - 0.5 : j.way === "helix" ? j.h.d - Math.min(1, j.h.d * 0.15) : j.h.d);
  for (const [, L] of groupBy(drilled, (j) => `${R2(pre(j), 1 + (R2(pre(j), 1) !== R2(pre(j), 2)))}|${j.h.wall || 0}`).sort((a, b) => parseFloat(a[0]) - parseFloat(b[0]))) {
    const d = R2(pre(L[0]), 1 + (R2(pre(L[0]), 1) !== R2(pre(L[0]), 2))), deep = L.some((j) => j.h.depth > 3 * d);
    add("drill", drillFor(crib, d, L.map((j) => j.h)), { cycle: deep ? "peck" : "drill", refs: L.flatMap((j) => j.h.refs), ...(L[0].h.wall ? { depth: L[0].h.wall } : {}), name: `Delme Ø${mm(d)}` });
  }
  const round = (L, p) => { // milled round, with the largest tool that leaves room for the helix
    for (const [, G] of groupBy(L, (x) => `${x.d}|${x.dep ?? ""}|${x.allow ?? ""}`)) {
      const x = G[0], t = crib.most("flat", (q) => q.d <= Math.min(16, x.d * (x.full ? 0.7 : 0.8))) || crib.ground(x.d * (x.full ? 0.7 : 0.8), x.dep ?? holes.find((h) => h.refs === x.refs)?.depth);
      if (!t) { notes.push(`Ø${mm(x.d)} deliğe giren freze, çapının 10 katından uzun olmak zorunda; böyle bir freze yapılamaz. Deliği raybalayın ya da erozyonla işleyin`); continue; }
      add("helix", t, { refs: refsOf(G), ...(x.full ? { solid: 1 } : {}), ...(x.dep != null ? { depth: R2(x.dep, 3), d: R2(x.d, 4) } : x.set ? { d: R2(x.set, 4) } : {}), ...(x.note ? { note: x.note } : {}), ...p, name: x.name || `Helisel delik Ø${mm(x.d)}` });
    }
  };
  round(jobs.filter((j) => j.h.d > 20).map((j) => ({ refs: j.h.refs, d: j.h.d, full: 1, set: j.way === "bore" || j.way === "ream" ? j.h.d - 0.5 : j.d, note: j.way === "helix" ? j.note : undefined })));
  round(jobs.filter((j) => j.h.d <= 20 && j.way === "helix").map((j) => ({ refs: j.h.refs, d: j.h.d, set: j.d || j.h.d, note: j.note })));
  for (const [d, L] of groupBy(jobs.filter((j) => exact(j) && j.h.d <= 20), (j) => R2(j.h.d - 0.2, 3))) add("drill", crib.sized("bore", d), { cycle: "bore", refs: L.flatMap((j) => j.h.refs), below: 0.5, note: L[0].note, name: `Konum için baralama Ø${mm(d)}` });
  for (const way of ["ream", "bore"]) for (const [, L] of groupBy(jobs.filter((j) => j.way === way), (j) => `${R2(way === "ream" ? j.h.d : j.d || j.h.d, 3)}|${j.h.wall || 0}`))
    {
      const d = R2(way === "ream" ? L[0].h.d : L[0].d || L[0].h.d, 3);
      add("drill", crib.sized(way, d, way === "ream" && L[0].code ? { name: `Rayba Ø${mm(d)} ${L[0].code}` } : {}), { cycle: way, refs: L.flatMap((j) => j.h.refs), ...(L[0].h.wall ? { depth: L[0].h.wall } : {}), below: way === "ream" ? 2 : 0.5, note: L[0].note, name: `${way === "ream" ? "Raybalama" : "Baralama"} Ø${mm(d)}` });
    }
  if (o.noY && holes.some((h) => h.bore || threadOf(h, feats))) notes.push("Bu yöndeki silindirik havşalar ve dişler Y ekseni ister; seçili tezgahta Y olmadığı için plana eklenmedi");
  else {
    const flat = (h) => h.bore.depth - (level({ refs: h.bore.floors || [] }).shift || 0), name = (h) => `Silindirik havşa Ø${mm(h.bore.d)}`, sunk = holes.filter((h) => h.bore), small = (h) => h.bore.d < 6 && (h.bore.d - h.d <= 0.5 || flat(h) <= 5 * h.bore.d);
    // deep inside of the part the end mill that winds its way down would be a needle: a counterbore of full size goes straight down behind the drill
    const sunkBy = (h) => { const f = h.fit?.drill, w = Math.max(f?.ds || 0, h.d, h.fit?.spot?.d || 0); return !small(h) && f && w >= h.bore.d - 1e-6 && f.out > SPECIAL * 0.7 * h.bore.d ? { d: R2(h.bore.d, 2), l: Math.ceil(Math.max(flat(h) + 2, h.bore.d)), out: Math.ceil(f.out), hd: f.hd, hl: f.hl } : null; };
    for (const [, L] of groupBy(sunk.filter(sunkBy), (h) => `${R2(h.bore.d, 2)}|${R2(flat(h), 2)}`)) add("drill", crib.add({ k: "cbore", z: 3, mat: "carb", made: 1, auto: 1, ...allOf(L.map(sunkBy)) }), { cycle: "drill", refs: L.flatMap((q) => q.bore.refs), depth: R2(flat(L[0]), 3), note: level({ refs: L[0].bore.floors || [] }).note, name: name(L[0]) });
    round(sunk.filter((h) => !small(h) && !sunkBy(h)).map((h) => ({ refs: h.bore.refs, d: h.bore.d, dep: flat(h), note: level({ refs: h.bore.floors || [] }).note, full: 1, name: name(h) })));
    // small ones are not milled round with a needle: a cutter of their own size goes straight down, or a drill where the hole below is hardly smaller
    for (const [, L] of groupBy(sunk.filter(small), (h) => `${R2(h.bore.d, 2)}|${R2(flat(h), 2)}|${h.bore.d - h.d <= 0.5 ? R2(h.d, 2) : ""}`)) {
      const h = L[0], d = R2(h.bore.d, 2), dep = flat(h), near = h.bore.d - h.d <= 0.5, tip = near ? h.d / 2 / Math.tan((59 * Math.PI) / 180) : 0;
      const t = near ? { k: "drill", d, ang: 118, mat: "carb" } : { k: "flat", d, z: 2, mat: "carb" }, l = Math.ceil(dep + tip + 2 * d);
      add("drill", crib.put(crib.all.find((q) => q.k === t.k && Math.abs(q.d - d) < 5e-3 && q.l >= dep + tip) || { ...t, l }), { cycle: dep > 2 * d ? "peck" : "drill", refs: L.flatMap((q) => q.bore.refs), depth: R2(dep + tip, 3), name: name(h) });
    }
  }
  for (const [d, L] of groupBy(holes.filter((h) => h.sink), (h) => h.sink.d)) { const t = crib.all.find((q) => ["spot", "chamfer"].includes(q.k) && Math.abs(q.ang - L[0].sink.ang) < 0.5 && q.d >= d) || { k: "spot", d: Math.ceil(d), ang: L[0].sink.ang, l: 20, mat: "hss" }; add("drill", crib.put(t), { cycle: "spot", w: d, refs: refsOf(L), name: `Konik havşa Ø${mm(d)}` }); }
  // threads: tapped up to M24 and G 3/4, larger ones milled; a thread that ends in the hole is cut to its own depth
  for (const [, L] of groupBy(jobs.filter((j) => j.m && !o.noY), ({ h, m }) => [m.n, !!m.left, m.part ? R2(h.top - m.z0, 3) : ""].join())) {
    const { h, m } = L[0], p = { refs: L.flatMap((j) => j.h.refs), ...(m.part ? { depth: R2(h.top - m.z0, 3) } : {}) }, name = `${m.n}${m.left ? " sol" : ""}`;
    if (o.tap !== false && m.d <= 27 && !(m.a === 30 && m.d > 24)) { add("drill", crib.tap(m), { cycle: "tap", ...p, name: `Kılavuz ${name}` }); if (m.t) notes.push(`${m.n} konik diştir; kılavuzun ineceği derinliği diş mastarına göre ayarlayın`); }
    else { const t = crib.most("tmill", (q) => q.d <= 0.7 * h.d && (q.ang || 60) === m.a && ((q.rows || 1) === 1 || (!m.t && m.a !== 30 && Math.abs(q.pitch - m.pitch) < 1e-3))) || crib.put({ k: "tmill", d: Math.min(16, Math.floor(0.6 * h.d) || R2(0.6 * h.d, 1)), pitch: m.pitch, rows: 1, z: 3, ang: m.a, l: R2(Math.max(20, h.depth + 5), 1), mat: "carb" }); add("threadmill", t, { ...p, ...(m.t ? { depth: R2(Math.min(h.top - m.z0, (m.g || 4.5 * m.pitch) + 3 * m.pitch), 3) } : {}), std: m.n, a: m.a, d: m.d, pitch: m.pitch, ...(m.t ? { t: m.t } : {}), ...(m.a === 30 ? { passes: Math.max(2, Math.ceil(m.h)) } : {}), ...(m.left ? { left: 1 } : {}), name: `Diş frezeleme ${name}` }); }
  }
  // finishing of walls
  const allow = (L) => o.walls?.(L) || {}, held = ({ slow, clash, ...p }, t) => {
    if (clash) notes.push("Bir cebin duvarlarındaki toleransların ortaları farklı; anma ölçüsüne işlenir");
    return { ...p, ...(slow < 100 ? { f: Math.round((autoValues({ k: "contour" }, t, cam).f * slow) / 100) } : {}) };
  };
  const thin = (L) => Math.max(...L.map((r) => r.fit?.clear?.left ?? 0.3)); // what clearing leaves on a wall: the finishing cutter feels no more than that
  const widest = (r) => crib.all.filter((t) => t.k === "flat" && t.d <= Math.min(12, r.corner ? Math.min(r.corner * 2, r.k === "step" ? 12 : r.room * 0.9) : r.k === "step" ? 12 : r.room * 0.5) + 1e-6).reduce((m, t) => Math.max(m, t.d), 0);
  for (const [, L] of groupBy([...pockets, ...steps].filter((r) => !r.bare), (r) => [r.fit?.wall ? `f${r.fit.wall.d}|${reachOf("flat", r.fit.wall)}` : widest(r), JSON.stringify(allow([r])), level(r).shift || 0].join())) {
    const d = widest(L[0]), t = L[0].fit?.wall ? crib.fit("flat", L.map((r) => r.fit.wall)) : d ? crib.most("flat", (q) => q.d <= d + 1e-9) : crib.ground(Math.min(...L.map((r) => (r.corner ? Math.min(r.corner * 2, r.k === "step" ? 12 : r.room * 0.9) : r.room * 0.5))), Math.max(...L.map((r) => r.h)));
    if (t) add("contour", t, { refs: refsOf(L), skin: thin(L), name: "Duvar finişi", ...(level(L[0]).shift ? { allowz: level(L[0]).shift } : {}), ...held(allow([L[0]]), t) }); else notes.push("Köşe yarıçapına giren takım, çapının 10 katından uzun olmak zorunda; böyle bir freze yapılamaz. Erozyonla işleyin ya da köşe yarıçapını büyütün");
    if (L.some((r) => r.corner === 0)) notes.push("Bazı ceplerin köşeleri keskin; freze köşede takım yarıçapı kadar malzeme bırakır");
  }
  for (const [, L] of groupBy(open, (r) => [r.fit?.wall ? `f${r.fit.wall.d}|${reachOf("flat", r.fit.wall)}` : Math.min(least(r), r.room * 0.5), r.thru, r.bot ?? "", JSON.stringify(allow([r]))].join())) {
    const t = L[0].fit?.wall ? crib.fit("flat", L.map((r) => r.fit.wall)) : crib.most("flat", (q) => q.d <= Math.min(least(L[0]), L[0].room * 0.5) + 1e-9) || crib.ground(Math.min(least(L[0]), L[0].room * 0.5), L[0].h);
    if (t) add("contour", t, { refs: refsOf(L), thru: L[0].thru, ...part(L[0]), skin: thin(L), name: "Açıklık finişi", ...held(allow([L[0]]), t) }); else notes.push("Köşe yarıçapına giren takım, çapının 10 katından uzun olmak zorunda; böyle bir freze yapılamaz. Erozyonla işleyin ya da köşe yarıçapını büyütün");
    if (L.some((r) => !r.corner)) notes.push("Bazı açıklıkların köşeleri keskin; freze köşede takım yarıçapı kadar malzeme bırakır");
  }
  if (free) {
    const t = crib.most("ball", (q) => q.d <= Math.min(10, free.small ? free.small * 2 : 10) + 1e-6) || crib.most("ball", (q) => q.d <= 2), s = o.surface?.(free, t) || {};
    add("parallel", t, { refs: free.refs, a1: 60, name: "Yüzey finişi", ...s });
    add("waterline", t, { refs: free.refs, a0: 50, name: "Dik yüzey finişi", ...(s.ae ? { ap: s.ae, note: s.note } : {}) });
  }
  if (of("outline")[0]) { const t = crib.most("flat", (q) => q.d <= 12); add("contour", t, { below: 0.5, name: "Dış kontur", ap: R2(t.d * Math.min(1, C.ap * 1.5)), ...held(o.outside || {}, t) }); }
  if (rows.some((r) => r.fit?.share < 0.9)) notes.push("Bazı tabanların dar köşelerine takım girmiyor; oralarda malzeme kalır");
  return { ops, tools: crib.tools, notes: [...new Set(notes)], left };
}
// Spotting and drilling with the room the part leaves around each hole
function spots(crib, add, L, name) {
  for (const [d, G] of groupBy(L.filter((h) => !h.fit || h.fit.spot), (h) => h.fit?.spot?.d || 0)) {
    const f = d && allOf(G.map((h) => h.fit.spot)), t = !d ? crib.first("spot") : crib.tools.find((q) => q.k === "spot" && q.d === d && reaches(q, f)) || crib.add({ ...(crib.all.find((q) => q.k === "spot" && q.d === d && q.ang === 90) || { k: "spot", d, ang: 90, l: 2 * d, mat: "carb" }), id: undefined, n: undefined, auto: 1, out: f.out, hd: f.hd, hl: f.hl, ...(f.ds && f.ds !== d ? { ds: f.ds } : {}) });
    add("drill", t, { cycle: "spot", refs: refsOf(G), ...(d && G.some((h) => h.d + 0.5 > d) ? { w: d } : {}), wide: R2(Math.min(t?.d || 1e9, Math.max(...G.map((h) => h.d)) + 0.5), 3), name }); // wide: how much of the point cuts, for the force
  }
}
const drillFor = (crib, d, L) => (L.length && L.every((h) => h.fit?.drill) ? crib.fit("drill", L.map((h) => ({ ...h.fit.drill, d }))) : crib.drill(d));
const bore = (t) => (t.d || 0) + overhang(t) + 0.6; // the least hole that a boring bar can go into and come off the wall
// The widest drill with inserts that the mouth of a hole takes, no longer than five times its diameter
function wideMouth(hole) {
  const top = hole.z + (hole.tip || 0) + hole.l, L = (hole.mouth || []).filter(([D, z]) => D <= 40 && D > hole.d * (z > hole.z + 0.1 ? 1.3 : 0) && D > 20 && top - z <= 5 * D && top - z > 0.5 * D);
  return L.length ? { D: L[0][0], z: L[0][1], below: L[0][2], depth: top - L[0][1] } : null;
}
// A grooving or parting blade as deep as the place asks for: the narrowest one that is not longer than ten times its width, or null
const blade = (k, room, deep) => { const w = [2, 3, 4, 5, 6, 8, 10].find((v) => v <= room + 1e-6 && deep + 1 <= 10 * v); return w ? { k, w, rc: 0.2, dep: Math.ceil(deep) + 1, mat: "carb", made: 1 } : null; };
// A slim bar with one edge for a hole that no bar in the library goes into: made in solid carbide from about 1 mm on, or null
const slimSize = (D) => (D >= 5 ? Math.floor((D - 0.6) / 1.2) : Math.floor(((D - 0.6) / 1.2) * 10 + 1e-6) / 10);
const slimBar = (crib, D, need) => {
  const d = slimSize(D), out = Math.ceil(Math.max(4 * d, need + 2));
  return d >= 0.8 && out <= DEEP * d ? crib.put({ k: "tid", ins: "D", ang: 55, lead: 3, rc: d < 3 ? 0.1 : 0.2, d, out, mat: "carb", made: 1 }) : null;
};
function turning(rows, crib, add, notes, o, setup) {
  // a shoulder or floor whose length has a tolerance lies where that puts it
  const shifted = (z, same = R2(z, 3)) => { const a = o.lens?.lens?.find((q) => Math.abs(q.z - z) < 0.01)?.a; return a ? R2(z + a, 4) : same; };
  const of = (k) => rows.filter((r) => r.k === k), rough = crib.first("tod", (t) => t.ang >= 60) || crib.first("tod"), fine = crib.first("tod", (t) => t.ang < 60) || rough;
  if (of("front")[0]) add("tface", rough);
  if (of("outside")[0]) add("trough", rough, { allow: 0.4 });
  // turned over, the outside is there already; only the edge that looked towards the chuck is not
  const edge = !of("outside")[0] && !o.rimmed && of("front")[0]?.edge, rim = edge && { bot: R2(of("front")[0].z - edge.l - 0.2, 3) };
  if (edge?.h > 1) add("trough", rough, { allow: 0.4, ...rim });
  const hole = of("inside").find((q) => !q.milled), ways = o.ways || new Map(), more = (h) => wantsMore(h, o.features, ways), beside = of("hole").filter((h) => h.off && !(o.front && more(h))); // o.front: a milling direction on the face takes those in the same clamping
  if (of("inside")[0]?.milled) notes.push("Ortadaki boşluk yuvarlak değil; tornalanmaz, alından frezelenir");
  if (beside.length && o.live === false) { notes.push("Eksen dışı delikler var; seçili tezgahta canlı takım olmadığı için plana eklenmedi"); beside.length = 0; }
  const dish = hole?.bowl?.bar && !o.plain && hole.bowl, wide = hole && !o.plain && !dish && wideMouth(hole); // the units of Mazatrol take one bar for the whole hole
  if (dish) {
    // a cavity that narrows to its floor: the drill makes room, a bar that gets to the axis turns it. Where nobody has such a bar it is made
    const [d, tip] = dish.drill, [D, lead] = dish.bar, reach = Math.ceil(dish.l + 3), own = crib.all.filter((t) => t.k === "tid" && t.d <= D && (t.ang || 80) <= 55 && (t.lead ?? 5) >= lead && (t.lead ?? 5) + (t.ang || 80) <= 88 && (+t.out || 0) >= reach && +t.out <= DEEP * t.d).sort((a, b) => b.d - a.d)[0];
    const bar = crib.put(own && own.d >= 0.7 * D ? own : { k: "tid", ins: "D", ang: 55, lead, rc: D < 3 ? 0.1 : D < 8 ? 0.2 : 0.4, d: D, out: Math.max(reach, Math.ceil(3 * D)), mat: "carb", made: 1 }), p = { pilot: d, tip, bot: shifted(hole.z) };
    add("tdrill", crib.drill(d), { bot: tip, name: `Delme Ø${mm(d)}` });
    add("bore", bar, { ...p, allow: D < 3 ? 0.1 : 0.3, name: "Kavisli boşluğu kaba tornalama" }); add("borefin", bar, { ...p, ...(o.bore || {}), name: "Kavisli boşluğu finiş tornalama" });
  } else if (wide) {
    // the middle of a wide hole goes with a large drill and a stout bar; only what is narrower further in is left to small ones
    const { D, z, below, depth } = wide, size = Math.max(...[12, 16, 20, 25, 32, 40].filter((v) => bore({ d: v }) <= D)), bar = (ins, ang, lead, rc) => crib.put(crib.all.find((t) => t.k === "tid" && t.ins === ins && t.d === size && +t.out >= depth + 3) || { k: "tid", ins, ang, lead, rc, d: size, out: Math.ceil(Math.max(3 * size, depth + 5)), mat: "carb" });
    const big = bar("C", 80, 5, 0.8), slim = bar("D", 55, 3, 0.4), more_ = z > hole.z + 0.1, d = more_ ? Math.min(20, Math.floor(hole.d - 0.8)) : 0, whole = more_ && below - hole.d < 0.02 && hole.d <= 20 && !o.tight, small = whole ? hole.d : d, end = hole.tip ? R2(shifted(hole.z) + (hole.tip * small) / hole.d, 3) : shifted(hole.z), foot = more_ ? z : shifted(z);
    add("tdrill", crib.put({ k: "idrill", d: D, z: 2, l: Math.ceil(depth + 5), mat: "carb" }), { bot: R2(z + 0.3, 3), cycle: "drill", name: `Delme Ø${mm(D)}` });
    add("bore", big, { pilot: D, bot: foot, allow: 0.3 });
    if (big.out > 4 * big.d) notes.push(`Delik barası Ø${mm(big.d)}, ${mm(big.out)} mm dışarıda (çapının ${mm(R2(big.out / big.d, 1))} katı): karbür gövdeli ya da titreşim sönümlü bara kullanın`);
    if (more_ && small >= 1) {
      add("tdrill", crib.drill(small), { bot: shifted(hole.z), ...(hole.through ? { through: 1 } : {}), top: z, name: `Delme Ø${mm(small)}` });
      const b2 = !whole && (crib.most("tid", (t) => t.ang < 60 && bore(t) <= small) || slimBar(crib, small, depth));
      if (b2) { add("bore", b2, { pilot: small, bot: end, from: z, allow: 0.3 }); add("borefin", b2, { pilot: small, bot: end, from: z, ...(o.bore || {}) }); }
      else if (!whole) notes.push(`İç kater Ø${mm(small)} ön deliğe girmiyor; daha ince bir bara tanımlayın`);
    } else if (more_) notes.push("Ortadaki delik kater için çok dar");
    add("borefin", slim, { pilot: D, bot: foot, ...(o.bore || {}) });
  } else if (hole) {
    // A drill alone does not make a size: a flat floor goes to a bar where one goes in, the rest of a small hole to a reamer.
    const straight = Math.abs(hole.big - hole.d) < 0.02, small = hole.d < 5, z = shifted(hole.z), flat = !hole.through && !hole.tip, first = Math.min(20, hole.d < 5 ? Math.floor((hole.d - 0.8) * 2 + 1e-6) / 2 : Math.floor(hole.d - 0.8));
    const barFor = (D, need) => { // what the library has, unless a stouter one can be made for a small hole
      const ok = (t) => bore(t) <= D && (!small || (+t.out || 0) >= need), t = crib.most("tid", (q) => q.ang < 60 && ok(q)) || crib.most("tid", ok);
      return D < 1 ? null : t && !(small && slimSize(D) > t.d + 0.05) ? t : slimBar(crib, D, need) || t || null;
    };
    const whole = straight && hole.d >= 5 && hole.d <= 20 && !o.tight, along = !whole && (!small || flat) ? barFor(first, small ? hole.l : 0) : null, ream = !whole && !along && hole.d >= 0.6 && hole.d <= 20 && (small || straight);
    const thin = !along && (small || ream), d = whole ? hole.d : ream ? R2(hole.d - (small ? 0.1 : hole.d < 14 ? 0.2 : 0.3), 3) : thin ? hole.d : first;
    if (d >= 0.5 && hole.l > DEEP * hole.d) notes.push(`Ø${mm(hole.d)} delik çapının ${mm(R2(hole.l / hole.d, 1))} katı derin: önce kısa matkapla kılavuz delik açın, sonra uzun matkap ya da namlu matkabı kullanın`);
    if (d < 0.5) notes.push("Ortadaki delik kater için çok dar");
    else {
      add("tdrill", crib.drill(d), { bot: z, ...(hole.through ? { through: 1 } : {}), name: `Delme Ø${mm(d)}` });
      const bar = along || (!whole && !straight ? barFor(d, thin ? Math.max(0, hole.l - (hole.slim || 0)) : 0) : null);
      if (!whole && !bar && !straight) notes.push(`İç kater Ø${mm(d)} ön deliğe girmiyor; daha ince bir bara tanımlayın`);
      const mouthed = bar && thin && hole.slim > 0.05 && hole.slim < hole.l, end = mouthed ? R2(z + (hole.tip || 0) + hole.slim - 0.05, 3) : hole.tip ? R2(z + (hole.tip * d) / hole.d, 3) : z; // down the cone to where the drill was; where only the mouth is wider, the bar stays in the mouth
      if (bar) { add("bore", bar, { pilot: d, bot: end, allow: small ? 0.1 : 0.3 }); add("borefin", bar, { pilot: d, bot: end, ...(o.bore || {}) }); }
      if (ream) {
        add("tdrill", crib.sized("ream", hole.d), { cycle: "ream", bot: R2(z + (hole.tip || 0), 3), ...(hole.through ? { through: 1 } : {}), name: `Raybalama Ø${mm(hole.d)}` });
        if (!hole.through) notes.push(`Raybalama Ø${mm(hole.d)}: raybanın ucundaki pah kadar yer dipte tam ölçüye gelmez. Ölçü dibe kadar isteniyorsa deliği o kadar derin modelleyin`);
      } else if (!whole && !bar) notes.push(`Ø${mm(hole.d)} delik yalnız matkapla delindi, ölçüsüne getirilemedi: ne bara ne rayba uyuyor. Ön delikten sonra helisel freze ya da honlama düşünün`);
    }
  }
  // shoulders that look towards the chuck: the turning inserts lean over them and would leave a cone
  const back = of("behind"), room = Math.min(...back.map((q) => q.l)), deep = of("outside")[0] && back.length ? (+setup.stock?.d || of("outside")[0].d + 2 * (setup.stock?.side ?? 2)) / 2 - Math.min(...back.map((q) => q.d)) / 2 : 0;
  if (back.length) {
    const L = crib.all.filter((q) => q.k === "groove" && q.w <= room + 1e-6), t = [...L.filter((q) => (q.dep || 0) >= deep)].sort((a, b) => Math.abs(a.w - 3) - Math.abs(b.w - 3))[0] || blade("groove", Math.min(room, 8), deep) || L.sort((a, b) => (b.dep || 0) - (a.dep || 0))[0] || { k: "groove", w: Math.max(0.5, Math.floor(room * 2) / 2), rc: 0.2, dep: Math.ceil(deep) + 1, mat: "carb" };
    add("tback", crib.put(t), { allow: 0.3, name: "Omuz arkası (aynaya bakan)", ...(o.turned?.sizes ? { sizes: o.turned.sizes } : {}), ...(o.turned?.lens ? { lens: o.turned.lens } : {}) });
    if ((t.dep || 0) < deep) notes.push(`Omuz arkası için kanal kateri ${mm(t.dep || 0)} mm derine iner, ${mm(R2(deep, 1))} mm gerekiyor. Aradaki ${mm(R2(room, 1))} mm boşluğa bundan kalın kalem sığmıyor, daha ince ve uzunu eğilir; burayı parça çevrilince ikinci bağlamada tornalayın`);
  }
  if (of("outside")[0]) add("tfinish", fine, { ...(o.turned || {}) });
  if (edge) add("tfinish", fine, { ...rim, name: "Kenar finişi" });
  for (const g of of("groove")) {
    const t = crib.all.filter((q) => q.k === "groove" && q.w <= g.w + 1e-6).sort((a, b) => b.w - a.w)[0];
    add("groove", crib.put(t || { k: "groove", w: g.w >= 0.5 ? Math.floor(g.w * 2) / 2 : Math.max(0.2, Math.floor(g.w * 20 + 1e-6) / 20), rc: 0, mat: "carb" }), { z0: shifted(g.z0, g.z0), z1: shifted(g.z1, g.z1), name: `Kanal ${mm(g.w)} mm`, ...lensOn(o.lens || {}, sizesOn((o.grooves || []).filter((s) => Math.abs(s.d - g.d) < 1e-3))) });
  }
  // threads on the axis, each with an insert of its own angle
  for (const q of of("thread")) {
    const name = `${q.inner ? "İç" : "Dış"} diş ${q.n}${q.left ? " sol" : ""}`;
    const why = q.z1 - q.z0 < 1.5 * q.pitch ? `${name}: boyu ${mm(R2(q.z1 - q.z0, 2))} mm, hatvesi ${mm(R2(q.pitch, 3))} mm; bir buçuk hatveden kısa yere diş çekilemez, plana alınmadı. Burada diş yoksa dişi modelden silin` : !q.clear ? (q.rear ? `${name}: önünde daha ${q.inner ? "dar" : "büyük"} bir çap var, bu yönden çekilemez; parça çevrilince ikinci bağlamada çekilir` : `${name}: iki yanında da daha ${q.inner ? "dar" : "büyük"} çap var, diş kateri hiçbir yönden giremez; plana alınmadı`) : "";
    if (why) { notes.push(why); o.left?.push({ refs: q.rear && !q.clear ? q.refs || [] : [], why: "dis", t: why }); continue; }
    add("thread", crib.insert(q), { std: q.n, a: q.a, d: q.d, pitch: q.pitch, h: q.h, z1: q.z1, z0: q.z0, auto: 1, ...(q.inner ? { inside: 1, pilot: R2(2 * q.r, 3) } : {}), ...(q.t ? { t: q.t, g: q.g } : {}), ...(q.left ? { left: 1 } : {}), name });
    if (q.left) notes.push(`${name}: sol diş için iş mili dönüş yönünü ve takımın duruşunu kumandada denetleyin`);
  }
  // holes beside the axis, with a driven tool and the spindle as a C axis
  const of1 = (h) => (ways.get(h)?.way === "ream" ? "ream" : "drill");
  spots(crib, add, beside, "Punta (canlı takım)");
  for (const [d, M] of groupBy(beside, (h) => R2(h.d - (of1(h) === "ream" ? (h.d < 14 ? 0.2 : 0.3) : 0), 2)).sort((a, b) => a[0] - b[0])) for (const [w, L] of groupBy(M, (h) => h.wall || 0)) add("drill", drillFor(crib, d, L), { ...(w ? { depth: w } : {}), cycle: L.some((h) => h.depth > 3 * d) ? "peck" : "drill", refs: refsOf(L), name: `Delme Ø${mm(d)} (canlı takım)` });
  for (const [, L] of groupBy(beside.filter((h) => of1(h) === "ream"), (h) => `${h.d}|${h.wall || 0}`)) add("drill", crib.sized("ream", L[0].d), { cycle: "ream", ...(L[0].wall ? { depth: L[0].wall } : {}), refs: refsOf(L), below: 2, note: ways.get(L[0]).note, name: `Raybalama Ø${mm(L[0].d)} (canlı takım)` });
  if (beside.some((h) => ways.get(h) && ["bore", "helix"].includes(ways.get(h).way))) notes.push("Eksen dışındaki bir deliğin toleransı baralama ister; torna planı onu yalnızca deler");
  if (beside.some((h) => h.bore || h.sink || threadOf(h, o.features || []))) notes.push("Eksen dışındaki deliklerin havşası ve dişi bu planda yok; bunun için canlı takımlı bir tezgah seçin, alında elle eklenmiş Frezeleme Yönü varsa silin ve planı yenileyin");
  // off the bar, after everything else (the program puts it behind what is milled in the same clamping, too)
  const out = of("outside")[0], st = setup.stock || {};
  if (out && st.k !== "body") {
    const back = st.low ?? 10, R = (+st.d || out.d + 2 * (st.side ?? 2)) / 2, bored = hole?.through ? hole.d : 0, deep = R - bored / 2;
    if (back < 2) notes.push(`Hamın arkasında ${mm(back)} mm var; parçayı kesmek için yer kalmadığından kesme işlemi eklenmedi. Bağlamada "Arkada (ayna)" değerini büyütün`);
    else {
      const fits = crib.all.filter((t) => t.k === "cutoff" && t.w <= back + 1e-6), t = fits.filter((q) => q.dep >= deep).sort((a, b) => a.w - b.w)[0] || blade("cutoff", back, deep) || fits.sort((a, b) => b.dep - a.dep)[0] || { k: "cutoff", w: Math.min(3, Math.floor(back)), rc: 0.2, dep: Math.ceil(deep) + 1, mat: "carb" };
      add("partoff", crib.put(t), { ...lensOn(o.lens || {}), ...(bored ? { pilot: bored } : {}), ...(out.rim && !bored && !o.plain && out.rim.l <= 1.5 * t.w ? { rim: 1 } : {}), name: "Parçayı kesme" });
      if (t.dep < deep) notes.push(`Kesme kalemi ${mm(t.dep)} mm derine iner, bu çubuk ${mm(R2(deep, 1))} mm ister. Bu kadar ince ve uzun bir kalem eğilir; arkada daha çok çubuk bırakıp daha kalın bir kalem kullanın ya da kalanı testereyle kesin`);
    }
  }
}
// ---------- what is said about it ----------
export const FEATURE_NAMES = { top: "Üst yüz", hole: "Delik", pocket: "Cep", step: "Kademe", window: "Boydan boya açıklık", outline: "Dış kontur", surface: "Eğri yüzey", front: "Alın", outside: "Dış çap", groove: "Kanal", behind: "Aynaya bakan omuz", inside: "Delik (eksende)", thread: "Diş" };
export function featureText(r) {
  const n = FEATURE_NAMES[r.k] || r.k;
  if (r.k === "thread") return `${r.inner ? "İç" : "Dış"} diş ${r.n}, boy ${mm(R2(r.z1 - r.z0, 2))}`;
  if (r.k === "hole") return `${n} Ø${mm(r.d)}${r.th ? ` (${r.th.n})` : ""}, ${r.through ? "boydan boya" : `derinlik ${mm(r.depth)}`}${r.bore ? `, havşa Ø${mm(r.bore.d)}` : r.sink ? `, konik havşa Ø${mm(r.sink.d)}` : ""}`;
  if (["pocket", "step", "window"].includes(r.k)) return `${n}, derinlik ${mm(r.h)}${r.corner ? `, köşe R${mm(r.corner)}` : ""}`;
  if (r.k === "behind") return `${n} Z${mm(r.z)}, yükseklik ${mm(r.h)}`;
  if (r.k === "groove") return `${n} Ø${mm(r.d)}, genişlik ${mm(r.w)}`;
  if (r.k === "outside") return `${n} Ø${mm(r.d)}, boy ${mm(r.l)}`;
  if (r.k === "inside") return `${n} Ø${mm(r.d)}${r.through ? ", boydan boya" : `, derinlik ${mm(r.l)}`}`;
  return r.h != null ? `${n}, ${mm(r.h)} mm` : n;
}
export const minutes = (t) => { const s = Math.round((t || 0) * 60); return s >= 3600 ? `${Math.floor(s / 3600)} sa ${Math.round((s % 3600) / 60)} dk` : s >= 60 ? `${Math.floor(s / 60)} dk ${s % 60} sn` : `${s} sn`; };
