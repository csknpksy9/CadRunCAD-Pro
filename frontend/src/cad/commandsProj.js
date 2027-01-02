// "Projelerim": from a calculation to its 3D assembly, its 2D drawing and its dimensioned technical drawings.
// Sheets carry mech: [id of the calculation, key], what was drawn by itself carries made: id, so a later round replaces
// exactly that and leaves alone what was added by hand.
import { register } from "./engine";
import { commit, getState, log, setState, subscribe } from "./store";
import { uid } from "./geom";
import { material } from "./materials";
import { MACH, ready, solve } from "./machcalc";

import { isProject } from "./machasm";
import { drawnParts, madeOf, projectFor, withProject } from "./machproj";
import { isSolo, soloParts } from "./machsolo";
import { compose, extentOf, requests, shifted, toModel, withBalloons } from "./autodraw";
import { facts } from "./modeldata";
import { closeParts } from "./parts";
import { enter, layoutsOf, outOfSpace, pack } from "./spaces";
import { scaleLabel } from "./sheet";
import { keep, modelled, putModel, settle } from "./commandsMach";
import { projectOne, shownBy, stampOf } from "./commandsView";
import { locale, word, wordsIn } from "@/i18n";

const doc = () => getState().doc;
export const canDraw = (kind) => isProject(kind) || isSolo(kind);
export const inModel = (e, d = doc()) => (isProject(e?.kind) ? madeOf(pack(d), e) : modelled(e, d));

// ---------- the 3D assembly ----------
function whenBuilt(run) { const before = getState().bodies, stop = subscribe(() => { const s = getState(); if (s.building || s.bodies === before) return; stop(); clearTimeout(end); setTimeout(run); }), end = setTimeout(stop, 120000); }
export function putProject(entry, where) {
  projectFor(doc(), entry); // tells what is wrong before anything changes
  const e = keep(settle(entry, where)), q = projectFor(doc(), e), got = withProject(pack(doc()), e, q, uid);
  commit(() => ({ ...got.doc, rollback: null }));
  setState({ mode: "3d", ribbon: MACH[e.kind].group === "kalip" ? "kalip" : "makine", dialog: null, selectedFeature: null, selectedBody: null, pick3d: [] });
  log(`${e.name}: ${q.parts.length} çeşit, ${q.places.length} parça ile montaj ${got.isNew ? "kuruldu" : "güncellendi"}. Parçaları model ağacından açıp değiştirebilirsiniz`, "result");
  if (got.isNew) whenBuilt(() => setState({ zoomFit3d: Date.now() }));
  return got.entry;
}
export const build3d = (entry, where) => (isProject(entry.kind) ? putProject(entry, where) : putModel(entry, where));

