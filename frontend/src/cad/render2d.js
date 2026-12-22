import { around } from "./lookup";
import { richOf, boxOf, styleOf, imageCorners, polar, perp, norm, sub, add, mul, gctx, samplePts, arcPts, TAU, expandInsert, tableLines, tableTexts, hatchLines, polySegs, eff } from "./geom";
import { annoGeom, arrowPoly } from "./symbols";
import { gripsOf } from "./grips";
import { entColor, layerOf, layerShown, runtime } from "./store";
import { modelEnts, vpToPaper, vpToModel, vpOutline } from "./spaces";
import { FONT, CAP, FONTS } from "./font";
import { widthsOf } from "./paths";

// paper: the context is in paper millimetres (sheets and plots) instead of screen pixels.
// sheet: a layout on screen, white paper drawn in pixels.
export const renderOpts = { lw: false, paper: false, mono: false, sheet: false };

const DASH = { Continuous: [], Dashed: [10, 6], Hidden: [5, 4], Center: [18, 4, 4, 4], Phantom: [18, 4, 4, 4, 4, 4], Dot: [2, 4], DashedSpaced: [10, 14], LongShort: [18, 4, 7, 4], DashDot: [10, 4, 2, 4], DashDotDot: [10, 4, 2, 4, 2, 4], DashDashDot: [10, 4, 10, 4, 2, 4] };
// ISO 128-2 line types as multiples of the line width: dash 12d, long dash 24d, dot 0.5d, gap 3d
const ISO_DASH = { Dashed: [12, 3], Hidden: [12, 3], Center: [24, 3, 0.5, 3], Phantom: [24, 3, 0.5, 3, 0.5, 3], Dot: [0.5, 3], DashedSpaced: [12, 18], LongShort: [24, 3, 6, 3], DashDot: [12, 3, 0.5, 3], DashDotDot: [12, 3, 0.5, 3, 0.5, 3], DashDashDot: [12, 3, 12, 3, 0.5, 3] };
export const LTYPES = Object.keys(DASH);
export const ltypesOf = (doc) => [...LTYPES, ...Object.keys(doc.ltypes || {}).filter((n) => !DASH[n])];
// Dashes in context units. Line types loaded from a file are lengths in mm (times LTSCALE), the built-in ones follow the line width.
function dashOf(doc, name, lw, v, k) {
  const own = !DASH[name] && doc.ltypes?.[name];
  if (own) { const d = own.map((x) => Math.max(Math.abs(x) * k * v.scale * gctx.anno, renderOpts.paper ? 0.1 : 1)); return d.reduce((a, b) => a + b, 0) < (renderOpts.paper ? 0.3 : 4) ? [] : d; }
  return renderOpts.paper ? (ISO_DASH[name] || []).map((x) => x * lw * k) : (DASH[name] || []).map((x) => x * k);
}
export const DEFAULT_LW = 0.25;
const px = () => (renderOpts.paper ? 0.25 : 1); // one "screen pixel" of symbol size in context units

// Printed line width in mm. Annotation on a wide layer uses the narrow line of that group (ISO 128: ratio 2:1).
export function widthOf(doc, e) {
  if (e.lw) return e.lw;
  const w = layerOf(doc, e.layer).lw || DEFAULT_LW;
  return w > DEFAULT_LW && ["dim", "leader", "hatch", "sym"].includes(e.type) ? w / 2 : w;
}

export function makeView(cx, cy, scale, w, h) {
  return {
    cx, cy, scale, w, h,
    toS: (p) => [(p[0] - cx) * scale + w / 2, h / 2 - (p[1] - cy) * scale],
    toW: (x, y) => [(x - w / 2) / scale + cx, (h / 2 - y) / scale + cy],
  };
}

