// CAM: tools, cutting values and the operations made from what was recognised on a part. Pure functions; the commands are in
// commandsCam.js, the paths come from the server (backend/cam). doc.cam = { mat, post, prog, mach, tools, setups: [{ …, ops }], tbm }.
import { uid } from "./geom";
import { COARSE, LIBRARY, TOOL_FIELDS, TOOL_KINDS, kindOf, mm, newTool, toolName, widest } from "./camtools";
import { sizesOn } from "./tbm";

const R2 = (v, n = 2) => +v.toFixed(n);

// ---------- cutting values ----------
// Common starting values, m/min and per mm of tool diameter: mill (carbide), hss (drilling), tap, turn; fz: feed per tooth, fd: drilling
// feed per turn; ap: roughing depth. The tool maker's table comes first.
export const CUT = {
  "Çelik": { mill: 140, hss: 28, tap: 12, turn: 200, fz: 0.006, fd: 0.018, ap: 0.5 },
  "Paslanmaz çelik": { mill: 80, hss: 14, tap: 6, turn: 140, fz: 0.0045, fd: 0.014, ap: 0.35 },
  "Dökme demir": { mill: 130, hss: 25, tap: 10, turn: 170, fz: 0.007, fd: 0.02, ap: 0.5 },
  "Alüminyum": { mill: 300, hss: 80, tap: 20, turn: 400, fz: 0.009, fd: 0.025, ap: 0.75 },
  "Pirinç": { mill: 200, hss: 60, tap: 20, turn: 250, fz: 0.008, fd: 0.022, ap: 0.6 },
  "Bakır": { mill: 180, hss: 40, tap: 12, turn: 220, fz: 0.007, fd: 0.02, ap: 0.5 },
  "Titanyum": { mill: 50, hss: 10, tap: 4, turn: 50, fz: 0.004, fd: 0.012, ap: 0.3 },
  "Plastik": { mill: 250, hss: 60, tap: 15, turn: 300, fz: 0.011, fd: 0.025, ap: 0.8 },
};
export const cutOf = (mat) => CUT[mat] || (["POM", "Naylon (PA)", "ABS", "PLA"].includes(mat) ? CUT.Plastik : CUT["Çelik"]);

export const POSTS = [["fanuc", "Fanuc"], ["siemens", "Siemens Sinumerik"], ["mazak", "Mazak (EIA/ISO)"], ["heidenhain", "Heidenhain"], ["iso", "Genel ISO"], ["linuxcnc", "LinuxCNC"], ["grbl", "GRBL"], ["pbq", "Mazatrol dosyası (.PBQ, Smooth Ez torna)"], ["mazatrol", "Mazatrol listesi (torna, elle giriş)"]];
export const postName = (k) => (POSTS.find((p) => p[0] === k) || POSTS[0])[1];

// ---------- tools ----------
export { COARSE, LIBRARY, TOOL_FIELDS, TOOL_KINDS, toolName };
const drillOf = (d) => ({ k: "drill", d: R2(d, 3), ang: 118, l: R2(Math.max(20, d * 6), 1), mat: "hss" });

// Of the sizes in the library a plan takes only the ones that most workshops have
const usual = (t) => (t.k === "cutoff" ? true : t.k === "flat" ? [1, 1.5, 2, 3, 4, 5, 6, 8, 10, 12, 16, 20].includes(t.d) : t.k === "face" ? !t.kr && [50, 80].includes(t.d) : t.k === "bull" ? t.d === 10 ? t.rc === 1 : t.d === 16 && t.rc === 2 : t.k === "drill" ? false : true);
// The tools of the document while a plan is made. A tool that is taken from the library gets the next free number.
export class Crib {
  constructor(tools, own = []) { this.tools = [...tools]; this.all = [...tools, ...own, ...LIBRARY.filter(usual)]; }
  put(t) {
    if (this.tools.includes(t)) return t;
    const same = this.tools.find((q) => ["k", "d", "rc", "ang", "pitch", "w", "name", "d1", "taper", "kr", "tip", "ins", "left"].every((f) => (q[f] ?? null) === (t[f] ?? null)));
    if (same) return same;
    const q = newTool(this.tools, t);
    this.tools.push(q);
    return q;
  }
  // The largest of a kind that ok accepts, or undefined
  most(k, ok = () => true) { const t = this.all.filter((q) => q.k === k && ok(q)).sort((a, b) => (b.d || 0) - (a.d || 0))[0]; return t && this.put(t); }
  first(k, ok = () => true) { const t = this.all.find((q) => q.k === k && ok(q)); return t && this.put(t); }
  drill(d) { return this.put(this.tools.find((q) => q.k === "drill" && Math.abs(q.d - d) < 1e-3) || drillOf(d)); }
  sized(k, d, o) { return this.put(this.tools.find((q) => q.k === k && Math.abs(q.d - d) < 5e-4) || { k, d: R2(d, 3), l: R2(Math.max(20, d * 4), 1), mat: k === "ream" ? "hss" : "carb", ...o }); }
}