// ---------- what is to be drawn ----------
const code = (s) => s.toLocaleUpperCase(locale()).replace(/[^A-ZÄÇĞİÖŞÜ]/g, "").slice(0, 3);
// [{ key, name, spec, src, fields, parts? }]: the assembly first, then every part that is made
export const jobsOf = (d, e) => ownJobs(d, e).map((j) => ({ ...j, name: word(j.name), fields: { ...j.fields, title: word(j.fields.title), docType: word(j.fields.docType), material: word(j.fields.material) } }));
function ownJobs(d, e) {
  const at = (e.at || [0, 0, 0]).map(Number), num = d.sheet?.number || code(word(e.name || MACH[e.kind].label)), no = (i) => `${num}-${String(i).padStart(2, "0")}`;
  if (isProject(e.kind)) {
    const q = projectFor(d, e), L = drawnParts(q);
    return [
      ...(q.asm ? [{ key: "asm", name: q.name, parts: q.parts, ids: e.comps, src: { feats: Object.values(e.comps).flat() }, spec: shifted({ ...q.asm, views: q.asm.views.map((w) => ({ ...w, ...(w.at === "iso" ? {} : { spots: 1 }), ...(w.whole ? { whole: w.whole.flatMap((k) => e.comps[k] || []) } : {}) })) }, at), fields: { title: q.name, number: no(0), docType: "Montaj resmi", material: "Parça listesine bakın" } }] : []),
      ...L.map((p) => ({ key: p.key, name: p.name, src: { part: e.asm[p.key] }, spec: p.spec, fields: { title: p.name, number: no(q.parts.indexOf(p) + 1), docType: "Parça resmi", material: p.text, tol: "ISO 2768-mK" } })),
    ];
  }
  const v = ready(e.kind, e.v, (n) => material(d, n)), P = soloParts(e.kind, v, solve(e.kind, e.v, (n) => material(d, n)));
  return P.map((p, i) => ({ key: p.key, name: p.name, spec: shifted(p.spec, at), src: { feats: Object.entries(e.roles).filter(([r]) => !p.roles || p.roles.test(r)).map(([, id]) => id) }, fields: { title: p.name, number: no(i + 1), docType: "Parça resmi", material: p.text, ...(["shaft", "gear", "key"].includes(e.kind) ? { tol: "ISO 2768-mK" } : {}) } }));
}
// The views of all jobs, a few at a time
async function projectAll(d, jobs, tell) {
  const out = []; let next = 0, done = 0;
  const work = async () => { while (next < jobs.length) { const i = next++, j = jobs[i], F = shownBy(d, j.src); if (!F.length) throw new Error(`${j.name} modelde bulunamadı. Önce modeli güncelleyin`); const L = await projectOne(F, requests(j.spec), shownBy(d, j.src, true)); out[i] = { got: Object.fromEntries(L.map((v) => [v.id, v])), bodies: L[0].bodies }; tell(++done); } };
  await Promise.all([0, 1, 2].map(work));
  return out;
}
const TEXTS = new Set(["text", "label", "name", "on", "pre", "post", "notes", "table"]);
const said = (o, k) => (typeof o === "string" ? (TEXTS.has(k) ? word(o) : o) : Array.isArray(o) ? o.map((x) => said(x, k)) : o && typeof o === "object" ? Object.fromEntries(Object.entries(o).map(([q, v]) => [q, said(v, q)])) : o); // what the drawing says, in the language of the interface
const composed = (d, j, { got, bodies }, o = {}) => {
  const asm = j.parts && withBalloons(j.spec, j.parts, j.ids, got), mass = facts(d, bodies).mass;
  return { mass, ...compose({ spec: said(asm?.spec || j.spec), list: wordsIn(asm?.list), got, T: d.settings.dimtxt, sheet: {}, fields: { ...j.fields, ...(mass ? { mass } : {}) }, layers: d.layers, src: j.src, ...o }) };
};
// The model as it should be: made when it is missing, or when the values were changed in the dialog
function ensured(entry, where) {
  const d = doc(), old = (d.mech || []).find((e) => e.id === entry.id), same = old && JSON.stringify([old.v, old.at || [0, 0, 0]]) === JSON.stringify([entry.v, entry.at || [0, 0, 0]]);
  return same && inModel(old, d) ? old : build3d(entry, where);
}
let busy = false;
async function drawn(entry, where, finish) {
  if (busy) return log("Önceki çizim daha bitmedi", "warn");
  busy = true;
  try {
    const e = ensured(entry, where), tab = getState().activeTab, d = pack(doc()), jobs = jobsOf(d, e);
    setState({ dialog: null });
    log(`${e.name}: ${jobs.length} çizim hazırlanıyor...`);
    const got = await projectAll(d, jobs, (n) => { if (n < jobs.length && n % 4 === 0) log(`${n} / ${jobs.length} parçanın görünüşleri hazır`); });
    if (getState().activeTab !== tab) return log(`${e.name}: başka bir çizime geçildiği için teknik resim eklenmedi. O çizime dönüp yeniden deneyin`, "warn");
    return finish(e, d, jobs, got);
  } catch (err) { log(`Teknik resim yapılamadı: ${err.message}`, "err"); } finally { busy = false; }
}

// ---------- sheets ----------
export function withSheets(now, e, R, id = uid) {
  const q = closeParts(outOfSpace(now)), L = layoutsOf(q), mine = (l) => l.mech?.[0] === e.id, stamp = stampOf(q), names = new Set(L.filter((l) => !mine(l)).map((l) => l.name));
  const made = R.map(({ job, r, mass }, i) => {
    const old = L.find((l) => mine(l) && l.mech[1] === job.key), auto = { ...r.sheet, sheetNo: `${i + 1}/${R.length}` }; let name = old?.name || job.name;
    for (let n = 2, base = name; names.has(name); n++) name = `${base} ${n}`;
    names.add(name);
    const typed = old ? Object.fromEntries(Object.keys(old.sheet).filter((k) => !["scale", "paper", "orient", "from"].includes(k) && JSON.stringify(old.sheet[k]) !== JSON.stringify(old.auto?.[k])).map((k) => [k, old.sheet[k]])) : {};
    return { ...old, id: old?.id || id("l"), name, mech: [e.id, job.key], model: stamp, auto, sheet: { ...auto, ...typed, ...(mass ? { from: { mass } } : {}) }, entities: [...r.entities.map((x) => ({ ...x, made: e.id })), ...(old?.entities || []).filter((x) => !x.made && !x.view)] };
  });
  const at = L.findIndex(mine), rest = L.filter((l) => !mine(l)), k = at < 0 ? rest.length : L.slice(0, at).filter((l) => !mine(l)).length;
  return { doc: { ...q, layouts: [...rest.slice(0, k), ...made, ...rest.slice(k)] }, made };
}
export const makeSheets = (entry, where) => drawn(entry, where, (e, d, jobs, got) => {
  const R = jobs.map((job, i) => { const { mass, ...r } = composed(d, job, got[i]); return { job, r, mass }; });
  let made;
  setState({ mode: "2d", dialog: null });
  commit((now) => { const w = withSheets(now, e, R); made = w.made; return enter(w.doc, { kind: "layout", id: made[0].id }); });
  setState({ ribbon: "teknik", selection: [], zoomFit2d: Date.now() });
  log(`${e.name}: ${made.length} pafta hazır (${made.slice(0, 6).map((l) => `${l.name} ${l.sheet.paper} ${scaleLabel(l.sheet.scale)}`).join(", ")}${made.length > 6 ? "..." : ""}). Paftalar alttaki sekmelerde; ölçüler ve toleranslar değiştirilebilir`, "result");
  return made;
});

