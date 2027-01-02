// The technical drawings of all parts of the open assembly or mould in one go.
import { register } from "./engine";
import { commit, getState, log, setState } from "./store";
import { uid } from "./geom";
import { build } from "./link";
import { compose, requests } from "./autodraw";
import { jobsOf } from "./commandsProj";
import { drawnParts, partFeatures, projectFor } from "./machproj";
import { isProject } from "./machasm";
import { projectOne, saysOf, shownBy, stampOf } from "./commandsView";
import { facts } from "./modeldata";
import { openPart } from "./parts";
import { partSpec } from "./partspec";
import { isAsm, mechParts, papersFor, partRows, putSheets, thirdAngle, withModel } from "./partsheets";
import { elements, notesOf } from "./pmiview";
import { enter, layoutSheet, layoutsOf, pack } from "./spaces";
import { STANDARD_SHEETS } from "./stdsheets";
import { threadGroups } from "./threadnotes";
import { plotPages, plotSeparate } from "./plot";
import { word } from "@/i18n";

const doc = () => getState().doc, today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const TEXTS = new Set(["text", "label", "name", "pre", "post", "notes", "table"]), said = (o, k) => (typeof o === "string" ? (TEXTS.has(k) ? word(o) : o) : Array.isArray(o) ? o.map((x) => said(x, k)) : o && typeof o === "object" ? Object.fromEntries(Object.entries(o).map(([q, v]) => [q, q === "tag" ? v : said(v, q)])) : o);
export const rowsNow = () => partRows(doc(), getState().bodies);

// Parts that a calculation made and nobody changed have a drawing with fits and tolerances of their own
function projectJobs(d) {
  const out = new Map();
  for (const e of d.mech || []) {
    if (!isProject(e.kind) || !e.asm) continue;
    try {
      const q = projectFor(d, e), made = new Map(drawnParts(q).map((p) => [p.key, p])), plain = (F) => JSON.stringify(F.map(({ id, type, params }) => [id, type, params]));
      for (const j of jobsOf(d, e)) { const pid = e.asm[j.key], p = made.get(j.key); if (p && d.parts[pid] && plain(partFeatures(p, pid)) === plain(d.parts[pid].features)) out.set(pid, j); }
    } catch { /* drawn from its shape like any other part */ }
  }
  return out;
}

const roomy = (o) => {
  try { return { r: compose(o) }; } catch (err) {
    if (o.papers) try { return { r: compose({ ...o, papers: undefined }), note: "Şablona sığmadı, ISO çerçevesiyle çizildi" }; } catch { /* too much for any paper */ }
    const { spec } = o, few = { ...spec, dims: spec.dims.filter((d) => d.tag).concat(spec.dims.filter((d) => !d.tag).slice(0, 6)), words: (spec.words || []).filter((w) => w.tag), tags: [], grids: [] };
    if (few.dims.length === spec.dims.length && !spec.grids?.length) throw err;
    return { r: compose({ ...o, papers: undefined, spec: few }), note: "Bütün ölçüler sığmadı, yalnızca ana ölçüler yazıldı" };
  }
};
async function drawPart(d, row, sheet, jobs) {
  const src = { part: row.id }, F = shownBy(d, src); if (!F.length) throw new Error("Parça boş");
  const third = +sheet.projection === 3, job = jobs.get(row.id), says = saysOf(d, row.id); let spec = job?.spec, free = false, whole = null;
  if (!job || says.pmi?.length) whole = await build(F, () => true);
  if (!job) ({ spec, free } = partSpec(whole.bodies, { threads: whole.threads || [], third })); else if (third) spec = thirdAngle(spec);
  const L = await projectOne(F, requests(spec), shownBy(d, src, true)), got = Object.fromEntries(L.map((v) => [v.id, v])), rows = L[0]?.rows || [];
  spec = said(spec); let left = 0;
  if (whole && says.pmi?.length) { const M = { ...says, threads: false, bodies: whole.bodies }, q = elements(M, spec.views.filter((v) => !v.slice && got[v.id]).map((v) => ({ id: v.id, role: v.at === "iso" ? "iso" : v.id, n: got[v.id].n, x: got[v.id].x, y: got[v.id].y, p: [0, 0], k: 1, got: got[v.id] }))); spec = withModel(spec, q.els, notesOf(says)); left = q.left.length; } else spec = withModel(spec, [], notesOf(says));
  spec.notes.unshift(row.flip && row.flip < row.n ? `${word("Adet")}: ${row.n} (${row.flip} ${word("aynalı")})` : `${word("Adet")}: ${row.n}${row.flip ? ` (${word("aynalı")})` : ""}`);
  const now = facts(openPart(d, row.id), L[0].bodies), { tpl, ...page } = sheet, title = job?.fields.title || d.parts[row.id].name;
  const fields = { rev: "A", lang: "tr", tol: job?.fields.tol || "ISO 2768-m", ...Object.fromEntries(Object.entries(page).filter(([, v]) => v !== "" && v != null)), docType: word("Parça resmi"), sheetNo: "1/1", date: today(), ...now, ...(job ? { number: job.fields.number, material: now.material || job.fields.material } : {}), title }; delete fields.paper; delete fields.orient; delete fields.scale;
  const { r, note } = roomy({ spec, got, T: d.settings.dimtxt, sheet: { mono: true, frame: true }, fields, layers: d.layers, src, papers: papersFor(tpl, STANDARD_SHEETS) });
  return { id: row.id, mech: job && mechParts(d).get(row.id), name: word(title), r, from: now, seen: [...threadGroups(rows).map((g) => g.id), "notes"], model: stampOf(d, row.id), free, left, note };
}