// ---------- operations ----------
const T = {
  refs: { k: "refs", l: "Yüzler", t: "refs", acc: ["face"] }, ap: { k: "ap", l: "Paso derinliği", t: "auto" }, ae: { k: "ae", l: "Yana paso", t: "auto" }, allow: { k: "allow", l: "Yan talaş payı", d: 0 }, allowz: { k: "allowz", l: "Taban talaş payı", d: 0 },
  top: { k: "top", l: "Başlangıç Z", none: "kendiliğinden" }, bot: { k: "bot", l: "Bitiş Z", none: "kendiliğinden" }, way: { k: "way", l: "Yön", t: "sel", d: "climb", o: [["climb", "Eş yönlü (climb)"], ["conv", "Zıt yönlü"]] }, ramp: { k: "ramp", l: "Dalma açısı°", d: 3 },
  pattern: { k: "pattern", l: "Desen", t: "sel", d: "offset", o: [["offset", "Kontura paralel"], ["zigzag", "Zikzak"]] }, dir: { k: "dir", l: "Zikzak açısı°", d: 0 }, last: { k: "last", l: "Son paso", d: 0 }, sketches: { k: "sketches", l: "Taslaklar", t: "refs", acc: ["sketch"], id: 1 },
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
  contour: { l: "Kontur", icon: "Spline", tools: ["flat", "bull", "ball"], p: [{ ...T.refs, l: "Tabanlar / duvarlar", none: "Parçanın dışı" }, T.ap, T.allow, T.allowz, T.way, { k: "entry", l: "Dalış", t: "sel", d: "ramp", o: [["ramp", "Rampa"], ["plunge", "Düz"]] }, T.below, T.comp, T.spring, T.top, T.bot, { k: "lead", l: "Giriş yayı", none: "kendiliğinden" }] },
  drill: { l: "Delme", icon: "CircleDot", both: 1, tools: ["drill", "spot", "tap", "ream", "bore", "flat", "chamfer"], need: "Deliklerin yüzlerini seçin", p: [{ k: "cycle", l: "Çevrim", t: "sel", d: "drill", o: [["spot", "Punta"], ["drill", "Delme"], ["peck", "Gagalama"], ["chip", "Talaş kırma"], ["ream", "Raybalama"], ["bore", "Baralama"], ["tap", "Kılavuz"]] }, ...HOLE, { k: "q", l: "Gaga boyu", none: "yarıçap", when: (o) => ["peck", "chip"].includes(o.cycle) }, { k: "w", l: "Punta çapı", none: "delik + 0,5", when: (o) => o.cycle === "spot" }] },
  helix: { l: "Helisel delik", icon: "Tornado", tools: ["flat", "bull"], need: "Deliklerin yüzlerini seçin", p: [T.holes, { k: "d", l: "Bitiş çapı", none: "modelden" }, { ...T.ap, l: "Tur başına iniş" }, T.allow, { k: "solid", l: "Dolu malzemeden", t: "bool" }, T.depth, T.top, { ...T.below, d: 0.5 }] },
  threadmill: { l: "Diş frezeleme", icon: "Tornado", tools: ["tmill"], need: "Deliklerin yüzlerini seçin", p: [T.holes, { k: "d", l: "Diş çapı", none: "delikten" }, { k: "left", l: "Sol diş", t: "bool" }, T.depth, T.top] },
  under: { l: "Alttan kesme (T-kanal, kırlangıç)", icon: "AlignVerticalJustifyEnd", tools: ["tslot", "dove", "lolli", "saw"], need: "Alttan kesilecek kanalın tabanını veya duvarlarını seçin", p: [{ ...T.refs, l: "Taban / duvarlar" }, T.ap, T.ae, { k: "wide", l: "Duvardan içeri genişlik", none: "tek geçiş" }, T.allow, T.allowz, T.way] },
  engrave: { l: "Çizgi izleme / kazıma", icon: "PenTool", tools: ["flat", "ball", "chamfer", "bull"], need: "Kenarları veya taslağı seçin", p: [{ ...T.refs, l: "Kenarlar", acc: ["edge"] }, T.sketches, { k: "side", l: "Taraf", t: "sel", d: "on", o: [["on", "Çizginin üstü"], ["out", "Dışı"], ["in", "İçi"]] }, { k: "depth", l: "Derinlik", d: 0.5 }, T.ap, T.allow, T.top] },
  chamfer: { icon: "TriangleRight", l: "Pah kırma / kenar yuvarlatma", tools: ["chamfer", "spot"], need: "Kenarları seçin", p: [{ ...T.refs, l: "Kenarlar", acc: ["edge"] }, { k: "w", l: "Pah (yuvarlatmada takımdan)", d: 0.5 }, { k: "extra", l: "Ucun altta kalması", d: 0.5 }] },
  parallel: { l: "Paralel yüzey", icon: "AlignJustify", tools: ["ball", "bull", "flat"], p: [{ ...T.refs, none: "Bütün parça" }, T.ae, T.allow, T.dir, { k: "oneway", l: "Tek yönlü", t: "bool" }, { k: "a0", l: "En az eğim°", d: 0 }, { k: "a1", l: "En çok eğim°", d: 90 }, { k: "over", l: "Kenardan taşma", d: 0 }, { k: "tol", l: "Hassasiyet", d: 0.01 }, T.bot] },
  waterline: { l: "Sabit Z yüzey", icon: "Waves", tools: ["ball", "bull", "flat"], p: [{ ...T.refs, none: "Bütün parça" }, T.ap, T.allow, T.way, { k: "a0", l: "En az eğim°", d: 0 }, { k: "a1", l: "En çok eğim°", d: 90 }, T.top, T.bot] },
  five: { l: "5 eksen yüzey finişi", icon: "Rotate3d", tools: ["ball"], p: [{ ...T.refs, none: "Bütün parça" }, T.ae, { k: "tilt", l: "En çok eğilme°", d: 30 }, T.allow, T.dir, { k: "a0", l: "En az eğim°", d: 0 }, { k: "a1", l: "En çok eğim°", d: 90 }, { k: "tol", l: "Hassasiyet", d: 0.01 }, T.bot] },
  rotary: { l: "Döner yüzey (sürekli C/A ekseni)", icon: "RefreshCw", both: 1, round: 1, tools: ["ball", "bull", "flat"], p: [{ ...T.refs, none: "Bütün boy" }, { k: "pattern", l: "Desen", t: "sel", d: "around", o: [["around", "Çevresinde halkalar"], ["along", "Eksen boyunca"]] }, T.ae, { k: "ap", l: "Kat kat paso", none: "tek geçiş" }, T.allow, { k: "z0", l: "Eksende başlangıç", none: "modelden" }, { k: "z1", l: "Eksende bitiş", none: "modelden" }, { k: "a0", l: "Başlangıç açısı°", d: 0 }, { k: "a1", l: "Bitiş açısı°", d: 360 }] },
  rline: { l: "Silindirde çizgi izleme", icon: "PenTool", both: 1, round: 1, tools: ["flat", "ball", "chamfer", "bull"], need: "Yuvarlak yüzdeki kenarları veya taslağı seçin", p: [{ ...T.refs, l: "Kenarlar", acc: ["edge"] }, T.sketches, { k: "depth", l: "Derinlik", d: 0.5 }, { k: "ap", l: "Paso derinliği", none: "tek geçiş" }] },
  tface: { l: "Alın tornalama", icon: "PanelRight", turn: 1, tools: ["tod"], p: [T.ap, { ...T.allow, l: "Talaş payı" }, T.bot] },
  trough: { l: "Kaba tornalama", icon: "Layers", turn: 1, tools: ["tod"], p: [{ k: "dirn", l: "Paso yönü", t: "sel", d: "z", o: [["z", "Eksen boyunca"], ["x", "Eksene doğru (alın yönü)"]] }, T.ap, { ...T.allow, l: "Talaş payı" }, { k: "into", l: "Kanalların içine gir", t: "bool" }, T.bot] },
  tfinish: { l: "Finiş tornalama", icon: "Spline", turn: 1, tools: ["tod"], p: [{ ...T.allow, l: "Talaş payı" }, { k: "ra", l: "İstenen Ra (µm)", d: 1.6 }, { k: "into", l: "Kanalların içine gir", t: "bool" }, { k: "face", l: "Alnı da işle", t: "bool" }, T.spring, T.bot] },
  tdrill: { l: "Puntadan delme", icon: "CircleDot", turn: 1, tools: ["drill", "spot"], p: [{ k: "cycle", l: "Çevrim", t: "sel", d: "peck", o: [["peck", "Gagalama"], ["drill", "Delme"]] }, { k: "q", l: "Gaga boyu", none: "yarıçap" }, { k: "through", l: "Boydan boya", t: "bool" }, T.bot] },
  bore: { l: "Kaba delik tornalama", icon: "Layers2", turn: 1, tools: ["tid"], p: [T.pilot, T.ap, { ...T.allow, l: "Talaş payı" }, T.bot] },
  borefin: { l: "Finiş delik tornalama", icon: "Circle", turn: 1, tools: ["tid"], p: [T.pilot, { ...T.allow, l: "Talaş payı" }, T.spring, T.bot] },
  groove: { l: "Kanal açma", icon: "AlignVerticalSpaceAround", turn: 1, tools: ["groove"], p: [{ k: "z0", l: "Sol Z", d: 0 }, { k: "z1", l: "Sağ Z", d: 0 }, { k: "inside", l: "Delik içinde", t: "bool" }, { ...T.allow, l: "Talaş payı" }, { k: "q", l: "Gaga boyu", d: 0 }] },
  fgroove: { l: "Alın kanalı", icon: "AlignHorizontalSpaceAround", turn: 1, tools: ["gface"], p: [{ k: "d0", l: "İç çap", d: 20 }, { k: "d1", l: "Dış çap", d: 30 }, { k: "depth", l: "Derinlik", d: 3 }, { k: "top", l: "Başlangıç Z", none: "alın" }, { k: "q", l: "Gaga boyu", d: 0 }] },
  thread: { l: "Diş çekme", icon: "Tornado", turn: 1, tools: ["thread"], p: [{ k: "d", l: "Diş çapı", none: "dış çap" }, { k: "pitch", l: "Hatve", d: 1.5 }, { k: "z1", l: "Bitiş Z", none: "arka" }, { k: "z0", l: "Başlangıç Z", none: "alın" }, { k: "inside", l: "İç diş", t: "bool" }, { ...T.pilot, when: (o) => o.inside }, { k: "ap", l: "İlk paso", d: 0.25 }, { k: "last", l: "Son paso", d: 0.05 }, { k: "starts", l: "Ağız sayısı", d: 1 }, { ...T.spring, l: "Boş paso" }] },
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
    const slow = { groove: 0.6, fgroove: 0.5, partoff: 0.55, thread: 0.5, bore: 0.8, borefin: 0.9, tfinish: 1.15 }[op.k] || 1, rn = own(tool.rc) || 0.4, slim = tool.ins && ["V", "D"].includes(tool.ins) ? 0.75 : 1;
    out.vc = Math.round(own(tool.vc) || C.turn * slow * make); out.smax = M.tmax;
    // roughing takes about half the nose radius per turn; finishing leaves Ra 1,6: f = sqrt(0.032 rn Ra), a round insert more
    const ra = +op.ra || 1.6, fine = Math.min(0.35, Math.sqrt(0.0312 * Math.min(rn, 2) * ra) * 0.9);
    const table = { trough: Math.min(0.45, 0.45 * rn) * slim, bore: Math.min(0.3, 0.35 * rn), tfinish: fine, borefin: fine * 0.9, groove: Math.min(0.15, 0.03 * (+tool.w || 3)), fgroove: Math.min(0.1, 0.02 * (+tool.w || 3)), partoff: Math.min(0.12, 0.025 * (+tool.w || 3)), tface: Math.min(0.3, 0.35 * rn) }[op.k] || 0.1;
    out.f = R2(own(tool.fn) || table, 3);
    if (op.k === "thread") out.s = turnsAt(out.vc, +op.d || 20, Math.min(M.tmax, 1500));
    const edge = +tool.le > 0 && tool.ins !== "R" ? 0.33 * tool.le * slim : tool.ins === "R" ? 0.5 * rn : 3;
    if (["tface", "trough", "bore"].includes(op.k)) out.ap = R2(own(tool.ap) || Math.min(edge, C.ap * { tface: 2.4, trough: 6, bore: 2.8 }[op.k]) , 1);
    return out;
  }
  const smax = cam.setups?.some((s) => s.ops?.includes(op) && s.kind === "turn") && op.k !== "tdrill" && +M.lmax ? Math.min(M.smax, +M.lmax) : M.smax;
  if (op.k === "drill" || op.k === "tdrill") {
    const c = op.k === "tdrill" ? "drill" : op.cycle || "drill", v = own(tool.vc) || (c === "tap" ? C.tap * (tool.mat === "hss" ? 1 : 1.8) : c === "ream" ? C.hss * 0.4 : c === "bore" ? C.mill * (hss ? 0.3 : 0.8) : C.hss * (hss ? 1 : tool.k === "idrill" ? 6 : 3)), top = op.k === "tdrill" ? M.tmax : smax;
    out.s = turnsAt(v, d, c === "tap" ? Math.min(top, 1500) : top);
    const turn = c === "tap" ? +tool.pitch || 1 : own(tool.fn) || (c === "ream" ? Math.min(0.5, 0.03 * d) : c === "bore" ? 0.08 : tool.k === "idrill" ? Math.min(0.14, 0.05 + 0.002 * d) : Math.min(0.4, C.fd * d) * (c === "spot" ? 0.5 : 1));
    out.f = op.k === "tdrill" ? R2(turn, 3) : feed(S() * turn);
    return out;
  }
  const small = op.k === "chamfer" || op.k === "engrave" ? 0.5 : op.k === "under" ? 0.4 : 1, z = +tool.z || 2, slim = tool.k === "saw" ? 0.02 : null, tipD = ["taper", "tball"].includes(tool.k) ? +tool.d : d;
  out.s = turnsAt(own(tool.vc) || C.mill * (tool.k === "saw" ? 0.5 : 1) * make, k === "chamfer" ? d * 0.6 : d, smax);
  out.f = feed(S() * z * (own(tool.fz) || slim || (tool.k === "hfeed" ? Math.min(1, 0.05 * d) : Math.min(tool.k === "face" ? 0.12 : 0.15, C.fz * tipD) * small)));
  out.fz = feed((+op.f || out.f) * (op.k === "helix" ? 0.6 : tool.k === "hfeed" ? 0.15 : 0.3));
  const round = k === "ball" || k === "bull", ap = own(tool.ap), ae = own(tool.ae);
  if (["rough", "pocket"].includes(op.k)) { out.ap = R2(ap || (tool.k === "face" ? 1.5 : tool.k === "hfeed" ? 0.5 * tool.rc : tipD * C.ap * (round ? 0.4 : k === "form" ? 0.5 : 1))); out.ae = R2(ae || tipD * (k === "ball" || tool.k === "tball" ? 0.25 : tool.k === "face" || tool.k === "hfeed" ? 0.6 : 0.45)); }
  if (op.k === "face") { out.ap = R2(ap || Math.min(2, d * C.ap)); out.ae = R2(ae || d * 0.7); }
  if (op.k === "contour") out.ap = R2(ap || tipD * (round || k === "form" ? 0.3 : 1));
  if (op.k === "under") { out.ap = R2(ap || (tool.k === "lolli" ? d * 0.1 : (+tool.w || 3) * 0.8)); out.ae = R2(ae || d * 0.15); }
  if (op.k === "helix") out.ap = R2(ap || Math.max(0.1, d * 0.15));
  if (op.k === "engrave") out.ap = R2(ap || Math.max(0.1, tipD * 0.25));
  if (["parallel", "rotary", "five"].includes(op.k)) out.ae = R2(ae || Math.max(0.05, tipD * 0.06));
  if (op.k === "waterline") out.ap = R2(ap || Math.max(0.05, tipD * 0.06));
  return out;
}
const blank = (v) => v === undefined || v === null || v === "";
// The operation as it is sent: automatic values filled in, whether they are used or not
export function ready(op, cam) {
  const auto = autoValues(op, (cam.tools || []).find((t) => t.id === op.tool), cam), out = { ...op };
  for (const k of Object.keys(auto)) if (blank(out[k]) && !(k === "vc" && !blank(op.s) && op.k !== "thread")) out[k] = auto[k]; // a turning speed typed in turns stays one
  delete out.refsFrom;
  return out;
}
export const opName = (op) => op.name || OPS[op.k]?.l || op.k;