// ---------- the 2D drawing at full size ----------
export function withFlat(now, e, R) {
  const q = closeParts(outOfSpace(now)), old = q.entities.filter((x) => x.made === e.id), rest = q.entities.filter((x) => x.made !== e.id), K = (rest.length && q.sheet?.scale) || R[0].r.scale, box = (L) => extentOf(L), was = old.length && box(old), near = !was && rest.length && box(rest), out = [];
  let [x, y] = was ? [was[0], was[1]] : near ? [near[2] + 40 / K, near[1]] : [0, 0];
  for (const { job, r } of R) {
    const L = toModel(r.entities, r.scale, [0, 0], K), b = box(L), h = 5 / r.scale, dx = x - b[0], dy = y - b[1] + 3 * h;
    out.push(...toModel(r.entities, r.scale, [dx, dy], K), { id: uid(), type: "text", anno: true, layer: "Ölçü", color: "BYLAYER", p: [x, y], h: (5 * K) / r.scale, rot: 0, text: job.fields.number ? `${job.fields.number}  ${job.name}` : job.name });
    x += b[2] - b[0] + 30 / r.scale;
  }
  return { ...q, entities: [...rest, ...out.map((x) => ({ ...x, made: e.id }))], sheet: { ...q.sheet, ...(rest.length && q.sheet?.scale ? {} : { scale: K }) } };
}
export const makeFlat = (entry, where) => drawn(entry, where, (e, d, jobs, got) => {
  const R = jobs.map((job, i) => ({ job, r: composed(d, job, got[i]) }));
  setState({ mode: "2d", dialog: null });
  commit((now) => withFlat(now, e, R));
  setState({ ribbon: "giris", selection: [], zoomFit2d: Date.now() });
  log(`${e.name}: ${jobs.length} çizim 2B alana gerçek ölçüde konuldu. Çizgiler serbesttir, 3B modele bağlı değildir`, "result");
});

// ---------- the gallery ----------
export const GALLERY = [["Projeler", ["vise", "bridge", "mono", "jib", "tower", "tackle", "winch", "elevator"]], ["Tahrikler", ["bevel", "worm", "flat", "vbelt", "steppulley"]], ["Kaplin, yatak ve volan", ["flange", "pinbush", "sleeve", "disc", "plain", "flywheel"]], ["Sac metal kalıpları", ["diecut", "diecomp", "finecut", "diebend", "diehem", "diecurl", "diedraw", "rimcut", "dieprog", "diepull", "diebox"]], ["Plastik kalıpları", ["mould", "thermoset", "blow", "thermoform"]], ["Metal döküm kalıpları", ["diecast", "gravity", "tilt", "lowpress"]], ["Dövme kalıpları", ["forge", "trim", "pierce"]], ["Ekstrüzyon kalıpları", ["extrusion", "porthole"]], ["Toz metal kalıpları", ["powder"]], ["Bağlama kalıpları", ["fixture"]]];
register("MACHPROJECTS", () => setState({ dialog: "gallery" }), { alias: ["MAKINEPROJELERI"] });
const last = () => { const L = (doc().mech || []).filter((e) => canDraw(e.kind)); return L.at(-1); };
register("MACHDRAWING", () => { const e = last(); if (!e) { log("Önce bir hesap yapıp kaydedin ya da Projelerim'den bir proje seçin", "warn"); return setState({ dialog: "gallery" }); } makeSheets(e); }, { alias: ["OTOMATIKRESIM"] });
register("MACHFLAT", () => { const e = last(); if (!e) { log("Önce bir hesap yapıp kaydedin ya da Projelerim'den bir proje seçin", "warn"); return setState({ dialog: "gallery" }); } makeFlat(e); }, { alias: ["PROJE2B"] });
