// Paper-space rendering for Layout tabs and PLOT (PNG/PDF/SVG output).
import { makeView, drawEntity, renderOpts } from "./render2d";
import { layerOf, getState, log, entColor } from "./store";
import { entBox, bbox, samplePts, fmt, dimGeom, expandInsert } from "./geom";
import { download } from "./io";
import { explodeEnt } from "./modify";

export const PAPERS = { A4: [297, 210], A3: [420, 297], A2: [594, 420], A1: [841, 594] };

const visible = (doc) => doc.entities.filter((e) => layerOf(doc, e.layer).on !== false);
function extents(doc) {
  const pts = visible(doc).flatMap((e) => { const b = entBox(e); return [[b[0], b[1]], [b[2], b[3]]]; }).filter((p) => isFinite(p[0]) && Math.abs(p[0]) < 1e7);
  return pts.length ? bbox(pts) : [0, 0, 100, 100];
}

// Draws a paper sheet with title block into a W×H pixel area; returns the plot scale.
export function renderSheet(ctx, W, H, doc, paper = "A3", screen = false) {
  const [pw, ph] = PAPERS[paper];
  const k = Math.min(W / pw, H / ph) * (screen ? 0.9 : 1), ox = (W - pw * k) / 2, oy = (H - ph * k) / 2;
  if (screen) { ctx.fillStyle = "#3A3F4B"; ctx.fillRect(0, 0, W, H); ctx.fillStyle = "rgba(0,0,0,0.4)"; ctx.fillRect(ox + 6, oy + 6, pw * k, ph * k); }
  ctx.fillStyle = "#ffffff"; ctx.fillRect(ox, oy, pw * k, ph * k);
  const m = 10 * k, tbH = 18 * k;
  ctx.strokeStyle = "#000"; ctx.lineWidth = Math.max(1, 0.5 * k); ctx.setLineDash([]);
  ctx.strokeRect(ox + m, oy + m, pw * k - 2 * m, ph * k - 2 * m);
  const vx = ox + m, vy = oy + m, vw = pw * k - 2 * m, vh = ph * k - 2 * m - tbH;
  ctx.beginPath(); ctx.moveTo(vx, vy + vh); ctx.lineTo(vx + vw, vy + vh); ctx.stroke();
  const b = extents(doc), dw = Math.max(b[2] - b[0], 1e-3), dh = Math.max(b[3] - b[1], 1e-3);
  const scale = Math.min(vw / dw, vh / dh) * 0.9;
  const v = makeView((b[0] + b[2]) / 2, (b[1] + b[3]) / 2, scale, vw, vh);
  ctx.save();
  ctx.beginPath(); ctx.rect(vx, vy, vw, vh); ctx.clip();
  ctx.translate(vx, vy);
  renderOpts.paper = true;
  try { visible(doc).forEach((e) => drawEntity(ctx, v, doc, e)); } finally { renderOpts.paper = false; }
  ctx.restore();
  const ratio = scale / k;
  ctx.fillStyle = "#000"; ctx.font = `${Math.max(8, 4 * k)}px "IBM Plex Sans", sans-serif`; ctx.textBaseline = "middle";
  const ty = vy + vh + tbH / 2;
  ctx.fillText(doc.name, vx + 4 * k, ty);
  ctx.fillText(`Ölçek 1:${fmt(1 / ratio, 2)}`, vx + vw * 0.45, ty);
  ctx.fillText(`${paper} · mm · OpenCAD Pro`, vx + vw * 0.7, ty);
  return ratio;
}

export async function plot(format = "PDF", paper = "A3") {
  const { doc } = getState();
  const [pw, ph] = PAPERS[paper], dpmm = 8;
  const c = document.createElement("canvas");
  c.width = pw * dpmm; c.height = ph * dpmm;
  const ratio = renderSheet(c.getContext("2d"), c.width, c.height, doc, paper);
  const name = (doc.name || "cizim").replace(/\s+/g, "_");
  if (format === "PNG") {
    const png = await new Promise((res) => c.toBlob(res, "image/png"));
    if (!(await download(png, `${name}_${paper}.png`))) return;
  } else {
    const { jsPDF } = await import("jspdf");
    const pdf = new jsPDF({ orientation: "landscape", unit: "mm", format: [pw, ph] });
    pdf.addImage(c.toDataURL("image/png"), "PNG", 0, 0, pw, ph);
    if (!(await download(pdf.output("blob"), `${name}_${paper}.pdf`))) return;
  }
  log(`${paper} ${format} çıktısı oluşturuldu (ölçek ≈ 1:${fmt(1 / ratio, 2)})`, "result");
}

export async function exportSVG() {
  const { doc } = getState();
  const b = extents(doc), pad = 5, W = b[2] - b[0] + pad * 2, H = b[3] - b[1] + pad * 2;
  const Y = (y) => fmt(b[3] + pad - y, 4), X = (x) => fmt(x - b[0] + pad, 4);
  const out = [];
  const one = (e) => {
    const col = entColor(doc, e);
    if (e.type === "text") return out.push(`<text x="${X(e.p[0])}" y="${Y(e.p[1])}" font-size="${e.h}" fill="${col}" font-family="monospace">${String(e.text).replace(/[<&]/g, "")}</text>`);
    if (e.type === "insert") return expandInsert(e).forEach(one);
    if (e.type === "table") return explodeEnt(e).forEach(one);
    if (e.type === "circle") return out.push(`<circle cx="${X(e.c[0])}" cy="${Y(e.c[1])}" r="${e.r}" fill="none" stroke="${col}" stroke-width="0.25"/>`);
    if (e.type === "dim") { const g = dimGeom(e); out.push(`<text x="${X(g.text.p[0])}" y="${Y(g.text.p[1])}" font-size="${e.th || 2.5}" fill="${col}" font-family="monospace">${g.text.s}</text>`); }
    const pts = samplePts(e);
    if (pts.length > 1) out.push(`<polyline points="${pts.map((p) => `${X(p[0])},${Y(p[1])}`).join(" ")}" fill="${e.type === "hatch" ? col : "none"}" fill-opacity="${e.type === "hatch" ? 0.3 : 1}" stroke="${col}" stroke-width="0.25"/>`);
  };
  visible(doc).forEach(one);
  const ok = await download(`<svg xmlns="http://www.w3.org/2000/svg" width="${fmt(W)}mm" height="${fmt(H)}mm" viewBox="0 0 ${fmt(W)} ${fmt(H)}" style="background:#000">${out.join("")}</svg>`, `${doc.name}.svg`, "image/svg+xml");
  if (ok) log(`${doc.name}.svg kaydedildi`, "result");
}