// ---------- document ----------
export const newCam = (mat) => ({ mat: mat && (CUT[mat] || cutOf(mat) === CUT.Plastik) ? (CUT[mat] ? mat : "Plastik") : "Çelik", post: "fanuc", prog: { no: 1000 }, mach: { smax: 8000, fmax: 5000, tmax: 3000 }, tools: [], setups: [] });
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
export const camOf = (doc) => doc.cam || newCam();
export function newSetup(cam, kind, o = {}) {
  let i = cam.setups.length + 1; while (cam.setups.some((s) => s.name === `Bağlama ${i}`)) i++;
  const table = kind === "mill" && cam.mach?.kind === "m4"; // the zero lies on the axis of the table
  return { id: uid("su"), name: `Bağlama ${i}`, kind, dir: { std: "XY" }, stock: kind === "turn" ? { k: "cyl", side: 2, top: 1, low: 10 } : { k: "box", side: 2, top: 1, low: 0 }, org: kind === "turn" ? { z: "part" } : table ? (cam.mach.ax === "B" ? { x: 0, y: -1, z: "mid" } : { x: -1, y: 0, z: "mid" }) : { x: -1, y: -1, z: "part" }, clear: 10, wcs: 53 + Math.min(6, i), ops: [], ...o };
}
// Another direction in the same clamping (3+2 axes): shares the stock, the zero and the program of the setup it hangs on
export function newTilt(cam, base, dir) {
  const word = base.kind === "turn" ? "Frezeleme yönü" : "Eğik düzlem"; let i = 1; while (cam.setups.some((s) => s.name === `${word} ${i}`)) i++;
  return { id: uid("su"), name: `${word} ${i}`, kind: "mill", on: base.id, dir, clear: 10, ops: [] };
}
// Tilted planes stay behind the setup that they belong to
export function putTilt(cam, tilt) { const L = [...cam.setups], k = L.reduce((m, s, i) => (s.id === tilt.on || s.on === tilt.on ? i : m), -1); L.splice(k + 1, 0, tilt); return { ...cam, setups: L }; }
export const dropSetup = (cam, id) => ({ ...cam, setups: cam.setups.filter((s) => s.id !== id && s.on !== id) });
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
// Which screw a hole was made for, from the hole feature that its faces are named after
export function threadOf(hole, feats) {
  for (const r of hole.refs) { const f = feats.find((x) => x.id === r.f.split("/")[0]); if (f?.type === "hole" && f.params.kind === "tap" && /^M\d+$/.test(f.params.size || "")) return +f.params.size.slice(1); }
  return null;
}
// ways: Map(hole row → { way, d, note }) from the tolerances (tbm.js); fine: { walls, surface } the same for the rest
export function plan(rows, setup, cam, o = {}) {
  const crib = new Crib(cam.tools, o.own), feats = o.features || [], ways = o.ways || new Map(), ops = [], add = (k, tool, p) => { const q = newOp(k, tool, p); ops.push(q); return q; }, notes = [];
  if (setup.kind === "turn") { turning(rows, crib, add, notes, o, setup); return { ops, tools: crib.tools, notes }; }
  // a tilted plane is only there for what is square to it: the rest belongs to the clamping
  const tilt = !!setup.on, of = (k) => rows.filter((r) => r.k === k && !(tilt && ["top", "outline", "surface"].includes(k))), pockets = of("pocket"), steps = of("step"), holes = of("hole"), C = cutOf(cam.mat);
  const curved = of("surface")[0], rest = curved?.refs.filter((r) => !(o.square || []).some((q) => (q.f === r.f && (q.i ?? 0) === (r.i ?? 0)) || (q.all && r.f.split("/")[0] === q.all))), free = rest?.length ? { ...curved, refs: rest } : undefined;
  const top = of("top")[0], level = (r) => o.floor?.(r) || {}, fine = [...pockets, ...steps].some((r) => level(r).shift || level(r).fine), LEFT = 0.2; // left on the floors, for a cut of their own
  if (top) add("face", crib.most("face") || crib.most("flat"), { ...(o.top?.shift ? { allowz: o.top.shift } : {}), ...(o.top?.fine ? { last: 0.2 } : {}), ...(o.top?.note ? { note: o.top.note } : {}) });
  // roughing from the main side leaves steps on a slope, no higher than one of its layers
  const slope = tilt ? [...rows.filter((r) => r.k === "top" && r.refs?.length), ...steps] : [], base = tilt ? cam.setups.find((s) => s.id === setup.on) : undefined, cleared = base?.ops.some((q) => q.k === "rough" && !q.refs && !q.off);
  if (base?.ops.some((q) => q.k === "rough" && q.off)) notes.push("Ana bağlamadaki kaba işlem kapalı; eğik yüzde fazla malzeme kalabilir");
  const layer = cleared ? Math.max(...base.ops.filter((q) => q.k === "rough" && !q.refs).map((q) => ready(q, cam).ap || 0)) + 1 : 0;
  for (const [z, L] of groupBy(slope, (r) => R2(r.z, 3))) { const t = crib.most("flat", (q) => q.d <= 16); add("rough", t, { refs: refsOf(L), bot: z, ...(layer ? { top: R2(z + layer, 3) } : {}), ...(level(L[0]).shift ? { allowz: level(L[0]).shift, note: level(L[0]).note } : {}), name: "Eğik yüzü boşaltma" }); }
  // roughing: a part with open steps or curved faces is cleared as a whole, pockets alone one by one
  const fits = (r) => { const w = r.corner ? Math.min(r.corner * 2, r.room * 0.7) : r.room * 0.7; return (t) => t.d <= w + 1e-6; };
  if (!tilt && (steps.length || curved)) {
    const floors = [...pockets, ...steps].map((r) => r.z), big = crib.most("flat", (t) => t.d <= 16 && (!pockets.length || t.d <= Math.max(...pockets.map((r) => r.room)) * 0.7)) || crib.most("flat");
    const bot = floors.length && !curved ? Math.min(...floors) : undefined;
    add("rough", big, { allow: 0.3, ...(fine ? { allowz: LEFT } : {}), ...(curved ? { ap: R2(Math.max(0.5, big.d * 0.15)) } : {}), ...(bot != null ? { bot: R2(bot, 3) } : {}) });
    const need = pockets.filter((r) => r.room * 0.95 < big.d);
    if (need.length) { const t = crib.most("flat", (q) => need.every((r) => fits(r)(q)) && q.d < big.d); if (t) add("rough", t, { allow: 0.3, ...(fine ? { allowz: LEFT } : {}), rest: 1, name: "Kalanı boşaltma", ...(bot != null ? { bot: R2(bot, 3) } : {}) }); else notes.push("En dar cebe uygun takım kitaplıkta yok"); }
    const wide = (r) => crib.all.filter((t) => t.k === "flat" && t.d <= Math.min(16, r.k === "step" ? 16 : r.room * 0.7)).reduce((m, t) => Math.max(m, t.d), 0);
    if (fine) for (const [, L] of groupBy([...pockets, ...steps].sort((a, b) => b.z - a.z), (r) => [wide(r), R2(r.z, 3), level(r).shift || 0].join())) {
      const d = wide(L[0]), q = level(L[0]);
      if (d) add("pocket", crib.most("flat", (t) => t.d <= d + 1e-9), { refs: refsOf(L), allow: 0.3, top: R2(L[0].z + LEFT + 0.05, 3), ...(q.shift ? { allowz: q.shift } : {}), ...(q.note ? { note: q.note } : {}), name: "Taban finişi" });
    }
  } else for (const [, L] of groupBy(pockets, (r) => [crib.all.filter((t) => t.k === "flat" && t.d <= r.room * 0.7 && t.d <= 16).reduce((m, t) => Math.max(m, t.d), 0), level(r).shift || 0].join())) {
    const d = crib.all.filter((t) => t.k === "flat" && t.d <= L[0].room * 0.7 && t.d <= 16).reduce((m, t) => Math.max(m, t.d), 0), q = level(L[0]);
    if (!d) { notes.push("En dar cebe uygun takım kitaplıkta yok"); continue; }
    add("pocket", crib.most("flat", (t) => t.d <= d + 1e-9), { refs: refsOf(L), allow: 0.3, last: 0.2, ...(q.shift ? { allowz: q.shift } : {}), ...(q.note ? { note: q.note } : {}) });
  }
  // holes: spotted, drilled in the order of their diameters, then finished as their tolerance or thread wants
  const jobs = holes.map((h) => ({ h, m: threadOf(h, feats), ...(ways.get(h) || {}) })), drilled = jobs.filter((j) => j.h.d <= 20);
  if (drilled.length) add("drill", crib.first("spot"), { cycle: "spot", refs: drilled.flatMap((j) => j.h.refs), name: "Punta" });
  const exact = (j) => j.way === "ream" && j.pos && j.h.d >= 8; // a reamer follows the drill, a boring bar goes where it is told
  const pre = (j) => (exact(j) ? j.h.d - 1 : j.way === "ream" ? j.h.d - (j.h.d < 5 ? 0.1 : j.h.d < 14 ? 0.2 : 0.3) : j.way === "bore" ? j.h.d - 0.5 : j.way === "helix" ? j.h.d - Math.min(1, j.h.d * 0.15) : j.h.d);
  for (const [d, L] of groupBy(drilled, (j) => R2(pre(j), 1 + (R2(pre(j), 1) !== R2(pre(j), 2)))).sort((a, b) => a[0] - b[0])) {
    const deep = L.some((j) => j.h.depth > 3 * d);
    add("drill", crib.drill(d), { cycle: deep ? "peck" : "drill", refs: L.flatMap((j) => j.h.refs), name: `Delme Ø${mm(d)}` });
  }
  const round = (L, p) => { // milled round, with the largest tool that leaves room for the helix
    for (const [, G] of groupBy(L, (x) => `${x.d}|${x.dep ?? ""}|${x.allow ?? ""}`)) {
      const x = G[0], t = crib.most("flat", (q) => q.d <= Math.min(16, x.d * (x.full ? 0.7 : 0.8)));
      if (!t) { notes.push(`Ø${mm(x.d)} deliğe uygun freze kitaplıkta yok`); continue; }
      add("helix", t, { refs: refsOf(G), ...(x.full ? { solid: 1 } : {}), ...(x.dep != null ? { depth: R2(x.dep, 3), d: R2(x.d, 4) } : x.set ? { d: R2(x.set, 4) } : {}), ...(x.note ? { note: x.note } : {}), ...p, name: x.name || `Helisel delik Ø${mm(x.d)}` });
    }
  };
  round(jobs.filter((j) => j.h.d > 20).map((j) => ({ refs: j.h.refs, d: j.h.d, full: 1, set: j.way === "bore" || j.way === "ream" ? j.h.d - 0.5 : j.d, note: j.way === "helix" ? j.note : undefined })));
  round(jobs.filter((j) => j.h.d <= 20 && j.way === "helix").map((j) => ({ refs: j.h.refs, d: j.h.d, set: j.d || j.h.d, note: j.note })));
  for (const [d, L] of groupBy(jobs.filter((j) => exact(j) && j.h.d <= 20), (j) => R2(j.h.d - 0.2, 3))) add("drill", crib.sized("bore", d), { cycle: "bore", refs: L.flatMap((j) => j.h.refs), below: 0.5, note: L[0].note, name: `Konum için baralama Ø${mm(d)}` });
  for (const way of ["ream", "bore"]) for (const [d, L] of groupBy(jobs.filter((j) => j.way === way), (j) => R2(way === "ream" ? j.h.d : j.d || j.h.d, 3)))
    add("drill", crib.sized(way, d, way === "ream" && L[0].code ? { name: `Rayba Ø${mm(d)} ${L[0].code}` } : {}), { cycle: way, refs: L.flatMap((j) => j.h.refs), below: way === "ream" ? 2 : 0.5, note: L[0].note, name: `${way === "ream" ? "Raybalama" : "Baralama"} Ø${mm(d)}` });
  round(holes.filter((h) => h.bore).map((h) => ({ refs: h.bore.refs, d: h.bore.d, dep: h.bore.depth - (level({ refs: h.bore.floors || [] }).shift || 0), note: level({ refs: h.bore.floors || [] }).note, full: 1, name: `Silindirik havşa Ø${mm(h.bore.d)}` })));
  for (const [d, L] of groupBy(holes.filter((h) => h.sink), (h) => h.sink.d)) { const t = crib.all.find((q) => ["spot", "chamfer"].includes(q.k) && Math.abs(q.ang - L[0].sink.ang) < 0.5 && q.d >= d) || { k: "spot", d: Math.ceil(d), ang: L[0].sink.ang, l: 20, mat: "hss" }; add("drill", crib.put(t), { cycle: "spot", w: d, refs: refsOf(L), name: `Konik havşa Ø${mm(d)}` }); }
  for (const [m, L] of groupBy(jobs.filter((j) => j.m), (j) => j.m)) add("drill", crib.first("tap", (t) => t.d === m) || crib.sized("tap", m, { pitch: COARSE[m] || 1 }), { cycle: "tap", refs: L.flatMap((j) => j.h.refs), name: `Kılavuz M${m}` });
  // finishing of walls
  const allow = (L) => o.walls?.(L) || {}, held = ({ slow, clash, ...p }, t) => {
    if (clash) notes.push("Bir cebin duvarlarındaki toleransların ortaları farklı; anma ölçüsüne işlenir");
    return { ...p, ...(slow < 100 ? { f: Math.round((autoValues({ k: "contour" }, t, cam).f * slow) / 100) } : {}) };
  };
  const widest = (r) => crib.all.filter((t) => t.k === "flat" && t.d <= Math.min(12, r.corner ? r.corner * 2 : r.k === "step" ? 12 : r.room * 0.5) + 1e-6).reduce((m, t) => Math.max(m, t.d), 0);
  for (const [, L] of groupBy([...pockets, ...steps].filter((r) => !r.bare), (r) => [widest(r), JSON.stringify(allow([r])), level(r).shift || 0].join())) {
    const d = widest(L[0]), t = d && crib.most("flat", (q) => q.d <= d + 1e-9);
    if (t) add("contour", t, { refs: refsOf(L), name: "Duvar finişi", ...(level(L[0]).shift ? { allowz: level(L[0]).shift } : {}), ...held(allow([L[0]]), t) }); else notes.push("Köşe yarıçapına uygun takım kitaplıkta yok");
    if (L.some((r) => r.corner === 0)) notes.push("Bazı ceplerin köşeleri keskin; freze köşede takım yarıçapı kadar malzeme bırakır");
  }
  if (free) {
    const t = crib.most("ball", (q) => q.d <= Math.min(10, free.small ? free.small * 2 : 10) + 1e-6) || crib.most("ball", (q) => q.d <= 2), s = o.surface?.(free, t) || {};
    add("parallel", t, { refs: free.refs, a1: 60, name: "Yüzey finişi", ...s });
    add("waterline", t, { refs: free.refs, a0: 50, name: "Dik yüzey finişi", ...(s.ae ? { ap: s.ae, note: s.note } : {}) });
  }
  if (of("outline")[0]) { const t = crib.most("flat", (q) => q.d <= 12); add("contour", t, { below: 0.5, name: "Dış kontur", ap: R2(t.d * Math.min(1, C.ap * 1.5)), ...held(o.outside || {}, t) }); }
  return { ops, tools: crib.tools, notes: [...new Set(notes)] };
}
function turning(rows, crib, add, notes, o, setup) {
  const of = (k) => rows.filter((r) => r.k === k), rough = crib.first("tod", (t) => t.ang >= 60) || crib.first("tod"), fine = crib.first("tod", (t) => t.ang < 60) || rough;
  if (of("front")[0]) add("tface", rough);
  if (of("outside")[0]) add("trough", rough, { allow: 0.4 });
  const hole = of("inside").find((q) => !q.milled), beside = of("hole").filter((h) => h.off);
  if (of("inside")[0]?.milled) notes.push("Ortadaki boşluk yuvarlak değil; tornalanmaz, alından frezelenir");
  if (beside.length && o.live === false) { notes.push("Eksen dışı delikler var; seçili tezgahta canlı takım olmadığı için plana eklenmedi"); beside.length = 0; }
  if (hole) {
    const straight = Math.abs(hole.big - hole.d) < 0.02, whole = straight && hole.d <= 20 && !o.tight, d = whole ? hole.d : Math.min(20, Math.floor(hole.d - 0.8)), z = R2(hole.z, 3);
    if (d < 1) notes.push("Ortadaki delik kater için çok dar");
    else {
      add("tdrill", crib.drill(d), { bot: z, ...(hole.through ? { through: 1 } : {}), name: `Delme Ø${mm(d)}` });
      const bar = !whole && (crib.first("tid", (t) => (t.d || 0) <= d) || null);
      if (!whole && !bar) notes.push(`İç kater Ø${mm(d)} ön deliğe girmiyor; daha ince bir bara tanımlayın`);
      if (bar) { add("bore", bar, { pilot: d, bot: z, allow: 0.3 }); add("borefin", bar, { pilot: d, bot: z, ...(o.bore || {}) }); }
    }
  }
  if (of("outside")[0]) add("tfinish", fine, { ...(o.turned || {}) });
  for (const g of of("groove")) {
    const t = crib.all.filter((q) => q.k === "groove" && q.w <= g.w + 1e-6).sort((a, b) => b.w - a.w)[0];
    add("groove", crib.put(t || { k: "groove", w: Math.max(0.5, Math.floor(g.w * 2) / 2), rc: 0, mat: "carb" }), { z0: g.z0, z1: g.z1, name: `Kanal ${mm(g.w)} mm`, ...sizesOn((o.grooves || []).filter((s) => Math.abs(s.d - g.d) < 1e-3)) });
  }
  // holes beside the axis, with a driven tool and the spindle as a C axis
  const ways = o.ways || new Map(), of1 = (h) => (ways.get(h)?.way === "ream" ? "ream" : "drill");
  if (beside.length) add("drill", crib.first("spot"), { cycle: "spot", refs: refsOf(beside), name: "Punta (canlı takım)" });
  for (const [d, L] of groupBy(beside, (h) => R2(h.d - (of1(h) === "ream" ? (h.d < 14 ? 0.2 : 0.3) : 0), 2)).sort((a, b) => a[0] - b[0])) add("drill", crib.drill(d), { cycle: L.some((h) => h.depth > 3 * d) ? "peck" : "drill", refs: refsOf(L), name: `Delme Ø${mm(d)} (canlı takım)` });
  for (const [d, L] of groupBy(beside.filter((h) => of1(h) === "ream"), (h) => h.d)) add("drill", crib.sized("ream", d), { cycle: "ream", refs: refsOf(L), below: 2, note: ways.get(L[0]).note, name: `Raybalama Ø${mm(d)} (canlı takım)` });
  if (beside.some((h) => ways.get(h) && ["bore", "helix"].includes(ways.get(h).way))) notes.push("Eksen dışındaki bir deliğin toleransı baralama ister; torna planı onu yalnızca deler");
  if (beside.some((h) => h.bore || h.sink || threadOf(h, o.features || []))) notes.push("Eksen dışındaki deliklerin havşası ve dişi torna planında yok; onları freze bağlamasında işleyin");
  // off the bar, after everything else (the program puts it behind what is milled in the same clamping, too)
  const out = of("outside")[0], st = setup.stock || {};
  if (out && st.k !== "body") {
    const back = st.low ?? 10, R = (+st.d || out.d + 2 * (st.side ?? 2)) / 2, bored = hole?.through ? hole.d : 0, deep = R - bored / 2;
    if (back < 2) notes.push(`Hamın arkasında ${mm(back)} mm var; parçayı kesmek için yer kalmadığından kesme işlemi eklenmedi. Bağlamada "Arkada (ayna)" değerini büyütün`);
    else {
      const fits = crib.all.filter((t) => t.k === "cutoff" && t.w <= back + 1e-6), t = fits.filter((q) => q.dep >= deep).sort((a, b) => a.w - b.w)[0] || fits.sort((a, b) => b.dep - a.dep)[0] || { k: "cutoff", w: Math.min(3, Math.floor(back)), rc: 0.2, dep: Math.ceil(deep) + 1, mat: "carb" };
      add("partoff", crib.put(t), { ...(bored ? { pilot: bored } : {}), name: "Parçayı kesme" });
      if (t.dep < deep) notes.push(`Kesme kalemi ${mm(t.dep)} mm derine iner, bu çubuk ${mm(R2(deep, 1))} mm ister; daha uzun bir kalem tanımlayın veya kalanı testereyle kesin`);
    }
  }
}
// ---------- what is said about it ----------
export const FEATURE_NAMES = { top: "Üst yüz", hole: "Delik", pocket: "Cep", step: "Kademe", outline: "Dış kontur", surface: "Eğri yüzey", front: "Alın", outside: "Dış çap", groove: "Kanal", inside: "Delik (eksende)" };
export function featureText(r) {
  const n = FEATURE_NAMES[r.k] || r.k;
  if (r.k === "hole") return `${n} Ø${mm(r.d)}, ${r.through ? "boydan boya" : `derinlik ${mm(r.depth)}`}${r.bore ? `, havşa Ø${mm(r.bore.d)}` : r.sink ? `, konik havşa Ø${mm(r.sink.d)}` : ""}`;
  if (r.k === "pocket" || r.k === "step") return `${n}, derinlik ${mm(r.h)}${r.corner ? `, köşe R${mm(r.corner)}` : ""}`;
  if (r.k === "groove") return `${n} Ø${mm(r.d)}, genişlik ${mm(r.w)}`;
  if (r.k === "outside") return `${n} Ø${mm(r.d)}, boy ${mm(r.l)}`;
  if (r.k === "inside") return `${n} Ø${mm(r.d)}${r.through ? ", boydan boya" : `, derinlik ${mm(r.l)}`}`;
  return r.h != null ? `${n}, ${mm(r.h)} mm` : n;
}
export const minutes = (t) => { const s = Math.round((t || 0) * 60); return s >= 3600 ? `${Math.floor(s / 3600)} sa ${Math.round((s % 3600) / 60)} dk` : s >= 60 ? `${Math.floor(s / 60)} dk ${s % 60} sn` : `${s} sn`; };