function path(ctx, v, pts) {
  pts.forEach((p, i) => { const [x, y] = v.toS(p); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
}

function text(ctx, v, p, s, h, rot, align = "left", { font = FONT, wf = 1, ob = 0 } = {}) {
  const px = h * v.scale;
  if (px < 2 && !renderOpts.paper) return;
  need(font);
  const [x, y] = v.toS(p);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-(rot || 0));
  if (wf !== 1 || ob) ctx.transform(wf, 0, -Math.tan(ob), 1, 0, 0);
  ctx.font = `${px / (FONTS[font]?.cap || CAP)}px ${font === FONT ? FONT : `"${font}"`}, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = "alphabetic";
  String(s).split("\n").forEach((l, i) => ctx.fillText(l, 0, i * px * 1.4));
  ctx.restore();
}

// A lettering font is fetched when it is first needed; texts are measured and drawn again once it is there
const asked = new Set([FONT]);
function need(font) {
  if (asked.has(font) || typeof document === "undefined" || !document.fonts?.load) return;
  asked.add(font);
  document.fonts.load(`20px "${font}"`).then(() => { gctx.look = (gctx.look || 0) + 1; runtime.view2d?.refresh?.(); }).catch(() => {});
}
// A paragraph with formatting inside it
function rich(ctx, v, e, color) {
  if (e.h * v.scale < 2 && !renderOpts.paper) return;
  const { runs, strokes } = richOf(e), k = v.scale, [x, y] = v.toS(e.p), tint = (c) => (!c || (renderOpts.paper && renderOpts.mono) ? color : (renderOpts.paper || renderOpts.sheet) && c === "#ffffff" ? "#000000" : c);
  ctx.save();
  ctx.translate(x, y); ctx.rotate(-(e.rot || 0));
  ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
  for (const r of runs) {
    need(r.font);
    ctx.save();
    ctx.translate(r.x * k, r.y * k);
    if (r.wf !== 1 || r.ob) ctx.transform(r.wf, 0, -Math.tan(r.ob), 1, 0, 0);
    ctx.font = `${(r.h * k) / (FONTS[r.font]?.cap || CAP)}px ${r.font === FONT ? FONT : `"${r.font}"`}, sans-serif`;
    ctx.fillStyle = tint(r.color);
    ctx.fillText(r.s, 0, 0);
    if (r.bold) for (const d of [0.03, 0.06]) ctx.fillText(r.s, (d * r.h * k) / r.wf, 0); // the lettering has no bold cut, so it is struck again beside itself
    ctx.restore();
  }
  ctx.setLineDash([]);
  for (const s of strokes) { ctx.strokeStyle = tint(s.color); ctx.lineWidth = Math.max(renderOpts.paper ? 0 : 1, s.w * k); ctx.beginPath(); ctx.moveTo(s.x0 * k, s.y0 * k); ctx.lineTo(s.x1 * k, s.y1 * k); ctx.stroke(); }
  ctx.restore();
}

const blend = (hex, k) => `#${[1, 3, 5].map((i) => Math.round(255 - (255 - parseInt(hex.slice(i, i + 2), 16)) * k).toString(16).padStart(2, "0")).join("")}`;

const grey = (c) => { const v = Math.round(0.3 * parseInt(c.slice(1, 3), 16) + 0.59 * parseInt(c.slice(3, 5), 16) + 0.11 * parseInt(c.slice(5, 7), 16)).toString(16).padStart(2, "0"); return `#${v}${v}${v}`; };
// grad: { c1, c2, a }, a colour change across the hatched area
function gradient(ctx, v, e) {
  const a = e.grad.a || 0, u = [Math.cos(a), Math.sin(a)], T = e.loops[0].map((p) => p[0] * u[0] + p[1] * u[1]), lo = Math.min(...T), hi = Math.max(...T), n = e.loops[0][0][0] * -u[1] + e.loops[0][0][1] * u[0];
  const P = (t) => v.toS([u[0] * t - u[1] * n, u[1] * t + u[0] * n]), g = ctx.createLinearGradient(...P(lo), ...P(hi)), ok = (c) => (renderOpts.paper && renderOpts.mono ? grey(c) : c);
  g.addColorStop(0, ok(e.grad.c1)); g.addColorStop(1, ok(e.grad.c2));
  return g;
}
// The same in a PDF, as narrow strips inside the outline
function strips(ctx, v, e) {
  const a = e.grad.a || 0, u = [Math.cos(a), Math.sin(a)], pts = e.loops[0], A = pts.map((p) => p[0] * u[0] + p[1] * u[1]), B = pts.map((p) => p[1] * u[0] - p[0] * u[1]), lo = Math.min(...A), hi = Math.max(...A), b0 = Math.min(...B), b1 = Math.max(...B), n = 96;
  const P = (s, t) => [u[0] * s - u[1] * t, u[1] * s + u[0] * t], rgb = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)), tone = renderOpts.mono ? grey : (c) => c, c1 = rgb(tone(e.grad.c1)), c2 = rgb(tone(e.grad.c2));
  ctx.clip("evenodd");
  for (let i = 0; i < n; i++) {
    const s = lo + ((hi - lo) * i) / n, t = lo + ((hi - lo) * Math.min(n, i + 1.2)) / n;
    ctx.fillStyle = `#${c1.map((x, k) => Math.round(x + ((c2[k] - x) * (i + 0.5)) / n).toString(16).padStart(2, "0")).join("")}`;
    ctx.beginPath(); path(ctx, v, [P(s, b0), P(t, b0), P(t, b1), P(s, b1)]); ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}
const pictures = new Map();
// Pictures that were not on the screen yet are loaded before printing
export const picturesReady = (ents) => Promise.all([...new Set(ents.filter((e) => e.type === "image" && e.src).map((e) => e.src))].map((src) => {
  let i = pictures.get(src);
  if (!i) { i = new Image(); i.src = src; pictures.set(src, i); }
  return i.complete ? null : i.decode().catch(() => {});
}));
function image(ctx, v, e, opt) {
  const c = imageCorners(e).map(v.toS), box = () => { ctx.beginPath(); [...c, c[0]].forEach((p, i) => (i ? ctx.lineTo(...p) : ctx.moveTo(...p))); };
  if (opt.outline) { box(); ctx.stroke(); return; }
  if (!e.src) { // the file of the picture is not here: a crossed frame with its name
    box(); ctx.moveTo(...c[0]); ctx.lineTo(...c[2]); ctx.moveTo(...c[1]); ctx.lineTo(...c[3]); ctx.stroke();
    const w = Math.hypot(c[1][0] - c[0][0], c[1][1] - c[0][1]), t = `Resim yok: ${e.file || "?"}`, s = Math.min(12, (w / t.length) * 1.6);
    if (s > 4) { ctx.font = `${s}px "IBM Plex Sans", sans-serif`; ctx.fillStyle = ctx.strokeStyle; ctx.fillText(t, c[0][0] + 6, c[0][1] - 6); }
    return;
  }
  let img = pictures.get(e.src);
  if (!img) { img = new Image(); img.onload = () => runtime.view2d?.refresh?.(); img.src = e.src; pictures.set(e.src, img); }
  if (img.complete && img.naturalWidth) {
    ctx.save();
    if (e.clip) { ctx.beginPath(); path(ctx, v, e.clip); ctx.closePath(); ctx.clip(); }
    // image pixels run from the upper left corner to the right and down
    const [ll, , ur, ul] = c;
    ctx.transform((ur[0] - ul[0]) / img.naturalWidth, (ur[1] - ul[1]) / img.naturalWidth, (ll[0] - ul[0]) / img.naturalHeight, (ll[1] - ul[1]) / img.naturalHeight, ul[0], ul[1]);
    ctx.drawImage(img, 0, 0);
    ctx.restore();
  }
  if (opt.color || !img.complete) { box(); ctx.stroke(); }
}
// A polyline with width: every piece is a filled band
function bands(ctx, v, e) {
  polySegs(e).forEach((s, i) => {
    const [w0, w1] = widthsOf(e, i), pts = s.t === "line" ? [s.p1, s.p2] : arcPts(s.c, s.r, s.a0, s.a1), L = [], R = [];
    if (s.cw) pts.reverse();
    pts.forEach((p, k) => {
      const n = s.t === "line" ? perp(norm(sub(s.p2, s.p1))) : mul(norm(sub(p, s.c)), s.cw ? 1 : -1), w = (w0 + ((w1 - w0) * k) / (pts.length - 1)) / 2;
      L.push(add(p, mul(n, w))); R.unshift(sub(p, mul(n, w)));
    });
    ctx.beginPath(); path(ctx, v, [...L, ...R]); ctx.closePath(); ctx.fill();
  });
}

function hatch(ctx, v, e, color) {
  if (e.pattern === "SOLID") {
    ctx.save();
    ctx.beginPath();
    e.loops.forEach((l) => { path(ctx, v, l); ctx.closePath(); });
    if (e.grad && !ctx.createLinearGradient) return strips(ctx, v, e);
    if (e.grad) ctx.fillStyle = gradient(ctx, v, e);
    else if (renderOpts.paper) ctx.fillStyle = blend(color, 0.45);
    else { ctx.globalAlpha = 0.45; ctx.fillStyle = color; }
    ctx.fill("evenodd");
    ctx.restore();
    return;
  }
  ctx.setLineDash([]);
  ctx.beginPath();
  // when zoomed out, rows closer than 3 pixels are thinned so that dense hatches stay legible and cheap
  hatchLines(e, undefined, renderOpts.paper ? 0 : 3 / v.scale).forEach((l) => path(ctx, v, l));
  ctx.stroke();
}

// On the screen an object smaller than a pixel is a dot; true when it was drawn that way
export function drawSmall(ctx, v, doc, e) {
  if (renderOpts.paper || ["xline", "ray", "point"].includes(e.type)) return false;
  const q = boxOf(e);
  if ((q[2] - q[0]) * v.scale >= 1 || (q[3] - q[1]) * v.scale >= 1) return false;
  const [x, y] = v.toS([q[0], q[1]]);
  ctx.fillStyle = "#8C97A7"; ctx.fillRect(x, y, 1, 1);
  return true;
}
// The view of paper v as seen in the model through a viewport
export const viewThrough = (v, vp) => ({ scale: v.scale * vp.scale, cx: vp.vc[0], cy: vp.vc[1], w: v.w, h: v.h, toS: (p) => v.toS(vpToPaper(vp, p)), toW: (x, y) => vpToModel(vp, v.toW(x, y)) });
function viewport(ctx, v, doc, e, color, opt) {
  const outline = () => { ctx.beginPath(); path(ctx, v, vpOutline(e)); ctx.closePath(); }, keep = gctx.anno, hidden = new Set(e.frozen || []), vv = viewThrough(v, e);
  if (e.on !== false && !opt.outline) {
    ctx.save(); outline(); ctx.clip();
    gctx.anno = 1 / e.scale;
    const B = vpOutline(e).map((p) => vpToModel(e, p)), X = B.map((p) => p[0]), Y = B.map((p) => p[1]), win = [Math.min(...X), Math.min(...Y), Math.max(...X), Math.max(...Y)];
    try { for (const m of around(modelEnts(doc), win)) { const l = layerOf(doc, m.layer); if (layerShown(l) && !hidden.has(l.name) && !(renderOpts.paper && l.plot === false) && inWindow(m, win)) drawSmall(ctx, vv, doc, m) || drawEntity(ctx, vv, doc, m); } } finally { gctx.anno = keep; ctx.restore(); }
  }
  if (renderOpts.paper) return;
  ctx.strokeStyle = opt.color || (opt.active ? "#0A84FF" : color === "#000000" ? "#8C97A7" : color); ctx.lineWidth = opt.active ? 3 : opt.width || 1; ctx.setLineDash(opt.dash || []);
  outline(); ctx.stroke();
}
// False only for objects that lie wholly outside the shown area
export function inWindow(e, [x0, y0, x1, y1]) {
  if (e.hid) return false;
  if (e.type === "xline" || e.type === "ray") return true;
  const b = boxOf(e);
  return b[2] >= x0 && b[0] <= x1 && b[3] >= y0 && b[1] <= y1;
}

export function drawEntity(ctx, v, doc, ent, opt = {}) {
  if (ent.hid) return;
  const tr = ent.tr ?? layerOf(doc, ent.layer).tr;
  if (tr && !opt.solid) { ctx.save(); ctx.globalAlpha = 1 - tr / 100; drawEntity(ctx, v, doc, ent, { ...opt, solid: true }); ctx.restore(); return; }
  const e = eff(ent), u = px();
  const layer = layerOf(doc, e.layer);
  let color = opt.color || entColor(doc, e);
  if ((renderOpts.paper && renderOpts.mono) || ((renderOpts.paper || renderOpts.sheet) && /^#f{3,6}$/i.test(color))) color = "#000000";
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  const ltype = e.ltype && e.ltype !== "BYLAYER" ? e.ltype : layer.ltype, lw = widthOf(doc, e), lts = (e.lts || 1) * (doc.settings.ltscale || 1);
  if (renderOpts.paper) {
    const dash = dashOf(doc, ltype, lw, v, lts);
    ctx.lineWidth = lw; ctx.setLineDash(dash); ctx.lineCap = dash.length ? "butt" : "round"; ctx.lineJoin = "round";
  } else {
    ctx.lineWidth = opt.width || (renderOpts.lw ? Math.max(1, lw * 4) : 1);
    ctx.setLineDash(opt.dash || dashOf(doc, ltype, lw, v, lts));
  }
  switch (e.type) {
    case "point": {
      const [x, y] = v.toS(e.p), mode = doc.settings.pdmode ?? 34, r = (doc.settings.pdsize || 0) > 0 ? (doc.settings.pdsize / 2) * v.scale : 4 * u, L = (...p) => { ctx.beginPath(); p.forEach(([a, b], i) => (i % 2 ? ctx.lineTo(x + a * r, y + b * r) : ctx.moveTo(x + a * r, y + b * r))); ctx.stroke(); }, shape = mode % 32;
      if (mode !== 34) { // PDMODE figures; 34 is the program's own dotted cross
        if (shape === 0) { ctx.beginPath(); ctx.arc(x, y, u, 0, TAU); ctx.fill(); }
        if (shape === 2) L([-1, 0], [1, 0], [0, -1], [0, 1]);
        if (shape === 3) L([-0.7, -0.7], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7]);
        if (shape === 4) L([0, 0], [0, -1]);
        if (mode & 32) { ctx.beginPath(); ctx.arc(x, y, r / 1.5, 0, TAU); ctx.stroke(); }
        if (mode & 64) L([-0.67, -0.67], [0.67, -0.67], [0.67, -0.67], [0.67, 0.67], [0.67, 0.67], [-0.67, 0.67], [-0.67, 0.67], [-0.67, -0.67]);
        break;
      }
      ctx.beginPath(); ctx.arc(x, y, 2 * u, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.moveTo(x - 4 * u, y); ctx.lineTo(x + 4 * u, y); ctx.moveTo(x, y - 4 * u); ctx.lineTo(x, y + 4 * u); ctx.stroke();
      break;
    }
    case "text": if (e.rich) rich(ctx, v, e, color); else text(ctx, v, e.p, e.text, e.h, e.rot, e.align || "left", styleOf(e)); break;
    case "attdef": if (!renderOpts.paper) text(ctx, v, e.p, e.tag, e.h, e.rot, e.align || "left", styleOf(e)); break;
    case "image": image(ctx, v, e, opt); break;
    case "wipeout": {
      ctx.beginPath(); path(ctx, v, e.pts); ctx.closePath();
      ctx.fillStyle = renderOpts.paper || renderOpts.sheet ? "#ffffff" : "#0B0D10"; ctx.fill();
      if (e.frame !== false && !renderOpts.paper) { ctx.strokeStyle = "#3E485C"; ctx.stroke(); }
      break;
    }
    case "hatch": hatch(ctx, v, e, color); break;
    case "viewport": viewport(ctx, v, doc, e, color, opt); break;
    case "dim": case "leader": case "sym": {
      const g = annoGeom(e.th ? e : { ...e, th: doc.settings.dimtxt }), w = ctx.lineWidth;
      ctx.beginPath(); g.lines.forEach((l) => path(ctx, v, l)); ctx.stroke();
      g.arcs.forEach((a) => { ctx.beginPath(); path(ctx, v, arcPts(a.c, a.r, a.a0, a.a1)); ctx.stroke(); });
      if (g.center.length) {
        const d = opt.dash || (renderOpts.paper ? ISO_DASH.Center.map((k) => k * w) : DASH.Center);
        ctx.setLineDash(d); ctx.beginPath(); g.center.forEach((l) => path(ctx, v, l)); ctx.stroke();
      }
      ctx.setLineDash([]);
      if (g.wide.length) { ctx.lineWidth = w * 2; ctx.beginPath(); g.wide.forEach((l) => path(ctx, v, l)); ctx.stroke(); ctx.lineWidth = w; }
      [...g.fills, ...g.arrows.map((a) => arrowPoly(a, g.T))].forEach((l) => { ctx.beginPath(); path(ctx, v, l); ctx.closePath(); ctx.fill(); });
      g.texts.forEach((t) => text(ctx, v, t.p, t.s, t.h, t.rot));
      break;
    }
    case "insert":
      if (e.clip) { ctx.save(); ctx.beginPath(); path(ctx, v, e.clip); ctx.closePath(); ctx.clip(); }
      expandInsert(e).forEach((c) => { const l = layerOf(doc, c.layer); if (layerShown(l) && !(renderOpts.paper && l.plot === false)) drawEntity(ctx, v, doc, c, opt); });
      if (e.clip) ctx.restore();
      break;
    case "table": {
      ctx.beginPath(); tableLines(e).forEach((l) => path(ctx, v, l)); ctx.stroke();
      tableTexts(e).forEach((t) => text(ctx, v, t.p, t.s, e.h, 0, "center"));
      break;
    }
    case "ray": {
      const a = v.toW(0, 0), b = v.toW(v.w, v.h), R = Math.hypot(b[0] - a[0], b[1] - a[1]) * 2 + Math.hypot(e.p[0] - a[0], e.p[1] - a[1]);
      ctx.beginPath(); path(ctx, v, [e.p, [e.p[0] + e.dir[0] * R, e.p[1] + e.dir[1] * R]]); ctx.stroke();
      break;
    }
    case "xline": {
      const a = v.toW(0, 0), b = v.toW(v.w, v.h), R = Math.hypot(b[0] - a[0], b[1] - a[1]) * 2;
      ctx.beginPath(); path(ctx, v, [[e.p[0] - e.dir[0] * R, e.p[1] - e.dir[1] * R], [e.p[0] + e.dir[0] * R, e.p[1] + e.dir[1] * R]]); ctx.stroke();
      break;
    }
    case "circle": {
      const [x, y] = v.toS(e.c);
      ctx.beginPath(); ctx.arc(x, y, e.r * v.scale, 0, TAU); ctx.stroke();
      break;
    }
    case "arc": {
      const [x, y] = v.toS(e.c);
      ctx.beginPath(); ctx.arc(x, y, e.r * v.scale, -e.a0, -e.a1, true); ctx.stroke();
      break;
    }
    case "polyline": {
      if (e.wd?.some((w) => Math.max(...w) * v.scale > (renderOpts.paper ? 0.05 : 1.5))) { bands(ctx, v, e); if (!opt.color) break; }
      ctx.beginPath();
      polySegs(e).forEach((s, i) => {
        if (!i) ctx.moveTo(...v.toS(s.p1));
        if (s.t === "line") ctx.lineTo(...v.toS(s.p2));
        else ctx.arc(...v.toS(s.c), s.r * v.scale, s.cw ? -s.a1 : -s.a0, s.cw ? -s.a0 : -s.a1, !s.cw);
      });
      if (e.closed) ctx.closePath();
      ctx.stroke();
      break;
    }
    default: {
      const pts = samplePts(e);
      ctx.beginPath(); path(ctx, v, pts); ctx.stroke();
    }
  }
  ctx.setLineDash([]);
}

export function drawGrips(ctx, v, e) {
  const G = gripsOf(e), pts = G.filter((g) => !g.k).map((g) => g.p);
  ctx.fillStyle = "#0A84FF";
  ctx.strokeStyle = "#E6EDF3";
  ctx.lineWidth = 1;
  pts.slice(0, 200).forEach((p) => { const [x, y] = v.toS(p); ctx.fillRect(x - 3.5, y - 3.5, 7, 7); ctx.strokeRect(x - 3.5, y - 3.5, 7, 7); });
  // grips of a dynamic block: arrow to stretch, dots to repeat, circle to turn, double arrow to flip, triangle to choose
  ctx.fillStyle = "#00B8D9";
  for (const g of G) if (g.k) {
    const [x, y] = v.toS(g.p), P = (l) => { ctx.beginPath(); l.forEach((q, i) => (i ? ctx.lineTo(x + q[0], y + q[1]) : ctx.moveTo(x + q[0], y + q[1]))); ctx.closePath(); ctx.fill(); ctx.stroke(); };
    if (g.k === "rotate") { ctx.beginPath(); ctx.arc(x, y, 5, 0, TAU); ctx.fill(); ctx.stroke(); }
    else if (g.k === "vis") P([[-6, -4], [6, -4], [0, 6]]);
    else if (g.k === "flip") P([[-7, 0], [-2, -5], [-2, -2], [2, -2], [2, -5], [7, 0], [2, 5], [2, 2], [-2, 2], [-2, 5]]);
    else { const w = v.toS(g.to ? e.p : g.p), a = Math.atan2(y - w[1], x - w[0]), k = Math.abs(Math.cos(a)) > Math.abs(Math.sin(a)) ? [Math.sign(Math.cos(a)), 0] : [0, Math.sign(Math.sin(a))]; P([[7, 0], [-3, 6], [-3, -6]].map(([p, q]) => (k[0] ? [p * k[0], q] : [q, p * k[1]]))); }
  }
}

export function drawSnapMarker(ctx, v, s) {
  const [x, y] = v.toS(s.p), r = 7;
  ctx.strokeStyle = "#FFB300";
  ctx.lineWidth = 2;
  ctx.setLineDash([]);
  ctx.beginPath();
  if (s.k === "end") ctx.rect(x - r, y - r, 2 * r, 2 * r);
  else if (s.k === "mid") { ctx.moveTo(x, y - r); ctx.lineTo(x + r, y + r); ctx.lineTo(x - r, y + r); ctx.closePath(); }
  else if (s.k === "cen") ctx.arc(x, y, r, 0, TAU);
  else if (s.k === "quad") { ctx.moveTo(x, y - r); ctx.lineTo(x + r, y); ctx.lineTo(x, y + r); ctx.lineTo(x - r, y); ctx.closePath(); }
  else if (s.k === "int") { ctx.moveTo(x - r, y - r); ctx.lineTo(x + r, y + r); ctx.moveTo(x + r, y - r); ctx.lineTo(x - r, y + r); }
  else if (s.k === "perp") { ctx.moveTo(x - r, y - r); ctx.lineTo(x - r, y + r); ctx.lineTo(x + r, y + r); ctx.moveTo(x - r, y); ctx.lineTo(x, y); ctx.lineTo(x, y + r); }
  else if (s.k === "tan") { ctx.arc(x, y, r * 0.7, 0, TAU); ctx.moveTo(x - r, y - r); ctx.lineTo(x + r, y - r); }
  else { ctx.arc(x, y, r * 0.6, 0, TAU); ctx.moveTo(x - r, y); ctx.lineTo(x + r, y); }
  ctx.stroke();
  const labels = { end: "Uç nokta", mid: "Orta nokta", cen: "Merkez", quad: "Çeyrek", int: "Kesişim", perp: "Dik", tan: "Teğet", node: "Düğüm", ins: "Ekleme", near: "En yakın", gcen: "Geometrik merkez" };
  ctx.font = '11px "IBM Plex Sans", sans-serif';
  ctx.fillStyle = "#1E222B";
  const t = labels[s.k] || s.k, w = ctx.measureText(t).width + 10;
  ctx.fillRect(x + 12, y + 10, w, 18);
  ctx.fillStyle = "#FFB300";
  ctx.fillText(t, x + 17, y + 23);
}