// ---------- the run ----------
// state.partRun = { rows: { id: "wait" | "busy" | "done" | "bad" }, why: { id: text }, done, all, on, stop, ids: of the sheets }
const tell = (p) => setState((s) => ({ partRun: { ...s.partRun, ...(typeof p === "function" ? p(s.partRun) : p) } }));
const mark = (id, v, why) => tell((x) => ({ rows: { ...x.rows, [id]: v }, ...(why ? { why: { ...x.why, [id]: why } } : {}), done: x.done + (v === "done" || v === "bad" ? 1 : 0) }));
export const stopParts = () => getState().partRun?.on && tell({ stop: true });
export async function drawParts(rows, sheet) {
  if (getState().partRun?.on) return log("Önceki çizim daha bitmedi", "warn"); if (!rows.length) return;
  const tab = getState().activeTab, d = pack(doc()), out = []; let next = 0;
  setState({ partRun: { rows: Object.fromEntries(rows.map((r) => [r.id, "wait"])), why: {}, done: 0, all: rows.length, on: true, stop: false, ids: [], tab } });
  log(`${rows.length} parçanın teknik resmi hazırlanıyor...`);
  try {
    const jobs = projectJobs(d);
    const work = async () => {
      while (next < rows.length && !getState().partRun.stop) {
        const i = next++, row = rows[i]; mark(row.id, "busy");
        try { out[i] = await drawPart(d, row, sheet, jobs); const q = out[i]; mark(row.id, "done", q.note || (q.free ? "Bazı yüzeylerin ölçüsü yazılmadı" : q.left ? `${q.left} ölçü ya da sembol hiçbir görünüşte yer bulamadı` : row.cfgs > 1 ? "Parçanın açık olan çeşidi çizildi" : "")); } catch (e) { mark(row.id, "bad", e.message); log(`${row.name}: teknik resim yapılamadı. ${e.message}`, "warn"); }
        await new Promise((r) => setTimeout(r)); // the window stays alive
      }
    };
    await Promise.all([0, 1, 2].map(work));
    const R = out.filter(Boolean), stopped = getState().partRun.stop; if (getState().activeTab !== tab) { tell({ on: false, stop: false }); return log("Başka bir çizime geçildiği için paftalar eklenmedi. O çizime dönüp yeniden deneyin", "warn"); }
    let ids = [];
    if (R.length) commit((now) => { const w = putSheets(now, R, uid); ids = w.ids; return enter(w.doc, now.space); });
    tell({ on: false, stopped, ids });
    log(`${R.length} parçanın paftası hazır. Otomatik ölçüleri imalattan önce kontrol edin`, R.length ? "result" : "warn"); if (stopped) log("Çizim istek üzerine durduruldu");
    return ids;
  } catch (e) { tell({ on: false }); log(`Teknik resim yapılamadı: ${e.message}`, "err"); }
}

// ---------- what to do with them ----------
export const sheetsReady = () => { const s = getState(), r = s.partRun; return r && !r.on && r.tab === s.activeTab ? layoutsOf(pack(s.doc)).filter((l) => r.ids.includes(l.id)) : []; };
const pagesOf = () => { const d = pack(doc()); return sheetsReady().map((l) => [layoutSheet(d, l), l, { ...d, entities: l.entities, space: { kind: "layout", id: l.id } }, l.name]); };
export const partsPDF = () => plotPages(pagesOf().map((p) => p.slice(0, 3)), `${doc().name || word("Montaj")} ${word("parça resimleri")}`);
export const partsZIP = () => plotSeparate(pagesOf(), `${doc().name || word("Montaj")} ${word("parça resimleri")}`);
export function openSheets() {
  const l = sheetsReady()[0]; if (!l) return;
  setState({ mode: "2d", dialog: null }); commit((now) => enter(pack(now), { kind: "layout", id: l.id }));
  setState({ ribbon: "teknik", selection: [], zoomFit2d: Date.now() });
}
register("PARTDRAWINGS", () => {
  if (!isAsm(doc())) return log("Bu komut montaj ve kalıplar içindir. Açık model tek parça; onun resmi için Teknik Resim'i kullanın", "warn");
  setState({ dialog: "partDrawings" });
}, { alias: ["PARCARESIMLERI", "TUMPARCARESIMLERI"] });
