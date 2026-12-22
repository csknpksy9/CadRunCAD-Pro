// Paper-space rendering for the layout tab and plotting (vector PDF, PNG, SVG).
import { makeView, drawEntity, renderOpts, widthOf } from "./render2d";
import { getState, log, entColor } from "./store";
import { entBox, bbox, samplePts, fmt, dimGeom, expandInsert, gctx, eff } from "./geom";
import { download } from "./io";
import { explodeEnt } from "./modify";
import { sheetOf, sheetGeom, placement, drawSheetFurniture, scaleLabel, visibleEnts as visible } from "./sheet";
import { PdfContext } from "./pdfctx";
import { FONT, CAP } from "./font";

function extents(doc) {
  const pts = visible(doc).flatMap((e) => { const b = entBox(e); return [[b[0], b[1]], [b[2], b[3]]]; }).filter((p) => isFinite(p[0]) && Math.abs(p[0]) < 1e7);
  return pts.length ? bbox(pts) : [0, 0, 100, 100];
}

// Draws the sheet into a context whose unit is one paper millimetre.
export function drawSheet(ctx, doc, sheet = sheetOf(doc)) {
  const { W, H, frame: f } = sheetGeom(sheet), pl = placement(doc, sheet), { ext: b, area: a } = pl;
  ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, W, H);
  const v = makeView((b[0] + b[2]) / 2, (b[1] + b[3]) / 2, sheet.scale, a.w, a.h);
  const keep = gctx.anno;
  ctx.save();
  ctx.beginPath(); ctx.rect(f.x, f.y, f.w, f.h); ctx.clip();
  ctx.translate(a.x, a.y);
  Object.assign(renderOpts, { paper: true, mono: sheet.mono });
  gctx.anno = 1 / sheet.scale;
  try { visible(doc).forEach((e) => drawEntity(ctx, v, doc, e)); } finally { Object.assign(renderOpts, { paper: false, mono: false }); gctx.anno = keep; }
  ctx.restore();
  drawSheetFurniture(ctx, sheet);
  return pl;
}

// Fits the sheet into a pixel area of a canvas (layout tab and plot preview).
export function renderSheet(ctx, W, H, doc, sheet = sheetOf(doc)) {
  const g = sheetGeom(sheet), k = Math.min(W / g.W, H / g.H) * 0.94, ox = (W - g.W * k) / 2, oy = (H - g.H * k) / 2;
  ctx.fillStyle = "#3A3F4B"; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "rgba(0,0,0,0.4)"; ctx.fillRect(ox + 4, oy + 4, g.W * k, g.H * k);
  ctx.save(); ctx.translate(ox, oy); ctx.scale(k, k);
  try { return drawSheet(ctx, doc, sheet); } finally { ctx.restore(); }
}

export async function sheetPDF(doc, sheet, fontBase64) {
  const { jsPDF } = await import("jspdf");
  const { W, H } = sheetGeom(sheet);
  const pdf = new jsPDF({ orientation: W > H ? "landscape" : "portrait", unit: "mm", format: [W, H], compress: true, putOnlyUsedFonts: true });
  pdf.addFileToVFS("osifont.ttf", fontBase64); pdf.addFont("osifont.ttf", FONT, "normal");
  pdf.setProperties({ title: sheet.title, subject: sheet.number || "", author: sheet.creator || "", creator: "OpenCAD Pro" });
  drawSheet(new PdfContext(pdf), doc, sheet);
  return pdf;
}

async function fontData() {
  const { default: url } = await import("../fonts/osifont.ttf");
  const b = new Uint8Array(await (await fetch(url)).arrayBuffer());
  let s = "";
  for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192));
  return btoa(s);
}

export async function plot(format = "PDF") {
  const { doc } = getState(), sheet = sheetOf(doc), { W, H } = sheetGeom(sheet);
  const name = `${(doc.name || "cizim").replace(/\s+/g, "_")}_${sheet.paper}`;
  try {
    if (format === "PNG") {
      const dpmm = W * H > 3e5 ? 8 : 12, c = document.createElement("canvas"); // about 200 or 300 dpi
      c.width = W * dpmm; c.height = H * dpmm;
      await document.fonts.load(`10px ${FONT}`);
      const ctx = c.getContext("2d");
      ctx.scale(dpmm, dpmm);
      drawSheet(ctx, doc, sheet);
      const blob = await new Promise((r) => c.toBlob(r, "image/png"));
      await download(blob, `${name}.png`);
    } else await download((await sheetPDF(doc, sheet, await fontData())).output("blob"), `${name}.pdf`);
  } catch (e) { console.error(e); return log(`Çıktı oluşturulamadı: ${e.message}`, "err"); }
  log(`${sheet.paper} ${format} çıktısı oluşturuldu (ölçek ${scaleLabel(sheet.scale)})`, "result");
  if (!placement(doc, sheet).fits) log("Çizim bu ölçekte kâğıda sığmıyor veya antetle çakışıyor. Daha küçük ölçek ya da daha büyük kâğıt seçin.", "warn");
}

export function exportSVG() {
  const { doc } = getState();
  const b = extents(doc), pad = 5, W = b[2] - b[0] + pad * 2, H = b[3] - b[1] + pad * 2;
  const Y = (y) => fmt(b[3] + pad - y, 4), X = (x) => fmt(x - b[0] + pad, 4);
  const out = [];
  const one = (ent) => {
    const e = eff(ent), col = entColor(doc, e);
    if (e.type === "text") return out.push(`<text x="${X(e.p[0])}" y="${Y(e.p[1])}" font-size="${fmt(e.h / CAP)}" fill="${col}" font-family="osifont, sans-serif">${String(e.text).replace(/[<&]/g, "")}</text>`);
    if (e.type === "insert") return expandInsert(e).forEach(one);
    if (e.type === "table") return explodeEnt(e).forEach(one);
    if (e.type === "circle") return out.push(`<circle cx="${X(e.c[0])}" cy="${Y(e.c[1])}" r="${e.r}" fill="none" stroke="${col}" stroke-width="${widthOf(doc, e)}"/>`);
    if (e.type === "dim") { const g = dimGeom(e); out.push(`<text x="${X(g.text.p[0])}" y="${Y(g.text.p[1])}" font-size="${fmt((e.th || 2.5) / CAP)}" fill="${col}" font-family="osifont, sans-serif">${g.text.s}</text>`); }
    const pts = samplePts(e);
    if (pts.length > 1) out.push(`<polyline points="${pts.map((p) => `${X(p[0])},${Y(p[1])}`).join(" ")}" fill="${e.type === "hatch" ? col : "none"}" fill-opacity="${e.type === "hatch" ? 0.3 : 1}" stroke="${col}" stroke-width="${widthOf(doc, e)}"/>`);
  };
  visible(doc).forEach(one);
  download(`<svg xmlns="http://www.w3.org/2000/svg" width="${fmt(W)}mm" height="${fmt(H)}mm" viewBox="0 0 ${fmt(W)} ${fmt(H)}" style="background:#000">${out.join("")}</svg>`, `${doc.name}.svg`, "image/svg+xml");
  log(`${doc.name}.svg indirildi`, "result");
}
