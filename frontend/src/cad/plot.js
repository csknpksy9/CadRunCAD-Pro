// Paper-space rendering for the layout tab and plotting (vector PDF, PNG, SVG).
import { plainRich, richFonts } from "./richtext";
import { makeView, drawEntity, picturesReady, renderOpts, widthOf } from "./render2d";
import { aim, getState, log, entColor, layerOf, layerShown } from "./store";
import { entBox, bbox, samplePts, fmt, expandInsert, gctx, eff } from "./geom";
import { download } from "./io";
import { explodeEnt } from "./modify";
import { isAnno } from "./symbols";
import { paperName } from "./sheettpl";
import { sheetGeom, placement, drawSheetFurniture, scaleLabel, visibleEnts as visible } from "./sheet";
import { layoutsOf, layoutEnts, layoutSheet, activeLayout, pack, shownName } from "./spaces";
import { PdfContext } from "./pdfctx";
import { FONT, CAP } from "./font";
import { fault } from "./journal";
import { loaded } from "./pictures";

function extents(doc) {
  const pts = visible(doc).flatMap((e) => { const b = entBox(e); return [[b[0], b[1]], [b[2], b[3]]]; }).filter((p) => isFinite(p[0]) && Math.abs(p[0]) < 1e7);
  return pts.length ? bbox(pts) : [0, 0, 100, 100];
}

const current = (doc) => activeLayout(doc) || layoutsOf(doc)[0];
// Draws a layout into a context whose unit is one paper millimetre: its viewports and paper objects, then frame and title block.
export function drawSheet(ctx, doc, sheet = layoutSheet(doc), layout = current(doc)) {
  const { W, H, frame: f } = sheetGeom(sheet), keep = gctx.anno;
  ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, W, H);
  ctx.save();
  if (sheet.frame !== false) { ctx.beginPath(); ctx.rect(f.x, f.y, f.w, f.h); ctx.clip(); }
  Object.assign(renderOpts, { paper: true, mono: sheet.mono });
  gctx.anno = 1;
  try {
    const v = makeView(W / 2, H / 2, 1, W, H);
    layoutEnts(doc, layout, sheet).forEach((e) => { const l = layerOf(doc, e.layer); if (layerShown(l) && l.plot !== false) drawEntity(ctx, v, doc, e); });
  } finally { Object.assign(renderOpts, { paper: false, mono: false }); gctx.anno = keep; }
  ctx.restore();
  drawSheetFurniture(ctx, sheet);
}

// Fits the sheet into a pixel area of a canvas (layout tab and plot preview).
export function renderSheet(ctx, W, H, doc, sheet = layoutSheet(doc), layout = current(doc)) {
  const g = sheetGeom(sheet), k = Math.min(W / g.W, H / g.H) * 0.94, ox = (W - g.W * k) / 2, oy = (H - g.H * k) / 2;
  ctx.fillStyle = "#3A3F4B"; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "rgba(0,0,0,0.4)"; ctx.fillRect(ox + 4, oy + 4, g.W * k, g.H * k);
  ctx.save(); ctx.translate(ox, oy); ctx.scale(k, k);
  try { return drawSheet(ctx, doc, sheet, layout); } finally { ctx.restore(); }
}

// One PDF page for every [sheet, layout], or [sheet, layout, drawing] where they come from several drawings
export async function sheetPDF(doc, sheet, fontBase64, pages = [[sheet, current(doc)]], more = {}) {
  const { jsPDF } = await import("jspdf"), size = (s) => { const { W, H } = sheetGeom(s); return [[W, H], W > H ? "landscape" : "portrait"]; };
  const [format, orientation] = size(pages[0][0]);
  const pdf = new jsPDF({ orientation, unit: "mm", format, compress: true, putOnlyUsedFonts: true });
  pdf.addFileToVFS("osifont.ttf", fontBase64); pdf.addFont("osifont.ttf", FONT, "normal");
  for (const [name, data] of Object.entries(more)) { pdf.addFileToVFS(`${name}.ttf`, data); pdf.addFont(`${name}.ttf`, name, "normal"); }
  pdf.setProperties({ title: sheet.title, subject: sheet.number || "", author: sheet.creator || "", creator: "CADRUN" });
  try {
    pages.forEach(([s, l, d], i) => { if (i) pdf.addPage(...size(s)); if (d) aim(d); drawSheet(new PdfContext(pdf), d || doc, s, l); });
  } finally { if (pages.some((p) => p[2])) aim(getState().doc); }
  return pdf;
}

