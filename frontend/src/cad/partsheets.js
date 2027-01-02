// The drawings of all parts of an assembly: which parts there are, which of them are bought, and their sheets in the document.
// Pure functions. A sheet made here carries drawn: id of the part (or mech, like those of a project) and made on what was drawn by itself,
// so making it anew replaces exactly that and keeps what the person typed or added.
import { closeParts, countParts, isComponent } from "./parts";
import { layoutsOf, outOfSpace, pack } from "./spaces";

// ---------- bought parts ----------
const NORM = /(^|[^a-z])(iso|din|en|ts|ansi|asme|jis|uni)[\s_.-]*(en[\s_.-]*)?(iso[\s_.-]*)?\d{2,6}/i, SIZE = /(^|[^a-z])m\d{1,2}(,\d|\.\d)?\s*[x×*]\s*\d/i;
const KNOWN = /^(civata|vida|setskur|somun|pul|rondela|rulman|segman|oring|gupilya|perçin|saplama|keçe|screw|bolt|nut|washer|bearing|circlip|rivet|grubscrew|setscrew|locknut|schraube|mutter|scheibe|unterlegscheibe|wälzlager|kugellager|sicherungsring|passfeder)$/, ENDS = /(s?[iuü]|lari?|leri?|s|es|n|en)$/;
export function bought(name, part) {
  if (part?.std) return true; if (NORM.test(name) || SIZE.test(name)) return true;
  return name.toLocaleLowerCase("tr").replace(/ı/g, "i").replace(/o[\s-]ring/g, "oring").split(/[^a-zçğöşüä]+/).some((w) => KNOWN.test(w) || KNOWN.test(w.replace(ENDS, "")));
}

// ---------- the parts ----------
const baseName = (s) => s.replace(/([\s_-]+\d+|\s*\(\d+\))$/, "").trim().toLowerCase(), r1 = (v) => Math.round(v * 10) / 10;
const sheetsOf = (d) => layoutsOf(d).filter((l) => (l.entities || []).some((e) => e.type === "sym" && e.kind === "view"));
const showsPart = (l) => l.part || l.entities.find((e) => e.kind === "view" && e.part)?.part;
// What the document makes of itself: id of a part → [entry, key] of its project
export const mechParts = (d) => new Map((d.mech || []).flatMap((e) => Object.entries(e.asm || {}).map(([key, id]) => [id, [e.id, key]])));
// → [{ id, name, n, flip: how many of them mirrored, std, sheet: "own" made here | "hand" | null, cfgs, same: other ids of the same part }]
export function partRows(doc, bodies = []) {
  const d = pack(doc), rows = new Map(), mech = mechParts(d), L = sheetsOf(d);
  for (const { id, n, cfg, flip } of countParts(d)) {
    const r = rows.get(id) || { id, name: d.parts[id].name, n: 0, flip: 0, cfgs: new Set(), same: [] };
    r.n += n; if (flip) r.flip += n; r.cfgs.add(cfg || ""); rows.set(id, r);
  }
  // files often bring the same part under several names: equal shapes whose names only differ in a number at the end
  const by = new Map(); for (const b of bodies) if (b.src && !by.has(b.src)) by.set(b.src, b);
  const sign = (r) => { const own = d.parts[r.id].features.map((f) => by.get(f.id)).filter(Boolean); return own.length ? `${baseName(r.name)}|${own.map((b) => `${r1(b.volume)},${r1(b.area)},${b.faces?.length || 0}`).sort().join(";")}` : null; }, first = new Map(), out = [];
  for (const r of rows.values()) {
    const s = mech.has(r.id) || r.cfgs.size > 1 ? null : sign(r), twin = s && first.get(s);
    if (twin) { twin.n += r.n; twin.flip += r.flip; twin.same.push(r.id); continue; }
    if (s) first.set(s, r); out.push(r);
  }
  return out.map((r) => {
    const ids = new Set([r.id, ...r.same]), key = mech.get(r.id)?.join(), mine = L.filter((l) => ids.has(l.drawn) || ids.has(showsPart(l)) || (key && l.mech?.join() === key)), own = mine.find((l) => l.drawn || l.mech);
    return { ...r, cfgs: r.cfgs.size, std: bought(r.name, d.parts[r.id]), product: d.parts[r.id].std === "Ürün", sheet: own ? "own" : mine.length ? "hand" : null };
  });
}
export const isAsm = (doc) => closeParts(outOfSpace(doc)).features.some((f) => isComponent(f) && !f.suppressed);