const FILES = { osifont: () => import("../fonts/osifont.ttf"), "Liberation Sans": () => import("../fonts/LiberationSans-Regular.ttf"), "Liberation Serif": () => import("../fonts/LiberationSerif-Regular.ttf") };
async function fontData(name = FONT) {
  const { default: url } = await FILES[name]();
  const b = new Uint8Array(await (await fetch(url)).arrayBuffer());
  let s = "";
  for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192));
  return btoa(s);
}

const fontsOf = (doc) => {
  const inText = [doc.entities, doc.model || [], ...(doc.layouts || []).map((l) => l.entities || []), ...Object.values(doc.blocks || {}).map((b) => b.entities)].flat().filter((e) => e.rich).flatMap((e) => richFonts(e.text));
  return [...new Set([...Object.values(doc.styles || {}).map((s) => s.font), ...inText])].filter((f) => f && f !== FONT && FILES[f]);
};
// The sheets of several drawings in one PDF
export async function plotPages(pages, name) {
  const more = {};
  for (const f of new Set(pages.flatMap((p) => fontsOf(p[2])))) more[f] = await fontData(f);
  await picturesReady(pages.flatMap((p) => [p[2].entities, ...(p[2].layouts || []).map((l) => l.entities || []), ...Object.values(p[2].blocks || {}).map((b) => b.entities)].flat()));
  await loaded(pages.map((p) => p[0].logo?.src));
  const pdf = await sheetPDF(pages[0][2], { ...pages[0][0], title: name }, await fontData(), pages.map(([s, ...r], i) => [i ? s : { ...s }, ...r]), more);
  if ((await download(pdf.output("blob"), `${name.replace(/\s+/g, "_")}.pdf`)) === false) return;
  log(`${pages.length} pafta tek PDF'e yazıldı`, "result");
}