// ---------- the sheets ----------
const FREE = new Set(["scale", "paper", "orient", "from", "tpl", "logo", "tb", "projection"]);
// R: [{ id, mech: [entry, key]?, name, r: { sheet, entities }, from, seen, model }] → { doc, ids: of the sheets, in the order of R }
export function putSheets(now, R, uid) {
  const q = outOfSpace(now), L = [...layoutsOf(q)], ids = [];
  for (const { id, mech, name: wanted, r, from, seen, model } of R) {
    const i = L.findIndex((l) => (l.drawn && l.drawn === id) || (mech && l.mech?.join() === mech.join())), old = L[i], tag = mech ? mech[0] : `part:${id}`, names = new Set(L.filter((l) => l !== old).map((l) => l.name)); let name = old?.name || wanted;
    for (let n = 2, base = name; names.has(name); n++) name = `${base} ${n}`;
    const typed = old ? Object.fromEntries(Object.entries(old.sheet).filter(([k, v]) => !FREE.has(k) && JSON.stringify(v) !== JSON.stringify(old.auto?.[k]))) : {}, auto = r.sheet;
    const l = { ...old, id: old?.id || uid("l"), name, ...(mech ? { mech } : { drawn: id, part: id }), model, auto, sheet: { ...auto, ...(mech && old?.auto?.sheetNo ? { sheetNo: old.auto.sheetNo } : {}), ...typed, from }, items: { seen }, entities: [...r.entities.map((x) => ({ ...x, made: tag })), ...(old?.entities || []).filter((x) => !x.made && !x.view)] };
    if (i < 0) L.push(l); else L[i] = l; ids.push(l.id);
  }
  return { doc: { ...q, layouts: L }, ids };
}

// ---------- what the model says itself ----------
// The sizes of the 3D model take the place of those read from the shape: els as elements() of pmiview.js gives them
export function withModel(spec, els, notes) {
  const out = { ...spec, notes: [...spec.notes] }, kinds = { dims: [...spec.dims] }, one = (d) => (d.k === "v" ? 1 : 0), size = (d) => (["dia", "rad"].includes(d.k) ? `${d.k === "dia" ? "Ø" : "R"}${d.r.toFixed(2)}` : ["h", "v"].includes(d.k) ? (/Ø/.test(d.pre || "") ? `Ø${(Math.abs(d.b[one(d)] - d.a[one(d)]) / 2).toFixed(2)}` : `${d.v}|${d.k}|${[d.a[one(d)], d.b[one(d)]].sort((a, b) => a - b).map((v) => v.toFixed(2)).join()}`) : null);
  for (const { kind, ...e } of els) {
    if (kind !== "dims") { (kinds[kind] ||= [...(spec[kind] || [])]).push(e); continue; }
    const s = size(e), i = s ? kinds.dims.findIndex((d) => !d.tag && size(d) === s) : -1, was = kinds.dims[i], count = /^\d+× /.exec(was?.pre || "")?.[0];
    if (was) kinds.dims.splice(i, 1);
    kinds.dims.push(count && !/×/.test(e.pre || "") ? { ...e, pre: `${count}${e.pre || ""}` } : e);
  }
  if (notes) out.notes.push(...notes.split("\n"));
  return { ...out, ...kinds };
}
// The same views as third angle projection has them: what is seen from the left stands left, what is seen from above stands above
export const thirdAngle = (spec) => ({ ...spec, views: spec.views.map((v) => (v.cut || v.label ? v : v.at === "right" ? { ...v, at: "left" } : v.at === "below" ? { ...v, at: "above" } : v)) });
// The papers that may be taken with a template; the ready ones come in five sizes
const RANK = ["A4", "A3", "A2", "A1", "A0"];
export function papersFor(tpl, family) {
  if (!tpl) return undefined;
  const L = tpl.std ? family : [tpl], rank = (t) => { const s = Math.max(t.W, t.H); return RANK[[310, 440, 620, 870].filter((m) => s > m).length]; };
  return L.map((t) => ({ paper: rank(t), orient: t.W >= t.H ? "landscape" : "portrait", tpl: t })).sort((a, b) => a.tpl.W - b.tpl.W);
}