// One PDF for every [sheet, layout, drawing, name of the file], together in a ZIP
export async function plotSeparate(pages, name) {
  const { zipSync } = await import("three/examples/jsm/libs/fflate.module.js"), font = await fontData(), more = {}, files = {};
  for (const f of new Set(pages.flatMap((p) => fontsOf(p[2])))) more[f] = await fontData(f);
  await picturesReady(pages.flatMap((p) => p[1].entities || []));
  await loaded(pages.map((p) => p[0].logo?.src));
  for (const [s, l, d, called] of pages) {
    const base = called.replace(/[\\/:*?"<>|\s]+/g, "_") || "pafta"; let n = base; for (let i = 2; files[`${n}.pdf`]; i++) n = `${base}_${i}`;
    files[`${n}.pdf`] = new Uint8Array((await sheetPDF(d, s, font, [[s, l, d]], more)).output("arraybuffer"));
  }
  if ((await download(new Blob([zipSync(files, { level: 0 })], { type: "application/zip" }), `${name.replace(/\s+/g, "_")}.zip`)) === false) return;
  log(`${pages.length} pafta ayrı PDF dosyaları olarak tek ZIP'e yazıldı`, "result");
}

export async function plot(format = "PDF", all = false) {
  const { doc } = getState(), sheet = layoutSheet(doc), { W, H } = sheetGeom(sheet), pages = all ? layoutsOf(doc).map((l) => [layoutSheet(doc, l), l]) : undefined;
  const name = `${((all ? doc.name : shownName(doc)) || "cizim").replace(/\s+/g, "_")}_${all ? "tum-paftalar" : paperName(sheet)}`;
  try {
    const used = fontsOf(doc), more = {};
    await picturesReady([...doc.entities, ...(doc.model || []), ...(doc.layouts || []).flatMap((l) => l.entities || [])]);
    await loaded([sheet, ...(pages || []).map((p) => p[0])].map((s) => s.logo?.src));
    for (const f of used) { if (format === "PNG") await document.fonts.load(`10px "${f}"`); else more[f] = await fontData(f); }
    if (format === "PNG") {
      const dpmm = W * H > 3e5 ? 8 : 12, c = document.createElement("canvas"); // about 200 or 300 dpi
      c.width = W * dpmm; c.height = H * dpmm;
      await document.fonts.load(`10px ${FONT}`);
      const ctx = c.getContext("2d");
      ctx.scale(dpmm, dpmm);
      drawSheet(ctx, doc, sheet);
      const blob = await new Promise((r) => c.toBlob(r, "image/png"));
      if (!(await download(blob, `${name}.png`))) return;
    } else if (!(await download((await sheetPDF(doc, sheet, await fontData(), pages, more)).output("blob"), `${name}.pdf`))) return;
  } catch (e) { console.error(e); fault(e, "plot"); return log(`Çıktı oluşturulamadı: ${e.message}`, "err"); }
  log(all ? `${pages.length} pafta tek PDF'e yazıldı` : `${paperName(sheet)} ${format} çıktısı oluşturuldu (ölçek ${scaleLabel(sheet.scale)})`, "result");
  if (!all && layoutEnts(doc, current(doc), sheet).some((e) => e.auto) && !placement(doc, sheet).fits) log("Çizim bu ölçekte kâğıda sığmıyor veya antetle çakışıyor. Daha küçük ölçek ya da daha büyük kâğıt seçin.", "warn");
}

export async function exportSVG() {
  const doc = pack(getState().doc), name = shownName(getState().doc);
  const b = extents(doc), pad = 5, W = b[2] - b[0] + pad * 2, H = b[3] - b[1] + pad * 2;
  const Y = (y) => fmt(b[3] + pad - y, 4), X = (x) => fmt(x - b[0] + pad, 4);
  const out = [];
  const one = (ent) => {
    const e = eff(ent), col = entColor(doc, e);
    if (e.type === "text") return out.push(`<text x="${X(e.p[0])}" y="${Y(e.p[1])}" font-size="${fmt(e.h / CAP)}" fill="${col}" font-family="osifont, sans-serif">${(e.rich ? plainRich(e.text) : String(e.text)).replace(/[<&]/g, "")}</text>`);
    if (e.type === "insert") return expandInsert(e).forEach(one);
    if (e.type === "table") return explodeEnt(e).forEach(one);
    if (e.type === "circle") return out.push(`<circle cx="${X(e.c[0])}" cy="${Y(e.c[1])}" r="${e.r}" fill="none" stroke="${col}" stroke-width="${widthOf(doc, e)}"/>`);
    if (isAnno(e)) return explodeEnt(e).forEach(one);
    const pts = samplePts(e);
    if (pts.length > 1) out.push(`<polyline points="${pts.map((p) => `${X(p[0])},${Y(p[1])}`).join(" ")}" fill="${e.type === "hatch" ? col : "none"}" fill-opacity="${e.type === "hatch" ? 0.3 : 1}" stroke="${col}" stroke-width="${widthOf(doc, e)}"/>`);
  };
  visible(doc).forEach(one);
  const ok = await download(`<svg xmlns="http://www.w3.org/2000/svg" width="${fmt(W)}mm" height="${fmt(H)}mm" viewBox="0 0 ${fmt(W)} ${fmt(H)}" style="background:#000">${out.join("")}</svg>`, `${name}.svg`, "image/svg+xml");
  if (ok) log(`${name}.svg kaydedildi`, "result");
}

// Everything that is drawn as lines in mm with its colour; `texts` counts what cannot be a line.
export function plainLines(doc) {
  const lines = []; let texts = 0;
  const one = (ent) => {
    const e = eff(ent);
    if (e.type === "text" || e.type === "attdef") return texts++;
    if (e.type === "insert") return expandInsert(e).forEach(one);
    if (["image", "point", "wipeout", "viewport", "xline", "ray"].includes(e.type)) return null;
    if (e.type === "table" || isAnno(e)) return explodeEnt(e).forEach(one);
    const color = entColor(doc, e);
    if (e.type === "hatch") return e.pattern === "SOLID" || e.grad ? null : explodeEnt(e).forEach(one);
    const pts = samplePts(e);
    return pts.length > 1 && lines.push({ pts, color });
  };
  visible(doc).forEach((e) => { if (layerOf(doc, e.layer).plot !== false) one(e); });
  return { lines, texts };
}
